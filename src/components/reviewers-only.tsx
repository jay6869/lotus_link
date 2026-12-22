import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { GONE } from '@/lib/errors';
import { ErrorState, Loading } from './ui';

/** The review pages. Anyone else gets the same answer as for a wrong link, and nothing is loaded. */
export function ReviewersOnly({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  if (!profile) return <Loading />;
  return profile.is_admin ? children : <ErrorState message={GONE} />;
}
