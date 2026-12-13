import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { MetaLine, ServiceTags } from '@/components/care-cards';
import { Avatar, Banner, Button, Card, confirm, ErrorText, IconCircle, KeyValue, Loading, Pill, Row, Screen, Section, Stars, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BUDGET_UNITS,
  LEVEL_TEXT,
  MOBILITY,
  REQUEST_TEXT,
  REQUEST_TONE,
  durationText,
  effectiveStatus,
  formatLkr,
  formatWhen,
  labelOf,
  rateText,
  timeAgo,
  timeLeft,
  typeInfo,
  type CareRequest,
  type Responder,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

type Data = { req: CareRequest; responders: Responder[]; bookingId: string | null; target: string | null };

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data, refreshing, refresh, reload, error } = useData<Data>(
    async () => {
      const [r, resp, b] = await Promise.all([
        supabase.from('care_requests').select('*').eq('id', id).single(),
        supabase.rpc('request_responders', { p_request: id }),
        supabase.from('bookings').select('id').eq('request_id', id).maybeSingle(),
      ]);
      const req = must(r) as CareRequest;
      let target: string | null = null;
      if (req.target_provider_id) {
        const t = await supabase.rpc('search_providers', { p_id: req.target_provider_id });
        target = (t.data as { full_name: string }[] | null)?.[0]?.full_name ?? null;
      }
      return { req, responders: (must(resp) as Responder[]) ?? [], bookingId: (b.data as { id: string } | null)?.id ?? null, target };
    },
    [id],
    { live: profile?.id ?? null }
  );

  if (!data) return error ? <Screen><ErrorText text={error} /></Screen> : <Loading />;
  const { req, responders, bookingId, target } = data;
  const st = effectiveStatus(req);
  const t = typeInfo(req.provider_type);
  const waiting = responders.filter((r) => r.status === 'interested');

  async function choose(r: Responder) {
    const yes = await confirm(
      `Choose ${r.full_name}?`,
      'They will see your phone number and the address. Other carers are told the request is filled.',
      'Choose'
    );
    if (!yes) return;
    setBusy(r.response_id);
    setErr(null);
    const { data: bid, error: e } = await supabase.rpc('choose_provider', { p_response: r.response_id });
    setBusy(null);
    if (e) return setErr(errorText(e));
    router.replace(`/booking/${bid}`);
  }

  async function cancel() {
    const yes = await confirm('Cancel this request?', 'Carers who offered will see it is cancelled.', 'Cancel request', true);
    if (!yes) return;
    const { error: e } = await supabase.from('care_requests').update({ status: 'cancelled' }).eq('id', id);
    if (e) setErr(errorText(e));
    reload();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Card>
        <Row gap={12}>
          <IconCircle name={t.icon} size={50} bg={t.tint[0]} color={t.tint[1]} />
          <View style={{ flex: 1 }}>
            <T v="h2">
              {t.title}
              {req.patient_label ? ` for ${req.patient_label}` : ''}
            </T>
            <T v="caption">Posted {timeAgo(req.created_at)}</T>
          </View>
          <Pill text={REQUEST_TEXT[st]} tone={REQUEST_TONE[st]} />
        </Row>
        <ServiceTags services={req.services} max={6} />
        <View style={{ gap: 8, marginTop: 4 }}>
          <MetaLine icon="calendar-outline" text={formatWhen(req.start_at)} color={colors.ink} />
          <MetaLine icon="time-outline" text={durationText(req)} color={colors.ink} />
          <MetaLine
            icon="location-outline"
            text={req.setting === 'hospital' ? `${req.hospital_name}${req.ward ? `, ${req.ward}` : ''}, ${req.district}` : `${req.address_line ? `${req.address_line}, ` : ''}${req.district}`}
            color={colors.ink}
          />
        </View>
      </Card>

      {bookingId ? (
        <Card tone="sage" onPress={() => router.push(`/booking/${bookingId}`)}>
          <Row gap={12}>
            <IconCircle name="checkmark-circle" bg={colors.primary} color={colors.white} />
            <View style={{ flex: 1 }}>
              <T v="h3">Booked</T>
              <T v="small">Open the booking to chat, call or see care notes.</T>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.primaryDark} />
          </Row>
        </Card>
      ) : null}

      <ErrorText text={err} />

      {st === 'open' ? (
        <Section title={waiting.length ? `Carers who can help (${waiting.length})` : 'Finding carers'}>
          {waiting.length === 0 ? (
            <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 10 }}>
              <ActivityIndicator color={colors.primary} />
              <T v="h3" center>
                {target ? `Waiting for ${target} to answer` : 'Your alert is out'}
              </T>
              <T v="small" center>
                {target
                  ? 'We sent your request only to them. You will get a notification when they reply.'
                  : 'Verified carers near you got a notification. You will see them here as soon as they offer to help.'}
              </T>
              <Pill text={`Open for ${timeLeft(req.expires_at)}`} tone="info" icon="hourglass-outline" />
            </Card>
          ) : (
            waiting.map((r) => <ResponderCard key={r.response_id} r={r} req={req} busy={busy === r.response_id} onChoose={() => choose(r)} />)
          )}
        </Section>
      ) : null}

      <Section title="Details">
        <Card>
          <KeyValue icon="person-outline" k="Person" v={[req.patient_label, req.patient_age ? `${req.patient_age} yrs` : '', req.patient_gender, labelOf(MOBILITY, req.mobility)].filter(Boolean).join(', ')} />
          <KeyValue icon="medical-outline" k="Condition" v={req.condition} />
          <KeyValue icon="cash-outline" k="Budget" v={req.budget_amount ? `${formatLkr(req.budget_amount)} ${labelOf(BUDGET_UNITS, req.budget_unit)}` : 'Not given'} />
          <KeyValue icon="document-text-outline" k="Notes" v={req.notes} />
          {target ? <KeyValue icon="star-outline" k="Sent only to" v={target} /> : null}
        </Card>
      </Section>

      {st === 'open' ? <Button title="Cancel request" kind="danger" icon="close-circle-outline" onPress={cancel} /> : null}
      {st === 'expired' || st === 'cancelled' ? (
        <>
          <Banner tone="grey" icon="time-outline" title={st === 'expired' ? 'This request expired' : 'You cancelled this request'} body="Post it again to send a fresh alert to carers nearby." />
          <Button title="Post a new request" icon="refresh" onPress={() => router.replace(`/request/new?type=${req.provider_type}`)} />
        </>
      ) : null}
    </Screen>
  );
}

function ResponderCard({ r, req, busy, onChoose }: { r: Responder; req: CareRequest; busy: boolean; onChoose: () => void }) {
  return (
    <Card>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Avatar name={r.full_name} url={r.avatar_url} size={54} verified={r.badges.includes('ID verified')} />
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3">{r.full_name}</T>
            <T v="caption">{timeAgo(r.created_at)}</T>
          </Row>
          <Row gap={10} wrap>
            <Stars value={r.rating_avg} count={r.rating_count} size={13} />
            <T v="caption">{r.distance_km} km away</T>
            <T v="caption">{r.years_experience} yrs exp.</T>
          </Row>
          <Row gap={6} wrap style={{ marginTop: 2 }}>
            {r.level !== 'any' ? <Pill text={LEVEL_TEXT[r.level]} tone="sage" icon="ribbon" /> : null}
            {r.badges
              .filter((b) => b !== LEVEL_TEXT[r.level])
              .slice(0, 2)
              .map((b) => (
                <Pill key={b} text={b} tone="info" />
              ))}
          </Row>
        </View>
      </Row>
      {r.message ? (
        <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 12, borderLeftWidth: 3, borderLeftColor: colors.pink }}>
          <T color={colors.inkSoft}>“{r.message}”</T>
        </View>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="caption">Asks</T>
        <T v="h3" color={colors.primaryDark}>
          {r.proposed_rate ? rateText(r.proposed_rate, req.budget_unit ?? 'day') : r.rate_day ? rateText(r.rate_day, 'day') : rateText(r.rate_hour, 'hour')}
        </T>
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Button title="Profile" kind="secondary" size="md" onPress={() => router.push(`/carer/${r.provider_id}`)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Choose" size="md" icon="checkmark" onPress={onChoose} loading={busy} />
        </View>
      </Row>
    </Card>
  );
}
