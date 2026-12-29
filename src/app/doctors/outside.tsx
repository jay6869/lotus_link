import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { DistrictList } from '@/components/location-picker';
import { Button, Checkbox, Chips, ErrorText, Field, Group, ListRow, Screen, Sheet, T, useReveal, type InputRef } from '@/components/ui';
import { nextDays, START_TIMES } from '@/lib/care';
import { TRAVEL } from '@/lib/doctors';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { useProblems } from '@/lib/form';
import { must } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';

/** Sessions start on the half hour as well: 5, 5:30, 6, … as minutes of the day. */
const TIMES = START_TIMES.flatMap((t) => [
  { value: t.value * 60, label: t.label },
  { value: t.value * 60 + 30, label: t.label.replace(' ', ':30 ') },
]);
/** A session that began this long ago may still be running. */
const STILL_ON = 6 * 3600000;

const KEYS = ['doctor', 'place', 'district', 'time', 'number', 'name', 'consent'] as const;
type Key = (typeof KEYS)[number];
type Draft = { doctor: string; place: string; district: string | null; day: string; minute: number | null; number: string; name: string; travel: number };
const DRAFT = 'doctor.outside';

/** A number from a hospital that doesn't use Lotus Link. It stays booked there; here it gets the leaving time, a companion and the notes. */
export default function OutsideNumber() {
  const [draft] = useState(() => readDraft<Draft>(DRAFT));
  const days = nextDays();
  const [doctor, setDoctor] = useState(draft?.doctor ?? '');
  const [place, setPlace] = useState(draft?.place ?? '');
  const [district, setDistrict] = useState<string | null>(draft?.district ?? null);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(days.some((d) => d.value === draft?.day) ? draft!.day : days[0].value);
  const [minute, setMinute] = useState<number | null>(draft?.minute ?? null);
  const [number, setNumber] = useState(draft?.number ?? '');
  const [name, setName] = useState(draft?.name ?? '');
  const [travel, setTravel] = useState(draft?.travel ?? 30);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const doctorRef = useRef<InputRef>(null);
  const placeRef = useRef<InputRef>(null);
  const numberRef = useRef<InputRef>(null);
  const nameRef = useRef<InputRef>(null);
  const fix = (k: Key) => bad[k] && setBad((b) => ({ ...b, [k]: undefined }));

  useEffect(() => {
    if (doctor || place || number || name) saveDraft(DRAFT, { doctor, place, district, day, minute, number, name, travel } satisfies Draft);
    else clearDraft(DRAFT);
  }, [doctor, place, district, day, minute, number, name, travel]);

  async function add() {
    if (busy) return;
    const start = new Date(day);
    start.setMinutes(minute ?? 0);
    const p: typeof bad = {};
    if (!doctor.trim()) p.doctor = 'Add the doctor’s name, as it is on your slip.';
    if (!place.trim()) p.place = 'Add the hospital or clinic.';
    if (!district) p.district = 'Choose the district.';
    if (minute == null) p.time = 'Pick the time the session starts.';
    else if (start.getTime() < Date.now() - STILL_ON) p.time = 'That time has passed. Pick a later time.';
    if (!Number(number) || Number(number) > 300) p.number = 'Add your number, between 1 and 300.';
    if (!name.trim()) p.name = 'Add a first name or nickname, for example "Amma".';
    if (!consent) p.consent = 'Tick the box to keep these details in Lotus Link.';
    setBad(p);
    const first = KEYS.find((k) => p[k]);
    if (first) {
      reveal(first);
      const box = { doctor: doctorRef, place: placeRef, number: numberRef, name: nameRef }[first as string];
      box?.current?.focus();
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const visit = must(
        await supabase.rpc('add_doctor_number', {
          p_doctor: doctor.trim(),
          p_place: place.trim(),
          p_district: district,
          p_starts_at: start.toISOString(),
          p_number: Number(number),
          p_patient: name.trim(),
          p_age: null,
          p_travel: travel,
          p_consent: consent,
        })
      ) as string;
      clearDraft(DRAFT);
      router.replace(`/visit/${visit}?new=1`);
    } catch (e) {
      setErr(errorText(e));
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
        <Field
          ref={doctorRef}
          label="Doctor"
          value={doctor}
          onChangeText={typing(setDoctor, 'doctor')}
          placeholder="As it is on your slip"
          icon="medkit-outline"
          maxLength={80}
          error={bad.doctor}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => placeRef.current?.focus()}
        />
      </View>
      <View onLayout={at('place')}>
        <Field ref={placeRef} label="Hospital or clinic" value={place} onChangeText={typing(setPlace, 'place')} icon="business-outline" maxLength={120} error={bad.place} />
      </View>
      <View onLayout={at('district')} style={{ gap: 6 }}>
        <Group>
          <ListRow icon="location-outline" title={district ?? 'District'} subtitle={district ? undefined : 'Which district is the hospital in?'} onPress={() => setOpen(true)} />
        </Group>
        <ErrorText text={bad.district} />
      </View>
      <Chips
        label="Day"
        scroll
        options={days}
        value={day}
        onChange={(v) => {
          setDay(v);
          fix('time');
        }}
      />
      <View onLayout={at('time')}>
        <Chips
          label="When does the session start?"
          scroll
          options={TIMES}
          value={minute}
          onChange={(v) => {
            setMinute(v);
            fix('time');
          }}
          error={bad.time}
        />
      </View>
      <View onLayout={at('number')}>
        <Field
          ref={numberRef}
          label="Your number"
          value={number}
          onChangeText={typing((v) => setNumber(v.replace(/\D/g, '')), 'number')}
          keyboardType="number-pad"
          maxLength={3}
          icon="ticket-outline"
          error={bad.number}
        />
      </View>
      <View onLayout={at('name')}>
        <Field ref={nameRef} label="Who is seeing the doctor?" value={name} onChangeText={typing(setName, 'name')} placeholder="For example Amma or Mr. P" icon="person-outline" maxLength={60} error={bad.name} />
      </View>
      <Chips label="How long does it take you to get there?" scroll options={TRAVEL} value={travel} onChange={setTravel} />
      <View onLayout={at('consent')}>
        <Checkbox
          checked={consent}
          onChange={(v) => {
            setConsent(v);
            fix('consent');
          }}
          label="Keep these details in Lotus Link. If the visit is for someone else, they agree."
          error={bad.consent}
        />
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)} title="District">
        <DistrictList
          value={district}
          onChange={(d) => {
            setDistrict(d);
            fix('district');
            setOpen(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}
