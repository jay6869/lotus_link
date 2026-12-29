// Ordering for booking previews. my_bookings() sorts start times newest first
// within each status, which suits history but not "what is next".
// No runtime imports, so scripts/check-booking-order.mjs can run it directly.
import type { MyBooking } from './care';

type Active = Pick<MyBooking, 'role' | 'status' | 'start_at'>;

/**
 * One role's active bookings in the order a person needs them:
 * 1. visits in progress,
 * 2. confirmed visits that start in the future, earliest first,
 * 3. confirmed visits whose start time has passed (most recent first).
 * A passed start time never means the visit happened: those keep their real
 * date and "Confirmed" status, and stay reachable.
 */
export function orderActiveBookings<B extends Active>(list: B[], role: B['role'], now: number = Date.now()): B[] {
  const rank = (b: B) => (b.status === 'in_progress' ? 0 : new Date(b.start_at).getTime() >= now ? 1 : 2);
  return list
    .filter((b) => b.role === role && (b.status === 'in_progress' || b.status === 'confirmed'))
    .map((b) => ({ b, r: rank(b), t: new Date(b.start_at).getTime() }))
    .sort((x, y) => x.r - y.r || (x.r === 2 ? y.t - x.t : x.t - y.t))
    .map((x) => x.b);
}

/**
 * Weekly visits are booked two weeks ahead. Lists show the next one of each series;
 * the booking screen has the rest. Visits under way or overdue always stay.
 */
export function nextOfEachPlan<B extends Active & Pick<MyBooking, 'plan_id'>>(list: B[], now: number = Date.now()): B[] {
  const seen = new Set<string>();
  return list.filter((b) => {
    if (!b.plan_id || b.status !== 'confirmed' || new Date(b.start_at).getTime() < now) return true;
    if (seen.has(b.plan_id)) return false;
    seen.add(b.plan_id);
    return true;
  });
}

type Line = { queue: { starts_at: string } };
type Entry<B, V> = { kind: 'booking'; b: B } | { kind: 'visit'; v: V };
const timeOf = <B extends Active, V extends Line>(x: Entry<B, V>) => new Date(x.kind === 'booking' ? x.b.start_at : x.v.queue.starts_at).getTime();
const entries = <B, V>(care: B[], doctor: V[]): Entry<B, V>[] => [...care.map((b) => ({ kind: 'booking' as const, b })), ...doctor.map((v) => ({ kind: 'visit' as const, v }))];

/**
 * Care visits and numbers at a doctor in one list: a carer who is there now first, then everything by its
 * start (a line that is moving started before now, so it is on top), then care visits whose start has passed.
 */
export function withDoctorVisits<B extends Active, V extends Line>(care: B[], doctor: V[], now: number = Date.now()): Entry<B, V>[] {
  const rank = (x: Entry<B, V>) => (x.kind === 'visit' ? 1 : x.b.status === 'in_progress' ? 0 : new Date(x.b.start_at).getTime() >= now ? 1 : 2);
  return entries(care, doctor)
    .map((x, i) => ({ x, i, r: rank(x), t: timeOf(x) }))
    .sort((a, b) => a.r - b.r || (a.r === 1 ? a.t - b.t : 0) || a.i - b.i)
    .map((e) => e.x);
}

/** The same for what is over, the latest on top. */
export const pastWithDoctorVisits = <B extends Active, V extends Line>(care: B[], doctor: V[]): Entry<B, V>[] => entries(care, doctor).sort((a, b) => timeOf(b) - timeOf(a));

type Known = Active & Pick<MyBooking, 'id' | 'other_id'>;

/** The latest finished visit with each carer who isn't booked at the moment, to book again from. */
export function carersToBookAgain<B extends Known>(list: B[]): B[] {
  const busy = new Set(list.filter((b) => b.role === 'family' && (b.status === 'confirmed' || b.status === 'in_progress')).map((b) => b.other_id));
  const seen = new Set<string>();
  return pastBookings(list, 'family').filter((b) => {
    if (b.status !== 'completed' || busy.has(b.other_id) || seen.has(b.other_id)) return false;
    seen.add(b.other_id);
    return true;
  });
}

/** Visits still to come that the carer cancelled and nobody else has been asked for (one per series). */
export function visitsWithoutCarer<B extends Active & Pick<MyBooking, 'plan_id' | 'carer_cancelled' | 'replaced' | 'repeat_weekdays'>>(list: B[], now: number = Date.now()): B[] {
  const seen = new Set<string>();
  return list
    .filter((b) => b.role === 'family' && b.status === 'cancelled' && b.carer_cancelled && !b.replaced && new Date(b.start_at).getTime() > now)
    .sort((x, y) => new Date(x.start_at).getTime() - new Date(y.start_at).getTime())
    .filter((b) => {
      // The series goes on: only this visit needs someone.
      if (!b.plan_id || b.repeat_weekdays?.length) return true;
      if (seen.has(b.plan_id)) return false;
      seen.add(b.plan_id);
      return true;
    });
}

/** Finished and cancelled bookings for one role, most recent first. */
export function pastBookings<B extends Active>(list: B[], role: B['role']): B[] {
  return list
    .filter((b) => b.role === role && (b.status === 'completed' || b.status === 'cancelled'))
    .sort((x, y) => new Date(y.start_at).getTime() - new Date(x.start_at).getTime());
}
