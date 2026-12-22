import { router } from 'expo-router';

import { EmptyState, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Any address the app doesn't know: an old link, or one typed with a mistake. */
export default function NotFound() {
  const { session } = useAuth();
  return (
    <Screen>
      <EmptyState
        icon="compass-outline"
        title="This page isn't here"
        body="The link may be old, or it was typed with a mistake."
        action={session ? 'Go to Home' : 'Go to sign in'}
        onAction={() => router.replace(session ? '/(tabs)' : '/sign-in')}
      />
    </Screen>
  );
}
