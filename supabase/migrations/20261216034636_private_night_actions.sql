begin;

-- Preserve the caller checks, grants and public RPC signatures. Only the
-- private implementations need access to the underlying private tables.
alter function public.get_night_memory_status(uuid) set schema private;
alter function public.set_night_photo_reaction(uuid,uuid,text) set schema private;
alter function public.set_night_log_permission(uuid,uuid,boolean) set schema private;

create function public.get_night_memory_status(p_night_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_night_memory_status(p_night_id);
$$;

create function public.set_night_photo_reaction(p_night_id uuid, p_photo_id uuid, p_reaction text)
returns void language sql security invoker set search_path = '' as $$
  select private.set_night_photo_reaction(p_night_id,p_photo_id,p_reaction);
$$;

create function public.set_night_log_permission(p_owner_id uuid, p_logger_id uuid, p_allow boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.set_night_log_permission(p_owner_id,p_logger_id,p_allow);
$$;

revoke all on function public.get_night_memory_status(uuid), public.set_night_photo_reaction(uuid,uuid,text),
  public.set_night_log_permission(uuid,uuid,boolean) from public, anon;
grant execute on function public.get_night_memory_status(uuid), public.set_night_photo_reaction(uuid,uuid,text),
  public.set_night_log_permission(uuid,uuid,boolean) to authenticated;

commit;
