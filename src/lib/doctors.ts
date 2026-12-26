// Doctor visits (e-channelling): types, labels, and what a visit needs from you right now.
//
// Everything goes through the functions in supabase/migrations/20261229000000_doctor_visits_v10.sql.
// Until that migration has run, useDoctors() is false and the app shows none of this.
import type { ComponentProps } from 'react';
import { useEffect, useSyncExternalStore } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';

import { DISTRICTS, formatTime, startOfDay, whenText } from './care';
import { must } from './hooks';
import { tr, trf } from './i18n';
import { isDemo, supabase } from './supabase';
import { leaveAt, minutesSaved, pace, toFive, turnRange, type Queue } from './turns';

type IconName = ComponentProps<typeof Ionicons>['name'];

// --- Is it there? -----------------------------------------------------------

let ready: boolean | undefined = isDemo ? true : undefined;
let asking = false;
const listeners = new Set<() => void>();

async function check() {
  if (ready !== undefined || asking) return;
  asking = true;
  const { error } = await supabase.from('doctor_visits').select('id').limit(1);
  asking = false;
  if (!error) ready = true;
  // Table not found. Anything else (offline, signed out) is asked again next time.
  else if (error.code === 'PGRST205' || error.code === '42P01') ready = false;
  if (ready !== undefined) listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => ready === true;

/** Whether this project's database has doctor visits yet. */
export function useDoctors(): boolean {
  useEffect(() => {
    check();
  }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

// --- Types ------------------------------------------------------------------

export type DoctorPlace = { id: string | null; name: string; address: string; district: string | null; lat: number | null; lng: number | null; fee: number | null };
export type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  languages: string[];
  slmc_no: string;
  checked_at: string | null;
  places: DoctorPlace[];
  next_at: string | null;
};
export type LiveQueue = Queue & { now_number: number | null };
export type DoctorSession = { id: string; doctor_id: string; doctor_name: string; specialty: string; place: DoctorPlace; number: number; left: number; queue: LiveQueue };
export type VisitStatus = 'booked' | 'here' | 'inside' | 'seen' | 'missed' | 'cancelled';
export type DoctorNote = { said: string; medicines: string; tests: string; next_on: string | null; by: string; mine: boolean; updated_at: string };
export type DoctorVisit = {
  id: string;
  role: 'family' | 'carer';
  /** A number from a hospital that is not on Lotus Link. */
  outside: boolean;
  status: VisitStatus;
  number: number;
  doctor_id: string | null;
  doctor_name: string;
  specialty: string | null;
  place: DoctorPlace;
  session_id: string | null;
  session_status: 'open' | 'ended' | 'cancelled';
  queue: LiveQueue;
  patient_label: string;
  patient_age: number | null;
  reason: string;
  questions: string;
  travel_minutes: number;
  seen_at: string | null;
  created_at: string;
  escort: {
    request_id: string;
    request_status: 'open' | 'filled' | 'cancelled' | 'expired';
    offers: number;
    booking_id: string | null;
    booking_status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | null;
    carer_name: string | null;
    carer_avatar: string | null;
  } | null;
  note: DoctorNote | null;
};

export type DeskSession = { id: string; starts_at: string; place_name: string; status: string; arrived_at: string | null; max_patients: number; taken: number; waiting: number };
export type Desk = {
  doctor: { id: string; full_name: string; slmc_no: string; specialty: string; languages: string[]; status: 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'suspended'; review_note: string | null } | null;
  places: DoctorPlace[];
  sessions: DeskSession[];
};
export type DeskPerson = { id: string; number: number; status: VisitStatus; patient_label: string; patient_age: number | null; reason: string; walk_in: boolean };
export type DeskQueue = { id: string; status: 'open' | 'ended' | 'cancelled'; max_patients: number; place_name: string; queue: LiveQueue; people: DeskPerson[] };

/** What a reviewer sees of a doctor who wants to be listed. */
export type DoctorToCheck = {
  id: string;
  full_name: string;
  slmc_no: string;
  specialty: string;
  languages: string[];
  status: 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'suspended';
  review_note: string | null;
  checked_at: string | null;
  created_at: string;
  account_name: string;
  account_phone: string | null;
  places: DoctorPlace[];
};

// --- Labels -----------------------------------------------------------------

export const SPECIALTIES: { value: string; label: string; icon: IconName }[] = [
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
export const specialtyLabel = (v?: string | null) => SPECIALTIES.find((s) => s.value === v)?.label ?? 'Doctor';

export const TRAVEL = [10, 20, 30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} min` }));

export const VISIT_TEXT: Record<VisitStatus, string> = { booked: 'Booked', here: 'At the clinic', inside: 'With the doctor', seen: 'Finished', missed: 'Turn missed', cancelled: 'Cancelled' };
export const VISIT_TONE = { booked: 'sage', here: 'ok', inside: 'ok', seen: 'grey', missed: 'warn', cancelled: 'grey' } as const;

// --- What now? ----------------------------------------------------------------

/** The one thing a visit asks of the family at this moment. */
export type Phase = 'later' | 'home' | 'leave' | 'near' | 'inside' | 'seen' | 'missed' | 'cancelled';

export type Turn = {
  phase: Phase;
  /** Already in the chosen language. */
  title: string;
  /** One sentence under it, or null. */
  detail: string | null;
  /** Times as ISO text, to the nearest five minutes. */
  leave: string;
  turn: string;
  from: string;
  to: string;
  saved: number;
  each: number;
};

const iso = (t: number) => new Date(t).toISOString();
const MIN = 60000;
/** Leaving "now" starts this long before the time, so nobody reads it a minute late. */
const SOON = 5 * MIN;

export function readTurn(v: Pick<DoctorVisit, 'status' | 'number' | 'travel_minutes' | 'queue' | 'session_status'>, now: number): Turn {
  const q = v.queue;
  const range = turnRange(q, now);
  const leave = toFive(leaveAt(q, v.travel_minutes, now), true);
  const base = {
    leave: iso(leave),
    turn: iso(toFive(range.turn)),
    from: iso(toFive(range.from)),
    to: iso(toFive(range.to)),
    saved: minutesSaved(q, now),
    each: Math.round(pace(q)),
  };
  const say = (phase: Phase, title: string, detail: string | null = null): Turn => ({ ...base, phase, title, detail });
  if (v.status === 'cancelled') return v.session_status === 'cancelled' ? say('cancelled', tr('The doctor can’t come'), tr('Nothing was charged. Pick another time when it suits you.')) : say('cancelled', tr('This visit is cancelled'));
  if (v.status === 'seen') return say('seen', tr('Visit finished'));
  if (v.status === 'missed') return say('missed', tr('Your number was called'), tr('If you are there, tell the clinic. They can put you back in line.'));
  if (v.status === 'inside') return say('inside', tr('It is your turn'), tr('Go in now.'));
  const about = trf('Your turn should come about {0}.', formatTime(base.turn));
  if (startOfDay(new Date(leave)) > startOfDay(new Date(now))) return say('later', whenText(q.starts_at), trf('Your turn should come about {0}. On the day you see here when to leave home.', formatTime(base.turn)));
  if (v.status === 'here') return say('near', q.arrived_at && q.ahead <= 1 ? tr('You are next') : trf('Your turn: about {0}', formatTime(base.turn)), q.arrived_at ? null : tr('The doctor is not here yet.'));
  if (now >= leave - SOON) return say('leave', tr('Leave home now'), about);
  return say('home', trf('Leave home at {0}', formatTime(base.leave)), about);
}

export const isActive = (v: Pick<DoctorVisit, 'status'>) => v.status === 'booked' || v.status === 'here' || v.status === 'inside' || v.status === 'missed';

/** A session nobody closed is over by the next day. */
const OVER_AFTER = 14 * 3600 * 1000;
export const isUpcoming = (v: DoctorVisit, now: number) => isActive(v) && v.session_status === 'open' && now - new Date(v.queue.starts_at).getTime() < OVER_AFTER;

/** Upcoming visits with the soonest first, then what is over with the newest first. */
export function splitVisits(all: DoctorVisit[], now: number) {
  const up = all.filter((v) => isUpcoming(v, now)).sort((a, b) => (a.queue.starts_at < b.queue.starts_at ? -1 : 1));
  return { up, past: all.filter((v) => !up.includes(v)) };
}

/** The family already has a way to go along, or is looking for one. */
export function escortState(v: DoctorVisit): 'none' | 'looking' | 'booked' | 'done' {
  const e = v.escort;
  if (!e) return 'none';
  if (e.booking_id && e.booking_status === 'completed') return 'done';
  if (e.booking_id && e.booking_status !== 'cancelled') return 'booked';
  return e.request_status === 'open' ? 'looking' : 'none';
}

/** Where a carer should look from: the clinic's own spot, or the main town of its district. */
export function placePoint(p: DoctorPlace) {
  if (p.lat != null && p.lng != null) return { lat: p.lat, lng: p.lng, district: p.district ?? 'Colombo' };
  const d = DISTRICTS.find((x) => x.name === p.district) ?? DISTRICTS[0];
  return { lat: d.lat, lng: d.lng, district: d.name };
}

// --- Calls --------------------------------------------------------------------

export const doctorVisits = async () => must(await supabase.rpc('my_doctor_visits', {})) as DoctorVisit[];
export async function doctorVisit(id: string): Promise<DoctorVisit> {
  const [v] = must(await supabase.rpc('my_doctor_visits', { p_id: id })) as DoctorVisit[];
  if (!v) throw { code: 'PGRST116' };
  return v;
}
export const doctorSessions = async (doctorId: string) => must(await supabase.rpc('open_doctor_sessions', { p_doctor: doctorId })) as DoctorSession[];
export const updateVisit = async (id: string, action: 'cancel' | 'here' | 'travel' | 'questions' | 'serving' | 'seen' | 'link', value?: string | number) =>
  must(await supabase.rpc('update_doctor_visit', { p_visit: id, p_action: action, p_value: value == null ? null : String(value) }));
export const myDesk = async () => must(await supabase.rpc('my_desk')) as Desk;
export const deskQueue = async (id: string) => must(await supabase.rpc('desk_queue', { p_session: id })) as DeskQueue;
export const deskAction = async (session: string, action: 'arrived' | 'late' | 'next' | 'missed' | 'back' | 'here' | 'walk_in' | 'end' | 'cancel', visit: string | null = null, value: string | number | null = null) =>
  must(await supabase.rpc('desk_action', { p_session: session, p_action: action, p_visit: visit, p_value: value == null ? null : String(value) }));
