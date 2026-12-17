import { Marcellus_400Regular } from '@expo-google-fonts/marcellus';
import { useFonts } from 'expo-font';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { UnreadProvider } from '@/lib/unread';
import { colors, fonts } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const PUBLIC = ['sign-in', 'welcome'];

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

export default function RootLayout() {
  // Everyday text uses the phone's own font. Marcellus is only for the wordmark;
  // if it fails to load, the app still starts (the wordmark falls back to the system font).
  const [loaded, failed] = useFonts({ Marcellus_400Regular });

  useEffect(() => {
    if (loaded || failed) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, failed]);

  if (!loaded && !failed) return null;

  return (
    <AuthProvider>
      <UnreadProvider>
        <AuthGate />
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
            headerTintColor: colors.primary,
            headerTitleStyle: { color: colors.ink, ...(fonts.semibold as object), fontSize: 17 },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: colors.bg },
          }}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="request/new" options={{ title: 'Ask for help' }} />
          <Stack.Screen name="request/[id]" options={{ title: 'Your request' }} />
          <Stack.Screen name="carer/[id]" options={{ title: '' }} />
          <Stack.Screen name="job/[id]" options={{ title: 'Care request' }} />
          <Stack.Screen name="booking/[id]" options={{ title: 'Booking' }} />
          <Stack.Screen name="chat/[id]" options={{ title: '' }} />
          <Stack.Screen name="provider/apply" options={{ title: 'Become a carer' }} />
          <Stack.Screen name="profile/edit" options={{ title: 'Edit profile' }} />
          <Stack.Screen name="saved" options={{ title: 'Saved carers' }} />
          <Stack.Screen name="help" options={{ title: 'Help and safety' }} />
          <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
          <Stack.Screen name="admin/index" options={{ title: 'Reviewer dashboard' }} />
          <Stack.Screen name="admin/[id]" options={{ title: 'Application' }} />
        </Stack>
      </UnreadProvider>
    </AuthProvider>
  );
}
