import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { openDirections, TurnFlower } from '@/components/doctor-cards';
import { Banner, Button, Card, Chips, confirm, ErrorState, ErrorText, Field, Figures, Group, KeyValue, ListRow, Loading, Row, Screen, Section, T, TextLink, type IconName } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dateText, firstName, formatLkr, formatTime, plural, timeAgo } from '@/lib/care';
import { doctorVisit, escortState, isUpcoming, readTurn, TRAVEL, updateVisit, type DoctorVisit } from '@/lib/doctors';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useLeaveGuard } from '@/lib/leave-guard';
import { usePharmacies } from '@/lib/pharmacy';
import { errorText, isDemo } from '@/lib/supabase';
import { colors } from '@/theme';

type Action = Parameters<typeof updateVisit>[1];
/** Where on the page something was pressed, so a problem shows right there. */
type Spot = 'top' | 'number' | 'questions' | 'end';

/**
 * One number at a doctor, for the family and for the carer who goes along: when to leave, the line,
 * the questions to ask, and afterwards what the doctor said.
 */
export default function Visit() {
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const { profile } = useAuth();
  const { data, error, reload, refreshing, refresh } = useData<{ v: DoctorVisit; now: number }>(async () => ({ v: await doctorVisit(id), now: Date.now() }), [id], { live: profile?.id ?? null });
  // The line moves without an alert for every number.
  useEvery(data && isUpcoming(data.v, data.now) ? 20000 : null, reload);
  const [busy, setBusy] = useState<Action | null>(null);
  const [problem, setProblem] = useState<{ at: Spot; text: string } | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading your visit" />;
  const { v, now } = data;
  const q = v.queue;
  const turn = readTurn(v, now);
  const family = v.role === 'family';
  /** Still in the line. */
  const live = isUpcoming(v, now) && turn.phase !== 'missed';
  /** Today: times to the minute make sense. */
  const today = live && turn.phase !== 'later';
  /** Nobody can come in a few minutes, so close to the turn the page doesn't offer to look for someone. */
  const timeToAsk = live && new Date(turn.turn).getTime() - now > 45 * 60000;
  /** From here on there can be something to write down. */
  const started = v.status === 'here' || v.status === 'inside' || v.status === 'seen';
  const wrong = (at: Spot) => (problem?.at === at ? <ErrorText text={problem.text} /> : null);

  async function change(at: Spot, action: Action, value?: string | number) {
    if (busy) return;
    setProblem(null);
    setBusy(action);
    try {
      await updateVisit(id, action, value);
      await reload();
    } catch (e) {
      setProblem({ at, text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    const along = escortState(v);
    const yes = await confirm(
      'Cancel this visit?',
      [
        tr(v.outside ? 'It is only removed here. Cancel it with the hospital too.' : 'Someone else can have the number. You can’t get the same one back.'),
        along === 'booked' ? stillBooked(v) : along === 'looking' ? tr('Your request for someone to go along ends too.') : '',
      ]
        .filter(Boolean)
        .join(' '),
      'Cancel visit',
      true
    );
    if (yes) change('end', 'cancel');
  }

  let footer: ReactNode;
  if (today && v.status === 'booked' && turn.phase === 'leave') {
    footer = <Button title="I’m at the clinic" icon="checkmark-circle-outline" onPress={() => change('top', 'here')} loading={busy === 'here'} />;
  } else if (v.outside && family && (turn.phase === 'near' || turn.phase === 'inside')) {
    footer = <Button title="We have seen the doctor" icon="checkmark-done-outline" onPress={() => change('top', 'seen')} loading={busy === 'seen'} />;
  }

  return (
    <Screen
      keyboard
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        footer ? (
          <>
            {wrong('top')}
            {footer}
          </>
        ) : undefined
      }>
      <View style={{ gap: 10, alignItems: 'center' }} accessibilityLiveRegion="polite">
        {live ? <TurnFlower ahead={q.ahead} number={v.number} open={turn.phase === 'inside'} /> : null}
        <T v="title" header center num>
          {turn.title}
        </T>
        {turn.detail ? (
          <T center style={{ maxWidth: 420 }}>
            {turn.detail}
          </T>
        ) : null}
        <T v="small" center raw>
          {v.patient_label}
          {' · '}
          {v.doctor_name}
          {' · '}
          {v.place.name}
        </T>
      </View>

      {isNew && live ? (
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
              {trf('Most likely between {0} and {1}.', formatTime(turn.from), formatTime(turn.to))} {whatWeKnow(v, turn.each)}
            </T>
          ) : null}
          {today && v.status === 'booked' && turn.saved >= 15 ? <T v="smallStrong">{trf('Waiting at home saves you about {0} minutes in the waiting room.', turn.saved)}</T> : null}
          {isDemo && today && q.arrived_at && !v.outside ? <T v="caption">In this sample, someone goes in every few seconds.</T> : null}
        </Card>
      ) : null}

      {today && turn.phase === 'home' ? <AlertsPrompt text="We tell you when the doctor comes, when it runs late and when your turn is near." /> : null}

      {v.outside && today && v.status !== 'inside' ? (
        <WhichNumber key={q.now_number ?? 0} v={v} busy={busy === 'serving'} onSave={(n) => change('number', 'serving', n)} problem={wrong('number')} />
      ) : null}

      {live && family && v.status === 'booked' ? (
        <Chips label="How long does it take you to get there?" scroll options={TRAVEL} value={v.travel_minutes} onChange={(n) => change('top', 'travel', n)} />
      ) : null}
      {footer ? null : wrong('top')}

      {live && v.status === 'booked' ? (
        <Group>
          <ListRow role="link" icon="navigate-outline" title="Directions" subtitle={v.place.name} onPress={() => openDirections(v.place)} />
        </Group>
      ) : null}

      {family && (live || v.escort) ? <GoesAlong v={v} live={live} timeToAsk={timeToAsk} /> : null}

      {live || v.questions ? <Questions key={v.questions} v={v} live={live} busy={busy === 'questions'} onSave={(text) => change('questions', 'questions', text)} problem={wrong('questions')} /> : null}

      {v.note || started ? <Notes v={v} canWrite={started} now={now} /> : null}

      {turn.phase === 'over' && family ? (
        <Card tone="sage">
          <T v="h3" header>
            Did you see the doctor?
          </T>
          <T v="small">Then you can write down here what they said.</T>
          <Button title="We have seen the doctor" icon="checkmark-done-outline" kind="secondary" size="md" onPress={() => change('end', 'seen')} loading={busy === 'seen'} />
          {wrong('end')}
        </Card>
      ) : null}
      {family && (turn.phase === 'cancelled' || turn.phase === 'over') ? (
        <Button
          title={v.doctor_id ? 'Pick another time' : 'See a doctor'}
          icon="calendar-outline"
          kind={turn.phase === 'over' ? 'secondary' : 'primary'}
          onPress={() => router.push(v.doctor_id ? `/doctors/${v.doctor_id}` : '/doctors')}
        />
      ) : null}

      {isUpcoming(v, now) && v.status !== 'inside' ? (
        <View style={{ gap: 14, alignItems: 'flex-start' }}>
          {today && v.status === 'booked' && turn.phase === 'home' ? <TextLink title="I’m at the clinic" onPress={() => change('end', 'here')} /> : null}
          {family && v.outside && today && turn.phase !== 'near' ? <TextLink title="We have seen the doctor" onPress={() => change('end', 'seen')} /> : null}
          {family ? <TextLink title="Cancel this visit" onPress={cancel} /> : null}
          {wrong('end')}
        </View>
      ) : null}

      {live ? <T v="caption">The times are worked out from how the line moves, so they can be wrong. In an emergency don’t wait: call 1990.</T> : null}
    </Screen>
  );
}

/** A chosen carer is not cancelled along with the number: that is for the family to decide. */
const stillBooked = (v: DoctorVisit) => trf('{0} is still booked to go along. Cancel that booking if you don’t need them.', firstName(v.escort?.carer_name ?? ''));

/** What the times are based on, in one sentence. */
function whatWeKnow(v: DoctorVisit, each: number) {
  const q = v.queue;
  if (v.outside) return q.called_at ? trf('Number {0} was inside {1}.', q.now_number ?? 1, tr(timeAgo(q.called_at))) : tr('The doctor is not here yet.');
  if (q.arrived_at) return trf('The doctor came at {0}. Each person takes about {1} minutes this time.', formatTime(q.arrived_at), each);
  return q.late_minutes ? trf('The clinic says the doctor is {0} minutes late.', q.late_minutes) : tr('The doctor is not here yet.');
}

/** At a hospital without Lotus Link somebody there types in the number that is inside. */
function WhichNumber({ v, busy, onSave, problem }: { v: DoctorVisit; busy: boolean; onSave: (n: number) => void; problem: ReactNode }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const along = escortState(v) === 'booked' ? firstName(v.escort?.carer_name ?? '') : null;
  const save = () => (Number(text) >= 1 && Number(text) <= 300 ? onSave(Number(text)) : setErr('Check the number.'));
  return (
    <Card tone="sage">
      <T v="h3" header>
        Which number is inside now?
      </T>
      <T v="small">
        {v.role === 'carer'
          ? 'The family sees it at once and knows when to come.'
          : along
            ? trf('{0} can fill this in from the waiting room. You can too.', along)
            : 'Ask the counter, or someone who is there. The times above follow it.'}
      </T>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field
            value={text}
            onChangeText={(t) => {
              setText(t.replace(/\D/g, ''));
              setErr(null);
            }}
            onSubmitEditing={save}
            keyboardType="number-pad"
            maxLength={3}
            placeholder={String((v.queue.now_number ?? 0) + 1)}
            accessibilityLabel={tr('The number that is inside now')}
            error={err}
          />
        </View>
        <Button title="Update" size="md" full={false} loading={busy} onPress={save} />
      </Row>
      {problem}
    </Card>
  );
}

/** For a family who can't be there: who goes, or how to find someone. */
function GoesAlong({ v, live, timeToAsk }: { v: DoctorVisit; live: boolean; timeToAsk: boolean }) {
  const e = v.escort;
  const state = escortState(v);
  if ((state === 'booked' || state === 'done') && e?.booking_id && e.carer_name) {
    const off = v.status === 'cancelled' && state === 'booked';
    return (
      <Section title={state === 'booked' ? 'Goes along' : 'Went along'}>
        <Group>
          <ListRow
            icon="person-outline"
            title={e.carer_name}
            subtitle={state === 'booked' && !off ? 'Sees the live turn and your questions, and writes down what the doctor says' : 'See the booking'}
            onPress={() => router.push(`/booking/${e.booking_id}`)}
          />
        </Group>
        {off ? <T v="caption">{stillBooked(v)}</T> : null}
      </Section>
    );
  }
  if (live && state === 'looking' && e) {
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
  if (!timeToAsk) return null;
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

/** The family writes them. The carer who goes along reads them out. */
function Questions({ v, live, busy, onSave, problem }: { v: DoctorVisit; live: boolean; busy: boolean; onSave: (text: string) => void; problem: ReactNode }) {
  const [text, setText] = useState(v.questions);
  const family = v.role === 'family';
  useLeaveGuard(family && live && text.trim() !== v.questions, 'Leave without saving?', 'Your questions for the doctor are not saved yet.');
  if (!family || !live) {
    return (
      <Section title={family ? 'What you wanted to ask' : 'Ask the doctor'}>
        <Card>{v.questions ? <T raw>{v.questions}</T> : <T v="small">The family has not written any questions yet.</T>}</Card>
      </Section>
    );
  }
  return (
    <Section title="Ask the doctor">
      <Field
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1000}
        placeholder="One question on each line. For example: can the tablets be taken after food?"
        accessibilityLabel={tr('Questions for the doctor')}
        hint="The carer who goes along sees this too."
      />
      {text.trim() !== v.questions ? <Button title="Save questions" kind="soft" size="md" onPress={() => onSave(text)} loading={busy} /> : null}
      {problem}
    </Section>
  );
}

function Notes({ v, canWrite, now }: { v: DoctorVisit; canWrite: boolean; now: number }) {
  const n = v.note;
  const canAsk = usePharmacies();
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
  const parts: { icon: IconName; k: string; text: string }[] = [
    { icon: 'chatbox-ellipses-outline', k: 'Advice', text: n.said },
    { icon: 'medkit-outline', k: 'Medicines', text: n.medicines },
    { icon: 'flask-outline', k: 'Tests', text: n.tests },
  ];
  const next = n.next_on ? new Date(`${n.next_on}T00:00:00`).getTime() : null;
  return (
    <Section title="What the doctor said" action={canWrite ? 'Change' : undefined} actionLabel="Change the notes" onAction={write}>
      <Group>
        {parts
          .filter((p) => p.text)
          .map((p) => (
            <View key={p.k} style={{ padding: 16 }}>
              <KeyValue icon={p.icon} k={p.k} v={<T raw>{p.text}</T>} />
            </View>
          ))}
        {n.next_on ? (
          <View style={{ padding: 16 }}>
            <KeyValue icon="calendar-outline" k="Next visit" v={dateText(n.next_on)} />
          </View>
        ) : null}
      </Group>
      <T v="caption">
        {n.mine ? trf('You wrote this {0}.', tr(timeAgo(n.updated_at))) : trf('{0} wrote this {1}.', n.by || tr('The carer'), tr(timeAgo(n.updated_at)))} {tr('It is not a prescription. Follow the paper from the doctor.')}
      </T>
      {v.role === 'family' && n.medicines && canAsk ? (
        <Button title="Ask pharmacies for these medicines" kind="soft" size="md" icon="storefront-outline" onPress={() => router.push(`/medicine/new?visit=${v.id}`)} />
      ) : null}
      {v.role === 'family' && next && next > now - 86400000 ? (
        <Button title="Take a number for the next visit" kind="soft" size="md" icon="repeat-outline" onPress={() => router.push(v.doctor_id ? `/doctors/${v.doctor_id}` : '/doctors/outside')} />
      ) : null}
    </Section>
  );
}
