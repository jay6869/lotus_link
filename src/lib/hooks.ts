import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

import { onDemoChange } from './demo';
import { errorText, isDemo, supabase } from './supabase';

/**
 * Loads data when the screen comes into view, with pull-to-refresh.
 * live: also reload when a new notification arrives for this user (and on any demo change).
 * wait: hold off (keep showing the loading state) until this is false, e.g. while the
 * signed-in person's profile is still loading, so no query runs with a missing id.
 */
export function useData<T>(loader: () => Promise<T>, deps: DependencyList, opts: { live?: string | null; wait?: boolean } = {}) {
  const wait = !!opts.wait;
  const [data, setData] = useState<T | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  // Only the newest load may update the screen (filters can change mid-request).
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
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
  }, deps);

  useFocusEffect(
    useCallback(() => {
      if (!wait) load();
    }, [load, wait])
  );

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
  const cb = useRef(onEvent);
  cb.current = onEvent;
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
  }, [userId]);
}

/** Throws the Supabase error so useData can show it. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}
