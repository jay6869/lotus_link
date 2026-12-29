import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Button, Card, Checkbox, Chips, ErrorState, ErrorText, Field, Group, ListRow, Loading, Row, Screen, Segmented, T, TextLink, useReveal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { estimateTotal, formatLkr, formatTime, GENDERS, isExactSpot, whenInside } from '@/lib/care';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { doctorVisit, escortState, isUpcoming, placePoint, readTurn, updateVisit, type DoctorVisit } from '@/lib/doctors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

type Home = { address: string; place: Place };
const HOURS = [2, 3, 4, 5, 6, 8].map((n) => ({ value: n, label: `${n} hours` }));
const MIN = 60000;

/** Asks carers to go to the doctor with someone. It becomes an ordinary care request, tied to the visit. */
export default function Escort() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const { data, error, reload } = useData<{ v: DoctorVisit; home: Home | null; now: number }>(
    async () => {
      const v = await doctorVisit(id);
      // Where carers came to this person before.
      const [last] = must(
        await supabase
          .from('care_requests')
          .select('address_line, district, lat, lng')
          .eq('seeker_id', uid)
          .eq('setting', 'home')
          .eq('patient_label', v.patient_label)
          .order('created_at', { ascending: false })
          .limit(1)
      ) as { address_line: string | null; district: string; lat: number; lng: number }[];
      return { v, home: last?.address_line ? { address: last.address_line, place: { district: last.district, lat: last.lat, lng: last.lng, pinned: isExactSpot(last.lat, last.lng) } } : null, now: Date.now() };
    },
    [id, uid],
    { wait: !uid }
  );

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (data.v.role !== 'family' || !isUpcoming(data.v, data.now)) {
    return (
      <ErrorState
        title="This visit is already over"
        icon="lock-closed-outline"
        message="You can ask someone to go along until the visit starts."
        retryTitle="See the visit"
        onRetry={() => router.replace(`/visit/${id}`)}
      />
    );
  }
  // Asked already: one request is enough for one visit.
  const state = escortState(data.v);
  if (state === 'looking') return <Redirect href={`/request/${data.v.escort!.request_id}`} />;
  if (state === 'booked') return <Redirect href={`/booking/${data.v.escort!.booking_id}`} />;
  return <Form v={data.v} home={data.home} now={data.now} />;
}

type Key = 'place' | 'address' | 'rate' | 'notes' | 'consent';
const KEYS: Key[] = ['address', 'place', 'rate', 'notes', 'consent'];

function Form({ v, home, now }: { v: DoctorVisit; home: Home | null; now: number }) {
  const { profile } = useAuth();
  const [meet, setMeet] = useState<'home' | 'clinic'>('home');
  /** The address of an earlier visit is only a line until somebody wants to change it. */
  const [known, setKnown] = useState(!!home);
  const [address, setAddress] = useState(home?.address ?? '');
  const [place, setPlace] = useState<Place>(home?.place ?? { district: '', lat: null, lng: null });
  const [hours, setHours] = useState(4);
  const [gender, setGender] = useState('any');
  const [rate, setRate] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  /** The request, if it was sent but could not be tied to the visit yet: trying again must not post it twice. */
  const sent = useRef<string | null>(null);

  const turn = readTurn(v, now);
  const leave = new Date(turn.leave).getTime();
  // A quarter of an hour at home before they leave, or at the clinic when the patient gets there. Nobody can come in five minutes.
  const start = new Date(Math.max(meet === 'home' ? leave - 15 * MIN : leave + v.travel_minutes * MIN, now + 30 * MIN));
  const total = estimateTotal(rate ? Number(rate) : null, 'hour', { hours_per_day: hours, days: 1 });

  async function ask() {
    if (busy || !profile) return;
    const p: typeof bad = {};
    if (meet === 'home' && !address.trim()) p.address = 'Add the address, so the carer you choose can find it.';
    if (meet === 'home' && (!place.district || place.lat == null)) p.place = 'Choose the district or share your location.';
    if (rate && Number(rate) < 100) p.rate = 'Enter the full amount in rupees, for example 500, or leave it empty.';
    if (contactProblem(notes)) p.notes = CONTACT_MESSAGE;
    if (!consent) p.consent = 'Tick the box to share these details with carers who match.';
    setBad(p);
    const first = KEYS.find((k) => p[k]);
    if (first) {
      reveal(first);
      return;
    }
    setErr(null);
    setBusy(true);
    const where = meet === 'home' ? { district: place.district, lat: place.lat!, lng: place.lng! } : placePoint(v.place);
    try {
      sent.current ??= (
        must(
          await supabase
            .from('care_requests')
            .insert({
              seeker_id: profile.id,
              provider_type: 'attendant',
              services: ['clinic_escort'],
              patient_label: v.patient_label,
              patient_age: v.patient_age,
              condition: '',
              setting: meet === 'home' ? 'home' : 'hospital',
              hospital_name: meet === 'home' ? null : v.place.name,
              address_line: meet === 'home' ? address.trim() : null,
              ...where,
              urgency: start.getTime() - now < 12 * 60 * MIN ? 'today' : 'scheduled',
              start_at: start.toISOString(),
              pattern: 'one_visit',
              hours_per_day: hours,
              days: 1,
              pref_gender: gender === 'any' ? null : gender,
              min_qualification: 'any',
              budget_amount: rate ? Number(rate) : null,
              budget_unit: rate ? 'hour' : null,
              notes: notes.trim(),
              consent_health_data: true,
            })
            .select('id')
            .single()
        ) as { id: string }
      ).id;
      await updateVisit(v.id, 'link', sent.current);
      router.replace(`/request/${sent.current}`);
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
          <Button title={meet === 'home' ? 'Ask carers nearby' : 'Ask carers near the clinic'} icon="paper-plane-outline" onPress={ask} loading={busy} />
        </>
      }>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          {trf('Someone to go with {0}', v.patient_label)}
        </T>
        <T v="small">Checked patient attendants answer with their price. You choose who goes.</T>
      </View>

      <Card>
        {(
          [
            { icon: 'walk-outline', text: 'Goes there with them, and brings them home if you want' },
            { icon: 'time-outline', text: 'Keeps an eye on the number, so nobody misses the turn' },
            { icon: 'chatbox-ellipses-outline', text: 'Asks your questions and writes down what the doctor says' },
          ] as const
        ).map((x) => (
          <Row key={x.icon} gap={12} style={{ alignItems: 'flex-start' }}>
            <Ionicons name={x.icon} size={20} color={colors.primary} style={{ marginTop: 1 }} />
            <T style={{ flex: 1 }}>{x.text}</T>
          </Row>
        ))}
      </Card>

      <View style={{ gap: 8 }}>
        <T v="label">Where do they meet?</T>
        <Segmented
          label="Where do they meet?"
          options={[
            { value: 'home', label: 'At home' },
            { value: 'clinic', label: 'At the clinic' },
          ]}
          value={meet}
          onChange={setMeet}
        />
        <T v="small" num>
          {trf('They come {0}. Your turn should be about {1}, and we tell them if it moves.', whenInside(start.toISOString()), formatTime(turn.turn))}
        </T>
      </View>

      {meet === 'home' && known ? (
        <Group>
          <ListRow
            icon="home-outline"
            title={address}
            subtitle={trf('From your last request for {0}', v.patient_label)}
            right={<TextLink title="Change" accessibilityLabel="Change the address" onPress={() => setKnown(false)} />}
          />
        </Group>
      ) : null}
      {meet === 'home' && !known ? (
        <View onLayout={at('address')}>
          <Field
            label="Address and landmark"
            icon="home-outline"
            value={address}
            onChangeText={typing(setAddress, 'address')}
            multiline
            maxLength={300}
            placeholder="House number and road, and a landmark, for example opposite the temple"
            hint="Shared only with the carer you choose."
            error={bad.address}
          />
        </View>
      ) : null}
      {meet === 'home' && !known ? (
        <View onLayout={at('place')}>
          <LocationPicker
            kind="home"
            label="Where is the home?"
            value={place}
            onChange={(x) => {
              setPlace(x);
              if (bad.place) setBad((b) => ({ ...b, place: undefined }));
            }}
            error={bad.place}
          />
        </View>
      ) : null}

      <Chips label="For how long?" options={HOURS} value={hours} onChange={setHours} />
      <Chips label="Who should it be?" options={[{ value: 'any', label: 'Anyone' }, ...GENDERS]} value={gender} onChange={setGender} />
      <View onLayout={at('rate')}>
        <Field
          label="Rate per hour (optional)"
          prefix="Rs."
          value={rate}
          onChangeText={typing((t) => setRate(t.replace(/\D/g, '')), 'rate')}
          keyboardType="number-pad"
          maxLength={6}
          error={bad.rate}
          hint={total ? `About ${formatLkr(total)} in all, paid to the carer directly.` : 'Leave it empty and carers tell you their price.'}
        />
      </View>
      <View onLayout={at('notes')}>
        <Field
          label="Anything they should know? (optional)"
          value={notes}
          onChangeText={typing(setNotes, 'notes')}
          multiline
          maxLength={600}
          placeholder="For example: walks slowly, uses a stick"
          error={bad.notes}
        />
      </View>
      <View onLayout={at('consent')}>
        <Checkbox
          checked={consent}
          onChange={(x) => {
            setConsent(x);
            if (x) setBad((b) => ({ ...b, consent: undefined }));
          }}
          label="Share the age and these notes with carers who match. The one I choose also sees the name, the address, the number and my questions for the doctor."
          error={bad.consent}
        />
      </View>
    </Screen>
  );
}
