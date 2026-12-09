import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { C } from '@/components/ui';
import { AuthProvider } from '@/lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.cream },
          headerTintColor: C.deepSage,
          headerTitleStyle: { color: C.dark },
          contentStyle: { backgroundColor: C.cream },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="request/new" options={{ title: 'Ask for help' }} />
        <Stack.Screen name="request/[id]" options={{ title: 'Your request' }} />
        <Stack.Screen name="provider/apply" options={{ title: 'Work with Lotus Link' }} />
        <Stack.Screen name="provider/job/[id]" options={{ title: 'Care request' }} />
        <Stack.Screen name="booking/[id]" options={{ title: 'Booking' }} />
        <Stack.Screen name="admin/index" options={{ title: 'Review applications' }} />
        <Stack.Screen name="admin/[id]" options={{ title: 'Application' }} />
      </Stack>
    </AuthProvider>
  );
}
