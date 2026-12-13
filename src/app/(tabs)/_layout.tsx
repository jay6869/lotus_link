import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';

import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useUnread } from '@/lib/unread';
import { colors, fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const icon =
  (on: IconName, off: IconName) =>
  ({ color, focused }: { color: unknown; focused: boolean }) => <Ionicons name={focused ? on : off} color={color as string} size={23} />;

export default function TabsLayout() {
  const { session, profile, loading } = useAuth();
  const { alerts, messages } = useUnread();
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/sign-in" />;
  const carer = profile?.mode === 'carer';
  const inbox = alerts + messages;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primaryDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          height: Platform.OS === 'web' ? 64 : undefined,
          paddingTop: 6,
        },
        tabBarBadgeStyle: { backgroundColor: colors.accent, fontFamily: fonts.bold, fontSize: 10 },
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="carers" options={{ title: 'Carers', tabBarIcon: icon('people', 'people-outline'), href: carer ? null : undefined }} />
      <Tabs.Screen name="work" options={{ title: 'Jobs', tabBarIcon: icon('briefcase', 'briefcase-outline'), href: carer ? undefined : null }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings', tabBarIcon: icon('calendar', 'calendar-outline') }} />
      <Tabs.Screen
        name="inbox"
        options={{ title: 'Inbox', tabBarIcon: icon('chatbubbles', 'chatbubbles-outline'), tabBarBadge: inbox ? (inbox > 9 ? '9+' : inbox) : undefined }}
      />
      <Tabs.Screen name="account" options={{ title: 'Profile', tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
