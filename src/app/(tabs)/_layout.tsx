import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { useIsFocused } from 'expo-router/react-navigation';
import { useDeferredValue, useState, type ComponentProps, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { Wall, WallProvider } from '@/components/glass';
import { PageGuard } from '@/components/page-guard';
import { TabBar, useSidebar, useTabBarSpace } from '@/components/tab-bar';
import { colors, Loading, Swap, TabBarSpace } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDoctors } from '@/lib/doctors';
import { useHomeSide } from '@/lib/home-side';
import { tr } from '@/lib/i18n';
import { usePharmacies } from '@/lib/pharmacy';
import { useUnread } from '@/lib/unread';

type IconName = ComponentProps<typeof Ionicons>['name'];
/** The list to search on each side of Home. */
const LISTS = { care: 'carers', doctors: 'doctors', pharmacy: 'pharmacies' } as const;
/** An outline that fills up when its tab is chosen. */
function icon(on: IconName, off: IconName) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return (
      <Swap on={focused} off={<Ionicons name={off} color={colors.muted} size={24} />}>
        <Ionicons name={on} color={colors.primary} size={24} />
      </Swap>
    );
  };
}

/**
 * Browsers keep every opened tab in the page: take the hidden ones away from the keyboard and screen readers.
 * A tab somebody comes back to settles into place (motion.css); the first time, its parts come in instead.
 */
function Scene({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  const [left, setLeft] = useState(false);
  if (!focused && !left) setLeft(true);
  if (Platform.OS !== 'web') return children;
  const data = { dataSet: { scene: focused && left ? '' : undefined } } as object;
  return (
    <View {...data} style={[{ flex: 1 }, { visibility: focused ? 'visible' : 'hidden', transitionProperty: 'visibility', transitionDuration: '160ms' } as object]}>
      {children}
    </View>
  );
}

export default function TabsLayout() {
  const { session, profile, loading } = useAuth();
  const { alerts, messages, reviews } = useUnread();
  const sidebar = useSidebar();
  const space = useTabBarSpace();
  const there = { care: true, doctors: useDoctors(), pharmacy: usePharmacies() };
  // Home's own choice moves first, this bar follows.
  const side = useDeferredValue(useHomeSide());
  // Signed-out people are sent to sign-in by the root layout, which also remembers the page they wanted.
  if (loading || !session || !profile) return <Loading />;
  const carer = profile.mode === 'carer';
  const reviewer = profile.mode === 'reviewer';
  // Not for this account: a link to one of these leads Home.
  const lists: string[] = Object.values(LISTS);
  const closed = reviewer ? [...lists, 'work', 'bookings'] : carer ? lists : ['work'];
  // A phone has room for one list to search: the one of the side chosen on Home. The sidebar shows all there are.
  // A link opens the others too, and this bar follows (showSide in each list).
  const shown = (Object.keys(LISTS) as (keyof typeof LISTS)[]).filter((s) => (sidebar ? there[s] : s === side)).map((s) => LISTS[s] as string);
  const hidden = [...closed, ...lists.filter((l) => !shown.includes(l))];
  // A reviewer's own chats belong to the family or carer side.
  const inbox = reviewer ? alerts : alerts + messages;

  // One wall behind all the tabs; the glass bar floats over the screens, which leave room for it.
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <WallProvider>
        <TabBarSpace value={space}>
          <Tabs
            // Android would take a tab's content away the moment another page starts to slide over it, and leave a bare wall.
            detachInactiveScreens={Platform.OS !== 'android'}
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
            <Tabs.Screen name="carers" options={{ title: tr('Carers'), tabBarIcon: icon('people', 'people-outline'), href: closed.includes('carers') ? null : undefined }} />
            <Tabs.Screen name="doctors" options={{ title: tr('Doctors'), tabBarIcon: icon('medkit', 'medkit-outline'), href: closed.includes('doctors') ? null : undefined }} />
            <Tabs.Screen name="pharmacies" options={{ title: tr('Pharmacies'), tabBarIcon: icon('storefront', 'storefront-outline'), href: closed.includes('pharmacies') ? null : undefined }} />
            <Tabs.Screen name="work" options={{ title: tr('Jobs'), tabBarIcon: icon('briefcase', 'briefcase-outline'), href: closed.includes('work') ? null : undefined }} />
            <Tabs.Screen name="bookings" options={{ title: tr('Bookings'), tabBarIcon: icon('calendar', 'calendar-outline'), href: closed.includes('bookings') ? null : undefined }} />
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
