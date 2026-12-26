import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { TurnFlower } from '@/components/doctor-cards';
import { Banner, Button, Card, Chips, confirm, ErrorState, ErrorText, Field, Figures, Group, KeyValue, ListRow, Loading, Row, Screen, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dateText, directionsUrl, firstName, formatLkr, formatTime, plural, timeAgo, whenText } from '@/lib/care';
import { doctorVisit, escortState, isUpcoming, readTurn, TRAVEL, updateVisit, type DoctorVisit } from '@/lib/doctors';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { errorText, isDemo } from '@/lib/supabase';
import { colors } from '@/theme';

/** Numbers move all evening, so look again this often while the page is open. */
const LOOK_AGAIN = 20000;

type Spot = 'top' | 'number' | 'questions' | 'end';

/** One doctor visit, from taking the number to what the doctor said. For the family, and for the carer who goes along. */
export default function VisitPage() {
  const { id, new: fresh } = useLocalSearchParams<{ id: string; new?: string }>();
  const { profile } = useAuth();
  const { data, error, reload, refreshing, refresh } = useData<{ v: DoctorVisit; now: number }>(async () => ({ v: await doctorVisit(id), now: Date.now() }), [id], { live: profile?.id ?? null });
  useEvery(data && isUpcoming(data.v, data.now) ? LOOK_AGAIN : null, reload);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ at: Spot; text: string } | null>(null);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading your visit" />;

  const { v, now } = data;
  const t = readTurn(v, now);
  const q = v.queue;
  const family = v.role === 'family';
  const live = isUpcoming(v, now) && t.phase !== 'missed';
  const today = live && t.phase !== 'later';
  const started = today && (!!q.arrived_at || !!q.now_number);
  const problem = (at: Spot) => (err?.at === at ? <ErrorText text={err.text} /> : null);

  async function act(at: Spot, action: Parameters<typeof updateVisit>[1], value?: string | number) {
    if (busy) return;
    setErr(null);
    setBusy(action);
    try {
      await updateVisit(id, action, value);
      await reload();
    } catch (x) {
      setErr({ at, text: errorText(x) });
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    const yes = await confirm('Cancel this visit?', v.outside ? 'It is only removed here. Cancel it with the hospital too.' : 'Someone else can have the number. You can’t get the same one back.', 'Cancel visit', true);
    if (yes) act('end', 'cancel');
  }

  const canWrite = v.status !== 'cancelled' && v.status !== 'booked';

  return (
    <Screen
      keyboard
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        today && v.status === 'booked' && t.phase === 'leave' ? (
          <>
            {problem('top')}
            <Button title="I’m at the clinic" icon="checkmark-circle-outline" onPress={() => act('top', 'here')} loading={busy === 'here'} />
          </>
        ) : v.outside && family && (t.phase === 'near' || t.phase === 'inside') ? (
          <>
            {problem('top')}
            <Button title="We have seen the doctor" icon="checkmark-done-outline" onPress={() => act('top', 'seen')} loading={busy === 'seen'} />
          </>
        ) : undefined
      }>
      <View style={{ gap: 10, alignItems: 'center' }} accessibilityLiveRegion="polite">
        {live ? <TurnFlower ahead={q.ahead} number={v.number} open={t.phase === 'inside'} /> : null}
        <T v="title" header center num>
          {t.title}
        </T>
        {t.detail ? (
          <T center style={{ maxWidth: 420 }}>
            {t.detail}
          </T>
        ) : null}
        <T v="small" center raw>
          {v.patient_label} · {v.doctor_name} · {v.place.name}
        </T>
      </View>

      {fresh && live ? (
        <Banner
          tone="ok"
          icon="ticket-outline"
          title={v.outside ? 'Added to your visits' : trf('Number {0} is yours', v.number)}
          body={v.place.fee != null ? trf('Pay {0} at the clinic. There is nothing to pay now.', formatLkr(v.place.fee)) : undefined}
        />
      ) : null}

      {live ? (
        <Card>
          <Figures
            items={[
              { value: String(v.number), label: 'Your number' },
              { value: q.now_number ? String(q.now_number) : '–', label: 'Inside now', accessibilityLabel: q.now_number ? `Number ${q.now_number} is inside now` : 'Nobody is inside yet' },
              { value: String(q.ahead), label: 'Before you' },
            ]}
          />
          {today ? (
            <T v="small" num>
              {trf('Most likely between {0} and {1}.', formatTime(t.from), formatTime(t.to))}{' '}
              {q.arrived_at && !v.outside
                ? trf('The doctor came at {0}. Each person takes about {1} minutes this time.', formatTime(q.arrived_at), t.each)
                : !v.outside && q.late_minutes
                  ? trf('The clinic says the doctor is {0} minutes late.', q.late_minutes)
                  : v.outside && q.called_at
                    ? trf('Number {0} was inside {1}.', q.now_number ?? 1, tr(timeAgo(q.called_at)))
                    : tr('The doctor is not here yet.')}
            </T>
          ) : null}
          {today && v.status === 'booked' && t.saved >= 15 ? <T v="smallStrong">{trf('Waiting at home saves you about {0} minutes in the waiting room.', t.saved)}</T> : null}
          {isDemo && started && !v.outside ? <T v="caption">In this sample, someone goes in every few seconds.</T> : null}
        </Card>
      ) : null}

      {today && t.phase === 'home' ? <AlertsPrompt text="We tell you when the doctor comes, when it runs late and when your turn is near." /> : null}

      {v.outside && today && v.status !== 'inside' ? <NumberNow key={q.now_number ?? 0} v={v} busy={busy === 'serving'} onSave={(n) => act('number', 'serving', n)} problem={problem('number')} /> : null}

      {live && family && v.status === 'booked' ? <Chips label="How long does it take you to get there?" scroll options={TRAVEL} value={v.travel_minutes} onChange={(m) => act('top', 'travel', m)} /> : null}
      {live && v.status === 'booked' ? (
        <Group>
          <ListRow
            role="link"
            icon="navigate-outline"
            title="Directions"
            subtitle={v.place.name}
            onPress={() => Linking.openURL(directionsUrl(v.place.lat != null && v.place.lng != null ? { lat: v.place.lat, lng: v.place.lng } : [v.place.name, v.place.address, v.place.district].filter(Boolean).join(', ')))}
          />
        </Group>
      ) : null}

      {family && (live || v.escort) ? <GoAlong v={v} live={live} /> : null}

      {live || v.questions ? <Questions key={v.questions} v={v} live={live} busy={busy === 'questions'} onSave={(text) => act('questions', 'questions', text)} problem={problem('questions')} /> : null}

      {v.note || canWrite ? <WhatTheDoctorSaid v={v} canWrite={canWrite} now={now} /> : null}

      {v.status === 'cancelled' && family ? (
        <Button title={v.doctor_id ? 'Pick another time' : 'See a doctor'} icon="calendar-outline" onPress={() => router.replace(v.doctor_id ? `/doctors/${v.doctor_id}` : '/doctors')} />
      ) : null}

      {family && isUpcoming(v, now) && v.status !== 'inside' ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {v.outside && today && t.phase !== 'near' ? <TextLink title="We have seen the doctor" onPress={() => act('end', 'seen')} /> : null}
          <TextLink title="Cancel this visit" onPress={cancel} />
          {problem('end')}
        </View>
      ) : null}
      {live ? <T v="caption">The times are worked out from how the line moves, so they can be wrong. In an emergency don’t wait: call 1990.</T> : null}
    </Screen>
  );
}

/** At a hospital that isn't on Lotus Link, whoever is in the waiting room says which number is inside. */
function NumberNow({ v, busy, onSave, problem }: { v: DoctorVisit; busy: boolean; onSave: (n: number) => void; problem: ReactNode }) {
  const [n, setN] = useState('');
  const [bad, setBad] = useState<string | null>(null);
  const carer = escortState(v) === 'booked' ? firstName(v.escort?.carer_name ?? '') : null;
  return (
    <Card tone="sage">
      <T v="h3" header>
        Which number is inside now?
      </T>
      <T v="small">{v.role === 'carer' ? 'The family sees it at once and knows when to come.' : carer ? trf('{0} can fill this in from the waiting room. You can too.', carer) : 'Ask the counter, or someone who is there. The times above follow it.'}</T>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field
            value={n}
            onChangeText={(x) => {
              setN(x.replace(/\D/g, ''));
              setBad(null);
            }}
            keyboardType="number-pad"
            maxLength={3}
            placeholder={String((v.queue.now_number ?? 0) + 1)}
            accessibilityLabel="The number that is inside now"
            error={bad}
          />
        </View>
        <Button title="Update" size="md" full={false} loading={busy} onPress={() => (Number(n) >= 1 && Number(n) <= 300 ? onSave(Number(n)) : setBad('Check the number.'))} />
      </Row>
      {problem}
    </Card>
  );
}

/** A checked carer for this visit: ask, compare, or see who it is. */
function GoAlong({ v, live }: { v: DoctorVisit; live: boolean }) {
  const e = v.escort;
  const state = escortState(v);
  if ((state === 'booked' || state === 'done') && e?.booking_id && e.carer_name) {
    return (
      <Section title={state === 'booked' ? 'Goes along' : 'Went along'}>
        <Group>
          <ListRow
            title={e.carer_name}
            subtitle={state === 'booked' ? 'Sees the live turn and your questions, and writes down what the doctor says' : 'See the booking'}
            onPress={() => router.push(`/booking/${e.booking_id}`)}
          />
        </Group>
      </Section>
    );
  }
  if (!live) return null;
  if (state === 'looking' && e) {
    return (
      <Section title="Someone to go along">
        <Group>
          <ListRow
            icon="people-outline"
            title={e.offers ? `Review ${plural(e.offers, 'offer')}` : 'Asked carers near the clinic'}
            subtitle={e.offers ? 'Compare them and choose who goes.' : 'You get an alert when someone offers to help.'}
            onPress={() => router.push(`/request/${e.request_id}`)}
          />
        </Group>
      </Section>
    );
  }
  return (
    <Card tone="sage">
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="h3" header>
            {trf('Can’t go with {0}?', v.patient_label)}
          </T>
          <T v="small">A checked carer takes them there, waits, asks your questions, writes down what the doctor says and brings them home.</T>
        </View>
        <Ionicons name="people-outline" size={26} color={colors.primary} />
      </Row>
      <Button title="Find someone to go along" icon="people-outline" kind="secondary" size="md" onPress={() => router.push(`/visit/escort/${v.id}`)} />
    </Card>
  );
}

/** What to ask in the room, so nobody remembers it on the way home. */
function Questions({ v, live, busy, onSave, problem }: { v: DoctorVisit; live: boolean; busy: boolean; onSave: (text: string) => void; problem: ReactNode }) {
  const [text, setText] = useState(v.questions);
  if (!live) {
    return (
      <Section title="What you wanted to ask">
        <Card>
          <T raw>{v.questions}</T>
        </Card>
      </Section>
    );
  }
  return (
    <Section title="Ask the doctor">
      <Field value={text} onChangeText={setText} multiline maxLength={1000} placeholder="One question on each line. For example: can the tablets be taken after food?" accessibilityLabel="Questions for the doctor" hint={v.role === 'family' ? 'The carer who goes along sees this too.' : undefined} />
      {text.trim() !== v.questions ? <Button title="Save questions" kind="soft" size="md" onPress={() => onSave(text)} loading={busy} /> : null}
      {problem}
    </Section>
  );
}

/** The part everyone asks about on the phone afterwards. */
function WhatTheDoctorSaid({ v, canWrite, now }: { v: DoctorVisit; canWrite: boolean; now: number }) {
  const n = v.note;
  const write = () => router.push(`/visit/notes/${v.id}`);
  if (!n) {
    return (
      <Card tone="sage">
        <T v="h3" header>
          What did the doctor say?
        </T>
        <T v="small">Write it down once, while it is fresh. The whole story stays with this visit.</T>
        <Button title="Write it down" icon="create-outline" kind={v.status === 'seen' ? 'primary' : 'secondary'} size="md" onPress={write} />
      </Card>
    );
  }
  const next = n.next_on ? new Date(`${n.next_on}T00:00:00`).getTime() : null;
  return (
    <Section title="What the doctor said" action={canWrite ? 'Change' : undefined} actionLabel="Change the notes" onAction={write}>
      <Group>
        {[
          { icon: 'chatbox-ellipses-outline' as const, k: 'Advice', x: n.said },
          { icon: 'medkit-outline' as const, k: 'Medicines', x: n.medicines },
          { icon: 'flask-outline' as const, k: 'Tests', x: n.tests },
        ]
          .filter((r) => r.x)
          .map((r) => (
            <View key={r.k} style={{ padding: 16 }}>
              <KeyValue icon={r.icon} k={r.k} v={<T raw>{r.x}</T>} />
            </View>
          ))}
        {n.next_on ? (
          <View style={{ padding: 16 }}>
            <KeyValue icon="calendar-outline" k="Next visit" v={dateText(n.next_on)} />
          </View>
        ) : null}
      </Group>
      <T v="caption">{n.mine ? trf('You wrote this {0}.', tr(timeAgo(n.updated_at))) : trf('{0} wrote this {1}.', n.by, tr(timeAgo(n.updated_at)))} {tr('It is not a prescription. Follow the paper from the doctor.')}</T>
      {v.role === 'family' && next && next > now - 86400000 ? (
        <Button title="Take a number for the next visit" kind="soft" size="md" icon="repeat-outline" onPress={() => router.push(v.doctor_id ? `/doctors/${v.doctor_id}` : '/doctors/outside')} />
      ) : null}
    </Section>
  );
}
