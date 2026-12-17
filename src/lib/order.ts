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

/** Finished and cancelled bookings for one role, most recent first. */
export function pastBookings<B extends Active>(list: B[], role: B['role']): B[] {
  return list
    .filter((b) => b.role === role && (b.status === 'completed' || b.status === 'cancelled'))
    .sort((x, y) => new Date(y.start_at).getTime() - new Date(x.start_at).getTime());
}
