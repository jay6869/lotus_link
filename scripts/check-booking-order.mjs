// Checks the booking order used by the Home and Bookings previews.
// Run: node --experimental-strip-types scripts/check-booking-order.mjs
import assert from 'node:assert/strict';
import { carersToBookAgain, nextOfEachPlan, orderActiveBookings, pastBookings, pastWithDoctorVisits, visitsWithoutCarer, withDoctorVisits } from '../src/lib/order.ts';

const now = Date.parse('2026-12-13T10:00:00+05:30');
const at = (h) => new Date(now + h * 3600e3).toISOString();
const b = (id, status, startHours, role = 'carer') => ({ id, role, status, start_at: at(startHours) });

// my_bookings() order: status, then newest start first.
const fromServer = [
  b('ongoing', 'in_progress', -2),
  b('later', 'confirmed', 48),
  b('sooner', 'confirmed', 5),
  b('overdue', 'confirmed', -20),
  b('done', 'completed', -72),
  b('family-side', 'confirmed', 1, 'family'),
];

const carer = orderActiveBookings(fromServer, 'carer', now).map((x) => x.id);
assert.deepEqual(carer, ['ongoing', 'sooner', 'later', 'overdue'], 'in progress, then earliest upcoming, then passed-start confirmed');

const noneOngoing = orderActiveBookings(fromServer.filter((x) => x.id !== 'ongoing'), 'carer', now).map((x) => x.id);
assert.equal(noneOngoing[0], 'sooner', 'the earliest future visit is next when nothing is in progress');

const onlyOverdue = orderActiveBookings([b('overdue', 'confirmed', -20)], 'carer', now);
assert.equal(onlyOverdue[0].status, 'confirmed', 'a passed start time is not treated as finished');

assert.deepEqual(orderActiveBookings(fromServer, 'family', now).map((x) => x.id), ['family-side'], 'scoped by role');
assert.deepEqual(pastBookings(fromServer, 'carer').map((x) => x.id), ['done']);

// Weekly visits: one row per series, but never hide a visit that is under way or overdue.
const weekly = (id, status, startHours, more = {}) => ({ ...b(id, status, startHours, 'family'), plan_id: 'plan', repeat_weekdays: [1], ...more });
const series = orderActiveBookings([weekly('w3', 'confirmed', 340), weekly('w2', 'confirmed', 172), weekly('w1', 'confirmed', 4), weekly('now', 'in_progress', -1), weekly('missed', 'confirmed', -30), b('single', 'confirmed', 60, 'family')], 'family', now);
assert.deepEqual(nextOfEachPlan(series, now).map((x) => x.id), ['now', 'w1', 'single', 'missed']);

// Carers to book again: finished with them, not booked now, each once, latest visit first.
const known = (id, other_id, status, startHours, role = 'family') => ({ ...b(id, status, startHours, role), other_id });
const again = [known('a-old', 'a', 'completed', -400), known('a-new', 'a', 'completed', -100), known('b-done', 'b', 'completed', -50), known('b-next', 'b', 'confirmed', 20), known('c-left', 'c', 'cancelled', -10), known('d-work', 'd', 'completed', -5, 'carer')];
assert.deepEqual(carersToBookAgain(again).map((x) => x.id), ['a-new']);

// Visits that lost their carer: only future ones nobody was asked to take over.
const left = (id, startHours, more = {}) => ({ ...b(id, 'cancelled', startHours, 'family'), carer_cancelled: true, replaced: false, plan_id: null, repeat_weekdays: null, ...more });
const lost = [
  left('later', 50),
  left('soon', 5),
  left('past', -5),
  left('asked', 6, { replaced: true }),
  left('mine', 7, { carer_cancelled: false }),
  // The carer stopped a whole series: one row for it.
  left('stopped-2', 200, { plan_id: 'p2', repeat_weekdays: null }),
  left('stopped-1', 30, { plan_id: 'p2', repeat_weekdays: null }),
  // The series goes on: each missed visit needs someone.
  left('skip-1', 31, { plan_id: 'p3', repeat_weekdays: [2] }),
  left('skip-2', 201, { plan_id: 'p3', repeat_weekdays: [2] }),
];
assert.deepEqual(visitsWithoutCarer(lost, now).map((x) => x.id), ['soon', 'stopped-1', 'skip-1', 'later', 'skip-2']);

// Numbers at a doctor among the care visits.
const line = (id, startHours) => ({ id, queue: { starts_at: at(startHours) } });
const idOf = (x) => (x.kind === 'booking' ? x.b.id : x.v.id);
const care = orderActiveBookings([b('here now', 'in_progress', -2, 'family'), b('tomorrow', 'confirmed', 24, 'family'), b('in an hour', 'confirmed', 1, 'family'), b('overdue', 'confirmed', -20, 'family'), b('older', 'confirmed', -40, 'family')], 'family', now);
assert.deepEqual(withDoctorVisits(care, [line('line is moving', -1), line('clinic tonight', 8)], now).map(idOf), ['here now', 'line is moving', 'in an hour', 'clinic tonight', 'tomorrow', 'overdue', 'older']);
assert.deepEqual(withDoctorVisits(care, [], now).map(idOf), care.map((x) => x.id), 'without doctors nothing changes');
assert.deepEqual(pastWithDoctorVisits([b('last week', 'completed', -170, 'family')], [line('yesterday', -24), line('last month', -700)]).map(idOf), ['yesterday', 'last week', 'last month']);

console.log('booking order: all checks passed');
