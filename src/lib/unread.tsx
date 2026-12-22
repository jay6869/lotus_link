import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import type { AdminStats } from './care';
import { useLiveNotifications } from './hooks';
import { supabase } from './supabase';

type Unread = {
  alerts: number;
  messages: number;
  /** For reviewers: carers waiting for a decision plus open reports. */
  reviews: number;
  setReviews: (n: number) => void;
  refresh: () => void;
};

const UnreadContext = createContext<Unread>({ alerts: 0, messages: 0, reviews: 0, setReviews: () => {}, refresh: () => {} });

export const waitingReviews = (s: AdminStats) => s.to_review + s.open_reports;

/** Counts unread alerts and chat messages for the tab badge and the bell, and a reviewer's open work. */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const uid = session?.user.id ?? null;
  const reviewer = !!profile?.is_admin;
  const [alerts, setAlerts] = useState(0);
  const [messages, setMessages] = useState(0);
  const [reviews, setReviews] = useState(0);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const [n, b, s] = await Promise.all([
      supabase.from('notifications').select('id, kind').eq('user_id', uid).is('read_at', null),
      supabase.rpc('my_bookings'),
      reviewer ? supabase.rpc('admin_stats') : null,
    ]);
    setAlerts((n.data ?? []).filter((x: { kind: string }) => x.kind !== 'message').length);
    setMessages(((b.data ?? []) as { unread: number }[]).reduce((sum, x) => sum + (x.unread ?? 0), 0));
    if (s?.data) setReviews(waitingReviews(s.data as AdminStats));
  }, [uid, reviewer]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useLiveNotifications(uid, refresh);

  return <UnreadContext.Provider value={{ alerts, messages, reviews, setReviews, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
