// When is it our turn at the doctor? Plain sums, with no app code around them, so
// scripts/check-turns.mjs can test them.
//
// A channelling number says nothing about time: number 12 can mean 5 PM or 9 PM. The clinic
// taps "The doctor is here" and "Next", and from that the app works out how long each person
// really takes tonight, when the turn comes, and when to leave home for it.

export type Queue = {
  /** When the session is planned to start. */
  starts_at: string;
  /** Minutes the clinic says the doctor is behind. */
  late_minutes: number;
  /** When the doctor really came, or null. */
  arrived_at: string | null;
  /** Minutes the doctor plans for each person. */
  minutes_each: number;
  /** People before us who have not been seen yet, with the one inside now. */
  ahead: number;
  /** When the person who is inside now went in, or null when the room is empty. */
  called_at: string | null;
  /** People already seen, and the minutes they took together. */
  seen: number;
  seen_minutes: number;
};

const MIN = 60000;
/** From this many people on, tonight's real pace counts for something. */
const ENOUGH = 3;
/** At this many people it counts as much as it ever will. */
const SURE = 10;
/** The most the real pace counts, so one odd evening can't run away with the time. */
const MOST = 0.85;

/** Minutes for one person: what the clinic planned, moving to what really happens tonight. */
export function pace(q: Pick<Queue, 'minutes_each' | 'seen' | 'seen_minutes'>): number {
  const planned = Math.max(1, q.minutes_each);
  if (q.seen < ENOUGH) return planned;
  const real = Math.min(60, Math.max(1, q.seen_minutes / q.seen));
  const weight = Math.min(MOST, (q.seen / SURE) * MOST);
  return planned * (1 - weight) + real * weight;
}

/** When our turn should come. */
export function turnAt(q: Queue, now: number): number {
  const each = pace(q) * MIN;
  if (!q.arrived_at) {
    // The doctor isn't here yet. Past the planned time, nobody can start before now.
    const start = Math.max(new Date(q.starts_at).getTime() + q.late_minutes * MIN, now);
    return start + each * q.ahead;
  }
  if (q.called_at && q.ahead > 0) {
    // Someone is inside: what is left of their time (never less than a minute), then everyone after them.
    const left = Math.max(MIN, new Date(q.called_at).getTime() + each - now);
    return now + left + each * (q.ahead - 1);
  }
  return now + each * q.ahead;
}

/** The earliest and latest it is likely to be: people miss their turn, and people take longer. */
export function turnRange(q: Queue, now: number): { from: number; turn: number; to: number } {
  const turn = turnAt(q, now);
  const wait = q.ahead * pace(q) * MIN;
  return { from: Math.max(now, turn - wait * 0.25), turn, to: turn + Math.max(10 * MIN, wait * 0.35) };
}

/** Minutes to find the room and sit down. */
export const SETTLE = 10;

/** When to leave home: early enough for the earliest the turn is likely to come. */
export function leaveAt(q: Queue, travelMinutes: number, now: number): number {
  return turnRange(q, now).from - (travelMinutes + SETTLE) * MIN;
}

/** To the nearest five minutes, because the sums are never better than that. Leaving is rounded down. */
export const toFive = (t: number, down = false) => (down ? Math.floor(t / (5 * MIN)) : Math.round(t / (5 * MIN))) * 5 * MIN;

/**
 * Minutes saved by waiting at home, compared with being there when the session starts,
 * which is what people do when nobody can tell them the time.
 */
export function minutesSaved(q: Queue, now: number): number {
  const there = leaveAt(q, 0, now);
  return Math.max(0, Math.round((there - new Date(q.starts_at).getTime()) / MIN));
}

/** How far the flower on the visit page has opened: 0 far away, 1 when it is our turn. */
export function openness(ahead: number, number: number): number {
  if (ahead <= 0) return 1;
  const before = Math.max(1, number - 1);
  return Math.min(0.92, Math.max(0.06, 1 - ahead / (before + 1)));
}
