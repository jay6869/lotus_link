import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { Badge, Button, Card, Choice, ErrorText, Field, H2, KeyValue, Loading, P, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BUDGET_UNITS,
  MOBILITY,
  PATTERNS,
  formatLkr,
  formatWhen,
  labelOf,
  serviceLabel,
  typeTitle,
  BOOKING_TEXT,
  BOOKING_TONE,
  type Booking,
  type CareRequest,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';


type Person = { id: string; full_name: string; phone: string };

export default function BookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [req, setReq] = useState<CareRequest | null>(null);
  const [other, setOther] = useState<Person | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [stars, setStars] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: b } = await supabase.from('bookings').select('*').eq('id', id).single();
    if (!b || !profile) return;
    setBooking(b);
    const otherId = b.provider_id === profile.id ? b.seeker_id : b.provider_id;
    const [r, o, rv] = await Promise.all([
      supabase.from('care_requests').select('*').eq('id', b.request_id).single(),
      supabase.from('profiles').select('id, full_name, phone').eq('id', otherId).single(),
      supabase.from('reviews').select('id').eq('booking_id', id).eq('author_id', profile.id).maybeSingle(),
    ]);
    setReq(r.data);
    setOther(o.data);
    setReviewed(!!rv.data);
  }, [id, profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function act(action: 'start' | 'finish' | 'cancel') {
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('update_booking', { p_booking: id, p_action: action, p_reason: action === 'cancel' ? reason : null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    load();
  }

  async function review() {
    if (!stars || !booking || !other) return;
    setBusy(true);
    const { error } = await supabase.from('reviews').insert({ booking_id: booking.id, target_id: other.id, stars, comment: comment.trim() });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setReviewed(true);
  }

  async function report() {
    if (!other) return;
    if (!reason.trim()) return setErr('Write what happened in the box, then tap Report.');
    const { error } = await supabase.from('reports').insert({ booking_id: id, reported_id: other.id, reason: reason.trim() });
    if (error) return setErr(errorText(error));
    setReason('');
    Alert.alert('Report sent', 'A reviewer will contact you.');
  }

  if (!booking || !req || !profile) return <Loading />;
  const iAmProvider = booking.provider_id === profile.id;
  const active = booking.status === 'confirmed' || booking.status === 'in_progress';

  return (
    <Screen>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{typeTitle(req.provider_type)}</H2>
          <Badge text={BOOKING_TEXT[booking.status]} tone={BOOKING_TONE[booking.status]} />
        </Row>
        <P>{req.services.map(serviceLabel).join(', ')}</P>
        <KeyValue k="Starts" v={formatWhen(req.start_at)} />
        <KeyValue k="Pattern" v={`${labelOf(PATTERNS, req.pattern)}${req.hours_per_day ? `, ${req.hours_per_day} h/day` : ''}, ${req.days} day(s)`} />
        <KeyValue k="Agreed rate" v={booking.agreed_rate ? `${formatLkr(booking.agreed_rate)} ${labelOf(BUDGET_UNITS, booking.agreed_unit)}` : 'Agree with each other'} />
        <KeyValue k="Payment" v="Cash, paid directly" />
      </Card>

      <Card>
        <H2>{iAmProvider ? 'Family' : 'Your ' + typeTitle(req.provider_type).toLowerCase()}</H2>
        <KeyValue k="Name" v={other?.full_name} />
        <KeyValue k="Phone" v={other?.phone} />
            <KeyValue k="Where" v={req.setting === 'hospital' ? [req.hospital_name, req.ward].filter(Boolean).join(', ') : req.address_line ?? req.district} />
            <KeyValue k="Person" v={[req.patient_label, req.patient_age ? `${req.patient_age} yrs` : '', labelOf(MOBILITY, req.mobility)].filter(Boolean).join(', ')} />
            <KeyValue k="Condition" v={req.condition} />
            <KeyValue k="Notes" v={req.notes} />
        {other?.phone && active ? <Button title={`Call ${other.full_name.split(' ')[0]}`} kind="secondary" onPress={() => Linking.openURL(`tel:${other.phone}`)} /> : null}
      </Card>

      {req.provider_type !== 'helper' && active ? (
        <Button title="Medical emergency: call 1990 Suwa Seriya" kind="danger" onPress={() => Linking.openURL('tel:1990')} />
      ) : null}

      <ErrorText text={err} />
      {iAmProvider && booking.status === 'confirmed' ? <Button title="I've arrived, start" onPress={() => act('start')} loading={busy} /> : null}
      {iAmProvider && booking.status === 'in_progress' ? <Button title="Finish" onPress={() => act('finish')} loading={busy} /> : null}

      {booking.status === 'completed' && !reviewed ? (
        <Card>
          <H2>Rate {other?.full_name.split(' ')[0]}</H2>
          <Choice options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: '★'.repeat(n) }))} value={stars} onChange={setStars} />
          <Field label="Comment (optional)" value={comment} onChangeText={setComment} multiline />
          <Button title="Send rating" onPress={review} disabled={!stars} loading={busy} />
        </Card>
      ) : null}
      {booking.status === 'cancelled' && booking.cancel_reason ? <P muted>Cancelled: {booking.cancel_reason}</P> : null}

      <Card>
        <Field label={active ? 'Reason (to cancel or report a problem)' : 'Report a problem'} value={reason} onChangeText={setReason} multiline />
        <Row style={{ flexWrap: 'nowrap' }}>
          {active ? <Button title="Cancel booking" kind="secondary" onPress={() => act('cancel')} disabled={busy} /> : null}
          <Button title="Report" kind="ghost" onPress={report} />
        </Row>
      </Card>
    </Screen>
  );
}
