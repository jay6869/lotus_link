import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BellButton, BookingCard, CarerTile, RequestCard, TabHeader, TypeTile } from '@/components/care-cards';
import { Button, Card, IconCircle, Loading, Row, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PROVIDER_TYPES, effectiveStatus, firstName, greeting, type CareRequest, type MyBooking, type SearchProvider } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors, radius } from '@/theme';

type HomeData = {
  bookings: MyBooking[];
  requests: (CareRequest & { responses: { count: number }[] })[];
  carers: SearchProvider[];
};

export function FamilyHome() {
  const { profile, providerStatus, setMode } = useAuth();
  const { alerts, messages } = useUnread();
  const uid = profile?.id ?? null;

  const { data, refreshing, refresh } = useData<HomeData>(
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
      return {
        bookings: (must(b) as MyBooking[]).filter((x) => x.role === 'family' && ['confirmed', 'in_progress'].includes(x.status)),
        requests: (must(r) as HomeData['requests']).filter((x) => effectiveStatus(x) === 'open'),
        carers: (must(c) as SearchProvider[]).slice(0, 8),
      };
    },
    [uid],
    { live: uid }
  );

  if (!data) return <Loading />;

  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      <TabHeader
        subtitle={greeting()}
        title={firstName(profile?.full_name ?? '')}
        right={<BellButton count={alerts + messages} onPress={() => router.push('/inbox')} />}
      />

      <LinearGradient colors={[colors.primary, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={{ gap: 6 }}>
          <T v="display" color={colors.white} style={{ fontSize: 24, lineHeight: 30 }}>
            Who needs care today?
          </T>
          <T v="small" color="#E4EBDD">
            Post a request and verified carers near you get an alert. Most families get an answer within an hour.
          </T>
        </View>
        <Pressable onPress={() => router.push('/request/new')} style={({ pressed }) => [s.heroBtn, pressed && { opacity: 0.9 }]} accessibilityRole="button">
          <Ionicons name="add-circle" size={22} color={colors.primaryDark} />
          <T v="strong" color={colors.primaryDark}>
            Post a care request
          </T>
        </Pressable>
      </LinearGradient>

      <Section title="What kind of help?">
        <Row gap={10} style={{ alignItems: 'stretch' }}>
          {PROVIDER_TYPES.map((t) => (
            <TypeTile key={t.value} type={t.value} onPress={() => router.push(`/request/new?type=${t.value}`)} />
          ))}
        </Row>
      </Section>

      {data.bookings.length ? (
        <Section title="Your bookings" action="See all" onAction={() => router.push('/bookings')}>
          {data.bookings.slice(0, 2).map((b) => (
            <BookingCard key={b.id} b={b} />
          ))}
        </Section>
      ) : null}

      {data.requests.length ? (
        <Section title="Open requests">
          {data.requests.map((r) => (
            <RequestCard key={r.id} r={r} responses={r.responses?.[0]?.count ?? 0} />
          ))}
        </Section>
      ) : null}

      <Section title="Top carers" action="See all" onAction={() => router.push('/carers')}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 16, paddingVertical: 4 }} style={{ marginHorizontal: -16, paddingLeft: 16 }}>
          {data.carers.map((c) => (
            <CarerTile key={c.id} c={c} />
          ))}
        </ScrollView>
      </Section>

      <Card tone="cream" style={{ borderWidth: 1, borderColor: colors.line }}>
        <Row gap={12}>
          <IconCircle name="shield-checkmark" bg={colors.primarySoft} />
          <View style={{ flex: 1 }}>
            <T v="h3">How we check carers</T>
            <T v="small">NIC and selfie match, Grama Niladhari certificate, qualifications and two references, before anyone can work.</T>
          </View>
        </Row>
      </Card>

      <Pressable onPress={() => Linking.openURL('tel:1990')} style={({ pressed }) => [s.sos, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <IconCircle name="call" size={40} bg={colors.danger} color={colors.white} />
        <View style={{ flex: 1 }}>
          <T v="strong" color={colors.danger}>
            Medical emergency?
          </T>
          <T v="small" color={colors.danger}>
            Call 1990 Suwa Seriya ambulance, free, 24 hours
          </T>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.danger} />
      </Pressable>

      {providerStatus === 'approved' ? (
        <Button title="Switch to carer mode" kind="secondary" icon="swap-horizontal" onPress={() => setMode('carer')} />
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: 20, gap: 18 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignSelf: 'flex-start',
  },
  sos: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: 14 },
});
