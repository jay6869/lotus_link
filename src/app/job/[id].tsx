import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MetaLine, ServiceTags } from '@/components/care-cards';
import { Banner, Button, Card, confirm, EmptyState, ErrorText, Field, IconCircle, KeyValue, Loading, Pill, Row, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BUDGET_UNITS,
  GENDERS,
  MIN_QUALIFICATION,
  MOBILITY,
  durationText,
  estimateTotal,
  formatLkr,
  formatWhen,
  labelOf,
  timeAgo,
  timeLeft,
  typeInfo,
  type NearbyRequest,
} from '@/lib/care';
import { useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const QUICK = ['I can come on time and stay the full hours.', 'I have done this kind of care before.', 'I live close by.'];

export default function Job() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [message, setMessage] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: job, reload } = useData<NearbyRequest | null>(
    async () => {
      const { data } = await supabase.rpc('nearby_requests');
      const found = ((data as NearbyRequest[]) ?? []).find((r) => r.id === id) ?? null;
      if (!found) {
        // Maybe the family already chose me.
        const { data: b } = await supabase.from('bookings').select('id').eq('request_id', id).maybeSingle();
        if (b) router.replace(`/booking/${(b as { id: string }).id}`);
      }
      return found;
    },
    [id],
    { live: profile?.id ?? null }
  );

  if (job === undefined) return <Loading />;
  if (job === null) {
    return (
      <Screen>
        <Card>
          <EmptyState icon="hourglass-outline" title="This request is no longer open" body="The family may have chosen someone, cancelled it, or it expired." action="See other requests" onAction={() => router.replace('/work')} />
        </Card>
      </Screen>
    );
  }

  const t = typeInfo(job.provider_type);
  const responded = job.my_response === 'interested';
  const total = estimateTotal(rate ? Number(rate) : job.budget_amount, job.budget_unit, job);

  async function respond() {
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('respond_to_request', { p_request: id, p_message: message.trim(), p_rate: rate ? Number(rate) : null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    reload();
  }

  async function withdraw() {
    if (!(await confirm('Take back your offer?', 'The family will no longer see you for this request.', 'Take back'))) return;
    setBusy(true);
    await supabase.rpc('withdraw_response', { p_request: id });
    setBusy(false);
    reload();
  }

  return (
    <Screen
      footer={
        responded ? (
          <Button title="Take back my offer" kind="secondary" onPress={withdraw} loading={busy} />
        ) : (
          <>
            <ErrorText text={err} />
            <Button title="I can help" icon="hand-left" onPress={respond} loading={busy} />
          </>
        )
      }>
      <Card>
        <Row gap={6} wrap>
          {job.is_direct ? <Pill text="The family asked for you" tone="sage" icon="star" /> : null}
          {job.urgency === 'asap' ? <Pill text="Urgent" tone="danger" icon="flash" /> : null}
          <Pill text={`${job.response_count} offered`} tone="grey" icon="people" />
          <Pill text={timeLeft(job.expires_at)} tone="info" icon="hourglass-outline" />
        </Row>
        <Row gap={12}>
          <IconCircle name={t.icon} size={50} bg={t.tint[0]} color={t.tint[1]} />
          <View style={{ flex: 1 }}>
            <T v="h2">{t.title}</T>
            <T v="caption">Posted {timeAgo(job.created_at)}</T>
          </View>
        </Row>
        <ServiceTags services={job.services} max={6} />
        <View style={{ gap: 8, marginTop: 4 }}>
          <MetaLine icon="calendar-outline" text={formatWhen(job.start_at)} color={colors.ink} />
          <MetaLine icon="time-outline" text={durationText(job)} color={colors.ink} />
          <MetaLine icon="location-outline" text={`${job.setting === 'hospital' ? `${job.hospital_name}, ` : ''}${job.district} · ${job.distance_km} km from you`} color={colors.ink} />
          <MetaLine icon="cash-outline" text={job.budget_amount ? `${formatLkr(job.budget_amount)} ${labelOf(BUDGET_UNITS, job.budget_unit)}` : 'No budget given, offer your rate'} color={colors.ink} />
        </View>
      </Card>

      <Section title="About the person">
        <Card>
          <KeyValue icon="person-outline" k="Person" v={[job.patient_age ? `${job.patient_age} years` : null, labelOf(GENDERS, job.patient_gender)].filter(Boolean).join(', ') || 'Household help'} />
          <KeyValue icon="accessibility-outline" k="Mobility" v={labelOf(MOBILITY, job.mobility)} />
          <KeyValue icon="medical-outline" k="Condition" v={job.condition} />
          <KeyValue icon="ribbon-outline" k="Needs" v={job.min_qualification !== 'any' ? labelOf(MIN_QUALIFICATION, job.min_qualification) : ''} />
          <KeyValue icon="document-text-outline" k="Family's notes" v={job.notes} />
        </Card>
        <T v="caption">You will see the name, address and phone number only if the family chooses you.</T>
      </Section>

      {responded ? (
        <Banner
          tone="ok"
          icon="checkmark-circle"
          title="You offered to help"
          body="The family can see your profile now. If they choose you, you get a notification and the booking appears in Bookings."
        />
      ) : (
        <Section title="Your offer">
          <Field
            label="Message to the family"
            value={message}
            onChangeText={setMessage}
            multiline
            placeholder="Say when you can come and your experience with this kind of care."
          />
          <Row gap={6} wrap>
            {QUICK.map((q) => (
              <Button key={q} title={q} kind="soft" size="sm" full={false} onPress={() => setMessage((m) => (m ? `${m} ${q}` : q))} />
            ))}
          </Row>
          <Field
            label={`Your rate ${labelOf(BUDGET_UNITS, job.budget_unit ?? 'day')}`}
            prefix="Rs."
            value={rate}
            onChangeText={(v) => setRate(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            placeholder={job.budget_amount ? String(job.budget_amount) : 'Your usual rate'}
            hint={total ? `About ${formatLkr(total)} for the whole job. Families pay you directly.` : 'Leave empty to accept the family budget.'}
          />
        </Section>
      )}
    </Screen>
  );
}
