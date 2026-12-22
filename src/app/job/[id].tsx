import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import { Banner, Button, confirm, EmptyState, ErrorState, ErrorText, Field, Group, KeyValue, Loading, Pill, Row, Screen, Section, T, UrgentLabel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BUDGET_UNITS,
  MIN_QUALIFICATION,
  MOBILITY,
  durationText,
  estimateTotal,
  formatLkr,
  formatWhen,
  labelOf,
  personText,
  perText,
  plural,
  rateText,
  timeAgo,
  timeLeft,
  typeInfo,
  type NearbyRequest,
} from '@/lib/care';
import { contactProblem } from '@/lib/contact';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useRepeatCare } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const QUICK = ['I can come on time and stay the full hours.', 'I have done this kind of care before.', 'I live close by.'];

export default function Job() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [message, setMessage] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [declined, setDeclined] = useState(false);
  const repeatCare = useRepeatCare();
  const [err, setErr] = useState<string | null>(null);

  const { data: job, error, reload } = useData<NearbyRequest | null>(
    async () => {
      // A failed load shows "Try again"; only a successful load that lacks the job means it closed.
      const list = (must(await supabase.rpc('nearby_requests')) as NearbyRequest[] | null) ?? [];
      const found = list.find((r) => r.id === id) ?? null;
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

  if (job === undefined && error) return <ErrorState message={error} onRetry={reload} />;
  if (job === undefined) return <Loading label="Loading request" />;
  if (declined) {
    return (
      <Screen>
        <Group>
          <EmptyState icon="checkmark-circle-outline" title="The family has been told" body="They can ask another carer now. Saying no does not affect your profile." action="See other requests" onAction={() => router.replace('/work')} />
        </Group>
      </Screen>
    );
  }
  if (job === null) {
    return (
      <Screen>
        <Group>
          <EmptyState icon="hourglass-outline" title="This request is no longer open" body="The family may have chosen someone, cancelled it, or it expired." action="See other requests" onAction={() => router.replace('/work')} />
        </Group>
      </Screen>
    );
  }

  const t = typeInfo(job.provider_type);
  const responded = job.my_response === 'interested';
  const total = estimateTotal(rate ? Number(rate) : job.budget_amount, job.budget_unit, job);
  // A family I know asked me at a rate: my yes books it, unless I ask for more.
  const family = job.known_family ?? null;
  const books = !!job.auto_book && !!job.budget_amount && (!rate || Number(rate) <= job.budget_amount);
  const blocked = contactProblem(message);
  const pay = perText(job.budget_amount, job.budget_unit) || 'No budget given. Offer your rate.';

  async function respond() {
    if (busy) return;
    if (blocked) return setErr(blocked);
    setErr(null);
    setBusy('yes');
    const { error: e } = await supabase.rpc('respond_to_request', { p_request: id, p_message: message.trim(), p_rate: rate ? Number(rate) : null });
    setBusy(null);
    if (e) return setErr(errorText(e));
    // Booked straight away: the next load finds the booking and opens it.
    reload();
  }

  async function decline() {
    if (busy) return;
    if (!(await confirm('Say you can’t come?', 'The family is told now, so they can ask someone else in time.', 'I can’t come'))) return;
    setErr(null);
    setBusy('no');
    const { error: e } = await supabase.rpc('decline_request', { p_request: id });
    setBusy(null);
    if (e) return setErr(errorText(e));
    setDeclined(true);
  }

  async function withdraw() {
    if (busy) return;
    if (!(await confirm('Take back your offer?', 'The family will no longer see you for this request.', 'Take back'))) return;
    setErr(null);
    setBusy('no');
    const { error: e } = await supabase.rpc('withdraw_response', { p_request: id });
    setBusy(null);
    if (e) return setErr(errorText(e));
    reload();
  }

  const person = personText({ age: job.patient_age, gender: job.patient_gender }) || 'Household help';

  return (
    <Screen
      keyboard
      footer={
        <>
          <ErrorText text={err} />
          {responded ? (
            <Button title="Take back my offer" kind="secondary" onPress={withdraw} loading={busy === 'no'} />
          ) : (
            <Row gap={12}>
              {job.is_direct && repeatCare ? (
                <View style={{ flex: 1 }}>
                  <Button title="I can’t come" kind="secondary" onPress={decline} loading={busy === 'no'} disabled={busy === 'yes'} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button title={books ? 'Accept' : 'I can help'} icon={books ? 'checkmark' : 'hand-left-outline'} onPress={respond} loading={busy === 'yes'} disabled={busy === 'no'} />
              </View>
            </Row>
          )}
        </>
      }>
      <View style={{ gap: 6 }}>
        <Row gap={8} wrap>
          {job.urgency === 'asap' ? <UrgentLabel /> : null}
          {job.is_direct ? <Pill text={family ? trf('{0} wants you again', family) : 'The family asked for you'} tone="sage" icon="star-outline" /> : null}
          <T v="caption">
            {timeLeft(job.expires_at)}
            {job.is_direct ? '' : ` · ${plural(job.response_count, 'offer')} so far`}
          </T>
        </Row>
        <T v="title" header>
          {trf(job.setting === 'hospital' ? '{0} at a hospital' : '{0} at home', tr(t.title))}
        </T>
        <T v="small">Posted {timeAgo(job.created_at)}</T>
      </View>

      <Group>
        <View style={{ padding: 16 }}>
          <KeyValue icon="calendar-outline" k="Starts" v={formatWhen(job.start_at)} />
        </View>
        <View style={{ padding: 16 }}>
          <KeyValue icon="time-outline" k="How long" v={durationText(job)} />
        </View>
        <View style={{ padding: 16 }}>
          <KeyValue icon="location-outline" k="Distance" v={`${job.setting === 'hospital' ? `${job.hospital_name}, ` : ''}${job.district} · ${trf('{0} km from you', job.distance_km)}`} />
        </View>
        <View style={{ padding: 16 }}>
          <KeyValue icon="cash-outline" k="Family's budget" v={pay} />
        </View>
      </Group>

      <Section title="Care needed">
        <ServiceTags services={job.services} max={job.services.length} />
        <Group>
          {[
            { icon: 'person-outline' as const, k: 'Person', v: person },
            { icon: 'accessibility-outline' as const, k: 'Mobility', v: labelOf(MOBILITY, job.mobility) },
            { icon: 'medical-outline' as const, k: 'Condition', v: job.condition },
            { icon: 'ribbon-outline' as const, k: 'Needs', v: job.min_qualification !== 'any' ? labelOf(MIN_QUALIFICATION, job.min_qualification) : '' },
            { icon: 'document-text-outline' as const, k: "Family's notes", v: job.notes },
          ]
            .filter((x) => x.v)
            .map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={x.v} />
              </View>
            ))}
        </Group>
        <Row gap={8} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.muted} style={{ marginTop: 2 }} />
          <T v="caption" style={{ flex: 1 }}>
            {books ? 'When you accept, you see the name, address and phone number in the booking.' : 'You will see the name, address and phone number only if the family chooses you.'}
          </T>
        </Row>
      </Section>

      {responded ? (
        <Banner tone="ok" icon="checkmark-circle-outline" title="You offered to help" body="The family can see your profile now. If they choose you, you get a notification and the booking appears in Bookings." />
      ) : (
        <Section title="Your offer">
          {job.auto_book && job.budget_amount ? (
            <Banner
              tone="ok"
              icon="checkmark-circle-outline"
              title={trf('Accept at {0} and it is booked', rateText(job.budget_amount, job.budget_unit))}
              body={trf('If you ask for more, {0} decides first.', family ?? tr('the family'))}
            />
          ) : null}
          <Field
            label="Message to the family (optional)"
            value={message}
            onChangeText={(v) => {
              setMessage(v);
              if (err) setErr(null);
            }}
            multiline
            placeholder="Say when you can come and your experience with this kind of care."
            error={blocked}
          />
          {books ? null : (
            <View style={{ gap: 8 }}>
              <T v="caption">Add a sentence</T>
              <Group>
                {QUICK.map((q) => (
                  <Pressable
                    key={q}
                    onPress={() => setMessage((m) => (m ? `${m} ${tr(q)}` : tr(q)))}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`Add: ${q}`)}
                    style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 48, paddingHorizontal: 16, paddingVertical: 10 }, pressed && { backgroundColor: colors.pressed }]}>
                    <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                    <T v="body" style={{ flex: 1 }}>
                      {q}
                    </T>
                  </Pressable>
                ))}
              </Group>
            </View>
          )}
          <Field
            label={`Your rate ${labelOf(BUDGET_UNITS, job.budget_unit ?? 'day')} (optional)`}
            prefix="Rs."
            value={rate}
            onChangeText={(v) => setRate(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            maxLength={7}
            placeholder={job.budget_amount ? String(job.budget_amount) : 'Your usual rate'}
            hint={total ? `About ${formatLkr(total)} for the whole job. Families pay you directly.` : 'Leave empty to accept the family budget.'}
          />
        </Section>
      )}
    </Screen>
  );
}
