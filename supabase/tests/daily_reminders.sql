begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(27);
select extensions.ok(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('set_daily_reminder','set_night_log_permission','set_night_photo_reaction','get_night_memory_status')
    and (p.prosecdef or has_function_privilege('anon',p.oid,'execute'))
), 'new app entry points use caller privileges and deny anonymous calls');
insert into auth.users(id, email, raw_user_meta_data) values
  ('71000000-0000-4000-8000-000000000001', 'daily@example.test', '{"display_name":"Daily","age_confirmed":true}'),
  ('71000000-0000-4000-8000-000000000002', 'other@example.test', '{"display_name":"Other","age_confirmed":true}');
insert into auth.sessions(id, user_id) values
  ('73000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001');
select extensions.ok(not has_function_privilege('anon','public.set_daily_reminder(text)','execute'), 'anonymous callers cannot opt in');
select extensions.ok(not has_function_privilege('authenticated','private.create_due_daily_events(timestamptz)','execute'), 'only workers can create events');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","session_id":"73000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
select extensions.is(public.get_notification_preferences()->>'dailyTimezone',null,'existing users are opted out');
select extensions.throws_ok($$select public.set_daily_reminder('bad/zone')$$,'22023','Invalid timezone.','reject invalid zones');
select extensions.is(public.set_daily_reminder('Africa/Kampala')->>'dailyTimezone','Africa/Kampala','timezone saved');
select extensions.is(public.update_notification_preferences(true,true,false,false,false,30)->>'dailyTimezone','Africa/Kampala','legacy clients retain consent');
select public.set_reminder_pause(60) is not null;
select extensions.ok(public.update_notification_preferences(true,true,true,false,false,30)->>'remindersMutedUntil' is not null,'unrelated preference edits preserve a daily pause');
select public.set_reminder_pause(null) is not null;
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000002',true);
select extensions.is(public.get_notification_preferences()->>'dailyTimezone',null,'preferences are account scoped');
reset role;
select extensions.is(private.create_due_daily_events('2026-12-15 15:00Z'),0,'skip when no device is enabled');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/daily-fixture',repeat('p',32),repeat('a',16)) is not null;
reset role;
select extensions.is(private.create_due_daily_events('2026-12-15 14:59Z'),0,'not before six');
select extensions.is(private.create_due_daily_events('2026-12-15 15:15Z'),0,'no late catch-up');
select extensions.is(private.create_due_daily_events('2026-12-15 15:00Z'),1,'web-only opt-in at six');
select extensions.is(private.create_due_daily_events('2026-12-15 15:01Z'),0,'deduplicate scheduler ticks');
update public.push_subscriptions set disabled_at = now();
set local role authenticated;
select public.register_native_push('74000000-0000-4000-8000-000000000001','ExpoPushToken[daily-fixture]','ios') is not null;
select public.update_native_push_context('74000000-0000-4000-8000-000000000001','Africa/Kampala');
reset role;
select extensions.is(private.create_due_daily_events('2026-12-16 15:00Z'),1,'native-only following day');
select extensions.ok(not private.preplot_user_eligible('71000000-0000-4000-8000-000000000001','2026-12-18 15:00Z'),'daily replaces planning prompts');
update public.notification_preferences set reminders_muted_until='2026-12-17 15:30Z';
select extensions.is(private.create_due_daily_events('2026-12-17 15:00Z'),0,'respect pause');
update public.notification_preferences set reminders_muted_until=null;
insert into private.preplot_preferences(user_id,quiet_start,quiet_end) values ('71000000-0000-4000-8000-000000000001','17:00','20:00')
  on conflict (user_id) do update set quiet_start='17:00',quiet_end='20:00';
select extensions.is(private.create_due_daily_events('2026-12-17 15:00Z'),0,'respect quiet hours');

-- Move one fixture to the current instant for the real claim and tap paths.
delete from private.preplot_preferences;
delete from public.notification_events where event_key <> 'daily:2026-12-16';
update public.notification_events set created_at=now()-interval '1 minute',expires_at=now()+interval '1 hour';
update public.push_subscriptions set disabled_at=null;
-- Simulate daytime regardless of test runner time, using one of two UTC offsets.
update public.notification_preferences set daily_timezone =
  case when (now() at time zone 'UTC')::time >= '08:00' and (now() at time zone 'UTC')::time < '22:00' then 'UTC' else 'Etc/GMT-12' end;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{}',true);
set local role service_role;
select extensions.is(public.claim_notification_jobs(10)->0->>'url','/quick-log','browser job opens quick log');
select extensions.is(public.claim_native_notification_jobs(10)->0->>'eventType','daily_checkin','native queue delivers the same event');
select extensions.is(jsonb_array_length(public.claim_notification_jobs(10)),0,'leased browser job is not repeated');
select extensions.is(jsonb_array_length(public.claim_native_notification_jobs(10)),0,'leased native job is not repeated');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select extensions.is(public.get_my_notification_events()->0->>'eventType','daily_checkin','one inbox event');
select extensions.is(public.set_daily_reminder(null)->>'dailyTimezone',null,'disable daily');
select extensions.is(jsonb_array_length(public.get_my_notification_events()),0,'opt-out suppresses pending reminders');
select public.set_daily_reminder('Africa/Kampala') is not null;
select public.start_night_out('72000000-0000-4000-8000-000000000001','Daily test night',
  clock_timestamp() + interval '2 hours','Africa/Kampala','[]','[]') is not null;
reset role;
select extensions.ok(not private.daily_eligible('71000000-0000-4000-8000-000000000001','2026-12-19 15:00Z'),'skip active nights');
select extensions.is(private.create_due_daily_events('2026-12-19 15:01Z'),0,'no new event during active night');
rollback;
