import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Button, Card, EmptyState, IconButton, KeyValue, Loading, Pill, Row, Screen, Section, Stars, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  LANGUAGES,
  LEVEL_TEXT,
  SERVICE_ICONS,
  labelOf,
  rateText,
  serviceLabel,
  timeAgo,
  typeInfo,
  type ProviderReview,
  type SearchProvider,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/theme';

const BADGE_ICONS: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  'ID verified': 'id-card',
  'Police cleared': 'shield-checkmark',
  'First aid': 'medkit',
  Driver: 'car',
};

export default function CarerProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { data, setData } = useData<{ c: SearchProvider | null; reviews: ProviderReview[] }>(
    async () => {
      const [c, r] = await Promise.all([supabase.rpc('search_providers', { p_id: id }), supabase.rpc('provider_reviews', { p_provider: id })]);
      return { c: (must(c) as SearchProvider[])[0] ?? null, reviews: must(r) as ProviderReview[] };
    },
    [id]
  );

  if (!data) return <Loading />;
  const { c, reviews } = data;
  if (!c) {
    return (
      <Screen>
        <EmptyState icon="person-remove" title="This carer is not available" body="They may have paused their profile." />
      </Screen>
    );
  }
  const mine = c.id === profile?.id;

  async function toggleSave() {
    setData({ ...data!, c: { ...c!, is_saved: !c!.is_saved } });
    if (c!.is_saved) await supabase.from('favourites').delete().eq('user_id', profile!.id).eq('provider_id', c!.id);
    else await supabase.from('favourites').insert({ provider_id: c!.id });
  }

  const stars = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.stars === n).length }));

  return (
    <Screen
      footer={
        mine ? undefined : (
          <Row>
            <IconButton
              name={c.is_saved ? 'heart' : 'heart-outline'}
              color={c.is_saved ? colors.accent : colors.ink}
              label={c.is_saved ? 'Remove from saved' : 'Save carer'}
              onPress={toggleSave}
              size={52}
            />
            <View style={{ flex: 1 }}>
              <Button
                title={`Request ${c.full_name.split(' ')[0]}`}
                icon="paper-plane"
                onPress={() => router.push(`/request/new?carer=${c.id}&type=${c.types[0]}`)}
              />
            </View>
          </Row>
        )
      }>
      <Stack.Screen options={{ title: mine ? 'Your public profile' : '' }} />
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Avatar name={c.full_name} url={c.avatar_url} size={104} verified={c.badges.includes('ID verified')} />
        <T v="h1">{c.full_name}</T>
        <T v="small">{c.types.map((t) => typeInfo(t).title).join(' · ')}</T>
        <Row gap={8} wrap style={{ justifyContent: 'center' }}>
          {c.level !== 'any' ? <Pill text={LEVEL_TEXT[c.level]} tone="sage" icon="ribbon" /> : null}
          {c.available_now ? <Pill text="Available now" tone="ok" icon="ellipse" /> : <Pill text="Busy at the moment" tone="grey" />}
        </Row>
      </View>

      <Card style={{ flexDirection: 'row', paddingVertical: 14 }}>
        {[
          { v: c.rating_count ? Number(c.rating_avg).toFixed(1) : 'New', k: `${c.rating_count} reviews`, icon: 'star' as const, color: '#D99A00' },
          { v: String(c.years_experience), k: 'years exp.', icon: 'time' as const, color: colors.primary },
          { v: String(c.completed_jobs), k: 'jobs here', icon: 'checkmark-done' as const, color: colors.info },
        ].map((x, i) => (
          <View key={x.k} style={{ flex: 1, alignItems: 'center', gap: 2, borderLeftWidth: i ? 1 : 0, borderLeftColor: colors.line }}>
            <Row gap={4}>
              <Ionicons name={x.icon} size={16} color={x.color} />
              <T v="h2">{x.v}</T>
            </Row>
            <T v="caption">{x.k}</T>
          </View>
        ))}
      </Card>

      <Section title="Checks and qualifications">
        <Card style={{ gap: 10 }}>
          {c.badges.length ? (
            c.badges.map((b) => (
              <Row key={b} gap={10}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={BADGE_ICONS[b] ?? 'ribbon'} size={17} color={colors.primary} />
                </View>
                <T v="strong" style={{ flex: 1 }}>
                  {b}
                </T>
                <Ionicons name="checkmark-circle" size={20} color={colors.ok} />
              </Row>
            ))
          ) : (
            <T v="small">Identity checked by Lotus Link.</T>
          )}
          <T v="caption">Checked by the Lotus Link team against the original documents.</T>
        </Card>
      </Section>

      {c.bio ? (
        <Section title="About">
          <T color={colors.inkSoft}>{c.bio}</T>
        </Section>
      ) : null}

      <Section title="Can help with">
        <Row gap={8} wrap>
          {c.services.map((s) => (
            <Row key={s} gap={6} style={{ backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.line }}>
              <Ionicons name={SERVICE_ICONS[s] ?? 'checkmark'} size={15} color={colors.primary} />
              <T v="small" color={colors.ink}>
                {serviceLabel(s)}
              </T>
            </Row>
          ))}
        </Row>
      </Section>

      <Card>
        <KeyValue icon="location-outline" k="Area" v={`${c.town ? `${c.town}, ` : ''}${c.district}${c.distance_km != null ? ` · ${c.distance_km} km away` : ''}`} />
        <KeyValue icon="chatbubbles-outline" k="Speaks" v={c.languages.map((l) => labelOf(LANGUAGES, l)).join(', ')} />
        <KeyValue icon="person-outline" k="About" v={[c.gender === 'female' ? 'Female' : c.gender === 'male' ? 'Male' : null, c.age ? `${c.age} years old` : null].filter(Boolean).join(', ')} />
        <KeyValue icon="cash-outline" k="Usual rates" v={[c.rate_hour ? rateText(c.rate_hour, 'hour') : null, c.rate_day ? rateText(c.rate_day, 'day') : null].filter(Boolean).join('  ·  ') || 'Agree with the carer'} />
        <KeyValue icon="moon-outline" k="Can do" v={[c.overnight ? 'Overnight stays' : null, c.live_in ? 'Live-in' : null].filter(Boolean).join(', ') || 'Day visits'} />
      </Card>

      <Section title={`Reviews (${reviews.length})`}>
        {reviews.length ? (
          <>
            <Card style={{ gap: 6 }}>
              {stars.map((x) => (
                <Row key={x.n} gap={8}>
                  <T v="caption" style={{ width: 12 }}>
                    {x.n}
                  </T>
                  <Ionicons name="star" size={12} color="#D99A00" />
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line }}>
                    <View style={{ width: `${(x.count / reviews.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: '#D99A00' }} />
                  </View>
                  <T v="caption" style={{ width: 20, textAlign: 'right' }}>
                    {x.count}
                  </T>
                </Row>
              ))}
            </Card>
            {reviews.slice(0, 10).map((r, i) => (
              <Card key={i}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={8}>
                    <Avatar name={r.author} size={30} />
                    <T v="strong">{r.author}</T>
                  </Row>
                  <T v="caption">{timeAgo(r.created_at)}</T>
                </Row>
                <Stars value={r.stars} size={13} />
                {r.comment ? <T color={colors.inkSoft}>{r.comment}</T> : null}
              </Card>
            ))}
          </>
        ) : (
          <T v="small">No reviews yet. Families can rate after each finished visit.</T>
        )}
      </Section>
    </Screen>
  );
}
