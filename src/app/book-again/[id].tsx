import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import { Avatar, Banner, Button, Chips, EmptyState, ErrorState, ErrorText, Field, Group, KeyValue, Loading, Row, Screen, Section, Segmented, T, TextLink, toggleIn } from '@/components/ui';
import {
  BUDGET_UNITS,
  START_TIMES,
  WEEKDAY_CHIPS,
  durationText,
  estimateTotal,
  everyText,
  firstName,
  firstVisit,
  formatLkr,
  labelOf,
  lankaTime,
  nextDays,
  personText,
  toLankaDays,
  typeInfo,
  whenText,
  type Booking,
  type CareRequest,
  type SearchProvider,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { bookingContact, hasRepeatCare, useRepeatCare, type Contact } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';

const HOURS = [2, 4, 6, 8, 10, 12];

type Data = { booking: Booking; req: CareRequest; carer: Contact; now: SearchProvider | null };

/** One screen to ask the same carer again: the old details, a new day, and send. */
export default function BookAgain() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<Data>(async () => {
    const booking = must(await supabase.from('bookings').select('*').eq('id', id).single()) as Booking;
    const [r, carer, p] = await Promise.all([
      supabase.from('care_requests').select('*').eq('id', booking.request_id).single(),
      bookingContact(booking.id, booking.provider_id),
      supabase.rpc('search_providers', { p_id: booking.provider_id }),
    ]);
    const found = (must(p) as SearchProvider[])[0] ?? null;
    // Before migration 5 a carer who is set to busy never sees a request, not even one sent only to them.
    return { booking, req: must(r) as CareRequest, carer, now: found && !found.available_now && !(await hasRepeatCare()) ? null : found };
  }, [id]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading booking" />;
  if (!data.now) {
    return (
      <Screen>
        <Group>
          <EmptyState
            icon="person-remove-outline"
            title={`${firstName(data.carer.full_name)} isn't taking bookings now`}
            body="They are busy or away. You can send the same request to other carers near you."
            action="Ask other carers"
            onAction={() => router.replace(`/request/new?like=${data.req.id}`)}
          />
        </Group>
      </Screen>
    );
  }
  return <Form data={data} />;
}

function Form({ data }: { data: Data }) {
  const { booking, req, carer } = data;
  const repeatCare = useRepeatCare();
  const name = firstName(carer.full_name);
  const last = new Date(req.start_at);
  // An urgent visit started at whatever minute it was posted. Only planned times are worth offering again.
  const lastTime = req.urgency === 'scheduled' ? last.getHours() * 60 + last.getMinutes() : Math.min(22, Math.max(5, last.getHours())) * 60;
  // Weekly visits are single visits that repeat, so longer jobs offer one booking first.
  const single = req.pattern === 'one_visit' || req.pattern === 'daily_hours';
  const canRepeat = repeatCare && (single || req.pattern === 'overnight');

  const [every, setEvery] = useState<'once' | 'weekly'>('once');
  const [day, setDay] = useState(nextDays()[1].value);
  const [weekdays, setWeekdays] = useState<number[]>([last.getDay()]);
  const [time, setTime] = useState(lastTime);
  const [hours, setHours] = useState(req.hours_per_day ?? 4);
  const [rate, setRate] = useState(String(booking.agreed_rate ?? req.budget_amount ?? ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const weekly = every === 'weekly' && canRepeat;
  const lastUnit = booking.agreed_unit ?? req.budget_unit ?? 'day';
  // A total was for the whole job; weekly visits need a rate for each day.
  const unit = weekly && lastUnit === 'total' ? 'day' : lastUnit;
  // Last time's start is always offered, even when it is not on the hour.
  const times = [...new Set([...START_TIMES.map((t) => t.value * 60), lastTime])].sort((a, b) => a - b).map((m) => ({ value: m, label: timeLabel(m) }));

  const once = new Date(day);
  once.setMinutes(time);
  const start = weekly ? firstVisit(weekdays, Math.floor(time / 60), time % 60) : once;
  const there = start ? lankaTime(start) : null;
  const shape = weekly
    ? { pattern: single ? 'one_visit' : 'overnight', hours_per_day: single ? hours : null, days: 1 }
    : { pattern: req.pattern, hours_per_day: single ? hours : req.hours_per_day, days: req.days };
  const total = estimateTotal(rate ? Number(rate) : null, unit, shape);

  async function send() {
    if (busy) return;
    if (!start) return setErr('Pick at least one day.');
    if (start < new Date()) return setErr('That time has passed. Pick a later time.');
    if (rate && Number(rate) < 100) return setErr('Enter the full amount in rupees, for example 3500, or leave it empty.');
    setErr(null);
    setBusy(true);
    const soon = start.getTime() - new Date().getTime() < 12 * 3600 * 1000;
    const { data: made, error } = await supabase
      .from('care_requests')
      .insert({
        seeker_id: req.seeker_id,
        provider_type: req.provider_type,
        services: req.services,
        patient_label: req.patient_label,
        patient_age: req.patient_age,
        patient_gender: req.patient_gender,
        mobility: req.mobility,
        condition: req.condition,
        setting: req.setting,
        hospital_name: req.hospital_name,
        ward: req.ward,
        address_line: req.address_line,
        district: req.district,
        lat: req.lat,
        lng: req.lng,
        urgency: soon ? 'today' : 'scheduled',
        start_at: start.toISOString(),
        ...shape,
        min_qualification: 'any',
        budget_amount: rate ? Number(rate) : null,
        budget_unit: rate ? unit : null,
        notes: req.notes,
        consent_health_data: true,
        target_provider_id: booking.provider_id,
        ...(repeatCare ? { auto_book: !!rate, repeat_weekdays: weekly ? toLankaDays(weekdays, start) : null } : {}),
      })
      .select('id')
      .single();
    setBusy(false);
    if (error) return setErr(errorText(error));
    router.replace(`/request/${(made as { id: string }).id}`);
  }

  const where = (req.setting === 'hospital' ? [req.hospital_name, req.ward, tr(req.district)] : [req.address_line, tr(req.district)]).filter(Boolean).join(', ');

  return (
    <Screen
      keyboard
      footer={
        <>
          <ErrorText text={err} />
          <Button title={trf('Ask {0}', name)} icon="paper-plane-outline" onPress={send} loading={busy} />
        </>
      }>
      <Row gap={14}>
        <Avatar name={carer.full_name} url={carer.avatar_url} size={64} verified />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h1" header>
            {`Book ${name} again`}
          </T>
          <T v="small">{typeInfo(req.provider_type).title}</T>
        </View>
      </Row>

      {canRepeat ? (
        <Segmented
          label="How often?"
          options={[
            { value: 'once', label: 'One time' },
            { value: 'weekly', label: 'Every week' },
          ]}
          value={every}
          onChange={(v) => {
            setEvery(v);
            if (lastUnit === 'total' && req.days > 1 && rate && v !== every) setRate(String(Math.round(v === 'weekly' ? Number(rate) / req.days : Number(rate) * req.days)));
          }}
        />
      ) : null}

      {weekly ? (
        <Chips label="On these days" options={WEEKDAY_CHIPS} value={weekdays} onChange={(d) => setWeekdays(toggleIn(weekdays, d))} />
      ) : (
        <Chips label="Day" scroll options={nextDays()} value={day} onChange={setDay} />
      )}
      <Chips label="Start time" scroll options={times} value={time} onChange={setTime} />
      {there ? <Banner tone="info" icon="globe-outline" title={trf('In Sri Lanka that is {0}', there)} body="You are on another time zone. The carer sees the Sri Lanka time." /> : null}
      {single ? <Chips label={shape.pattern === 'daily_hours' ? 'Hours each day' : 'Hours'} scroll options={[...new Set([...HOURS, hours])].sort((a, b) => a - b).map((h) => ({ value: h, label: `${h} hours` }))} value={hours} onChange={setHours} /> : null}

      {weekly && start ? (
        <T v="small">
          {trf('First visit: {0}. {1}, until you or {2} stops it. You can skip any single visit.', whenText(start.toISOString()), everyText(weekdays), name)}
        </T>
      ) : null}

      <Field
        label={`Rate ${labelOf(BUDGET_UNITS, unit)}`}
        prefix="Rs."
        value={rate}
        onChangeText={(v) => setRate(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={7}
        hint={weekly && total ? `About ${formatLkr(total)} a visit, paid to ${name} directly.` : total ? `About ${formatLkr(total)} in all, paid to ${name} directly.` : undefined}
      />

      <Section title="Same as last time" action="Change" actionLabel="Change the details" onAction={() => router.replace(`/request/new?like=${req.id}&carer=${booking.provider_id}`)}>
        <ServiceTags services={req.services} max={req.services.length} />
        <Group>
          {[
            { icon: 'person-outline' as const, k: 'For', v: personText({ name: req.patient_label, age: req.patient_age }) },
            { icon: 'location-outline' as const, k: 'Where', v: where },
            // Weekly visits and hours are chosen above.
            { icon: 'time-outline' as const, k: 'How long', v: single && req.pattern === 'one_visit' ? '' : weekly ? '' : durationText(shape) },
            { icon: 'document-text-outline' as const, k: 'Notes', v: req.notes },
          ]
            .filter((x) => x.v)
            .map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={x.v} />
              </View>
            ))}
        </Group>
      </Section>

      <T v="small">
        {repeatCare && rate
          ? trf('When {0} says yes, it is booked at this rate. If they ask for more, you decide.', name)
          : trf('{0} gets your request and answers with a rate. You decide after that.', name)}
      </T>
      <View style={{ alignItems: 'flex-start' }}>
        <TextLink title="Ask other carers instead" onPress={() => router.replace(`/request/new?like=${req.id}`)} />
      </View>
    </Screen>
  );
}

const timeLabel = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
};
