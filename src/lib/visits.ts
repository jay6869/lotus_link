// The family's bookings, with two things the list function leaves out: which finished
// visits still wait for the family's yes, and who cancelled (the database only says so
// itself after migration 5).
import type { BookingStatus, MyBooking } from './care';
import { must } from './hooks';
import { supabase } from './supabase';

export type Visit = MyBooking & { to_confirm: boolean };
type Row = { id: string; provider_id: string; status: BookingStatus; cancelled_by: string | null; completed_at: string | null; family_confirmed_at?: string | null };

/** After two weeks nobody remembers how the visit went, so stop asking. */
const ASK_FOR = 14 * 86400000;

export async function familyVisits(uid: string): Promise<Visit[]> {
  const [list, rows] = await Promise.all([
    supabase.rpc('my_bookings'),
    supabase.from('bookings').select('id, provider_id, status, cancelled_by, completed_at, family_confirmed_at').eq('seeker_id', uid),
  ]);
  const all = (must(list) as MyBooking[]).filter((b) => b.role === 'family');
  const byId = new Map((must(rows) as Row[]).map((r) => [r.id, r]));
  return all.map((b) => {
    const r = byId.get(b.id);
    return {
      ...b,
      to_confirm: !!r && b.status === 'completed' && !r.family_confirmed_at && !!r.completed_at && Date.now() - new Date(r.completed_at).getTime() < ASK_FOR,
      carer_cancelled: b.carer_cancelled ?? (!!r && b.status === 'cancelled' && r.cancelled_by === r.provider_id),
      replaced: b.replaced ?? all.some((x) => x.status !== 'cancelled' && x.provider_type === b.provider_type && x.created_at > b.created_at),
    };
  });
}

const DAY = 86400000;
/** Phone numbers are for the visit and the day after it, for something left behind. */
export const numberShared = (b: { status: string; completed_at: string | null }, now: number) =>
  b.status === 'confirmed' || b.status === 'in_progress' || (b.status === 'completed' && !!b.completed_at && now - new Date(b.completed_at).getTime() < DAY);

/** The only carer who was asked can't come, and nobody else has been asked yet. */
export const saidNo = (r: { declined_by?: string | null; target_provider_id?: string | null }) => !!r.declined_by && r.declined_by === r.target_provider_id;

/** Offers a family can still choose from. A carer who took an offer back doesn't count. */
export const offersOf = (r: { responses: { status: string }[] }) => r.responses.filter((x) => x.status === 'interested').length;
