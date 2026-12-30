import { router } from 'expo-router';

import { TabHeader } from '@/components/care-cards';
import { EmptyState, Group, Screen } from '@/components/ui';

const home = () => router.replace('/(tabs)');

/**
 * What the homepage's "Find a pharmacy" and "I run a pharmacy" open while the database has no pharmacy side
 * yet (migration 12). Everything else about pharmacies stays hidden until then. `form`: a link to the list
 * of medicines, which is a page of its own and not a tab.
 */
export function PharmaciesSoon({ counter, form }: { counter?: boolean; form?: boolean }) {
  if (counter || form) {
    return (
      <Screen>
        <Group>
          {counter ? (
            <EmptyState icon="storefront-outline" title="Pharmacies open here soon" body="Soon you can answer families nearby who look for medicines." action="Go to Home" onAction={home} />
          ) : (
            <EmptyState icon="storefront-outline" title="Pharmacies are coming soon" body="Care workers are here already." action="Go to Home" onAction={home} />
          )}
        </Group>
      </Screen>
    );
  }
  return (
    <Screen tab>
      <TabHeader title="Pharmacies" subtitle="Ask who has your medicines" />
      <Group>
        <EmptyState icon="storefront-outline" title="Pharmacies are coming soon" body="Care workers are here already." action="Go to Home" onAction={() => router.navigate('/')} />
      </Group>
    </Screen>
  );
}
