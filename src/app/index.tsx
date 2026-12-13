import { Redirect } from 'expo-router';

import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { welcomeSeen } from '@/lib/prefs';

export default function Index() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  if (session) return <Redirect href="/(tabs)" />;
  return <Redirect href={welcomeSeen() ? '/sign-in' : '/welcome'} />;
}
