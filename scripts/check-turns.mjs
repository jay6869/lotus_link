// Checks when somebody's turn at the clinic comes and when they should leave home.
// Run: node --experimental-strip-types scripts/check-turns.mjs
import assert from 'node:assert/strict';
import { leaveAt, minutesSaved, openness, pace, SETTLE, toFive, turnAt, turnRange } from '../src/lib/turn.ts';

const MIN = 60000;
const now = Date.parse('2026-12-29T17:00:00+05:30');
const iso = (minutes) => new Date(now + minutes * MIN).toISOString();
const line = (more) => ({ starts_at: iso(0), late_minutes: 0, arrived_at: null, minutes_each: 10, ahead: 6, called_at: null, now_number: null, seen: 0, seen_minutes: 0, ...more });
const inMinutes = (ms) => Math.round((ms - now) / MIN);

// Before the doctor comes: the start, plus what the clinic says it runs late, plus everybody before.
assert.equal(inMinutes(turnAt(line({ starts_at: iso(120) }), now)), 180);
assert.equal(inMinutes(turnAt(line({ starts_at: iso(120), late_minutes: 30 }), now)), 210);
assert.equal(inMinutes(turnAt(line({ starts_at: iso(-40) }), now)), 60, 'a doctor who has not come yet can only come from now on');

// Once it runs: the one inside needs the rest of their time, and at least a minute.
assert.equal(inMinutes(turnAt(line({ arrived_at: iso(-20), called_at: iso(-4) }), now)), 56);
assert.equal(inMinutes(turnAt(line({ arrived_at: iso(-60), called_at: iso(-30) }), now)), 51, 'someone who stays long is out any minute');
assert.equal(inMinutes(turnAt(line({ arrived_at: iso(-20), called_at: iso(-4), ahead: 0 }), now)), 0);

// The real pace takes over slowly, and never completely.
assert.equal(pace(line({ seen: 2, seen_minutes: 60 })), 10, 'two patients say nothing yet');
assert.equal(pace(line({ seen: 5, seen_minutes: 100 })), 10 * 0.575 + 20 * 0.425);
assert.ok(pace(line({ seen: 40, seen_minutes: 800 })) < 20 && pace(line({ seen: 40, seen_minutes: 800 })) > 18);
assert.equal(pace(line({ minutes_each: 0 })), 1, 'never nothing');

// The range is wide for a long line and always holds the turn itself.
for (const ahead of [0, 1, 6, 25]) {
  const q = line({ ahead, arrived_at: iso(-20), called_at: iso(-2) });
  const r = turnRange(q, now);
  assert.ok(r.from >= now && r.from <= r.turn && r.turn < r.to, `${ahead} before you`);
}

// Leaving: early enough for a fast line, the way there, and the time to find the room.
const evening = line({ starts_at: iso(120), ahead: 6 });
assert.equal(inMinutes(leaveAt(evening, 30, now)), 180 - 15 - 30 - SETTLE);
assert.ok(leaveAt(evening, 60, now) < leaveAt(evening, 30, now), 'further away means earlier');
assert.equal(minutesSaved(evening, now), 60 - 15 - SETTLE);
assert.equal(minutesSaved(line({ ahead: 0 }), now), 0);

// The lotus opens as the line gets shorter.
const open = [9, 6, 3, 1, 0].map((ahead) => openness(ahead, 10));
assert.ok(open.every((x, i) => i === 0 || x > open[i - 1]) && open.at(-1) === 1 && open[0] >= 0.06);

// Five minutes: rounded for a turn, never later for leaving.
assert.equal(toFive(now + 3 * MIN), now + 5 * MIN);
assert.equal(toFive(now + 4 * MIN, true), now);

console.log('Turn times: ok');
