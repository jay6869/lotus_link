import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { ServiceTags, returning } from '@/components/care-cards';
import { Safety } from '@/components/safety';
import { Avatar, Banner, Button, EmptyState, ErrorState, Figures, Group, IconButton, KeyValue, Loading, NameTitle, notify, Pill, Row, Screen, Section, Stars, T, useReveal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LANGUAGES, LEVEL_TEXT, firstName, labelOf, placeText, plural, rateText, timeAgo, typeInfo, type ProviderReview, type SearchProvider } from '@/lib/care';
import { setSaved } from '@/lib/favourites';
import { must, useData } from '@/lib/hooks';
import { usePharmacies } from '@/lib/pharmacy';
import { hasRepeatCare } from '@/lib/repeat-care';
import { PROFILE_REPORTS, reportListing } from '@/lib/safety';
import { supabase } from '@/lib/supabase';
import { tr, trf } from '@/lib/i18n';
import { colors } from '@/theme';

const BADGE_ICONS: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  'ID verified': 'id-card-outline',
  'Police cleared': 'shield-checkmark-outline',
  'First aid': 'medkit-outline',
  Driver: 'car-outline',
};

export default function CarerProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const avatar = useWindowDimensions().width < 360 ? 64 : 80;
  const { profile } = useAuth();
  const [allReviews, setAllReviews] = useState(false);
  // Reports about a profile came to the database together with pharmacies.
  const canReport = usePharmacies();
  const { scrollRef, at, reveal } = useReveal<'safety'>();
  const { data, setData, error, reload } = useData<{ c: SearchProvider | null; reviews: ProviderReview[]; busyCanAnswer: boolean }>(
    async () => {
      const [c, r, repeat] = await Promise.all([supabase.rpc('search_providers', { p_id: id }), supabase.rpc('provider_reviews', { p_provider: id }), hasRepeatCare()]);
      return { c: (must(c) as SearchProvider[])[0] ?? null, reviews: must(r) as ProviderReview[], busyCanAnswer: repeat };
    },
    [id]
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading carer" />;
  const { c, reviews } = data;
  if (!c) {
    return (
      <Screen>
        <Group>
          <EmptyState icon="person-remove-outline" title="This carer isn't available" body="They may have paused their profile. You can still post a request for other carers nearby." action="Find another carer" onAction={() => router.replace('/carers')} />
        </Group>
      </Screen>
    );
  }
  const mine = c.id === profile?.id;
  const name = firstName(c.full_name);
  // Before migration 5 a carer who is set to busy never sees a request, not even one sent only to them.
  const canAsk = c.available_now || data.busyCanAnswer;

  async function toggleSave() {
    const save = !c!.is_saved;
    setData((d) => (d?.c ? { ...d, c: { ...d.c, is_saved: save } } : d));
    const problem = await setSaved(profile!.id, c!.id, save);
    if (problem) {
      setData((d) => (d?.c ? { ...d, c: { ...d.c, is_saved: !save } } : d));
      if (problem !== 'busy') notify(save ? 'Not saved' : 'Not removed', problem);
    }
  }

  const stars = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.stars === n).length }));
  const details = [
    { icon: 'location-outline' as const, k: 'Area', v: `${placeText([c.town], c.district)}${c.distance_km != null ? ` · ${c.distance_km} km away` : ''}` },
    { icon: 'chatbubbles-outline' as const, k: 'Speaks', v: c.languages.map((l) => tr(labelOf(LANGUAGES, l))).join(', ') },
    { icon: 'person-outline' as const, k: 'About', v: [c.gender === 'female' ? tr('Female') : c.gender === 'male' ? tr('Male') : null, c.age ? trf('{0} years old', c.age) : null].filter(Boolean).join(', ') },
    { icon: 'cash-outline' as const, k: 'Usual rates', v: [c.rate_hour ? rateText(c.rate_hour, 'hour') : null, c.rate_day ? rateText(c.rate_day, 'day') : null].filter(Boolean).join('  ·  ') || 'Agree with the carer' },
    { icon: 'moon-outline' as const, k: 'Can do', v: [c.overnight ? 'Overnight stays' : null, c.live_in ? 'Live-in' : null].filter(Boolean).join(', ') || 'Day visits' },
  ].filter((x) => x.v);

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        mine ? undefined : (
          <Row gap={12}>
            <IconButton
              name="heart-outline"
              chosen={{ name: 'heart', color: colors.rose }}
              on={c.is_saved}
              bg={c.is_saved ? colors.roseSoft : colors.sunken}
              label={c.is_saved ? `Saved. Remove ${name} from saved` : `Save ${name}`}
              onPress={toggleSave}
              size={52}
            />
            <View style={{ flex: 1 }}>
              {c.my_last_booking ? (
                <Button title={`Book ${name} again`} icon="refresh" onPress={() => router.push(`/book-again/${c.my_last_booking}`)} />
              ) : (
                <Button title={`Request ${name}`} icon="paper-plane-outline" onPress={() => router.push(`/request/new?carer=${c.id}`)} disabled={!canAsk} accessibilityLabel={canAsk ? undefined : `Request ${name}. Not possible while they are busy`} />
              )}
            </View>
          </Row>
        )
      }>
      <Stack.Screen options={{ title: mine ? tr('Your public profile') : '' }} />
      {mine ? <Banner tone="info" title="This is how families see your profile" body="Change your name and photo in Profile, Edit. Change your services, prices and area in Profile, My carer details." /> : null}
      {!mine && !c.available_now ? (
        <Banner
          tone="grey"
          icon="moon-outline"
          title={`${name} is busy at the moment`}
          body={canAsk ? 'You can still ask. They get an alert and say if they can come.' : 'Save them and ask later, or post a request to other checked carers near you.'}
        />
      ) : null}

      <Row gap={16} style={{ alignItems: 'center' }}>
        <Avatar name={c.full_name} url={c.avatar_url} size={avatar} verified={c.badges.includes('ID verified')} />
        <View style={{ flex: 1, gap: 4 }}>
          <NameTitle beside={avatar + 16}>{c.full_name}</NameTitle>
          <T v="small">{c.types.map((t) => typeInfo(t).title).join(' · ')}</T>
        </View>
      </Row>
      <Row gap={8} wrap style={{ marginTop: -8 }}>
        {c.available_now ? <Pill text="Available now" tone="ok" icon="ellipse" /> : <Pill text="Busy at the moment" tone="grey" />}
        {c.level !== 'any' ? <Pill text={LEVEL_TEXT[c.level]} tone="sage" icon="ribbon-outline" /> : null}
      </Row>

      <Group style={{ padding: 16 }}>
        <Figures
          items={[
            {
              value: c.rating_count ? Number(c.rating_avg).toFixed(1) : 'New',
              label: c.rating_count ? plural(c.rating_count, 'review') : 'No reviews yet',
              accessibilityLabel: c.rating_count ? `Rated ${Number(c.rating_avg).toFixed(1)} out of 5 from ${plural(c.rating_count, 'review')}` : 'New carer, no reviews yet',
            },
            { value: String(c.years_experience), label: c.years_experience === 1 ? 'year of experience' : 'years of experience' },
            { value: String(c.completed_jobs), label: c.completed_jobs === 1 ? 'visit done here' : 'visits done here' },
          ]}
        />
      </Group>

      <Section title="Checks and qualifications">
        <Group>
          {c.badges.length ? (
            c.badges.map((b) => (
              <Row key={b} gap={12} style={{ paddingHorizontal: 16, minHeight: 52 }}>
                <Ionicons name={BADGE_ICONS[b] ?? 'ribbon-outline'} size={22} color={colors.inkSoft} />
                <T v="body" style={{ flex: 1 }}>
                  {b}
                </T>
                <Ionicons name="checkmark-circle" size={20} color={colors.ok} accessibilityLabel="Checked" />
              </Row>
            ))
          ) : (
            <View style={{ padding: 16 }}>
              <T v="body">Approved by the Lotus Link team.</T>
            </View>
          )}
        </Group>
        {c.repeat_families || c.late_cancels ? (
          <Group>
            {c.repeat_families ? (
              <View style={{ padding: 16 }}>
                <KeyValue icon="repeat-outline" k="Booked again" v={returning(c.repeat_families)} />
              </View>
            ) : null}
            {c.late_cancels ? (
              <View style={{ padding: 16 }}>
                <KeyValue icon="alert-circle-outline" k="Cancelled late" v={`${plural(c.late_cancels, 'time')} in the last 3 months, less than 12 hours before`} />
              </View>
            ) : null}
          </Group>
        ) : null}
        <T v="caption">Badges are added by the Lotus Link team after reviewing the carer’s documents.</T>
      </Section>

      {c.bio ? (
        <Section title="About">
          <T raw color={colors.inkSoft}>{c.bio}</T>
        </Section>
      ) : null}

      {c.services.length ? (
        <Section title="Can help with">
          <ServiceTags services={c.services} max={c.services.length} />
        </Section>
      ) : null}

      <Section title="Details">
        <Group>
          {details.map((d) => (
            <View key={d.k} style={{ padding: 16 }}>
              <KeyValue icon={d.icon} k={d.k} v={d.v} />
            </View>
          ))}
        </Group>
      </Section>

      <Section title={reviews.length ? `Reviews (${reviews.length})` : 'Reviews'}>
        {reviews.length ? (
          <Group>
            <View style={{ padding: 16, gap: 6 }} accessible accessibilityLabel={stars.map((x) => trf('{0} stars: {1}', x.n, x.count)).join(', ')}>
              {stars.map((x) => (
                <Row key={x.n} gap={8}>
                  <T v="caption" num style={{ width: 12 }}>
                    {x.n}
                  </T>
                  <Ionicons name="star" size={12} color={colors.star} />
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.sunken }}>
                    <View style={{ width: `${(x.count / reviews.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.star }} />
                  </View>
                  <T v="caption" num style={{ width: 24, textAlign: 'right' }}>
                    {x.count}
                  </T>
                </Row>
              ))}
            </View>
            {(allReviews ? reviews : reviews.slice(0, 5)).map((r, i) => (
              <View key={i} style={{ padding: 16, gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }} gap={8}>
                  <T v="strong" style={{ flex: 1 }}>
                    {r.author}
                  </T>
                  <T v="caption">{timeAgo(r.created_at)}</T>
                </Row>
                <Stars value={r.stars} size={13} />
                {r.comment ? <T raw color={colors.inkSoft}>{r.comment}</T> : null}
              </View>
            ))}
            {!allReviews && reviews.length > 5 ? (
              <View style={{ padding: 12 }}>
                <Button title="Show all reviews" kind="soft" size="md" onPress={() => setAllReviews(true)} />
              </View>
            ) : null}
          </Group>
        ) : (
          <T v="small">No reviews yet. Families can rate a carer after each finished visit.</T>
        )}
      </Section>

      {canReport && !mine ? (
        <View onLayout={at('safety')}>
          <Safety title="Report this profile" reasons={PROFILE_REPORTS} send={(reason) => reportListing('carer', c.id, reason)} onOpen={() => reveal('safety')} />
        </View>
      ) : null}
    </Screen>
  );
}
