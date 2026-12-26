import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Chips, ErrorState, ErrorText, Loading, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatTime, nextDays, START_TIMES } from '@/lib/care';
import { myDesk, type Desk } from '@/lib/doctors';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';

const EACH = [5, 8, 10, 12, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }));
const MOST = [10, 15, 20, 25, 30, 40, 60].map((n) => ({ value: n, label: String(n) }));
const WEEKS = [
  { value: 1, label: 'Only this day' },
  { value: 4, label: '4 weeks' },
  { value: 8, label: '8 weeks' },
];

export default function AddSessionPage() {
  const { profile } = useAuth();
  const { data, error, reload } = useData<Desk>(myDesk, [], { wait: !profile });
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (!data.places.length || data.doctor?.status !== 'approved') return <ErrorState title="Not yet" icon="time-outline" message="You can add sessions once your details are checked." retryTitle="See my clinic" onRetry={() => router.replace('/desk')} />;
  return <Form places={data.places} />;
}

function Form({ places }: { places: Desk['places'] }) {
  const [place, setPlace] = useState(places[0].id!);
  const [day, setDay] = useState(nextDays()[1].value);
  const [hour, setHour] = useState(17);
  const [each, setEach] = useState(10);
  const [most, setMost] = useState(20);
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = new Date(day);
  start.setHours(hour);
  const end = new Date(start.getTime() + each * most * 60000);

  async function add() {
    if (busy) return;
    if (start.getTime() < Date.now()) return setErr('That time has passed. Pick a later time.');
    setErr(null);
    setBusy(true);
    try {
      must(await supabase.rpc('add_doctor_sessions', { p_place: place, p_starts_at: start.toISOString(), p_minutes: each, p_max: most, p_weeks: weeks }));
      if (router.canGoBack()) router.back();
      else router.replace('/desk');
    } catch (x) {
      setErr(errorText(x));
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          <ErrorText text={err} />
          <Button title={weeks > 1 ? `Add ${weeks} sessions` : 'Add this session'} icon="add" onPress={add} loading={busy} />
        </>
      }>
      <T v="title" header>
        When are you there?
      </T>
      {places.length > 1 ? <Chips label="Clinic" options={places.map((p) => ({ value: p.id!, label: p.name }))} value={place} onChange={setPlace} /> : null}
      <Chips label="Day" scroll options={nextDays()} value={day} onChange={setDay} />
      <Chips label="Start time" scroll options={START_TIMES} value={hour} onChange={setHour} />
      <Chips label="Time for each person" scroll options={EACH} value={each} onChange={setEach} />
      <Chips label="How many people at most?" scroll options={MOST} value={most} onChange={setMost} />
      <T v="small">{trf('If it is full, it ends about {0}.', formatTime(end.toISOString()))}</T>
      <Chips label="Repeat the same time every week?" options={WEEKS} value={weeks} onChange={setWeeks} />
    </Screen>
  );
}
