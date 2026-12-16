import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNow } from '@/hooks/use-night';
import { Text, View, type ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import {
  formatNightDateTime,
  resolveWallTimeInTimeZone,
  safeTimeZone,
  wallClockFromInstant,
  type StartNightInput,
} from '@dwd/core';
import { DataAccessError, startNightOut } from '@dwd/data';
import { Disclosure } from '@/components/disclosure';
import { Choice } from '@/components/choice';
import { DateTimeField } from '@/components/date-time-field';
import { PlanEditor } from '@/components/plan-editor';
import { SharedBottleFields } from '@/components/shared-bottle-fields';
import { newBottleDraft } from '@/lib/night-features';
import { Action, PrimaryButton } from '@/components/primary-button';
import { Notice, Panel, Screen, ScreenHeading } from '@/components/screen';
import { SettingsRow } from '@/components/settings-row';
import { TextField } from '@/components/text-field';
import { actorClient } from '@/lib/actor-client';
import { withRequestTimeout } from '@/lib/request-timeout';
import {
  materializeNightDraft,
  newNightDraft,
  nightDraftKey,
  recoverNightSetup,
  completeNightSetup,
  type NightDraft,
} from '@/lib/night-draft';
import { useSupabase } from '@/providers/supabase-provider';
import { useTheme } from '@/providers/theme-provider';
import { useConnectivity } from '@/providers/connectivity-provider';
import { ensureNightInvite } from '@/lib/automatic-invite';
import { nativeQuickOffer, nativeQuickStore } from '@/lib/quick-log';

export default function NewNightScreen() {
  const { session } = useSupabase();
  return session ? <Setup key={session.user.id} owner={session.user.id} /> : null;
}
function Setup({ owner }: { owner: string }) {
  const { client, session } = useSupabase();
  const { online } = useConnectivity();
  const currentOwner = useRef(owner);
  useLayoutEffect(() => {
    currentOwner.current = session?.user.id ?? '';
  }, [session]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);
  const { colors, typography } = useTheme();
  const [draft, setDraft] = useState<NightDraft>(() => newNightDraft(owner, Crypto.randomUUID()));
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [storageIssue, setStorageIssue] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editors, setEditors] = useState(new Set<string>());
  const editing = editors.size > 0;
  function editorChanged(id: string, open: boolean) {
    setEditors((previous) => {
      const next = new Set(previous);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  const now = useNow();
  const inFlight = useRef(false);
  const attempt = useRef<StartNightInput | null>(null);
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [draft.step]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = recoverNightSetup(globalThis.localStorage, owner);
        if (saved) {
          setDraft(saved);
          setRestored(true);
          if (saved.attempt) attempt.current = saved.attempt;
        }
      } catch {
        setUnreadable(true);
        setStorageIssue("Couldn't open your unfinished night. Try again.");
      }
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [owner]);
  useEffect(() => {
    if (!ready || storageIssue || !draft.attempt) return;
    try {
      globalThis.localStorage.setItem(nightDraftKey(owner), JSON.stringify(draft));
    } catch {
      queueMicrotask(() =>
        setStorageIssue("Couldn't save your night. Keep this screen open and try again."),
      );
    }
  }, [draft, ready, owner, storageIssue]);
  function edit(patch: Partial<NightDraft>) {
    if (busy || attempt.current) return;
    setDraft((value) => ({ ...value, ...patch }));
    setIssue(null);
  }
  function discard() {
    if (attempt.current) return;
    try {
      globalThis.localStorage.removeItem(nightDraftKey(owner));
      setDraft(newNightDraft(owner, Crypto.randomUUID()));
      setRestored(false);
      setStorageIssue(null);
      setUnreadable(false);
      setIssue(null);
    } catch {
      setStorageIssue("Couldn't clear setup. Try again.");
    }
  }
  function review() {
    if (editing) return;
    try {
      materializeNightDraft(draft);
      edit({ step: 3 });
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Check the night details.');
    }
  }
  async function start() {
    if (!client || !session || inFlight.current || storageIssue) return;
    if (online === false) {
      setIssue('Connect to the internet to start your night.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setIssue(null);
    try {
      const command = attempt.current ?? materializeNightDraft(draft);
      attempt.current = command;
      const next = { ...draft, attempt: command };
      setDraft(next);
      globalThis.localStorage.setItem(nightDraftKey(owner), JSON.stringify(next));
      const result = await withRequestTimeout((signal) =>
        startNightOut(actorClient(client, session.access_token, signal), command, true),
      );
      if (command.withPeople && result.snapshot.night.status === 'active') {
        // The night already exists if invitation delivery fails. Its saved
        // operation resumes automatically when Invite opens again.
        void ensureNightInvite(
          globalThis.localStorage,
          actorClient(client, session.access_token),
          owner,
          result.nightId,
        ).catch(() => undefined);
      }
      if (currentOwner.current !== owner || !mounted.current) return;
      attempt.current = null;
      const offer = nativeQuickOffer(owner, 'create', result.nightId);
      if (offer) {
        const store = nativeQuickStore(offer.scope);
        const intent = store.getSnapshot().record.intent;
        if (intent && intent.accountId === owner) {
          store.setIntent({ ...intent, nightId: result.nightId, destination: 'choose' });
          if (!store.getSnapshot().saved)
            throw new Error('Couldn’t save the destination. Retry this setup.');
          completeNightSetup(globalThis.localStorage, next, result.nightId);
          router.replace({
            pathname: '/quick-transfer',
            params: {
              scope: offer.scope === 'guest' ? 'guest' : 'account',
              sessionId: offer.sessionId,
              nightId: result.nightId,
            },
          });
          return;
        }
      }
      try {
        completeNightSetup(globalThis.localStorage, next, result.nightId);
      } catch {
        /* The creation key remains retry-safe. */
      }
      router.replace(
        `/night/${result.nightId}${result.snapshot.night.status === 'ended' ? '/summary' : command.withPeople ? '/invite' : ''}`,
      );
    } catch (error) {
      if (
        currentOwner.current === owner &&
        mounted.current &&
        error instanceof DataAccessError &&
        error.code === '22023'
      ) {
        attempt.current = null;
        setDraft((value) => ({ ...value, attempt: null, step: 1 }));
        try {
          globalThis.localStorage.removeItem(nightDraftKey(owner));
        } catch {
          setStorageIssue("Couldn't clear setup. Try again.");
        }
        setIssue('The night could not start. Update its details and try again.');
        return;
      }
      if (currentOwner.current === owner && mounted.current)
        setIssue("Couldn't start your night. Try again when you're online.");
    } finally {
      inFlight.current = false;
      if (currentOwner.current === owner && mounted.current) setBusy(false);
    }
  }
  let end = new Date(now);
  try {
    end = new Date(resolveWallTimeInTimeZone(draft.date, draft.time, draft.timezone));
  } catch {
    /* Review explains invalid wall times. */
  }
  const zone = safeTimeZone(draft.timezone);
  const frozen = busy || Boolean(draft.attempt);
  const steps = ['Night details', 'Your plan', 'Review night'];
  const updateGuest = (clientId: string, patch: Partial<NightDraft['guests'][number]>) =>
    edit({ guests: draft.guests.map((g) => (g.clientId === clientId ? { ...g, ...patch } : g)) });
  return (
    <Screen insetTop={false} scrollRef={scrollRef} contentStyle={{ gap: 20 }}>
      <View style={{ gap: 16 }}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Night setup"
          accessibilityValue={{ min: 1, max: 3, now: draft.step, text: `Step ${draft.step} of 3` }}
          style={{ flexDirection: 'row', gap: 8 }}
        >
          {[1, 2, 3].map((step) => (
            <View
              key={step}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: step <= draft.step ? colors.primary : colors.border,
              }}
            />
          ))}
        </View>
        <ScreenHeading title={steps[draft.step - 1] ?? 'Make a plan'} />
      </View>
      {restored || storageIssue ? (
        <Panel>
          {restored ? <Notice message="Your night hasn't finished starting." /> : null}
          {storageIssue ? <Notice error message={storageIssue} /> : null}
          {storageIssue && !unreadable ? (
            <PrimaryButton
              label="Try again"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                try {
                  globalThis.localStorage.setItem(nightDraftKey(owner), JSON.stringify(draft));
                  setStorageIssue(null);
                } catch {
                  setStorageIssue("Couldn't save your night. Try again.");
                }
              }}
            />
          ) : null}
          <PrimaryButton
            label="Discard setup"
            variant="quiet"
            disabled={frozen}
            onPress={discard}
          />
        </Panel>
      ) : null}
      {draft.attempt ? <Notice message="Try again to finish starting your night." /> : null}
      {draft.step === 1 ? (
        <>
          <View style={{ gap: 16 }}>
            <TextField
              label="Night name"
              value={draft.title}
              maxLength={80}
              editable={!frozen}
              onChangeText={(title) => edit({ title })}
            />
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>End in</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([1, 2, 3, 4] as const).map((hours) => (
                <View key={hours} style={{ flex: 1, minWidth: 60 }}>
                  <Action
                    label={`End in ${hours} hour${hours > 1 ? 's' : ''}`}
                    disabled={frozen}
                    selected={draft.durationHours === hours}
                    onPress={() =>
                      edit({
                        ...wallClockFromInstant(new Date(Date.now() + hours * 3_600_000), zone),
                        durationHours: hours,
                      })
                    }
                    style={{
                      minHeight: 52,
                      paddingVertical: 12,
                      paddingHorizontal: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor:
                        draft.durationHours === hours ? colors.selectedBorder : colors.outline,
                      backgroundColor:
                        draft.durationHours === hours ? colors.primarySoft : colors.surface,
                    }}
                  >
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {hours}h
                    </Text>
                  </Action>
                </View>
              ))}
            </View>
            <Disclosure
              title="Choose end time"
              detail={formatNightDateTime(end, zone)}
              disabled={frozen}
            >
              <DateTimeField
                label="End date"
                mode="date"
                value={end}
                timezone={zone}
                disabled={frozen}
                onChange={(date) =>
                  edit({ ...wallClockFromInstant(date, zone), durationHours: null })
                }
              />
              <DateTimeField
                label="End time"
                mode="time"
                value={end}
                timezone={zone}
                disabled={frozen}
                onChange={(date) =>
                  edit({ ...wallClockFromInstant(date, zone), durationHours: null })
                }
              />
              <TextField
                label="Time zone"
                value={draft.timezone}
                maxLength={80}
                editable={!frozen}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={(timezone) => edit({ timezone, durationHours: null })}
              />
            </Disclosure>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <View style={{ flexGrow: 1, flexBasis: 138 }}>
              <Choice
                compact
                label="With friends"
                selected={draft.withPeople}
                disabled={frozen}
                onPress={() => edit({ withPeople: true })}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 138 }}>
              <Choice
                compact
                label="Just me"
                selected={!draft.withPeople}
                disabled={frozen}
                onPress={() => edit({ withPeople: false })}
              />
            </View>
          </View>
          <PrimaryButton
            label="Continue"
            disabled={!ready || frozen || !draft.title.trim()}
            onPress={() => edit({ step: 2 })}
          />
        </>
      ) : draft.step === 2 ? (
        <>
          {draft.withPeople ? (
            <SettingsRow
              label="Start with a shared bottle"
              value={Boolean(draft.bottle)}
              disabled={frozen || editing}
              onChange={(value) =>
                edit({ bottle: value ? newBottleDraft(Crypto.randomUUID()) : null })
              }
            />
          ) : null}
          {draft.withPeople && draft.bottle ? (
            <SharedBottleFields
              draft={draft.bottle}
              disabled={frozen}
              error={Boolean(issue)}
              onChange={(patch) => {
                if (draft.bottle) edit({ bottle: { ...draft.bottle, ...patch } });
              }}
            />
          ) : (
            <PlanEditor
              mode={draft.mode}
              items={draft.items}
              disabled={frozen || (editing && !editors.has('host'))}
              onEditingChange={(open) => editorChanged('host', open)}
              onModeChange={(mode) => edit({ mode })}
              onChange={(items) => edit({ items })}
            />
          )}
          {draft.withPeople ? (
            <>
              <Disclosure
                title="Log for a guest"
                {...(draft.guests.length ? { detail: `${draft.guests.length} added` } : {})}
                defaultExpanded={draft.guests.length > 0}
                disabled={frozen || editing}
              >
                <Notice message="Invite friends when you start. They choose their drinks and you can log for them. Only add guests who agree to tracking without an account." />
                {draft.guests.map((guest) => (
                  <Panel key={guest.clientId}>
                    <TextField
                      label="Guest name"
                      value={guest.displayName}
                      maxLength={60}
                      editable={!frozen}
                      onChangeText={(displayName) => updateGuest(guest.clientId, { displayName })}
                    />
                    <PlanEditor
                      mode={guest.mode}
                      items={guest.items}
                      disabled={frozen || (editing && !editors.has(guest.clientId))}
                      onEditingChange={(open) => editorChanged(guest.clientId, open)}
                      onModeChange={(mode) => updateGuest(guest.clientId, { mode })}
                      onChange={(items) => updateGuest(guest.clientId, { items })}
                    />
                    <SettingsRow
                      label="They agreed to me recording their drinks"
                      value={guest.consent}
                      disabled={frozen}
                      onChange={(consent) => updateGuest(guest.clientId, { consent })}
                    />
                    <PrimaryButton
                      label="Remove guest"
                      variant="danger"
                      disabled={frozen || editing}
                      onPress={() =>
                        edit({ guests: draft.guests.filter((g) => g.clientId !== guest.clientId) })
                      }
                    />
                  </Panel>
                ))}
                <PrimaryButton
                  label="Add guest"
                  icon="person-add-outline"
                  variant="secondary"
                  disabled={frozen || editing || draft.guests.length >= 20}
                  onPress={() =>
                    edit({
                      guests: [
                        ...draft.guests,
                        {
                          clientId: Crypto.randomUUID(),
                          displayName: '',
                          mode: 'unselected',
                          items: [],
                          consent: false,
                        },
                      ],
                    })
                  }
                />
              </Disclosure>
            </>
          ) : null}
          <PrimaryButton label="Review night" disabled={frozen || editing} onPress={review} />
          <PrimaryButton
            label="Back to details"
            variant="quiet"
            disabled={frozen || editing}
            onPress={() => edit({ step: 1 })}
          />
        </>
      ) : (
        <>
          <Panel>
            <Text style={typography.sectionTitle}>{draft.title}</Text>
            <Text style={typography.body}>Ends {formatNightDateTime(end, zone)}</Text>
            <Text style={typography.body}>
              {draft.withPeople
                ? draft.guests.length
                  ? `With friends · ${draft.guests.length} ${draft.guests.length === 1 ? 'guest' : 'guests'} you log for`
                  : 'With friends · invite when you start'
                : 'Solo night'}
            </Text>
            <PrimaryButton
              label="Edit details"
              variant="quiet"
              disabled={frozen}
              onPress={() => edit({ step: 1 })}
            />
          </Panel>
          {draft.withPeople && draft.bottle ? (
            <Panel>
              <Text style={typography.sectionTitle}>{draft.bottle.label}</Text>
              <Text style={typography.body}>
                {draft.bottle.volumeMl} ml · {draft.bottle.abvPercent}% · {draft.bottle.pourMl} ml
                per drink
              </Text>
              <Text style={typography.body}>
                {draft.bottle.defaultQuantity} planned for you · friends choose their own drinks
              </Text>
            </Panel>
          ) : null}
          {[
            ...(draft.withPeople && draft.bottle
              ? []
              : [{ displayName: 'Your plan', mode: draft.mode, items: draft.items }]),
            ...(draft.withPeople ? draft.guests : []),
          ].map((person, index) => (
            <Panel key={index}>
              <Text style={typography.sectionTitle}>{person.displayName}</Text>
              {person.mode === 'water_only' ? (
                <Text style={typography.body}>Chaser only</Text>
              ) : (
                person.items.map((item, i) => (
                  <View
                    key={i}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 14,
                      paddingVertical: 12,
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                    }}
                  >
                    <Text
                      style={{ ...typography.sectionTitle, color: colors.primary, minWidth: 36 }}
                    >
                      {item.plannedQuantity}
                    </Text>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
                        {item.label}
                      </Text>
                      <Text style={typography.body}>
                        {item.volumeMl} ml · {item.abvPercent}%
                      </Text>
                      {item.isQuickLog ? (
                        <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '600' }}>
                          Main drink
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </Panel>
          ))}
          <PrimaryButton
            label={draft.attempt ? 'Try again' : 'Start night'}
            icon="moon-outline"
            busy={busy}
            busyLabel="Starting night"
            disabled={Boolean(storageIssue)}
            onPress={() => void start()}
          />
          <PrimaryButton
            label="Edit people & plans"
            variant="quiet"
            disabled={frozen}
            onPress={() => edit({ step: 2 })}
          />
        </>
      )}
      {issue ? <Notice error message={issue} /> : null}
    </Screen>
  );
}
