import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  BOOKING_TEXT,
  BOOKING_TONE,
  LEVEL_TEXT,
  REQUEST_TEXT,
  REQUEST_TONE,
  durationText,
  effectiveStatus,
  formatDay,
  formatTime,
  labelOf,
  MOBILITY,
  rateText,
  serviceLabel,
  timeAgo,
  timeLeft,
  typeInfo,
  type CareRequest,
  type MyBooking,
  type NearbyRequest,
  type SearchProvider,
} from '@/lib/care';
import { colors, radius, shadow, space } from '@/theme';
import { Avatar, Card, IconButton, IconCircle, Pill, Row, Stars, T } from './ui';

/** Big title row for tab screens (they have no navigation header). */
export function TabHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingTop: 4 }}>
      <View style={{ flex: 1, gap: 2 }}>
        {subtitle ? <T v="caption">{subtitle}</T> : null}
        <T v="display" style={{ fontSize: 28, lineHeight: 34 }}>
          {title}
        </T>
      </View>
      {right ? <Row gap={10}>{right}</Row> : null}
    </Row>
  );
}

export function ServiceTags({ services, max = 3 }: { services: string[]; max?: number }) {
  const shown = services.slice(0, max);
  const more = services.length - shown.length;
  return (
    <Row gap={6} wrap>
      {shown.map((s) => (
        <View key={s} style={st.tag}>
          <T v="caption" color={colors.inkSoft}>
            {serviceLabel(s)}
          </T>
        </View>
      ))}
      {more > 0 ? <T v="caption">+{more} more</T> : null}
    </Row>
  );
}

/** Carer in search results, on home and in saved carers. */
export function CarerCard({ c, onToggleSave }: { c: SearchProvider; onToggleSave?: () => void }) {
  const verified = c.badges.includes('ID verified');
  const topBadge = c.badges.find((b) => b !== 'ID verified');
  return (
    <Card onPress={() => router.push(`/carer/${c.id}`)} style={{ gap: 12 }}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Avatar name={c.full_name} url={c.avatar_url} size={56} verified={verified} />
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3" lines={1} style={{ flex: 1 }}>
              {c.full_name}
            </T>
            {onToggleSave ? (
              <Pressable onPress={onToggleSave} hitSlop={10} accessibilityRole="button" accessibilityLabel={c.is_saved ? 'Remove from saved' : 'Save carer'}>
                <Ionicons name={c.is_saved ? 'heart' : 'heart-outline'} size={22} color={c.is_saved ? colors.accent : colors.muted} />
              </Pressable>
            ) : null}
          </Row>
          <T v="small" lines={1}>
            {c.types.map((t) => typeInfo(t).title).join(' · ')}
          </T>
          <Row gap={10} wrap>
            <Stars value={c.rating_avg} count={c.rating_count} size={13} />
            <Row gap={3}>
              <Ionicons name="location-outline" size={13} color={colors.muted} />
              <T v="caption">{c.distance_km != null ? `${c.distance_km} km` : c.town || c.district}</T>
            </Row>
            <Row gap={3}>
              <Ionicons name="time-outline" size={13} color={colors.muted} />
              <T v="caption">{c.years_experience} yrs</T>
            </Row>
          </Row>
        </View>
      </Row>
      <Row gap={6} wrap>
        {c.level !== 'any' ? <Pill text={LEVEL_TEXT[c.level]} tone="sage" icon="ribbon" /> : null}
        {topBadge && LEVEL_TEXT[c.level] !== topBadge ? <Pill text={topBadge} tone="info" /> : null}
        {c.badges.includes('Police cleared') && topBadge !== 'Police cleared' ? <Pill text="Police cleared" tone="info" icon="shield-checkmark" /> : null}
        {c.available_now ? <Pill text="Available" tone="ok" icon="ellipse" /> : <Pill text="Busy" tone="grey" />}
      </Row>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <ServiceTags services={c.services} max={2} />
        </View>
        <T v="strong" color={colors.primaryDark} lines={1} style={{ flexShrink: 0 }}>
          {c.rate_day ? rateText(c.rate_day, 'day') : rateText(c.rate_hour, 'hour')}
        </T>
      </Row>
    </Card>
  );
}

/** A compact carer tile for horizontal lists. */
export function CarerTile({ c }: { c: SearchProvider }) {
  return (
    <Pressable onPress={() => router.push(`/carer/${c.id}`)} style={({ pressed }) => [st.tile, shadow, pressed && { opacity: 0.9 }]}>
      <Avatar name={c.full_name} url={c.avatar_url} size={58} verified={c.badges.includes('ID verified')} />
      <T v="strong" lines={1} center>
        {c.full_name}
      </T>
      <T v="caption" lines={1} center>
        {typeInfo(c.types[0]).title}
      </T>
      <Stars value={c.rating_avg} count={c.rating_count} size={12} />
    </Pressable>
  );
}

/** One of the family's own requests. */
export function RequestCard({ r, responses }: { r: CareRequest; responses: number }) {
  const t = typeInfo(r.provider_type);
  const status = effectiveStatus(r);
  return (
    <Card onPress={() => router.push(`/request/${r.id}`)}>
      <Row gap={12}>
        <IconCircle name={t.icon} bg={t.tint[0]} color={t.tint[1]} />
        <View style={{ flex: 1 }}>
          <T v="h3" lines={1}>
            {t.title}
            {r.patient_label ? ` for ${r.patient_label}` : ''}
          </T>
          <T v="small" lines={1}>
            {formatDay(r.start_at)}, {formatTime(r.start_at)} · {durationText(r)}
          </T>
        </View>
        <Pill text={REQUEST_TEXT[status]} tone={REQUEST_TONE[status]} />
      </Row>
      {status === 'open' ? (
        <View style={[st.strip, { backgroundColor: responses ? colors.okSoft : colors.surfaceAlt }]}>
          <Ionicons name={responses ? 'hand-left' : 'hourglass-outline'} size={16} color={responses ? colors.ok : colors.muted} />
          <T v="small" color={responses ? colors.ok : colors.inkSoft} style={{ flex: 1 }}>
            {responses ? `${responses} ${responses === 1 ? 'carer has' : 'carers have'} offered to help. Tap to choose.` : `Alert sent to carers nearby · ${timeLeft(r.expires_at)}`}
          </T>
        </View>
      ) : null}
    </Card>
  );
}

/** A booking, from either side. */
export function BookingCard({ b }: { b: MyBooking }) {
  const t = typeInfo(b.provider_type);
  return (
    <Card onPress={() => router.push(`/booking/${b.id}`)}>
      <Row gap={12}>
        <Avatar name={b.other_name} url={b.other_avatar} size={48} />
        <View style={{ flex: 1 }}>
          <T v="h3" lines={1}>
            {b.other_name}
          </T>
          <T v="small" lines={1}>
            {b.role === 'carer' ? `${t.title} job` : t.title} · {b.setting === 'hospital' ? b.hospital_name ?? 'Hospital' : b.district}
          </T>
        </View>
        <Pill text={BOOKING_TEXT[b.status]} tone={BOOKING_TONE[b.status]} />
      </Row>
      <Row gap={14} style={st.metaRow}>
        <Row gap={5}>
          <Ionicons name="calendar-outline" size={15} color={colors.primary} />
          <T v="small" color={colors.ink}>
            {formatDay(b.start_at)}, {formatTime(b.start_at)}
          </T>
        </Row>
        <Row gap={5} style={{ flex: 1 }}>
          <Ionicons name="time-outline" size={15} color={colors.primary} />
          <T v="small" color={colors.ink} lines={1}>
            {durationText({ pattern: b.pattern, hours_per_day: null, days: b.days })}
          </T>
        </Row>
        {b.unread ? (
          <Row gap={4}>
            <Ionicons name="chatbubble" size={14} color={colors.accent} />
            <T v="caption" color={colors.accent}>
              {b.unread}
            </T>
          </Row>
        ) : null}
      </Row>
    </Card>
  );
}

/** A care request in a carer's job feed. Never shows the patient's name or address. */
export function JobCard({ j }: { j: NearbyRequest }) {
  const t = typeInfo(j.provider_type);
  const urgent = j.urgency === 'asap';
  return (
    <Card onPress={() => router.push(`/job/${j.id}`)} style={urgent || j.is_direct ? { borderWidth: 2, borderColor: j.is_direct ? colors.primary : colors.pink } : undefined}>
      <Row gap={6} wrap>
        {j.is_direct ? <Pill text="Asked for you" tone="sage" icon="star" /> : null}
        {urgent ? <Pill text="Urgent" tone="danger" icon="flash" /> : null}
        {j.my_response === 'interested' ? <Pill text="You offered" tone="ok" icon="checkmark" /> : null}
        <View style={{ flex: 1 }} />
        <T v="caption">{timeAgo(j.created_at)}</T>
      </Row>
      <Row gap={12}>
        <IconCircle name={t.icon} bg={t.tint[0]} color={t.tint[1]} />
        <View style={{ flex: 1 }}>
          <T v="h3" lines={1}>
            {t.title}
            {j.setting === 'hospital' ? ` at ${j.hospital_name ?? 'hospital'}` : ' at home'}
          </T>
          <T v="small" lines={1}>
            {[j.patient_age ? `${j.patient_age} yrs` : null, j.patient_gender, labelOf(MOBILITY, j.mobility)].filter(Boolean).join(' · ') || 'Household help'}
          </T>
        </View>
      </Row>
      <ServiceTags services={j.services} />
      <Row gap={14} style={st.metaRow}>
        <Row gap={5}>
          <Ionicons name="location-outline" size={15} color={colors.primary} />
          <T v="small" color={colors.ink}>
            {j.distance_km} km
          </T>
        </Row>
        <Row gap={5}>
          <Ionicons name="calendar-outline" size={15} color={colors.primary} />
          <T v="small" color={colors.ink}>
            {formatDay(j.start_at)} {formatTime(j.start_at)}
          </T>
        </Row>
        <View style={{ flex: 1 }} />
        <T v="strong" color={colors.primaryDark}>
          {j.budget_amount ? rateText(j.budget_amount, j.budget_unit) : 'Offer a rate'}
        </T>
      </Row>
    </Card>
  );
}

/** Big tappable tile for a type of care on the family home screen. */
export function TypeTile({ type, onPress }: { type: CareRequest['provider_type']; onPress: () => void }) {
  const t = typeInfo(type);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t.title} style={({ pressed }) => [st.typeTile, shadow, pressed && { opacity: 0.9 }]}>
      <IconCircle name={t.icon} size={46} bg={t.tint[0]} color={t.tint[1]} />
      <T v="strong" lines={2} style={{ fontSize: 14, lineHeight: 18 }}>
        {t.title}
      </T>
      <T v="caption" lines={2}>
        {t.short}
      </T>
    </Pressable>
  );
}

export function BellButton({ count, onPress }: { count: number; onPress: () => void }) {
  return <IconButton name="notifications-outline" onPress={onPress} badge={count} label="Notifications" />;
}

export function MetaLine({ icon, text, color = colors.inkSoft }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string; color?: string }) {
  return (
    <Row gap={6}>
      <Ionicons name={icon} size={15} color={colors.primary} />
      <T v="small" color={color} style={{ flex: 1 }}>
        {text}
      </T>
    </Row>
  );
}

const st = StyleSheet.create({
  tag: { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, borderColor: colors.line },
  tile: { width: 132, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, alignItems: 'center', gap: 4 },
  strip: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: radius.md, padding: 10 },
  metaRow: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 2 },
  typeTile: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: 6, minHeight: 138 },
});

