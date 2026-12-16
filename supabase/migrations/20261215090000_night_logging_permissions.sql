-- Only the account being tracked can delegate. Keep grant relationships out
-- of group-readable tables, including the public Realtime feed.
create table private.night_log_permissions (
  night_id uuid not null,
  owner_id uuid not null,
  logger_id uuid not null,
  primary key (owner_id, logger_id),
  check (owner_id <> logger_id),
  foreign key (night_id, owner_id) references public.night_members(night_id,id) on delete cascade,
  foreign key (night_id, logger_id) references public.night_members(night_id,id) on delete cascade
);
create index night_log_permissions_logger on private.night_log_permissions(logger_id);
alter table private.night_log_permissions enable row level security;
revoke all on private.night_log_permissions from public, anon, authenticated;

-- Rejoining reuses a membership ID. Never revive permissions on rejoin.
create function private.clear_night_log_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.night_log_permissions where owner_id = new.id or logger_id = new.id;
  return new;
end;
$$;
revoke all on function private.clear_night_log_permissions() from public, anon, authenticated;
create trigger clear_night_log_permissions after update of left_at, user_id on public.night_members
  for each row when (new.left_at is not null or new.user_id is distinct from old.user_id)
  execute function private.clear_night_log_permissions();

-- Self and managed guests retain their existing rules, including offline sync.
-- Logging for a different account requires a live night at write time.
create function private.can_log_for_account(p_target uuid, p_actor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.night_members target
    join public.nights n on n.id = target.night_id and n.status = 'active'
    join public.night_members actor on actor.night_id = n.id and actor.user_id = p_actor
    where target.id = p_target and target.member_type = 'account'
      and target.user_id <> p_actor and target.left_at is null
      and actor.member_type = 'account' and actor.left_at is null
      and (n.host_user_id = p_actor or exists (
        select 1 from private.night_log_permissions
        where owner_id = target.id and logger_id = actor.id
      ))
  );
$$;
revoke all on function private.can_log_for_account(uuid,uuid) from public, anon, authenticated;

create or replace function private.build_night_snapshot(p_night_id uuid, p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with snapshot as materialized (
    select private.with_quick_logs(private.build_measured_night_snapshot(p_night_id,p_user_id)) as data
  )
  select jsonb_set(data, '{members}', coalesce((
    select jsonb_agg(m || jsonb_build_object(
      'loggingGrantedToMe', exists (
        select 1 from private.night_log_permissions where owner_id = (m->>'id')::uuid
          and logger_id = (data->>'currentMemberId')::uuid
      ),
      'canLogForMe', exists (
        select 1 from private.night_log_permissions where logger_id = (m->>'id')::uuid
          and owner_id = (data->>'currentMemberId')::uuid
      )
    ) order by position)
    from jsonb_array_elements(data->'members') with ordinality as members(m,position)
  ),'[]'::jsonb)) from snapshot;
$$;

create function public.set_night_log_permission(p_owner_id uuid, p_logger_id uuid, p_allow boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_night_id uuid;
begin
  -- Lock the two memberships in a stable order before the night, just as
  -- logging locks the target before the night. A revoke serializes with a log.
  perform 1 from public.night_members where id in (p_owner_id,p_logger_id) order by id for update;
  select n.id into v_night_id from public.night_members owner_member
    join public.nights n on n.id = owner_member.night_id and n.status = 'active'
    join public.night_members logger on logger.night_id = n.id and logger.id = p_logger_id
    where owner_member.id = p_owner_id and owner_member.user_id = v_actor
      and owner_member.member_type = 'account' and owner_member.left_at is null
      and logger.user_id <> v_actor and logger.user_id <> n.host_user_id
      and logger.member_type = 'account' and logger.left_at is null
    for update of n;
  if not found or p_allow is null then
    raise exception 'Choose another active member of your night.' using errcode = '42501';
  end if;
  if p_allow then
    insert into private.night_log_permissions values (v_night_id,p_owner_id,p_logger_id)
      on conflict do nothing;
  else
    delete from private.night_log_permissions where owner_id = p_owner_id and logger_id = p_logger_id;
  end if;
  -- Notify subscribed clients without broadcasting the permission itself.
  update public.nights set updated_at = clock_timestamp() where id = v_night_id;
  return private.build_night_snapshot(v_night_id,v_actor);
end;
$$;
revoke all on function public.set_night_log_permission(uuid,uuid,boolean) from public, anon;
grant execute on function public.set_night_log_permission(uuid,uuid,boolean) to authenticated;

create or replace function private.log_drink_without_bottle(
  p_target_member_id uuid,
  p_plan_item_id uuid default null,
  p_custom_drink jsonb default null,
  p_consumed_at timestamptz default null,
  p_idempotency_key uuid default null,
  p_ack_plan_exceeded boolean default false,
  p_ack_after_end boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_target public.night_members%rowtype;
  v_actor_member public.night_members%rowtype;
  v_night public.nights%rowtype;
  v_plan_item public.drink_plan_items%rowtype;
  v_existing public.drink_logs%rowtype;
  v_log public.drink_logs%rowtype;
  v_label text;
  v_category text;
  v_volume numeric;
  v_abv numeric;
  v_ethanol numeric;
  v_plan_total numeric;
  v_logged_total numeric;
  v_projected_total numeric;
  v_applicable_end timestamptz;
  v_after_end boolean;
  v_plan_exceeded boolean;
  v_warnings jsonb := '[]'::jsonb;
  v_personal_total numeric;
  v_group_total numeric;
  v_alerts jsonb;
  v_plan_revision text;
begin
  if v_actor is null then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'unauthenticated', 'message', 'Sign in again to sync this log.'
    );
  end if;
  if p_idempotency_key is null or p_consumed_at is null then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'invalid_input', 'message', 'This log is missing required information.'
    );
  end if;

  select * into v_existing
  from public.drink_logs
  where actor_user_id = v_actor and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object(
      'status', 'duplicate', 'log', private.drink_log_json(v_existing), 'alerts', '[]'::jsonb
    );
  end if;

  if p_consumed_at > v_now + interval '5 minutes' then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'future_time', 'message', 'The drink time is too far in the future.'
    );
  end if;
  if p_consumed_at < v_now - interval '7 days' then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'too_old', 'message', 'This queued log is too old to sync.'
    );
  end if;

  select * into v_target from public.night_members where id = p_target_member_id for update;
  if not found then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'member_unavailable', 'message', 'This participant is no longer available.'
    );
  end if;
  select * into v_night from public.nights where id = v_target.night_id for update;
  if p_consumed_at < v_night.starts_at then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'before_night', 'message', 'The drink time is before this night began.'
    );
  end if;

  select * into v_actor_member
  from public.night_members
  where night_id = v_night.id
    and user_id = v_actor
    and member_type = 'account'
    and joined_at <= p_consumed_at
    and (left_at is null or p_consumed_at <= left_at);
  if not found or (v_night.status = 'active' and v_actor_member.left_at is not null) then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'permission_denied', 'message', 'You are not allowed to log for this participant.'
    );
  end if;
  if not (
    (
      v_target.member_type = 'account'
      and (coalesce(v_target.user_id = v_actor, false)
        or (p_plan_item_id is not null and private.can_log_for_account(v_target.id, v_actor)))
      and v_target.joined_at <= p_consumed_at
      and (v_target.left_at is null or p_consumed_at <= v_target.left_at)
    )
    or (
      v_target.member_type = 'guest'
      and coalesce(v_target.managed_by_user_id = v_actor, false)
      and v_night.host_user_id = v_actor
      and v_target.joined_at <= p_consumed_at
      and (v_target.left_at is null or p_consumed_at <= v_target.left_at)
    )
  ) or (v_night.status = 'active' and v_target.left_at is not null) then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'permission_denied', 'message', 'You are not allowed to log for this participant.'
    );
  end if;

  if v_night.status = 'ended' then
    if p_consumed_at > v_night.ended_at then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'after_actual_end', 'message', 'This entry occurred after the night was ended.'
      );
    end if;
    if v_now > v_night.ended_at + interval '24 hours' then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'post_end_grace_expired', 'message', 'The 24-hour post-end sync period has expired.'
      );
    end if;
  end if;

  if not exists (
    select 1 from public.drink_plan_items p
    where p.night_member_id = v_target.id and p.created_at <= p_consumed_at
      and (p.archived_at is null or p_consumed_at <= p.archived_at)
  ) then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'plan_required', 'message', 'Create a personal plan before logging alcohol.'
    );
  end if;

  if p_plan_item_id is not null then
    if p_custom_drink is not null then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'mixed_drink_input', 'message', 'Choose either a plan item or a custom drink.'
      );
    end if;
    select * into v_plan_item
    from public.drink_plan_items p
    where p.id = p_plan_item_id and p.night_member_id = v_target.id;
    if not found
      or v_plan_item.created_at > p_consumed_at
      or (v_plan_item.archived_at is not null and p_consumed_at > v_plan_item.archived_at) then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'plan_version_unavailable', 'message', 'The selected plan version was not valid at that time.'
      );
    end if;
    v_label := v_plan_item.label;
    v_category := v_plan_item.category;
    v_volume := v_plan_item.volume_ml;
    v_abv := v_plan_item.abv_percent;
  else
    if p_custom_drink is null or jsonb_typeof(p_custom_drink) <> 'object' then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'drink_required', 'message', 'Choose a drink to log.'
      );
    end if;
    v_label := btrim(coalesce(p_custom_drink ->> 'label', ''));
    v_category := coalesce(p_custom_drink ->> 'category', '');
    begin
      v_volume := (p_custom_drink ->> 'volume_ml')::numeric;
      v_abv := (p_custom_drink ->> 'abv_percent')::numeric;
    exception when others then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'invalid_custom_drink', 'message', 'The custom drink details are invalid.'
      );
    end;
    if char_length(v_label) not between 1 and 60
      or v_category not in ('beer', 'wine', 'spirit', 'cocktail', 'other')
      or v_volume not between 1 and 2000
      or v_abv <= 0 or v_abv > 95 then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'invalid_custom_drink', 'message', 'The custom drink details are invalid.'
      );
    end if;
  end if;

  v_ethanol := round(v_volume * (v_abv / 100.0) * 0.789, 3);
  select coalesce(sum(round(p.volume_ml * (p.abv_percent / 100.0) * 0.789, 3) * p.planned_quantity), 0)
  into v_plan_total
  from public.drink_plan_items p
  where p.night_member_id = v_target.id and p.archived_at is null;
  select coalesce(sum(d.ethanol_grams), 0) into v_logged_total
  from public.drink_logs d
  where d.night_member_id = v_target.id and d.deleted_at is null;
  v_projected_total := v_logged_total + v_ethanol;
  v_plan_exceeded := v_projected_total > v_plan_total + 0.01;
  v_applicable_end := private.applicable_end_at(v_night.id, v_night.initial_ends_at, p_consumed_at);
  v_after_end := p_consumed_at > v_applicable_end;

  if v_plan_exceeded and not p_ack_plan_exceeded then
    v_warnings := v_warnings || jsonb_build_array('plan_exceeded');
  end if;
  if v_after_end and not p_ack_after_end then
    v_warnings := v_warnings || jsonb_build_array('after_end');
  end if;
  if jsonb_array_length(v_warnings) > 0 then
    return jsonb_build_object(
      'status', 'confirmation_required',
      'warnings', v_warnings,
      'message', case
        when jsonb_array_length(v_warnings) = 2 then 'This is beyond your plan and your planned night has ended. Log it anyway?'
        when v_warnings ? 'plan_exceeded' then 'This is beyond the plan you set earlier. Log it anyway?'
        else 'Your planned night has ended. Log this drink anyway?'
      end
    );
  end if;

  begin
    insert into public.drink_logs (
      night_id,
      night_member_id,
      actor_user_id,
      plan_item_id,
      label_snapshot,
      category_snapshot,
      volume_ml,
      abv_percent,
      consumed_at,
      created_at,
      after_end,
      idempotency_key
    ) values (
      v_night.id,
      v_target.id,
      v_actor,
      p_plan_item_id,
      v_label,
      v_category,
      v_volume,
      v_abv,
      p_consumed_at,
      v_now,
      v_after_end,
      p_idempotency_key
    ) returning * into v_log;
  exception when unique_violation then
    select * into v_existing
    from public.drink_logs
    where actor_user_id = v_actor and idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'status', 'duplicate', 'log', private.drink_log_json(v_existing), 'alerts', '[]'::jsonb
      );
    end if;
    raise;
  end;

  if p_consumed_at <= v_now and v_now - p_consumed_at <= interval '15 minutes' then
    select coalesce(sum(d.ethanol_grams), 0) into v_personal_total
    from public.drink_logs d
    where d.night_member_id = v_target.id
      and d.deleted_at is null
      and d.consumed_at between p_consumed_at - interval '60 minutes' and p_consumed_at;
    if v_personal_total >= 20 and not exists (
      select 1 from public.night_alerts a
      where a.night_member_id = v_target.id
        and a.type = 'personal_pace'
        and a.created_at > v_now - interval '60 minutes'
    ) then
      insert into public.night_alerts (
        night_id, night_member_id, type, severity, visibility, message, dedupe_key, created_at,
        expires_at
      ) values (
        v_night.id,
        v_target.id,
        'personal_pace',
        'caution',
        'private',
        'You have logged drinks fairly quickly. Consider pausing, drinking water and checking how you feel.',
        'personal_pace:' || v_target.id || ':' || floor(extract(epoch from v_now) / 3600)::bigint,
        v_now,
        v_now + interval '60 minutes'
      ) on conflict (dedupe_key) do nothing;
    end if;

    select coalesce(sum(d.ethanol_grams), 0) into v_group_total
    from public.drink_logs d
    where d.night_member_id = v_target.id
      and d.deleted_at is null
      and d.consumed_at between p_consumed_at - interval '120 minutes' and p_consumed_at;
    if v_group_total >= 40 and not exists (
      select 1 from public.night_alerts a
      where a.night_member_id = v_target.id
        and a.type = 'group_check_in'
        and a.created_at > v_now - interval '120 minutes'
    ) then
      insert into public.night_alerts (
        night_id, night_member_id, type, severity, visibility, message, dedupe_key, created_at,
        expires_at
      ) values (
        v_night.id,
        v_target.id,
        'group_check_in',
        'caution',
        'group',
        v_target.display_name || ' has logged several drinks in a short period. Please check in with them.',
        'group_check_in:' || v_target.id || ':' || floor(extract(epoch from v_now) / 7200)::bigint,
        v_now,
        v_now + interval '120 minutes'
      ) on conflict (dedupe_key) do nothing;
    end if;
  end if;

  if abs(v_projected_total - v_plan_total) <= 0.01 then
    select coalesce(max(p.created_at)::text, '0') into v_plan_revision
    from public.drink_plan_items p
    where p.night_member_id = v_target.id and p.archived_at is null;
    insert into public.night_alerts (
      night_id, night_member_id, type, severity, visibility, message, dedupe_key, created_at,
      expires_at
    ) values (
      v_night.id,
      v_target.id,
      'plan_reached',
      'caution',
      'private',
      'You have reached your personal plan. Consider stopping here.',
      'plan_reached:' || v_target.id || ':' || v_plan_revision,
      v_now,
      null
    ) on conflict (dedupe_key) do nothing;
  end if;

  select coalesce(jsonb_agg(private.alert_json(a) order by a.created_at), '[]'::jsonb)
  into v_alerts
  from public.night_alerts a
  where a.night_member_id = v_target.id and a.created_at = v_now
    and (a.visibility = 'group' or v_target.user_id = v_actor or v_target.managed_by_user_id = v_actor);

  return jsonb_build_object(
    'status', 'created', 'log', private.drink_log_json(v_log), 'alerts', v_alerts
  );
end;
$$;

create or replace function public.log_drink(
  p_target_member_id uuid, p_plan_item_id uuid default null, p_custom_drink jsonb default null,
  p_consumed_at timestamptz default null, p_idempotency_key uuid default null,
  p_ack_plan_exceeded boolean default false, p_ack_after_end boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid(); v_member public.night_members%rowtype;
  v_bottle_id uuid; v_bottle public.shared_bottles%rowtype; v_volume numeric;
  v_result jsonb; v_custom jsonb := p_custom_drink; v_log public.drink_logs%rowtype; v_remaining numeric;
begin
  if v_actor is null then return jsonb_build_object('status','permanently_rejected','code','unauthenticated','message','Sign in again to log a drink.'); end if;
  -- Serialize against the existing plan and logging paths before locking the bottle.
  select * into v_member from public.night_members where id = p_target_member_id for update;
  if found then perform 1 from public.nights where id = v_member.night_id for update; end if;
  -- A retry succeeds even when its earlier pour emptied or closed the bottle.
  select * into v_log from public.drink_logs where actor_user_id = v_actor and idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('status','duplicate','log',private.drink_log_json(v_log),'alerts','[]'::jsonb); end if;
  if p_plan_item_id is not null then
    select shared_bottle_id, volume_ml into v_bottle_id, v_volume from public.drink_plan_items
      where id = p_plan_item_id and night_member_id = p_target_member_id;
  elsif p_custom_drink ->> 'shared_bottle_id' is not null then
    begin
      v_bottle_id := (p_custom_drink ->> 'shared_bottle_id')::uuid;
      v_volume := (p_custom_drink ->> 'volume_ml')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      return jsonb_build_object('status','permanently_rejected','code','invalid_bottle','message','Check the bottle and pour size.');
    end;
  end if;
  if v_bottle_id is not null then
    if not private.is_current_night_member(v_member.night_id, v_actor)
      or not (coalesce(v_member.user_id = v_actor, false) or private.can_manage_member(p_target_member_id, v_actor)
        or (p_plan_item_id is not null and private.can_log_for_account(p_target_member_id, v_actor))) then
      return jsonb_build_object('status','permanently_rejected','code','permission_denied','message','You cannot log for this person.');
    end if;
    select * into v_bottle from public.shared_bottles where id = v_bottle_id and night_id = v_member.night_id for update;
    if not found or v_bottle.closed_at is not null or not (p_target_member_id = any(v_bottle.joined_member_ids)) then
      return jsonb_build_object('status','permanently_rejected','code','bottle_unavailable','message','Join an available bottle before logging a pour.');
    end if;
    if v_volume is null or not (v_volume between 1 and 2000) then
      return jsonb_build_object('status','permanently_rejected','code','invalid_pour','message','Enter a pour size between 1 and 2000 ml.');
    end if;
    select v_bottle.volume_ml - coalesce(sum(volume_ml), 0) into v_remaining from public.drink_logs
      where shared_bottle_id = v_bottle.id and deleted_at is null;
    if v_volume > v_remaining then
      return jsonb_build_object('status','permanently_rejected','code','bottle_empty','message','There is not enough left for that pour. Refresh and choose a smaller amount.');
    end if;
    if p_plan_item_id is null then
      v_custom := jsonb_build_object('label',v_bottle.label,'category',v_bottle.category,'volume_ml',v_volume,'abv_percent',v_bottle.abv_percent);
    end if;
  end if;
  v_result := private.log_drink_without_bottle(p_target_member_id,p_plan_item_id,v_custom,p_consumed_at,p_idempotency_key,p_ack_plan_exceeded,p_ack_after_end);
  if v_bottle_id is not null and v_result ->> 'status' = 'created' then
    update public.drink_logs set shared_bottle_id = v_bottle_id where id = (v_result -> 'log' ->> 'id')::uuid returning * into v_log;
    v_result := jsonb_set(v_result, '{log}', private.drink_log_json(v_log));
  end if;
  return v_result;
end;
$$;

create or replace function public.log_water(
  p_target_member_id uuid,
  p_consumed_at timestamptz,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_target public.night_members%rowtype;
  v_actor_member public.night_members%rowtype;
  v_night public.nights%rowtype;
  v_existing public.water_logs%rowtype;
  v_log public.water_logs%rowtype;
begin
  if v_actor is null then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'unauthenticated', 'message', 'Sign in again to sync this log.'
    );
  end if;
  select * into v_existing
  from public.water_logs
  where actor_user_id = v_actor and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('status', 'duplicate', 'log', private.water_log_json(v_existing));
  end if;
  if p_consumed_at is null or p_idempotency_key is null
    or p_consumed_at > v_now + interval '5 minutes'
    or p_consumed_at < v_now - interval '7 days' then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'invalid_time', 'message', 'The water log time is invalid.'
    );
  end if;
  select * into v_target from public.night_members where id = p_target_member_id for update;
  if not found then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'member_unavailable', 'message', 'This participant is no longer available.'
    );
  end if;
  select * into v_night from public.nights where id = v_target.night_id for update;
  if p_consumed_at < v_night.starts_at then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'before_night', 'message', 'The water time is before this night began.'
    );
  end if;
  select * into v_actor_member
  from public.night_members
  where night_id = v_night.id
    and user_id = v_actor
    and joined_at <= p_consumed_at
    and (left_at is null or p_consumed_at <= left_at);
  if not found or (v_night.status = 'active' and v_actor_member.left_at is not null) then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'permission_denied', 'message', 'You are not allowed to log for this participant.'
    );
  end if;
  if not (
    (v_target.member_type = 'account' and coalesce(v_target.user_id = v_actor, false))
    or private.can_log_for_account(v_target.id, v_actor)
    or (
      v_target.member_type = 'guest'
      and coalesce(v_target.managed_by_user_id = v_actor, false)
      and v_night.host_user_id = v_actor
    )
  )
  or v_target.joined_at > p_consumed_at
  or (v_target.left_at is not null and p_consumed_at > v_target.left_at)
  or (v_night.status = 'active' and v_target.left_at is not null) then
    return jsonb_build_object(
      'status', 'permanently_rejected', 'code', 'permission_denied', 'message', 'You are not allowed to log for this participant.'
    );
  end if;
  if v_night.status = 'ended' then
    if p_consumed_at > v_night.ended_at then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'after_actual_end', 'message', 'This entry occurred after the night was ended.'
      );
    end if;
    if v_now > v_night.ended_at + interval '24 hours' then
      return jsonb_build_object(
        'status', 'permanently_rejected', 'code', 'post_end_grace_expired', 'message', 'The 24-hour post-end sync period has expired.'
      );
    end if;
  end if;

  begin
    insert into public.water_logs (
      night_id, night_member_id, actor_user_id, consumed_at, created_at, idempotency_key
    ) values (
      v_night.id, v_target.id, v_actor, p_consumed_at, v_now, p_idempotency_key
    ) returning * into v_log;
  exception when unique_violation then
    select * into v_existing from public.water_logs
    where actor_user_id = v_actor and idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('status', 'duplicate', 'log', private.water_log_json(v_existing));
    end if;
    raise;
  end;
  return jsonb_build_object('status', 'created', 'log', private.water_log_json(v_log));
end;
$$;

create or replace function public.soft_delete_activity(p_log_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_drink public.drink_logs%rowtype;
  v_water public.water_logs%rowtype;
  v_target public.night_members%rowtype;
  v_created_at timestamptz;
  v_night_id uuid;
  v_member_id uuid;
  v_log_actor uuid;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_kind = 'alcohol' then
    select * into v_drink from public.drink_logs where id = p_log_id for update;
    if not found then raise exception 'Log not found.' using errcode = '42501'; end if;
    if v_drink.deleted_at is not null then return jsonb_build_object('deleted', true); end if;
    v_created_at := v_drink.created_at;
    v_night_id := v_drink.night_id;
    v_member_id := v_drink.night_member_id;
    v_log_actor := v_drink.actor_user_id;
  elsif p_kind = 'water' then
    select * into v_water from public.water_logs where id = p_log_id for update;
    if not found then raise exception 'Log not found.' using errcode = '42501'; end if;
    if v_water.deleted_at is not null then return jsonb_build_object('deleted', true); end if;
    v_created_at := v_water.created_at;
    v_night_id := v_water.night_id;
    v_member_id := v_water.night_member_id;
    v_log_actor := v_water.actor_user_id;
  else
    raise exception 'Activity kind is invalid.' using errcode = '22023';
  end if;
  if v_now > v_created_at + interval '15 minutes' then
    raise exception 'The 15-minute correction window has closed.' using errcode = '55000';
  end if;
  select * into v_target from public.night_members where id = v_member_id;
  if not exists (
    select 1 from public.night_members
    where night_id = v_night_id and user_id = v_actor and left_at is null
  ) then
    raise exception 'Log not found.' using errcode = '42501';
  end if;
  -- Owners can correct their own record. Helpers can undo only entries they made.
  if not coalesce((
    v_target.left_at is null and (
      v_target.user_id = v_actor or (
        v_log_actor = v_actor and (
          private.can_manage_member(v_target.id,v_actor)
          or private.can_log_for_account(v_target.id,v_actor)
        )
      )
    )
  ), false) then
    raise exception 'Log not found.' using errcode = '42501';
  end if;
  if p_kind = 'alcohol' then
    update public.drink_logs set deleted_at = v_now where id = p_log_id;
  else
    update public.water_logs set deleted_at = v_now where id = p_log_id;
  end if;
  -- Deleted rows become invisible under RLS, so this visible parent event invalidates other clients.
  update public.nights set updated_at = v_now where id = v_night_id;
  insert into public.audit_events (
    night_id, actor_user_id, action, entity_type, entity_id, before_data, after_data, created_at
  ) values (
    v_night_id, v_actor, 'activity.soft_deleted', p_kind || '_log', p_log_id,
    jsonb_build_object('deleted_at', null), jsonb_build_object('deleted_at', v_now), v_now
  );
  return jsonb_build_object('deleted', true);
end;
$$;
