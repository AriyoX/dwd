'use server';

import { z } from 'zod';
import {
  addManagedGuestSchema,
  endNightSchema,
  extendNightSchema,
  leaveNightSchema,
  removeManagedGuestSchema,
  replacePlanSchema,
  startNightSchema,
  type NightSnapshot,
  type StartNightInput,
} from '@dwd/core';
import {
  addManagedGuest,
  endNight,
  extendNight,
  getNightSnapshot,
  leaveNight,
  removeManagedGuest,
  setNightLogPermission,
  replaceMemberPlan,
  startNightOut,
} from '@dwd/data';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createInviteAction } from '@/features/invites/actions';

export type NightActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

async function authenticatedClient() {
  const client = await createServerSupabaseClient();
  const { data, error } = await client.auth.getClaims();
  if (error !== null || data?.claims.sub === undefined) throw new Error('Authentication required.');
  return client;
}

export async function startNightAction(
  input: StartNightInput,
  inviteToken?: string,
  expectedAccountId?: string,
): Promise<
  NightActionResult<{ nightId: string; inviteUrl: string | null; inviteError: string | null }>
> {
  const parsed = startNightSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Check the highlighted night details.',
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }
  try {
    const client = await authenticatedClient();
    if (expectedAccountId) {
      const { data, error } = await client.auth.getClaims();
      if (error || data?.claims.sub !== expectedAccountId)
        return {
          ok: false,
          error: 'Your account changed. Open this setup with the account that started it.',
        };
    }
    const created = await startNightOut(client, parsed.data, true);
    if (!parsed.data.withPeople) {
      return { ok: true, data: { nightId: created.nightId, inviteUrl: null, inviteError: null } };
    }
    const invite = await createInviteAction(created.nightId, false, inviteToken);
    return invite.ok
      ? {
          ok: true,
          data: { nightId: created.nightId, inviteUrl: invite.data.url, inviteError: null },
        }
      : {
          ok: true,
          data: { nightId: created.nightId, inviteUrl: null, inviteError: invite.error },
        };
  } catch {
    return {
      ok: false,
      error: 'Could not confirm whether the night started. Retry this setup to safely recover it.',
    };
  }
}

export async function getNightSnapshotAction(
  nightId: string,
): Promise<NightActionResult<NightSnapshot>> {
  try {
    const client = await authenticatedClient();
    return { ok: true, data: await getNightSnapshot(client, nightId) };
  } catch {
    return { ok: false, error: 'The night could not be refreshed.' };
  }
}

export async function replacePlanAction(input: unknown): Promise<NightActionResult<NightSnapshot>> {
  const parsed = replacePlanSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: 'Choose chaser only, or check your plan and quick-log drink.' };
  try {
    const client = await authenticatedClient();
    return {
      ok: true,
      data: await replaceMemberPlan(
        client,
        parsed.data.memberId,
        parsed.data.items,
        parsed.data.expectedRevision,
      ),
    };
  } catch (error) {
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : '';
    if (
      typeof error === 'object' &&
      error !== null &&
      (('code' in error && error.code === '40001') ||
        ('message' in error && String(error.message).includes('plan changed')))
    ) {
      return {
        ok: false,
        error: 'This plan changed in another tab. Reload and review it before saving.',
      };
    }
    if (message.includes('below activity already logged')) {
      return { ok: false, error: 'Your adjusted plan must cover the drinks already logged.' };
    }
    if (message.includes('Join this bottle before adding it')) {
      return {
        ok: false,
        error:
          'A bottle in this plan is unavailable or you haven’t joined it. Choose a shared bottle, or remove it from your plan.',
      };
    }
    if (message.includes('Bottle details changed')) {
      return { ok: false, error: 'The bottle details have changed. Choose the bottle again.' };
    }
    if (message.includes('invalid') || message.includes('quick-log')) {
      return { ok: false, error: message };
    }
    return { ok: false, error: 'You are not allowed to adjust this plan.' };
  }
}

export async function setLoggingAccessAction(
  ownerId: string,
  loggerId: string,
  allow: boolean,
): Promise<NightActionResult<NightSnapshot>> {
  try {
    const client = await authenticatedClient();
    return {
      ok: true,
      data: await setNightLogPermission(
        client,
        z.uuid().parse(ownerId),
        z.uuid().parse(loggerId),
        z.boolean().parse(allow),
      ),
    };
  } catch {
    return {
      ok: false,
      error: 'Couldn’t update logging access. Check your connection and refresh the group.',
    };
  }
}

export async function addGuestAction(input: unknown): Promise<NightActionResult<NightSnapshot>> {
  const parsed = addManagedGuestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Enter a guest name and valid plan.' };
  try {
    const client = await authenticatedClient();
    return {
      ok: true,
      data: await addManagedGuest(
        client,
        parsed.data.nightId,
        parsed.data.guest.displayName,
        parsed.data.guest.planItems,
        parsed.data.requestKey,
      ),
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : 'Only the host can add a managed guest.',
    };
  }
}

export async function removeGuestAction(input: unknown): Promise<NightActionResult<NightSnapshot>> {
  const parsed = removeManagedGuestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'That managed guest is invalid.' };
  try {
    const client = await authenticatedClient();
    return { ok: true, data: await removeManagedGuest(client, parsed.data.memberId) };
  } catch {
    return { ok: false, error: 'Only the host can remove a managed guest.' };
  }
}

export async function extendNightAction(input: unknown): Promise<NightActionResult<NightSnapshot>> {
  const parsed = extendNightSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'That extension is invalid.' };
  try {
    const client = await authenticatedClient();
    return { ok: true, data: await extendNight(client, parsed.data.nightId, parsed.data.minutes) };
  } catch {
    return { ok: false, error: 'Only the host can extend an active night within 24 hours.' };
  }
}

export async function endNightAction(input: unknown): Promise<NightActionResult<NightSnapshot>> {
  const parsed = endNightSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'That night is invalid.' };
  try {
    const client = await authenticatedClient();
    return { ok: true, data: await endNight(client, parsed.data.nightId) };
  } catch {
    return { ok: false, error: 'Only the host can end this night.' };
  }
}

export async function leaveNightAction(input: unknown): Promise<NightActionResult<undefined>> {
  const parsed = leaveNightSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'That night is invalid.' };
  try {
    const client = await authenticatedClient();
    await leaveNight(client, parsed.data.nightId);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: 'The host cannot leave an active night.' };
  }
}
