import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { ApplicationStatus } from './care';
import { reviewerAway, setReviewerAway } from './prefs';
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
  refreshProfile: () => Promise<void>;
  setMode: (m: Mode) => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  providerStatus: null,
  loading: true,
  refreshProfile: async () => {},
  setMode: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [providerStatus, setProviderStatus] = useState<ApplicationStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setProviderStatus(null);
      return;
    }
    const [{ data }, { data: prov }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, is_admin, avatar_url, emergency_name, emergency_phone, mode')
        .eq('id', s.user.id)
        .single(),
      supabase.from('providers').select('status').eq('id', s.user.id).maybeSingle(),
    ]);
    const mode: Mode = data?.is_admin && !reviewerAway(data.id) ? 'reviewer' : data?.mode === 'carer' ? 'carer' : 'family';
    setProfile(data ? { ...data, mode } : null);
    setProviderStatus((prov?.status as ApplicationStatus) ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      loadProfile(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const refreshProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const isReviewer = !!profile?.is_admin;
  const setMode = useCallback(
    async (mode: Mode) => {
      // Right after sign-up the session may not be in state yet, so ask Supabase.
      const s = session ?? (await supabase.auth.getSession()).data.session;
      if (!s) return;
      setProfile((p) => (p ? { ...p, mode } : p));
      if (isReviewer) setReviewerAway(mode === 'reviewer' ? null : s.user.id);
      // The database only knows family and carer.
      if (mode !== 'reviewer') await supabase.from('profiles').update({ mode }).eq('id', s.user.id);
      await loadProfile(s);
    },
    [session, loadProfile, isReviewer]
  );

  return (
    <AuthContext.Provider value={{ session, profile, providerStatus, loading, refreshProfile, setMode }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
