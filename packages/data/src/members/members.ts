import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, NightSnapshot, PlanItemInput } from '@dwd/core';
import { toJson, unwrapRpc } from '../shared/rpc';

export async function addManagedGuest(
  client: SupabaseClient<Database>,
  nightId: string,
  displayName: string,
  plan: readonly PlanItemInput[],
  requestKey: string,
): Promise<NightSnapshot> {
  const { data, error } = await client.rpc('add_managed_guest_v2', {
    p_night_id: nightId,
    p_display_name: displayName,
    p_plan: toJson(plan),
    p_request_key: requestKey,
  });
  return unwrapRpc<NightSnapshot>(data, error);
}

export async function removeManagedGuest(
  client: SupabaseClient<Database>,
  memberId: string,
): Promise<NightSnapshot> {
  const { data, error } = await client.rpc('remove_managed_guest', { p_member_id: memberId });
  return unwrapRpc<NightSnapshot>(data, error);
}

export async function leaveNight(client: SupabaseClient<Database>, nightId: string): Promise<void> {
  const { data, error } = await client.rpc('leave_night', { p_night_id: nightId });
  unwrapRpc<{ left: boolean }>(data, error);
}

export async function setNightLogPermission(
  client: SupabaseClient<Database>,
  ownerId: string,
  loggerId: string,
  allow: boolean,
): Promise<NightSnapshot> {
  const { data, error } = await client.rpc('set_night_log_permission', {
    p_owner_id: ownerId,
    p_logger_id: loggerId,
    p_allow: allow,
  });
  return unwrapRpc<NightSnapshot>(data, error);
}
