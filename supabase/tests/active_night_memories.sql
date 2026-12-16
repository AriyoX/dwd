begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(28);
create schema if not exists storage;
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  owner_id text, metadata jsonb
);

select extensions.is(private.memory_interval_start(now(),now()+interval '2 hours',now()+interval '59 minutes'),
  null::timestamptz, 'long nights wait an hour');
select extensions.is(private.memory_interval_start(now(),now()+interval '4 hours',now()+interval '2 hours 5 minutes'),
  now()+interval '2 hours', 'long nights repeat hourly without queuing missed prompts');
select extensions.is(private.memory_interval_start(now(),now()+interval '90 minutes',now()+interval '30 minutes'),
  now()+interval '30 minutes', 'short nights ask after half an hour');
select extensions.is(private.memory_interval_start(now(),now()+interval '40 minutes',now()+interval '20 minutes'),
  now()+interval '20 minutes', 'brief nights ask halfway');
select extensions.is(private.memory_interval_start(now(),now()+interval '1 hour',now()+interval '1 hour'),
  null::timestamptz, 'no prompt at the planned end');

insert into auth.users(id, email, raw_user_meta_data) values
  ('ac000000-0000-4000-8000-000000000001', 'memory-host@example.test', '{"display_name":"Host","age_confirmed":true}'),
  ('ac000000-0000-4000-8000-000000000002', 'memory-friend@example.test', '{"display_name":"Friend","age_confirmed":true}'),
  ('ac000000-0000-4000-8000-000000000003', 'memory-other@example.test', '{"display_name":"Other","age_confirmed":true}');
insert into public.nights (id, host_user_id, creation_key, title, starts_at, initial_ends_at, ends_at, timezone)
values ('ac000000-0000-4000-8000-000000000004', 'ac000000-0000-4000-8000-000000000001', gen_random_uuid(), 'Night', now()-interval '65 minutes', now()+interval '2 hours', now()+interval '2 hours','UTC'),
  ('ac000000-0000-4000-8000-000000000005', 'ac000000-0000-4000-8000-000000000003', gen_random_uuid(), 'Other', now()-interval '10 minutes', now()+interval '2 hours', now()+interval '2 hours','UTC');
insert into public.night_members (night_id,user_id,display_name,member_type,role) values
  ('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000001','Host','account','host'),
  ('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000002','Friend','account','member'),
  ('ac000000-0000-4000-8000-000000000005','ac000000-0000-4000-8000-000000000003','Other','account','host');

set local role authenticated;
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000001',true);
select extensions.ok(private.can_upload_night_memory('ac000000-0000-4000-8000-000000000004/ac000000-0000-4000-8000-000000000001/ac000000-0000-4000-8000-000000000006.jpg'), 'current participant can upload');
select extensions.ok(public.get_night_memory_status('ac000000-0000-4000-8000-000000000004')->>'promptAt' is not null,'the host has a prompt');
reset role;
insert into storage.objects(bucket_id,name,owner_id,metadata) values
  ('night-memories','ac000000-0000-4000-8000-000000000004/ac000000-0000-4000-8000-000000000001/ac000000-0000-4000-8000-000000000006.jpg','ac000000-0000-4000-8000-000000000001','{"size":1000,"mimetype":"image/jpeg"}');
set local role authenticated;
select extensions.lives_ok($$select public.register_night_photo('ac000000-0000-4000-8000-000000000006','ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000004/ac000000-0000-4000-8000-000000000001/ac000000-0000-4000-8000-000000000006.jpg','image/jpeg',1000,800,600)$$,
  'active upload registers');
select extensions.ok(public.get_night_memory_status('ac000000-0000-4000-8000-000000000004')->>'promptAt' is null,'success consumes this interval');
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000002',true);
select extensions.ok(public.get_night_memory_status('ac000000-0000-4000-8000-000000000004')->>'promptAt' is not null,'the friend still has a prompt');
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004'),'[]'::jsonb,'pending memory stays private');
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','no reacting before review');
reset role;
update public.night_photos set moderation_status='approved' where id='ac000000-0000-4000-8000-000000000006';
set local role authenticated;
select extensions.ok(not has_table_privilege('authenticated','private.night_photo_reactions','INSERT'),'no direct writes');
select extensions.ok(not has_function_privilege('anon','public.set_night_photo_reaction(uuid,uuid,text)','EXECUTE'),'anonymous calls denied');
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','spam')$$,'22023','Invalid reaction.','only supported reactions');
select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart');
select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart');
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004')->0->'reactions','{"heart":1}'::jsonb,'retry adds only one reaction');
select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','fire');
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004')->0->>'myReaction','fire','change replaces the previous reaction');
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000001',true);
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004')->0->'reactions','{"fire":1}'::jsonb,'host sees the shared count');
reset role;
insert into private.user_blocks (blocker_user_id,blocked_user_id)
values ('ac000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000002');
set local role authenticated;
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004')->0->'reactions','{}'::jsonb,'blocked reactions do not count');
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000002',true);
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','blocked members cannot react');
reset role;
delete from private.user_blocks where blocker_user_id='ac000000-0000-4000-8000-000000000001'
  and blocked_user_id='ac000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000003',true);
select extensions.ok(not private.can_upload_night_memory('ac000000-0000-4000-8000-000000000005/ac000000-0000-4000-8000-000000000003/ac000000-0000-4000-8000-000000000006.jpg'),'no early uploads');
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','outsider cannot react');
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000005','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','night and photo must match');
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000002',true);
select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006',null);
select extensions.is(public.get_night_photos('ac000000-0000-4000-8000-000000000004')->0->'reactions','{}'::jsonb,'removing a reaction clears the count');
reset role;
update public.night_members set left_at=clock_timestamp() where user_id='ac000000-0000-4000-8000-000000000002';
set local role authenticated;
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','departed members cannot react');
select extensions.throws_ok($$select public.get_night_photos('ac000000-0000-4000-8000-000000000004')$$,'42501','Night not found.','departed members cannot read a live album');
select set_config('request.jwt.claim.sub','ac000000-0000-4000-8000-000000000001',true);
select public.end_night('ac000000-0000-4000-8000-000000000004');
select extensions.throws_ok($$select public.set_night_photo_reaction('ac000000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000006','heart')$$,'42501','Photo not found.','reactions close with the night');
select extensions.ok(not private.can_upload_night_memory('ac000000-0000-4000-8000-000000000004/ac000000-0000-4000-8000-000000000001/ac000000-0000-4000-8000-000000000006.jpg') and
  public.get_night_memory_status('ac000000-0000-4000-8000-000000000004')->>'promptAt' is null and
  jsonb_array_length(public.get_night_photos('ac000000-0000-4000-8000-000000000004'))=1,'ended night keeps photos without uploads');
select * from extensions.finish();
rollback;
