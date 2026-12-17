// One availability switch for the whole app. Home and Jobs both show it; this
// keeps them in step, blocks double writes, checks the server's answer and puts
// the last confirmed value back if saving fails.
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { supabase } from './supabase';

type State = {
  /** Value being saved, shown while pending. */
  wanted: boolean | null;
  /** Last value the server confirmed in this session (until a reload catches up). */
  confirmed: boolean | null;
  pending: boolean;
  error: string | null;
};

let state: State = { wanted: null, confirmed: null, pending: false, error: null };
const subscribers = new Set<() => void>();
const emit = () => subscribers.forEach((fn) => fn());

const subscribe = (fn: () => void) => {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
};
const snapshot = () => state;

export function useAvailability(providerId: string | null, serverValue: boolean | undefined, onSaved?: () => void) {
  // The store replaces `state` on every change, so React (and the compiler) see each update.
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);

  // Once a reload shows the saved value, the server is the truth again.
  useEffect(() => {
    if (!state.pending && state.confirmed != null && serverValue === state.confirmed) {
      state = { ...state, confirmed: null };
      emit();
    }
  }, [serverValue]);

  const value = s.pending && s.wanted != null ? s.wanted : (s.confirmed ?? serverValue ?? false);

  const set = useCallback(
    async (v: boolean) => {
      if (!providerId || state.pending) return;
      state = { ...state, wanted: v, pending: true, error: null };
      emit();
      const { error } = await supabase.from('providers').update({ available_now: v }).eq('id', providerId);
      if (error) {
        state = { ...state, wanted: null, pending: false, error: v ? "Couldn't turn availability on. Check your connection and try again." : "Couldn't turn availability off. Check your connection and try again." };
      } else {
        state = { wanted: null, confirmed: v, pending: false, error: null };
      }
      emit();
      if (!error) onSaved?.();
    },
    [providerId, onSaved]
  );

  return { value, pending: s.pending, error: s.error, set };
}
