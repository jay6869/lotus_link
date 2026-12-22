// Alerts that reach the phone when Lotus Link is closed (push notifications).
//
// The server sends a push for every row added to `notifications` (see the
// send_push trigger in migration 3). This file only asks the phone for
// permission, gets its Expo push token and saves it with save_push_token.
// Signing out removes the token, so a shared phone stops getting alerts for
// the person who signed out.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';

import { errorText, isDemo, supabase } from './supabase';

/** Push needs a real Android or iPhone app. The web build only pretends in demo mode. */
const native = Platform.OS === 'android' || Platform.OS === 'ios';
export const pushAvailable = native || isDemo;

const TOKEN_KEY = 'lotus.push.token';
const OFF_KEY = 'lotus.push.off';
const LATER_KEY = 'lotus.push.later';

export type PushStatus = 'checking' | 'off' | 'on' | 'blocked' | 'unavailable';
type PushState = { status: PushStatus; busy: boolean; error: string | null; later: boolean };

let state: PushState = { status: pushAvailable ? 'checking' : 'unavailable', busy: false, error: null, later: read(LATER_KEY) === '1' };
const listeners = new Set<() => void>();

function set(patch: Partial<PushState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => state;

/** Read it with useSyncExternalStore: the React Compiler does not see module variables change. */
export function usePush() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value == null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // Not important: worst case we ask again.
  }
}

if (native) {
  // While the app is open the Inbox already updates live, so show the alert
  // quietly (banner, no sound).
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function makeChannel() {
  // Android 13+ only shows the permission prompt once a channel exists.
  // The server sends every push on this channel ('default').
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Care alerts',
    description: 'New requests, offers, bookings, messages and visit updates',
    // AndroidImportance is re-exported through `export *`, which the import plugin cannot follow.
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#7C8065',
  });
}

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

async function saveToken(token: string) {
  const { error } = await supabase.rpc('save_push_token', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  if (error) throw new Error(errorText(error));
  write(TOKEN_KEY, token);
}

async function getToken(): Promise<string> {
  if (!native) return 'ExponentPushToken[demo-web]';
  const id = projectId();
  if (!id) throw new Error('This copy of the app is not set up for alerts yet (no EAS project ID). Run "eas init" and build again.');
  if (!Device.isDevice) throw new Error('Alerts only work on a real phone, not an emulator.');
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

/**
 * Called once a person is signed in. If the phone already allows alerts (and
 * they did not turn them off here), it quietly saves a fresh token, because
 * tokens can change and the last person to sign in may have been someone else.
 */
export async function syncPush() {
  if (!pushAvailable) return;
  try {
    if (!native) {
      set({ status: read(TOKEN_KEY) && read(OFF_KEY) !== '1' ? 'on' : 'off' });
      if (state.status === 'on') await saveToken(read(TOKEN_KEY)!);
      return;
    }
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') {
      set({ status: perm.canAskAgain ? 'off' : 'blocked' });
      return;
    }
    if (read(OFF_KEY) === '1') return set({ status: 'off' });
    await makeChannel();
    await saveToken(await getToken());
    set({ status: 'on', error: null });
  } catch (e) {
    // Leave the switch off; the person can try from Profile and see the reason.
    set({ status: 'off', error: e instanceof Error ? e.message : String(e) });
  }
}

/** Asks for permission and saves this phone's token. Returns an error message, or null. */
export async function turnOnPush(): Promise<string | null> {
  if (!pushAvailable || state.busy) return null;
  set({ busy: true, error: null });
  try {
    if (native) {
      await makeChannel();
      let perm = await Notifications.getPermissionsAsync();
      if (perm.status !== 'granted' && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
      if (perm.status !== 'granted') {
        set({ status: perm.canAskAgain ? 'off' : 'blocked', busy: false });
        return perm.canAskAgain ? null : 'blocked';
      }
    }
    await saveToken(await getToken());
    write(OFF_KEY, null);
    set({ status: 'on', busy: false });
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    set({ busy: false, error: msg });
    return msg;
  }
}

/** Stops alerts on this phone for this account (the phone's own permission stays as it is). */
export async function turnOffPush(remember = true): Promise<void> {
  const token = read(TOKEN_KEY);
  if (remember) write(OFF_KEY, '1');
  if (token) {
    await supabase.rpc('delete_push_token', { p_token: token });
    write(TOKEN_KEY, null);
  }
  if (state.status === 'on') set({ status: 'off' });
}

/** Call before supabase.auth.signOut(): the next person on this phone should not get these alerts. */
export async function forgetPushOnSignOut() {
  try {
    await turnOffPush(false);
  } catch {
    // Signing out still goes ahead.
  }
}

export function pushLater() {
  write(LATER_KEY, '1');
  set({ later: true });
}

export function openPhoneSettings() {
  Linking.openSettings().catch(() => {});
}

function openLink(response: Notifications.NotificationResponse | null) {
  const link = response?.notification.request.content.data?.link;
  // Only our own screens: links come from our server, but never follow anything else.
  if (typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')) router.push(link);
  else if (response) router.push('/inbox');
  const id = response?.notification.request.content.data?.notification_id;
  if (typeof id === 'string') supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).then(() => {});
}

/**
 * Opens the right screen when someone taps an alert, including when the tap
 * started the app. Waits until sign-in has been checked, so the tap is not lost
 * behind the sign-in screen.
 */
export function usePushTaps(signedIn: boolean) {
  useEffect(() => {
    if (!native || !signedIn) return;
    // A tap that opened the app from closed. Give the first screen a moment to mount.
    const first = Notifications.getLastNotificationResponse();
    const t = first ? setTimeout(() => {
      openLink(first);
      Notifications.clearLastNotificationResponse();
    }, 300) : undefined;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      openLink(r);
      Notifications.clearLastNotificationResponse();
    });
    return () => {
      if (t) clearTimeout(t);
      sub.remove();
    };
  }, [signedIn]);

  useEffect(() => {
    if (signedIn) syncPush();
  }, [signedIn]);
}
