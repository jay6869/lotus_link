// Shared constants and row types for the Care module.
// Keep the values in sync with supabase/migrations/*_care_module.sql.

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

export const PROVIDER_TYPES: { value: ProviderType; title: string; seekerTitle: string; blurb: string }[] = [
  {
    value: 'care_worker',
    title: 'Care worker',
    seekerTitle: 'A care worker',
    blurb: 'Trained caregivers and nurses for elders, patients recovering at home, disability and child care.',
  },
  {
    value: 'attendant',
    title: 'Patient attendant',
    seekerTitle: 'A patient attendant',
    blurb: 'Someone to stay with a patient at the hospital bedside or at home, day or night.',
  },
  {
    value: 'helper',
    title: 'Helper',
    seekerTitle: 'A helper',
    blurb: 'Help around the house: cleaning, cooking, errands, shopping, clinic visits, moving.',
  },
];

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
  { value: 'total', label: 'total' },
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

export const formatLkr = (n?: number | null) =>
  n == null ? '' : 'Rs. ' + n.toLocaleString('en-LK', { maximumFractionDigits: 0 });

export const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-LK', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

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
  rating_avg: number;
  rating_count: number;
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
  expires_at: string;
  created_at: string;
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
> & { distance_km: number; my_response: ResponseStatus | null };

export type Responder = {
  response_id: string;
  provider_id: string;
  full_name: string;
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
  distance_km: number;
  message: string;
  proposed_rate: number | null;
  status: ResponseStatus;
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
  cancel_reason: string | null;
  created_at: string;
};

/** Requests past their expiry still say "open" in the database; show them as expired. */
export const effectiveStatus = (r: Pick<CareRequest, 'status' | 'expires_at'>): RequestStatus =>
  r.status === 'open' && new Date(r.expires_at) < new Date() ? 'expired' : r.status;

export const BOOKING_TEXT = { confirmed: 'Confirmed', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' } as const;
export const BOOKING_TONE = { confirmed: 'sage', in_progress: 'pink', completed: 'grey', cancelled: 'grey' } as const;
