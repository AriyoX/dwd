import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import type { NightSnapshot } from '@dwd/core';
import {
  canGrantLogging,
  groupRoster,
  hasQuickLogs,
  quickCountLabel,
  quickCounts,
  quickTotalsLabel,
} from '@dwd/core';
import { removeManagedGuest, setNightLogPermission } from '@dwd/data';
import { useNightAction } from '@/hooks/use-night-action';
import { confirmAction } from '@/lib/confirm';
import { nightAccess } from '@/lib/night-features';
import { useSupabase } from '@/providers/supabase-provider';
import { useTheme } from '@/providers/theme-provider';
import { useCheckIns } from './night-check-ins';
import { Action, PrimaryButton } from './primary-button';
import { Notice, Panel } from './screen';

export function NightPeople({
  snapshot,
  busy,
  refresh,
  onSelectLogger,
  onInvite,
}: {
  snapshot: NightSnapshot;
  busy: boolean;
  refresh: () => Promise<void>;
  onSelectLogger: (id: string) => void;
  onInvite?: (() => void) | undefined;
}) {
  const router = useRouter();
  const { client } = useSupabase();
  const { colors, typography } = useTheme();
  const action = useNightAction(refresh);
  const checkIns = useCheckIns(snapshot, refresh);
  const { canAddGuest } = nightAccess(snapshot);
  const disabled = busy || action.busy || checkIns.busy;
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 12,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text accessibilityRole="header" style={typography.sectionTitle}>
          Group
        </Text>
        <Text style={typography.body}>
          {snapshot.members.filter((person) => !person.leftAt).length} here
        </Text>
      </View>
      {(onInvite || canAddGuest) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {onInvite && (
            <View style={{ flexGrow: 1, flexBasis: 144 }}>
              <PrimaryButton
                label="Share invite"
                icon="share-outline"
                disabled={disabled}
                onPress={onInvite}
              />
            </View>
          )}
          {canAddGuest && (
            <View style={{ flexGrow: 1, flexBasis: 144 }}>
              <PrimaryButton
                label="Add person"
                icon="person-add-outline"
                variant="secondary"
                disabled={disabled}
                onPress={() => router.push(`/night/${snapshot.night.id}/guest`)}
              />
            </View>
          )}
        </View>
      )}
      {snapshot.currentUserId !== snapshot.night.hostUserId && (
        <Text style={typography.body}>The host can log for everyone.</Text>
      )}
      <Panel style={{ gap: 0, paddingHorizontal: 16, paddingVertical: 2, borderWidth: 0 }}>
        {groupRoster(snapshot).map((member, index) => {
          const access = nightAccess(snapshot, member.id);
          const earlier = quickCounts(member.quickLogs ?? []);
          const drinks =
            member.drinkLogs.filter((entry) => !entry.deletedAt).length + earlier.drink;
          const chasers =
            member.waterLogs.filter((entry) => !entry.deletedAt).length + earlier.chaser;
          const plan = member.planItems.filter((item) => !item.archivedAt);
          return (
            <View
              key={member.id}
              style={{
                gap: 12,
                paddingVertical: 16,
                borderTopWidth: index === 0 ? 0 : 0.5,
                borderColor: colors.border,
              }}
            >
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                <View
                  accessible={false}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: colors.surfaceSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: colors.muted, fontSize: 17, fontWeight: '600' }}>
                    {member.displayName.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
                    {member.displayName}
                    {member.userId === snapshot.currentUserId ? ' (you)' : ''}
                  </Text>
                  <Text style={typography.body}>
                    {member.leftAt !== null
                      ? 'Left the night'
                      : member.memberType === 'guest'
                        ? access.canManage
                          ? 'You log for them'
                          : 'Host logs for them'
                        : member.canLogForMe
                          ? 'Can log for you'
                          : member.planSetupCompletedAt === null
                            ? 'No plan yet'
                            : !plan.length
                              ? 'Chaser only'
                              : `${plan.reduce((sum, p) => sum + p.plannedQuantity, 0)} planned`}
                  </Text>
                </View>
                {member.role === 'host' && <Text style={typography.body}>Host</Text>}
              </View>
              <Text
                style={{
                  color: colors.text,
                  fontSize: 16,
                  fontWeight: '500',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {quickTotalsLabel(drinks, chasers)}
              </Text>
              {hasQuickLogs(member.quickLogs) ? (
                <Text style={typography.body}>
                  Earlier · {quickCountLabel(member.quickLogs ?? [])}
                </Text>
              ) : null}
              {access.canLog && member.id !== snapshot.currentMemberId ? (
                <PrimaryButton
                  label={`Log for ${member.displayName}`}
                  icon="add-outline"
                  disabled={disabled}
                  onPress={() => onSelectLogger(member.id)}
                />
              ) : null}
              {canGrantLogging(snapshot, member) ? (
                <PrimaryButton
                  label={
                    member.canLogForMe
                      ? `Revoke ${member.displayName}’s access`
                      : `Let ${member.displayName} log for me`
                  }
                  variant="secondary"
                  disabled={disabled}
                  onPress={() =>
                    void (async () => {
                      if (!client || disabled) return;
                      const allow = !member.canLogForMe;
                      if (
                        !(await confirmAction(
                          allow
                            ? `Let ${member.displayName} log for you?`
                            : `Stop ${member.displayName} logging for you?`,
                          allow
                            ? 'They can add drinks from your plan and chasers for this night. You can revoke access in Group.'
                            : 'Their earlier entries stay in your log.',
                          allow ? 'Allow for this night' : 'Revoke access',
                          !allow,
                        ))
                      )
                        return;
                      await action.run(
                        () =>
                          setNightLogPermission(client, snapshot.currentMemberId, member.id, allow),
                        allow
                          ? `${member.displayName} can now log for you.`
                          : `${member.displayName} can no longer log for you.`,
                      );
                    })()
                  }
                />
              ) : null}
              {access.canCheckIn ? (
                <PrimaryButton
                  label={member.memberType === 'guest' ? 'Ask host to check in' : 'Check in'}
                  icon="chatbubble-outline"
                  variant="quiet"
                  busy={checkIns.busy && checkIns.sendingMemberId === member.id}
                  busyLabel="Sending check-in"
                  disabled={disabled}
                  onPress={() => void checkIns.send(member.id)}
                />
              ) : null}
              {checkIns.feedbackMemberId === member.id && (checkIns.issue || checkIns.notice) ? (
                <Notice
                  error={Boolean(checkIns.issue)}
                  message={checkIns.issue ?? checkIns.notice ?? ''}
                />
              ) : null}
              {access.canManage ? (
                <Action
                  label={`Manage ${member.displayName}`}
                  expanded={expanded === member.id}
                  disabled={disabled}
                  onPress={() => setExpanded(expanded === member.id ? null : member.id)}
                  style={{ minHeight: 48, flexDirection: 'row', gap: 10, alignItems: 'center' }}
                >
                  <Text style={{ flex: 1, color: colors.primary, fontSize: 16 }}>
                    Manage {member.displayName}
                  </Text>
                  <Ionicons
                    name={expanded === member.id ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.primary}
                    accessible={false}
                  />
                </Action>
              ) : null}
              {access.canManage && expanded === member.id ? (
                <>
                  <PrimaryButton
                    label="Shared bottles"
                    icon="wine-outline"
                    variant="quiet"
                    disabled={disabled}
                    onPress={() =>
                      router.push({
                        pathname: `/night/${snapshot.night.id}/bottles`,
                        params: { memberId: member.id },
                      })
                    }
                  />
                  <PrimaryButton
                    label="Edit plan"
                    variant="quiet"
                    disabled={disabled}
                    onPress={() =>
                      router.push({
                        pathname: `/night/${snapshot.night.id}/plan`,
                        params: { memberId: member.id },
                      })
                    }
                  />
                  <PrimaryButton
                    label={`Remove ${member.displayName}`}
                    variant="danger"
                    disabled={disabled}
                    onPress={() => {
                      void (async () => {
                        if (
                          !client ||
                          disabled ||
                          !(await confirmAction(
                            `Remove ${member.displayName}?`,
                            'You will stop logging for them. Their past entries stay in the night recap.',
                            'Remove person',
                            true,
                          ))
                        )
                          return;
                        await action.run(
                          () => removeManagedGuest(client, member.id),
                          `${member.displayName} removed. Past entries stay saved.`,
                        );
                      })();
                    }}
                  />
                </>
              ) : null}
            </View>
          );
        })}
      </Panel>
      {action.issue ? <Notice error message={action.issue} /> : null}
      {action.notice ? <Notice dismissible message={action.notice} /> : null}
    </View>
  );
}
