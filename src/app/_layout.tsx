import { GildaDisplay_400Regular } from '@expo-google-fonts/gilda-display';
import { useFonts } from 'expo-font';
import { Stack, router, useGlobalSearchParams, usePathname, useSegments, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { ConnectionNote } from '@/components/connection-note';
import { DialogHost } from '@/components/dialog';
import { Launch } from '@/components/launch';
import { Button, ErrorPage, HeaderButton } from '@/components/ui';
import { goInside, isSigningIn, openLater, setSigningIn } from '@/lib/after-sign-in';
import { AuthProvider, useAuth } from '@/lib/auth';
import { tr, useLang } from '@/lib/i18n';
import { usePushTaps } from '@/lib/push';
import { UnreadProvider } from '@/lib/unread';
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

/** The opening animation stays until the app knows who is signed in. */
function Opening() {
  const { loading } = useAuth();
  return <Launch ready={!loading} />;
}

/** Where Back goes when a page was opened from a link or refreshed, so there is no page before it. */
function parentOf(path: string, signedIn: boolean): Href {
  if (!signedIn) return '/sign-in';
  if (path.startsWith('/chat/')) return '/inbox';
  if (/^\/(booking|book-again)\//.test(path)) return '/bookings';
  if (/^\/(profile|provider|record|saved|help|privacy|terms)/.test(path)) return '/account';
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

/** The screens, or one page that says why the account could not be opened. */
function Screens() {
  // A new language remounts the screens so every text is read again.
  const lang = useLang();
  const { problem, retry, session, signOut } = useAuth();
  return (
    <>
      {/* Kept in place underneath, so trying again returns to the same page. */}
      <View style={{ flex: 1, display: problem ? 'none' : 'flex' }}>
        <Stack
          key={lang}
          screenOptions={({ navigation }) => ({
            // No header bar: the title and round glass buttons float over the page (iOS 26 draws them as Liquid Glass).
            headerTransparent: true,
            headerShadowVisible: false,
            headerTintColor: colors.primary,
            headerTitleAlign: 'center',
            // Phones draw their own Back button, except when there is no page to go back to.
            headerLeft: Platform.OS === 'web' || !navigation.canGoBack() ? (p) => <BackButton canGoBack={p.canGoBack} /> : undefined,
            headerTitleStyle: { color: colors.ink, ...(fonts.semibold as object), fontSize: 17 },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: colors.bg },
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
          <Stack.Screen name="+not-found" options={{ title: '' }} />
        </Stack>
      </View>
      {problem ? (
        <ErrorPage title="Couldn't open your account" message={problem} onRetry={retry}>
          {session ? <Button title="Sign out" kind="ghost" size="md" full={false} onPress={signOut} /> : null}
        </ErrorPage>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  // Everyday text uses the phone's own font. Gilda Display (the logo's lettering) is for the wordmark and titles;
  // if it fails to load, the app still starts with the system font.
  const [loaded, failed] = useFonts({ GildaDisplay_400Regular });

  if (!loaded && !failed) return null;

  return (
    <AuthProvider>
      <UnreadProvider>
        <AuthGate />
        <PushTaps />
        <StatusBar style="dark" />
        <Screens />
        <ConnectionNote />
        <DialogHost />
        <Opening />
      </UnreadProvider>
    </AuthProvider>
  );
}
