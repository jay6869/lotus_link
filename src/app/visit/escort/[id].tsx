import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Checkbox, Chips, ErrorState, ErrorText, Field, Loading, Row, Screen, Segmented, T, useReveal, type IconName } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { estimateTotal, formatLkr, formatTime, GENDERS, whenText } from '@/lib/care';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { doctorVisit, isUpcoming, placePoint, readTurn, updateVisit, type DoctorVisit } from '@/lib/doctors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const HOURS = [2, 3, 4, 5, 6, 8].map((h) => ({ value: h, label: `${h} hours` }));
const WHO = [{ value: 'any', label: 'Anyone' }, ...GENDERS];
const DOES: { icon: IconName; text: string }[] = [
  { icon: 'walk-outline', text: 'Goes there with them, and brings them home if you want' },
  { icon: 'time-outline', text: 'Keeps an eye on the number, so nobody misses the turn' },
  { icon: 'chatbox-ellipses-outline', text: 'Asks your questions and writes down what the doctor says' },
];

export default function EscortPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<{ v: DoctorVisit; now: number }>(async () => ({ v: await doctorVisit(id), now: Date.now() }), [id]);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (data.v.role !== 'family' || !isUpcoming(data.v, data.now)) return <ErrorState title="This visit is already over" icon="lock-closed-outline" message="You can ask someone to go along until the visit starts." retryTitle="See the visit" onRetry={() => router.replace(`/visit/${id}`)} />;
  return <Form v={data.v} now={data.now} />;
}

/** One screen instead of the four steps of a care request: the visit already says who, where and when. */
function Form({ v, now }: { v: DoctorVisit; now: number }) {
  const { profile } = useAuth();
  const [meet, setMeet] = useState<'home' | 'clinic'>('home');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState(4);
  const [who, setWho] = useState('any');
  const [rate, setRate] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'address' | 'rate' | 'notes' | 'consent'>();
  const { scrollRef, at, reveal } = useReveal<'address' | 'rate' | 'notes' | 'consent'>();

  // At the home a little before it is time to leave; at the clinic when the family would arrive.
  const leave = new Date(readTurn(v, now).leave).getTime();
  const wanted = meet === 'home' ? leave - 15 * 60000 : leave + v.travel_minutes * 60000;
  const start = new Date(Math.max(wanted, now + 30 * 60000));
  const total = estimateTotal(rate ? Number(rate) : null, 'hour', { hours_per_day: hours, days: 1 });

  async function send() {
    if (busy || !profile) return;
    const e: typeof bad = {};
    if (meet === 'home' && !address.trim()) e.address = 'Add the address, so the carer you choose can find it.';
    if (rate && Number(rate) < 100) e.rate = 'Enter the full amount in rupees, for example 500, or leave it empty.';
    if (contactProblem(notes)) e.notes = CONTACT_MESSAGE;
    if (!consent) e.consent = 'Tick the box to share these details with carers who match.';
    setBad(e);
    const first = (['address', 'rate', 'notes', 'consent'] as const).find((k) => e[k]);
    if (first) return reveal(first);
    setErr(null);
    setBusy(true);
    const spot = placePoint(v.place);
    try {
      const made = must(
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
            district: spot.district,
            lat: spot.lat,
            lng: spot.lng,
            urgency: start.getTime() - now < 12 * 3600 * 1000 ? 'today' : 'scheduled',
            start_at: start.toISOString(),
            pattern: 'one_visit',
            hours_per_day: hours,
            days: 1,
            pref_gender: who === 'any' ? null : who,
            min_qualification: 'any',
            budget_amount: rate ? Number(rate) : null,
            budget_unit: rate ? 'hour' : null,
            notes: notes.trim(),
            consent_health_data: true,
          })
          .select('id')
          .single()
      ) as { id: string };
      await updateVisit(v.id, 'link', made.id);
      router.replace(`/request/${made.id}`);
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
          <Button title="Ask carers near the clinic" icon="paper-plane-outline" onPress={send} loading={busy} />
        </>
      }>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          {trf('Someone to go with {0}', v.patient_label)}
        </T>
        <T v="small">Checked patient attendants answer with their price. You choose who goes.</T>
      </View>
      <Card>
        {DOES.map((x) => (
          <Row key={x.icon} gap={12} style={{ alignItems: 'flex-start' }}>
            <Ionicons name={x.icon} size={20} color={colors.primary} style={{ marginTop: 1 }} />
            <T style={{ flex: 1 }}>{x.text}</T>
          </Row>
        ))}
      </Card>
      <Segmented
        label="Where do they meet?"
        options={[
          { value: 'home', label: 'At home' },
          { value: 'clinic', label: 'At the clinic' },
        ]}
        value={meet}
        onChange={setMeet}
      />
      {meet === 'home' ? (
        <View onLayout={at('address')}>
          <Field label="Address and landmark" icon="home-outline" value={address} onChangeText={typing(setAddress, 'address')} multiline maxLength={300} placeholder="House number and road, and a landmark, for example opposite the temple" hint="Shared only with the carer you choose." error={bad.address} />
        </View>
      ) : null}
      <T v="small" num>
        {trf('They come {0}. Your turn should be about {1}, and we tell them if it moves.', whenText(start.toISOString()), formatTime(readTurn(v, now).turn))}
      </T>
      <Chips label="For how long?" options={HOURS} value={hours} onChange={setHours} />
      <Chips label="Who should it be?" options={WHO} value={who} onChange={setWho} />
      <View onLayout={at('rate')}>
        <Field
          label="Rate per hour (optional)"
          prefix="Rs."
          value={rate}
          onChangeText={typing((x) => setRate(x.replace(/\D/g, '')), 'rate')}
          keyboardType="number-pad"
          maxLength={6}
          error={bad.rate}
          hint={total ? `About ${formatLkr(total)} in all, paid to the carer directly.` : 'Leave it empty and carers tell you their price.'}
        />
      </View>
      <View onLayout={at('notes')}>
        <Field label="Anything they should know? (optional)" value={notes} onChangeText={typing(setNotes, 'notes')} multiline maxLength={600} placeholder="For example: walks slowly, uses a stick" error={bad.notes} />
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
