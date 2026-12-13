import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import {
  Avatar,
  Banner,
  Button,
  Card,
  Chips,
  confirm,
  ErrorText,
  Field,
  IconCircle,
  KeyValue,
  Loading,
  notify,
  Pill,
  Row,
  Screen,
  Section,
  StarInput,
  T,
  toneColors,
  type Tone,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BOOKING_TEXT,
  BOOKING_TONE,
  BUDGET_UNITS,
  CARE_LOG_KINDS,
  MOBILITY,
  REPORT_REASONS,
  durationText,
  estimateTotal,
  formatLkr,
  formatTime,
  formatWhen,
  labelOf,
  timeAgo,
  typeInfo,
  type Booking,
  type CareLog,
  type CareLogKind,
  type CareRequest,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { colors, radius } from '@/theme';

type Person = { id: string; full_name: string; phone: string; avatar_url: string | null; emergency_name: string | null; emergency_phone: string | null };
type Data = { booking: Booking & { cancelled_by?: string | null }; req: CareRequest; other: Person; logs: CareLog[]; reviewed: boolean; unread: number };

const CANCEL_REASONS = ['Plans changed', 'Patient is better', 'Found someone else', 'Carer or family not reachable', 'Other'];

export default function BookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const me = profile?.id ?? '';
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [logKind, setLogKind] = useState<CareLogKind>('note');
  const [logText, setLogText] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [panel, setPanel] = useState<'none' | 'cancel' | 'report'>('none');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');

  const { data, reload, refreshing, refresh } = useData<Data>(
    async () => {
      const booking = must(await supabase.from('bookings').select('*').eq('id', id).single()) as Data['booking'];
      const otherId = booking.provider_id === me ? booking.seeker_id : booking.provider_id;
      const [r, o, l, rv, mb] = await Promise.all([
        supabase.from('care_requests').select('*').eq('id', booking.request_id).single(),
        supabase.from('profiles').select('id, full_name, phone, avatar_url, emergency_name, emergency_phone').eq('id', otherId).single(),
        supabase.from('care_logs').select('*').eq('booking_id', id).order('created_at', { ascending: false }),
        supabase.from('reviews').select('id').eq('booking_id', id).eq('author_id', me).maybeSingle(),
        supabase.rpc('my_bookings'),
      ]);
      const unread = ((mb.data ?? []) as { id: string; unread: number }[]).find((x) => x.id === id)?.unread ?? 0;
      return { booking, req: must(r) as CareRequest, other: must(o) as Person, logs: (must(l) ?? []) as CareLog[], reviewed: !!rv.data, unread };
    },
    [id, me],
    { live: me || null }
  );

  if (!data) return <Loading />;
  const { booking, req, other, logs, reviewed, unread } = data;
  const carer = booking.provider_id === me;
  const active = booking.status === 'confirmed' || booking.status === 'in_progress';
  const t = typeInfo(req.provider_type);
  const first = other.full_name.split(' ')[0];
  const total = estimateTotal(booking.agreed_rate, booking.agreed_unit, req);

  async function act(action: 'start' | 'finish' | 'cancel') {
    setErr(null);
    if (action === 'finish' && !(await confirm('Finish this visit?', `${first} will be asked to rate the visit.`, 'Finish'))) return;
    setBusy(action);
    const { error } = await supabase.rpc('update_booking', {
      p_booking: id,
      p_action: action,
      p_reason: action === 'cancel' ? [reason, details.trim()].filter(Boolean).join(': ') : null,
    });
    setBusy(null);
    if (error) return setErr(errorText(error));
    setPanel('none');
    reload();
  }

  async function addLog() {
    if (!logText.trim()) return setErr('Write a short note first.');
    setErr(null);
    setBusy('log');
    const { error } = await supabase.from('care_logs').insert({ booking_id: id, kind: logKind, body: logText.trim() });
    setBusy(null);
    if (error) return setErr(errorText(error));
    setLogText('');
    reload();
  }

  async function review() {
    if (!stars) return setErr('Tap the stars to rate.');
    setBusy('review');
    const { error } = await supabase.from('reviews').insert({ booking_id: id, target_id: other.id, stars, comment: comment.trim() });
    setBusy(null);
    if (error) return setErr(errorText(error));
    notify('Thank you', 'Your rating helps other families choose.');
    reload();
  }

  async function report() {
    if (!reason) return setErr('Choose what happened.');
    setBusy('report');
    const { error } = await supabase.from('reports').insert({ booking_id: id, reported_id: other.id, reason: [reason, details.trim()].filter(Boolean).join(': ') });
    setBusy(null);
    if (error) return setErr(errorText(error));
    setPanel('none');
    setReason('');
    setDetails('');
    notify('Report sent', 'A Lotus Link reviewer will call you within one working day. In an emergency call 119.');
  }

  const steps = [
    { label: 'Booked', at: booking.created_at, done: true },
    { label: carer ? 'You arrived' : `${first} arrived`, at: booking.started_at, done: !!booking.started_at },
    { label: 'Finished', at: booking.completed_at, done: booking.status === 'completed' },
  ];

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        carer && active ? (
          booking.status === 'confirmed' ? (
            <Button title="I've arrived, start the visit" icon="play-circle" onPress={() => act('start')} loading={busy === 'start'} />
          ) : (
            <Button title="Finish the visit" icon="checkmark-done-circle" onPress={() => act('finish')} loading={busy === 'finish'} />
          )
        ) : undefined
      }>
      <Card>
        <Row gap={12}>
          <Avatar name={other.full_name} url={other.avatar_url} size={56} verified={!carer} />
          <View style={{ flex: 1 }}>
            <T v="h2">{other.full_name}</T>
            <T v="small">{carer ? 'Family' : t.title}</T>
          </View>
          <Pill text={BOOKING_TEXT[booking.status]} tone={BOOKING_TONE[booking.status]} />
        </Row>
        {active || booking.status === 'completed' ? (
          <Row style={{ marginTop: 4 }}>
            <View style={{ flex: 1 }}>
              <Button title="Call" icon="call" kind="soft" size="md" onPress={() => Linking.openURL(`tel:${other.phone}`)} disabled={!active} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={unread ? `Chat (${unread})` : 'Chat'} icon="chatbubble-ellipses" kind={unread ? 'accent' : 'soft'} size="md" onPress={() => router.push(`/chat/${id}`)} />
            </View>
          </Row>
        ) : null}
      </Card>

      {booking.status !== 'cancelled' ? (
        <Card>
          <Row style={{ alignItems: 'flex-start' }}>
            {steps.map((s, i) => (
              <View key={s.label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <Row gap={0} style={{ width: '100%' }}>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : s.done ? colors.primary : colors.line }} />
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      backgroundColor: s.done ? colors.primary : colors.surface,
                      borderWidth: 2,
                      borderColor: s.done ? colors.primary : colors.lineStrong,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    {s.done ? <Ionicons name="checkmark" size={15} color={colors.white} /> : null}
                  </View>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === steps.length - 1 ? 'transparent' : steps[i + 1].done ? colors.primary : colors.line }} />
                </Row>
                <T v="caption" center color={s.done ? colors.ink : colors.muted}>
                  {s.label}
                </T>
                {s.at ? (
                  <T v="caption" center>
                    {formatTime(s.at)}
                  </T>
                ) : null}
              </View>
            ))}
          </Row>
        </Card>
      ) : (
        <Banner tone="grey" icon="close-circle" title={booking.cancelled_by === me ? 'You cancelled this booking' : 'This booking was cancelled'} body={booking.cancel_reason ?? undefined} />
      )}

      {carer && booking.status === 'confirmed' ? (
        <Banner tone="info" icon="information-circle" title="When you reach, tap Start" body="The family gets a message that you have arrived. Add care notes during the visit." />
      ) : null}

      <ErrorText text={err} />

      <Section title="Visit details">
        <Card>
          <ServiceTags services={req.services} max={6} />
          <KeyValue icon="calendar-outline" k="Starts" v={formatWhen(req.start_at)} />
          <KeyValue icon="time-outline" k="How long" v={durationText(req)} />
          <KeyValue
            icon="location-outline"
            k="Where"
            v={req.setting === 'hospital' ? [req.hospital_name, req.ward, req.district].filter(Boolean).join(', ') : [req.address_line, req.district].filter(Boolean).join(', ')}
          />
          <KeyValue icon="person-outline" k="Person" v={[req.patient_label, req.patient_age ? `${req.patient_age} yrs` : '', labelOf(MOBILITY, req.mobility)].filter(Boolean).join(', ')} />
          <KeyValue icon="medical-outline" k="Condition" v={req.condition} />
          <KeyValue icon="document-text-outline" k="Notes" v={req.notes} />
          <KeyValue
            icon="cash-outline"
            k="Agreed rate"
            v={booking.agreed_rate ? `${formatLkr(booking.agreed_rate)} ${labelOf(BUDGET_UNITS, booking.agreed_unit)}${total && booking.agreed_unit !== 'total' ? ` · about ${formatLkr(total)} in all` : ''}` : 'Agree with each other'}
          />
          <KeyValue icon="wallet-outline" k="Payment" v={carer ? 'The family pays you in cash or bank transfer' : `Pay ${first} directly, in cash or bank transfer`} />
          {carer && other.emergency_phone ? <KeyValue icon="alert-circle-outline" k="Family emergency contact" v={`${other.emergency_name ?? ''} ${other.emergency_phone}`} /> : null}
        </Card>
      </Section>

      <Section title="Care notes">
        {carer && active ? (
          <Card style={{ gap: 10 }}>
            <Chips scroll options={CARE_LOG_KINDS.map((k) => ({ value: k.value, label: k.label, icon: k.icon }))} value={logKind} onChange={setLogKind} />
            <Field
              value={logText}
              onChangeText={setLogText}
              multiline
              placeholder={logKind === 'vitals' ? 'e.g. BP 130/85, sugar 140 after lunch' : logKind === 'medication' ? 'e.g. Gave Metformin 500 mg at 8 AM' : 'What happened during the visit'}
            />
            <Button title="Add note" icon="add" size="md" onPress={addLog} loading={busy === 'log'} />
          </Card>
        ) : null}
        {logs.length ? (
          <View style={{ gap: 0 }}>
            {logs.map((l, i) => {
              const k = CARE_LOG_KINDS.find((x) => x.value === l.kind) ?? CARE_LOG_KINDS[0];
              const [bg, fg] = toneColors[k.tone as Tone];
              return (
                <Row key={l.id} gap={12} style={{ alignItems: 'flex-start' }}>
                  <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
                    <IconCircle name={k.icon} size={34} bg={bg} color={fg} />
                    {i < logs.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: colors.line, marginVertical: 2 }} /> : null}
                  </View>
                  <View style={{ flex: 1, paddingBottom: 16 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="strong">{k.label}</T>
                      <T v="caption">{timeAgo(l.created_at)}</T>
                    </Row>
                    <T color={colors.inkSoft}>{l.body}</T>
                  </View>
                </Row>
              );
            })}
          </View>
        ) : (
          <T v="small">{carer ? 'Add what you did, meals, medicines and BP or sugar readings. The family sees them right away.' : `${first}'s notes about each visit (meals, medicines, BP and sugar) show here.`}</T>
        )}
      </Section>

      {booking.status === 'completed' && !reviewed ? (
        <Card tone="sage" style={{ gap: 12 }}>
          <T v="h2">How was {first}?</T>
          <StarInput value={stars} onChange={setStars} />
          <Field value={comment} onChangeText={setComment} multiline placeholder={carer ? 'Anything other carers should know about this family?' : 'What went well? Your words help other families.'} />
          <Button title="Send rating" onPress={review} loading={busy === 'review'} />
        </Card>
      ) : null}
      {booking.status === 'completed' && reviewed ? <Banner tone="ok" icon="star" title="You rated this visit" body="Thank you for helping others choose." /> : null}

      {active && req.provider_type !== 'helper' ? (
        <Pressable
          onPress={() => Linking.openURL('tel:1990')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: 14 }}
          accessibilityRole="button">
          <IconCircle name="call" size={38} bg={colors.danger} color={colors.white} />
          <View style={{ flex: 1 }}>
            <T v="strong" color={colors.danger}>
              Medical emergency
            </T>
            <T v="small" color={colors.danger}>
              Call 1990 Suwa Seriya ambulance
            </T>
          </View>
        </Pressable>
      ) : null}

      {panel === 'none' ? (
        <Row>
          {active ? (
            <View style={{ flex: 1 }}>
              <Button title="Cancel booking" kind="secondary" size="md" onPress={() => setPanel('cancel')} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button title="Report a problem" kind="ghost" size="md" icon="flag-outline" onPress={() => setPanel('report')} />
          </View>
        </Row>
      ) : (
        <Card style={{ gap: 12 }}>
          <T v="h3">{panel === 'cancel' ? 'Why are you cancelling?' : 'What happened?'}</T>
          <Chips options={(panel === 'cancel' ? CANCEL_REASONS.map((r) => ({ value: r, label: r })) : REPORT_REASONS.map((r) => ({ value: r.label, label: r.label })))} value={reason} onChange={setReason} />
          <Field value={details} onChangeText={setDetails} multiline placeholder={panel === 'cancel' ? 'Anything to add (optional)' : 'Tell us what happened'} />
          {panel === 'cancel' ? (
            <T v="caption">Please cancel at least 12 hours before. Late cancellations show on your profile.</T>
          ) : (
            <T v="caption">Only the Lotus Link team sees reports. If you are in danger, call 119 now.</T>
          )}
          <Row>
            <View style={{ flex: 1 }}>
              <Button title="Back" kind="secondary" size="md" onPress={() => { setPanel('none'); setReason(''); }} />
            </View>
            <View style={{ flex: 1 }}>
              {panel === 'cancel' ? (
                <Button title="Cancel booking" kind="danger" size="md" onPress={() => (reason ? act('cancel') : setErr('Choose a reason.'))} loading={busy === 'cancel'} />
              ) : (
                <Button title="Send report" kind="danger" size="md" onPress={report} loading={busy === 'report'} />
              )}
            </View>
          </Row>
        </Card>
      )}
    </Screen>
  );
}
