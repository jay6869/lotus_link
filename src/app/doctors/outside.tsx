import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { DistrictList } from '@/components/location-picker';
import { Button, Checkbox, Chips, ErrorText, Field, ListRow, Group, Screen, Sheet, T, useReveal, type InputRef } from '@/components/ui';
import { nextDays, START_TIMES } from '@/lib/care';
import { TRAVEL } from '@/lib/doctors';
import { useProblems } from '@/lib/form';
import { must } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';

type Key = 'doctor' | 'place' | 'district' | 'time' | 'number' | 'name' | 'consent';
const HALVES = START_TIMES.flatMap((t) => [
  { value: t.value * 60, label: t.label },
  { value: t.value * 60 + 30, label: t.label.replace(' ', ':30 ') },
]);

/** A number from any hospital, typed in from the slip, the SMS or the other app. */
export default function OutsideNumber() {
  const [doctor, setDoctor] = useState('');
  const [place, setPlace] = useState('');
  const [district, setDistrict] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [day, setDay] = useState(nextDays()[0].value);
  const [time, setTime] = useState<number | null>(null);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [travel, setTravel] = useState(30);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const refs = { doctor: useRef<InputRef>(null), place: useRef<InputRef>(null), number: useRef<InputRef>(null), name: useRef<InputRef>(null) };
  const fix = (k: Key) => bad[k] && setBad((b) => ({ ...b, [k]: undefined }));

  async function add() {
    if (busy) return;
    const start = new Date(day);
    start.setMinutes(time ?? 0);
    const e: typeof bad = {};
    if (!doctor.trim()) e.doctor = 'Add the doctor’s name, as it is on your slip.';
    if (!place.trim()) e.place = 'Add the hospital or clinic.';
    if (!district) e.district = 'Choose the district.';
    if (time == null) e.time = 'Pick the time the session starts.';
    else if (start.getTime() < Date.now() - 6 * 3600 * 1000) e.time = 'That time has passed. Pick a later time.';
    if (!Number(number) || Number(number) > 300) e.number = 'Add your number, between 1 and 300.';
    if (!name.trim()) e.name = 'Add a first name or nickname, for example "Amma".';
    if (!consent) e.consent = 'Tick the box to keep these details in Lotus Link.';
    setBad(e);
    const first = (['doctor', 'place', 'district', 'time', 'number', 'name', 'consent'] as Key[]).find((k) => e[k]);
    if (first) {
      reveal(first);
      if (first in refs) refs[first as keyof typeof refs].current?.focus();
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const id = must(
        await supabase.rpc('add_doctor_number', { p_doctor: doctor.trim(), p_place: place.trim(), p_district: district, p_starts_at: start.toISOString(), p_number: Number(number), p_patient: name.trim(), p_age: null, p_travel: travel, p_consent: consent })
      ) as string;
      router.replace(`/visit/${id}?new=1`);
    } catch (x) {
      setErr(errorText(x));
      setBusy(false);
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Add this visit" icon="add" onPress={add} loading={busy} />
        </>
      }>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          I already have a number
        </T>
        <T v="small">It stays booked where you booked it. Here you see when to leave, find someone to go along, and keep what the doctor said.</T>
      </View>
      <View onLayout={at('doctor')}>
        <Field ref={refs.doctor} label="Doctor" value={doctor} onChangeText={typing(setDoctor, 'doctor')} placeholder="As it is on your slip" icon="medkit-outline" maxLength={80} error={bad.doctor} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => refs.place.current?.focus()} />
      </View>
      <View onLayout={at('place')}>
        <Field ref={refs.place} label="Hospital or clinic" value={place} onChangeText={typing(setPlace, 'place')} icon="business-outline" maxLength={120} error={bad.place} />
      </View>
      <View onLayout={at('district')} style={{ gap: 6 }}>
        <Group>
          <ListRow icon="location-outline" title={district ?? 'District'} subtitle={district ? undefined : 'Which district is the hospital in?'} onPress={() => setPicking(true)} />
        </Group>
        <ErrorText text={bad.district} />
      </View>
      <Chips label="Day" scroll options={nextDays()} value={day} onChange={(v) => (setDay(v), fix('time'))} />
      <View onLayout={at('time')}>
        <Chips label="When does the session start?" scroll options={HALVES} value={time} onChange={(v) => (setTime(v), fix('time'))} error={bad.time} />
      </View>
      <View onLayout={at('number')}>
        <Field ref={refs.number} label="Your number" value={number} onChangeText={typing((v) => setNumber(v.replace(/\D/g, '')), 'number')} keyboardType="number-pad" maxLength={3} icon="ticket-outline" error={bad.number} />
      </View>
      <View onLayout={at('name')}>
        <Field ref={refs.name} label="Who is seeing the doctor?" value={name} onChangeText={typing(setName, 'name')} placeholder="For example Amma or Mr. P" icon="person-outline" maxLength={60} error={bad.name} />
      </View>
      <Chips label="How long does it take you to get there?" scroll options={TRAVEL} value={travel} onChange={setTravel} />
      <View onLayout={at('consent')}>
        <Checkbox checked={consent} onChange={(v) => (setConsent(v), fix('consent'))} label="Keep these details in Lotus Link. If the visit is for someone else, they agree." error={bad.consent} />
      </View>
      <Sheet visible={picking} onClose={() => setPicking(false)} title="District">
        <DistrictList
          value={district}
          onChange={(d) => {
            setDistrict(d);
            fix('district');
            setPicking(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}
