// Doctor visits: a number at a clinic, the live line, and when to leave home.
//
// This side needs migration 10. Until it has run on the project's database, useDoctors() is
// false and the app shows only care workers.
import { useEffect, useSyncExternalStore } from 'react';

import type { IconName, Tone } from '@/components/ui';
import { DISTRICTS, formatTime, startOfDay, whenText, type BookingStatus, type RequestStatus } from './care';
import { GONE } from './errors';
import { must } from './hooks';
import { tr, trf } from './i18n';
import { isDemo, supabase } from './supabase'; // also installs localStorage on phones (expo-sqlite)
import { leaveAt, minutesSaved, pace, toFive, turnRange, type Queue } from './turn';

export type Specialty = 'general' | 'child' | 'elders' | 'heart' | 'diabetes' | 'women' | 'eye' | 'ent' | 'skin' | 'bones' | 'teeth' | 'mind' | 'other';
export type DoctorStatus = 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'suspended';
export type SessionStatus = 'open' | 'ended' | 'cancelled';
export type VisitStatus = 'booked' | 'here' | 'inside' | 'seen' | 'missed' | 'cancelled';

export type Place = { id: string | null; name: string; address: string; district: string | null; lat: number | null; lng: number | null; fee: number | null };

/** A doctor whose SLMC number was checked, as families see them. */
export type Doctor = {
  id: string;
  full_name: string;
  specialty: Specialty;
  languages: string[];
  slmc_no: string;
  checked_at: string | null;
  places: Place[];
  /** The next session with a free number. */
  next_at: string | null;
};

export type OpenSession = {
  id: string;
  doctor_id: string;
  doctor_name: string;
  specialty: Specialty;
  place: Place;
  /** The number you would get now. */
  number: number;
  left: number;
  queue: Queue;
};

export type DoctorVisit = {
  id: string;
  /** Whose view this is: the one who took the number, or the carer who goes along. */
  role: 'family' | 'carer';
  /** A number from a hospital that doesn't use Lotus Link, typed in by the family. */
  outside: boolean;
  status: VisitStatus;
  number: number;
  doctor_id: string | null;
  doctor_name: string;
  specialty: Specialty | null;
  place: Place;
  session_id: string | null;
  session_status: SessionStatus;
  queue: Queue;
  patient_label: string;
  patient_age: number | null;
  /** Only for the clinic and the family. Empty for the carer. */
  reason: string;
  questions: string;
  travel_minutes: number;
  seen_at: string | null;
  created_at: string;
  escort: {
    request_id: string;
    request_status: RequestStatus;
    offers: number;
    booking_id: string | null;
    booking_status: BookingStatus | null;
    carer_name: string | null;
    carer_avatar: string | null;
  } | null;
  note: { said: string; medicines: string; tests: string; next_on: string | null; by: string; mine: boolean; updated_at: string } | null;
};

export type DeskSession = { id: string; starts_at: string; place_name: string; status: SessionStatus; arrived_at: string | null; max_patients: number; taken: number; waiting: number };
export type Desk = {
  doctor: { id: string; full_name: string; slmc_no: string; specialty: Specialty; languages: string[]; status: DoctorStatus; review_note: string | null } | null;
  places: Place[];
  sessions: DeskSession[];
};
export type DeskPerson = { id: string; number: number; status: VisitStatus; patient_label: string; patient_age: number | null; reason: string; walk_in: boolean };
export type DeskQueue = { id: string; status: SessionStatus; max_patients: number; place_name: string; queue: Queue; people: DeskPerson[] };
export type DeskAction = 'arrived' | 'late' | 'next' | 'missed' | 'back' | 'here' | 'walk_in' | 'end' | 'cancel';

export type DoctorToCheck = {
  id: string;
  full_name: string;
  slmc_no: string;
  specialty: Specialty;
  languages: string[];
  status: DoctorStatus;
  review_note: string | null;
  checked_at: string | null;
  /** When it was last sent in. */
  sent_at: string;
  account_name: string;
  account_phone: string | null;
  places: Place[];
};

export const SPECIALTIES: { value: Specialty; label: string; icon: IconName }[] = [
  { value: 'general', label: 'Family doctor', icon: 'medkit-outline' },
  { value: 'child', label: 'Children', icon: 'happy-outline' },
  { value: 'elders', label: 'Elders', icon: 'people-outline' },
  { value: 'heart', label: 'Heart', icon: 'heart-outline' },
  { value: 'diabetes', label: 'Diabetes and hormones', icon: 'water-outline' },
  { value: 'women', label: 'Women and pregnancy', icon: 'flower-outline' },
  { value: 'eye', label: 'Eyes', icon: 'eye-outline' },
  { value: 'ent', label: 'Ear, nose and throat', icon: 'ear-outline' },
  { value: 'skin', label: 'Skin', icon: 'hand-left-outline' },
  { value: 'bones', label: 'Bones and joints', icon: 'body-outline' },
  { value: 'teeth', label: 'Teeth', icon: 'sparkles-outline' },
  { value: 'mind', label: 'Mental health', icon: 'leaf-outline' },
  { value: 'other', label: 'Other doctors', icon: 'add-circle-outline' },
];
export const specialtyLabel = (v?: string | null) => SPECIALTIES.find((x) => x.value === v)?.label ?? 'Doctor';

export const TRAVEL = [10, 20, 30, 45, 60, 90, 120].map((n) => ({ value: n, label: `${n} min` }));

export const VISIT_TEXT: Record<VisitStatus, string> = { booked: 'Booked', here: 'At the clinic', inside: 'With the doctor', seen: 'Finished', missed: 'Turn missed', cancelled: 'Cancelled' };
export const VISIT_TONE: Record<VisitStatus, Tone> = { booked: 'sage', here: 'ok', inside: 'ok', seen: 'grey', missed: 'warn', cancelled: 'grey' };

// ---------------------------------------------------------------------------
// Is this side there yet?
// ---------------------------------------------------------------------------
const FOUND = 'lotus.doctors';
function foundBefore() {
  try {
    return globalThis.localStorage?.getItem(FOUND) === '1';
  } catch {
    return false;
  }
}
/** undefined until the first answer is in. */
let ready: boolean | undefined = isDemo || foundBefore() ? true : undefined;
/** Table found, or surely not there. Without a connection it is asked again. */
let settled = ready === true;
let asking = false;
const listeners = new Set<() => void>();

/** Asks whether the database has the doctor tables. Call it signed in. */
async function check() {
  if (settled || asking) return;
  asking = true;
  const { error } = await supabase.from('doctor_visits').select('id').limit(1);
  asking = false;
  settled = !error || error.code === 'PGRST205' || error.code === '42P01';
  ready = !error;
  if (ready) {
    try {
      globalThis.localStorage?.setItem(FOUND, '1');
    } catch {
      // Then the next start asks again.
    }
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => ready;
const notYet = () => settled && ready === false;

/** Whether the app has a doctor side. undefined: not known yet, on the very first start. */
export function useDoctors(): boolean | undefined {
  useEffect(() => {
    check();
  });
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** True when the database surely has no doctor side yet, not just when nobody could ask. */
export function useDoctorsSoon(): boolean {
  useDoctors();
  return useSyncExternalStore(subscribe, notYet, notYet);
}

// ---------------------------------------------------------------------------
// What a visit says right now
// ---------------------------------------------------------------------------
export type TurnPhase = 'cancelled' | 'seen' | 'over' | 'missed' | 'inside' | 'near' | 'leave' | 'home' | 'later';
export type Turn = {
  phase: TurnPhase;
  title: string;
  detail: string | null;
  leave: string;
  turn: string;
  from: string;
  to: string;
  /** Minutes at home instead of in the waiting room. */
  saved: number;
  /** Minutes for each patient, as it goes now. */
  each: number;
};

const iso = (ms: number) => new Date(ms).toISOString();
/** "Leave home now" shows from this long before the time itself. */
const SOON = 5 * 60000;

/** The one thing someone with a number has to know now, in the chosen language. */
export function readTurn(v: DoctorVisit, now: number): Turn {
  const q = v.queue;
  const range = turnRange(q, now);
  const leave = toFive(leaveAt(q, v.travel_minutes, now), true);
  const times = { leave: iso(leave), turn: iso(toFive(range.turn)), from: iso(toFive(range.from)), to: iso(toFive(range.to)), saved: minutesSaved(q, now), each: Math.round(pace(q)) };
  const say = (phase: TurnPhase, title: string, detail: string | null = null): Turn => ({ ...times, phase, title, detail });

  if (v.status === 'cancelled') {
    return v.session_status === 'cancelled' ? say('cancelled', tr('The doctor can’t come'), tr('Nothing was charged. Pick another time when it suits you.')) : say('cancelled', tr('This visit is cancelled'));
  }
  if (v.status === 'seen') return say('seen', tr('Visit finished'));
  // The clinic closed the session, or nobody said how it went and the day is long over.
  if (!isUpcoming(v, now)) return say('over', tr('This visit is over'), v.session_status === 'ended' ? tr('The clinic has finished, and your number was not seen.') : null);
  if (v.status === 'missed') return say('missed', tr('Your number was called'), tr('If you are there, tell the clinic. They can put you back in line.'));
  if (v.status === 'inside') return say('inside', tr('It is your turn'), tr('Go in now.'));

  const about = trf('Your turn should come about {0}.', formatTime(times.turn));
  if (startOfDay(new Date(leave)) > startOfDay(new Date(now))) {
    return say('later', whenText(q.starts_at), trf('Your turn should come about {0}. On the day you see here when to leave home.', formatTime(times.turn)));
  }
  if (v.status === 'here') {
    return say('near', q.arrived_at && q.ahead <= 1 ? tr('You are next') : trf('Your turn: about {0}', formatTime(times.turn)), q.arrived_at ? null : tr('The doctor is not here yet.'));
  }
  return now >= leave - SOON ? say('leave', tr('Leave home now'), about) : say('home', trf('Leave home at {0}', formatTime(times.leave)), about);
}

const DAY_OF_VISIT = 14 * 3600000;
export const isActive = (v: Pick<DoctorVisit, 'status'>) => v.status === 'booked' || v.status === 'here' || v.status === 'inside' || v.status === 'missed';
/** Still to come. A number nobody marked as finished leaves this list by itself after the day. */
export const isUpcoming = (v: DoctorVisit, now: number) => isActive(v) && v.session_status === 'open' && now - new Date(v.queue.starts_at).getTime() < DAY_OF_VISIT;

export function splitVisits(list: DoctorVisit[], now: number) {
  const up = list.filter((v) => isUpcoming(v, now)).sort((a, b) => (a.queue.starts_at < b.queue.starts_at ? -1 : 1));
  return { up, past: list.filter((v) => !up.includes(v)) };
}

/** How far the search for someone to go along is. */
export function escortState(v: DoctorVisit): 'none' | 'looking' | 'booked' | 'done' {
  const e = v.escort;
  if (!e) return 'none';
  if (e.booking_id && e.booking_status === 'completed') return 'done';
  if (e.booking_id && e.booking_status !== 'cancelled') return 'booked';
  return e.request_status === 'open' ? 'looking' : 'none';
}

const begun = (startsAt: string) => new Date(startsAt).getTime() <= Date.now();
/** "Tomorrow, 5:00 PM", or since when it is going on. */
export const sessionText = (startsAt: string) => (begun(startsAt) ? trf('On now, since {0}', formatTime(startsAt)) : whenText(startsAt));
export const nextText = (startsAt: string) => (begun(startsAt) ? sessionText(startsAt) : trf('Next: {0}', whenText(startsAt)));

/** Where the clinic is. Without a place on the map: the middle of its district. */
export function placePoint(p: Place) {
  if (p.lat != null && p.lng != null) return { lat: p.lat, lng: p.lng, district: p.district ?? 'Colombo' };
  const d = DISTRICTS.find((x) => x.name === p.district) ?? DISTRICTS[0];
  return { lat: d.lat, lng: d.lng, district: d.name };
}

// ---------------------------------------------------------------------------
// The server's side of it
// ---------------------------------------------------------------------------
const text = (v?: string | number | null) => (v == null ? null : String(v));

export const doctorVisits = async () => must(await supabase.rpc('my_doctor_visits', {})) as DoctorVisit[];

export async function doctorVisit(id: string): Promise<DoctorVisit> {
  const [v] = must(await supabase.rpc('my_doctor_visits', { p_id: id })) as DoctorVisit[];
  if (!v) throw new Error(GONE);
  return v;
}

/** Checked doctors, the ones with a free number soonest first. */
export const searchDoctors = async (args: { p_query?: string | null; p_specialty?: string | null; p_district?: string | null; p_id?: string | null; p_limit?: number } = {}) =>
  must(await supabase.rpc('search_doctors', args)) as Doctor[];

export const doctorSessions = async (doctor: string) => must(await supabase.rpc('open_doctor_sessions', { p_doctor: doctor })) as OpenSession[];

export const updateVisit = async (id: string, action: 'questions' | 'link' | 'travel' | 'cancel' | 'here' | 'serving' | 'seen', value?: string | number | null) =>
  must(await supabase.rpc('update_doctor_visit', { p_visit: id, p_action: action, p_value: text(value) }));

export const myDesk = async () => must(await supabase.rpc('my_desk')) as Desk;
export const deskQueue = async (session: string) => must(await supabase.rpc('desk_queue', { p_session: session })) as DeskQueue;
export const deskAction = async (session: string, action: DeskAction, visit: string | null = null, value: string | number | null = null) =>
  must(await supabase.rpc('desk_action', { p_session: session, p_action: action, p_visit: visit, p_value: text(value) }));
