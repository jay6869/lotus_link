import { GildaDisplay_400Regular } from '@expo-google-fonts/gilda-display';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider, router, useGlobalSearchParams, usePathname, useSegments, type ErrorBoundaryProps, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { ConnectionNote } from '@/components/connection-note';
import { DialogHost } from '@/components/dialog';
import { Wall, WallProvider } from '@/components/glass';
import { Launch } from '@/components/launch';
import { PageGuard, PageProblem } from '@/components/page-guard';
import { Button, ErrorPage, HeaderButton, Loading } from '@/components/ui';
import { goInside, isSigningIn, openLater, setSigningIn } from '@/lib/after-sign-in';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ignoreSecondClick } from '@/lib/double-press';
import { tr, useLang } from '@/lib/i18n';
import { usePushTaps } from '@/lib/push';
import { UnreadProvider, useUnread } from '@/lib/unread';
import { wheelAnywhere } from '@/lib/wheel';
import { colors, fonts, maxContentWidth } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Pages that open without signing in. */
const PUBLIC = ['sign-in', 'welcome', 'reset-password', 'help', 'privacy', 'terms', '+not-found'];
/** Pages that make no sense once someone is signed in. */
const SIGNED_OUT_ONLY = ['sign-in', 'welcome'];

/**
 * Sends signed-out people to sign-in from any screen (e.g. after their session ends) and
 * remembers the page they wanted, and takes signed-in people past the sign-in screen.
 */
function AuthGate() {
  const { session, profile, loading, problem } = useAuth();
  const segments = useSegments() as string[];
  const path = usePathname();
  const params = useGlobalSearchParams<Record<string, string>>();
  const page = segments[0];
  const uid = session?.user.id ?? null;
  // Whose page this was, if they were signed in a moment ago.
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (uid) last.current = uid;
  }, [uid]);
  useEffect(() => {
    if (loading || problem || !page) return;
    if (!uid && !PUBLIC.includes(page)) {
      if (path !== '/') openLater(withQuery(path, segments, params), last.current);
      router.replace('/sign-in');
    } else if (!SIGNED_OUT_ONLY.includes(page)) setSigningIn(false);
    else if (uid && profile && !isSigningIn()) goInside(uid);
    // The rest of the address belongs to `page`; following it too would run this twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, problem, uid, profile, page]);
  return null;
}

/** The address with its own ?key=value part, without the values that are already in the path (/booking/[id]). */
function withQuery(path: string, segments: string[], params: Record<string, string>) {
  const inPath = segments.filter((s) => s.startsWith('[')).map((s) => s.replace(/[[\].]/g, ''));
  const rest = Object.entries(params).filter(([k, v]) => typeof v === 'string' && !inPath.includes(k));
  return rest.length ? `${path}?${rest.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : path;
}

/** Opens the right screen when an alert is tapped, and keeps this phone's alert token current. */
function PushTaps() {
  const { session, loading } = useAuth();
  usePushTaps(!loading && !!session);
  return null;
}

/** What a page is called in the browser's tab and history. Never someone's name: other people use the same computer. */
function pageName(path: string): string {
  const is = (start: string) => path === start || path.startsWith(`${start}/`);
  if (is('/sign-in')) return tr('Sign in');
  if (is('/reset-password')) return tr('New password');
  if (is('/carers')) return tr('Carers');
  if (is('/carer')) return tr('Carer');
  if (is('/work')) return tr('Jobs');
  if (is('/job')) return tr('Care request');
  if (is('/bookings')) return tr('Bookings');
  if (is('/booking') || is('/admin/booking')) return tr('Booking');
  if (is('/book-again')) return tr('Book again');
  if (is('/inbox')) return tr('Inbox');
  if (is('/chat')) return tr('Chat');
  if (is('/account')) return tr('Profile');
  if (is('/profile')) return tr('Edit profile');
  if (is('/saved')) return tr('Saved carers');
  if (is('/doctors')) return tr('See a doctor');
  if (is('/visit')) return tr('Doctor visit');
  if (is('/desk')) return tr('My clinic');
  if (is('/pharmacies')) return tr('Pharmacies');
  if (is('/medicine/chat')) return tr('Chat');
  if (is('/medicine/new')) return tr('Ask for medicines');
  if (is('/medicine')) return tr('Your medicines');
  if (is('/counter')) return tr('My counter');
  if (is('/blocked')) return tr('Blocked people');
  if (is('/request/new')) return tr('Ask for help');
  if (is('/request')) return tr('Your request');
  if (is('/provider')) return tr('My carer details');
  if (is('/record')) return tr('My work record');
  if (is('/help')) return tr('Help and safety');
  if (is('/privacy')) return tr('Privacy');
  if (is('/terms')) return tr('Terms of use');
  if (is('/admin/doctor')) return tr('Doctor');
  if (is('/admin/pharmacy')) return tr('Pharmacy');
  if (is('/admin/medicine')) return tr('Medicine request');
  if (is('/admin')) return tr(path === '/admin' ? 'Review' : 'Application');
  return '';
}

/** "(2) Bookings · Lotus Link": with several tabs open, the right one is easy to find, and a new message shows from another tab. */
function TabTitle() {
  const path = usePathname();
  const lang = useLang();
  const { alerts, messages } = useUnread();
  const count = alerts + messages;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.title = `${count ? `(${count > 99 ? '99+' : count}) ` : ''}${[pageName(path), 'Lotus Link'].filter(Boolean).join(' · ')}`;
  }, [path, lang, count]);
  return null;
}

/** The opening animation stays until the app knows who is signed in. */
function Opening() {
  const { loading } = useAuth();
  return <Launch ready={!loading} />;
}

/** Where Back goes when a page was opened from a link or refreshed, so there is no page before it. */
function parentOf(path: string, signedIn: boolean): Href {
  if (!signedIn) return '/sign-in';
  if (/^\/(medicine\/)?chat\//.test(path)) return '/inbox';
  if (/^\/(booking|book-again)\//.test(path)) return '/bookings';
  if (/^\/visit\/(escort|notes)\//.test(path)) return path.replace(/\/(escort|notes)/, '') as Href;
  if (path.startsWith('/visit/')) return '/bookings';
  if (path.startsWith('/doctors/')) return '/doctors';
  if (path.startsWith('/desk/')) return '/desk';
  if (/^\/medicine\/(?!new)/.test(path)) return '/bookings';
  if (path.startsWith('/pharmacies/')) return '/pharmacies';
  if (path.startsWith('/counter/')) return '/counter';
  if (/^\/(profile|provider|record|saved|blocked|help|privacy|terms|desk|counter)/.test(path)) return '/account';
  return '/(tabs)';
}

function BackButton({ canGoBack }: { canGoBack?: boolean }) {
  const { session } = useAuth();
  const path = usePathname();
  const { width } = useWindowDimensions();
  // On a computer it stays beside the page's column instead of in the far corner of the window.
  const beside = Platform.OS === 'web' ? Math.max(0, (width - maxContentWidth) / 2 - 56) : 0;
  return (
    <View style={{ marginLeft: beside }}>
      <HeaderButton name="chevron-back" label="Back" onPress={() => (canGoBack ? router.back() : router.replace(parentOf(path, !!session)))} />
    </View>
  );
}

/** Pages that need an account open once we know whose it is, so a page opened from a link never starts without one. */
function Page({ name, children }: { name: string; children: ReactNode }) {
  const { loading, profile } = useAuth();
  if ((loading || !profile) && name !== 'index' && !PUBLIC.includes(name)) return <Loading />;
  return <PageGuard>{children}</PageGuard>;
}

/** The pages' own background, which would cover the wall behind them. */
const CLEAR = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'transparent' } };

/**
 * In a browser one wall stays behind all the pages, so nothing blinks between two of them and its leaves sway on.
 * On a phone every page brings its own, because one page slides over the other there.
 */
function OneWall({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'web') return children;
  return (
    <ThemeProvider value={CLEAR}>
      <Wall />
      <WallProvider>{children}</WallProvider>
    </ThemeProvider>
  );
}

/** The screens, or one page that says why the account could not be opened. */
function Screens() {
  // A new language remounts the screens so every text is read again.
  const lang = useLang();
  const { problem, retry, session, signOut } = useAuth();
  // The longest titles (Tamil) reach the Back button on the smallest phones.
  const narrow = useWindowDimensions().width < 350;
  return (
    <OneWall>
      {/* Kept in place underneath, so trying again returns to the same page. */}
      <View style={{ flex: 1, display: problem ? 'none' : 'flex' }}>
        <Stack
          key={lang}
          screenLayout={({ route, children }) => <Page name={route.name}>{children}</Page>}
          screenOptions={({ navigation, route }) => ({
            // No header bar: the title and round glass buttons float over the page (iOS 26 draws them as Liquid Glass).
            headerTransparent: true,
            headerShadowVisible: false,
            headerTintColor: colors.primary,
            headerTitleAlign: 'center',
            // An iPhone draws its own Back button, except on the first page, which has no page to go back to.
            headerLeft: Platform.OS !== 'ios' || navigation.getState()?.routes[0]?.key === route.key ? (p) => <BackButton canGoBack={p.canGoBack} /> : undefined,
            headerTitleStyle: { color: colors.ink, ...(fonts.semibold as object), fontSize: narrow ? 15 : 17 },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: Platform.OS === 'web' ? 'transparent' : colors.bg },
          })}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="reset-password" options={{ title: tr('New password') }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="request/new" options={{ title: tr('Ask for help') }} />
          <Stack.Screen name="request/[id]" options={{ title: tr('Your request') }} />
          <Stack.Screen name="carer/[id]" options={{ title: '' }} />
          <Stack.Screen name="job/[id]" options={{ title: tr('Care request') }} />
          <Stack.Screen name="booking/[id]" options={{ title: tr('Booking') }} />
          <Stack.Screen name="book-again/[id]" options={{ title: '' }} />
          <Stack.Screen name="chat/[id]" options={{ title: '' }} />
          <Stack.Screen name="doctors/[id]" options={{ title: '' }} />
          <Stack.Screen name="doctors/book/[id]" options={{ title: tr('Take a number') }} />
          <Stack.Screen name="doctors/outside" options={{ title: '' }} />
          <Stack.Screen name="visit/[id]" options={{ title: tr('Doctor visit') }} />
          <Stack.Screen name="visit/escort/[id]" options={{ title: '' }} />
          <Stack.Screen name="visit/notes/[id]" options={{ title: '' }} />
          <Stack.Screen name="desk/index" options={{ title: tr('My clinic') }} />
          <Stack.Screen name="desk/[id]" options={{ title: tr('At the counter') }} />
          <Stack.Screen name="desk/add" options={{ title: '' }} />
          <Stack.Screen name="desk/join" options={{ title: '' }} />
          <Stack.Screen name="desk/place" options={{ title: '' }} />
          <Stack.Screen name="pharmacies/[id]" options={{ title: '' }} />
          <Stack.Screen name="medicine/new" options={{ title: tr('Ask for medicines') }} />
          <Stack.Screen name="medicine/[id]" options={{ title: tr('Your medicines') }} />
          <Stack.Screen name="medicine/chat/[id]" options={{ title: '' }} />
          <Stack.Screen name="counter/index" options={{ title: tr('My counter') }} />
          <Stack.Screen name="counter/[id]" options={{ title: tr('Medicine request') }} />
          <Stack.Screen name="counter/join" options={{ title: '' }} />
          <Stack.Screen name="counter/hours" options={{ title: '' }} />
          <Stack.Screen name="blocked" options={{ title: tr('Blocked people') }} />
          <Stack.Screen name="record" options={{ title: tr('My work record') }} />
          <Stack.Screen name="provider/apply" options={{ title: tr('Become a carer') }} />
          <Stack.Screen name="profile/edit" options={{ title: tr('Edit profile') }} />
          <Stack.Screen name="saved" options={{ title: tr('Saved carers') }} />
          <Stack.Screen name="help" options={{ title: tr('Help and safety') }} />
          <Stack.Screen name="privacy" options={{ title: tr('Privacy') }} />
          <Stack.Screen name="terms" options={{ title: tr('Terms of use') }} />
          <Stack.Screen name="admin/index" options={{ title: tr('Reviewer dashboard') }} />
          <Stack.Screen name="admin/[id]" options={{ title: tr('Application') }} />
          <Stack.Screen name="admin/booking/[id]" options={{ title: tr('Booking') }} />
          <Stack.Screen name="admin/doctor/[id]" options={{ title: tr('Doctor') }} />
          <Stack.Screen name="admin/pharmacy/[id]" options={{ title: tr('Pharmacy') }} />
          <Stack.Screen name="admin/medicine/[id]" options={{ title: tr('Medicine request') }} />
          <Stack.Screen name="+not-found" options={{ title: '' }} />
        </Stack>
      </View>
      {problem ? (
        <ErrorPage title="Couldn't open your account" message={problem} onRetry={retry}>
          {session ? <Button title="Sign out" kind="ghost" size="md" full={false} onPress={signOut} /> : null}
        </ErrorPage>
      ) : null}
    </OneWall>
  );
}

/** For a problem outside the pages themselves, which their own guard can't catch. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <>
      <PageProblem onRetry={retry} />
      {/* In a browser the opening page is still on top. */}
      {Platform.OS === 'web' ? <Launch ready /> : null}
    </>
  );
}

export default function RootLayout() {
  // Everyday text uses the phone's own font. Gilda Display (the logo's lettering) is for the wordmark and titles;
  // if it fails to load, the app still starts with the system font.
  const [loaded, failed] = useFonts({ GildaDisplay_400Regular });
  useEffect(ignoreSecondClick, []);
  useEffect(wheelAnywhere, []);

  if (!loaded && !failed) return null;

  return (
    <AuthProvider>
      <UnreadProvider>
        <AuthGate />
        <PushTaps />
        <TabTitle />
        <StatusBar style="dark" />
        <Screens />
        <ConnectionNote />
        <DialogHost />
        <Opening />
      </UnreadProvider>
    </AuthProvider>
  );
}
