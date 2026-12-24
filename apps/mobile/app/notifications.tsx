import { useEffect, useState } from 'react';
import { Linking, RefreshControl, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SettingsRow } from '@/components/settings-row';
import { Ionicons } from '@expo/vector-icons';
import { ReminderSettings } from '@/components/reminder-settings';
import { notificationCopy } from '@dwd/core';
import { acknowledgeNotification, getMyNotificationEvents } from '@dwd/data';
import { Action, PrimaryButton } from '@/components/primary-button';
import { LoadingPanel, Notice, Panel, RetryPanel } from '@/components/screen';
import { TourScreen, TourTarget } from '@/components/tour-screen';

import { useAccountQuery } from '@/hooks/use-account-query';
import { useNightAction } from '@/hooks/use-night-action';
import { useSupabase } from '@/providers/supabase-provider';
import { useNotifications } from '@/providers/notifications-provider';
import { useTheme } from '@/providers/theme-provider';
import { actorClient } from '@/lib/actor-client';
import { deviceNotificationStatus, notificationRoute } from '@/lib/native-notifications';
import { withRequestTimeout } from '@/lib/request-timeout';

export default function NotificationsScreen() {
  const push = useNotifications();
  const query = useAccountQuery(getMyNotificationEvents);
  const action = useNightAction(query.refresh);
  const { client, session } = useSupabase();
  const { colors, typography } = useTheme();
  const router = useRouter();
  const [settingsIssue, setSettingsIssue] = useState<string | null>(null);
  const unread = query.data?.filter((event) => !event.acknowledgedAt).length ?? 0;
  const refresh = query.refresh;
  useEffect(() => {
    if (push.version) void refresh();
  }, [push.version, refresh]);
  return (
    <TourScreen
      route="/notifications"
      hidePermissionReminder
      insetTop={false}
      refreshControl={
        <RefreshControl
          refreshing={query.refreshing}
          onRefresh={() => void query.refresh(true)}
          tintColor={colors.primary}
        />
      }
    >
      <TourTarget id="notifications">
        <Panel style={{ paddingHorizontal: 16, paddingVertical: 4, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <SettingsRow
                label="This phone"
                icon="notifications-outline"
                value={push.enabled && push.state !== 'denied'}
                disabled={push.busy || (push.state === 'denied' && !push.canAskAgain)}
                onChange={(value) => void (value ? push.enable() : push.disable())}
              />
            </View>
            <Text style={{ color: colors.muted }}>{deviceNotificationStatus(push)}</Text>
          </View>
          {push.state === 'denied' ? (
            <>
              <Notice message="Allow notifications for DWD in your phone settings." />
              <PrimaryButton
                label="Open phone settings"
                variant="quiet"
                onPress={() => {
                  setSettingsIssue(null);
                  void Linking.openSettings().catch(() =>
                    setSettingsIssue('Open phone settings and choose DWD > Notifications.'),
                  );
                }}
              />
              {push.enabled ? (
                <PrimaryButton
                  label="Turn off notifications"
                  busy={push.busy}
                  variant="quiet"
                  onPress={() => void push.disable()}
                />
              ) : null}
            </>
          ) : null}
          {push.state === 'unavailable' || push.state === 'pending' ? (
            <PrimaryButton
              label="Try again"
              busy={push.busy}
              variant="quiet"
              onPress={() => void push.retry()}
            />
          ) : null}
          {push.issue ? <Notice error message={push.issue} /> : null}
          {settingsIssue ? <Notice error message={settingsIssue} /> : null}
        </Panel>
      </TourTarget>
      <ReminderSettings key={session?.user.id} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <Text accessibilityRole="header" style={typography.sectionTitle}>
          Inbox
        </Text>
        {unread > 0 ? (
          <Text
            style={{
              color: colors.primary,
              backgroundColor: colors.primarySoft,
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 12,
              fontSize: 14,
              fontWeight: '600',
            }}
          >
            {unread} unread
          </Text>
        ) : null}
      </View>
      {!query.data ? (
        query.issue ? (
          <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
        ) : (
          <LoadingPanel />
        )
      ) : query.data.length === 0 ? (
        <View style={{ paddingVertical: 30, alignItems: 'center', gap: 12 }}>
          <Ionicons name="mail-open-outline" size={40} color={colors.muted} accessible={false} />
          <Text style={typography.body}>You’re all caught up</Text>
        </View>
      ) : (
        <Panel style={{ gap: 0 }}>
          {query.data.map((event, index) => {
            const { title, body } = notificationCopy(event);
            return (
              <View
                key={event.id}
                style={{
                  paddingVertical: 16,
                  gap: 10,
                  borderTopWidth: index ? 0.5 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <Action
                  label={[event.acknowledgedAt ? 'Read' : 'Unread', title, body]
                    .filter(Boolean)
                    .join('. ')}
                  disabled={action.busy}
                  onPress={() => {
                    if (!client || !session) return;
                    // Viewing an event must not depend on a successful write.
                    router.push(notificationRoute(event) as Href);
                    if (!event.acknowledgedAt)
                      void action.run(() =>
                        withRequestTimeout((signal) =>
                          acknowledgeNotification(
                            actorClient(client, session.access_token, signal),
                            event.id,
                          ),
                        ),
                      );
                  }}
                  style={{ gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    {!event.acknowledgedAt ? (
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 4,
                          backgroundColor: colors.primary,
                        }}
                      />
                    ) : null}
                    <Text
                      style={{
                        ...typography.body,
                        flex: 1,
                        color: colors.text,
                        fontWeight: event.acknowledgedAt ? '400' : '600',
                      }}
                    >
                      {title}
                    </Text>
                  </View>
                  {body ? <Text style={typography.body}>{body}</Text> : null}
                  <Text style={typography.body}>
                    {new Date(event.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </Text>
                </Action>
                {!event.acknowledgedAt ? (
                  <PrimaryButton
                    label="Mark read"
                    variant="quiet"
                    disabled={action.busy}
                    onPress={() => {
                      if (client && session)
                        void action.run(() =>
                          acknowledgeNotification(
                            actorClient(client, session.access_token),
                            event.id,
                          ),
                        );
                    }}
                  />
                ) : null}
              </View>
            );
          })}
        </Panel>
      )}
      {query.issue && query.data ? (
        <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
      ) : null}
      {action.issue ? <Notice error message={action.issue} /> : null}
    </TourScreen>
  );
}
