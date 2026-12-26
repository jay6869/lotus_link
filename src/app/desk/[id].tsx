import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Card, Chips, confirm, EmptyState, ErrorState, ErrorText, Field, Figures, Group, Loading, Pill, Row, Screen, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ageText, formatTime, whenText } from '@/lib/care';
import { deskAction, deskQueue, VISIT_TEXT, VISIT_TONE, type DeskPerson, type DeskQueue } from '@/lib/doctors';
import { useData, useEvery } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { pace, turnAt } from '@/lib/turns';

const LATE = [0, 15, 30, 45, 60, 90].map((m) => ({ value: m, label: m ? `${m} min late` : 'On time' }));

/** The counter during a session: who is inside, who is next, and one big button. */
export default function DeskSessionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { data, error, reload, refreshing, refresh } = useData<{ s: DeskQueue; now: number }>(async () => ({ s: await deskQueue(id), now: Date.now() }), [id], { live: profile?.id ?? null, wait: !profile });
  // New numbers are taken at home while the page is open.
  useEvery(data?.s.status === 'open' ? 15000 : null, reload);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [walkIn, setWalkIn] = useState('');
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const { s, now } = data;
  const q = s.queue;
  const open = s.status === 'open';
  const inside = s.people.find((p) => p.status === 'inside');
  const line = s.people.filter((p) => p.status === 'booked' || p.status === 'here');
  const missed = s.people.filter((p) => p.status === 'missed');
  const seen = s.people.filter((p) => p.status === 'seen');
  const next = line[0];
  const ends = turnAt(q, now);

  async function act(action: Parameters<typeof deskAction>[1], person: DeskPerson | null = null, value: string | number | null = null) {
    if (busy) return;
    setErr(null);
    setBusy(person ? person.id : action);
    try {
      await deskAction(id, action, person?.id ?? null, value);
      if (action === 'walk_in') setWalkIn('');
      await reload();
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(null);
    }
  }

  async function finish(action: 'end' | 'cancel') {
    const yes =
      action === 'end'
        ? await confirm('End this session?', line.length ? trf('{0} people are still in line. They are marked as not seen.', line.length) : 'Nobody is waiting any more.', 'End session', line.length > 0)
        : await confirm('Cancel this session?', 'Everyone with a number is told at once and can pick another time.', 'Cancel session', true);
    if (!yes) return;
    await act(action);
    router.replace('/desk');
  }

  return (
    <Screen
      keyboard
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        open ? (
          <>
            <ErrorText text={err} />
            {!q.arrived_at ? (
              <Button title="The doctor is here" icon="checkmark-circle-outline" onPress={() => act('arrived')} loading={busy === 'arrived'} />
            ) : next ? (
              <Button title={inside ? trf('Next: number {0}', next.number) : trf('Call number {0}', next.number)} icon="arrow-forward" onPress={() => act('next')} loading={busy === 'next'} />
            ) : inside ? (
              <Button title="Finished with the last person" icon="checkmark-done-outline" onPress={() => act('next')} loading={busy === 'next'} />
            ) : (
              <Button title="End this session" icon="checkmark-done-outline" onPress={() => finish('end')} loading={busy === 'end'} />
            )}
          </>
        ) : undefined
      }>
      <View style={{ gap: 4 }}>
        <T v="title" header num>
          {!open ? (s.status === 'cancelled' ? 'Session cancelled' : 'Session ended') : inside ? trf('Number {0} is inside', inside.number) : q.arrived_at ? 'Nobody is inside' : 'The doctor is not here yet.'}
        </T>
        {inside ? (
          <T raw>{[inside.patient_label, ageText(inside.patient_age), inside.reason].filter(Boolean).join(' · ')}</T>
        ) : null}
        <T v="small" raw>
          {whenText(q.starts_at)} · {s.place_name}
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
        {open && (line.length || inside) ? <T v="small">{trf('At this pace you finish about {0}.', formatTime(new Date(ends).toISOString()))}</T> : null}
      </Card>

      {open && !q.arrived_at ? <Chips label="Is the doctor late? Everyone with a number is told." scroll options={LATE} value={q.late_minutes} onChange={(m) => act('late', null, m)} /> : null}

      <Section title="In line">
        <Group>
          {line.length ? (
            line.map((p) => (
              <PersonRow key={p.id} p={p}>
                {open && q.arrived_at ? <Button title="Not here" kind="secondary" size="sm" full={false} loading={busy === p.id} onPress={() => act('missed', p)} accessibilityLabel={trf('Number {0} is not here', p.number)} /> : null}
              </PersonRow>
            ))
          ) : (
            <EmptyState icon="people-outline" title="Nobody is in line" body={open ? 'New numbers show here as people take them.' : undefined} />
          )}
        </Group>
        {open ? (
          <Row gap={10} style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Someone walked in" value={walkIn} onChangeText={setWalkIn} placeholder="Name (optional)" maxLength={60} />
            </View>
            <Button title="Give a number" size="md" kind="soft" full={false} loading={busy === 'walk_in'} onPress={() => act('walk_in', null, walkIn)} />
          </Row>
        ) : null}
      </Section>

      {missed.length ? (
        <Section title="Not here when called">
          <Group>
            {missed.map((p) => (
              <PersonRow key={p.id} p={p}>
                {open ? <Button title="Back in line" kind="soft" size="sm" full={false} loading={busy === p.id} onPress={() => act('back', p)} accessibilityLabel={trf('Put number {0} back in line', p.number)} /> : null}
              </PersonRow>
            ))}
          </Group>
        </Section>
      ) : null}

      {open ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {q.arrived_at ? <TextLink title="End this session" onPress={() => finish('end')} /> : null}
          {seen.length || inside ? null : <TextLink title="The doctor can’t come: cancel this session" onPress={() => finish('cancel')} />}
        </View>
      ) : null}
    </Screen>
  );
}

function PersonRow({ p, children }: { p: DeskPerson; children?: ReactNode }) {
  const about = [ageText(p.patient_age), p.reason].filter(Boolean).join(' · ');
  return (
    <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 }}>
      <T v="number" style={{ minWidth: 34 }}>
        {String(p.number)}
      </T>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong" raw>
          {p.patient_label}
        </T>
        {about ? (
          <T v="small" raw>
            {about}
          </T>
        ) : null}
        {p.walk_in ? <T v="caption">Walked in</T> : p.status === 'here' ? <Pill text={VISIT_TEXT.here} tone={VISIT_TONE.here} /> : null}
      </View>
      {children}
    </Row>
  );
}
