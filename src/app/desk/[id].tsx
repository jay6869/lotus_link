import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, Card, Chips, confirm, EmptyState, ErrorState, ErrorText, Field, Figures, Group, Loading, Pill, Row, Screen, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ageText, formatTime, whenText } from '@/lib/care';
import { deskAction, deskQueue, VISIT_TEXT, VISIT_TONE, type DeskAction, type DeskPerson, type DeskQueue } from '@/lib/doctors';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf, withUnits } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { pace, turnAt } from '@/lib/turn';

const LATE = [0, 15, 30, 45, 60, 90].map((n) => ({ value: n, label: n ? `${n} min late` : 'On time' }));

/** At the counter: one evening's line. One button moves it on; everyone at home sees the same line. */
export default function Counter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { data, error, reload, refreshing, refresh } = useData<{ s: DeskQueue; now: number }>(async () => ({ s: await deskQueue(id), now: Date.now() }), [id], {
    live: profile?.id ?? null,
    wait: !profile,
  });
  useEvery(data?.s.status === 'open' ? 15000 : null, reload);
  /** What is being sent: an action, or the person it is about. */
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState('');

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const { s, now } = data;
  const q = s.queue;
  const open = s.status === 'open';
  const inside = s.people.find((p) => p.status === 'inside');
  const line = s.people.filter((p) => p.status === 'booked' || p.status === 'here');
  const missed = s.people.filter((p) => p.status === 'missed');
  const seen = s.people.filter((p) => p.status === 'seen');
  const next = line[0];

  async function act(action: DeskAction, person: DeskPerson | null = null, value: string | number | null = null) {
    if (busy) return false;
    setErr(null);
    setBusy(action === 'next' || !person ? action : person.id);
    try {
      await deskAction(id, action, person?.id ?? null, value);
      if (action === 'walk_in') setName('');
      await reload();
      return true;
    } catch (e) {
      setErr(errorText(e));
      // Somebody else at the counter may have moved the line on.
      reload();
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function close(action: 'end' | 'cancel') {
    const yes =
      action === 'end'
        ? await confirm(
            'End this session?',
            line.length ? trf('{0} people are still in line. They are told, and marked as not seen.', line.length) : 'Nobody is waiting any more.',
            'End session',
            line.length > 0
          )
        : await confirm('Cancel this session?', 'Everyone with a number is told at once and can pick another time.', 'Cancel session', true);
    if (yes && (await act(action))) router.replace('/desk');
  }

  let main: ReactNode = null;
  if (open && !q.arrived_at) main = <Button title="The doctor is here" icon="checkmark-circle-outline" onPress={() => act('arrived')} loading={busy === 'arrived'} />;
  else if (open && next)
    // The person on the button goes along with the tap, so two people at the counter can't skip someone.
    main = <Button title={trf(inside ? 'Next: number {0}' : 'Call number {0}', next.number)} icon="arrow-forward" onPress={() => act('next', next)} loading={busy === 'next'} />;
  else if (open && inside) main = <Button title="Finished with the last person" icon="checkmark-done-outline" onPress={() => act('next')} loading={busy === 'next'} />;
  else if (open) main = <Button title="End this session" icon="checkmark-done-outline" onPress={() => close('end')} loading={busy === 'end'} />;

  return (
    <Screen
      keyboard
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        main ? (
          <>
            <ErrorText text={err} />
            {main}
          </>
        ) : undefined
      }>
      <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
        <T v="title" header num>
          {!open
            ? s.status === 'cancelled'
              ? 'Session cancelled'
              : 'Session ended'
            : inside
              ? trf('Number {0} is inside', inside.number)
              : q.arrived_at
                ? 'Nobody is inside'
                : 'The doctor is not here yet'}
        </T>
        {inside ? <T raw>{about(inside, true)}</T> : null}
        <T v="small" raw>
          {whenText(q.starts_at)}
          {' · '}
          {s.place_name}
        </T>
      </View>

      <Card>
        <Figures
          items={[
            { value: String(line.length), label: 'In line' },
            { value: String(seen.length), label: 'Seen' },
            { value: `${Math.round(pace(q))} min`, label: 'Each person' },
          ]}
        />
        {open && (line.length || inside) ? (
          <T v="small" num>
            {trf('At this pace you finish about {0}.', formatTime(new Date(turnAt(q, now)).toISOString()))}
          </T>
        ) : null}
      </Card>

      {open && !q.arrived_at ? (
        <Chips label="Is the doctor late? Everyone with a number is told." scroll options={LATE} value={q.late_minutes} onChange={(n) => act('late', null, n)} />
      ) : null}

      <Section title="In line">
        <Group>
          {line.length ? (
            line.map((p) => (
              <PersonRow key={p.id} p={p}>
                {open && q.arrived_at ? (
                  <Button
                    title="Not here"
                    kind="secondary"
                    size="sm"
                    full={false}
                    loading={busy === p.id}
                    onPress={() => act('missed', p)}
                    accessibilityLabel={trf('Number {0} is not here', p.number)}
                  />
                ) : null}
              </PersonRow>
            ))
          ) : (
            <EmptyState icon="people-outline" title="Nobody is in line" body={open ? 'New numbers show here as people take them.' : undefined} />
          )}
        </Group>
        {open ? (
          <Row gap={10} style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Someone walked in" value={name} onChangeText={setName} placeholder="Name (optional)" maxLength={60} onSubmitEditing={() => act('walk_in', null, name)} />
            </View>
            <View>
              <Button title="Give a number" size="md" kind="soft" full={false} loading={busy === 'walk_in'} onPress={() => act('walk_in', null, name)} />
            </View>
          </Row>
        ) : null}
      </Section>

      {missed.length ? (
        <Section title={open ? 'Not here when called' : 'Not seen'}>
          <Group>
            {missed.map((p) => (
              <PersonRow key={p.id} p={p}>
                {open ? (
                  <Button
                    title="Back in line"
                    kind="soft"
                    size="sm"
                    full={false}
                    loading={busy === p.id}
                    onPress={() => act('back', p)}
                    accessibilityLabel={trf('Put number {0} back in line', p.number)}
                  />
                ) : null}
              </PersonRow>
            ))}
          </Group>
        </Section>
      ) : null}

      {open ? (
        <View style={{ gap: 14, alignItems: 'flex-start' }}>
          {q.arrived_at && (next || inside) ? <TextLink title="End this session" onPress={() => close('end')} /> : null}
          {seen.length || inside ? null : <TextLink title="The doctor can’t come: cancel this session" onPress={() => close('cancel')} />}
        </View>
      ) : null}
    </Screen>
  );
}

/** "Mr. Perera · 64 years · Pressure check" */
const about = (p: DeskPerson, withName = false) => [withName ? p.patient_label || tr('No name') : '', withUnits(ageText(p.patient_age)), p.reason].filter(Boolean).join(' · ');

function PersonRow({ p, children }: { p: DeskPerson; children?: ReactNode }) {
  const what = about(p);
  // Next to a button there is no room for a name on the smallest phones.
  const narrow = useWindowDimensions().width < 360;
  return (
    <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 }}>
      <T v="number" style={{ minWidth: 34 }}>
        {String(p.number)}
      </T>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong" raw={!!p.patient_label}>
          {p.patient_label || 'No name'}
        </T>
        {what ? (
          <T v="small" raw>
            {what}
          </T>
        ) : null}
        {p.walk_in ? <T v="caption">Walked in</T> : p.status === 'here' ? <Pill text={VISIT_TEXT.here} tone={VISIT_TONE.here} /> : null}
        {narrow && children ? <View style={{ marginTop: 6 }}>{children}</View> : null}
      </View>
      {!narrow && children ? <View>{children}</View> : null}
    </Row>
  );
}
