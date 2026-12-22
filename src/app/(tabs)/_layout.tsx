import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { useIsFocused } from 'expo-router/react-navigation';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { Wall, WallProvider } from '@/components/glass';
import { PageGuard } from '@/components/page-guard';
import { TabBar, useSidebar, useTabBarSpace } from '@/components/tab-bar';
import { Loading, TabBarSpace } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { tr } from '@/lib/i18n';
import { useUnread } from '@/lib/unread';

type IconName = ComponentProps<typeof Ionicons>['name'];
function icon(on: IconName, off: IconName) {
  return function TabIcon({ color, focused }: { color: unknown; focused: boolean }) {
    return <Ionicons name={focused ? on : off} color={color as string} size={24} />;
  };
}

/** Browsers keep every opened tab in the page: take the hidden ones away from the keyboard and screen readers. */
function Scene({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  if (Platform.OS !== 'web') return children;
  return <View style={[{ flex: 1 }, { visibility: focused ? 'visible' : 'hidden', transitionProperty: 'visibility', transitionDuration: '160ms' } as object]}>{children}</View>;
}

export default function TabsLayout() {
  const { session, profile, loading } = useAuth();
  const { alerts, messages, reviews } = useUnread();
  const sidebar = useSidebar();
  const space = useTabBarSpace();
  // Signed-out people are sent to sign-in by the root layout, which also remembers the page they wanted.
  if (loading || !session || !profile) return <Loading />;
  const carer = profile.mode === 'carer';
  const reviewer = profile.mode === 'reviewer';
  const hidden = reviewer ? ['carers', 'work', 'bookings'] : [carer ? 'carers' : 'work'];
  // A reviewer's own chats belong to the family or carer side.
  const inbox = reviewer ? alerts : alerts + messages;

  // One wall behind all the tabs; the glass bar floats over the screens, which leave room for it.
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <WallProvider>
        <TabBarSpace value={space}>
          <Tabs
            tabBar={(props) => <TabBar {...props} hidden={hidden} />}
            screenLayout={({ children }) => (
              <Scene>
                <PageGuard>{children}</PageGuard>
              </Scene>
            )}
            screenOptions={{
              headerShown: false,
              tabBarPosition: sidebar ? 'left' : 'bottom',
              animation: 'fade',
              transitionSpec: { animation: 'timing', config: { duration: 160 } },
              sceneStyle: { backgroundColor: 'transparent' },
            }}>
            <Tabs.Screen
              name="index"
              options={
                reviewer
                  ? {
                      title: tr('Review'),
                      tabBarIcon: icon('shield-checkmark', 'shield-checkmark-outline'),
                      tabBarBadge: reviews ? (reviews > 9 ? '9+' : reviews) : undefined,
                      tabBarAccessibilityLabel: reviews ? tr(`Review, ${reviews} waiting`) : tr('Review'),
                    }
                  : { title: tr('Home'), tabBarIcon: icon('home', 'home-outline'), tabBarBadge: undefined, tabBarAccessibilityLabel: tr('Home') }
              }
            />
            <Tabs.Screen name="carers" options={{ title: tr('Carers'), tabBarIcon: icon('people', 'people-outline'), href: hidden.includes('carers') ? null : undefined }} />
            <Tabs.Screen name="work" options={{ title: tr('Jobs'), tabBarIcon: icon('briefcase', 'briefcase-outline'), href: hidden.includes('work') ? null : undefined }} />
            <Tabs.Screen name="bookings" options={{ title: tr('Bookings'), tabBarIcon: icon('calendar', 'calendar-outline'), href: hidden.includes('bookings') ? null : undefined }} />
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
        </TabBarSpace>
      </WallProvider>
    </View>
  );
}
