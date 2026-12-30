import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, View, type LayoutChangeEvent } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import { LinkedDoctorVisit } from '@/components/doctor-cards';
import { MAP_AVAILABLE, PinMap } from '@/components/map';
import { Press } from '@/components/motion';
import { blockNow, QuietRow } from '@/components/safety';
import {
  Avatar,
  BackNext,
  Banner,
  Button,
  Card,
  Chips,
  confirm,
  ErrorState,
  ErrorText,
  Field,
  Group,
  KeyValue,
  ListRow,
  Loading,
  notify,
  Pill,
  Row,
  Screen,
  Section,
  Sign,
  StarInput,
  T,
  TextLink,
  toneColors,
  useReveal,
  type Tone,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  ARRIVED_KM,
  BOOKING_TEXT,
  BOOKING_TONE,
  CARE_LOG_KINDS,
  CARER_REPORTS,
  FAMILY_REPORTS,
  awayText,
  directionsUrl,
  durationText,
  estimateTotal,
  firstName,
  formatLkr,
  formatTime,
  formatWhen,
  isExactSpot,
  kmBetween,
  mapsUrl,
  personText,
  reasonText,
  perText,
  placeText,
  timeAgo,
  typeInfo,
  whenInside,
  whenText,
  everyText,
  fromLankaDays,
  type Booking,
  type CareLog,
  type CareLogKind,
  type CarePlan,
  type CareRequest,
  type MyBooking,
  type VisitLocation,
} from '@/lib/care';
import { contactProblem } from '@/lib/contact';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { currentPosition } from '@/lib/here';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { startSharing, stopSharing, useLocationShare } from '@/lib/location-share';
import { usePharmacies } from '@/lib/pharmacy';
import { showPhone } from '@/lib/phone';
import { bookingContact, findAnotherCarer, useRepeatCare, type Contact } from '@/lib/repeat-care';
import { blockPerson } from '@/lib/safety';
import { errorText, supabase } from '@/lib/supabase';
import { numberShared } from '@/lib/visits';
import { colors, radius } from '@/theme';

type Upcoming = { id: string; start_at: string };
type Data = {
  booking: Booking;
  req: CareRequest;
  other: Contact;
  logs: CareLog[];
  reviewed: boolean;
  unread: number;
  replaced: boolean;
  plan: CarePlan | null;
  /** The next visits of the series, this one left out. */
  upcoming: Upcoming[];
  loadedAt: number;
};

/** The family can ask for someone else this long after a visit should have started. */
const NO_SHOW_AFTER = 20 * 60 * 1000;

/** Starting a visit this long before its time is probably the wrong booking. */
const EARLY = 2 * 3600 * 1000;

/** The quiet lines at the end: cancel and report. */
const line = { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 16 } as const;

const FAMILY_REASONS = ['Plans changed', 'Patient is better', 'Found someone else', 'Can’t reach the carer', 'Other'];
const CARER_REASONS = ['I am ill', 'Family emergency', 'I can’t get there', 'Can’t reach the family', 'Other'];

/** Where on the page something went wrong, so the message shows next to the button that was pressed. */
type Spot = 'visit' | 'confirm' | 'another' | 'weekly' | 'note' | 'review' | 'panel';

export default function BookingDetail() {
  /** The chat opens the report form here (?panel=report). */
  const { id, panel: asked } = useLocalSearchParams<{ id: string; panel?: string }>();
  const { profile } = useAuth();
  const me = profile?.id ?? '';
  const repeatCare = useRepeatCare();
  // Blocking came to the database together with pharmacies.
  const canBlock = usePharmacies();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ at: Spot; text: string } | null>(null);
  const fail = (at: Spot, text: string) => setErr({ at, text });
  const problem = (at: Spot) => (err?.at === at ? <ErrorText text={err.text} /> : null);
  const [logKind, setLogKind] = useState<CareLogKind>('note');
  // A note that was typed but not added yet is still there after a look at the chat.
  const noteKey = `note.${id}`;
  const [logText, setLogText] = useState(() => readDraft<string>(noteKey) ?? '');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [panel, setPanel] = useState<'none' | 'cancel' | 'report'>(asked === 'report' ? 'report' : 'none');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');

  // The report form and the rating are far down the page: bring them into view when they open.
  const { scrollRef, at, reveal } = useReveal<'panel' | 'review'>();
  const goTo = useRef<'panel' | 'review' | null>(asked === 'report' ? 'panel' : null);
  const arrive = (key: 'panel' | 'review') => (e: LayoutChangeEvent) => {
    at(key)(e);
    if (goTo.current !== key) return;
    goTo.current = null;
    // On a page that has just opened, the scroll area takes a moment to know how long it is.
    if (asked) setTimeout(() => reveal(key), 60);
    else reveal(key);
  };

  const { data, error, reload, refreshing, refresh } = useData<Data>(
    async () => {
      const booking = must(await supabase.from('bookings').select('*').eq('id', id).single()) as Data['booking'];
      const otherId = booking.provider_id === me ? booking.seeker_id : booking.provider_id;
      const [r, other, l, rv, mb, pl] = await Promise.all([
        supabase.from('care_requests').select('*').eq('id', booking.request_id).single(),
        bookingContact(id, otherId),
        supabase.from('care_logs').select('*').eq('booking_id', id).order('created_at', { ascending: false }),
        supabase.from('reviews').select('id').eq('booking_id', id).eq('author_id', me).maybeSingle(),
        supabase.rpc('my_bookings'),
        booking.plan_id ? supabase.from('care_plans').select('*').eq('id', booking.plan_id).maybeSingle() : null,
      ]);
      const all = (mb.data ?? []) as MyBooking[];
      const row = all.find((x) => x.id === id);
      const now = Date.now();
      return {
        booking,
        req: must(r) as CareRequest,
        other,
        logs: (must(l) ?? []) as CareLog[],
        reviewed: !!rv.data,
        unread: row?.unread ?? 0,
        replaced: !!row?.replaced,
        plan: (pl?.data as CarePlan | null) ?? null,
        upcoming: booking.plan_id
          ? all
              .filter((x) => x.plan_id === booking.plan_id && x.id !== id && x.status === 'confirmed' && new Date(x.start_at).getTime() > now)
              .sort((a, b) => (a.start_at < b.start_at ? -1 : 1))
          : [],
        loadedAt: now,
      };
    },
    [id, me],
    { live: me || null }
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading booking" />;
  const { booking, req, other, logs, reviewed, unread, plan, upcoming } = data;
  const carer = booking.provider_id === me;
  const active = booking.status === 'confirmed' || booking.status === 'in_progress';
  const shared = numberShared(booking, data.loadedAt);
  const callable = shared && !!other.phone;
  const t = typeInfo(req.provider_type);
  const first = firstName(other.full_name);
  const total = estimateTotal(booking.agreed_rate, booking.agreed_unit, req);
  // One visit of a series: the days it repeats on have their own section.
  const duration = durationText({ ...req, repeat_weekdays: null });
  const startsAt = new Date(req.start_at).getTime();
  const weekly = plan?.status === 'active';
  const family = !carer;
  const carerLeft = family && booking.status === 'cancelled' && booking.cancelled_by === booking.provider_id && startsAt > data.loadedAt;
  const noShow = family && booking.status === 'confirmed' && data.loadedAt - startsAt > NO_SHOW_AFTER;

  async function another() {
    if (busy) return;
    if (noShow && !(await confirm(`Stop waiting for ${first}?`, 'This booking is cancelled, and other carers near you get an urgent alert with the same details.', 'Ask other carers'))) return;
    setErr(null);
    setBusy('another');
    const wrong = await findAnotherCarer(booking);
    setBusy(null);
    if (wrong) fail('another', wrong);
  }

  async function stopWeekly() {
    if (busy || !plan) return;
    if (!(await confirm('Stop the weekly visits?', trf('Every visit still to come is cancelled, and {0} is told.', first), 'Stop visits', true))) return;
    setErr(null);
    setBusy('stop');
    const { error: e } = await supabase.rpc('end_care_plan', { p_plan: plan.id });
    setBusy(null);
    if (e) return fail('weekly', errorText(e));
    reload();
  }

  async function act(action: 'start' | 'finish' | 'cancel' | 'confirm') {
    if (busy) return;
    setErr(null);
    if (action === 'finish' && !(await confirm('Finish this visit?', `${first} will be asked to confirm and rate the visit.`, 'Finish'))) return;
    if (action === 'start' && startsAt - Date.now() > EARLY) {
      if (!(await confirm('Start this visit now?', trf('It is planned for {0}. Start it only if you are there now.', whenInside(req.start_at)), 'Start now'))) return;
    }
    setBusy(action);
    // Arrival check: only against a pinned home, and never blocking. If the phone
    // cannot tell where it is, the visit starts as before.
    if (action === 'start' && isExactSpot(req.lat, req.lng)) {
      const here = await distanceFromHere({ lat: req.lat, lng: req.lng });
      if (
        here?.far &&
        !(await confirm(
          req.setting === 'hospital' ? 'Are you at the hospital?' : 'Are you at the home?',
          trf('You seem to be {0} from the place on the map. Start the visit when you get there, so {1} is told at the right time.', tr(awayText(here.km).replace(/ away$/, '')), first),
          'Start anyway'
        ))
      ) {
        setBusy(null);
        return;
      }
    }
    const { error: e } = await supabase.rpc('update_booking', {
      p_booking: id,
      p_action: action,
      p_reason: action === 'cancel' ? [reason, details.trim()].filter(Boolean).join(': ') : null,
    });
    setBusy(null);
    if (e) return fail(action === 'cancel' ? 'panel' : action === 'confirm' ? 'confirm' : 'visit', errorText(e));
    // The server ends location sharing with the visit; stop sending from this phone too.
    if (action === 'finish' || action === 'cancel') stopSharing(false);
    closePanel();
    if (action === 'confirm' && !reviewed) goTo.current = 'review';
    reload();
  }

  async function addLog() {
    if (busy) return;
    if (!logText.trim()) return fail('note', 'Write a short note first.');
    setErr(null);
    setBusy('log');
    const { error: e } = await supabase.from('care_logs').insert({ booking_id: id, kind: logKind, body: logText.trim() });
    setBusy(null);
    if (e) return fail('note', errorText(e));
    setLogText('');
    clearDraft(noteKey);
    reload();
  }

  async function review() {
    if (busy) return;
    if (!stars) return fail('review', 'Tap the stars to rate.');
    const phone = contactProblem(comment);
    if (phone) return fail('review', phone);
    setErr(null);
    setBusy('review');
    const { error: e } = await supabase.from('reviews').insert({ booking_id: id, target_id: other.id, stars, comment: comment.trim() });
    setBusy(null);
    if (e) return fail('review', errorText(e));
    notify('Thank you', carer ? 'Your rating is saved.' : 'Your rating helps other families choose.');
    reload();
  }

  async function report() {
    if (busy) return;
    if (!reason) return fail('panel', 'Choose what happened.');
    if (reason === 'Something else' && !details.trim()) return fail('panel', 'Write a few words about what happened.');
    setErr(null);
    setBusy('report');
    const { error: e } = await supabase.from('reports').insert({ booking_id: id, reported_id: other.id, reason: [reason, details.trim()].filter(Boolean).join(': ') });
    setBusy(null);
    if (e) return fail('panel', errorText(e));
    closePanel();
    notify('Report sent', 'The Lotus Link team reads it and contacts you about it. In an emergency call 119.');
  }

  const block = () =>
    blockNow({
      title: trf('Block {0}?', first),
      message: carer
        ? 'You no longer see each other in Lotus Link, and booked visits between you are cancelled. They are not told why.'
        : 'They can no longer offer to help you, and booked visits between you are cancelled. They are not told why.',
      run: () => blockPerson(other.id),
      done: reload,
    });

  function openPanel(which: 'cancel' | 'report') {
    goTo.current = 'panel';
    setErr(null);
    setReason('');
    setDetails('');
    setPanel(which);
  }

  function closePanel() {
    setPanel('none');
    setReason('');
    setDetails('');
    setErr(null);
  }

  function cancelNow() {
    if (!reason) return fail('panel', 'Choose a reason.');
    if (reason === 'Other' && !details.trim()) return fail('panel', trf('Add a few words, so {0} knows why.', first));
    act('cancel');
  }

  const confirmed = !!booking.family_confirmed_at;
  const steps = [
    { label: 'Booked', at: booking.created_at, done: true },
    { label: carer ? 'You arrived' : `${first} arrived`, at: booking.started_at, done: !!booking.started_at },
    { label: 'Finished', at: booking.completed_at, done: booking.status === 'completed' },
    { label: carer ? `${first} confirmed` : 'You confirmed', at: booking.family_confirmed_at ?? null, done: confirmed },
  ];
  // Once it is over, the carer no longer needs the door, the ward or the emergency contact.
  const exact = family || active;
  const where = placeText([req.setting === 'hospital' ? req.hospital_name : exact && req.address_line, exact && req.setting === 'hospital' && req.ward], req.district);

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        carer && active ? (
          <>
            {problem('visit')}
            {booking.status === 'confirmed' ? (
              <Button title="I've arrived, start the visit" icon="play-circle-outline" onPress={() => act('start')} loading={busy === 'start'} />
            ) : (
              <Button title="Finish the visit" icon="checkmark-done-outline" onPress={() => act('finish')} loading={busy === 'finish'} />
            )}
          </>
        ) : undefined
      }>
      <View style={{ gap: 6 }}>
        <Pill text={BOOKING_TEXT[booking.status]} tone={BOOKING_TONE[booking.status]} icon={booking.status === 'in_progress' ? 'radio-button-on' : undefined} />
        <T v="title" header num>
          {booking.status === 'in_progress' ? 'Visit in progress' : whenText(req.start_at)}
        </T>
        <T v="small" num>
          {t.title} · {duration}
        </T>
      </View>

      <Group>
        <View style={{ padding: 16, gap: 14 }}>
          <Row gap={12}>
            <Avatar name={other.full_name} url={other.avatar_url} size={48} verified={!carer} />
            <View style={{ flex: 1 }}>
              <T v="h3">{other.full_name}</T>
              <T v="small">{carer ? 'Family' : t.title}</T>
              {/* Also as a number, for someone on a computer. */}
              {callable ? (
                <T v="strong" num selectable>
                  {showPhone(other.phone!)}
                </T>
              ) : shared ? (
                <T v="small">No phone number yet. Use the chat.</T>
              ) : booking.status === 'completed' ? (
                <T v="small">The phone number is hidden a day after the visit. Use the chat.</T>
              ) : null}
            </View>
          </Row>
          {active || booking.status === 'completed' ? (
            <Row gap={12} wrap>
              {callable ? (
                <View style={{ flexGrow: 1, flexBasis: 130 }}>
                  <Button title="Call" icon="call-outline" kind="secondary" size="md" onPress={() => Linking.openURL(`tel:${other.phone}`)} accessibilityLabel={`Call ${first}`} />
                </View>
              ) : null}
              <View style={{ flexGrow: 1, flexBasis: 130 }}>
                <Button
                  title={unread ? `Chat (${unread})` : 'Chat'}
                  icon="chatbubble-ellipses-outline"
                  kind={unread ? 'primary' : 'secondary'}
                  size="md"
                  onPress={() => router.push(`/chat/${id}`)}
                  accessibilityLabel={unread ? `Chat with ${first}, ${unread} unread` : `Chat with ${first}`}
                />
              </View>
            </Row>
          ) : null}
        </View>
      </Group>

      {booking.status === 'cancelled' ? (
        <>
          <Banner tone="grey" icon="close-circle-outline" title={booking.cancelled_by === me ? 'You cancelled this booking' : 'This booking was cancelled'} body={booking.cancel_reason ? reasonText(booking.cancel_reason) : undefined} />
          {carerLeft ? (
            <Card tone="sage" style={{ gap: 12 }}>
              <T v="h2" header>
                {data.replaced ? 'Other carers have been asked' : 'Find another carer'}
              </T>
              <T v="small" color={colors.ink}>
                {data.replaced
                  ? 'You get an alert when someone offers to help.'
                  : 'The same request goes to other checked carers near you. You compare their offers and choose, as before. We can’t promise that someone is free.'}
              </T>
              <Button title={data.replaced ? 'See the request' : 'Ask other carers'} icon={data.replaced ? 'arrow-forward' : 'people-outline'} onPress={another} loading={busy === 'another'} />
              {problem('another')}
            </Card>
          ) : null}
        </>
      ) : (
        <Group>
          {steps.map((s) => (
            <Row key={s.label} gap={12} style={{ paddingHorizontal: 16, minHeight: 48 }}>
              <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={s.done ? colors.primary : colors.control} />
              <T v="body" color={s.done ? colors.ink : colors.inkSoft} style={{ flex: 1 }}>
                {s.label}
              </T>
              <T v="small" num>
                {s.at ? whenText(s.at) : 'Not yet'}
              </T>
            </Row>
          ))}
        </Group>
      )}

      {booking.status !== 'cancelled' && req.services.includes('clinic_escort') ? <LinkedDoctorVisit requestId={booking.request_id} carer={carer} /> : null}

      {carer && booking.status === 'confirmed' ? (
        <Banner tone="info" icon="information-circle-outline" title="When you reach, tap Start" body="The family gets a message that you have arrived. Add care notes during the visit." />
      ) : null}

      {noShow ? (
        <Card tone="sage" style={{ gap: 12 }}>
          <T v="h2" header>
            {trf('Is {0} not there yet?', first)}
          </T>
          <T v="small" color={colors.ink}>
            Call or message first, they may be close. If you can’t reach them, other carers near you can be asked right away.
          </T>
          <Button title="Find another carer" icon="people-outline" kind="secondary" onPress={another} loading={busy === 'another'} />
          {problem('another')}
        </Card>
      ) : null}

      {carer && active ? <GettingThere req={req} family={first} /> : null}
      {carer && active ? <ShareLocation bookingId={id} family={first} near={{ lat: req.lat, lng: req.lng }} there={booking.status === 'in_progress' && (req.days <= 1 || req.pattern === 'live_in')} /> : null}
      {!carer && active ? <CarerLocation bookingId={id} name={first} home={{ lat: req.lat, lng: req.lng }} /> : null}

      {!carer && booking.status === 'completed' && !confirmed && panel === 'none' ? (
        <Card tone="sage" style={{ gap: 12 }}>
          <T v="h2" header>
            Did the visit finish?
          </T>
          <T v="small" color={colors.ink}>
            {booking.completed_at ? trf('{0} marked it finished ({1}).', first, whenInside(booking.completed_at)) : trf('{0} marked it finished.', first)} {tr('Confirm it, or report a problem if something is not right.')}
          </T>
          <Button title="Yes, it finished" icon="checkmark-circle-outline" onPress={() => act('confirm')} loading={busy === 'confirm'} />
          {problem('confirm')}
          <View style={{ alignItems: 'center' }}>
            <TextLink title="Something was wrong" onPress={() => openPanel('report')} />
          </View>
        </Card>
      ) : null}
      {carer && booking.status === 'completed' && !confirmed ? (
        <Banner tone="info" icon="time-outline" title={`Waiting for ${first} to confirm`} body="They get a message asking them to confirm the visit finished." />
      ) : null}

      {plan ? (
        <Section title="Weekly visits">
          <Group>
            <View style={{ padding: 16, gap: 2 }}>
              <T v="h3">{`${everyText(fromLankaDays(plan.weekdays, new Date(req.start_at)))} · ${formatTime(req.start_at)}`}</T>
              <T v="small">
                {weekly
                  ? 'New visits are added two weeks ahead. To skip one, open it and tap Skip this visit.'
                  : plan.ended_by === me
                    ? 'You stopped these visits.'
                    : `${first} stopped these visits.`}
              </T>
            </View>
            {weekly
              ? upcoming.slice(0, 4).map((u) => (
                  <ListRow key={u.id} icon="calendar-outline" title={whenText(u.start_at)} onPress={() => router.push(`/booking/${u.id}`)} />
                ))
              : null}
            {weekly ? <ListRow icon="stop-circle-outline" title="Stop the weekly visits" onPress={stopWeekly} right={<View />} danger /> : null}
          </Group>
          {problem('weekly')}
        </Section>
      ) : null}

      <Section title="Visit details">
        <ServiceTags services={req.services} max={req.services.length} />
        <Group>
          {[
            { icon: 'calendar-outline' as const, k: 'Starts', v: formatWhen(req.start_at) },
            { icon: 'time-outline' as const, k: 'How long', v: duration },
            { icon: 'location-outline' as const, k: 'Where', v: where },
            { icon: 'person-outline' as const, k: 'Person', v: personText({ name: req.patient_label, age: req.patient_age, mobility: req.mobility }) },
            { icon: 'medical-outline' as const, k: 'Condition', v: req.condition },
            { icon: 'document-text-outline' as const, k: 'Notes', v: req.notes },
            {
              icon: 'cash-outline' as const,
              k: 'Agreed rate',
              v: booking.agreed_rate
                ? `${perText(booking.agreed_rate, booking.agreed_unit)}${total && booking.agreed_unit !== 'total' ? trf(' · about {0} in all', formatLkr(total)) : ''}`
                : 'Agree with each other',
            },
            { icon: 'wallet-outline' as const, k: 'Payment', v: carer ? 'The family pays you in cash or bank transfer' : `Pay ${first} directly, in cash or bank transfer` },
            ...(carer && active && other.emergency_phone ? [{ icon: 'alert-circle-outline' as const, k: 'Family emergency contact', v: `${other.emergency_name ?? ''} ${showPhone(other.emergency_phone)}`.trim() }] : []),
          ]
            .filter((x) => x.v)
            .map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={x.v} />
              </View>
            ))}
        </Group>
      </Section>

      {booking.status === 'cancelled' && !logs.length ? null : (
        <Section title="Care notes">
          {carer && active ? (
            <Group>
              <View style={{ padding: 16, gap: 12 }}>
                <Chips label="Kind of note" scroll options={CARE_LOG_KINDS.map((k) => ({ value: k.value, label: k.label }))} value={logKind} onChange={setLogKind} />
                <Field
                  label="Note"
                  value={logText}
                  onChangeText={(v) => {
                    setLogText(v);
                    saveDraft(noteKey, v);
                    if (err?.at === 'note') setErr(null);
                  }}
                  multiline
                  maxLength={1000}
                  error={err?.at === 'note' ? err.text : null}
                  placeholder={logKind === 'vitals' ? 'For example: BP 130/85, sugar 140 after lunch' : logKind === 'medication' ? 'For example: gave Metformin 500 mg at 8 AM' : 'What happened during the visit'}
                />
                <Button title="Add note" icon="add" size="md" onPress={addLog} loading={busy === 'log'} />
              </View>
            </Group>
          ) : null}
          {logs.length ? (
            <Group>
              {logs.map((l) => {
                const k = CARE_LOG_KINDS.find((x) => x.value === l.kind) ?? CARE_LOG_KINDS[0];
                const [bg, fg] = toneColors[k.tone as Tone];
                return (
                  <Row key={l.id} gap={12} style={{ alignItems: 'flex-start', padding: 16 }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={`${k.icon}-outline` as typeof k.icon} size={17} color={fg} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Row style={{ justifyContent: 'space-between' }} gap={8}>
                        <T v="strong" style={{ flex: 1 }}>
                          {k.label}
                        </T>
                        <T v="caption">{timeAgo(l.created_at)}</T>
                      </Row>
                      <T raw color={colors.inkSoft}>{l.body}</T>
                    </View>
                  </Row>
                );
              })}
            </Group>
          ) : (
            <T v="small">
              {booking.status === 'completed'
                ? carer
                  ? 'You wrote no notes for this visit.'
                  : `${first} wrote no notes for this visit.`
                : carer
                  ? 'Add what you did, meals, medicines and BP or sugar readings. The family sees them right away.'
                  : `${first}'s notes about each visit (meals, medicines, BP and sugar) show here.`}
            </T>
          )}
        </Section>
      )}

      {booking.status === 'completed' && !reviewed && (carer || confirmed) ? (
        <View onLayout={arrive('review')}>
          <Card tone="sage" style={{ gap: 12 }}>
            <T v="h2" header>
              How was {first}?
            </T>
            <StarInput
              value={stars}
              onChange={(n) => {
                setStars(n);
                if (err?.at === 'review') setErr(null);
              }}
            />
            <Field
              label="Comment (optional)"
              value={comment}
              onChangeText={setComment}
              multiline
              maxLength={500}
              placeholder={carer ? 'Anything other carers should know about this family?' : 'What went well? Your words help other families.'}
            />
            {problem('review')}
            <Button title="Send rating" onPress={review} loading={busy === 'review'} />
          </Card>
        </View>
      ) : null}
      {booking.status === 'completed' && reviewed ? <Banner tone="ok" icon="star-outline" title="You rated this visit" body="Thank you for helping others choose." /> : null}

      {family && booking.status === 'completed' && confirmed && !weekly ? (
        <Card style={{ gap: 12 }}>
          <T v="h2" header>
            {`Need ${first} again?`}
          </T>
          <T v="small">{repeatCare ? 'Pick a day and send. One time or every week, with the same details as this visit.' : 'Pick a day and send, with the same details as this visit.'}</T>
          <Button title={`Book ${first} again`} icon="refresh" kind={reviewed ? 'primary' : 'secondary'} onPress={() => router.push(`/book-again/${id}`)} />
        </Card>
      ) : null}

      {active && req.provider_type !== 'helper' ? (
        <Press
          feel="card"
          shade="rgba(222,112,100,0.16)"
          onPress={() => Linking.openURL('tel:1990')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: 16 }}
          accessibilityRole="button"
          accessibilityLabel={tr('Medical emergency. Call 1990 Suwa Seriya ambulance')}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="call" size={20} color={colors.white} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="strong" color={colors.danger}>
              Medical emergency
            </T>
            <T v="small" color={colors.danger}>
              Call 1990 Suwa Seriya ambulance
            </T>
          </View>
        </Press>
      ) : null}

      {panel === 'none' ? (
        <Group>
          {active ? (
            <Press feel="row" onPress={() => openPanel('cancel')} accessibilityRole="button" accessibilityLabel={tr(weekly ? 'Skip this visit' : 'Cancel booking')} style={line}>
              <Ionicons name="close-circle-outline" size={22} color={colors.danger} />
              <T v="body" color={colors.danger} style={{ flex: 1 }}>
                {weekly ? 'Skip this visit' : 'Cancel booking'}
              </T>
            </Press>
          ) : null}
          <Press feel="row" onPress={() => openPanel('report')} accessibilityRole="button" accessibilityLabel={tr('Report a problem')} style={line}>
            <Ionicons name="flag-outline" size={22} color={colors.inkSoft} />
            <T v="body" style={{ flex: 1 }}>
              Report a problem
            </T>
            <Sign name="chevron-forward" size={18} color={colors.muted} />
          </Press>
          {canBlock ? <QuietRow icon="ban-outline" title="Block" onPress={block} /> : null}
        </Group>
      ) : (
        <View onLayout={arrive('panel')}>
          <Group>
            <View style={{ padding: 16, gap: 14 }}>
              <T v="h3" header>
                {panel === 'cancel' ? (weekly ? 'Why are you skipping this visit?' : 'Why are you cancelling?') : 'What happened?'}
              </T>
              <Chips
                options={(panel === 'cancel' ? (carer ? CARER_REASONS : FAMILY_REASONS) : carer ? CARER_REPORTS : FAMILY_REPORTS).map((r) => ({ value: r, label: r }))}
                value={reason}
                onChange={(v) => {
                  setReason(v);
                  setErr(null);
                }}
              />
              <Field
                label={panel === 'cancel' ? 'Anything to add (optional)' : 'Tell us what happened'}
                value={details}
                onChangeText={(v) => {
                  setDetails(v);
                  setErr(null);
                }}
                multiline
                maxLength={600}
              />
              {panel === 'cancel' ? (
                <T v="caption">
                  {weekly ? 'Only this visit is cancelled. The other weekly visits go on. ' : ''}
                  {!carer
                    ? 'Please cancel at least 12 hours before, so the carer can take other work.'
                    : repeatCare
                      ? 'Please cancel at least 12 hours before. Later cancellations show on your profile.'
                      : 'Please cancel as early as you can, so the family can find someone else.'}
                </T>
              ) : (
                <T v="caption">Only the Lotus Link team sees reports. If you are in danger, call 119 now.</T>
              )}
              {problem('panel')}
              <BackNext back={<Button title="Back" kind="secondary" size="md" onPress={closePanel} />}>
                {panel === 'cancel' ? (
                  <Button title={weekly ? 'Skip this visit' : 'Cancel booking'} kind="dangerSolid" size="md" onPress={cancelNow} loading={busy === 'cancel'} />
                ) : (
                  <Button title="Send report" kind="dangerSolid" size="md" onPress={report} loading={busy === 'report'} />
                )}
              </BackNext>
            </View>
          </Group>
        </View>
      )}
    </Screen>
  );
}

/**
 * How far this phone is from the home, or null when it cannot tell well enough
 * (no permission, no fix within 10 seconds, or a rough guess such as a computer
 * without GPS). `far` allows for the reported accuracy.
 */
async function distanceFromHere(home: { lat: number; lng: number }): Promise<{ km: number; far: boolean } | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const fix = await currentPosition(10000);
    if (!fix) return null;
    const accuracyKm = (fix.accuracy ?? 0) / 1000;
    if (accuracyKm > 1) return null;
    const km = kmBetween(fix.latitude, fix.longitude, home.lat, home.lng);
    return { km, far: km - accuracyKm > ARRIVED_KM };
  } catch {
    return null;
  }
}

/** Carer: where the visit is, with directions in Google Maps (a free link, no key). */
function GettingThere({ req, family }: { req: CareRequest; family: string }) {
  const exact = isExactSpot(req.lat, req.lng);
  const hospital = req.setting === 'hospital';
  const written = hospital ? (req.hospital_name ?? '') : (req.address_line ?? '');
  // A district alone is too rough for directions.
  if (!exact && !written.trim()) return null;
  const place = [written.trim(), req.district].filter(Boolean).join(', ');
  return (
    <Group>
      <View style={{ padding: 16, gap: 12 }}>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="map-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">Getting there</T>
            {written.trim() ? (
              <T v="body" raw>
                {[written.trim(), tr(req.district)].filter(Boolean).join(', ')}
              </T>
            ) : null}
            <T v="small">{exact ? (hospital ? `${family} pinned the place on the map.` : `${family} pinned the home on the map.`) : `${family} did not pin the home, so directions use the address. Check the way in chat.`}</T>
          </View>
        </Row>
        {exact && MAP_AVAILABLE ? <PinMap label="Map of the visit address" center={{ lat: req.lat, lng: req.lng }} pin={{ lat: req.lat, lng: req.lng }} height={220} /> : null}
        <Button
          title="Directions"
          kind="secondary"
          size="md"
          icon="car-outline"
          onPress={() => Linking.openURL(directionsUrl(exact ? { lat: req.lat, lng: req.lng } : place))}
          accessibilityLabel="Open directions in Google Maps"
        />
      </View>
    </Group>
  );
}

/** Carer: share where you are with the family while on the way (only while the app is open). */
function ShareLocation({ bookingId, family, near, there }: { bookingId: string; family: string; near: { lat: number; lng: number }; there: boolean }) {
  const share = useLocationShare();
  const mine = share.bookingId === bookingId;
  const on = mine && share.status === 'on';
  // Arrived, with no other day to travel to: nothing left to share, only to stop.
  if (there && !mine) return null;
  return (
    <Group>
      <View style={{ padding: 16, gap: 12 }}>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Ionicons name={on ? 'navigate' : 'navigate-outline'} size={22} color={on ? colors.primary : colors.inkSoft} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{on ? `Sharing your location with ${family}` : `Let ${family} see you are on the way`}</T>
            <T v="small">
              {on
                ? `Updated ${share.sentAt ? timeAgo(new Date(share.sentAt).toISOString()) : 'just now'}. Shared only while Lotus Link is open on your phone. It stops when the visit ends.`
                : `${family} sees how far away you are and can open your position in Google Maps. Shared only while Lotus Link is open, and it stops when the visit ends.`}
            </T>
          </View>
        </Row>
        {mine && share.error ? <ErrorText text={share.error} /> : null}
        {on || (mine && share.status === 'starting') ? (
          <Button title="Stop sharing" kind="secondary" size="md" icon="stop-circle-outline" onPress={() => stopSharing()} />
        ) : (
          <Button title="Share my location" kind="secondary" size="md" icon="navigate-outline" onPress={() => startSharing(bookingId, near)} />
        )}
      </View>
    </Group>
  );
}

/** Family: how far away the carer is, while they share it. */
function CarerLocation({ bookingId, name, home }: { bookingId: string; name: string; home: { lat: number; lng: number } }) {
  const [loc, setLoc] = useState<VisitLocation | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase.from('visit_locations').select('booking_id, lat, lng, accuracy_m, updated_at').eq('booking_id', bookingId).maybeSingle();
      if (!alive) return;
      setLoc((data as VisitLocation | null) ?? null);
      setCheckedAt(Date.now());
    };
    load();
    const t = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [bookingId]);

  if (!loc) return null;
  const away = awayText(kmBetween(loc.lat, loc.lng, home.lat, home.lng));
  // Measured against the last check (every 20 seconds), not the clock during render.
  const stale = checkedAt - new Date(loc.updated_at).getTime() > 10 * 60 * 1000;
  return (
    <Group>
      <View style={{ padding: 16, gap: 12 }} accessibilityLiveRegion="polite">
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="navigate" size={22} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">
              {name} is {away}
            </T>
            <T v="small">
              {stale ? `Last shared ${timeAgo(loc.updated_at)}. ${name} may have closed the app.` : `Updated ${timeAgo(loc.updated_at)}. Distance in a straight line from the visit address.`}
            </T>
          </View>
        </Row>
        {MAP_AVAILABLE ? (
          <PinMap
            label={`Map of ${name}'s location and the visit address`}
            center={{ lat: loc.lat, lng: loc.lng }}
            zoom={14}
            pin={isExactSpot(home.lat, home.lng) ? home : null}
            other={{ lat: loc.lat, lng: loc.lng, label: name }}
            height={220}
          />
        ) : null}
        <Button title="Open in Google Maps" kind="secondary" size="md" icon="map-outline" onPress={() => Linking.openURL(mapsUrl(loc.lat, loc.lng))} accessibilityLabel={`Open ${name}'s location in Google Maps`} />
      </View>
    </Group>
  );
}
