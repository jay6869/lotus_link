import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { DoctorRow, SpecialtyTiles, VisitRow } from '@/components/doctor-cards';
import { EmergencyRow } from '@/components/home-care';
import type { Waiting } from '@/components/side-choice';
import { Button, EmptyState, Group, ListRow, Row, Section, T } from '@/components/ui';
import { doctorVisits, readTurn, searchDoctors, splitVisits, type Doctor, type DoctorVisit } from '@/lib/doctors';
import { trf } from '@/lib/i18n';
import { colors } from '@/theme';

export type DoctorData = {
  /** Numbers still to come, the soonest first. */
  up: DoctorVisit[];
  doctors: Doctor[];
  /** When this was true: the time to leave is worked out from it. */
  now: number;
};

export async function loadDoctors(): Promise<DoctorData> {
  const [mine, doctors] = await Promise.all([doctorVisits(), searchDoctors({ p_limit: 3 })]);
  const now = Date.now();
  return { up: splitVisits(mine, now).up, doctors, now };
}

/** What a family on the carers' side should know about this one. */
export function doctorWaiting(data?: DoctorData): Waiting {
  if (!data?.up.length) return null;
  const turns = data.up.map((v) => readTurn(v, data.now));
  // Someone who has to go now comes before the one whose session starts first.
  const urgent = turns.find((t) => t.phase === 'inside' || t.phase === 'leave' || t.phase === 'missed' || t.phase === 'near');
  if (urgent) return { text: urgent.title, now: true };
  return turns[0].phase === 'later' ? { text: trf('Next: {0}', turns[0].title) } : { text: turns[0].title };
}

/** Home, on the side of the doctors. */
export function DoctorSide({ data }: { data: DoctorData }) {
  const { up, doctors, now } = data;
  const any = doctors.length > 0;
  return (
    <>
      {up.length ? (
        <Section title="Your numbers" action={up.length > 3 ? 'All bookings' : undefined} actionLabel="See all bookings" onAction={() => router.push('/bookings')}>
          <Group>
            {up.slice(0, 3).map((v) => (
              <VisitRow key={v.id} v={v} now={now} />
            ))}
          </Group>
        </Section>
      ) : null}

      <View style={{ gap: 10 }}>
        {any ? <Button title="Find a doctor" icon="search" onPress={() => router.push('/doctors')} /> : null}
        <Button title="I already have a number" kind={any ? 'secondary' : 'primary'} icon="add" onPress={() => router.push('/doctors/outside')} />
        {up.length ? null : (
          <T v="small" center>
            From any hospital, however you booked it. Get the leaving time, a carer to go along and the notes here.
          </T>
        )}
      </View>

      {up.length ? <AlertsPrompt text="We tell you when the doctor comes, when it runs late and when your turn is near." /> : null}

      {any ? (
        <>
          <Section title="What kind of doctor?">
            <SpecialtyTiles onPick={(v) => router.push(`/doctors?kind=${v}`)} />
          </Section>
          <Section title="Next free numbers" action="All doctors" actionLabel="See all doctors" onAction={() => router.push('/doctors')}>
            <Group inset={80}>
              {doctors.map((d) => (
                <DoctorRow key={d.id} d={d} />
              ))}
            </Group>
          </Section>
        </>
      ) : (
        <Group>
          <EmptyState icon="medkit-outline" title="No doctors here yet" body="Doctors are added after we check them. You can still add a number from any hospital." />
        </Group>
      )}

      <Group>
        <View style={{ padding: 16, gap: 6 }}>
          <Row gap={8}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
            <T v="h3">How doctors are checked</T>
          </Row>
          <T v="small">Our team looks up the SLMC number in the Sri Lanka Medical Council register before a doctor can give out numbers here.</T>
        </View>
        <ListRow icon="medkit-outline" title="For doctors: my clinic" subtitle="Give out numbers and run the line from a phone" onPress={() => router.push('/desk')} />
        <EmergencyRow />
      </Group>
    </>
  );
}
