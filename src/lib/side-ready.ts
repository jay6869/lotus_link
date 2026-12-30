// Parts of the app that need an update of the database. Until it has run, the app leaves such a
// part out instead of showing pages that can't work.
import { useEffect, useSyncExternalStore } from 'react';

import { isDemo, supabase } from './supabase'; // also installs localStorage on phones (expo-sqlite)

/**
 * Asks once whether `table` is there, and remembers a yes on this device under `key`.
 * useReady: true or false, and undefined until the very first answer is in.
 * useSoon: true when it surely isn't there yet, not just when nobody could ask.
 */
export function partOfDatabase(key: string, table: string) {
  let ready: boolean | undefined = isDemo || foundBefore(key) ? true : undefined;
  /** Found, or surely not there. Without a connection it is asked again. */
  let settled = ready === true;
  let asking = false;
  const listeners = new Set<() => void>();

  async function check() {
    if (settled || asking) return;
    asking = true;
    const { error } = await supabase.from(table).select('id').limit(1);
    asking = false;
    settled = !error || error.code === 'PGRST205' || error.code === '42P01';
    ready = !error;
    if (ready) {
      try {
        globalThis.localStorage?.setItem(key, '1');
      } catch {
        // Then the next start asks again.
      }
    }
    listeners.forEach((l) => l());
  }

  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };
  const now = () => ready;
  const notYet = () => settled && ready === false;

  /** Call it signed in: nobody else may ask. */
  function useReady(): boolean | undefined {
    useEffect(() => {
      check();
    });
    return useSyncExternalStore(subscribe, now, now);
  }
  function useSoon(): boolean {
    useReady();
    return useSyncExternalStore(subscribe, notYet, notYet);
  }
  return { useReady, useSoon };
}

function foundBefore(key: string) {
  try {
    return globalThis.localStorage?.getItem(key) === '1';
  } catch {
    return false;
  }
}
