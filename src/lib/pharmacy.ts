// Medicines: ask the pharmacies nearby who has them, have them kept, then collect and pay there.
//
// This side needs migration 12. Until it has run on the project's database, usePharmacies() is
// false and the app looks as it did before. The same update brought blocking and reporting people
// (migration 11), so the app asks this one question for those too.
import type { IconName, Tone } from '@/components/ui';
import { clockText, whenInside } from './care';
import { GONE } from './errors';
import { must } from './hooks';
import { tr, trf, withUnits } from './i18n';
import { partOfDatabase } from './side-ready';
import { supabase } from './supabase';
import { removeFiles } from './upload';

export type MedicineForm = 'tablet' | 'capsule' | 'syrup' | 'drops' | 'cream' | 'inhaler' | 'injection' | 'other';
export type Medicine = { name: string; strength: string; form: MedicineForm; count: number };
export type Need = 'today' | 'tomorrow' | 'days3';
/** Minutes after midnight in Sri Lanka, from and to. null: closed. */
export type Span = [open: number, close: number] | null;
export type Hours = { week: Span; sat: Span; sun: Span };

/** A pharmacy whose licence was checked, as everybody who is signed in sees it. */
export type Pharmacy = {
  id: string;
  name: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  phone: string;
  hours: Hours;
  /** It takes a break and gets no new requests. */
  paused: boolean;
  licence_no: string;
  checked_at: string | null;
  km?: number | null;
  mine?: boolean;
};

/** What a pharmacy says about one medicine of the list. */
export type Line = { have: boolean; price: number | null; brand: string };
export type MedicineAnswer = {
  id: string;
  state: 'answered' | 'chosen' | 'not_chosen';
  km: number;
  lines: Line[];
  /** null when a price is missing. */
  total: number | null;
  note: string;
  hold_hours: number;
  answered_at: string;
  pharmacy: Pharmacy;
  /** Still checked, so it can be chosen. */
  takes_orders: boolean;
};
export type MedicineStatus = 'open' | 'reserved' | 'ready' | 'collected' | 'cancelled';
export type MedicineRequest = {
  id: string;
  items: Medicine[];
  need: Need;
  has_rx: boolean;
  rx_photo: string | null;
  note: string;
  district: string;
  lat: number;
  lng: number;
  only_one: boolean;
  status: MedicineStatus;
  closes_at: string;
  created_at: string;
  asked: number;
  seen: number;
  cant: number;
  answered: number;
  /** Once chosen. The name stays when the pharmacy leaves. */
  pharmacy: Pharmacy | null;
  pharmacy_name: string | null;
  lines: Line[] | null;
  total: number | null;
  answer_note: string;
  chosen_at: string | null;
  hold_until: string | null;
  ready_at: string | null;
  ended_at: string | null;
  cancelled_by: 'family' | 'pharmacy' | null;
  chat: boolean;
  unread: number;
  last_message: string | null;
  last_message_at: string | null;
  /** Only when one request is asked for. */
  answers: MedicineAnswer[];
};

export type PharmacyStatus = 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'suspended';
/** What the form of a pharmacy holds, and what a reviewer compares with the register. */
export type PharmacyDetails = {
  name: string;
  licence_no: string;
  licence_until: string;
  licence_photo: string;
  pharmacist_name: string;
  pharmacist_no: string;
  phone: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  hours: Hours;
};
export type MyPharmacy = PharmacyDetails & {
  id: string;
  paused: boolean;
  status: PharmacyStatus;
  review_note: string | null;
  /** New details of a checked pharmacy, until a reviewer has looked. */
  changes: PharmacyDetails | null;
  open_for_requests: boolean;
  to_answer: number;
  to_prepare: number;
  to_collect: number;
};
export type PharmacyToCheck = PharmacyDetails & {
  id: string;
  paused: boolean;
  status: PharmacyStatus;
  review_note: string | null;
  changes: PharmacyDetails | null;
  checked_at: string | null;
  sent_at: string;
  account_name: string;
  account_phone: string | null;
};

export type CounterState = 'new' | 'answered' | 'cant' | 'reserved' | 'ready' | 'collected' | 'cancelled' | 'closed' | 'lost';
/** One request as a pharmacy sees it. The family only has a name and a number once it chose this pharmacy. */
export type CounterItem = {
  id: string;
  state: CounterState;
  created_at: string;
  closes_at: string;
  km: number;
  need: Need;
  only_one: boolean;
  count: number;
  items: Medicine[] | null;
  has_rx: boolean;
  note: string;
  lines: Line[] | null;
  total: number | null;
  answer_note: string;
  hold_hours: number | null;
  answered_at: string | null;
  family: string | null;
  phone: string | null;
  rx_photo: string | null;
  chosen_at: string | null;
  hold_until: string | null;
  ready_at: string | null;
  ended_at: string | null;
  cancelled_by: 'family' | 'pharmacy' | null;
  chat: boolean;
  unread: number;
  last_message: string | null;
  last_message_at: string | null;
};

export type MedicineChat = {
  id: string;
  side: 'family' | 'pharmacy';
  pharmacy_id: string;
  status: MedicineStatus;
  open: boolean;
  name: string;
  phone: string | null;
  count: number;
  /** The person reading this blocked the other one. */
  blocked: boolean;
};

export type ReportedMedicine = {
  id: string;
  items: Medicine[];
  note: string;
  has_rx: boolean;
  need: Need;
  district: string;
  status: MedicineStatus;
  created_at: string;
  chosen_at: string | null;
  ready_at: string | null;
  ended_at: string | null;
  cancelled_by: 'family' | 'pharmacy' | null;
  lines: Line[] | null;
  total: number | null;
  family: { id: string; name: string; phone: string | null };
  pharmacy: { id: string; owner_id: string; name: string; phone: string } | null;
  reports: { id: string; reason: string; created_at: string; resolved: boolean; by: 'family' | 'pharmacy'; by_name: string | null }[];
  messages: { id: string; body: string; created_at: string; by: 'family' | 'pharmacy' }[];
};

// ---------------------------------------------------------------------------
// Is this side there yet?
// ---------------------------------------------------------------------------
/** Whether the app has a pharmacy side (and can block people), and whether it surely has none yet. */
export const { useReady: usePharmacies, useSoon: usePharmaciesSoon } = partOfDatabase('lotus.pharmacies', 'medicine_requests');

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------
export const FORMS: { value: MedicineForm; label: string; one: string; many: string }[] = [
  { value: 'tablet', label: 'Tablets', one: '{0} tablet', many: '{0} tablets' },
  { value: 'capsule', label: 'Capsules', one: '{0} capsule', many: '{0} capsules' },
  { value: 'syrup', label: 'Syrup', one: '{0} bottle', many: '{0} bottles' },
  { value: 'drops', label: 'Drops', one: '{0} bottle', many: '{0} bottles' },
  { value: 'cream', label: 'Cream', one: '{0} tube', many: '{0} tubes' },
  { value: 'inhaler', label: 'Inhaler', one: '{0} inhaler', many: '{0} inhalers' },
  { value: 'injection', label: 'Injection', one: '{0} injection', many: '{0} injections' },
  { value: 'other', label: 'Something else', one: '{0} piece', many: '{0} pieces' },
];
const formOf = (f: MedicineForm) => FORMS.find((x) => x.value === f) ?? FORMS[FORMS.length - 1];
/** What the count of a new medicine starts with, and how far one tap goes. */
export const usualCount = (f: MedicineForm) => (f === 'tablet' || f === 'capsule' ? 30 : 1);
export const countStep = (f: MedicineForm) => (f === 'tablet' || f === 'capsule' ? 10 : 1);

/** "60 tablets", in the chosen language. */
export const amountText = (m: Pick<Medicine, 'form' | 'count'>) => trf(m.count === 1 ? formOf(m.form).one : formOf(m.form).many, m.count);
/** "Metformin 500 mg", as the family wrote it. */
export const medicineName = (m: Pick<Medicine, 'name' | 'strength'>) => withUnits([m.name, m.strength].filter(Boolean).join(' '));
/** "Metformin 500 mg and 2 more". */
export const medicinesText = (items: Medicine[]) => (items.length > 1 ? trf('{0} and {1} more', medicineName(items[0]), items.length - 1) : medicineName(items[0]));

export const NEEDS: { value: Need; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'By tomorrow' },
  { value: 'days3', label: 'In the next 3 days' },
];
export const needText = (n: Need) => NEEDS.find((x) => x.value === n)!.label;

/** For how long a pharmacy keeps medicines once it was chosen. */
export const HOLDS = [
  { value: 2, label: '2 hours' },
  { value: 6, label: '6 hours' },
  { value: 24, label: '1 day' },
  { value: 48, label: '2 days' },
];
export const holdText = (hours: number | null) => HOLDS.find((x) => x.value === hours)?.label ?? '';

/** What families report about a pharmacy, and what a pharmacy reports about a request. */
export const PHARMACY_REPORTS = ['Wrong medicine', 'Not kept as promised', 'Different price', 'Asked for no prescription when it is needed', 'Rude or abusive', 'Something else'];
export const REQUEST_REPORTS = ['Medicines that may be misused', 'Not a real request', 'Nobody came, again and again', 'Rude or abusive', 'Something else'];

export const PHARMACY_STATUS_TEXT: Record<PharmacyStatus, string> = {
  submitted: 'Being checked',
  approved: 'Checked',
  changes_requested: 'Needs changes',
  rejected: 'Not accepted',
  suspended: 'Paused by our team',
};

// ---------------------------------------------------------------------------
// Opening hours. They are times in Sri Lanka, wherever the phone is
// ---------------------------------------------------------------------------
const DAY = 86400000;
const LANKA = 330 * 60000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const spanOf = (h: Hours, day: number) => (day === 0 ? h.sun : day === 6 ? h.sat : h.week);
export const ALL_DAY: Span = [0, 1440];
const allDay = (s: Span) => !!s && s[0] === 0 && s[1] === 1440;

/** Open right now, and what to say about it: "Open until 9:00 PM", "Closed, opens tomorrow at 8:00 AM". */
export function openNow(h: Hours, now: number): { open: boolean; text: string } {
  const there = new Date(now + LANKA);
  const day = there.getUTCDay();
  const minute = there.getUTCHours() * 60 + there.getUTCMinutes();
  const today = spanOf(h, day);
  if (today && minute >= today[0] && minute < today[1]) {
    // Open past midnight: say until when, not "12:00 AM" for a pharmacy that never closes.
    if (today[1] === 1440 && allDay(spanOf(h, (day + 1) % 7))) return { open: true, text: allDay(h.week) && allDay(h.sat) && allDay(h.sun) ? withUnits(tr('Open 24 hours')) : tr('Open now') };
    return { open: true, text: trf('Open until {0}', clockText(today[1])) };
  }
  if (today && minute < today[0]) return { open: false, text: trf('Closed, opens at {0}', clockText(today[0])) };
  for (let i = 1; i <= 7; i++) {
    const next = spanOf(h, (day + i) % 7);
    if (!next) continue;
    if (i === 1) return { open: false, text: trf('Closed, opens tomorrow at {0}', clockText(next[0])) };
    return { open: false, text: trf('Closed, opens {0} at {1}', tr(DAY_NAMES[(day + i) % 7]), clockText(next[0])) };
  }
  return { open: false, text: tr('Closed') };
}
/** "8:00 AM to 9:00 PM", "Open 24 hours" or "Closed". */
export const spanText = (s: Span) => (!s ? tr('Closed') : allDay(s) ? withUnits(tr('Open 24 hours')) : trf('{0} to {1}', clockText(s[0]), clockText(s[1])));
export const HOUR_ROWS: { key: keyof Hours; label: string }[] = [
  { key: 'week', label: 'Monday to Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday and holidays' },
];

/** Whole days until a licence runs out, by the calendar in Sri Lanka. 0: it runs out today. */
export const daysLeft = (until: string, now: number) => Math.round((Date.parse(until) - Math.floor((now + LANKA) / DAY) * DAY) / DAY);

// ---------------------------------------------------------------------------
// What a request says right now
// ---------------------------------------------------------------------------
export type MedicinePhase = 'waiting' | 'answered' | 'none' | 'closed' | 'reserved' | 'ready' | 'late' | 'collected' | 'cancelled';

export function medicinePhase(r: MedicineRequest, now: number): MedicinePhase {
  if (r.status === 'open') {
    if (Date.parse(r.closes_at) <= now) return 'closed';
    if (r.answered) return 'answered';
    return r.asked > 0 && r.cant >= r.asked ? 'none' : 'waiting';
  }
  if ((r.status === 'reserved' || r.status === 'ready') && r.hold_until && Date.parse(r.hold_until) <= now) return 'late';
  return r.status;
}

/** Something is still going to happen with it. */
export const isGoingOn = (r: MedicineRequest, now: number) => !['closed', 'collected', 'cancelled'].includes(medicinePhase(r, now));

const FIRST: MedicinePhase[] = ['late', 'ready', 'answered', 'none', 'reserved', 'waiting'];
/** What is going on, with what needs the family first, and what is over with the latest on top. */
export function splitMedicines(list: MedicineRequest[], now: number) {
  const up = list.filter((r) => isGoingOn(r, now)).sort((a, b) => FIRST.indexOf(medicinePhase(a, now)) - FIRST.indexOf(medicinePhase(b, now)) || (a.created_at < b.created_at ? 1 : -1));
  return { up, past: list.filter((r) => !up.includes(r)) };
}

/** The line under the names of the medicines, in the chosen language. `now`: the family has something to do. */
export function medicineNews(r: MedicineRequest, at: number): { text: string; short: string; now: boolean } {
  switch (medicinePhase(r, at)) {
    case 'answered': {
      const text = r.answered === 1 ? tr('Review 1 answer') : trf('Review {0} answers', r.answered);
      return { text, short: text, now: true };
    }
    case 'none':
      return { text: tr('Nobody nearby has it'), short: tr('Nobody nearby has it'), now: true };
    case 'reserved':
      return { text: trf('{0} puts them aside', r.pharmacy_name ?? ''), short: tr('Medicines reserved'), now: false };
    case 'ready':
      return { text: trf('Ready until {0}', whenInside(r.hold_until!)), short: tr('Ready to collect'), now: true };
    case 'late':
      return { text: tr('The time to collect them has passed'), short: tr('Medicines not collected'), now: true };
    case 'collected':
      return { text: tr('Collected'), short: tr('Collected'), now: false };
    case 'cancelled':
      return { text: r.cancelled_by === 'pharmacy' ? tr('Not collected') : tr('Cancelled'), short: tr('Cancelled'), now: false };
    case 'closed':
      return { text: tr('Closed'), short: tr('Closed'), now: false };
    default:
      return { text: r.asked === 1 ? tr('Waiting for the answer') : trf('Asked {0} pharmacies', r.asked), short: tr('Waiting for answers'), now: false };
  }
}

const haves = (lines: Line[]) => lines.filter((l) => l.have).length;
/** Everything on the list first, then the most of it, then the nearest. */
export const bestFirst = (list: MedicineAnswer[]) =>
  [...list].sort((a, b) => haves(b.lines) - haves(a.lines) || a.km - b.km || (a.total ?? Infinity) - (b.total ?? Infinity) || (a.answered_at < b.answered_at ? -1 : 1));
export const hasAll = (lines: Line[]) => haves(lines) === lines.length;
export const haveText = (lines: Line[]) => (hasAll(lines) ? (lines.length === 1 ? tr('Has it') : tr('Has everything')) : trf('Has {0} of {1}', haves(lines), lines.length));

export const COUNTER_TEXT: Record<CounterState, string> = {
  new: 'New request',
  answered: 'You answered',
  cant: 'You don’t have it',
  reserved: 'Put aside',
  ready: 'Waiting for the family',
  collected: 'Collected',
  cancelled: 'Cancelled',
  closed: 'Closed',
  lost: 'Another pharmacy',
};
export const COUNTER_TONE: Record<CounterState, Tone> = { new: 'warn', answered: 'sage', cant: 'grey', reserved: 'warn', ready: 'ok', collected: 'grey', cancelled: 'grey', closed: 'grey', lost: 'grey' };
export const COUNTER_ICON: Record<CounterState, IconName> = {
  new: 'ellipse',
  answered: 'checkmark',
  cant: 'close',
  reserved: 'hand-left-outline',
  ready: 'bag-check-outline',
  collected: 'checkmark-done',
  cancelled: 'close',
  closed: 'time-outline',
  lost: 'close',
};
export const isOver = (x: CounterItem) => ['collected', 'cancelled', 'closed', 'lost', 'cant'].includes(x.state);

// ---------------------------------------------------------------------------
// The server's side of it
// ---------------------------------------------------------------------------
type Where = { lat: number; lng: number };

export const myMedicines = async () => must(await supabase.rpc('my_medicines', {})) as MedicineRequest[];
export async function medicineRequest(id: string): Promise<MedicineRequest> {
  const [r] = must(await supabase.rpc('my_medicines', { p_id: id })) as MedicineRequest[];
  if (!r) throw new Error(GONE);
  return r;
}

/** Checked pharmacies: the nearest first when we know where somebody is, otherwise by name. */
export const searchPharmacies = async (args: { p_query?: string | null; p_district?: string | null; p_lat?: number | null; p_lng?: number | null; p_id?: string | null; p_limit?: number } = {}) =>
  must(await supabase.rpc('search_pharmacies', args)) as Pharmacy[];
export async function pharmacy(id: string, near?: Where | null): Promise<Pharmacy> {
  const [p] = await searchPharmacies({ p_id: id, p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
  if (!p) throw new Error(GONE);
  return p;
}
/** How many pharmacies would get a request from there. */
export const pharmaciesInReach = async (at: Where & { district: string }) => must(await supabase.rpc('pharmacies_in_reach', { p_lat: at.lat, p_lng: at.lng, p_district: at.district })) as number;

export const choosePharmacy = async (answer: string) => must(await supabase.rpc('choose_pharmacy', { p_answer: answer }));
export const updateMedicine = async (id: string, action: 'cancel' | 'collected' | 'photo_gone' | 'remove') => must(await supabase.rpc('update_medicine', { p_request: id, p_action: action }));

export const myPharmacy = async () => must(await supabase.rpc('my_pharmacy')) as MyPharmacy | null;
export const counterList = async () => must(await supabase.rpc('counter', {})) as CounterItem[];
export async function counterItem(id: string): Promise<CounterItem> {
  const [x] = must(await supabase.rpc('counter', { p_id: id })) as CounterItem[];
  if (!x) throw new Error(GONE);
  return x;
}
export const answerMedicine = async (id: string, lines: Line[], note: string, hold: number) =>
  must(await supabase.rpc('answer_medicine', { p_request: id, p_lines: lines, p_note: note, p_hold: hold }));
export const applyAsPharmacy = async (details: PharmacyDetails) => must(await supabase.rpc('apply_as_pharmacy', { p_details: details })) as string;
export const updateMyPharmacy = async (phone: string, hours: Hours, paused: boolean) => must(await supabase.rpc('update_my_pharmacy', { p_phone: phone, p_hours: hours, p_paused: paused }));
export const closeMyPharmacy = async () => must(await supabase.rpc('close_my_pharmacy'));
export type CounterAction = 'seen' | 'cant' | 'ready' | 'collected' | 'withdraw' | 'not_collected';
export const counterAction = async (id: string, action: CounterAction) => must(await supabase.rpc('counter_action', { p_request: id, p_action: action }));

export const medicineChat = async (id: string) => must(await supabase.rpc('medicine_chat', { p_request: id })) as MedicineChat | null;

// ---------------------------------------------------------------------------
// The photo of a prescription is there for one errand
// ---------------------------------------------------------------------------
const tidied = new Set<string>();
/**
 * Takes the photo of the prescription away once a request is over, or closed without a choice. Only the
 * family's own app may delete its files, so this runs whenever it looks at its requests. Best effort:
 * what could not be removed is removed the next time, and nobody else can open it any more anyway.
 */
export async function tidyPrescriptions(list: MedicineRequest[], now: number) {
  for (const r of list) {
    if (!r.rx_photo || isGoingOn(r, now) || tidied.has(r.id)) continue;
    tidied.add(r.id);
    try {
      await removeFiles('prescriptions', [r.rx_photo]);
      await updateMedicine(r.id, 'photo_gone');
    } catch {
      tidied.delete(r.id);
    }
  }
}
