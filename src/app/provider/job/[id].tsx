import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { Badge, Button, Card, Empty, ErrorText, Field, H2, KeyValue, Loading, P, Row, Screen } from '@/components/ui';
import {
  BUDGET_UNITS,
  GENDERS,
  MIN_QUALIFICATION,
  MOBILITY,
  PATTERNS,
  formatLkr,
  formatWhen,
  labelOf,
  serviceLabel,
  typeTitle,
  type NearbyRequest,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';

export default function Job() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<NearbyRequest | null | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('nearby_requests');
    const found = ((data as NearbyRequest[]) ?? []).find((r) => r.id === id) ?? null;
    setJob(found);
    if (!found) {
      // Maybe it was booked with me.
      const { data: b } = await supabase.from('bookings').select('id').eq('request_id', id).maybeSingle();
      if (b) router.replace(`/booking/${b.id}`);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function respond() {
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('respond_to_request', {
      p_request: id,
      p_message: message.trim(),
      p_rate: rate ? Number(rate) : null,
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    load();
  }

  async function withdraw() {
    setBusy(true);
    await supabase.rpc('withdraw_response', { p_request: id });
    setBusy(false);
    load();
  }

  if (job === undefined) return <Loading />;
  if (job === null) return <Screen><Empty title="This request is no longer open" body="It may have been filled, cancelled or expired." /></Screen>;

  const responded = job.my_response === 'interested';

  return (
    <Screen>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{typeTitle(job.provider_type)}</H2>
          {job.urgency === 'asap' ? <Badge text="Urgent" tone="danger" /> : null}
        </Row>
        <P>{job.services.map(serviceLabel).join(', ')}</P>
        <KeyValue k="Distance" v={`${job.distance_km} km`} />
        <KeyValue k="Where" v={job.setting === 'hospital' ? `${job.hospital_name}, ${job.district}` : `Home, ${job.district}`} />
        <KeyValue k="Starts" v={formatWhen(job.start_at)} />
        <KeyValue k="Pattern" v={`${labelOf(PATTERNS, job.pattern)}${job.hours_per_day ? `, ${job.hours_per_day} h/day` : ''}, ${job.days} day(s)`} />
        <KeyValue
          k="Person"
          v={[job.patient_age ? `${job.patient_age} yrs` : '', labelOf(GENDERS, job.patient_gender), labelOf(MOBILITY, job.mobility)].filter(Boolean).join(', ')}
        />
        <KeyValue k="Condition" v={job.condition} />
        <KeyValue k="Needs" v={job.min_qualification !== 'any' ? labelOf(MIN_QUALIFICATION, job.min_qualification) : ''} />
        <KeyValue k="Budget" v={job.budget_amount ? `${formatLkr(job.budget_amount)} ${labelOf(BUDGET_UNITS, job.budget_unit)}` : 'Not given'} />
        <KeyValue k="Notes" v={job.notes} />
        <P muted>The address and contact number are shared if the family chooses you.</P>
      </Card>

      {responded ? (
        <Card>
          <Badge text="You said you're interested" />
          <P muted>The family will see your profile. You'll get a booking if they choose you.</P>
          <Button title="Withdraw" kind="secondary" onPress={withdraw} loading={busy} />
        </Card>
      ) : (
        <Card>
          <H2>Interested?</H2>
          <Field label="Message to the family (optional)" value={message} onChangeText={setMessage} multiline placeholder="e.g. I can come at 8am. I have cared for stroke patients." />
          <Field label="Your rate in Rs. (optional)" value={rate} onChangeText={setRate} keyboardType="number-pad" hint={job.budget_unit ? `Same unit as their budget: ${labelOf(BUDGET_UNITS, job.budget_unit)}` : undefined} />
          <ErrorText text={err} />
          <Button title="I'm interested" onPress={respond} loading={busy} />
        </Card>
      )}
    </Screen>
  );
}
