import type { MemberSnapshot, Night, NightMember, NightSnapshot } from '../types/domain';

export interface PermissionContext {
  actorUserId: string;
  actorMembership: NightMember | null;
  targetMember: NightMember;
  night: Pick<Night, 'hostUserId' | 'status'>;
}

export function canUserReadNight(
  actorUserId: string,
  memberships: readonly NightMember[],
): boolean {
  return memberships.some((member) => member.userId === actorUserId && member.leftAt === null);
}

export function canUserManageMember(context: PermissionContext): boolean {
  return (
    context.actorMembership?.leftAt === null &&
    context.targetMember.memberType === 'guest' &&
    context.targetMember.leftAt === null &&
    context.targetMember.managedByUserId === context.actorUserId &&
    context.night.hostUserId === context.actorUserId
  );
}

export function canUserEditPlan(context: PermissionContext): boolean {
  if (context.actorMembership?.leftAt !== null) return false;
  if (
    context.targetMember.memberType === 'account' &&
    context.targetMember.userId === context.actorUserId &&
    context.targetMember.leftAt === null
  ) {
    return true;
  }
  return canUserManageMember(context);
}

export function canUserLogForMember(context: PermissionContext): boolean {
  const { actorMembership: actor, actorUserId, targetMember: target, night } = context;
  if (
    night.status !== 'active' ||
    actor?.leftAt !== null ||
    actor.userId !== actorUserId ||
    actor.nightId !== target.nightId ||
    target.leftAt !== null
  )
    return false;
  if (target.memberType === 'guest') return canUserManageMember(context);
  return (
    target.userId !== null &&
    (target.userId === actorUserId ||
      night.hostUserId === actorUserId ||
      target.loggingGrantedToMe === true)
  );
}

// Keep people you can interact with ahead of your own summary and past members.
export function groupRoster(snapshot: NightSnapshot) {
  const priority = (m: MemberSnapshot) => {
    if (m.leftAt) return 3;
    if (m.id === snapshot.currentMemberId) return 2;
    if (m.memberType === 'guest' && m.managedByUserId !== snapshot.currentUserId) return 1;
    if (m.role === 'host' && !m.loggingGrantedToMe) return 1;
    return 0;
  };
  return [...snapshot.members].sort((a, b) => priority(a) - priority(b));
}

export function canGrantLogging(snapshot: NightSnapshot, member: NightMember): boolean {
  return (
    snapshot.night.status === 'active' &&
    member.nightId === snapshot.night.id &&
    member.leftAt === null &&
    member.memberType === 'account' &&
    member.userId !== null &&
    member.userId !== snapshot.currentUserId &&
    member.userId !== snapshot.night.hostUserId
  );
}

export function canUserDeleteLog(
  context: PermissionContext,
  logActorUserId: string | null,
): boolean {
  return (
    canUserLogForMember(context) &&
    (context.targetMember.userId === context.actorUserId || logActorUserId === context.actorUserId)
  );
}

export function canUserCreateManagedGuest(
  actorUserId: string,
  night: Pick<Night, 'hostUserId' | 'status'>,
  actorMembership: NightMember | null,
): boolean {
  return (
    night.status === 'active' &&
    night.hostUserId === actorUserId &&
    actorMembership?.role === 'host' &&
    actorMembership.leftAt === null
  );
}

export function canUserEndOrExtendNight(
  actorUserId: string,
  night: Pick<Night, 'hostUserId' | 'status'>,
): boolean {
  return night.status === 'active' && night.hostUserId === actorUserId;
}

export function canUserLeaveNight(
  actorUserId: string,
  night: Pick<Night, 'hostUserId' | 'status'>,
  membership: NightMember,
): boolean {
  return (
    night.status === 'active' &&
    night.hostUserId !== actorUserId &&
    membership.userId === actorUserId &&
    membership.leftAt === null
  );
}
