// The two halves of the family side: care workers, and doctors. Chosen at the top of Home and
// kept on this device, so the app opens where somebody left it.
import './supabase'; // installs localStorage on phones (expo-sqlite)
import { useSyncExternalStore } from 'react';

import { useDoctors } from './doctors';

export type HomeSide = 'care' | 'doctors';

const KEY = 'lotus.home.side';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function stored(): HomeSide {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'doctors' ? 'doctors' : 'care';
  } catch {
    return 'care';
  }
}
let side = stored();
const snapshot = () => side;

export function showSide(next: HomeSide) {
  if (next === side) return;
  side = next;
  try {
    globalThis.localStorage?.setItem(KEY, next);
  } catch {
    // Still changes until the app is closed.
  }
  listeners.forEach((l) => l());
}

/** Care workers as long as the database has no doctors yet (migration 10). */
export function useHomeSide(): HomeSide {
  const doctors = useDoctors();
  const chosen = useSyncExternalStore(subscribe, snapshot, snapshot);
  return doctors ? chosen : 'care';
}
