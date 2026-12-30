import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { AskThePharmacist, RoundIcon, wayTo } from '@/components/pharmacy-cards';
import { Safety } from '@/components/safety';
import { Banner, Button, ErrorState, Group, ListRow, Loading, NameTitle, Row, Screen, Section, T, useReveal } from '@/components/ui';
import { dateText, placeText } from '@/lib/care';
import { useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { HOUR_ROWS, openNow, pharmacy, spanText, type Pharmacy } from '@/lib/pharmacy';
import { showPhone } from '@/lib/phone';
import { PROFILE_REPORTS, reportListing } from '@/lib/safety';
import { colors } from '@/theme';

/** Where the National Medicines Regulatory Authority shows who has a licence. */
const NMRA = 'https://www.nmra.gov.lk/pages/pharmacy';

/** One checked pharmacy: when it is open, how to get there, and asking only this one. */
export default function PharmacyPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scrollRef, at, reveal } = useReveal<'safety'>();
  const { data, error, reload, refreshing, refresh } = useData<{ p: Pharmacy; now: number }>(async () => ({ p: await pharmacy(id), now: Date.now() }), [id]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading pharmacy" />;
  const { p, now } = data;
  const hours = openNow(p.hours, now);

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      refreshing={refreshing}
      onRefresh={refresh}
      footer={p.mine || p.paused ? undefined : <Button title="Ask this pharmacy" icon="bandage-outline" onPress={() => router.push(`/medicine/new?only=${p.id}`)} />}>
      <Row gap={14}>
        <RoundIcon name="storefront-outline" size={72} />
        <View style={{ flex: 1, gap: 2 }}>
          <NameTitle beside={86}>{p.name}</NameTitle>
          <T v="smallStrong" num raw color={hours.open ? colors.primary : colors.inkSoft}>
            {hours.text}
          </T>
        </View>
      </Row>

      {p.mine ? (
        <Banner tone="info" icon="storefront-outline" title="This is your pharmacy" body="So families see it." />
      ) : p.paused ? (
        <Banner tone="info" icon="pause-circle-outline" title="Takes no requests now" body="You can still call or go there." />
      ) : null}

      <Group>
        <ListRow role="link" icon="navigate-outline" title="Directions" subtitle={placeText([p.address], p.district)} accessibilityLabel={trf('Directions to {0}', p.name)} onPress={() => wayTo(p)} />
        <ListRow role="link" icon="call-outline" title="Call" subtitle={showPhone(p.phone)} accessibilityLabel={`Call ${p.name}`} onPress={() => Linking.openURL(`tel:${p.phone}`)} />
      </Group>

      <Section title="Opening hours">
        <Group>
          {HOUR_ROWS.map(({ key, label }) => (
            <Row key={key} gap={12} wrap style={{ paddingHorizontal: 16, paddingVertical: 12, minHeight: 48, justifyContent: 'space-between', alignItems: 'center' }}>
              <T>{label}</T>
              <T v="small" num raw color={colors.inkSoft}>
                {spanText(p.hours[key])}
              </T>
            </Row>
          ))}
        </Group>
      </Section>

      <Group>
        <ListRow
          role="link"
          icon="shield-checkmark-outline"
          title={trf('Pharmacy licence {0}', p.licence_no)}
          subtitle={
            p.checked_at
              ? trf('Our team compared it with the list of the National Medicines Regulatory Authority on {0}. You can check it there yourself.', dateText(p.checked_at.slice(0, 10)))
              : 'Our team compared it with the list of the National Medicines Regulatory Authority. You can check it there yourself.'
          }
          onPress={() => Linking.openURL(NMRA)}
        />
        <AskThePharmacist />
      </Group>

      {p.mine ? null : (
        <View onLayout={at('safety')}>
          <Safety title="Report this pharmacy" reasons={PROFILE_REPORTS} send={(reason) => reportListing('pharmacy', p.id, reason)} onOpen={() => reveal('safety')} />
        </View>
      )}
    </Screen>
  );
}
