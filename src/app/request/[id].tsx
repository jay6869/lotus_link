import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import { Avatar, Banner, Button, Card, confirm, ErrorState, ErrorText, Group, KeyValue, Loading, Pill, Row, Screen, Section, Stars, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  LEVEL_TEXT,
  REQUEST_TEXT,
  REQUEST_TONE,
  durationText,
  effectiveStatus,
  firstName,
  formatWhen,
  personText,
  perText,
  plural,
  rateText,
  timeAgo,
  timeLeft,
  typeInfo,
  type CareRequest,
  type Responder,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { tr, trf } from '@/lib/i18n';
import { useRepeatCare } from '@/lib/repeat-care';
import { colors } from '@/theme';

type Data = { req: CareRequest; responders: Responder[]; bookingId: string | null; target: string | null };

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [opening, setOpening] = useState(false);
  const repeatCare = useRepeatCare();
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

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading request" />;
  const { req, responders, bookingId, target } = data;
  const st = effectiveStatus(req);
  const t = typeInfo(req.provider_type);
  const waiting = responders.filter((r) => r.status === 'interested');
  const asked = target ? firstName(target) : null;
  const declined = !!req.declined_by && req.declined_by === req.target_provider_id;

  async function choose(r: Responder) {
    if (busy) return;
    const yes = await confirm(`Choose ${r.full_name}?`, 'They will see your phone number and the address. Other carers are told the request is filled.', 'Choose');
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
    setCancelling(true);
    const { error: e } = await supabase.from('care_requests').update({ status: 'cancelled' }).eq('id', id);
    setCancelling(false);
    if (e) setErr(errorText(e));
    reload();
  }

  /** Turns a request to one carer into one for everybody nearby. */
  async function askOthers() {
    if (opening) return;
    if (!declined && !(await confirm('Ask other carers too?', trf('Your request goes to every checked carer near you, not only {0}. You choose from the offers.', asked ?? tr('this carer')), 'Ask others'))) return;
    setErr(null);
    setOpening(true);
    const { error: e } = await supabase.rpc('open_request_to_all', { p_request: id });
    setOpening(false);
    if (e) return setErr(errorText(e));
    reload();
  }

  const where =
    req.setting === 'hospital' ? `${req.hospital_name}${req.ward ? `, ${req.ward}` : ''}, ${req.district}` : `${req.address_line ? `${req.address_line}, ` : ''}${req.district}`;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Row gap={8} wrap>
          <Pill text={REQUEST_TEXT[st]} tone={REQUEST_TONE[st]} />
          {st === 'open' ? <T v="caption">{timeLeft(req.expires_at)}</T> : null}
        </Row>
        <T v="title" header>
          {req.patient_label ? trf('{0} for {1}', tr(t.title), req.patient_label) : t.title}
        </T>
        <T v="small">
          Posted {timeAgo(req.created_at)}
          {asked ? trf(' · Sent only to {0}', asked) : ''}
        </T>
      </View>

      {bookingId ? (
        <Pressable
          onPress={() => router.push(`/booking/${bookingId}`)}
          accessibilityRole="button"
          accessibilityLabel="Booked. Open the booking to chat, call or see care notes."
          style={({ pressed }) => [{ backgroundColor: pressed ? colors.primarySoftPressed : colors.primarySoft, borderRadius: 24, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
          <Ionicons name="checkmark-circle" size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <T v="h3">Booked</T>
            <T v="small">Open the booking to chat, call or see care notes.</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.primary} />
        </Pressable>
      ) : null}

      <ErrorText text={err} />

      {st === 'open' ? (
        waiting.length ? (
          <Section title={`Offers (${waiting.length})`}>
            <T v="small" style={{ marginTop: -4 }}>
              Compare and choose one carer. You pay them directly after the visit.
            </T>
            <Group>
              {waiting.map((r) => (
                <OfferRow key={r.response_id} r={r} req={req} busy={busy === r.response_id} disabled={!!busy && busy !== r.response_id} onChoose={() => choose(r)} />
              ))}
            </Group>
          </Section>
        ) : declined ? (
          <Card tone="sage" style={{ gap: 12 }}>
            <T v="h2" header>
              {trf('{0} can’t come this time', asked ?? tr('The carer'))}
            </T>
            <T v="small" color={colors.ink}>
              Send the same request to other checked carers near you. You compare their offers and choose.
            </T>
            <Button title="Ask other carers" icon="people-outline" onPress={askOthers} loading={opening} />
          </Card>
        ) : (
          <Group>
            <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 16, gap: 8 }} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.primary} />
              <T v="h3" center>
                {asked ? `Waiting for ${asked} to answer` : 'Your alert is out'}
              </T>
              <T v="small" center style={{ maxWidth: 420 }}>
                {asked
                  ? req.auto_book
                    ? `If they say yes at ${rateText(req.budget_amount, req.budget_unit)}, it is booked and you get an alert.`
                    : 'We sent your request only to them. You will get a notification when they reply.'
                  : 'Verified carers near you got a notification. You will see them here as soon as they offer to help.'}
              </T>
              {asked && repeatCare ? <Button title="Ask other carers too" kind="soft" size="sm" full={false} icon="people-outline" onPress={askOthers} loading={opening} /> : null}
            </View>
          </Group>
        )
      ) : null}

      {st === 'expired' || st === 'cancelled' ? (
        <View style={{ gap: 12 }}>
          <Banner tone="grey" icon="time-outline" title={st === 'expired' ? 'This request expired' : 'You cancelled this request'} body="Post it again with the same details. You only pick a new time." />
          <Button title="Post it again" icon="refresh" onPress={() => router.replace(`/request/new?like=${id}`)} />
        </View>
      ) : null}

      <Section title="When and where">
        <Group>
          <View style={{ padding: 16 }}>
            <KeyValue icon="calendar-outline" k="Starts" v={formatWhen(req.start_at)} />
          </View>
          <View style={{ padding: 16 }}>
            <KeyValue icon="time-outline" k="How long" v={durationText(req)} />
          </View>
          <View style={{ padding: 16 }}>
            <KeyValue icon={req.setting === 'hospital' ? 'business-outline' : 'home-outline'} k={req.setting === 'hospital' ? 'Hospital' : 'Address'} v={where} />
          </View>
        </Group>
      </Section>

      <Section title="Care needed">
        <ServiceTags services={req.services} max={req.services.length} />
        <Group>
          {[
            { icon: 'person-outline' as const, k: 'Person', v: personText({ name: req.patient_label, age: req.patient_age, gender: req.patient_gender, mobility: req.mobility }) },
            { icon: 'medical-outline' as const, k: 'Condition', v: req.condition },
            { icon: 'cash-outline' as const, k: 'Budget', v: perText(req.budget_amount, req.budget_unit) || 'Not given' },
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

      {st === 'open' ? (
        <View style={{ gap: 12 }}>
          <Button title="Edit request" kind="secondary" icon="create-outline" onPress={() => router.push(`/request/new?edit=${id}`)} />
          <Button title="Cancel request" kind="danger" icon="close-circle-outline" onPress={cancel} loading={cancelling} />
        </View>
      ) : null}
    </Screen>
  );
}

function OfferRow({ r, req, busy, disabled, onChoose }: { r: Responder; req: CareRequest; busy: boolean; disabled: boolean; onChoose: () => void }) {
  const rate = r.proposed_rate ? rateText(r.proposed_rate, req.budget_unit ?? 'day') : r.rate_day ? rateText(r.rate_day, 'day') : rateText(r.rate_hour, 'hour');
  const badges = r.badges.filter((b) => b !== LEVEL_TEXT[r.level]).slice(0, 2);
  return (
    <View style={{ padding: 16, gap: 12 }}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Avatar name={r.full_name} url={r.avatar_url} size={48} verified={r.badges.includes('ID verified')} />
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={8}>
            <T v="h3" style={{ flex: 1 }}>
              {r.full_name}
            </T>
            <T v="caption">{timeAgo(r.created_at)}</T>
          </Row>
          <Row gap={8} wrap>
            <Stars value={r.rating_avg} count={r.rating_count} size={13} />
            <T v="caption" num>
              {r.distance_km} km away · {plural(r.years_experience, 'year')} experience
            </T>
          </Row>
          {r.level !== 'any' || badges.length ? (
            <Row gap={6} wrap style={{ marginTop: 4 }}>
              {r.level !== 'any' ? <Pill text={LEVEL_TEXT[r.level]} tone="sage" icon="ribbon-outline" /> : null}
              {badges.map((b) => (
                <Pill key={b} text={b} tone="grey" />
              ))}
            </Row>
          ) : null}
        </View>
      </Row>
      {r.message ? (
        <View style={{ backgroundColor: colors.sunken, borderRadius: 12, padding: 12 }}>
          <T raw color={colors.inkSoft}>“{r.message}”</T>
        </View>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }} gap={8}>
        <T v="small">Asks</T>
        <T v="h3" num color={colors.primary}>
          {rate}
        </T>
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Button title="Profile" kind="secondary" size="md" onPress={() => router.push(`/carer/${r.provider_id}`)} accessibilityLabel={`View ${r.full_name}'s profile`} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Choose" size="md" icon="checkmark" onPress={onChoose} loading={busy} disabled={disabled} accessibilityLabel={`Choose ${r.full_name}, ${rate}`} />
        </View>
      </Row>
    </View>
  );
}
