import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { BookAgainRow, BookingRow, CarerRow, NoCarerRow, RequestRow, ToConfirmRow, TypeTile } from '@/components/care-cards';
import type { Waiting } from '@/components/side-choice';
import { Button, Group, ListRow, notify, Row, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { effectiveStatus, openUntil, plural, PROVIDER_TYPES, whenText, type CareRequest, type MyBooking, type SearchProvider } from '@/lib/care';
import { setSaved } from '@/lib/favourites';
import { must } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { carersToBookAgain, orderActiveBookings, visitsWithoutCarer } from '@/lib/order';
import { findAnotherCarer } from '@/lib/repeat-care';
import { supabase } from '@/lib/supabase';
import { familyVisits, offersOf, saidNo } from '@/lib/visits';
import { colors } from '@/theme';

type Req = CareRequest & { responses: { status: string }[] };
export type CareData = {
  visits: MyBooking[];
  again: MyBooking[];
  /** The carer can't come and nobody else has been asked. */
  left: MyBooking[];
  /** Finished, waiting for the family's yes. */
  finished: MyBooking[];
  requests: Req[];
  /** Ended in the last days without a booking, and not posted again. */
  ended: Req[];
  carers: SearchProvider[];
};

const SHOW_ENDED = 3 * 86400000;

export async function loadCare(uid: string): Promise<CareData> {
  const [mine, r, c] = await Promise.all([
    familyVisits(uid),
    supabase
      .from('care_requests')
      .select('*, responses:request_responses(status)')
      .eq('seeker_id', uid)
      .eq('status', 'open')
      .order('created_at', { ascending: false }),
    supabase.rpc('search_providers', {}),
  ]);
  const asked = must(r) as Req[];
  /** Already asked again: a newer request or booking for the same kind of help. */
  const later = (x: { provider_type: string; created_at: string }) => [...asked, ...mine].some((y) => y.provider_type === x.provider_type && y.created_at > x.created_at);
  return {
    visits: orderActiveBookings(mine, 'family'),
    again: carersToBookAgain(mine).slice(0, 3),
    left: visitsWithoutCarer(mine).filter((x) => !asked.some((y) => y.provider_type === x.provider_type && y.created_at > x.created_at)),
    finished: mine.filter((x) => x.to_confirm),
    requests: asked.filter((x) => effectiveStatus(x) === 'open'),
    ended: asked.filter((x) => effectiveStatus(x) === 'expired' && Date.now() - new Date(openUntil(x)).getTime() < SHOW_ENDED && !later(x)),
    carers: (must(c) as SearchProvider[]).filter((x) => x.id !== uid).slice(0, 3),
  };
}

/** What a family on the doctors' side should know about this one. */
export function careWaiting(data?: CareData): Waiting {
  if (!data) return null;
  if (data.visits.some((v) => v.status === 'in_progress')) return { text: 'Visit in progress', now: true };
  const offers = data.requests.reduce((sum, r) => sum + offersOf(r), 0);
  if (offers) return { text: `Review ${plural(offers, 'offer')}`, now: true };
  if (data.left.length || data.finished.length || data.requests.some(saidNo)) return { text: 'Needs your decision', now: true };
  const next = data.visits.find((v) => v.status === 'confirmed');
  if (next) return { text: trf('Next: {0}', whenText(next.start_at)) };
  return data.requests.length ? { text: 'Waiting for offers' } : null;
}

/** Home, on the side of the care workers. */
export function CareSide({ data, setData }: { data: CareData; setData: (change: (d: CareData | undefined) => CareData | undefined) => void }) {
  const { profile, providerStatus, setMode } = useAuth();
  const [finding, setFinding] = useState<string | null>(null);

  const live = data.visits.filter((v) => v.status === 'in_progress');
  const next = data.visits.find((v) => v.status === 'confirmed');
  const toDecide = data.requests.filter((r) => offersOf(r) > 0 || saidNo(r));
  const waiting = data.requests.filter((r) => !toDecide.includes(r));
  const quiet = !data.visits.length && !data.requests.length;

  async function findAnother(b: MyBooking) {
    if (finding) return;
    setFinding(b.id);
    const problem = await findAnotherCarer(b);
    setFinding(null);
    if (problem) notify('Not sent', problem);
  }

  async function toggleSave(c: SearchProvider) {
    const save = !c.is_saved;
    setData((d) => d && { ...d, carers: d.carers.map((x) => (x.id === c.id ? { ...x, is_saved: save } : x)) });
    const problem = await setSaved(profile!.id, c.id, save);
    if (problem) {
      setData((d) => d && { ...d, carers: d.carers.map((x) => (x.id === c.id ? { ...x, is_saved: !save } : x)) });
      if (problem !== 'busy') notify(save ? 'Not saved' : 'Not removed', problem);
    }
  }

  return (
    <>
      {live.length ? (
        <Section title="Right now">
          <Group>
            {live.map((b) => (
              <BookingRow key={b.id} b={b} />
            ))}
          </Group>
        </Section>
      ) : null}

      {toDecide.length || data.left.length || data.finished.length || data.ended.length ? (
        <Section title="Needs your decision">
          <Group>
            {data.finished.map((b) => (
              <ToConfirmRow key={b.id} b={b} />
            ))}
            {data.left.map((b) => (
              <NoCarerRow key={b.id} b={b} onFind={() => findAnother(b)} busy={finding === b.id} />
            ))}
            {toDecide.map((r) => (
              <RequestRow key={r.id} r={r} responses={offersOf(r)} />
            ))}
            {data.ended.map((r) => (
              <RequestRow key={r.id} r={r} responses={0} />
            ))}
          </Group>
        </Section>
      ) : null}

      <View style={{ gap: 10 }}>
        <Button title="Post a care request" icon="add" onPress={() => router.push('/request/new')} />
        {quiet ? (
          <T v="small" center>
            Tell us who needs care and when. Verified carers near you get an alert, and you choose who comes.
          </T>
        ) : null}
      </View>

      {data.requests.length || data.visits.length ? (
        <AlertsPrompt text="We will tell you when a carer offers to help, when they arrive and when they message you." />
      ) : null}

      {next ? (
        <Section title="Next visit" action="All bookings" actionLabel="See all bookings" onAction={() => router.push('/bookings')}>
          <Group>
            <BookingRow b={next} lead="Next visit" />
          </Group>
        </Section>
      ) : null}

      {waiting.length ? (
        <Section title="Waiting for offers">
          <Group>
            {waiting.map((r) => (
              <RequestRow key={r.id} r={r} responses={0} />
            ))}
          </Group>
        </Section>
      ) : null}

      {data.again.length ? (
        <Section title="Carers you know">
          <Group inset={72}>
            {data.again.map((b) => (
              <BookAgainRow key={b.other_id} b={b} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title="What kind of help?">
        <Row gap={10} style={{ alignItems: 'stretch' }}>
          {PROVIDER_TYPES.map((t) => (
            <TypeTile key={t.value} type={t.value} onPress={() => router.push(`/request/new?type=${t.value}`)} />
          ))}
        </Row>
      </Section>

      {data.carers.length ? (
        <Section title="Checked carers" action="All carers" actionLabel="See all carers" onAction={() => router.push('/carers')}>
          <Group inset={80}>
            {data.carers.map((c) => (
              <CarerRow key={c.id} c={c} onToggleSave={() => toggleSave(c)} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Group>
        <View style={{ padding: 16, gap: 6 }}>
          <Row gap={8}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
            <T v="h3">How carers are checked</T>
          </Row>
          <T v="small">NIC and selfie match, Grama Niladhari certificate, qualifications and two references, before anyone can take a job.</T>
        </View>
        <EmergencyRow />
      </Group>

      {providerStatus === 'approved' ? (
        <View style={{ alignItems: 'flex-start' }}>
          <TextLink title="Switch to carer mode" onPress={() => setMode('carer')} />
        </View>
      ) : null}
    </>
  );
}

/** On both sides of Home. */
export function EmergencyRow() {
  return (
    <ListRow
      icon="call-outline"
      danger
      title="Medical emergency? Call 1990"
      subtitle="Suwa Seriya ambulance, free, 24 hours"
      accessibilityLabel="Medical emergency. Call 1990, Suwa Seriya ambulance"
      onPress={() => Linking.openURL('tel:1990')}
    />
  );
}
