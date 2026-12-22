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

export const supabase: SupabaseClient = isDemo
  ? (createDemoClient() as unknown as SupabaseClient)
  : createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        storage: localStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: { fetch: fetchInTime },
    });
