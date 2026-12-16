begin;

-- Only expose totals and the viewer's own choice, never a list of reactors.
create table private.night_photo_reactions (
  photo_id uuid not null references public.night_photos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('heart', 'laugh', 'fire')),
  primary key (photo_id, user_id)
);
create index night_photo_reactions_user_idx on private.night_photo_reactions(user_id);
alter table private.night_photo_reactions enable row level security;
revoke all on private.night_photo_reactions from public, anon, authenticated;

-- A removal hides the photo but does not reset the five-upload allowance.
create index night_memory_uploads_idx on public.night_photos(night_id, uploaded_by_user_id, created_at);

create function private.memory_interval_start(p_start timestamptz, p_end timestamptz, p_now timestamptz)
returns timestamptz language sql immutable strict set search_path = '' as $$
  select case when p_now > p_start and p_now < p_end then
    nullif(date_bin(
      case when p_end - p_start >= interval '2 hours' then interval '1 hour'
           when p_end - p_start >= interval '1 hour' then interval '30 minutes'
           else (p_end - p_start) / 2 end,
      p_now, p_start
    ), p_start)
  end;
$$;
revoke all on function private.memory_interval_start(timestamptz,timestamptz,timestamptz)
  from public, anon, authenticated;

-- Active albums are for current members. Recaps retain the original participant
-- rule, including someone who left before the host ended the night.
create function private.memory_participant_name(p_night_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.display_name
  from public.night_members m join public.nights n on n.id = m.night_id
  where m.night_id = p_night_id and m.user_id = (select auth.uid())
    and m.member_type = 'account'
    and (n.status = 'ended' or (n.status = 'active' and m.left_at is null));
$$;
revoke all on function private.memory_participant_name(uuid) from public, anon;
grant execute on function private.memory_participant_name(uuid) to authenticated;

-- Resolve time on the server so changing devices cannot replay missed prompts.
create function public.get_night_memory_status(p_night_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_prompt timestamptz;
  v_active boolean;
  v_uploaded integer;
  v_latest timestamptz;
begin
  if private.memory_participant_name(p_night_id) is null then
    raise exception 'Night not found.' using errcode = '42501';
  end if;
  select status = 'active', private.memory_interval_start(starts_at, ends_at, now())
    into v_active, v_prompt from public.nights where id = p_night_id;
  select count(*), max(created_at) into v_uploaded, v_latest
    from public.night_photos where night_id = p_night_id and uploaded_by_user_id = v_actor;
  return jsonb_build_object(
    'active', v_active, 'uploaded', v_uploaded,
    'promptAt', case when v_active and v_uploaded < 5 and (v_latest is null or v_latest < v_prompt)
      then v_prompt end
  );
end;
$$;
revoke all on function public.get_night_memory_status(uuid) from public, anon;
grant execute on function public.get_night_memory_status(uuid) to authenticated;

-- Storage's participant read policy also joins night_photos under RLS.
alter policy night_photos_select_participants on public.night_photos using (
  deleted_at is null and (select private.can_view_photo(uploaded_by_user_id, moderation_status))
  and (select private.memory_participant_name(night_id)) is not null
);

create or replace function private.can_upload_night_memory(p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_night uuid;
begin
  if v_actor is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('account-memory/' || v_actor::text, 0));
  if not private.memory_account_available() or split_part(p_path, '/', 2) <> v_actor::text
    or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$' then return false; end if;
  begin
    v_night := split_part(p_path, '/', 1)::uuid;
  exception when invalid_text_representation then return false; end;
  if private.memory_participant_name(v_night) is null or not exists (
    select 1 from public.nights where id = v_night and status = 'active'
      and private.memory_interval_start(starts_at, ends_at, now()) is not null
  ) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_night::text || '/' || v_actor::text, 0));
  if (select count(*) from public.night_photos
      where night_id = v_night and uploaded_by_user_id = v_actor) >= 5 then return false; end if;
  return (select count(*) from storage.objects where bucket_id = 'night-memories'
    and split_part(name, '/', 1) = v_night::text and split_part(name, '/', 2) = v_actor::text) < 5;
end;
$$;

create or replace function private.enforce_night_photo_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.night_id::text || '/' || new.uploaded_by_user_id::text, 0));
  if new.deleted_at is null and (select count(*) from public.night_photos
    where night_id = new.night_id and uploaded_by_user_id = new.uploaded_by_user_id
      and id <> new.id) >= 5 then
    raise exception 'You can upload up to 5 photos per night.' using errcode = '54000';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_memory_object_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_night uuid;
begin
  if new.bucket_id <> 'night-memories' then return new; end if;
  begin
    v_actor := split_part(new.name, '/', 2)::uuid;
    v_night := split_part(new.name, '/', 1)::uuid;
  exception when invalid_text_representation then
    raise exception 'Photo path is invalid.' using errcode = '22023';
  end;
  if new.owner_id is distinct from v_actor::text then
    raise exception 'Photo owner does not match its path.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('account-memory/' || v_actor::text, 0));
  if not exists (select 1 from public.profiles where id = v_actor)
    or exists (select 1 from public.account_deletions where user_id = v_actor and status = 'processing') then
    raise exception 'Account is unavailable.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' or new.name is distinct from old.name
    or new.bucket_id is distinct from old.bucket_id or new.owner_id is distinct from old.owner_id then
    perform pg_advisory_xact_lock(hashtextextended(v_night::text || '/' || v_actor::text, 0));
    if (select count(*) from storage.objects where bucket_id = 'night-memories'
      and split_part(name, '/', 1) = v_night::text and split_part(name, '/', 2) = v_actor::text
      and id <> new.id) >= 5 then
      raise exception 'You can upload up to 5 photos per night.' using errcode = '54000';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.metadata->>'size' is distinct from old.metadata->>'size')
    and (new.metadata->>'size')::bigint > 5242880 then
    raise exception 'Photos must be 5 MB or smaller.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create function public.set_night_photo_reaction(p_night_id uuid, p_photo_id uuid, p_reaction text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if p_reaction is not null and p_reaction not in ('heart','laugh','fire') then
    raise exception 'Invalid reaction.' using errcode = '22023';
  end if;
  perform 1 from public.night_photos p
    join public.nights n on n.id = p.night_id
    join public.night_members m on m.night_id = n.id
    where p.id = p_photo_id and p.night_id = p_night_id and p.deleted_at is null
      and n.status = 'active' and m.user_id = v_actor and m.left_at is null and m.member_type = 'account'
      and p.moderation_status = 'approved' and private.can_view_photo(p.uploaded_by_user_id, p.moderation_status)
    for share of n,m,p;
  if not found then raise exception 'Photo not found.' using errcode = '42501'; end if;
  if p_reaction is null then
    delete from private.night_photo_reactions where photo_id = p_photo_id and user_id = v_actor;
  else
    insert into private.night_photo_reactions(photo_id,user_id,reaction)
      values (p_photo_id,v_actor,p_reaction)
      on conflict (photo_id,user_id) do update set reaction = excluded.reaction;
  end if;
end;
$$;
revoke all on function public.set_night_photo_reaction(uuid,uuid,text) from public, anon;
grant execute on function public.set_night_photo_reaction(uuid,uuid,text) to authenticated;

create or replace function public.get_night_photos(p_night_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.memory_participant_name(p_night_id) is null then
    raise exception 'Night not found.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.id,'nightId',p.night_id,'uploadedByUserId',p.uploaded_by_user_id,'uploaderName',p.uploader_name,
    'objectPath',p.object_path,'mimeType',p.mime_type,'byteSize',p.byte_size,'width',p.width,'height',p.height,
    'createdAt',p.created_at,'moderationStatus',p.moderation_status,
    'myReaction',(select r.reaction from private.night_photo_reactions r
      where r.photo_id = p.id and r.user_id = auth.uid()),
    'reactions',coalesce((select jsonb_object_agg(t.reaction,t.total) from (
      select r.reaction,count(*) as total from private.night_photo_reactions r
      where r.photo_id = p.id and not private.users_blocked(auth.uid(), r.user_id)
      group by r.reaction
    ) t),'{}'::jsonb)) order by p.created_at desc,p.id)
    from public.night_photos p where p.night_id=p_night_id and p.deleted_at is null
      and private.can_view_photo(p.uploaded_by_user_id,p.moderation_status)),'[]'::jsonb);
end;
$$;

-- Keep the existing RPC signature and grants. Validate the stored file and
-- write its metadata in one place, with the same lock and quota as the recap.
create or replace function private.register_night_photo(
  p_photo_id uuid, p_night_id uuid, p_object_path text, p_mime_type text,
  p_byte_size integer, p_width integer default null, p_height integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_metadata jsonb;
  v_name text;
begin
  perform pg_advisory_xact_lock(hashtextextended('account-memory/' || v_actor::text, 0));
  if v_actor is null or not private.memory_account_available() then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_byte_size is null or p_byte_size not between 1 and 5242880 then
    raise exception 'Photos must be 5 MB or smaller.' using errcode = '22023';
  end if;
  v_name := private.memory_participant_name(p_night_id);
  if v_name is null then raise exception 'Night not found.' using errcode = '42501'; end if;
  if p_photo_id is null or p_object_path is distinct from
      p_night_id::text || '/' || v_actor::text || '/' || p_photo_id::text ||
      (case p_mime_type when 'image/png' then '.png' when 'image/webp' then '.webp' else '.jpg' end) then
    raise exception 'Photo path is invalid.' using errcode = '22023';
  end if;
  if p_mime_type is null or p_mime_type not in ('image/jpeg', 'image/png', 'image/webp')
    or (p_width is not null and p_width not between 1 and 10000)
    or (p_height is not null and p_height not between 1 and 10000) then
    raise exception 'Photo details are invalid.' using errcode = '22023';
  end if;
  select metadata into v_metadata from storage.objects
    where bucket_id = 'night-memories' and name = p_object_path and owner_id = v_actor::text;
  if not found then raise exception 'Upload the photo before saving it.' using errcode = '22023'; end if;
  if (v_metadata->>'size')::bigint is distinct from p_byte_size::bigint
    or v_metadata->>'mimetype' is distinct from p_mime_type then
    raise exception 'Photo details do not match the uploaded file.' using errcode = '22023';
  end if;
  -- Skip insertion on a retry, even when all slots have since been used.
  if not exists (select 1 from public.night_photos where id = p_photo_id and deleted_at is null
    and uploaded_by_user_id = v_actor and night_id = p_night_id and object_path = p_object_path) then
    perform 1 from public.nights n join public.night_members m on m.night_id = n.id
      where n.id = p_night_id and n.status = 'active' and m.user_id = v_actor and m.left_at is null
        and private.memory_interval_start(n.starts_at, n.ends_at, clock_timestamp()) is not null
      for share of n,m;
    if not found then raise exception 'Photo uploads are closed.' using errcode = '42501'; end if;
    insert into public.night_photos (
      id, night_id, uploaded_by_user_id, uploader_name, object_path, mime_type, byte_size, width, height
    ) values (
      p_photo_id, p_night_id, v_actor, v_name, p_object_path, p_mime_type, p_byte_size, p_width, p_height
    );
    insert into public.audit_events (
      night_id, actor_user_id, action, entity_type, entity_id, after_data
    ) values (
      p_night_id, v_actor, 'photo.added', 'night_photo', p_photo_id,
      jsonb_build_object('mime_type', p_mime_type, 'byte_size', p_byte_size)
    ) on conflict do nothing;
  end if;
  return (select value from jsonb_array_elements(public.get_night_photos(p_night_id)) value
    where value->>'id' = p_photo_id::text);
end;
$$;

create or replace function public.register_night_photo(
  p_photo_id uuid, p_night_id uuid, p_object_path text, p_mime_type text,
  p_byte_size integer, p_width integer default null, p_height integer default null
)
returns jsonb language sql security definer set search_path = '' as $$
  select private.register_night_photo(
    p_photo_id, p_night_id, p_object_path, p_mime_type, p_byte_size, p_width, p_height
  );
$$;

commit;
