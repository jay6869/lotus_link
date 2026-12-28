import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Press, Pulse } from '@/components/motion';
import {
  BOOKING_ICON,
  BOOKING_TEXT,
  BOOKING_TONE,
  LEVEL_TEXT,
  ageText,
  REQUEST_TEXT,
  REQUEST_TONE,
  durationText,
  effectiveStatus,
  firstName,
  formatDay,
  labelOf,
  openUntil,
  MOBILITY,
  GENDERS,
  plural,
  rateText,
  serviceLabel,
  serviceSummary,
  timeAgo,
  timeLeft,
  typeInfo,
  whenInside,
  whenText,
  type CareRequest,
  type MyBooking,
  type NearbyRequest,
  type ProviderType,
  type SearchProvider,
} from '@/lib/care';
import { colors, radius, space, shadow } from '@/theme';
import type { useAvailability } from '@/lib/availability';
import { tr, trf } from '@/lib/i18n';
import { saidNo } from '@/lib/visits';
import { Avatar, Button, fades, IconButton, NameTitle, Pill, Row, Sign, Stars, T, Toggle, UrgentLabel, type IconName } from './ui';

/** Title block for tab roots (they have no navigation header). */
export function TabHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.md}>
      <View style={{ flex: 1, gap: 2 }}>
        {subtitle ? <T v="small" color={colors.muted}>{subtitle}</T> : null}
        {/* With a greeting above it, the title is someone's name. */}
        {subtitle ? (
          <NameTitle beside={right ? 44 + space.md : 0}>{title}</NameTitle>
        ) : (
          <T v="title" header>
            {title}
          </T>
        )}
      </View>
      {right ? <Row gap={4}>{right}</Row> : null}
    </Row>
  );
}

export function BellButton({ count, onPress }: { count: number; onPress: () => void }) {
  return <IconButton name="notifications-outline" onPress={onPress} badge={count} label="Inbox" size={44} />;
}

/** Quiet flat tags for detail screens. */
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

export function MetaLine({ icon, text, color = colors.ink }: { icon: IconName; text: string; color?: string }) {
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={18} color={colors.muted} style={{ marginTop: 2 }} />
      <T v="body" color={color} style={{ flex: 1 }} num>
        {text}
      </T>
    </Row>
  );
}

function Chevron() {
  return <Sign name="chevron-forward" size={18} color={colors.muted} />;
}

/** A pressable row that lives inside a Group. */
function RowPress({ onPress, label, children, style }: { onPress: () => void; label: string; children: ReactNode; style?: object }) {
  return (
    <Press feel="row" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[st.row, style]}>
      {children}
    </Press>
  );
}

export function BookingStatus({ status }: { status: MyBooking['status'] }) {
  return <Pill text={BOOKING_TEXT[status]} tone={BOOKING_TONE[status]} icon={BOOKING_ICON[status]} />;
}

/** A visit, from either side: time first, then who, what, where. */
export function BookingRow({ b, lead }: { b: MyBooking; lead?: string }) {
  const t = typeInfo(b.provider_type);
  const live = b.status === 'in_progress';
  const ended = b.status === 'completed' || b.status === 'cancelled';
  const when = whenText(b.start_at);
  const place = b.setting === 'hospital' ? b.hospital_name ?? 'Hospital' : b.district;
  const what = b.role === 'carer' ? trf('{0} job · {1}', tr(t.title), tr(place)) : `${t.title} · ${place}`;
  const duration = durationText({ pattern: b.pattern, hours_per_day: b.hours_per_day ?? null, days: b.days, repeat_weekdays: ended ? null : b.repeat_weekdays, start_at: b.start_at });
  const label = [lead, live ? 'Visit in progress' : when, BOOKING_TEXT[b.status], b.other_name, what, duration, b.unread ? plural(b.unread, 'unread message') : null]
    .filter(Boolean)
    .join(', ');
  return (
    <RowPress onPress={() => router.push(`/booking/${b.id}`)} label={label} style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
        {live ? (
          <Row gap={6} style={{ flex: 1 }}>
            <Pulse>
              <Ionicons name="radio-button-on" size={16} color={colors.primary} />
            </Pulse>
            <T v="h3" color={colors.primary} style={{ flex: 1 }}>
              Visit in progress
            </T>
          </Row>
        ) : (
          <T v="h3" num style={{ flex: 1 }}>
            {when}
          </T>
        )}
        {live ? null : <BookingStatus status={b.status} />}
      </Row>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Avatar name={b.other_name} url={b.other_avatar} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong">{b.other_name}</T>
          <T v="small">{what}</T>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={8}>
            <T v="small" num>
              {live ? `Booked for ${whenInside(b.start_at)}` : duration}
            </T>
            {b.unread ? (
              <Row gap={4}>
                <Ionicons name="chatbubble" size={13} color={colors.primary} />
                <T v="smallStrong" color={colors.primary}>
                  {plural(b.unread, 'unread message')}
                </T>
              </Row>
            ) : null}
          </Row>
        </View>
        <View style={{ alignSelf: 'center' }}>
          <Chevron />
        </View>
      </Row>
    </RowPress>
  );
}

/** A visit the family still needs someone for, because the carer cancelled. */
export function NoCarerRow({ b, onFind, busy }: { b: MyBooking; onFind: () => void; busy: boolean }) {
  const name = firstName(b.other_name);
  return (
    <View style={[st.row, { gap: 10 }]}>
      <View style={{ gap: 2 }}>
        <T v="h3">{trf('{0} can’t come', name)}</T>
        <T v="small" num>
          {whenText(b.start_at)} · {typeInfo(b.provider_type).title}
        </T>
      </View>
      {/* Longer words in Sinhala and Tamil put Details on its own line. */}
      <Row gap={10} wrap>
        <View style={{ flexGrow: 100, flexShrink: 1 }}>
          <Button title="Find another carer" icon="people-outline" size="md" onPress={onFind} loading={busy} />
        </View>
        <View style={{ flexGrow: 1 }}>
          <Button title="Details" kind="secondary" size="md" onPress={() => router.push(`/booking/${b.id}`)} accessibilityLabel={`${name}, ${whenText(b.start_at)}. See the booking`} />
        </View>
      </Row>
    </View>
  );
}

/** A visit the carer marked finished. The family says whether that is right. */
export function ToConfirmRow({ b }: { b: MyBooking }) {
  const name = firstName(b.other_name);
  return (
    <View style={[st.row, { gap: 10 }]}>
      <View style={{ gap: 2 }}>
        <T v="h3">{trf('Did the visit by {0} finish?', name)}</T>
        <T v="small" num>
          {whenText(b.start_at)} · {typeInfo(b.provider_type).title}
        </T>
      </View>
      <Button title="Confirm and rate" kind="secondary" size="md" icon="checkmark-circle-outline" onPress={() => router.push(`/booking/${b.id}`)} accessibilityLabel={`Confirm the visit by ${name} and rate it`} />
    </View>
  );
}

/** A carer who has been here before, one tap from being asked again. */
export function BookAgainRow({ b }: { b: MyBooking }) {
  const name = firstName(b.other_name);
  return (
    <View style={[st.row, { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }]}>
      <Row gap={12} style={{ flexGrow: 100, flexShrink: 1, flexBasis: 165 }}>
        <Avatar name={b.other_name} url={b.other_avatar} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h3">{b.other_name}</T>
          <T v="small" num>
            {typeInfo(b.provider_type).title} · {formatDay(b.start_at)}
          </T>
        </View>
      </Row>
      <View style={{ flexGrow: 1 }}>
        <Button title="Book again" kind="soft" size="sm" onPress={() => router.push(`/book-again/${b.id}`)} accessibilityLabel={`Book ${name} again`} />
      </View>
    </View>
  );
}

/** One of the family's own requests, with the decision it needs. */
export function RequestRow({ r, responses }: { r: CareRequest; responses: number }) {
  const t = typeInfo(r.provider_type);
  const status = effectiveStatus(r);
  const title = r.patient_label ? trf('{0} for {1}', tr(t.title), r.patient_label) : t.title;
  const open = status === 'open';
  const decide = open && (responses > 0 || saidNo(r));
  const note = open
    ? responses > 0
      ? `Review ${plural(responses, 'offer')}`
      : saidNo(r)
        ? 'They can’t come. Ask other carers.'
        : `${r.target_provider_id ? 'Sent to one carer' : 'No offers yet'} · ${timeLeft(openUntil(r))}`
    : status === 'expired'
      ? 'Not booked in time. You can post it again.'
      : null;
  return (
    <RowPress onPress={() => router.push(`/request/${r.id}`)} label={[title, REQUEST_TEXT[status], whenText(r.start_at), durationText(r), note].filter(Boolean).join(', ')} style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
        <T v="h3" style={{ flex: 1 }}>
          {title}
        </T>
        <Pill text={REQUEST_TEXT[status]} tone={REQUEST_TONE[status]} />
      </Row>
      <T v="small" num>
        {whenText(r.start_at)} · {durationText(r)}
      </T>
      {note ? (
        <Row style={{ justifyContent: 'space-between' }} gap={8}>
          <T v={decide ? 'smallStrong' : 'small'} color={decide ? colors.primary : colors.muted} style={{ flex: 1 }}>
            {note}
          </T>
          <Chevron />
        </Row>
      ) : null}
    </RowPress>
  );
}

/** A care request in a carer's feed. Anonymous: never the patient's name or address. */
export function JobRow({ j }: { j: NearbyRequest }) {
  const t = typeInfo(j.provider_type);
  const urgent = j.urgency === 'asap';
  const offered = j.my_response === 'interested';
  const heading = j.setting === 'hospital' ? trf('{0} at {1}', tr(t.title), j.hospital_name ?? tr('a hospital')) : trf('{0} at home', tr(t.title));
  const person = [ageText(j.patient_age) || null, labelOf(GENDERS, j.patient_gender) || null, labelOf(MOBILITY, j.mobility) || null].filter(Boolean).join(' · ');
  const services = serviceSummary(j.services);
  const rate = j.budget_amount ? rateText(j.budget_amount, j.budget_unit) : 'Offer a rate';
  const asked = j.known_family ? trf('{0} wants you again', j.known_family) : 'Asked for you';
  const flags = [urgent ? 'Urgent' : null, j.is_direct ? asked : null, offered ? 'You offered' : null].filter(Boolean);
  const label = [...flags, heading, `${whenText(j.start_at)}, ${j.distance_km} km away`, j.repeat_weekdays?.length ? durationText(j) : null, person, services.full, rate, `posted ${timeAgo(j.created_at)}`].filter(Boolean).join(', ');
  return (
    <RowPress onPress={() => router.push(`/job/${j.id}`)} label={label} style={{ gap: 4 }}>
      {flags.length ? (
        <Row gap={12} wrap style={{ marginBottom: 2 }}>
          {urgent ? <UrgentLabel /> : null}
          {j.is_direct ? <Pill text={asked} tone="sage" icon="person" /> : null}
          {offered ? <Pill text="You offered" tone="grey" icon="checkmark" /> : null}
          <View style={{ flex: 1 }} />
          <T v="caption">{timeAgo(j.created_at)}</T>
        </Row>
      ) : null}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
        <T v="h3" style={{ flex: 1 }}>
          {heading}
        </T>
        {flags.length ? null : <T v="caption">{timeAgo(j.created_at)}</T>}
      </Row>
      <T v="small" color={colors.ink} num>
        {whenText(j.start_at)} · {j.distance_km} km
      </T>
      {j.repeat_weekdays?.length ? (
        <Row gap={6}>
          <Ionicons name="repeat" size={15} color={colors.primary} />
          <T v="smallStrong" color={colors.primary} style={{ flex: 1 }}>
            {durationText(j)}
          </T>
        </Row>
      ) : null}
      {person ? <T v="small">{person}</T> : null}
      {services.text ? <T v="small">{services.text}</T> : null}
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }} gap={8}>
        <T v="strong" color={j.budget_amount ? colors.ink : colors.primary} num style={{ flex: 1 }}>
          {rate}
        </T>
        <Chevron />
      </Row>
    </RowPress>
  );
}

/** "3 families came back": the reason to keep visits in the app, on the carer's side. */
export const returning = (n: number) => (n === 1 ? '1 family came back' : `${n} families came back`);

/** A carer in search results and saved lists. Save is its own control. */
export function CarerRow({ c, onToggleSave }: { c: SearchProvider; onToggleSave?: () => void }) {
  const verified = c.badges.includes('ID verified');
  const roles = c.types.map((t) => typeInfo(t).title).join(' · ');
  const where = c.distance_km != null ? `${c.distance_km} km away` : c.town || c.district;
  const rate = c.rate_day ? rateText(c.rate_day, 'day') : c.rate_hour ? rateText(c.rate_hour, 'hour') : 'Rate to agree';
  const level = c.level !== 'any' ? LEVEL_TEXT[c.level] : null;
  const label = [c.full_name, roles, c.available_now ? 'Available now' : 'Busy', c.rating_count ? `rated ${Number(c.rating_avg).toFixed(1)} from ${plural(c.rating_count, 'review')}` : 'new, no ratings yet', c.repeat_families ? returning(c.repeat_families) : null, where, level, rate].filter(Boolean).join(', ');
  return (
    <View>
      <RowPress onPress={() => router.push(`/carer/${c.id}`)} label={label} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingRight: onToggleSave ? 60 : 16 }}>
        <Avatar name={c.full_name} url={c.avatar_url} size={52} verified={verified} />
        <View style={{ flex: 1, gap: 3 }}>
          <T v="h3">{c.full_name}</T>
          <T v="small">{roles}</T>
          <Row gap={10} wrap>
            <Stars value={c.rating_avg} count={c.rating_count} size={14} />
            <T v="small" num>
              {where}
            </T>
          </Row>
          {c.repeat_families ? <T v="small">{returning(c.repeat_families)}</T> : null}
          <Row gap={8} wrap style={{ marginTop: 2 }}>
            {c.available_now ? <Pill text="Available" tone="ok" icon="ellipse" /> : <Pill text="Busy" tone="grey" />}
            {level ? <T v="caption">{level}</T> : null}
          </Row>
          {/* The heart is only at the top, so down here the price has the whole width. */}
          <T v="strong" num style={{ marginTop: 2, marginRight: onToggleSave ? -44 : 0 }}>
            {rate}
          </T>
        </View>
      </RowPress>
      {onToggleSave ? (
        <View style={{ position: 'absolute', top: 8, right: 8 }}>
          <IconButton
            name="heart-outline"
            color={colors.inkSoft}
            chosen={{ name: 'heart', color: colors.rose }}
            on={c.is_saved}
            label={c.is_saved ? `Remove ${c.full_name} from saved` : `Save ${c.full_name}`}
            onPress={onToggleSave}
          />
        </View>
      ) : null}
    </View>
  );
}

/** One of the three kinds of help, as a glass tile. Three sit side by side. */
export function TypeTile({ type, onPress }: { type: ProviderType; onPress: () => void }) {
  const t = typeInfo(type);
  return (
    <Press feel="card" to={0.96} outer={{ flex: 1 }} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${tr(t.title)}. ${tr(t.short)}`} style={st.tile}>
      <View style={st.disc}>
        <Ionicons name={`${t.icon}-outline` as IconName} size={24} color={colors.primary} />
      </View>
      <T v="smallStrong" center>
        {t.title}
      </T>
    </Press>
  );
}

const st = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 14 },
  tile: { flex: 1, alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 16, paddingBottom: 14, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, backgroundColor: colors.surface, boxShadow: shadow.card },
  disc: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.8)' },
  tag: { backgroundColor: colors.sunken, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
});

/** The one availability switch, shared by Home and Jobs (same store, same copy). */
export function AvailabilityRow({ a }: { a: ReturnType<typeof useAvailability> }) {
  const on = a.value;
  return (
    <View style={{ gap: 8 }}>
      <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: colors.rim, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: on ? colors.sageGlass : colors.surface }, fades]}>
        <Row gap={12}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{on ? 'Available for work' : 'Unavailable'}</T>
            <T v="small" color={colors.inkSoft}>
              {a.pending ? 'Saving…' : on ? 'You can receive nearby requests.' : 'Turn on to receive nearby requests.'}
            </T>
          </View>
          <Toggle value={on} onChange={a.set} label="Available for work" disabled={a.pending} />
        </Row>
      </View>
      {a.error ? (
        <Row gap={6} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} style={{ marginTop: 2 }} />
          <T v="small" color={colors.danger} style={{ flex: 1 }}>
            {a.error}
          </T>
        </Row>
      ) : null}
    </View>
  );
}
