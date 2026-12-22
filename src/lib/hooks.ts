import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { AppState, Platform } from 'react-native';

import { onDemoChange } from './demo';
import { errorText, isDemo, supabase } from './supabase';

const AWAY_MS = 15000;

/** The newest version of something an effect started earlier will call. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Calls back when someone returns to the app (or its browser tab) after a while, and when a
 * browser finds its connection again. Live updates sent in between never arrive, so whatever
 * is on the screen may be old by then.
 */
export function useReturn(onReturn: () => void) {
  const cb = useLatest(onReturn);
  useEffect(() => {
    let left = 0;
    const away = () => {
      if (!left) left = Date.now();
    };
    const back = () => {
      const gone = left ? Date.now() - left : 0;
      left = 0;
      if (gone > AWAY_MS) cb.current();
    };
    if (Platform.OS !== 'web') {
      const sub = AppState.addEventListener('change', (s) => (s === 'active' ? back() : away()));
      return () => sub.remove();
    }
    const seen = () => (document.visibilityState === 'hidden' ? away() : back());
    const online = () => cb.current();
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', online);
    };
  }, [cb]);
}

/**
 * Runs every so often while the screen is in front of someone, for changes that send no alert:
 * a carer takes an offer back, a family cancels a request. null stops it.
 */
export function useEvery(ms: number | null, run: () => void) {
  const cb = useLatest(run);
  useFocusEffect(
    useCallback(() => {
      if (!ms) return;
      const t = setInterval(() => {
        if (Platform.OS === 'web' ? document.visibilityState === 'visible' : AppState.currentState === 'active') cb.current();
      }, ms);
      return () => clearInterval(t);
    }, [cb, ms])
  );
}

/**
 * Loads data when the screen comes into view, with pull-to-refresh, and again when someone
 * comes back to the app on that screen.
 * live: also reload when a new notification arrives for this user (and on any demo change).
 * wait: hold off (keep showing the loading state) until this is false, e.g. while the
 * signed-in person's profile is still loading, so no query runs with a missing id.
 */
export function useData<T>(loader: () => Promise<T>, deps: DependencyList, opts: { live?: string | null; wait?: boolean } = {}) {
  const wait = !!opts.wait;
  const [data, setData] = useState<T | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useLatest(loader);
  // Only the newest load may update the screen (filters can change mid-request).
  const seq = useRef(0);
  const onScreen = useRef(false);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await loaderRef.current();
      if (mine !== seq.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(errorText(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      onScreen.current = !wait;
      if (!wait) load();
      return () => {
        onScreen.current = false;
      };
    }, [load, wait])
  );
  useReturn(() => {
    if (onScreen.current) load();
  });

  useLiveNotifications(opts.live ?? null, load);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { data, setData, loading: data === undefined && !error, refreshing, refresh, reload: load, error };
}

/** Calls onEvent when a notification row is inserted for this user (Supabase Realtime). */
export function useLiveNotifications(userId: string | null, onEvent: () => void) {
  const cb = useLatest(onEvent);
  useEffect(() => {
    if (!userId) return;
    const off = isDemo ? onDemoChange(() => cb.current()) : undefined;
    const ch = supabase
      .channel(`notifications-${userId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => cb.current())
      .subscribe();
    return () => {
      off?.();
      supabase.removeChannel(ch);
    };
  }, [cb, userId]);
}

/** Throws the Supabase error so useData can show it. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}
