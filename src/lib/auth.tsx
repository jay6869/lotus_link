import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { forgetPages } from './after-sign-in';
import type { ApplicationStatus } from './care';
import { clearDrafts } from './draft';
import { errorText, isOffline } from './errors';
import { reviewerAway, setReviewerAway } from './prefs';
import { forgetPushOnSignOut } from './push';
import { hasRepeatCare } from './repeat-care';
import { supabase } from './supabase';

/** The side of the app someone is using. Only reviewers (is_admin) can be on the review side, and they start there. */
export type Mode = 'family' | 'carer' | 'reviewer';

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  is_admin: boolean;
  avatar_url: string | null;
  emergency_name: string | null;
  emergency_phone: string | null;
  mode: Mode;
};

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  /** Status of my carer application, or null if I never started one. */
  providerStatus: ApplicationStatus | null;
  loading: boolean;
  /** Why the account could not be opened (no connection, server down). Null once it has been. */
  problem: string | null;
  /** Try opening the account again. */
  retry: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** Returns a message when the switch could not be saved. */
  setMode: (m: Mode) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  providerStatus: null,
  loading: true,
  problem: null,
  retry: async () => {},
  refreshProfile: async () => {},
  setMode: async () => null,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [providerStatus, setProviderStatus] = useState<ApplicationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  /** Whose profile is on the screen now. */
  const shown = useRef<string | null>(null);
  /** Only the newest load may change the screen (someone can sign out while one is on its way). */
  const seq = useRef(0);

  const loadProfile = useCallback(async (s: Session | null) => {
    const mine = ++seq.current;
    if (!s) {
      shown.current = null;
      setProfile(null);
      setProviderStatus(null);
      setProblem(null);
      return;
    }
    hasRepeatCare(); // Asked now, so pages don't change their words a moment after they open.
    const [me, prov] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, is_admin, avatar_url, emergency_name, emergency_phone, mode')
        .eq('id', s.user.id)
        .maybeSingle(),
      supabase.from('providers').select('status').eq('id', s.user.id).maybeSingle(),
    ]);
    if (mine !== seq.current) return;
    const error = me.error ?? prov.error;
    if (error) {
      // A missed refresh keeps what is already there; only the first load can't go on without it.
      if (shown.current !== s.user.id) setProblem(errorText(error));
      return;
    }
    const data = me.data;
    if (!data) {
      // The account was deleted on another device. The saved sign-in is no use any more.
      await supabase.auth.signOut({ scope: 'local' });
      return;
    }
    const mode: Mode = data.is_admin && !reviewerAway(data.id) ? 'reviewer' : data.mode === 'carer' ? 'carer' : 'family';
    shown.current = data.id;
    setProfile({ ...data, mode });
    setProviderStatus((prov.data?.status as ApplicationStatus) ?? null);
    setProblem(null);
  }, []);

  /** Finds out who is signed in on this phone or browser. */
  const open = useCallback(async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      // The saved sign-in needs renewing and there is no connection: they are still signed in.
      if (error && isOffline(error)) return setProblem(errorText(error));
      setSession(data.session);
      await loadProfile(data.session);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [loadProfile]);

  useEffect(() => {
    open();
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'INITIAL_SESSION') return; // open() does this one, and knows why it failed
      setSession(s);
      loadProfile(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [open, loadProfile]);

  const refreshProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const isReviewer = !!profile?.is_admin;
  const setMode = useCallback(
    async (mode: Mode) => {
      // Right after sign-up the session may not be in state yet, so ask Supabase.
      const s = session ?? (await supabase.auth.getSession()).data.session;
      if (!s) return null;
      setProfile((p) => (p ? { ...p, mode } : p));
      if (isReviewer) setReviewerAway(mode === 'reviewer' ? null : s.user.id);
      // The database only knows family and carer.
      const { error } = mode === 'reviewer' ? { error: null } : await supabase.from('profiles').update({ mode }).eq('id', s.user.id);
      await loadProfile(s);
      if (!error) return null;
      // Not saved: the reload above failed too when there is no connection, so put the old side back here.
      setProfile((p) => (p && profile ? { ...p, mode: profile.mode } : p));
      return errorText(error);
    },
    [session, loadProfile, isReviewer, profile]
  );

  const signOut = useCallback(async () => {
    forgetPages();
    clearDrafts();
    setReviewerAway(null);
    // Stop this phone's alerts first (it needs the sign-in), but don't wait long for a bad connection.
    await Promise.race([forgetPushOnSignOut(), new Promise((r) => setTimeout(r, 3000))]);
    // "local" ends it on this device even without a connection, and leaves other devices signed in.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    setSession(null);
    await loadProfile(null);
  }, [loadProfile]);

  return (
    <AuthContext.Provider value={{ session, profile, providerStatus, loading, problem, retry: open, refreshProfile, setMode, signOut }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
