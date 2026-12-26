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
  openUntil,
  plural,
  rateText,
  startPassed,
  timeAgo,
  timeLeft,
  typeInfo,
  type NearbyRequest,
  type Provider,
} from '@/lib/care';
import { contactProblem } from '@/lib/contact';
import { must, useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useRepeatCare } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const QUICK = ['I can come on time and stay the full hours.', 'I have done this kind of care before.', 'I live close by.'];

type Data = {
  job: NearbyRequest | null;
  /** My usual prices, and whether I am set to available. */
  me: Pick<Provider, 'rate_hour' | 'rate_day' | 'available_now' | 'status'> | null;
  offer: { message: string; proposed_rate: number | null } | null;
};

/** Below this somebody meant thousands. */
const MIN_RATE = 100;

/** false once we know the database is from before update 8: it can only send the whole list of jobs. */
let askByJob: boolean | undefined;

/** This one job, if it is still open and for me. The page asks again every 20 seconds, so it asks for one job, not for all of them. */
async function thisJob(id: string) {
  if (askByJob !== false) {
    const one = await supabase.rpc('nearby_requests', { p_id: id });
    if (one.error?.code !== 'PGRST202') {
      if (!one.error) askByJob = true;
      return one;
    }
    askByJob = false;
  }
  return supabase.rpc('nearby_requests');
}

export default function Job() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [message, setMessage] = useState('');
  /** What was typed. Until then the usual price is suggested when the family gave no budget. */
  const [typedRate, setTypedRate] = useState<string | null>(null);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [declined, setDeclined] = useState(false);
  const repeatCare = useRepeatCare();
  const [err, setErr] = useState<string | null>(null);

  const { data, error, reload } = useData<Data>(
    async () => {
      // A failed load shows "Try again"; only a successful load that lacks the job means it closed.
      const [list, me, offer] = await Promise.all([
        thisJob(id),
        supabase.from('providers').select('rate_hour, rate_day, available_now, status').eq('id', profile!.id).maybeSingle(),
        supabase.from('request_responses').select('message, proposed_rate').eq('request_id', id).eq('provider_id', profile!.id).eq('status', 'interested').maybeSingle(),
      ]);
      const found = ((must(list) as NearbyRequest[] | null) ?? []).find((r) => r.id === id && !startPassed(r)) ?? null;
      if (!found) {
        // Maybe the family already chose me.
        const { data: b } = await supabase.from('bookings').select('id').eq('request_id', id).maybeSingle();
        if (b) router.replace(`/booking/${(b as { id: string }).id}`);
      }
      return { job: found, me: me.data as Data['me'], offer: offer.data as Data['offer'] };
    },
    [id, profile?.id],
    { live: profile?.id ?? null, wait: !profile }
  );

  useEvery(data?.job ? 20000 : null, reload);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading request" />;
  const { job, me, offer } = data;
  if (declined) {
    return (
      <Screen>
        <Group>
          <EmptyState icon="checkmark-circle-outline" title="The family has been told" body="They can ask another carer now. Saying no does not affect your profile." action="See other requests" onAction={() => router.replace('/work')} />
        </Group>
      </Screen>
    );
  }
  if (!job) {
    const away = me?.status === 'approved' && !me.available_now;
    return (
      <Screen>
        <Group>
          {away ? (
            <EmptyState icon="moon-outline" title="You are set to unavailable" body="Turn on “Available for work” to see this request, if it is still open." action="Go to Jobs" onAction={() => router.replace('/work')} />
          ) : (
            <EmptyState icon="hourglass-outline" title="This request is no longer open" body="The family may have chosen someone, cancelled it, or its time has passed." action="See other requests" onAction={() => router.replace('/work')} />
          )}
        </Group>
      </Screen>
    );
  }

  const t = typeInfo(job.provider_type);
  const responded = job.my_response === 'interested';
  // Without a budget the price is by the day.
  const unit = job.budget_unit ?? 'day';
  const rate = typedRate ?? (job.budget_amount || !me?.rate_day ? '' : String(me.rate_day));
  const total = estimateTotal(rate ? Number(rate) : job.budget_amount, unit, job);
  // A family I know asked me at a rate: my yes books it, unless I ask for more.
  const family = job.known_family ?? null;
  const books = !!job.auto_book && !!job.budget_amount && (!rate || Number(rate) <= job.budget_amount);
  const blocked = contactProblem(message);
  const pay = perText(job.budget_amount, job.budget_unit) || 'No budget given. Offer your rate.';

  async function respond() {
    if (busy) return;
    if (blocked) return setErr(blocked);
    if (!rate && !job!.budget_amount) return setErr('Enter your price. The family did not give a budget.');
    if (rate && Number(rate) < MIN_RATE) return setErr('Enter your full price in rupees, for example 3500.');
    setErr(null);
    setBusy('yes');
    // The amount is always sent, so a yes to this budget stays a yes to this budget if the family changes it later.
    const { error: e } = await supabase.rpc('respond_to_request', { p_request: id, p_message: message.trim(), p_rate: rate ? Number(rate) : job!.budget_amount });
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
            {timeLeft(openUntil(job))}
            {job.is_direct ? '' : ` · ${trf('{0} so far', tr(plural(job.response_count, 'offer')))}`}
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
          <KeyValue icon="location-outline" k="Distance" v={`${job.setting === 'hospital' ? `${job.hospital_name}, ` : ''}${tr(job.district)} · ${trf('{0} km from you', job.distance_km)}`} />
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
        <>
          <Banner tone="ok" icon="checkmark-circle-outline" title="You offered to help" body="The family can see your profile now. If they choose you, you get a notification and the booking appears in Bookings." />
          {offer ? (
            <Section title="Your offer">
              <Group>
                <View style={{ padding: 16 }}>
                  <KeyValue icon="cash-outline" k="Your price" v={offer.proposed_rate && offer.proposed_rate !== job.budget_amount ? rateText(offer.proposed_rate, unit) : trf('{0}, the family’s budget', rateText(job.budget_amount, job.budget_unit))} />
                </View>
                {offer.message ? (
                  <View style={{ padding: 16 }}>
                    <T raw color={colors.inkSoft}>“{offer.message}”</T>
                  </View>
                ) : null}
              </Group>
              <T v="caption">To change it, take back your offer and send a new one.</T>
            </Section>
          ) : null}
        </>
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
            maxLength={500}
            placeholder="Say when you can come and your experience with this kind of care."
            error={blocked}
          />
          {books || QUICK.every((q) => message.includes(tr(q))) ? null : (
            <View style={{ gap: 8 }}>
              <T v="caption">Add a sentence</T>
              <Group>
                {QUICK.filter((q) => !message.includes(tr(q))).map((q) => (
                  <Pressable
                    key={q}
                    onPress={() => setMessage((m) => (m.trim() ? `${m.trim()} ${tr(q)}` : tr(q)).slice(0, 500))}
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
            label={job.budget_amount ? `Your rate ${labelOf(BUDGET_UNITS, unit)} (optional)` : `Your rate ${labelOf(BUDGET_UNITS, unit)}`}
            prefix="Rs."
            value={rate}
            onChangeText={(v) => {
              setTypedRate(v.replace(/\D/g, ''));
              if (err) setErr(null);
            }}
            keyboardType="number-pad"
            maxLength={7}
            placeholder={job.budget_amount ? String(job.budget_amount) : 'For example 3500'}
            hint={
              !rate && job.budget_amount
                ? 'Leave empty to accept the family budget.'
                : total
                  ? `About ${formatLkr(total)} for the whole job. Families pay you directly.`
                  : 'The family gave no budget, so they see your price.'
            }
          />
        </Section>
      )}
    </Screen>
  );
}
