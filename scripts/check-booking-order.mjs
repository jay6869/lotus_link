// Checks the booking order used by the Home and Bookings previews.
// Run: node --experimental-strip-types scripts/check-booking-order.mjs
import assert from 'node:assert/strict';
import { orderActiveBookings, pastBookings } from '../src/lib/order.ts';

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

console.log('booking order: all checks passed');
