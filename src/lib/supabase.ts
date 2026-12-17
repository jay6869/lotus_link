import 'expo-sqlite/localStorage/install';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { createDemoClient, demoFailNext } from './demo';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Demo mode: with no Supabase settings in .env.local, the app runs on fake
 * sample data kept in memory (see demo.ts). Nothing is saved and it resets on reload.
 */
export const isDemo = !supabaseUrl || !supabaseKey;

// Demo-only QA aid for testing failure paths in a browser (see demo.ts).
if (isDemo && typeof window !== 'undefined') (window as unknown as { __lotusDemo?: object }).__lotusDemo = { failNext: demoFailNext };

export const supabase: SupabaseClient = isDemo
  ? (createDemoClient() as unknown as SupabaseClient)
  : createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        storage: localStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });

/** Turns a Supabase/Postgres error into a sentence for the user. */
export function errorText(e: unknown): string {
  if (!e) return 'Something went wrong.';
  if (typeof e === 'string') return e;
  const msg = (e as { message?: string }).message;
  return msg ?? 'Something went wrong.';
}
