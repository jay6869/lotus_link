// Book again, weekly visits and finding another carer.
//
// Weekly visits, one-tap booking and replacements need migration 5. Until it has run
// on the project's database, useRepeatCare() is false and the screens leave those
// parts out; booking the same carer again still works as an ordinary direct request.
import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';

import type { BookingStatus } from './care';
import { must } from './hooks';
import { errorText, isDemo, supabase } from './supabase';

let ready: boolean | undefined = isDemo ? true : undefined;
let asking = false;
const listeners = new Set<() => void>();

/** Asks once whether the database has the weekly visits table. Call it signed in. */
async function check() {
  if (ready !== undefined || asking) return;
  asking = true;
  const { error } = await supabase.from('care_plans').select('id').limit(1);
  asking = false;
  if (!error) ready = true;
  // Table not found. Anything else (offline, signed out) is asked again next time.
  else if (error.code === 'PGRST205' || error.code === '42P01') ready = false;
  if (ready !== undefined) listeners.forEach((l) => l());
}

/** The same answer for code that can wait for it. */
export async function hasRepeatCare(): Promise<boolean> {
  if (ready === undefined) await check();
  return ready === true;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => ready === true;

export function useRepeatCare(): boolean {
  useEffect(() => {
    check();
  }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

const missing = (e: { code?: string } | null) => e?.code === 'PGRST202';

const HOUR = 3600 * 1000;
let toppedUp = 0;
/**
 * The database adds the next weekly visits whenever one ends. This covers a series
 * where nobody ended a visit for a while. Never blocks or shows an error.
 */
export async function topUpPlans() {
  if (!ready || Date.now() - toppedUp < HOUR) return;
  toppedUp = Date.now();
  const { error } = await supabase.rpc('top_up_my_plans');
  if (error) toppedUp = 0;
}

export type Contact = { id: string; full_name: string; avatar_url: string | null; phone: string | null; emergency_name: string | null; emergency_phone: string | null };

/** The other person on a booking. Their numbers are there until a day after the visit. */
export async function bookingContact(bookingId: string, otherId: string): Promise<Contact> {
  const r = await supabase.rpc('booking_contact', { p_booking: bookingId });
  if (!missing(r.error)) {
    const row = (must(r) as Contact[])[0];
    if (!row) throw new Error('Booking not found.');
    return row;
  }
  return must(await supabase.from('profiles').select('id, full_name, avatar_url, phone, emergency_name, emergency_phone').eq('id', otherId).single()) as Contact;
}

/**
 * Sends the visit to other carers nearby and opens the new request. Returns what went
 * wrong, or null. The carer who left is not asked again. A booking that is still
 * confirmed (the carer did not come) is cancelled.
 */
export async function findAnotherCarer(b: { id: string; request_id: string; status: BookingStatus }): Promise<string | null> {
  const { data, error } = await supabase.rpc('replace_carer', { p_booking: b.id });
  if (missing(error)) {
    if (b.status === 'confirmed') {
      const c = await supabase.rpc('update_booking', { p_booking: b.id, p_action: 'cancel', p_reason: 'Carer did not come' });
      if (c.error) return errorText(c.error);
    }
    router.push(`/request/new?like=${b.request_id}`);
  } else if (error) return errorText(error);
  else router.push(`/request/${data as string}`);
  return null;
}
