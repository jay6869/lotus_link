import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { Lotus } from '@/components/lotus';
import { Press } from '@/components/motion';
import { Avatar, Group, ListRow, Pill, Row, Sign, T } from '@/components/ui';
import { directionsUrl, formatLkr, labelOf, LANGUAGES, plural, whenText } from '@/lib/care';
import { escortState, nextText, readTurn, SPECIALTIES, specialtyLabel, useDoctors, VISIT_TEXT, VISIT_TONE, type Doctor, type DoctorVisit, type Place, type Specialty } from '@/lib/doctors';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { openness } from '@/lib/turn';
import { colors, radius, shadow } from '@/theme';

/** The lotus opens as the line in front gets shorter, and is a flower when it is your turn. */
export function TurnFlower({ ahead, number, open, size = 168 }: { ahead: number; number: number; open?: boolean; size?: number }) {
  return (
    <View style={{ alignSelf: 'center' }}>
      <Lotus open={open ? 1 : openness(ahead, number)} size={size} archFrom={0} track />
    </View>
  );
}

export const languageNames = (list: string[]) =>
  list
    .map((x) => tr(labelOf(LANGUAGES, x)))
    .filter(Boolean)
    .join(', ');

/** A number at a doctor. While it is still to come, the first line is what to do now: "Leave home at 6:05 PM". */
export function VisitRow({ v, now }: { v: DoctorVisit; now: number }) {
  const turn = readTurn(v, now);
  const over = turn.phase === 'seen' || turn.phase === 'cancelled' || turn.phase === 'over';
  const title = over ? whenText(v.queue.starts_at) : turn.title;
  const who = trf('{0} · number {1}', v.patient_label, v.number);
  const along = over
    ? null
    : {
        none: null,
        looking: v.escort?.offers ? `Review ${plural(v.escort.offers, 'offer')}` : 'Looking for someone to go along',
        booked: v.escort?.carer_name ? trf('{0} goes along', v.escort.carer_name) : null,
        done: null,
      }[escortState(v)];
  const label = [title, who, v.doctor_name, v.place.name, tr(along ?? undefined)].filter(Boolean).join(', ');
  return (
    <Press feel="row" onPress={() => router.push(`/visit/${v.id}`)} accessibilityRole="button" accessibilityLabel={label} style={s.visit}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
        <T v="h3" num color={turn.phase === 'leave' || turn.phase === 'inside' ? colors.primary : undefined} style={{ flex: 1 }}>
          {title}
        </T>
        {over ? (
          <Pill text={v.status === 'cancelled' ? 'Cancelled' : v.note ? 'Notes saved' : v.status === 'missed' ? 'Not seen' : 'Finished'} tone="grey" />
        ) : v.status === 'booked' ? null : (
          <Pill text={VISIT_TEXT[v.status]} tone={VISIT_TONE[v.status]} />
        )}
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="small" color={colors.ink} num>
            {who}
          </T>
          <T v="small" raw>
            {v.doctor_name}
            {' · '}
            {v.place.name}
          </T>
          {along ? (
            <T v="smallStrong" color={colors.primary}>
              {along}
            </T>
          ) : null}
        </View>
        <Sign name="chevron-forward" size={18} color={colors.muted} />
      </Row>
    </Press>
  );
}

/** A doctor in a list: who, where, the next free time and the fee. No stars: doctors are not rated here. */
export function DoctorRow({ d }: { d: Doctor }) {
  const fees = d.places.map((p) => p.fee).filter((x): x is number => x != null);
  const least = Math.min(...fees);
  const fee = fees.length ? (fees.some((x) => x > least) ? trf('From {0}', formatLkr(least)) : formatLkr(least)) : null;
  const next = d.next_at ? nextText(d.next_at) : 'No open numbers now';
  const where = [...new Set(d.places.map((p) => p.name))].join(' · ');
  const label = [d.full_name, tr(specialtyLabel(d.specialty)), tr(next), where, fee].filter(Boolean).join(', ');
  return (
    <Press feel="row" onPress={() => router.push(`/doctors/${d.id}`)} accessibilityRole="button" accessibilityLabel={label} style={s.doctor}>
      <Avatar name={withoutTitle(d.full_name)} size={52} verified />
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={10} style={{ alignItems: 'baseline' }}>
          <T v="h3" raw style={{ flex: 1 }}>
            {d.full_name}
          </T>
          {fee ? (
            <T v="small" num>
              {fee}
            </T>
          ) : null}
        </Row>
        <T v="small">{specialtyLabel(d.specialty)}</T>
        {where ? (
          <T v="small" raw>
            {where}
          </T>
        ) : null}
        <T v="smallStrong" color={d.next_at ? colors.primary : colors.muted} num style={{ marginTop: 2 }}>
          {next}
        </T>
      </View>
    </Press>
  );
}

/** "Dr. Malini Sample" has the initials MS, not DM. */
export const withoutTitle = (name: string) => name.replace(/^Dr\.?\s+/i, '');

/** The map app, on the way to a clinic. */
export const openDirections = (p: Place) => Linking.openURL(directionsUrl(p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : [p.name, p.address, p.district].filter(Boolean).join(', ')));

/** The kinds of doctor families look for most. The list itself has all of them. */
const COMMON: Specialty[] = ['general', 'child', 'elders', 'heart', 'eye', 'teeth'];

export function SpecialtyTiles({ onPick }: { onPick: (v: Specialty) => void }) {
  const tiles = COMMON.map((v) => SPECIALTIES.find((x) => x.value === v)!);
  return (
    <View style={{ gap: 10 }}>
      {[tiles.slice(0, 3), tiles.slice(3)].map((line, i) => (
        <Row key={i} gap={10} style={{ alignItems: 'stretch' }}>
          {line.map((t) => (
            <Press key={t.value} feel="card" to={0.96} outer={{ flex: 1 }} onPress={() => onPick(t.value)} accessibilityRole="button" accessibilityLabel={tr(t.label)} style={s.tile}>
              <Ionicons name={t.icon} size={24} color={colors.primary} />
              <T v="smallStrong" center>
                {t.label}
              </T>
            </Press>
          ))}
        </Row>
      ))}
    </View>
  );
}

/** On a clinic visit's booking: the number itself, for the family and for the carer who goes along. */
export function LinkedDoctorVisit({ requestId, carer }: { requestId: string; carer: boolean }) {
  const doctors = useDoctors();
  const { data: visit } = useData(async () => (doctors ? (must(await supabase.rpc('visit_of_request', { p_request: requestId })) as string | null) : null), [doctors, requestId]);
  if (!visit) return null;
  return (
    <Group>
      <ListRow
        icon="medkit-outline"
        title="The doctor visit"
        subtitle={carer ? 'The number, what to ask, and where to write what the doctor said' : 'The live turn, what to ask, and what the doctor said'}
        onPress={() => router.push(`/visit/${visit}`)}
      />
    </Group>
  );
}

const s = StyleSheet.create({
  visit: { paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  doctor: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14, alignItems: 'flex-start' },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 6, paddingVertical: 14, minHeight: 84, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, backgroundColor: colors.surface, boxShadow: shadow.card },
});
