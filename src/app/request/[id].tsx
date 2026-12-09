import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { Badge, Button, Card, Empty, ErrorText, H2, KeyValue, Loading, P, Row, Screen } from '@/components/ui';
import {
  MOBILITY,
  PATTERNS,
  effectiveStatus,
  formatLkr,
  formatWhen,
  labelOf,
  serviceLabel,
  typeTitle,
  BUDGET_UNITS,
  type CareRequest,
  type Responder,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [req, setReq] = useState<CareRequest | null>(null);
  const [responders, setResponders] = useState<Responder[]>([]);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    const [r, resp, b] = await Promise.all([
      supabase.from('care_requests').select('*').eq('id', id).single(),
      supabase.rpc('request_responders', { p_request: id }),
      supabase.from('bookings').select('id').eq('request_id', id).maybeSingle(),
    ]);
    setReq(r.data);
    setResponders((resp.data as Responder[]) ?? []);
    setBookingId(b.data?.id ?? null);
    setRefreshing(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function choose(r: Responder) {
    Alert.alert(`Choose ${r.full_name}?`, 'They will get your phone number and the address. Others will be told the request is filled.', [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Choose',
        onPress: async () => {
          setBusy(r.response_id);
          setErr(null);
          const { data, error } = await supabase.rpc('choose_provider', { p_response: r.response_id });
          setBusy(null);
          if (error) return setErr(errorText(error));
          router.replace(`/booking/${data}`);
        },
      },
    ]);
  }

  function cancel() {
    Alert.alert('Cancel this request?', 'People who responded will see it is cancelled.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel request',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('care_requests').update({ status: 'cancelled' }).eq('id', id);
          if (error) setErr(errorText(error));
          load();
        },
      },
    ]);
  }

  if (!req) return <Loading />;
  const st = effectiveStatus(req);

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{typeTitle(req.provider_type)}</H2>
          <Badge text={{ open: 'Looking', filled: 'Booked', cancelled: 'Cancelled', expired: 'Expired' }[st]} tone={st === 'open' ? 'sage' : st === 'filled' ? 'pink' : 'grey'} />
        </Row>
        <P>{req.services.map(serviceLabel).join(', ')}</P>
        <KeyValue k="Starts" v={formatWhen(req.start_at)} />
        <KeyValue k="Pattern" v={`${labelOf(PATTERNS, req.pattern)}${req.hours_per_day ? `, ${req.hours_per_day} h/day` : ''}, ${req.days} day(s)`} />
        <KeyValue k="Where" v={req.setting === 'hospital' ? `${req.hospital_name}, ${req.district}` : req.district} />
        <KeyValue k="Person" v={[req.patient_label, req.patient_age ? `${req.patient_age} yrs` : '', labelOf(MOBILITY, req.mobility)].filter(Boolean).join(', ')} />
        <KeyValue k="Condition" v={req.condition} />
        <KeyValue k="Budget" v={req.budget_amount ? `${formatLkr(req.budget_amount)} ${labelOf(BUDGET_UNITS, req.budget_unit)}` : ''} />
        {st === 'open' ? <P muted>Open until {formatWhen(req.expires_at)}</P> : null}
      </Card>

      {bookingId ? <Button title="Open booking" onPress={() => router.push(`/booking/${bookingId}`)} /> : null}
      <ErrorText text={err} />

      {st === 'open' ? (
        <>
          <H2>People who can help</H2>
          {responders.length === 0 ? (
            <Empty title="No one yet" body="Verified people nearby have been shown your request. Pull down to refresh." />
          ) : (
            responders.map((r) => (
              <Card key={r.response_id}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <P style={{ fontWeight: '700', fontSize: 17 }}>{r.full_name}</P>
                  <P muted>{r.distance_km} km away</P>
                </Row>
                <Row>
                  {r.badges.map((b) => (
                    <Badge key={b} text={b} />
                  ))}
                  {r.rating_count > 0 ? <Badge tone="pink" text={`★ ${Number(r.rating_avg).toFixed(1)} (${r.rating_count})`} /> : <Badge tone="grey" text="New" />}
                </Row>
                <P muted>
                  {[r.gender, r.age ? `${r.age} yrs` : '', `${r.years_experience} yrs experience`, r.languages.join(', ')].filter(Boolean).join(' · ')}
                </P>
                {r.bio ? <P>{r.bio}</P> : null}
                {r.message ? <P style={{ fontStyle: 'italic' }}>“{r.message}”</P> : null}
                <P style={{ fontWeight: '600' }}>
                  {r.proposed_rate
                    ? `Asks ${formatLkr(r.proposed_rate)} ${labelOf(BUDGET_UNITS, req.budget_unit)}`
                    : [r.rate_hour ? `${formatLkr(r.rate_hour)}/hour` : '', r.rate_day ? `${formatLkr(r.rate_day)}/day` : ''].filter(Boolean).join(' · ')}
                </P>
                <Button title="Choose" onPress={() => choose(r)} loading={busy === r.response_id} />
              </Card>
            ))
          )}
          <Button title="Cancel request" kind="ghost" onPress={cancel} />
        </>
      ) : null}
    </Screen>
  );
}
