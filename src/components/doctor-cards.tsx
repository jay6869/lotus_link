import { router } from 'expo-router';
import { View } from 'react-native';

import { Lotus } from '@/components/lotus';
import { Press } from '@/components/motion';
import { Avatar, Group, ListRow, Pill, Row, Sign, T } from '@/components/ui';
import { formatLkr, LANGUAGES, labelOf, plural, whenText } from '@/lib/care';
import { escortState, readTurn, specialtyLabel, useDoctors, VISIT_TEXT, VISIT_TONE, type Doctor, type DoctorVisit } from '@/lib/doctors';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { openness } from '@/lib/turns';
import { colors } from '@/theme';

/** The lotus from the logo, opening a little with every person who goes in. Fully open: your turn. */
export function TurnFlower({ ahead, number, open, size = 168 }: { ahead: number; number: number; open?: boolean; size?: number }) {
  return (
    <View style={{ alignSelf: 'center' }}>
      <Lotus open={open ? 1 : openness(ahead, number)} size={size} archFrom={0} />
    </View>
  );
}

export const languageNames = (list: string[]) => list.map((l) => tr(labelOf(LANGUAGES, l))).filter(Boolean).join(', ');

/** One of my doctor visits. What to do comes first, then who and where. */
export function VisitRow({ v, now }: { v: DoctorVisit; now: number }) {
  const t = readTurn(v, now);
  const over = t.phase === 'seen' || t.phase === 'cancelled' || v.session_status !== 'open';
  const title = over ? whenText(v.queue.starts_at) : t.title;
  const urgent = !over && (t.phase === 'leave' || t.phase === 'inside');
  const who = trf('{0} · number {1}', v.patient_label, v.number);
  const help = { none: null, looking: v.escort?.offers ? `Review ${plural(v.escort.offers, 'offer')}` : 'Looking for someone to go along', booked: v.escort?.carer_name ? trf('{0} goes along', v.escort.carer_name) : null, done: null }[over ? 'none' : escortState(v)];
  return (
    <Press
      feel="row"
      onPress={() => router.push(`/visit/${v.id}`)}
      accessibilityRole="button"
      accessibilityLabel={[title, who, v.doctor_name, v.place.name, tr(help ?? undefined)].filter(Boolean).join(', ')}
      style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 4 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
        <T v="h3" num color={urgent ? colors.primary : undefined} style={{ flex: 1 }}>
          {title}
        </T>
        {over ? <Pill text={v.status === 'cancelled' ? 'Cancelled' : v.note ? 'Notes saved' : 'Finished'} tone="grey" /> : v.status === 'booked' ? null : <Pill text={VISIT_TEXT[v.status]} tone={VISIT_TONE[v.status]} />}
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="small" color={colors.ink} num>
            {who}
          </T>
          <T v="small" raw>
            {v.doctor_name} · {v.place.name}
          </T>
          {help ? (
            <T v="smallStrong" color={colors.primary}>
              {help}
            </T>
          ) : null}
        </View>
        <Sign name="chevron-forward" size={18} color={colors.muted} />
      </Row>
    </Press>
  );
}

/** A doctor in the list. No stars and no "best": the Medical Council does not allow it. */
export function DoctorRow({ d }: { d: Doctor }) {
  const fees = d.places.map((p) => p.fee).filter((f): f is number => f != null);
  const fee = fees.length ? formatLkr(Math.min(...fees)) : null;
  const next = d.next_at ? trf('Next: {0}', whenText(d.next_at)) : 'No open numbers now';
  const where = [...new Set(d.places.map((p) => p.name))].join(' · ');
  return (
    <Press
      feel="row"
      onPress={() => router.push(`/doctors/${d.id}`)}
      accessibilityRole="button"
      accessibilityLabel={[d.full_name, tr(specialtyLabel(d.specialty)), tr(next), where, fee].filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14, alignItems: 'flex-start' }}>
      <Avatar name={d.full_name.replace(/^Dr\.?\s+/i, '')} size={52} verified />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" raw>
          {d.full_name}
        </T>
        <T v="small">{specialtyLabel(d.specialty)}</T>
        {where ? (
          <T v="small" raw>
            {where}
          </T>
        ) : null}
        <Row gap={8} wrap style={{ justifyContent: 'space-between', marginTop: 2 }}>
          <T v="smallStrong" color={d.next_at ? colors.primary : colors.muted} num>
            {next}
          </T>
          {fee ? (
            <T v="small" num>
              {fee}
            </T>
          ) : null}
        </Row>
      </View>
    </Press>
  );
}

/** On a care booking: the way to the doctor visit it was made for. */
export function LinkedDoctorVisit({ requestId, carer }: { requestId: string; carer: boolean }) {
  const doctors = useDoctors();
  const { data } = useData<string | null>(async () => (doctors ? (must(await supabase.rpc('visit_of_request', { p_request: requestId })) as string | null) : null), [doctors, requestId]);
  if (!data) return null;
  return (
    <Group>
      <ListRow
        icon="medkit-outline"
        title="The doctor visit"
        subtitle={carer ? 'The number, what to ask, and where to write what the doctor said' : 'The live turn, what to ask, and what the doctor said'}
        onPress={() => router.push(`/visit/${data}`)}
      />
    </Group>
  );
}
