import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { ApplicationStatusPanel } from '@/components/application-status';
import { AvailabilityRow, BellButton, BookingRow, JobRow, TabHeader } from '@/components/care-cards';
import { ErrorState, Figures, Group, ListRow, Loading, Screen, Section, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useAvailability } from '@/lib/availability';
import { firstName, formatLkr, greeting, plural, startPassed, type MyBooking, type NearbyRequest, type Provider, type ProviderDashboard } from '@/lib/care';
import { must, useData, useEvery } from '@/lib/hooks';
import { orderActiveBookings } from '@/lib/order';
import { topUpPlans, useRepeatCare } from '@/lib/repeat-care';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';

type Data = {
  provider: Provider | null;
  dash: ProviderDashboard | null;
  visits: MyBooking[];
  jobs: NearbyRequest[];
};

export function CarerHome() {
  const { profile, setMode } = useAuth();
  const { alerts, messages } = useUnread();
  const uid = profile?.id ?? null;

  const { data, error, refreshing, refresh, reload } = useData<Data>(
    async () => {
      const p = must(await supabase.from('providers').select('*').eq('id', uid).maybeSingle()) as Provider | null;
      if (p?.status !== 'approved') return { provider: p, dash: null, visits: [], jobs: [] };
      const [d, b, j] = await Promise.all([supabase.rpc('provider_dashboard'), supabase.rpc('my_bookings'), supabase.rpc('nearby_requests')]);
      const jobs = (must(j) as NearbyRequest[]).filter((x) => !startPassed(x));
      return {
        provider: p,
        dash: must(d) as ProviderDashboard,
        // my_bookings() sorts newest start first; Home needs "what is next".
        visits: orderActiveBookings(must(b) as MyBooking[], 'carer'),
        // Direct requests first, otherwise keep the server's order (urgent, then nearest).
        jobs: [...jobs].sort((a, c) => Number(c.is_direct) - Number(a.is_direct)),
      };
    },
    [uid],
    { live: uid, wait: !uid }
  );
  const p = data?.provider ?? null;
  const availability = useAvailability(p?.id ?? null, p?.available_now, reload);
  useEvery(p?.status === 'approved' ? 60000 : null, reload);

  const repeatCare = useRepeatCare();
  useEffect(() => {
    if (repeatCare) topUpPlans();
  }, [repeatCare]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const header = (
    <TabHeader
      subtitle={greeting()}
      title={firstName(profile?.full_name ?? '')}
      right={<BellButton count={alerts + messages} onPress={() => router.push('/inbox')} />}
    />
  );
  const switchToFamily = (
    <View style={{ alignItems: 'flex-start' }}>
      <TextLink title="Switch to family mode" onPress={() => setMode('family')} />
    </View>
  );

  if (!p || p.status !== 'approved') {
    return (
      <Screen tab refreshing={refreshing} onRefresh={refresh}>
        {header}
        <ApplicationStatusPanel p={p} />
        {switchToFamily}
      </Screen>
    );
  }

  const dash = data.dash!;
  const next = data.visits[0];
  const on = availability.value;

  const nextVisit = (
    <Section title="Next visit" action={data.visits.length ? 'All bookings' : undefined} actionLabel="See all bookings" onAction={() => router.push('/bookings')}>
      {next ? (
        <Group>
          <BookingRow b={next} lead="Next visit" />
        </Group>
      ) : (
        <T v="small">No visits booked yet. When a family chooses you, the visit shows here.</T>
      )}
    </Section>
  );

  const nearby = (
    <Section
      title={`Nearby requests${data.jobs.length ? ` (${data.jobs.length})` : ''}`}
      action={data.jobs.length ? 'All jobs' : undefined}
      actionLabel="See all nearby jobs"
      onAction={() => router.push('/work')}>
      {data.jobs.length ? (
        <Group>
          {data.jobs.slice(0, 2).map((j) => (
            <JobRow key={j.id} j={j} />
          ))}
        </Group>
      ) : (
        <T v="small">{on ? 'No open requests near you right now. We will alert you when a family nearby posts one.' : 'Turn on availability to receive nearby requests.'}</T>
      )}
    </Section>
  );

  return (
    <Screen tab refreshing={refreshing} onRefresh={refresh}>
      {header}

      <AvailabilityRow a={availability} />

      <AlertsPrompt text="We tell you when a family nearby needs help, chooses you or messages you, even when Lotus Link is closed." />

      {next ? nextVisit : null}
      {nearby}
      {next ? null : nextVisit}

      <Section title="Your activity">
        <Group>
          <View style={{ padding: 16 }}>
            <Figures
              items={[
                { value: formatLkr(dash.earned_month) || 'Rs. 0', label: 'This month', accessibilityLabel: `${formatLkr(dash.earned_month) || 'Rs. 0'} earned this month` },
                { value: String(dash.completed_jobs), label: dash.completed_jobs === 1 ? 'Job done' : 'Jobs done' },
                {
                  value: p.rating_count ? Number(p.rating_avg).toFixed(1) : 'New',
                  label: p.rating_count ? plural(p.rating_count, 'review') : 'No ratings yet',
                  accessibilityLabel: p.rating_count ? `Rated ${Number(p.rating_avg).toFixed(1)} from ${plural(p.rating_count, 'review')}` : 'No ratings yet',
                },
              ]}
            />
          </View>
          <View style={{ padding: 16 }}>
            <T v="small">
              {formatLkr(dash.earned_total) || 'Rs. 0'} earned in total from {plural(dash.completed_jobs, 'finished job')}. Families pay you directly, in cash or by bank
              transfer; Lotus Link does not hold your money.
            </T>
          </View>
          <ListRow icon="document-text-outline" title="My work record" subtitle="Visits and earnings by month, to keep or share" onPress={() => router.push('/record')} />
        </Group>
        {switchToFamily}
      </Section>
    </Screen>
  );
}
