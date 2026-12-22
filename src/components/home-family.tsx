import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { BellButton, BookAgainRow, BookingRow, CarerRow, NoCarerRow, RequestRow, TabHeader, TypeTile } from '@/components/care-cards';
import { Button, ErrorState, Group, ListRow, Loading, notify, Row, Screen, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PROVIDER_TYPES, effectiveStatus, firstName, greeting, type CareRequest, type MyBooking, type SearchProvider } from '@/lib/care';
import { setSaved } from '@/lib/favourites';
import { must, useData } from '@/lib/hooks';
import { carersToBookAgain, orderActiveBookings, visitsWithoutCarer } from '@/lib/order';
import { findAnotherCarer, topUpPlans, useRepeatCare } from '@/lib/repeat-care';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors } from '@/theme';

type Req = CareRequest & { responses: { count: number }[] };
type HomeData = { visits: MyBooking[]; again: MyBooking[]; left: MyBooking[]; requests: Req[]; carers: SearchProvider[] };

const offersOf = (r: Req) => r.responses?.[0]?.count ?? 0;

export function FamilyHome() {
  const { profile, providerStatus, setMode } = useAuth();
  const { alerts, messages } = useUnread();
  const uid = profile?.id ?? null;

  const { data, setData, error, refreshing, refresh, reload } = useData<HomeData>(
    async () => {
      const [b, r, c] = await Promise.all([
        supabase.rpc('my_bookings'),
        supabase
          .from('care_requests')
          .select('*, responses:request_responses(count)')
          .eq('seeker_id', uid)
          .eq('status', 'open')
          .order('created_at', { ascending: false }),
        supabase.rpc('search_providers', {}),
      ]);
      const mine = must(b) as MyBooking[];
      return {
        visits: orderActiveBookings(mine, 'family'),
        again: carersToBookAgain(mine).slice(0, 3),
        left: visitsWithoutCarer(mine),
        requests: (must(r) as Req[]).filter((x) => effectiveStatus(x) === 'open'),
        carers: (must(c) as SearchProvider[]).slice(0, 3),
      };
    },
    [uid],
    { live: uid, wait: !uid }
  );

  const [finding, setFinding] = useState<string | null>(null);
  const repeatCare = useRepeatCare();
  useEffect(() => {
    if (repeatCare) topUpPlans();
  }, [repeatCare]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const live = data.visits.filter((v) => v.status === 'in_progress');
  const next = data.visits.find((v) => v.status === 'confirmed');
  const withOffers = data.requests.filter((r) => offersOf(r) > 0);
  const waiting = data.requests.filter((r) => offersOf(r) === 0);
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
    <Screen tab refreshing={refreshing} onRefresh={refresh}>
      <TabHeader subtitle={greeting()} title={firstName(profile?.full_name ?? '')} right={<BellButton count={alerts + messages} onPress={() => router.push('/inbox')} />} />

      {live.length ? (
        <Section title="Visit in progress">
          <Group>
            {live.map((b) => (
              <BookingRow key={b.id} b={b} />
            ))}
          </Group>
        </Section>
      ) : null}

      {withOffers.length || data.left.length ? (
        <Section title="Needs your decision">
          <Group>
            {data.left.map((b) => (
              <NoCarerRow key={b.id} b={b} onFind={() => findAnother(b)} busy={finding === b.id} />
            ))}
            {withOffers.map((r) => (
              <RequestRow key={r.id} r={r} responses={offersOf(r)} />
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
        <Section title="Top-rated carers" action="All carers" actionLabel="See all carers" onAction={() => router.push('/carers')}>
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
        <ListRow
          icon="call-outline"
          danger
          title="Medical emergency? Call 1990"
          subtitle="Suwa Seriya ambulance, free, 24 hours"
          accessibilityLabel="Medical emergency. Call 1990, Suwa Seriya ambulance"
          onPress={() => Linking.openURL('tel:1990')}
        />
      </Group>

      {providerStatus === 'approved' ? (
        <View style={{ alignItems: 'flex-start' }}>
          <TextLink title="Switch to carer mode" onPress={() => setMode('carer')} />
        </View>
      ) : null}
    </Screen>
  );
}
