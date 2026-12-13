import { router } from 'expo-router';
import { View } from 'react-native';

import { BellButton, BookingCard, JobCard, TabHeader } from '@/components/care-cards';
import { Banner, Button, Card, EmptyState, IconCircle, Loading, Row, Screen, Section, Stat, T, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_TEXT,
  firstName,
  formatLkr,
  greeting,
  type MyBooking,
  type NearbyRequest,
  type Provider,
  type ProviderDashboard,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors } from '@/theme';

type Data = {
  provider: Provider | null;
  dash: ProviderDashboard | null;
  upcoming: MyBooking[];
  jobs: NearbyRequest[];
};

export function CarerHome() {
  const { profile, setMode } = useAuth();
  const { alerts, messages } = useUnread();
  const uid = profile?.id ?? null;

  const { data, setData, refreshing, refresh } = useData<Data>(
    async () => {
      const p = must(await supabase.from('providers').select('*').eq('id', uid).maybeSingle()) as Provider | null;
      if (p?.status !== 'approved') return { provider: p, dash: null, upcoming: [], jobs: [] };
      const [d, b, j] = await Promise.all([supabase.rpc('provider_dashboard'), supabase.rpc('my_bookings'), supabase.rpc('nearby_requests')]);
      return {
        provider: p,
        dash: must(d) as ProviderDashboard,
        upcoming: (must(b) as MyBooking[]).filter((x) => x.role === 'carer' && ['confirmed', 'in_progress'].includes(x.status)),
        jobs: must(j) as NearbyRequest[],
      };
    },
    [uid],
    { live: uid }
  );

  if (!data) return <Loading />;
  const p = data.provider;

  async function setAvailable(v: boolean) {
    if (!p) return;
    setData({ ...data!, provider: { ...p, available_now: v } });
    await supabase.from('providers').update({ available_now: v }).eq('id', p.id);
    refresh();
  }

  const header = (
    <TabHeader
      subtitle={greeting()}
      title={firstName(profile?.full_name ?? '')}
      right={<BellButton count={alerts + messages} onPress={() => router.push('/inbox')} />}
    />
  );

  if (!p || p.status !== 'approved') {
    return (
      <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
        {header}
        <Card>
          <EmptyState
            icon="medkit"
            title={p ? APPLICATION_STATUS_TEXT[p.status] : 'Start working with Lotus Link'}
            body={
              p
                ? p.status === 'changes_requested'
                  ? p.review_note ?? 'The reviewer asked for a change. Open your application to fix it.'
                  : 'You can see jobs here once your application is approved. We usually check within 2 working days.'
                : 'Apply as a care worker, patient attendant or helper. It takes about 10 minutes with your NIC and certificates ready.'
            }
            action={p ? 'Open my application' : 'Apply now'}
            onAction={() => router.push('/provider/apply')}
          />
        </Card>
        <Button title="Switch to family mode" kind="secondary" icon="swap-horizontal" onPress={() => setMode('family')} />
      </Screen>
    );
  }

  const dash = data.dash!;
  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      {header}

      <Card tone={p.available_now ? 'sage' : 'cream'} style={{ borderWidth: 1, borderColor: p.available_now ? '#CFDCC6' : colors.line }}>
        <Row gap={12}>
          <IconCircle name={p.available_now ? 'radio' : 'moon'} bg={p.available_now ? colors.primary : colors.lineStrong} color={colors.white} />
          <View style={{ flex: 1 }}>
            <T v="h3">{p.available_now ? 'You are available' : 'You are off'}</T>
            <T v="small">{p.available_now ? 'Families near you can send you requests.' : 'Turn on to get new request alerts.'}</T>
          </View>
          <Toggle value={p.available_now} onChange={setAvailable} label="Available for new jobs" />
        </Row>
      </Card>

      <Row gap={10}>
        <Stat label="This month" value={formatLkr(dash.earned_month) || 'Rs. 0'} icon="wallet" tone="ok" />
        <Stat label="Jobs done" value={String(dash.completed_jobs)} icon="checkmark-done" tone="info" />
        <Stat label={`${p.rating_count} reviews`} value={p.rating_count ? Number(p.rating_avg).toFixed(1) : 'New'} icon="star" tone="warn" />
      </Row>

      <Section title="Your next jobs" action={data.upcoming.length ? 'See all' : undefined} onAction={() => router.push('/bookings')}>
        {data.upcoming.length ? (
          data.upcoming.slice(0, 2).map((b) => <BookingCard key={b.id} b={b} />)
        ) : (
          <Card>
            <T v="small">No bookings yet. Offer to help on a request below and the family will pick from the carers who offered.</T>
          </Card>
        )}
      </Section>

      <Section title={`Requests near you${data.jobs.length ? ` (${data.jobs.length})` : ''}`} action="See all" onAction={() => router.push('/work')}>
        {data.jobs.length ? (
          data.jobs.slice(0, 3).map((j) => <JobCard key={j.id} j={j} />)
        ) : (
          <Banner
            tone="info"
            title="No open requests near you right now"
            body={p.available_now ? 'We will send you an alert as soon as a family nearby posts one.' : 'Turn on availability to get alerts.'}
          />
        )}
      </Section>

      <Card tone="cream" style={{ borderWidth: 1, borderColor: colors.line }}>
        <Row gap={12}>
          <IconCircle name="wallet-outline" bg={colors.okSoft} color={colors.ok} />
          <View style={{ flex: 1 }}>
            <T v="h3">Earned so far</T>
            <T v="small">{formatLkr(dash.earned_total) || 'Rs. 0'} from {dash.completed_jobs} finished jobs. Families pay you directly for now.</T>
          </View>
        </Row>
      </Card>

      <Button title="Switch to family mode" kind="secondary" icon="swap-horizontal" onPress={() => setMode('family')} />
    </Screen>
  );
}
