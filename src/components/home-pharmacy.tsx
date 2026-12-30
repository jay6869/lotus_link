import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { EmergencyRow } from '@/components/home-care';
import { AskThePharmacist, MedicineRow } from '@/components/pharmacy-cards';
import type { Waiting } from '@/components/side-choice';
import { Button, EmptyState, Group, ListRow, Row, Section, T } from '@/components/ui';
import { medicineNews, myMedicines, searchPharmacies, splitMedicines, tidyPrescriptions, type MedicineRequest } from '@/lib/pharmacy';
import { colors } from '@/theme';

export type PharmacyData = {
  /** Requests something still happens with, the ones that need the family first. */
  up: MedicineRequest[];
  /** Asked at least once before. */
  known: boolean;
  /** Checked pharmacies are listed. */
  any: boolean;
  /** When this was true. */
  now: number;
};

export async function loadPharmacies(): Promise<PharmacyData> {
  const [mine, listed] = await Promise.all([myMedicines(), searchPharmacies({ p_limit: 1 })]);
  const now = Date.now();
  tidyPrescriptions(mine, now);
  return { up: splitMedicines(mine, now).up, known: mine.length > 0, any: listed.length > 0, now };
}

/** What a family on another side should know about this one. */
export function pharmacyWaiting(data?: PharmacyData): Waiting {
  if (!data?.up.length) return null;
  const { short, now } = medicineNews(data.up[0], data.now);
  return { text: short, now };
}

/** Home, on the side of the pharmacies. */
export function PharmacySide({ data }: { data: PharmacyData }) {
  const { up, known, any, now } = data;
  return (
    <>
      {up.length ? (
        <Section title="Your medicines" action={up.length > 3 ? 'All bookings' : undefined} actionLabel="See all bookings" onAction={() => router.push('/bookings')}>
          <Group>
            {up.slice(0, 3).map((r) => (
              <MedicineRow key={r.id} r={r} now={now} />
            ))}
          </Group>
        </Section>
      ) : null}

      {any ? (
        <View style={{ gap: 10 }}>
          <Button title="Ask for medicines" icon="add" onPress={() => router.push('/medicine/new')} />
          <Button title="Find a pharmacy" kind="secondary" icon="search" onPress={() => router.push('/pharmacies')} />
          {known ? null : (
            <T v="small" center>
              Write down what you need. Checked pharmacies near you say what they have and what it costs, and you choose who keeps it for you.
            </T>
          )}
        </View>
      ) : (
        <Group>
          <EmptyState icon="storefront-outline" title="No pharmacies here yet" body="Pharmacies are added after we check their licence. Until then, call or visit a pharmacy near you." />
        </Group>
      )}

      {up.length ? <AlertsPrompt text="We tell you when a pharmacy answers and when your medicines are ready to collect." /> : null}

      <Group>
        <View style={{ padding: 16, gap: 6 }}>
          <Row gap={8}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
            <T v="h3">How pharmacies are checked</T>
          </Row>
          <T v="small">Our team compares the licence with the list of the National Medicines Regulatory Authority before a pharmacy can answer here.</T>
        </View>
        <AskThePharmacist />
        <ListRow icon="storefront-outline" title="For pharmacies: my counter" subtitle="Answer families nearby and keep their medicines ready" onPress={() => router.push('/counter')} />
        <EmergencyRow />
      </Group>
    </>
  );
}
