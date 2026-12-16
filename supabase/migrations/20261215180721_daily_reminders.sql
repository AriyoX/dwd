begin;

-- NULL is the default, including for existing installations. Keep the original update RPC
-- independent so older clients editing a log interval cannot change daily consent.
alter table public.notification_preferences add column daily_timezone text;
create index notification_preferences_daily_idx on public.notification_preferences (daily_timezone, user_id)
  where daily_timezone is not null;
alter table public.notification_events drop constraint notification_events_event_type_check;
alter table public.notification_events add constraint notification_events_event_type_check
  check (event_type in ('group_attention', 'direct_checkin', 'personal_pace', 'planned_end', 'periodic_water', 'preplot', 'daily_checkin'));

create or replace function public.get_notification_preferences()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_preferences public.notification_preferences%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into v_preferences from public.notification_preferences where user_id = v_actor;
  return jsonb_build_object(
    'groupAttentionEnabled', coalesce(v_preferences.group_attention_enabled, true),
    'directCheckinsEnabled', coalesce(v_preferences.direct_checkins_enabled, true),
    'personalPaceEnabled', coalesce(v_preferences.personal_pace_enabled, false),
    'plannedEndEnabled', coalesce(v_preferences.planned_end_enabled, false),
    'periodicWaterEnabled', coalesce(v_preferences.periodic_water_enabled, false),
    'periodicIntervalMinutes', coalesce(v_preferences.periodic_interval_minutes, 60),
    'dailyTimezone', v_preferences.daily_timezone,
    'remindersMutedUntil', v_preferences.reminders_muted_until
  );
end;
$$;

-- Editing another preference must not silently resume a paused daily check-in.
create or replace function public.update_notification_preferences(
  p_group_attention_enabled boolean,
  p_direct_checkins_enabled boolean,
  p_personal_pace_enabled boolean,
  p_planned_end_enabled boolean,
  p_periodic_water_enabled boolean,
  p_periodic_interval_minutes integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_periodic_interval_minutes not in (15, 30, 45, 60) then
    raise exception 'Reminder interval is invalid.' using errcode = '22023';
  end if;
  insert into public.notification_preferences (
    user_id, group_attention_enabled, direct_checkins_enabled, personal_pace_enabled,
    planned_end_enabled, periodic_water_enabled, periodic_interval_minutes
  ) values (
    v_actor, p_group_attention_enabled, p_direct_checkins_enabled, p_personal_pace_enabled,
    p_planned_end_enabled, p_periodic_water_enabled, p_periodic_interval_minutes
  ) on conflict (user_id) do update set
    group_attention_enabled = excluded.group_attention_enabled,
    direct_checkins_enabled = excluded.direct_checkins_enabled,
    personal_pace_enabled = excluded.personal_pace_enabled,
    planned_end_enabled = excluded.planned_end_enabled,
    periodic_water_enabled = excluded.periodic_water_enabled,
    periodic_interval_minutes = excluded.periodic_interval_minutes,
    reminders_muted_until = case when excluded.periodic_water_enabled or public.notification_preferences.daily_timezone is not null
      then public.notification_preferences.reminders_muted_until else null end,
    updated_at = clock_timestamp();
  perform private.sync_notification_schedules(v_actor);
  return public.get_notification_preferences();
end;
$$;

create function private.set_daily_reminder(p_timezone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_timezone is not null and (length(p_timezone) > 100 or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_timezone
  )) then raise exception 'Invalid timezone.' using errcode = '22023'; end if;
  insert into public.notification_preferences(user_id, daily_timezone)
    values (actor, p_timezone)
    on conflict (user_id) do update set daily_timezone = excluded.daily_timezone, updated_at = clock_timestamp();
  return public.get_notification_preferences();
end $$;

create function public.set_daily_reminder(p_timezone text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.set_daily_reminder(p_timezone);
$$;
revoke all on function private.set_daily_reminder(text), public.set_daily_reminder(text) from public, anon;
grant execute on function private.set_daily_reminder(text), public.set_daily_reminder(text) to authenticated;

-- Daily replaces native planning campaigns while enabled. Leave the user's
-- weekend, holiday and Sunday choices unchanged for when they switch back.
alter function private.preplot_user_eligible(uuid,timestamptz) rename to preplot_eligible_before_daily;
create function private.preplot_user_eligible(p_user_id uuid, p_now timestamptz)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not exists (select 1 from public.notification_preferences where user_id = p_user_id and daily_timezone is not null)
    and private.preplot_eligible_before_daily(p_user_id, p_now);
$$;

-- Check again when claiming and displaying. A pause, opt-out, or a newly
-- started night must also suppress a queued retry.
create function private.daily_eligible(p_user_id uuid, p_now timestamptz)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.notification_preferences p
    left join private.preplot_preferences q on q.user_id = p.user_id
    cross join lateral (select (p_now at time zone p.daily_timezone)::time as wall_time) t
    where p.user_id = p_user_id and p.daily_timezone is not null
      and (p.reminders_muted_until is null or p.reminders_muted_until <= p_now)
      and not exists (select 1 from public.account_deletions where user_id = p.user_id)
      and not exists (select 1 from public.night_members m join public.nights n on n.id = m.night_id
        where m.user_id = p.user_id and ((m.left_at is null and n.status = 'active')
          or greatest(n.starts_at, m.joined_at) between p_now - interval '12 hours' and p_now))
      and case
        when q.user_id is null then t.wall_time >= time '08:00' and t.wall_time < time '22:00'
        when q.quiet_start < q.quiet_end then t.wall_time < q.quiet_start or t.wall_time >= q.quiet_end
        else t.wall_time >= q.quiet_end and t.wall_time < q.quiet_start
      end
  );
$$;

-- Both dispatch queues run every minute. One account event per local date,
-- even across workers, retries and clock changes. No late catch-up.
create function private.create_due_daily_events(p_now timestamptz default clock_timestamp())
returns integer language plpgsql security invoker set search_path = '' as $$
declare created integer;
begin
  insert into public.notification_events(event_key, recipient_user_id, category, event_type,
    title, body, deep_link, created_at, expires_at)
  select 'daily:' || to_char(t.local_now, 'YYYY-MM-DD'), p.user_id, 'personal_reminder', 'daily_checkin',
    'Your daily check-in', (array[
      'Anything to add to Quick Log?',
      'Take a moment to review today’s Quick Log.',
      'Catch up on any entries you missed today.'
    ])[1 + (extract(doy from t.local_now)::integer % 3)], '/quick-log', p_now,
    (t.local_now::date + time '19:00') at time zone p.daily_timezone
  from public.notification_preferences p
  cross join lateral (select p_now at time zone p.daily_timezone as local_now) t
  where p.daily_timezone is not null
    and t.local_now::time >= time '18:00' and t.local_now::time < time '18:15'
    and private.daily_eligible(p.user_id, p_now)
    and not exists (select 1 from public.notification_events e where e.recipient_user_id = p.user_id
      and e.event_type in ('daily_checkin', 'preplot') and e.created_at > p_now - interval '20 hours')
    and (exists (select 1 from public.push_subscriptions s where s.user_id = p.user_id
      and s.disabled_at is null and (s.expiration_time is null or s.expiration_time > p_now))
      or exists (select 1 from public.native_push_subscriptions s join auth.sessions a
        on a.id = s.session_id and a.user_id = s.user_id where s.user_id = p.user_id and s.disabled_at is null))
  on conflict (event_key, recipient_user_id) do nothing;
  get diagnostics created = row_count;
  return created;
end $$;

create or replace function private.create_due_notification_events()
returns void language sql security invoker set search_path = '' as $$
  select private.process_due_notification_events(null);
  select private.create_due_daily_events();
$$;

alter function private.notification_is_current(public.notification_events) rename to notification_current_before_daily;
create function private.notification_is_current(e public.notification_events)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case when e.event_type = 'daily_checkin' then
    e.expires_at > statement_timestamp() and private.daily_eligible(e.recipient_user_id, statement_timestamp())
    else private.notification_current_before_daily(e) end;
$$;

alter function private.native_notification_current(public.notification_events,public.native_push_subscriptions)
  rename to native_notification_current_before_daily;
create function private.native_notification_current(p_event public.notification_events,p_subscription public.native_push_subscriptions)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case when p_event.event_type = 'daily_checkin' then
    p_event.recipient_user_id = p_subscription.user_id and p_event.acknowledged_at is null
    and p_subscription.disabled_at is null and private.notification_is_current(p_event)
    and exists (select 1 from auth.sessions where id = p_subscription.session_id and user_id = p_subscription.user_id)
    else private.native_notification_current_before_daily(p_event,p_subscription) end;
$$;

-- The old browser query repeated the preference matrix twice, diverging from
-- native on paused log reminders. Use the inbox eligibility rule in both passes.
create function private.browser_notification_current(e public.notification_events, s public.push_subscriptions)
returns boolean language sql stable security invoker set search_path = '' as $$
  select e.event_type <> 'preplot' and s.user_id = e.recipient_user_id and s.disabled_at is null
    and (s.expiration_time is null or s.expiration_time > statement_timestamp())
    and e.acknowledged_at is null and e.created_at > statement_timestamp() - interval '24 hours'
    and private.notification_is_current(e)
    and not exists (select 1 from public.account_deletions where user_id = s.user_id)
    and (e.event_type <> 'periodic_water' or not exists (
      select 1 from public.notification_preferences where user_id = s.user_id and reminders_muted_until > statement_timestamp()));
$$;

revoke all on function private.preplot_user_eligible(uuid,timestamptz), private.daily_eligible(uuid,timestamptz),
  private.create_due_daily_events(timestamptz), private.create_due_notification_events(),
  private.notification_is_current(public.notification_events),
  private.native_notification_current(public.notification_events,public.native_push_subscriptions),
  private.browser_notification_current(public.notification_events,public.push_subscriptions)
  from public, anon, authenticated;

create or replace function public.claim_notification_jobs(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
  v_result jsonb := '[]'::jsonb;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if auth.uid() is not null then raise exception 'Worker access required.' using errcode = '42501'; end if;
  perform private.create_due_notification_events();
  insert into public.notification_deliveries (event_id, subscription_id)
  select e.id, s.id from public.notification_events e
  join public.push_subscriptions s on s.user_id = e.recipient_user_id
  where e.created_at > statement_timestamp() - interval '24 hours' and private.browser_notification_current(e, s)
  on conflict (event_id, subscription_id) do nothing;

  for v_job in
    select d.id as delivery_id, d.attempts + 1 as attempt, s.endpoint, s.p256dh, s.auth,
      e.id as event_id, e.deep_link, e.title as push_title, e.body as push_body
    from public.notification_deliveries d
    join public.notification_events e on e.id = d.event_id
    join public.push_subscriptions s on s.id = d.subscription_id
    where d.status in ('queued', 'failed', 'sending') and d.attempts < 5
      and d.next_attempt_at <= clock_timestamp() and private.browser_notification_current(e, s)
    order by d.next_attempt_at, d.id
    limit v_limit
    for update of d skip locked
  loop
    update public.notification_deliveries
    set status = 'sending', attempts = attempts + 1, next_attempt_at = clock_timestamp() + interval '2 minutes'
    where id = v_job.delivery_id;
    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'deliveryId', v_job.delivery_id,
      'attempt', v_job.attempt,
      'endpoint', v_job.endpoint,
      'p256dh', v_job.p256dh,
      'auth', v_job.auth,
      'title', v_job.push_title,
      'body', v_job.push_body,
      'url', v_job.deep_link,
      'eventId', v_job.event_id
    ));
  end loop;
  return v_result;
end;
$$;

revoke all on function public.claim_notification_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_jobs(integer) to service_role;

commit;
