// Checks the sums behind "your turn" and "leave home at" (src/lib/turns.ts).
//   node --experimental-strip-types scripts/check-turns.mjs
import assert from 'node:assert/strict';
import { leaveAt, minutesSaved, openness, pace, toFive, turnAt, turnRange } from '../src/lib/turns.ts';

const at = (hhmm) => new Date(`2027-01-05T${hhmm}:00+05:30`).getTime();
const iso = (hhmm) => new Date(at(hhmm)).toISOString();
const min = (ms) => Math.round(ms / 60000);
const q = (x = {}) => ({ starts_at: iso('16:30'), late_minutes: 0, arrived_at: null, minutes_each: 8, ahead: 11, called_at: null, seen: 0, seen_minutes: 0, ...x });

let n = 0;
const check = (name, fn) => {
  fn();
  n++;
  void name;
};

check('before the doctor comes, the plan decides', () => assert.equal(min(turnAt(q(), at('14:00')) - at('16:30')), 88));
check('a doctor who is 45 minutes late moves the turn by 45 minutes', () => assert.equal(min(turnAt(q({ late_minutes: 45 }), at('16:00')) - at('16:30')), 133));
check('past the planned time with no doctor, the turn keeps moving', () => assert.equal(min(turnAt(q(), at('17:10')) - at('17:10')), 88));
check('someone inside for 5 of 8 minutes leaves 3', () => assert.equal(min(turnAt(q({ arrived_at: iso('16:30'), called_at: iso('16:55'), ahead: 2 }), at('17:00')) - at('17:00')), 11));
check('someone inside for longer than planned still counts a minute', () => assert.equal(min(turnAt(q({ arrived_at: iso('16:30'), called_at: iso('16:40'), ahead: 1 }), at('17:00')) - at('17:00')), 1));
check('nobody before us: now', () => assert.equal(turnAt(q({ arrived_at: iso('16:30'), ahead: 0 }), at('17:00')), at('17:00')));
check('two people are too few to change the pace', () => assert.equal(pace(q({ seen: 2, seen_minutes: 40 })), 8));
check('a slow evening slows the pace', () => assert.ok(pace(q({ seen: 6, seen_minutes: 90 })) > 11));
check('more people, more trust in the real pace', () => assert.ok(pace(q({ seen: 10, seen_minutes: 150 })) > pace(q({ seen: 4, seen_minutes: 60 }))));
check('the pace stays between the plan and what happens', () => {
  for (const seen of [3, 5, 10, 40]) for (const real of [2, 8, 20]) {
    const p = pace(q({ seen, seen_minutes: seen * real }));
    assert.ok(p >= Math.min(8, real) - 1e-9 && p <= Math.max(8, real) + 1e-9);
  }
});
check('the range holds the turn and never starts in the past', () => {
  for (const ahead of [0, 1, 5, 30]) for (const now of ['15:00', '16:31', '18:00']) {
    const r = turnRange(q({ ahead }), at(now));
    assert.ok(r.from >= at(now) && r.from <= r.turn && r.turn < r.to);
  }
});
check('leaving covers the way there and ten minutes to settle', () => {
  const now = at('14:00');
  assert.equal(min(turnRange(q(), now).from - leaveAt(q(), 40, now)), 50);
});
check('fewer people ahead never means leaving later', () => {
  let last = Infinity;
  for (let ahead = 30; ahead >= 0; ahead--) {
    const l = leaveAt(q({ ahead }), 30, at('14:00'));
    assert.ok(l <= last);
    last = l;
  }
});
check('time to leave is rounded down, the turn to the nearest', () => {
  assert.equal(toFive(at('16:58'), true), at('16:55'));
  assert.equal(toFive(at('16:58')), at('17:00'));
});
check('the first number saves nothing', () => assert.equal(minutesSaved(q({ ahead: 0 }), at('14:00')), 0));
check('number 12 saves about an hour', () => assert.equal(minutesSaved(q(), at('14:00')), 56));
check('the flower opens as people go in', () => {
  let last = 0;
  for (let ahead = 11; ahead >= 0; ahead--) {
    const o = openness(ahead, 12);
    assert.ok(o >= last && o <= 1);
    last = o;
  }
  assert.equal(last, 1);
});
console.log(`${n} checks, all fine.`);
