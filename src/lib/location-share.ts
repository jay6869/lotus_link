import * as Location from 'expo-location';
import { useSyncExternalStore } from 'react';

import { demoLocationTick } from './demo';
import { errorText, isDemo, supabase } from './supabase';

/**
 * The carer's location sharing for one booking at a time. It runs while Lotus Link
 * is open on the carer's phone (any screen) and stops when they turn it off,
 * when the visit ends, or when the app closes. There is no background tracking.
 *
 * Kept in a small store (not component state) so it survives leaving the booking
 * screen. Read it with useSyncExternalStore: the React Compiler does not see
 * plain module variables change.
 */
type ShareState = { bookingId: string | null; status: 'off' | 'starting' | 'on' | 'error'; error: string | null; sentAt: number | null };

let state: ShareState = { bookingId: null, status: 'off', error: null, sentAt: null };
let watcher: { remove: () => void } | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<ShareState>) {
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

export function useLocationShare() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

type Coords = { latitude: number; longitude: number; accuracy?: number | null };

async function send(bookingId: string, c: Coords) {
  if (state.bookingId !== bookingId) return;
  const { error } = await supabase.rpc('share_visit_location', {
    p_booking: bookingId,
    p_lat: c.latitude,
    p_lng: c.longitude,
    p_accuracy: c.accuracy != null ? Math.round(c.accuracy) : null,
  });
  if (state.bookingId !== bookingId) return;
  if (error) {
    // The visit ended (or was cancelled) on the server: stop quietly.
    if (/ends when the visit ends|not found/i.test(error.message)) return stopSharing(false);
    return set({ status: 'error', error: errorText(error) });
  }
  set({ status: 'on', error: null, sentAt: Date.now() });
}

/**
 * Starts sharing for this booking. `near` is the visit's own location: demo mode
 * uses it to simulate a carer a few km away who gets closer.
 */
export async function startSharing(bookingId: string, near: { lat: number; lng: number }) {
  if (state.status === 'starting') return;
  stopWatching();
  set({ bookingId, status: 'starting', error: null, sentAt: null });
  try {
    if (isDemo) {
      const tick = () => {
        const c = demoLocationTick(bookingId, near);
        if (c) send(bookingId, c);
      };
      tick();
      const t = setInterval(tick, 15000);
      watcher = { remove: () => clearInterval(t) };
      return;
    }
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') throw new Error('Allow location access for Lotus Link to share where you are.');
    const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    await send(bookingId, first.coords);
    if (state.bookingId !== bookingId) return;
    // Every 30 seconds, or after moving 50 m: enough for "how far away", easy on the battery.
    watcher = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 30000, distanceInterval: 50 },
      (p) => send(bookingId, p.coords)
    );
  } catch (e) {
    stopWatching();
    set({ status: 'error', error: errorText(e) });
  }
}

function stopWatching() {
  watcher?.remove();
  watcher = null;
}

/** Stops sharing. With `tell`, the family's view is cleared too. */
export async function stopSharing(tell = true) {
  const id = state.bookingId;
  stopWatching();
  set({ bookingId: null, status: 'off', error: null, sentAt: null });
  if (tell && id) await supabase.rpc('stop_visit_location', { p_booking: id });
}
