// The parts of the family side: care workers, doctors, and pharmacies. Chosen at the top of Home
// and kept on this device, so the app opens where somebody left it.
import './supabase'; // installs localStorage on phones (expo-sqlite)
import { useSyncExternalStore } from 'react';

import { useDoctors } from './doctors';
import { usePharmacies } from './pharmacy';

export type HomeSide = 'care' | 'doctors' | 'pharmacy';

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
    const kept = globalThis.localStorage?.getItem(KEY);
    return kept === 'doctors' || kept === 'pharmacy' ? kept : 'care';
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

/** The side that is chosen. Care workers as long as the database doesn't have the chosen one yet (migrations 10 and 12). */
export function useHomeSide(): HomeSide {
  const there = { care: true, doctors: useDoctors(), pharmacy: usePharmacies() };
  const chosen = useSyncExternalStore(subscribe, snapshot, snapshot);
  return there[chosen] ? chosen : 'care';
}
