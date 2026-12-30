import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import type { AdminStats } from './care';
import { useLiveNotifications, useReturn } from './hooks';
import { supabase } from './supabase';

type Unread = {
  alerts: number;
  messages: number;
  /** For reviewers: carers, doctors and pharmacies waiting for a decision, new documents of approved carers, and open reports. */
  reviews: number;
  setReviews: (n: number) => void;
  refresh: () => void;
};

const UnreadContext = createContext<Unread>({ alerts: 0, messages: 0, reviews: 0, setReviews: () => {}, refresh: () => {} });

export const waitingReviews = (s: AdminStats, added: number) => s.to_review + s.open_reports + (s.doctors_to_review ?? 0) + (s.pharmacies_to_review ?? 0) + added;

/** How many approved carers sent a document that nobody has looked at yet. */
const withNewDocuments = (rows: { provider_id: string; provider: { status: string } | null }[]) => new Set(rows.filter((x) => x.provider?.status === 'approved').map((x) => x.provider_id)).size;

/** false once we know the database is from before update 8, which brought my_unread(). */
let quickCount: boolean | undefined;

/**
 * The two numbers for the tab bar. The database adds them up itself; before update 8 the app has to
 * fetch every unread alert and every booking it ever had to do the same.
 */
async function unreadCounts(uid: string): Promise<{ alerts?: number; messages?: number }> {
  if (quickCount !== false) {
    const { data, error } = await supabase.rpc('my_unread');
    const row = (Array.isArray(data) ? data[0] : data) as { alerts: number; messages: number } | null;
    if (!error && row) {
      quickCount = true;
      return row;
    }
    if (error?.code !== 'PGRST202') return {};
    quickCount = false;
  }
  const [n, b] = await Promise.all([
    supabase.from('notifications').select('id, kind').eq('user_id', uid).is('read_at', null),
    supabase.rpc('my_bookings'),
  ]);
  return {
    alerts: n.data ? n.data.filter((x: { kind: string }) => x.kind !== 'message').length : undefined,
    messages: b.data ? (b.data as { unread: number }[]).reduce((sum, x) => sum + (x.unread ?? 0), 0) : undefined,
  };
}

/** Counts unread alerts and chat messages for the tab badge and the bell, and a reviewer's open work. */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const uid = session?.user.id ?? null;
  const reviewer = !!profile?.is_admin;
  const [alerts, setAlerts] = useState(0);
  const [messages, setMessages] = useState(0);
  const [reviews, setReviews] = useState(0);

  const refresh = useCallback(async () => {
    if (!uid) {
      setAlerts(0);
      setMessages(0);
      setReviews(0);
      return;
    }
    const [count, s, d] = await Promise.all([
      unreadCounts(uid),
      reviewer ? supabase.rpc('admin_stats') : null,
      reviewer ? supabase.from('provider_documents').select('provider_id, provider:providers(status)').eq('status', 'pending').limit(200) : null,
    ]);
    // Without a connection the last known numbers stay.
    if (count.alerts != null) setAlerts(count.alerts);
    if (count.messages != null) setMessages(count.messages);
    if (s?.data) setReviews(waitingReviews(s.data as AdminStats, withNewDocuments((d?.data ?? []) as unknown as Parameters<typeof withNewDocuments>[0])));
  }, [uid, reviewer]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useLiveNotifications(uid, refresh);
  useReturn(refresh);

  return <UnreadContext.Provider value={{ alerts, messages, reviews, setReviews, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
