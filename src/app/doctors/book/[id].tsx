import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Checkbox, Chips, ErrorState, ErrorText, Field, Figures, Loading, Screen, T, useReveal, type InputRef } from '@/components/ui';
import { formatLkr, formatTime } from '@/lib/care';
import { doctorSessions, doctorVisits, sessionText, TRAVEL, type OpenSession } from '@/lib/doctors';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { GONE } from '@/lib/errors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { leaveAt, toFive, turnAt } from '@/lib/turn';

type Person = { name: string; age: number | null };
type Draft = { name: string; age: string; reason: string };
const DRAFT = 'doctor.book';

export default function TakeNumber() {
  const { id, doctor } = useLocalSearchParams<{ id: string; doctor: string }>();
  const { data, error, reload } = useData<{ s: OpenSession | null; people: Person[]; travel: number | null; now: number }>(async () => {
    const [sessions, visits] = await Promise.all([doctorSessions(doctor), doctorVisits()]);
    // People this family took a number for before.
    const people = visits
      .filter((v, i) => visits.findIndex((x) => x.patient_label === v.patient_label) === i)
      .slice(0, 5)
      .map((v) => ({ name: v.patient_label, age: v.patient_age }));
    return { s: sessions.find((x) => x.id === id) ?? null, people, travel: visits.find((v) => v.doctor_id === doctor)?.travel_minutes ?? null, now: Date.now() };
  }, [id, doctor]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (!data.s) return <ErrorState message={GONE} />;
  return <Form s={data.s} people={data.people} lastTravel={data.travel} now={data.now} reload={reload} />;
}

function Form({ s, people, lastTravel, now, reload }: { s: OpenSession; people: Person[]; lastTravel: number | null; now: number; reload: () => void }) {
  const [draft] = useState(() => readDraft<Draft>(DRAFT));
  const [name, setName] = useState(draft?.name ?? '');
  const [age, setAge] = useState(draft?.age ?? '');
  const [reason, setReason] = useState(draft?.reason ?? '');
  const [travel, setTravel] = useState(lastTravel ?? 30);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'name' | 'age' | 'consent'>();
  const { scrollRef, at, reveal } = useReveal<'name' | 'age' | 'consent'>();
  const nameRef = useRef<InputRef>(null);

  useEffect(() => {
    if (name || age || reason) saveDraft(DRAFT, { name, age, reason } satisfies Draft);
    else clearDraft(DRAFT);
  }, [name, age, reason]);

  const time = (ms: number) => formatTime(new Date(ms).toISOString());

  async function book() {
    if (busy) return;
    const p: typeof bad = {};
    if (!name.trim()) p.name = 'Add a first name or nickname, for example "Amma".';
    if (age && Number(age) > 120) p.age = 'Check the age. It needs to be between 0 and 120.';
    if (!consent) p.consent = 'Tick the box to share these details with the clinic.';
    setBad(p);
    const first = (['name', 'age', 'consent'] as const).find((k) => p[k]);
    if (first) {
      reveal(first);
      if (first === 'name') nameRef.current?.focus();
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const visit = must(
        await supabase.rpc('book_doctor', { p_session: s.id, p_patient: name.trim(), p_age: age ? Number(age) : null, p_reason: reason.trim(), p_travel: travel, p_consent: consent })
      ) as string;
      clearDraft(DRAFT);
      router.replace(`/visit/${visit}?new=1`);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
      // Someone else may have taken this number: show the next one.
      reload();
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title={trf('Take number {0}', s.number)} icon="ticket-outline" onPress={book} loading={busy} />
        </>
      }>
      <View style={{ gap: 4 }}>
        <T v="title" header raw>
          {s.doctor_name}
        </T>
        <T v="small" raw>
          {sessionText(s.queue.starts_at)}
          {' · '}
          {s.place.name}
        </T>
      </View>

      <Card tone="sage">
        <Figures
          items={[
            { value: String(s.number), label: 'Your number' },
            { value: time(toFive(turnAt(s.queue, now))), label: 'Your turn, about' },
            { value: time(toFive(leaveAt(s.queue, travel, now), true)), label: 'Leave home, about' },
          ]}
        />
        <T v="small">The times move with the clinic. We tell you when the doctor comes, when it runs late and when your turn is near.</T>
      </Card>

      <View onLayout={at('name')} style={{ gap: 12 }}>
        {people.length ? (
          <Chips
            label="Who is seeing the doctor?"
            options={people.map((x) => ({ value: x.name, label: x.name }))}
            value={name}
            onChange={(v) => {
              setName(v);
              setAge(String(people.find((x) => x.name === v)?.age ?? ''));
              setBad({});
            }}
          />
        ) : null}
        <Field
          ref={nameRef}
          label={people.length ? 'Or someone else' : 'Who is seeing the doctor?'}
          value={name}
          onChangeText={typing(setName, 'name')}
          placeholder="For example Amma or Mr. P"
          icon="person-outline"
          maxLength={60}
          error={bad.name}
        />
      </View>
      <View onLayout={at('age')}>
        <Field label="Age (optional)" value={age} onChangeText={typing((v) => setAge(v.replace(/\D/g, '')), 'age')} keyboardType="number-pad" maxLength={3} error={bad.age} />
      </View>
      <Field
        label="What is it about? (optional)"
        value={reason}
        onChangeText={setReason}
        placeholder="For example: cough for two weeks"
        maxLength={300}
        multiline
        hint="Only the clinic sees this."
      />
      <Chips label="How long does it take you to get there?" scroll options={TRAVEL} value={travel} onChange={setTravel} />
      <View onLayout={at('consent')}>
        <Checkbox
          checked={consent}
          onChange={(v) => {
            setConsent(v);
            if (v) setBad((b) => ({ ...b, consent: undefined }));
          }}
          label="Share the name, age and what it is about with this clinic. If it is for someone else, they agree."
          error={bad.consent}
        />
      </View>
      <T v="small">
        {s.place.fee != null ? trf('Taking the number is free. You pay the doctor’s fee, {0}, at the clinic.', formatLkr(s.place.fee)) : 'Taking the number is free. You pay the doctor’s fee at the clinic.'}
      </T>
    </Screen>
  );
}
