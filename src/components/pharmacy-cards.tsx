import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { Press } from '@/components/motion';
import { Button, Group, ListRow, Pill, Row, Sign, T, type IconName } from '@/components/ui';
import { HIDDEN } from '@/lib/a11y';
import { directionsUrl, formatLkr, placeText, plural, timeAgo } from '@/lib/care';
import { tr, trf } from '@/lib/i18n';
import { showPhone } from '@/lib/phone';
import {
  amountText,
  COUNTER_ICON,
  COUNTER_TEXT,
  COUNTER_TONE,
  isGoingOn,
  medicineName,
  medicineNews,
  medicinesText,
  needText,
  openNow,
  type CounterItem,
  type Line,
  type Medicine,
  type MedicineRequest,
  type Pharmacy,
} from '@/lib/pharmacy';
import { colors } from '@/theme';

export function RoundIcon({ name, size = 48 }: { name: IconName; size?: number }) {
  return (
    <View {...HIDDEN} style={[s.round, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name={name} size={Math.round(size * 0.48)} color={colors.primary} />
    </View>
  );
}

/** "about 3 km", or nothing when we don't know from where. */
export const kmText = (km?: number | null) => (km == null ? null : trf('about {0} km', km));

/** The map app, on the way to a pharmacy. */
export const wayTo = (p: Pick<Pharmacy, 'lat' | 'lng'>) => Linking.openURL(directionsUrl({ lat: p.lat, lng: p.lng }));

/** A pharmacy in a list: where, and whether it is open. No stars and no paid places. */
export function PharmacyRow({ p, now }: { p: Pharmacy; now: number }) {
  const hours = openNow(p.hours, now);
  const where = placeText([p.address], p.district);
  const away = kmText(p.km);
  const label = [p.name, away, where, hours.text, p.paused ? tr('Takes no requests now') : null].filter(Boolean).join(', ');
  return (
    <Press feel="row" onPress={() => router.push(`/pharmacies/${p.id}`)} accessibilityRole="button" accessibilityLabel={label} style={s.pharmacy}>
      <RoundIcon name="storefront-outline" size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={10} style={{ alignItems: 'baseline' }}>
          <T v="h3" raw style={{ flex: 1 }}>
            {p.name}
          </T>
          {away ? (
            <T v="small" num raw>
              {away}
            </T>
          ) : null}
        </Row>
        <T v="small" raw>
          {where}
        </T>
        <T v="smallStrong" color={hours.open ? colors.primary : colors.muted} num raw style={{ marginTop: 2 }}>
          {hours.text}
        </T>
        {p.paused ? <T v="small">Takes no requests now</T> : null}
      </View>
    </Press>
  );
}

/** A family's request for medicines. The second line is what to do now, or how far it is. */
export function MedicineRow({ r, now }: { r: MedicineRequest; now: number }) {
  const news = medicineNews(r, now);
  const names = medicinesText(r.items);
  const over = !isGoingOn(r, now);
  const who = over || r.status === 'open' || news.text.includes(r.pharmacy_name ?? '\u0000') ? null : r.pharmacy_name;
  const label = [names, news.text, who, r.unread ? tr(plural(r.unread, 'unread message')) : null, timeAgo(r.created_at)].filter(Boolean).join(', ');
  return (
    <Press feel="row" onPress={() => router.push(`/medicine/${r.id}`)} accessibilityRole="button" accessibilityLabel={label} style={s.medicine}>
      <Row gap={12} style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T v="h3" raw style={{ flex: 1 }}>
          {names}
        </T>
        <T v="caption" num>
          {timeAgo(r.created_at)}
        </T>
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v={news.now ? 'smallStrong' : 'small'} color={news.now ? colors.primary : undefined} num raw>
            {news.text}
          </T>
          {who ? (
            <T v="small" raw>
              {who}
            </T>
          ) : null}
        </View>
        {r.unread ? <Pill text={plural(r.unread, 'unread message')} tone="pink" icon="chatbubble" /> : null}
        <Sign name="chevron-forward" size={18} color={colors.muted} />
      </Row>
    </Press>
  );
}

/** The medicines one under the other. With `lines`: what a pharmacy says about each of them. */
export function MedicineList({ items, lines }: { items: Medicine[]; lines?: Line[] | null }) {
  return (
    <View style={{ gap: 12 }}>
      {items.map((m, i) => {
        const line = lines?.[i];
        return (
          <Row key={i} gap={10} style={{ alignItems: 'flex-start' }}>
            {line ? <Ionicons {...HIDDEN} name={line.have ? 'checkmark-circle' : 'remove-circle-outline'} size={20} color={line.have ? colors.ok : colors.muted} style={{ marginTop: 2 }} /> : null}
            <View style={{ flex: 1, gap: 1 }}>
              <T v="strong" raw>
                {medicineName(m)}
              </T>
              <T v="small" num raw>
                {[amountText(m), line?.brand].filter(Boolean).join(' · ')}
              </T>
            </View>
            {line ? (
              <T v={line.have ? 'strong' : 'small'} num style={{ textAlign: 'right', maxWidth: '45%' }}>
                {!line.have ? 'Not there' : line.price != null ? formatLkr(line.price) : 'No price given'}
              </T>
            ) : null}
          </Row>
        );
      })}
    </View>
  );
}

/** What everything together costs, or that a price is missing. */
export function Total({ label, total }: { label: string; total: number | null }) {
  return total != null ? (
    <Row gap={12} style={{ alignItems: 'baseline' }}>
      <T v="strong" style={{ flex: 1 }}>
        {label}
      </T>
      <T v="h2" num>
        {formatLkr(total)}
      </T>
    </Row>
  ) : (
    <T v="small">The price is not complete. Ask before you go.</T>
  );
}

/** The other side of a request once a pharmacy was chosen: call, write, and for the family the way there. */
export function ContactCard({
  icon,
  name,
  lines,
  phone,
  chat,
  unread,
  way,
  onOpen,
}: {
  icon: IconName;
  name: string;
  lines: (string | null | undefined)[];
  phone: string | null;
  /** The address of the chat, while it is open. */
  chat: string | null;
  unread: number;
  way?: () => void;
  onOpen?: () => void;
}) {
  const head = (
    <Row gap={12} style={{ alignItems: 'flex-start' }}>
      <RoundIcon name={icon} size={48} />
      <View style={{ flex: 1, gap: 1 }}>
        <T v="h3" raw>
          {name}
        </T>
        {lines.map((l) =>
          l ? (
            <T key={l} v="small" num raw>
              {l}
            </T>
          ) : null
        )}
        {/* Also as a number, for someone on a computer. */}
        {phone ? (
          <T v="strong" num selectable>
            {showPhone(phone)}
          </T>
        ) : null}
      </View>
      {onOpen ? <Sign name="chevron-forward" size={18} color={colors.muted} style={{ alignSelf: 'center' }} /> : null}
    </Row>
  );
  const buttons = [
    phone ? <Button key="call" title="Call" icon="call-outline" kind="secondary" size="md" onPress={() => Linking.openURL(`tel:${phone}`)} accessibilityLabel={`Call ${name}`} /> : null,
    chat ? (
      <Button
        key="chat"
        title={unread ? `Chat (${unread})` : 'Chat'}
        icon="chatbubble-ellipses-outline"
        kind={unread ? 'primary' : 'secondary'}
        size="md"
        onPress={() => router.push(chat as Href)}
        accessibilityLabel={unread ? `Chat with ${name}, ${unread} unread` : `Chat with ${name}`}
      />
    ) : null,
    way ? <Button key="way" title="Directions" icon="navigate-outline" kind="secondary" size="md" onPress={way} accessibilityLabel={trf('Directions to {0}', name)} /> : null,
  ].filter((b) => b !== null);
  return (
    <Group>
      {onOpen ? (
        <Press feel="row" onPress={onOpen} accessibilityRole="button" accessibilityLabel={[name, ...lines].filter(Boolean).join(', ')} style={{ padding: 16 }}>
          {head}
        </Press>
      ) : (
        <View style={{ padding: 16 }}>{head}</View>
      )}
      {buttons.length ? (
        <Row gap={12} wrap style={{ padding: 16 }}>
          {buttons.map((b) => (
            <View key={b.key} style={{ flexGrow: 1, flexBasis: 130 }}>
              {b}
            </View>
          ))}
        </Row>
      ) : null}
    </Group>
  );
}

/** One request on a pharmacy's own page. */
export function CounterRow({ x }: { x: CounterItem }) {
  const names = x.items ? medicinesText(x.items) : tr(plural(x.count, 'medicine'));
  const facts = [
    x.family,
    // Who asked only this pharmacy may be anywhere.
    x.family ? null : x.only_one ? tr('Asked only you') : kmText(x.km),
    x.state === 'new' || x.state === 'reserved' ? tr(needText(x.need)) : null,
    x.has_rx ? tr('Has a prescription') : null,
  ].filter(Boolean);
  const label = [tr(COUNTER_TEXT[x.state]), names, ...facts, timeAgo(x.created_at)].join(', ');
  return (
    <Press feel="row" onPress={() => router.push(`/counter/${x.id}`)} accessibilityRole="button" accessibilityLabel={label} style={s.medicine}>
      <Row gap={12} style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T v="h3" raw style={{ flex: 1 }}>
          {names}
        </T>
        <T v="caption" num>
          {timeAgo(x.created_at)}
        </T>
      </Row>
      <Row gap={12}>
        <T v="small" num raw style={{ flex: 1 }}>
          {facts.join(' · ')}
        </T>
        <Sign name="chevron-forward" size={18} color={colors.muted} />
      </Row>
      <Row gap={8} wrap>
        <Pill text={COUNTER_TEXT[x.state]} tone={COUNTER_TONE[x.state]} icon={COUNTER_ICON[x.state]} />
        {x.unread ? <Pill text={plural(x.unread, 'unread message')} tone="pink" icon="chatbubble" /> : null}
      </Row>
    </Press>
  );
}

/** Medicines are never judged by the app: who prescribed them, or the pharmacist, answers what they are for. */
export function AskThePharmacist() {
  return (
    <ListRow
      icon="information-circle-outline"
      title="Questions about a medicine?"
      subtitle="Ask the doctor who prescribed it or the pharmacist. Lotus Link gives no medical advice."
    />
  );
}

const s = StyleSheet.create({
  pharmacy: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14, alignItems: 'flex-start' },
  medicine: { paddingHorizontal: 16, paddingVertical: 14, gap: 6 },
  round: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.8)' },
});
