// When somebody's turn at a clinic comes, worked out from how fast the line really moves.
// No runtime imports, so scripts/check-turns.mjs can run it directly.

/** The line of one session, as one number in it sees it. */
export type Queue = {
  starts_at: string;
  late_minutes: number;
  /** When the doctor came. Nobody goes in before that. */
  arrived_at: string | null;
  /** The clinic's own guess of the minutes for one patient. */
  minutes_each: number;
  /** How many go before this number. The one who is inside counts too. */
  ahead: number;
  /** When the person who is inside went in, and their number. */
  called_at: string | null;
  now_number: number | null;
  /** How many the doctor has seen, and the minutes that took in all. */
  seen: number;
  seen_minutes: number;
};

const MIN = 60000;
/** The real pace is never trusted completely: one long patient must not send everybody home. */
const TRUST = 0.85;
/** Minutes to find the room and sit down. */
export const SETTLE = 10;

/** Minutes for one patient: the clinic's guess at first, then more and more what really happens. */
export function pace(q: Queue): number {
  const plan = Math.max(1, q.minutes_each);
  if (q.seen < 3) return plan;
  const real = Math.min(60, Math.max(1, q.seen_minutes / q.seen));
  const weight = Math.min(TRUST, (q.seen / 10) * TRUST);
  return plan * (1 - weight) + real * weight;
}

/** When the turn most likely comes. */
export function turnAt(q: Queue, now: number): number {
  const each = pace(q) * MIN;
  if (!q.arrived_at) return Math.max(new Date(q.starts_at).getTime() + q.late_minutes * MIN, now) + each * q.ahead;
  // Whoever is inside needs the rest of their time, and at least a minute.
  if (q.called_at && q.ahead > 0) return now + Math.max(MIN, new Date(q.called_at).getTime() + each - now) + each * (q.ahead - 1);
  return now + each * q.ahead;
}

/** The turn, and how early or late it may be. The longer the line, the less sure. */
export function turnRange(q: Queue, now: number) {
  const turn = turnAt(q, now);
  const wait = q.ahead * pace(q) * MIN;
  return { from: Math.max(now, turn - 0.25 * wait), turn, to: turn + Math.max(10 * MIN, 0.35 * wait) };
}

/** When to leave home, so that even a fast line doesn't get there first. */
export const leaveAt = (q: Queue, travel: number, now: number) => turnRange(q, now).from - (travel + SETTLE) * MIN;

/** Minutes at home that would have been minutes in the waiting room. */
export const minutesSaved = (q: Queue, now: number) => Math.max(0, Math.round((leaveAt(q, 0, now) - new Date(q.starts_at).getTime()) / MIN));

/** How far the lotus is open: a bud while many are before you, a flower when it is your turn. */
export function openness(ahead: number, number: number): number {
  if (ahead <= 0) return 1;
  const before = Math.max(1, number - 1);
  return Math.min(0.92, Math.max(0.06, 1 - ahead / (before + 1)));
}

/** To five minutes: nobody can promise 6:07. A time to leave is never rounded up. */
export const toFive = (ms: number, down = false) => (down ? Math.floor : Math.round)(ms / (5 * MIN)) * 5 * MIN;
