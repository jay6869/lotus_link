import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { tr } from '@/lib/i18n';
import { useUnread } from '@/lib/unread';
import { colors, fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const MAX_LABEL_SCALE = 1.5;
function icon(on: IconName, off: IconName) {
  return function TabIcon({ color, focused }: { color: unknown; focused: boolean }) {
    return <Ionicons name={focused ? on : off} color={color as string} size={24} />;
  };
}

export default function TabsLayout() {
  const { session, profile, loading } = useAuth();
  const { alerts, messages } = useUnread();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/sign-in" />;
  const carer = profile?.mode === 'carer';
  const inbox = alerts + messages;
  // Item padding (5 + 5) + icon box (28) + one label line (16, scaled up to 1.5x) + breathing room.
  const barHeight = 10 + 28 + Math.ceil(16 * Math.min(fontScale, MAX_LABEL_SCALE)) + 6;

  // The tab bar owns the bottom safe-area inset; screens add no bottom spacer.
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        // Own label so its line height is fixed (12/16) and large text grows the bar instead of clipping.
        tabBarLabel: ({ color, children }) => (
          <Text maxFontSizeMultiplier={MAX_LABEL_SCALE} numberOfLines={1} style={[fonts.medium, { fontSize: 12, lineHeight: 16, color, textAlign: 'center' }]}>
            {tr(children)}
          </Text>
        ),
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
          height: barHeight + insets.bottom,
          paddingBottom: insets.bottom,
        },
        tabBarBadgeStyle: { backgroundColor: colors.primary, color: colors.white, fontSize: 11, lineHeight: 15, minWidth: 18, height: 18 },
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: tr('Home'), tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="carers" options={{ title: tr('Carers'), tabBarIcon: icon('people', 'people-outline'), href: carer ? null : undefined }} />
      <Tabs.Screen name="work" options={{ title: tr('Jobs'), tabBarIcon: icon('briefcase', 'briefcase-outline'), href: carer ? undefined : null }} />
      <Tabs.Screen name="bookings" options={{ title: tr('Bookings'), tabBarIcon: icon('calendar', 'calendar-outline') }} />
      <Tabs.Screen
        name="inbox"
        options={{
          title: tr('Inbox'),
          tabBarIcon: icon('chatbubbles', 'chatbubbles-outline'),
          tabBarBadge: inbox ? (inbox > 9 ? '9+' : inbox) : undefined,
          tabBarAccessibilityLabel: inbox ? tr(`Inbox, ${inbox} unread`) : tr('Inbox'),
        }}
      />
      <Tabs.Screen name="account" options={{ title: tr('Profile'), tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
