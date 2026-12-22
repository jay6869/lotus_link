import { GildaDisplay_400Regular } from '@expo-google-fonts/gilda-display';
import { useFonts } from 'expo-font';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Launch } from '@/components/launch';
import { HeaderButton } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { tr, useLang } from '@/lib/i18n';
import { usePushTaps } from '@/lib/push';
import { UnreadProvider } from '@/lib/unread';
import { colors, fonts } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const PUBLIC = ['sign-in', 'welcome', 'reset-password'];

/** Sends signed-out people to sign-in from any screen (e.g. after their session ends). */
function AuthGate() {
  const { session, loading } = useAuth();
  const segments = useSegments() as string[];
  useEffect(() => {
    if (loading || session) return;
    if (segments.length && !PUBLIC.includes(segments[0])) router.replace('/sign-in');
  }, [loading, session, segments]);
  return null;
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

export default function RootLayout() {
  // A new language remounts the screens so every text is read again.
  const lang = useLang();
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
        <Stack
          key={lang}
          screenOptions={{
            // No header bar: the title and round glass buttons float over the page (iOS 26 draws them as Liquid Glass).
            headerTransparent: true,
            headerShadowVisible: false,
            headerTintColor: colors.primary,
            headerTitleAlign: 'center',
            headerLeft: Platform.OS === 'web' ? (p) => (p.canGoBack ? <HeaderButton name="chevron-back" label="Back" onPress={() => router.back()} /> : null) : undefined,
            headerTitleStyle: { color: colors.ink, ...(fonts.semibold as object), fontSize: 17 },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: colors.bg },
          }}>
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
          <Stack.Screen name="admin/index" options={{ title: tr('Reviewer dashboard') }} />
          <Stack.Screen name="admin/[id]" options={{ title: tr('Application') }} />
          <Stack.Screen name="admin/booking/[id]" options={{ title: tr('Booking') }} />
        </Stack>
        <Opening />
      </UnreadProvider>
    </AuthProvider>
  );
}
