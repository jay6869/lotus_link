import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { languageNames } from '@/components/doctor-cards';
import { Press } from '@/components/motion';
import { Avatar, Button, EmptyState, ErrorState, Group, ListRow, Loading, NameTitle, Row, Screen, Section, Sign, T } from '@/components/ui';
import { directionsUrl, formatDay, formatLkr, formatTime, placeText, plural } from '@/lib/care';
import { doctorSessions, readTurn, specialtyLabel, type Doctor, type DoctorSession } from '@/lib/doctors';
import { GONE } from '@/lib/errors';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const FIRST = 6;

export default function DoctorPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [all, setAll] = useState(false);
  const { data, error, reload, refreshing, refresh } = useData<{ d: Doctor | null; sessions: DoctorSession[]; now: number }>(async () => {
    const [d, sessions] = await Promise.all([supabase.rpc('search_doctors', { p_id: id }), doctorSessions(id)]);
    return { d: (must(d) as Doctor[])[0] ?? null, sessions, now: Date.now() };
  }, [id]);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctor" />;
  const { d, sessions, now } = data;
  if (!d) return <ErrorState message={GONE} />;
  const shown = all ? sessions : sessions.slice(0, FIRST);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Row gap={14}>
        <Avatar name={d.full_name.replace(/^Dr\.?\s+/i, '')} size={72} verified />
        <View style={{ flex: 1, gap: 2 }}>
          <NameTitle beside={72 + 14}>{d.full_name}</NameTitle>
          <T v="small">{specialtyLabel(d.specialty)}</T>
          {d.languages.length ? <T v="small">{trf('Speaks {0}', languageNames(d.languages))}</T> : null}
        </View>
      </Row>

      <Section title="Take a number">
        <Group>
          {shown.length ? (
            shown.map((s) => <SessionRow key={s.id} s={s} now={now} />)
          ) : (
            <EmptyState icon="calendar-outline" title="No open numbers now" body="New sessions show here as soon as the clinic adds them." />
          )}
        </Group>
        {shown.length < sessions.length ? <Button title="More days" kind="soft" size="md" onPress={() => setAll(true)} /> : null}
        <T v="small">Taking a number is free. You pay the doctor at the clinic, so there is nothing to get back if the doctor can’t come.</T>
      </Section>

      <Section title="Where">
        <Group>
          {d.places.map((p) => (
            <ListRow
              key={p.id}
              role="link"
              icon="navigate-outline"
              title={p.name}
              subtitle={[placeText([p.address], p.district ?? ''), p.fee != null ? trf('Doctor’s fee {0}', formatLkr(p.fee)) : null].filter(Boolean).join(' · ')}
              accessibilityLabel={trf('Directions to {0}', p.name)}
              onPress={() => Linking.openURL(directionsUrl(p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : [p.name, p.address, p.district].filter(Boolean).join(', ')))}
            />
          ))}
        </Group>
      </Section>

      <Group>
        <ListRow
          role="link"
          icon="shield-checkmark-outline"
          title={trf('SLMC number {0}', d.slmc_no)}
          subtitle="We looked it up in the Sri Lanka Medical Council register. You can check it there yourself, free."
          onPress={() => Linking.openURL('https://slmc.gov.lk/en/public/registers')}
        />
      </Group>
    </Screen>
  );
}

/** A session with what it would mean to take the next number: the number, and when the turn comes. */
function SessionRow({ s, now }: { s: DoctorSession; now: number }) {
  const full = s.left < 1;
  const t = readTurn({ status: 'booked', number: s.number, travel_minutes: 0, queue: s.queue, session_status: 'open' }, now);
  const late = s.queue.late_minutes && !s.queue.arrived_at ? trf('Running {0} minutes late', s.queue.late_minutes) : null;
  const title = `${formatDay(s.queue.starts_at)}, ${formatTime(s.queue.starts_at)}`;
  const line = full ? 'All numbers are taken' : trf('Number {0}, your turn about {1}', s.number, formatTime(t.turn));
  return (
    <Press
      feel="row"
      disabled={full}
      onPress={() => router.push(`/doctors/book/${s.id}?doctor=${s.doctor_id}`)}
      accessibilityRole="button"
      accessibilityState={{ disabled: full }}
      accessibilityLabel={[title, s.place.name, line, late].filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" num color={full ? colors.muted : undefined}>
          {title}
        </T>
        <T v="small" raw>
          {s.place.name}
        </T>
        <T v={full ? 'small' : 'smallStrong'} color={full ? colors.muted : colors.primary} num>
          {line}
        </T>
        {late ? (
          <T v="small" color={colors.warn}>
            {late}
          </T>
        ) : null}
        {!full && s.left <= 5 ? <T v="small">{plural(s.left, 'number left', 'numbers left')}</T> : null}
      </View>
      {full ? null : <Sign name="chevron-forward" size={18} color={colors.muted} />}
    </Press>
  );
}
