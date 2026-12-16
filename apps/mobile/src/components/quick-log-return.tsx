import { useRouter } from 'expo-router';
import { quickSessionForNight, quickTransferSource } from '@dwd/core';
import { useQuickLog } from '@/hooks/use-quick-log';
import { useSupabase } from '@/providers/supabase-provider';
import { PrimaryButton } from './primary-button';

export function QuickLogReturn({
  nightId,
  memberId,
  now,
}: {
  nightId: string;
  memberId: string;
  now: number;
}) {
  const own = useQuickLog();
  const guest = useQuickLog(true);
  const { session: account } = useSupabase();
  const router = useRouter();
  const session = quickSessionForNight(
    [...own.state.record.sessions, ...guest.state.record.sessions].filter(
      (item) => !item.claimedBy || item.claimedBy === account?.user.id,
    ),
    nightId,
    memberId,
  );
  if (!account) return null;
  const candidate = quickTransferSource(
    [own.state, guest.state].filter((s) => !s.blocked).map((s) => s.record),
    account.user.id,
    nightId,
    now,
  );
  if (candidate)
    return (
      <PrimaryButton
        label="Add entries from Quick Log"
        variant="secondary"
        onPress={() =>
          router.push({
            pathname: '/quick-transfer',
            params: {
              scope: candidate.scope === 'guest' ? 'guest' : 'account',
              sessionId: candidate.id,
              nightId,
            },
          })
        }
      />
    );
  if (!session) return null;
  return (
    <PrimaryButton
      label="Back to Quick Log"
      variant="quiet"
      onPress={() =>
        router.dismissTo({
          pathname: '/quick-log',
          params: { scope: session.scope === 'guest' ? 'guest' : 'account', sessionId: session.id },
        })
      }
    />
  );
}
