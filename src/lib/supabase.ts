import 'expo-sqlite/localStorage/install';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { setReachable } from './connection';
import { createDemoClient, demoFailNext } from './demo';

export { errorText } from './errors';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Demo mode: with no Supabase settings in .env.local, the app runs on fake
 * sample data kept in memory (see demo.ts). Nothing is saved and it resets on reload.
 */
export const isDemo = !supabaseUrl || !supabaseKey;

// Demo-only QA aid for testing failure paths in a browser (see demo.ts).
if (isDemo && typeof window !== 'undefined') (window as unknown as { __lotusDemo?: object }).__lotusDemo = { failNext: demoFailNext };

/**
 * A weak connection can leave a request hanging for minutes. Give up after a while, so the
 * screen can say so and offer to try again. Photos may take longer than everything else.
 */
const fetchInTime: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (init?.signal) return fetch(input, init);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), url.includes('/storage/') ? 120000 : 20000);
  try {
    const answer = await fetch(input, { ...init, signal: stop.signal });
    setReachable(true);
    return answer;
  } catch (e) {
    setReachable(false);
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

/** Where the sign-in is kept. A browser told to save nothing for this site refuses, so then it lasts until the page is closed. */
function signInStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    localStorage.getItem('');
    return localStorage;
  } catch {
    const kept = new Map<string, string>();
    return {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    };
  }
}

export const supabase: SupabaseClient = isDemo
  ? (createDemoClient() as unknown as SupabaseClient)
  : createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        storage: signInStorage(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: { fetch: fetchInTime },
    });

/**
 * A second way in that is kept in memory only. The "new password" link and the check of the
 * current password use it, so neither is ever saved on the device or takes the place of the
 * account that is signed in here. Null in demo mode.
 */
export function oneTimeClient(): SupabaseClient | null {
  if (isDemo) return null;
  return createClient(supabaseUrl!, supabaseKey!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lotus-link-once' },
    global: { fetch: fetchInTime },
  });
}
