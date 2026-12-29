import { router } from 'expo-router';

import { TabHeader } from '@/components/care-cards';
import { EmptyState, Group, Screen } from '@/components/ui';

/**
 * What the homepage's "Find a doctor" and "I'm a doctor" open while the database has no doctor side yet
 * (migration 10). Everything else about doctors stays hidden until then.
 */
export function DoctorsSoon({ clinic }: { clinic?: boolean }) {
  if (clinic) {
    return (
      <Screen>
        <Group>
          <EmptyState icon="business-outline" title="Clinics open here soon" body="Soon you can give out numbers and run the line from your phone." action="Go to Home" onAction={() => router.replace('/(tabs)')} />
        </Group>
      </Screen>
    );
  }
  return (
    <Screen tab>
      <TabHeader title="Find a doctor" subtitle="Take a number and wait at home" />
      <Group>
        <EmptyState icon="medkit-outline" title="Doctors are coming soon" body="Care workers are here already." action="Go to Home" onAction={() => router.navigate('/')} />
      </Group>
    </Screen>
  );
}
