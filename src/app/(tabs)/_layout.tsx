import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { C, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon =
  (name: IconName) =>
  ({ color, size }: { color: unknown; size: number }) => (
    <Ionicons name={name} color={color as string} size={size} />
  );

export default function TabsLayout() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/sign-in" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.cream },
        headerTitleStyle: { color: C.dark },
        tabBarActiveTintColor: C.deepSage,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: { backgroundColor: C.card },
        sceneStyle: { backgroundColor: C.cream },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Find care', tabBarIcon: icon('heart-outline') }} />
      <Tabs.Screen name="work" options={{ title: 'Work', tabBarIcon: icon('briefcase-outline') }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings', tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}
