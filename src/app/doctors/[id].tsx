import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { languageNames, openDirections, withoutTitle } from '@/components/doctor-cards';
import { Press } from '@/components/motion';
import { Safety } from '@/components/safety';
import { Avatar, Button, EmptyState, ErrorState, Group, ListRow, Loading, NameTitle, Row, Screen, Section, Sign, T, useReveal } from '@/components/ui';
import { formatLkr, formatTime, placeText, plural } from '@/lib/care';
import { doctorSessions, searchDoctors, sessionText, specialtyLabel, type Doctor, type OpenSession, type Place } from '@/lib/doctors';
import { GONE } from '@/lib/errors';
import { useData } from '@/lib/hooks';
import { spoken, trf } from '@/lib/i18n';
import { usePharmacies } from '@/lib/pharmacy';
import { PROFILE_REPORTS, reportListing } from '@/lib/safety';
import { toFive, turnAt } from '@/lib/turn';
import { colors } from '@/theme';

/** Days shown before "More days". */
const FIRST = 6;

export default function DoctorPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [all, setAll] = useState(false);
  const canReport = usePharmacies();
  const { scrollRef, at, reveal } = useReveal<'safety'>();
  const { data, error, reload, refreshing, refresh } = useData<{ d: Doctor | null; sessions: OpenSession[]; now: number }>(async () => {
    const [found, sessions] = await Promise.all([searchDoctors({ p_id: id }), doctorSessions(id)]);
    return { d: found[0] ?? null, sessions, now: Date.now() };
  }, [id]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctor" />;
  const { d, sessions, now } = data;
  if (!d) return <ErrorState message={GONE} />;
  const shown = all ? sessions : sessions.slice(0, FIRST);

  return (
    <Screen keyboard scrollRef={scrollRef} refreshing={refreshing} onRefresh={refresh}>
      <Row gap={14}>
        <Avatar name={withoutTitle(d.full_name)} size={72} verified />
        <View style={{ flex: 1, gap: 2 }}>
          <NameTitle beside={86}>{d.full_name}</NameTitle>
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

      {d.places.length ? (
        <Section title="Where">
          <Group>
            {d.places.map((p) => (
              <PlaceRow key={p.id} p={p} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Group>
        <ListRow
          role="link"
          icon="shield-checkmark-outline"
          title={trf('SLMC number {0}', d.slmc_no)}
          subtitle="We looked it up in the Sri Lanka Medical Council register. You can check it there yourself."
          onPress={() => Linking.openURL('https://slmc.gov.lk/en/public/registers')}
        />
      </Group>

      {canReport ? (
        <View onLayout={at('safety')}>
          <Safety title="Report this profile" reasons={PROFILE_REPORTS} send={(reason) => reportListing('doctor', d.id, reason)} onOpen={() => reveal('safety')} />
        </View>
      ) : null}
    </Screen>
  );
}

function PlaceRow({ p }: { p: Place }) {
  const fee = p.fee != null ? trf('Doctor’s fee {0}', formatLkr(p.fee)) : null;
  return (
    <ListRow
      role="link"
      icon="navigate-outline"
      title={p.name}
      subtitle={[placeText([p.address], p.district ?? ''), fee].filter(Boolean).join(' · ')}
      accessibilityLabel={trf('Directions to {0}', p.name)}
      onPress={() => openDirections(p)}
    />
  );
}

/** One evening at the clinic, and the number you would get. */
function SessionRow({ s, now }: { s: OpenSession; now: number }) {
  const full = s.left < 1;
  const when = sessionText(s.queue.starts_at);
  const offer = full ? 'All numbers are taken' : trf('Number {0}, your turn about {1}', s.number, formatTime(new Date(toFive(turnAt(s.queue, now))).toISOString()));
  const late = s.queue.late_minutes && !s.queue.arrived_at ? trf('Running {0} minutes late', s.queue.late_minutes) : null;
  const words = (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="h3" num color={full ? colors.muted : undefined}>
        {when}
      </T>
      <T v="small" raw>
        {s.place.name}
      </T>
      <T v={full ? 'small' : 'smallStrong'} color={full ? colors.muted : colors.primary} num>
        {offer}
      </T>
      {late ? (
        <T v="small" color={colors.warn}>
          {late}
        </T>
      ) : null}
      {!full && s.left <= 5 ? <T v="small">{plural(s.left, 'number left', 'numbers left')}</T> : null}
    </View>
  );
  if (full) return <View style={st.row}>{words}</View>;
  return (
    <Press feel="row" onPress={() => router.push(`/doctors/book/${s.id}?doctor=${s.doctor_id}`)} accessibilityRole="button" accessibilityLabel={spoken([when, s.place.name, offer, late])} style={st.row}>
      {words}
      <Sign name="chevron-forward" size={18} color={colors.muted} />
    </Press>
  );
}

const st = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 } });
