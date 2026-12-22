// Whether Lotus Link could be reached the last time the app asked, for the note that says so.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

let reachable = true;
const listeners = new Set<() => void>();

export function setReachable(yes: boolean) {
  if (yes === reachable) return;
  reachable = yes;
  listeners.forEach((l) => l());
}

// A browser knows at once when the network goes, before anything is asked.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('offline', () => setReachable(false));
  window.addEventListener('online', () => setReachable(true));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useReachable = () => useSyncExternalStore(subscribe, () => reachable, () => true);
