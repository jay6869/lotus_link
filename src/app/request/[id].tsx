import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ServiceTags } from '@/components/care-cards';
import { Avatar, Banner, Button, Card, confirm, ErrorState, ErrorText, Group, KeyValue, Loading, Pill, Row, Screen, Section, Stars, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  LEVEL_TEXT,
  RADII,
  REQUEST_TEXT,
  REQUEST_TONE,
  durationText,
  effectiveStatus,
  firstName,
  formatWhen,
  openUntil,
  personText,
  perText,
  plural,
  rateText,
  timeAgo,
  timeLeft,
  typeInfo,
  type BookingStatus,
  type CareRequest,
  type Responder,
  type SearchProvider,
} from '@/lib/care';
import { must, useData, useEvery } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { tr, trf } from '@/lib/i18n';
import { useRepeatCare } from '@/lib/repeat-care';
import { saidNo } from '@/lib/visits';
import { colors } from '@/theme';

type Data = {
  req: CareRequest;
  responders: Responder[];
  booking: { id: string; status: BookingStatus } | null;
  target: string | null;
  /** No checked carer who is free could have seen this request. */
  nobodyNear: boolean;
};

/** Whether anyone free, checked and close enough fits the request. The most a carer travels is the last of RADII. */
async function noOneNear(r: CareRequest) {
  const { data } = await supabase.rpc('search_providers', { p_type: r.provider_type, p_gender: r.pref_gender, p_language: r.pref_language, p_lat: r.lat, p_lng: r.lng });
  if (!data) return false;
  const levels = r.min_qualification === 'nurse' ? ['nurse'] : r.min_qualification === 'caregiver' ? ['caregiver', 'nurse'] : null;
  return !(data as SearchProvider[]).some((c) => c.available_now && c.distance_km != null && c.distance_km <= RADII[RADII.length - 1] && (!levels || levels.includes(c.level)));
}

/** What is agreed when an offer is chosen: the carer's own price, or the family's when the carer named none. */
function priceOf(r: Responder, req: CareRequest) {
  if (r.proposed_rate && r.proposed_rate !== req.budget_amount) return { label: 'Asks', text: rateText(r.proposed_rate, req.budget_unit ?? 'day'), agreed: true };
  if (req.budget_amount) return { label: 'Accepts your budget', text: rateText(req.budget_amount, req.budget_unit), agreed: true };
  const usual = r.rate_day ? rateText(r.rate_day, 'day') : r.rate_hour ? rateText(r.rate_hour, 'hour') : null;
  return { label: usual ? 'Usual price' : 'Price', text: usual ?? 'Rate to agree', agreed: false };
}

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
        supabase.from('bookings').select('id, status').eq('request_id', id).maybeSingle(),
      ]);
      const req = must(r) as CareRequest;
      let target: string | null = null;
      if (req.target_provider_id) {
        const t = await supabase.rpc('search_providers', { p_id: req.target_provider_id });
        target = (t.data as { full_name: string }[] | null)?.[0]?.full_name ?? null;
      }
      const responders = (must(resp) as Responder[]) ?? [];
      const nobodyNear = effectiveStatus(req) === 'open' && !req.target_provider_id && !responders.length && (await noOneNear(req));
      return { req, responders, booking: b.data as Data['booking'], target, nobodyNear };
    },
    [id],
    { live: profile?.id ?? null }
  );

  useEvery(data && effectiveStatus(data.req) === 'open' ? 20000 : null, reload);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading request" />;
  const { req, responders, booking, target, nobodyNear } = data;
  const st = effectiveStatus(req);
  const t = typeInfo(req.provider_type);
  const waiting = responders.filter((r) => r.status === 'interested');
  const asked = target ? firstName(target) : null;
  const declined = saidNo(req);

  /** The offer as it is this second. A carer can take it back, or send it again at another price. */
  async function latest(response: string) {
    const list = must(await supabase.rpc('request_responders', { p_request: id })) as Responder[];
    return list.find((x) => x.response_id === response && x.status === 'interested');
  }

  async function choose(shown: Responder) {
    if (busy) return;
    setErr(null);
    setBusy(shown.response_id);
    try {
      let r = await latest(shown.response_id);
      while (r) {
        const price = priceOf(r, req);
        const yes = await confirm(
          `Choose ${r.full_name}?`,
          price.agreed
            ? trf('The price is {0}. They will see your phone number and the address. Other carers can no longer offer.', price.text)
            : 'Agree on the price together before the visit. They will see your phone number and the address. Other carers can no longer offer.',
          'Choose'
        );
        if (!yes) return reload();
        const now = await latest(r.response_id);
        // Nobody is booked at a price they did not see: ask again when it just changed.
        if (now?.proposed_rate === r.proposed_rate) {
          const bid = must(await supabase.rpc('choose_provider', { p_response: r.response_id })) as string;
          return router.replace(`/booking/${bid}`);
        }
        r = now;
      }
      setErr(trf('{0} took this offer back. Choose another carer, or wait for new offers.', shown.full_name));
      reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    const yes = await confirm('Cancel this request?', waiting.length ? 'The offers you have are gone with it. You can post it again later.' : 'Carers no longer see it. You can post it again later.', 'Cancel request', true);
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
    if (!repeatCare) return askOthersInstead();
    if (!declined && !(await confirm('Ask other carers too?', trf('Your request goes to every checked carer near you, not only {0}. You choose from the offers.', asked ?? tr('this carer')), 'Ask others'))) return;
    setErr(null);
    setOpening(true);
    const { error: e } = await supabase.rpc('open_request_to_all', { p_request: id });
    setOpening(false);
    if (e) return setErr(errorText(e));
    reload();
  }

  /** Before migration 5 a request stays with the carer it was sent to, so a new one is posted. */
  async function askOthersInstead() {
    if (!(await confirm('Ask other carers instead?', trf('Your request to {0} is cancelled. You then post the same one to every checked carer near you.', asked ?? tr('this carer')), 'Ask others'))) return;
    setErr(null);
    setOpening(true);
    const { error: e } = await supabase.from('care_requests').update({ status: 'cancelled' }).eq('id', id);
    setOpening(false);
    if (e) return setErr(errorText(e));
    router.replace(`/request/new?like=${id}`);
  }

  const lost = booking?.status === 'cancelled';
  const where =
    req.setting === 'hospital' ? `${req.hospital_name}${req.ward ? `, ${req.ward}` : ''}, ${tr(req.district)}` : `${req.address_line ? `${req.address_line}, ` : ''}${tr(req.district)}`;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Row gap={8} wrap>
          <Pill text={lost ? 'Booking cancelled' : REQUEST_TEXT[st]} tone={lost ? 'grey' : REQUEST_TONE[st]} />
          {st === 'open' ? <T v="caption">{timeLeft(openUntil(req))}</T> : null}
        </Row>
        <T v="title" header>
          {req.patient_label ? trf('{0} for {1}', tr(t.title), req.patient_label) : t.title}
        </T>
        <T v="small">
          Posted {timeAgo(req.created_at)}
          {asked ? trf(' · Sent only to {0}', asked) : ''}
        </T>
      </View>

      {booking && lost ? (
        <Card tone="sage" style={{ gap: 12 }}>
          <T v="h2" header>
            The booking for this request was cancelled
          </T>
          <T v="small" color={colors.ink}>
            Post it again with the same details. You only pick a new time.
          </T>
          <Button title="Post it again" icon="refresh" onPress={() => router.replace(`/request/new?like=${id}`)} />
          <Button title="Open the booking" kind="secondary" onPress={() => router.push(`/booking/${booking.id}`)} />
        </Card>
      ) : null}

      {booking && !lost ? (
        <Pressable
          onPress={() => router.push(`/booking/${booking.id}`)}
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
              <Ionicons name={asked ? 'hourglass-outline' : nobodyNear ? 'search-outline' : 'megaphone-outline'} size={28} color={colors.primary} />
              <T v="h3" center>
                {asked ? `Waiting for ${asked} to answer` : nobodyNear ? 'No carer near you matches yet' : 'Your alert is out'}
              </T>
              <T v="small" center style={{ maxWidth: 420 }}>
                {asked
                  ? req.auto_book
                    ? `If they say yes at ${rateText(req.budget_amount, req.budget_unit)}, it is booked and you get an alert.`
                    : 'We sent your request only to them. You will get a notification when they reply.'
                  : nobodyNear
                    ? 'Your request stays open, and carers who join or become free can still offer. To reach more of them, edit it to allow any gender, language or qualification.'
                    : 'Checked carers near you who match can see it. You get an alert as soon as one offers to help.'}
              </T>
              {asked || nobodyNear ? (
                <View style={{ alignItems: 'center', marginTop: 4 }}>
                  {asked ? (
                    <Button title="Ask other carers too" kind="soft" size="sm" full={false} icon="people-outline" onPress={askOthers} loading={opening} />
                  ) : (
                    <Button title="See all carers" kind="soft" size="sm" full={false} icon="people-outline" onPress={() => router.push('/carers')} />
                  )}
                </View>
              ) : null}
            </View>
          </Group>
        )
      ) : null}

      {st === 'expired' || st === 'cancelled' ? (
        <View style={{ gap: 12 }}>
          <Banner tone="grey" icon="time-outline" title={st === 'expired' ? 'This request has ended' : 'You cancelled this request'} body="Post it again with the same details. You only pick a new time." />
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
  const price = priceOf(r, req);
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
        <T v="small" style={{ flex: 1 }}>
          {price.label}
        </T>
        <T v="h3" num color={colors.primary} style={{ flexShrink: 0 }}>
          {price.text}
        </T>
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Button title="Profile" kind="secondary" size="md" onPress={() => router.push(`/carer/${r.provider_id}`)} accessibilityLabel={`View ${r.full_name}'s profile`} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Choose" size="md" icon="checkmark" onPress={onChoose} loading={busy} disabled={disabled} accessibilityLabel={`Choose ${r.full_name}, ${price.text}`} />
        </View>
      </Row>
    </View>
  );
}
