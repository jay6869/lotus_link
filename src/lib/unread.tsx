import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import { useLiveNotifications } from './hooks';
import { supabase } from './supabase';

type Unread = { alerts: number; messages: number; refresh: () => void };

const UnreadContext = createContext<Unread>({ alerts: 0, messages: 0, refresh: () => {} });

/** Counts unread alerts and chat messages for the tab badge and the bell. */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.user.id ?? null;
  const [alerts, setAlerts] = useState(0);
  const [messages, setMessages] = useState(0);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const [n, b] = await Promise.all([
      supabase.from('notifications').select('id, kind').eq('user_id', uid).is('read_at', null),
      supabase.rpc('my_bookings'),
    ]);
    setAlerts((n.data ?? []).filter((x: { kind: string }) => x.kind !== 'message').length);
    setMessages(((b.data ?? []) as { unread: number }[]).reduce((s, x) => s + (x.unread ?? 0), 0));
  }, [uid]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useLiveNotifications(uid, refresh);

  return <UnreadContext.Provider value={{ alerts, messages, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
