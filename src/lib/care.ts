// Shared constants and row types for the Care module.
// Keep the values in sync with supabase/migrations/*.sql.
import type { ComponentProps } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';

import { contactProblem } from './contact';
import { tr, trf } from './i18n';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type ProviderType = 'care_worker' | 'attendant' | 'helper';
export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'rejected'
  | 'suspended';
export type DocKind = 'qualification' | 'nic_front' | 'nic_back' | 'selfie' | 'gn_certificate' | 'police_clearance';
export type DocStatus = 'pending' | 'verified' | 'rejected';
export type RequestStatus = 'open' | 'filled' | 'cancelled' | 'expired';
export type ResponseStatus = 'interested' | 'withdrawn' | 'chosen' | 'not_chosen';
export type BookingStatus = 'confirmed' | 'in_progress' | 'completed' | 'cancelled';

export const PROVIDER_TYPES: {
  value: ProviderType;
  title: string;
  plural: string;
  seekerTitle: string;
  short: string;
  blurb: string;
  icon: IconName;
  tint: [string, string];
}[] = [
  {
    value: 'care_worker',
    title: 'Care worker',
    plural: 'Care workers',
    seekerTitle: 'A care worker',
    short: 'Elders, recovery, nursing',
    blurb: 'Trained caregivers and nurses for elders, patients recovering at home, disability and child care.',
    icon: 'heart',
    tint: ['#E7EEE1', '#46573E'],
  },
  {
    value: 'attendant',
    title: 'Patient attendant',
    plural: 'Patient attendants',
    seekerTitle: 'A patient attendant',
    short: 'Hospital or home bedside',
    blurb: 'Someone to stay with a patient at the hospital bedside or at home, day or night.',
    icon: 'bed',
    tint: ['#F9E5E1', '#9A4F48'],
  },
  {
    value: 'helper',
    title: 'Helper',
    plural: 'Helpers',
    seekerTitle: 'A helper',
    short: 'Home, errands, driving',
    blurb: 'Help around the house: cleaning, cooking, errands, shopping, clinic visits, moving.',
    icon: 'home',
    tint: ['#FCEFD3', '#7A5200'],
  },
];

export const typeInfo = (t: ProviderType) => PROVIDER_TYPES.find((p) => p.value === t) ?? PROVIDER_TYPES[0];

export const typeTitle = (t: ProviderType) => PROVIDER_TYPES.find((p) => p.value === t)?.title ?? t;

export const SERVICES: Record<ProviderType, { value: string; label: string }[]> = {
  care_worker: [
    { value: 'elder_care', label: 'Elder care' },
    { value: 'dementia_care', label: 'Dementia care' },
    { value: 'post_surgery', label: 'After surgery / recovery' },
    { value: 'bedridden_care', label: 'Bedridden patient care' },
    { value: 'disability_care', label: 'Disability care' },
    { value: 'child_care', label: 'Child / baby care' },
    { value: 'medication', label: 'Medicine reminders' },
    { value: 'wound_care', label: 'Wound dressing (nurse)' },
    { value: 'vitals', label: 'BP / sugar checks (nurse)' },
    { value: 'palliative', label: 'Palliative care' },
  ],
  attendant: [
    { value: 'hospital_bedside', label: 'Hospital bedside' },
    { value: 'home_bedside', label: 'Bedside at home' },
    { value: 'night_stay', label: 'Night stay' },
    { value: 'feeding_toileting', label: 'Feeding and toileting' },
    { value: 'clinic_escort', label: 'Clinic / channelling escort' },
    { value: 'discharge_help', label: 'Help on discharge day' },
  ],
  helper: [
    { value: 'cleaning', label: 'Cleaning' },
    { value: 'cooking', label: 'Cooking' },
    { value: 'laundry', label: 'Laundry and ironing' },
    { value: 'errands', label: 'Errands and shopping' },
    { value: 'pharmacy_runs', label: 'Pharmacy runs' },
    { value: 'companionship', label: 'Companionship' },
    { value: 'moving', label: 'Moving and lifting' },
    { value: 'gardening', label: 'Gardening' },
    { value: 'driving', label: 'Driving' },
  ],
};

export const SERVICE_ICONS: Record<string, IconName> = {
  elder_care: 'people',
  dementia_care: 'extension-puzzle',
  post_surgery: 'bandage',
  bedridden_care: 'bed',
  disability_care: 'accessibility',
  child_care: 'happy',
  medication: 'medkit',
  wound_care: 'bandage',
  vitals: 'pulse',
  palliative: 'flower',
  hospital_bedside: 'business',
  home_bedside: 'home',
  night_stay: 'moon',
  feeding_toileting: 'restaurant',
  clinic_escort: 'walk',
  discharge_help: 'exit',
  cleaning: 'sparkles',
  cooking: 'restaurant',
  laundry: 'shirt',
  errands: 'bag-handle',
  pharmacy_runs: 'medical',
  companionship: 'chatbubbles',
  moving: 'cube',
  gardening: 'leaf',
  driving: 'car',
};

const ALL_SERVICES = Object.values(SERVICES).flat();
export const serviceLabel = (v: string) => ALL_SERVICES.find((s) => s.value === v)?.label ?? v;

export const LANGUAGES = [
  { value: 'sinhala', label: 'Sinhala' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'english', label: 'English' },
];

export const GENDERS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

export const MOBILITY = [
  { value: 'independent', label: 'Walks alone' },
  { value: 'needs_help', label: 'Needs help to move' },
  { value: 'bedridden', label: 'Bedridden' },
];

export const URGENCY = [
  { value: 'asap', label: 'Within 2 hours' },
  { value: 'today', label: 'Today' },
  { value: 'scheduled', label: 'Pick a date' },
];

export const PATTERNS = [
  { value: 'one_visit', label: 'One visit' },
  { value: 'daily_hours', label: 'Some hours each day' },
  { value: 'overnight', label: 'Overnight' },
  { value: 'live_in', label: 'Live-in' },
];

export const MIN_QUALIFICATION = [
  { value: 'any', label: 'Anyone verified' },
  { value: 'caregiver', label: 'Qualified caregiver' },
  { value: 'nurse', label: 'Registered nurse' },
];

export const BUDGET_UNITS = [
  { value: 'hour', label: 'per hour' },
  { value: 'day', label: 'per day' },
  { value: 'total', label: 'in total' },
];

export const RADII = [5, 10, 20, 40];

export const labelOf = (list: { value: string; label: string }[], v?: string | null) =>
  list.find((x) => x.value === v)?.label ?? '';

/** District capitals, used when someone picks a district instead of sharing GPS. */
export const DISTRICTS: { name: string; lat: number; lng: number }[] = [
  { name: 'Colombo', lat: 6.9271, lng: 79.8612 },
  { name: 'Gampaha', lat: 7.0873, lng: 80.0144 },
  { name: 'Kalutara', lat: 6.5854, lng: 79.9607 },
  { name: 'Kandy', lat: 7.2906, lng: 80.6337 },
  { name: 'Matale', lat: 7.4675, lng: 80.6234 },
  { name: 'Nuwara Eliya', lat: 6.9497, lng: 80.7891 },
  { name: 'Galle', lat: 6.0535, lng: 80.221 },
  { name: 'Matara', lat: 5.9549, lng: 80.555 },
  { name: 'Hambantota', lat: 6.1241, lng: 81.1185 },
  { name: 'Jaffna', lat: 9.6615, lng: 80.0255 },
  { name: 'Kilinochchi', lat: 9.3803, lng: 80.377 },
  { name: 'Mannar', lat: 8.981, lng: 79.9044 },
  { name: 'Vavuniya', lat: 8.7514, lng: 80.4971 },
  { name: 'Mullaitivu', lat: 9.2671, lng: 80.8142 },
  { name: 'Batticaloa', lat: 7.7102, lng: 81.6924 },
  { name: 'Ampara', lat: 7.2975, lng: 81.682 },
  { name: 'Trincomalee', lat: 8.5874, lng: 81.2152 },
  { name: 'Kurunegala', lat: 7.4863, lng: 80.3623 },
  { name: 'Puttalam', lat: 8.0362, lng: 79.8283 },
  { name: 'Anuradhapura', lat: 8.3114, lng: 80.4037 },
  { name: 'Polonnaruwa', lat: 7.9403, lng: 81.0188 },
  { name: 'Badulla', lat: 6.9934, lng: 81.055 },
  { name: 'Monaragala', lat: 6.8728, lng: 81.3507 },
  { name: 'Ratnapura', lat: 6.6828, lng: 80.3992 },
  { name: 'Kegalle', lat: 7.2513, lng: 80.3464 },
];

export const APPLICATION_STATUS_TEXT: Record<ApplicationStatus, string> = {
  draft: 'Not sent yet',
  submitted: 'Sent, waiting for review',
  under_review: 'Being reviewed',
  changes_requested: 'Changes needed',
  approved: 'Approved',
  rejected: 'Not approved',
  suspended: 'Suspended',
};

export const DOC_LABELS: Record<Exclude<DocKind, 'qualification'>, string> = {
  nic_front: 'NIC front',
  nic_back: 'NIC back',
  selfie: 'Selfie',
  gn_certificate: 'Grama Niladhari character certificate',
  police_clearance: 'Police clearance certificate (optional)',
};

/** Old NIC: 9 digits + V/X. New NIC: 12 digits. */
export const isValidNic = (nic: string) => /^([0-9]{9}[VvXx]|[0-9]{12})$/.test(nic.trim());

/** An amount or a time stays in one piece at the end of a line. */
const inOnePiece = (text: string) => text.replace(/ /g, '\u00A0');

export const formatLkr = (n?: number | null) =>
  n == null ? '' : inOnePiece('Rs. ' + n.toLocaleString('en-LK', { maximumFractionDigits: 0 }));

const pad = (n: number) => String(n).padStart(2, '0');

/** "13 Dec". */
const dayMonth = (day: number, month: number) => inOnePiece(`${day} ${tr(MONTHS[month])}`);

/** "Sat 13 Dec, 9:30 AM". Built by hand so it reads the same on Android, iOS and web. */
export const formatWhen = (iso: string) => {
  const d = new Date(iso);
  return `${tr(WEEKDAYS[d.getDay()])} ${dayMonth(d.getDate(), d.getMonth())}, ${formatTime(iso)}`;
};

/** "8:30 AM" for a time of day in minutes after midnight. 1440 is midnight again. */
export const clockText = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  return inOnePiece(trf(h < 12 ? '{0} AM' : '{0} PM', `${h % 12 || 12}:${pad(minutes % 60)}`));
};

export const formatTime = (iso: string) => {
  const d = new Date(iso);
  return clockText(d.getHours() * 60 + d.getMinutes());
};

export const formatDay = (iso: string) => {
  const d = new Date(iso);
  const today = startOfDay(new Date());
  const diff = Math.round((startOfDay(d).getTime() - today.getTime()) / 86400000);
  if (diff === 0) return tr('Today');
  if (diff === 1) return tr('Tomorrow');
  if (diff === -1) return tr('Yesterday');
  return `${tr(WEEKDAYS[d.getDay()])} ${dayMonth(d.getDate(), d.getMonth())}`;
};

/** "2 May 1990" for a date kept as 1990-05-02. */
export const dateText = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${dayMonth(d, m - 1)} ${y}`;
};

/** Puts the dashes in while someone types the numbers: 19900521 becomes 1990-05-21. */
export const asDate = (typed: string) => {
  const d = typed.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6)].filter(Boolean).join('-');
};

/** The day written as 1990-05-21, or null when there is no such day. */
export function realDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(y, mo - 1, d);
  return day.getFullYear() === y && day.getMonth() === mo - 1 && day.getDate() === d ? day : null;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export const timeAgo = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  const d = new Date(iso);
  return dayMonth(d.getDate(), d.getMonth());
};

/** "in 3 h", "in 2 days", "expired" for a future time. */
export const timeLeft = (iso: string) => {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  if (s <= 0) return 'expired';
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min left`;
  if (s < 86400) return `${Math.floor(s / 3600)} h left`;
  const days = Math.floor(s / 86400);
  return days === 1 ? '1 day left' : `${days} days left`;
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The next 14 days as chips for the request form. */
export const nextDays = (n = 14) => {
  const today = startOfDay(new Date());
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today.getTime() + i * 86400000);
    return {
      value: d.toISOString(),
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${tr(WEEKDAYS[d.getDay()])} ${d.getDate()}`,
    };
  });
};

/** Every full hour from 5 AM to 10 PM. */
export const START_TIMES = Array.from({ length: 18 }, (_, i) => i + 5).map((h) => ({ value: h, label: `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` }));

// --- Weekly visits ----------------------------------------------------------

/** Weekdays as chips, Monday first. The value is the one getDay() gives (0 is Sunday). */
export const WEEKDAY_CHIPS = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: WEEKDAYS[d] }));

/** "Every Mon, Wed", already in the chosen language. */
export const everyText = (days: number[]) => {
  const list = WEEKDAY_CHIPS.filter((c) => days.includes(c.value));
  return list.length === 7 ? tr('Every day') : trf('Every {0}', list.map((c) => tr(c.label)).join(', '));
};

/**
 * The database keeps the days in Sri Lanka time, which is where the visits happen. On a
 * phone abroad an early or late visit can fall on the day before or after.
 */
const dayShift = (start: Date) => (new Date(start.getTime() + 330 * 60000).getUTCDay() - start.getDay() + 7) % 7;
export const toLankaDays = (days: number[], start: Date) => days.map((d) => (d + dayShift(start)) % 7).sort();
export const fromLankaDays = (days: number[], start: Date) => days.map((d) => (d - dayShift(start) + 7) % 7);

/** The first visit of a weekly booking: the next chosen day, from tomorrow. */
export const firstVisit = (days: number[], hour: number, minute = 0) => {
  const today = startOfDay(new Date());
  for (let i = 1; i <= 7; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, hour, minute);
    if (days.includes(d.getDay())) return d;
  }
  return null;
};

type Repeats = { repeat_weekdays?: number[] | null; start_at?: string };
/** The repeat days as this phone sees them, or null for a single booking. */
export const repeatDays = (r: Repeats) => (r.repeat_weekdays?.length ? fromLankaDays(r.repeat_weekdays, r.start_at ? new Date(r.start_at) : new Date()) : null);

/** Short text for how long the job lasts. */
export const durationText = (r: { pattern: string; hours_per_day: number | null; days: number } & Repeats) => {
  const every = repeatDays(r);
  if (every) return `${everyText(every)} · ${r.pattern === 'overnight' ? 'Overnight' : r.hours_per_day ? `${r.hours_per_day} h` : 'One visit'}`;
  const days = r.days > 1 ? `${r.days} days` : '1 day';
  if (r.pattern === 'daily_hours') return `${r.hours_per_day ? `${r.hours_per_day} h a day` : 'Daily'} · ${days}`;
  if (r.pattern === 'overnight') return `Overnight · ${r.days > 1 ? `${r.days} nights` : '1 night'}`;
  if (r.pattern === 'live_in') return `Live-in · ${days}`;
  return `One visit${r.hours_per_day ? ` · ${r.hours_per_day} h` : ''}`;
};

/** Rough total for a request: rate × hours × days. */
export const estimateTotal = (rate: number | null | undefined, unit: string | null | undefined, r: { hours_per_day: number | null; days: number }) => {
  if (!rate) return null;
  if (unit === 'hour') return rate * (r.hours_per_day ?? 1) * r.days;
  if (unit === 'day') return rate * r.days;
  return rate;
};

/** Roughly what one day of a job brings, so prices by the hour, the day and the job can be compared. */
export const payPerDay = (r: Pick<CareRequest, 'budget_amount' | 'budget_unit' | 'hours_per_day' | 'days'>) =>
  !r.budget_amount ? 0 : r.budget_unit === 'hour' ? r.budget_amount * (r.hours_per_day ?? 8) : r.budget_unit === 'total' ? r.budget_amount / Math.max(1, r.days) : r.budget_amount;

export const rateText = (amount?: number | null, unit?: string | null) =>
  amount ? `${formatLkr(amount)}${inOnePiece(unit === 'hour' ? tr(' / h') : unit === 'day' ? tr(' / day') : '')}` : 'Rate to agree';

/** "Rs. 3,000 per day", already in the chosen language. */
export const perText = (amount: number | null | undefined, unit?: string | null) => (amount ? `${formatLkr(amount)} ${tr(labelOf(BUDGET_UNITS, unit))}` : '');

/** "86 years", "1 year", "Under 1 year" for a baby. Already in the chosen language. */
export const ageText = (age?: number | string | null) =>
  age == null || age === '' ? '' : Number(age) < 1 ? tr('Under 1 year') : Number(age) === 1 ? tr('1 year') : trf('{0} years', Number(age));

/** "Aachchi, 86 years, Female", already in the chosen language. The name is the family's own word. */
export const personText = (p: { name?: string | null; age?: number | string | null; gender?: string | null; mobility?: string | null }) =>
  [p.name, ageText(p.age), tr(labelOf(GENDERS, p.gender)), tr(labelOf(MOBILITY, p.mobility))].filter(Boolean).join(', ');

// "K." and "K.M." and "Mrs": part of a name, but not what anyone is called.
const notCalled = (word: string) => /^\p{L}$/u.test(word) || word.includes('.') || /^(mr|mrs|ms|miss|dr|rev|prof)$/i.test(word);

/** "Nugegoda, Colombo", and only "Colombo" when what stands before already ends in the district's name. */
export function placeText(before: (string | null | undefined | false)[], district: string) {
  const start = before
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(', ');
  const end = start.split(/,\s*/).pop()?.toLowerCase();
  if (end === district.toLowerCase() || end === tr(district).toLowerCase()) return start;
  return start ? `${start}, ${tr(district)}` : tr(district);
}

/** The name to use for someone: "Dilani" for "Dilani Fernando", "Perera" for "K. M. Perera". */
export const firstName = (name: string) => {
  const words = name.trim().split(/\s+/);
  return words.find((w) => !notCalled(w)) ?? words[0];
};

/** A typed name as others will see it: single spaces, and "Kamal de Silva" for "kamal de silva". */
export const tidyName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w, i) =>
      w !== w.toLowerCase() || (i > 0 && /^(de|da|der|van|von|bin|binti|ibn|al|el)$/.test(w))
        ? w
        : w.replace(/(^|[.'’-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    )
    .join(' ');

/** What is wrong with a typed name, if anything. Others see its first word all over the app. */
export const nameProblem = (name: string) =>
  !name.trim()
    ? 'Enter your full name.'
    : contactProblem(name)
      ? 'Write only your name here. Your number has its own box.'
      : notCalled(name.trim().split(/\s+/)[0])
        ? 'Start with your first name, not initials. For example: Kamal Perera.'
        : undefined;

/** "1 review", "6 reviews". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Today, 4:52 PM". */
export const whenText = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;
/** The same inside a sentence: "It is planned for today, 4:52 PM". */
export const whenInside = (iso: string) => whenText(iso).replace(/^(Today|Tomorrow|Yesterday)/, (day) => day.toLowerCase());

/**
 * Visits happen in Sri Lanka. For someone whose phone or computer is on another country's
 * time this gives the time there, "Tomorrow, 2:30 PM", and null for everyone else.
 */
export const lankaTime = (when: Date) => {
  const ahead = 330 + when.getTimezoneOffset();
  return ahead ? whenText(new Date(when.getTime() + ahead * 60000).toISOString()) : null;
};

/** Services as one readable line, with the full list for screen readers. */
export const serviceSummary = (services: string[], max = 2) => {
  const names = services.map(serviceLabel);
  const more = names.length - max;
  return {
    text: names.slice(0, max).join(' · ') + (more > 0 ? ` · +${more} more` : ''),
    full: names.join(', '),
  };
};

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

// --- Row types -------------------------------------------------------------

export type Provider = {
  id: string;
  types: ProviderType[];
  nic: string;
  gender: string | null;
  date_of_birth: string | null;
  languages: string[];
  district: string;
  town: string;
  lat: number | null;
  lng: number | null;
  radius_km: number;
  years_experience: number;
  bio: string;
  services: string[];
  rate_hour: number | null;
  rate_day: number | null;
  live_in: boolean;
  overnight: boolean;
  available_now: boolean;
  status: ApplicationStatus;
  review_note: string | null;
  approved_at?: string | null;
  rating_avg: number;
  rating_count: number;
  submitted_at: string | null;
};

export type QualificationType = {
  code: string;
  name: string;
  issuer: string;
  counts_for: ProviderType[];
  is_professional: boolean;
  needs_number: boolean;
  badge: string | null;
  sort: number;
};

export type ProviderDocument = {
  id: string;
  provider_id: string;
  kind: DocKind;
  qualification_code: string | null;
  institution: string | null;
  year: number | null;
  reference_number: string | null;
  file_path: string;
  status: DocStatus;
  review_note: string | null;
};

export type ProviderReference = {
  id: string;
  provider_id: string;
  name: string;
  relationship: string;
  phone: string;
  checked: boolean;
};

export type CareRequest = {
  id: string;
  seeker_id: string;
  provider_type: ProviderType;
  services: string[];
  patient_label: string;
  patient_age: number | null;
  patient_gender: string | null;
  mobility: string | null;
  condition: string;
  setting: 'home' | 'hospital';
  hospital_name: string | null;
  ward: string | null;
  address_line: string | null;
  district: string;
  lat: number;
  lng: number;
  urgency: string;
  start_at: string;
  pattern: string;
  hours_per_day: number | null;
  days: number;
  pref_gender: string | null;
  pref_language: string | null;
  min_qualification: string;
  budget_amount: number | null;
  budget_unit: string | null;
  notes: string;
  status: RequestStatus;
  target_provider_id: string | null;
  expires_at: string;
  created_at: string;
  // Migration 5. Missing until it has run.
  /** Weekly visits on these days (Sri Lanka time, 0 is Sunday). */
  repeat_weekdays?: number[] | null;
  /** Asked of a carer who knows the family: their yes at this rate books it. */
  auto_book?: boolean;
  /** The carer who was asked and said no. */
  declined_by?: string | null;
};

export type NearbyRequest = Pick<
  CareRequest,
  | 'id'
  | 'provider_type'
  | 'services'
  | 'patient_age'
  | 'patient_gender'
  | 'mobility'
  | 'condition'
  | 'setting'
  | 'hospital_name'
  | 'district'
  | 'urgency'
  | 'start_at'
  | 'pattern'
  | 'hours_per_day'
  | 'days'
  | 'min_qualification'
  | 'budget_amount'
  | 'budget_unit'
  | 'notes'
  | 'expires_at'
  | 'created_at'
> & {
  distance_km: number;
  my_response: ResponseStatus | null;
  is_direct: boolean;
  response_count: number;
  repeat_weekdays?: number[] | null;
  auto_book?: boolean;
  /** First name of a family I worked for before who asked for me. */
  known_family?: string | null;
};

export type Responder = {
  response_id: string;
  provider_id: string;
  full_name: string;
  avatar_url: string | null;
  gender: string | null;
  age: number | null;
  district: string;
  town: string;
  languages: string[];
  years_experience: number;
  bio: string;
  services: string[];
  rate_hour: number | null;
  rate_day: number | null;
  rating_avg: number;
  rating_count: number;
  badges: string[];
  level: string;
  distance_km: number;
  message: string;
  proposed_rate: number | null;
  status: ResponseStatus;
  created_at: string;
};

export type Booking = {
  id: string;
  request_id: string;
  seeker_id: string;
  provider_id: string;
  agreed_rate: number | null;
  agreed_unit: string | null;
  status: BookingStatus;
  started_at: string | null;
  completed_at: string | null;
  /** The family confirmed the visit finished (after the carer tapped Finish). */
  family_confirmed_at?: string | null;
  cancel_reason: string | null;
  cancelled_by?: string | null;
  created_at: string;
  /** Set when this is one of a series of weekly visits. */
  plan_id?: string | null;
};

export type CarePlan = {
  id: string;
  seeker_id: string;
  provider_id: string;
  weekdays: number[];
  start_time: string;
  status: 'active' | 'ended';
  ended_by: string | null;
};

/** Where the carer was last seen while sharing their location for a booking. */
export type VisitLocation = { booking_id: string; lat: number; lng: number; accuracy_m: number | null; updated_at: string };

/** Straight-line distance in km between two points. */
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** "2.4 km away", or "less than 100 m away" when close. */
export const awayText = (km: number) => (km < 0.1 ? 'less than 100 m away' : km < 1 ? `about ${Math.round(km * 10) * 100} m away` : `about ${km.toFixed(1)} km away`);

/** Opens the point in Google Maps (app if installed, otherwise the website). */
export const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lng.toFixed(5)}`;

/**
 * Directions in Google Maps to a point or a written address. A plain link: free,
 * no API key. Google Maps asks for the starting point itself.
 */
export const directionsUrl = (to: { lat: number; lng: number } | string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(typeof to === 'string' ? to : `${to.lat.toFixed(6)},${to.lng.toFixed(6)}`)}`;

/** The district whose main town is closest to the point. */
export const nearestDistrict = (lat: number, lng: number) =>
  DISTRICTS.reduce((best, d) => (kmBetween(d.lat, d.lng, lat, lng) < kmBetween(best.lat, best.lng, lat, lng) ? d : best));

/** The district to show for a pin: the one already chosen, unless the pin is clearly in another part of the country. */
export const districtFor = (lat: number, lng: number, chosen: string) => {
  const near = nearestDistrict(lat, lng);
  const d = DISTRICTS.find((x) => x.name === chosen);
  return d && kmBetween(d.lat, d.lng, lat, lng) < kmBetween(near.lat, near.lng, lat, lng) + 25 ? d.name : near.name;
};

/** Visits happen in Sri Lanka, but the person asking may be abroad. */
export const inSriLanka = (lat: number, lng: number) => lat > 5.8 && lat < 9.95 && lng > 79.4 && lng < 82.05;

/**
 * Requests store a point either way: the family's own pin (or GPS), or the main
 * town of the district they picked. Only an exact spot is worth directions or
 * an arrival check.
 */
export const isExactSpot = (lat: number, lng: number) => !DISTRICTS.some((d) => d.lat === lat && d.lng === lng);

/** How close counts as "at the home" when a carer starts a visit. */
export const ARRIVED_KM = 0.3;

/** A visit planned for a time that is already over. An urgent request only says "as soon as you can", so that never counts. */
export const startPassed = (r: Pick<CareRequest, 'urgency' | 'start_at'>) => r.urgency === 'scheduled' && new Date(r.start_at) < new Date();

/** Requests past their expiry or their start still say "open" in the database; show them as expired. */
export const effectiveStatus = (r: Pick<CareRequest, 'status' | 'expires_at' | 'urgency' | 'start_at'>): RequestStatus =>
  r.status === 'open' && (new Date(r.expires_at) < new Date() || startPassed(r)) ? 'expired' : r.status;

/** When an open request stops: at its expiry, or at its start if that comes first. */
export const openUntil = (r: Pick<CareRequest, 'expires_at' | 'urgency' | 'start_at'>) =>
  r.urgency === 'scheduled' && new Date(r.start_at) < new Date(r.expires_at) ? r.start_at : r.expires_at;

export const BOOKING_TEXT = { confirmed: 'Confirmed', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' } as const;
export const BOOKING_TONE = { confirmed: 'sage', in_progress: 'ok', completed: 'grey', cancelled: 'grey' } as const;
export const BOOKING_ICON = { confirmed: 'checkmark', in_progress: 'radio-button-on', completed: 'checkmark-done', cancelled: 'close' } as const;
export const REQUEST_TEXT = { open: 'Looking', filled: 'Booked', cancelled: 'Cancelled', expired: 'Expired' } as const;
export const REQUEST_TONE = { open: 'info', filled: 'sage', cancelled: 'grey', expired: 'grey' } as const;

export const LEVEL_TEXT: Record<string, string> = { nurse: 'Registered nurse', caregiver: 'Qualified caregiver', any: 'Verified' };

/** What a family can report about a carer. */
export const FAMILY_REPORTS = ["Didn't come", 'Very late', 'Unsafe or rough care', 'Payment problem', 'Rude or abusive', 'Theft or damage', 'Something else'];
/** What a carer can report about a family. */
export const CARER_REPORTS = ['Nobody was there', 'Not what was asked for', 'Payment problem', 'Rude or abusive', 'I felt unsafe', 'Something else'];

export const CARE_LOG_KINDS: { value: CareLogKind; label: string; icon: IconName; tone: string }[] = [
  { value: 'note', label: 'Note', icon: 'document-text', tone: 'info' },
  { value: 'medication', label: 'Medicine', icon: 'medkit', tone: 'pink' },
  { value: 'meal', label: 'Meal', icon: 'restaurant', tone: 'warn' },
  { value: 'vitals', label: 'BP / sugar', icon: 'pulse', tone: 'danger' },
  { value: 'activity', label: 'Activity', icon: 'walk', tone: 'sage' },
  { value: 'incident', label: 'Incident', icon: 'warning', tone: 'danger' },
];

// --- v2 rows ---------------------------------------------------------------

export type CareLogKind = 'note' | 'medication' | 'meal' | 'vitals' | 'activity' | 'incident';

/** Public carer card from search_providers(). */
export type SearchProvider = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  types: ProviderType[];
  gender: string | null;
  age: number | null;
  district: string;
  town: string;
  languages: string[];
  years_experience: number;
  bio: string;
  services: string[];
  rate_hour: number | null;
  rate_day: number | null;
  live_in: boolean;
  overnight: boolean;
  available_now: boolean;
  rating_avg: number;
  rating_count: number;
  badges: string[];
  level: string;
  distance_km: number | null;
  completed_jobs: number;
  is_saved: boolean;
  // Migration 5. Missing until it has run.
  /** Families with two or more finished visits. */
  repeat_families?: number;
  /** Cancelled less than 12 hours before a visit, in the last 90 days. */
  late_cancels?: number;
  /** My latest finished visit with this carer. */
  my_last_booking?: string | null;
};

export type ProviderReview = { stars: number; comment: string | null; author: string; created_at: string };

/** One row of my_bookings(). role says which side of the booking I am on. */
export type MyBooking = {
  id: string;
  request_id: string;
  role: 'family' | 'carer';
  status: BookingStatus;
  other_id: string;
  other_name: string;
  other_avatar: string | null;
  provider_type: ProviderType;
  services: string[];
  start_at: string;
  pattern: string;
  days: number;
  district: string;
  setting: string;
  hospital_name: string | null;
  agreed_rate: number | null;
  agreed_unit: string | null;
  unread: number;
  last_message: string | null;
  last_message_at: string | null;
  created_at: string;
  // Migration 5. Missing until it has run.
  hours_per_day?: number | null;
  plan_id?: string | null;
  /** While the weekly visits go on. */
  repeat_weekdays?: number[] | null;
  carer_cancelled?: boolean;
  /** Another carer has been asked or booked for this visit. */
  replaced?: boolean;
};

export type AppNotification = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

export type Message = { id: string; booking_id: string; sender_id: string; body: string; read_at: string | null; created_at: string };

export type CareLog = { id: string; booking_id: string; author_id: string; kind: CareLogKind; body: string; created_at: string };

export type ProviderDashboard = {
  completed_jobs: number;
  earned_total: number;
  earned_month: number;
  upcoming: number;
  nearby: number;
  responses_open: number;
};

export type AdminStats = {
  to_review: number;
  approved: number;
  open_requests: number;
  active_bookings: number;
  completed_bookings: number;
  open_reports: number;
  /** Since migration 10. */
  doctors_to_review?: number;
  /** Since migration 12: new pharmacies, and new details of checked ones. */
  pharmacies_to_review?: number;
};

/** A reason picked from a list in the reader's language. What was added to it stays as it was typed. */
export function reasonText(saved: string) {
  const at = saved.indexOf(': ');
  return at < 0 ? tr(saved) : `${tr(saved.slice(0, at))}: ${saved.slice(at + 2)}`;
}

/** What the database writes when an offer comes without a message. */
const NO_MESSAGE = 'Open your request to see their profile and choose.';

/** The second line of an alert, ready to show: our own sentences translated, what somebody typed as it is. */
export function alertBody(n: AppNotification) {
  if (n.kind === 'message' || n.kind === 'care_log' || (n.kind === 'response' && n.body !== NO_MESSAGE)) return n.body;
  if (n.title === 'Booking cancelled' || n.title === 'New safety report') return reasonText(n.body);
  // The database has its own names for the types of work.
  if (n.kind === 'request') return tr(n.body.replace(/^Care Worker needed/, 'Care worker needed').replace(/^Attendant needed/, 'Patient attendant needed'));
  return tr(n.body);
}

export const NOTIFICATION_ICONS: Record<string, IconName> = {
  application: 'shield-checkmark-outline',
  request: 'megaphone-outline',
  response: 'hand-left-outline',
  booked: 'checkmark-circle-outline',
  filled: 'close-circle-outline',
  booking: 'calendar-outline',
  message: 'chatbubble-outline',
  care_log: 'document-text-outline',
  location: 'navigate-outline',
  review: 'flag-outline',
  doctor: 'medkit-outline',
  medicine: 'bandage-outline',
  pharmacy: 'storefront-outline',
};

export const HELPLINES = [
  { label: 'Ambulance (Suwa Seriya)', number: '1990' },
  { label: 'Police emergency', number: '119' },
  { label: 'Elders helpline (National Secretariat for Elders)', number: '1929' },
];

/**
 * Reads date of birth and gender from a Sri Lankan NIC.
 * Old: YY + day-of-year + ... + V/X. New: YYYY + day-of-year + ...
 * Day-of-year counts every year as 366 days; women have 500 added.
 */
export function nicInfo(nic: string): { dob: string; gender: 'male' | 'female' } | null {
  const n = nic.trim().toUpperCase();
  let year: number;
  let days: number;
  if (/^\d{9}[VX]$/.test(n)) {
    year = 1900 + Number(n.slice(0, 2));
    days = Number(n.slice(2, 5));
  } else if (/^\d{12}$/.test(n)) {
    year = Number(n.slice(0, 4));
    days = Number(n.slice(4, 7));
  } else return null;
  const gender = days > 500 ? 'female' : 'male';
  if (days > 500) days -= 500;
  if (days < 1 || days > 366) return null;
  const lens = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let m = 0;
  while (days > lens[m]) {
    days -= lens[m];
    m++;
  }
  return { dob: `${year}-${String(m + 1).padStart(2, '0')}-${String(days).padStart(2, '0')}`, gender };
}
