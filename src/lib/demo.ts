/* eslint-disable @typescript-eslint/no-explicit-any */
// Demo mode: a fake, in-memory stand-in for Supabase so the app can be tried
// without a backend. It runs when .env.local has no Supabase settings.
// Data resets every time the app reloads. Only the calls the app makes are supported.

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null };

const ME = 'demo-user';
const now = Date.now();
const hours = (h: number) => new Date(now + h * 3600 * 1000).toISOString();
let seq = 1;
const newId = (prefix: string) => `${prefix}-${seq++}`;
const DOC_PLACEHOLDER = 'https://placehold.co/600x400/F7F2EA/5F7155/png?text=Sample+document';

// --- Seed data ----------------------------------------------------------------

const profiles: Row[] = [
  { id: ME, full_name: 'Demo User', phone: '0770000000', is_admin: true },
  { id: 'p-nimali', full_name: 'Nimali Perera', phone: '0771234567', is_admin: false },
  { id: 'p-kumari', full_name: 'Kumari Fernando', phone: '0772345678', is_admin: false },
  { id: 'p-ruwan', full_name: 'Ruwan Jayasinghe', phone: '0713456789', is_admin: false },
  { id: 'p-fathima', full_name: 'Fathima Rizwan', phone: '0754567890', is_admin: false },
  { id: 'p-tharindu', full_name: 'Tharindu Silva', phone: '0765678901', is_admin: false },
  { id: 'p-selvi', full_name: 'Selvi Rajan', phone: '0776789012', is_admin: false },
  { id: 's-saman', full_name: 'Saman Silva', phone: '0717890123', is_admin: false },
  { id: 's-dilani', full_name: 'Dilani Wickramasinghe', phone: '0778901234', is_admin: false },
  { id: 's-nazeer', full_name: 'Mohamed Nazeer', phone: '0779012345', is_admin: false },
];

const baseProvider = {
  languages: ['sinhala', 'english'],
  radius_km: 20,
  live_in: false,
  overnight: true,
  available_now: true,
  review_note: null,
  rating_avg: 0,
  rating_count: 0,
  submitted_at: hours(-200),
};

const providers: Row[] = [
  { ...baseProvider, id: 'p-nimali', types: ['care_worker', 'attendant'], nic: '199012345678', gender: 'female', date_of_birth: '1990-04-12', district: 'Colombo', town: 'Nugegoda', lat: 6.8649, lng: 79.8997, years_experience: 6, bio: 'NVQ Level 4 caregiver. Five years at a private elder care home in Kotte.', services: ['elder_care', 'dementia_care', 'bedridden_care', 'medication'], rate_hour: 600, rate_day: 4500, status: 'approved', rating_avg: 4.8, rating_count: 23 },
  { ...baseProvider, id: 'p-kumari', types: ['care_worker'], nic: '198523456789', gender: 'female', date_of_birth: '1985-09-03', district: 'Colombo', town: 'Dehiwala', lat: 6.8511, lng: 79.8659, years_experience: 12, bio: 'Registered nurse (SLNC). Former ward sister, now doing home nursing.', services: ['post_surgery', 'wound_care', 'vitals', 'elder_care', 'palliative'], rate_hour: 1200, rate_day: 8000, status: 'approved', rating_avg: 4.9, rating_count: 41, languages: ['sinhala', 'tamil', 'english'] },
  { ...baseProvider, id: 'p-ruwan', types: ['attendant'], nic: '881234567V', gender: 'male', date_of_birth: '1988-01-20', district: 'Colombo', town: 'Borella', lat: 6.9147, lng: 79.8778, years_experience: 4, bio: 'Hospital attendant at NHSL wards for four years. Night stays.', services: ['hospital_bedside', 'night_stay', 'feeding_toileting'], rate_hour: 400, rate_day: 3500, status: 'approved', rating_avg: 4.6, rating_count: 12 },
  { ...baseProvider, id: 'p-fathima', types: ['helper'], nic: '199578901234', gender: 'female', date_of_birth: '1995-06-30', district: 'Colombo', town: 'Dematagoda', lat: 6.9357, lng: 79.8781, years_experience: 3, bio: 'Cleaning, cooking and pharmacy runs for elderly families.', services: ['cleaning', 'cooking', 'pharmacy_runs', 'errands'], rate_hour: 350, rate_day: 2800, status: 'approved', rating_avg: 4.7, rating_count: 9, languages: ['tamil', 'sinhala'] },
  { ...baseProvider, id: 'p-tharindu', types: ['care_worker'], nic: '199734567890', gender: 'male', date_of_birth: '1997-11-11', district: 'Gampaha', town: 'Kadawatha', lat: 7.0018, lng: 79.9527, years_experience: 2, bio: 'NVQ Level 3 caregiver, finished at Lanka Hospitals Academy in 2025.', services: ['elder_care', 'disability_care'], rate_hour: 500, rate_day: 3800, status: 'submitted', submitted_at: hours(-20) },
  { ...baseProvider, id: 'p-selvi', types: ['attendant', 'helper'], nic: '198045678901', gender: 'female', date_of_birth: '1980-02-02', district: 'Colombo', town: 'Wellawatte', lat: 6.8747, lng: 79.8605, years_experience: 8, bio: 'Bedside attendant and home helper.', services: ['hospital_bedside', 'home_bedside', 'cooking'], rate_hour: 400, rate_day: 3000, status: 'submitted', submitted_at: hours(-5), languages: ['tamil', 'english'] },
];

const doc = (provider_id: string, kind: string, status: string, extra: Row = {}): Row => ({
  id: newId('doc'),
  provider_id,
  kind,
  qualification_code: null,
  institution: null,
  year: null,
  reference_number: null,
  file_path: DOC_PLACEHOLDER,
  status,
  review_note: null,
  created_at: hours(-100),
  ...extra,
});

const documents: Row[] = [
  ...['p-nimali', 'p-kumari', 'p-ruwan', 'p-fathima'].flatMap((p) =>
    ['nic_front', 'nic_back', 'selfie', 'gn_certificate'].map((k) => doc(p, k, 'verified'))
  ),
  doc('p-nimali', 'qualification', 'verified', { qualification_code: 'nvq_caregiver_l4', institution: 'Lanka Hospitals Academy', year: 2021, reference_number: 'NVQ/4/2021/1182' }),
  doc('p-nimali', 'qualification', 'verified', { qualification_code: 'first_aid', institution: 'Sri Lanka Red Cross Society', year: 2024 }),
  doc('p-kumari', 'qualification', 'verified', { qualification_code: 'diploma_nursing', institution: 'School of Nursing, Colombo', year: 2008 }),
  doc('p-kumari', 'qualification', 'verified', { qualification_code: 'slnc_registration', reference_number: 'SLNC 23871' }),
  doc('p-kumari', 'police_clearance', 'verified'),
  doc('p-ruwan', 'qualification', 'verified', { qualification_code: 'hospital_experience', institution: 'National Hospital of Sri Lanka' }),
  ...['nic_front', 'nic_back', 'selfie', 'gn_certificate'].map((k) => doc('p-tharindu', k, 'pending')),
  doc('p-tharindu', 'qualification', 'pending', { qualification_code: 'nvq_caregiver_l3', institution: 'Lanka Hospitals Academy', year: 2025, reference_number: 'NVQ/3/2025/0441' }),
  ...['nic_front', 'nic_back', 'selfie', 'gn_certificate'].map((k) => doc('p-selvi', k, 'pending')),
];

const references: Row[] = [
  { id: newId('ref'), provider_id: 'p-tharindu', name: 'Mrs. Gunawardena', relationship: 'Patient family, cared for her father 1 year', phone: '0712223344', checked: false },
  { id: newId('ref'), provider_id: 'p-tharindu', name: 'Sister Perera', relationship: 'Ward sister, training placement', phone: '0773334455', checked: true },
  { id: newId('ref'), provider_id: 'p-selvi', name: 'Mr. Kandasamy', relationship: 'Past employer', phone: '0764445566', checked: false },
  { id: newId('ref'), provider_id: 'p-selvi', name: 'Mrs. Rodrigo', relationship: 'Neighbour, patient family', phone: '0715556677', checked: false },
];

const request = (r: Row): Row => ({
  id: newId('req'),
  services: [],
  patient_label: '',
  patient_age: null,
  patient_gender: null,
  mobility: null,
  condition: '',
  setting: 'home',
  hospital_name: null,
  ward: null,
  address_line: null,
  urgency: 'scheduled',
  pattern: 'one_visit',
  hours_per_day: null,
  days: 1,
  pref_gender: null,
  pref_language: null,
  min_qualification: 'any',
  budget_amount: null,
  budget_unit: null,
  notes: '',
  status: 'open',
  expires_at: hours(40),
  created_at: hours(-2),
  ...r,
});

const careRequests: Row[] = [
  // Open requests from other families, for the Work tab.
  request({ seeker_id: 's-saman', provider_type: 'care_worker', services: ['elder_care', 'medication'], patient_label: 'Amma', patient_age: 81, patient_gender: 'female', mobility: 'needs_help', condition: 'Diabetic, weak after a fall last month', district: 'Colombo', lat: 6.8790, lng: 79.8770, address_line: '45/2 Temple Road, Kirulapone', urgency: 'asap', start_at: hours(1), pattern: 'daily_hours', hours_per_day: 8, days: 14, budget_amount: 4000, budget_unit: 'day', expires_at: hours(5) }),
  request({ seeker_id: 's-dilani', provider_type: 'attendant', services: ['hospital_bedside', 'night_stay'], patient_label: 'Mr. W', patient_age: 67, patient_gender: 'male', mobility: 'bedridden', condition: 'Recovering from bypass surgery', setting: 'hospital', hospital_name: 'National Hospital of Sri Lanka', ward: 'Ward 45, bed 12', district: 'Colombo', lat: 6.9189, lng: 79.8676, start_at: hours(9), pattern: 'overnight', days: 5, pref_gender: 'male', budget_amount: 3500, budget_unit: 'day' }),
  request({ seeker_id: 's-nazeer', provider_type: 'helper', services: ['cleaning', 'cooking'], district: 'Colombo', lat: 6.9094, lng: 79.8946, address_line: 'Rajagiriya', start_at: hours(30), pattern: 'daily_hours', hours_per_day: 4, days: 7, budget_amount: 400, budget_unit: 'hour', notes: 'Elderly couple, halal cooking please.' }),
  request({ seeker_id: 's-saman', provider_type: 'care_worker', services: ['post_surgery', 'wound_care'], patient_label: 'Thaththa', patient_age: 74, patient_gender: 'male', mobility: 'needs_help', condition: 'Hip replacement, dressing changes', district: 'Colombo', lat: 6.8747, lng: 79.8605, start_at: hours(20), days: 10, min_qualification: 'nurse', budget_amount: 7000, budget_unit: 'day' }),
  // The demo user's own requests, for the Find care and Bookings tabs.
  request({ id: 'req-mine-open', seeker_id: ME, provider_type: 'care_worker', services: ['elder_care', 'dementia_care'], patient_label: 'Aachchi', patient_age: 86, patient_gender: 'female', mobility: 'needs_help', condition: 'Early dementia, needs company and meals', district: 'Colombo', lat: 6.8868, lng: 79.8737, address_line: '12 Lauries Road, Bambalapitiya', start_at: hours(26), pattern: 'daily_hours', hours_per_day: 8, days: 30, budget_amount: 4500, budget_unit: 'day', created_at: hours(-3) }),
  request({ id: 'req-mine-booked', seeker_id: ME, provider_type: 'attendant', services: ['hospital_bedside', 'night_stay'], patient_label: 'Uncle', patient_age: 72, patient_gender: 'male', mobility: 'bedridden', setting: 'hospital', hospital_name: 'Asiri Central Hospital', ward: 'Room 512', district: 'Colombo', lat: 6.9183, lng: 79.8693, start_at: hours(4), pattern: 'overnight', days: 3, budget_amount: 3500, budget_unit: 'day', status: 'filled', created_at: hours(-30) }),
  request({ id: 'req-mine-done', seeker_id: ME, provider_type: 'helper', services: ['cleaning', 'pharmacy_runs'], district: 'Colombo', lat: 6.8868, lng: 79.8737, address_line: '12 Lauries Road, Bambalapitiya', start_at: hours(-120), days: 1, budget_amount: 2800, budget_unit: 'day', status: 'filled', created_at: hours(-150) }),
];

const responses: Row[] = [
  { id: newId('resp'), request_id: 'req-mine-open', provider_id: 'p-nimali', message: 'I have cared for two dementia patients. I can start tomorrow at 8am.', proposed_rate: 4500, status: 'interested', created_at: hours(-2) },
  { id: newId('resp'), request_id: 'req-mine-open', provider_id: 'p-kumari', message: 'Registered nurse. I can also check her blood pressure and sugar daily.', proposed_rate: 6500, status: 'interested', created_at: hours(-1) },
  { id: newId('resp'), request_id: 'req-mine-booked', provider_id: 'p-ruwan', message: '', proposed_rate: null, status: 'chosen', created_at: hours(-28) },
  { id: newId('resp'), request_id: 'req-mine-done', provider_id: 'p-fathima', message: '', proposed_rate: null, status: 'chosen', created_at: hours(-148) },
];

const bookings: Row[] = [
  { id: 'bk-ruwan', request_id: 'req-mine-booked', seeker_id: ME, provider_id: 'p-ruwan', agreed_rate: 3500, agreed_unit: 'day', status: 'confirmed', started_at: null, completed_at: null, cancel_reason: null, created_at: hours(-27) },
  { id: 'bk-fathima', request_id: 'req-mine-done', seeker_id: ME, provider_id: 'p-fathima', agreed_rate: 2800, agreed_unit: 'day', status: 'completed', started_at: hours(-120), completed_at: hours(-114), cancel_reason: null, created_at: hours(-147) },
];

const qualificationTypes: Row[] = [
  ['nvq_caregiver_l3', 'NVQ Level 3 Caregiver (Elder / General)', 'TVEC accredited centre', ['care_worker', 'attendant'], true, false, true, 'Qualified caregiver', 10],
  ['nvq_caregiver_l4', 'NVQ Level 4 Caregiver / Nursing Assistant', 'TVEC accredited centre', ['care_worker', 'attendant'], true, false, true, 'Qualified caregiver', 11],
  ['nvq_elder_care_assistant', 'NVQ Elder Care Assistant', 'TVEC accredited centre', ['care_worker', 'attendant'], true, false, true, 'Qualified caregiver', 12],
  ['nvq_child_care', 'NVQ Child Caregiver / Advanced Certificate in Child Care', 'TVEC, University of Colombo', ['care_worker'], true, false, false, 'Qualified caregiver', 13],
  ['slbfe_caregiver', 'SLBFE caregiver training certificate', 'Sri Lanka Bureau of Foreign Employment', ['care_worker', 'attendant'], true, false, false, 'Qualified caregiver', 14],
  ['ayurveda_caregiving', 'Advance Certificate in Ayurveda Care Giving', 'University of Colombo, Faculty of Indigenous Medicine', ['care_worker'], true, false, false, 'Qualified caregiver', 15],
  ['caregiver_certificate', 'Caregiver certificate course (private or university)', 'Private institute or university', ['care_worker', 'attendant'], true, false, false, 'Qualified caregiver', 16],
  ['diploma_nursing', 'Diploma in Nursing (3 years)', 'Government or private school of nursing', ['care_worker'], true, false, false, 'Trained nurse', 20],
  ['bsc_nursing', 'BSc Nursing', 'State or private university', ['care_worker'], true, false, false, 'Trained nurse', 21],
  ['slnc_registration', 'Sri Lanka Nursing Council registration', 'Sri Lanka Nursing Council', ['care_worker'], true, true, true, 'Registered nurse', 22],
  ['slmc_allied_health', 'SLMC registration (midwife or allied health)', 'Sri Lanka Medical Council', ['care_worker'], true, true, true, 'SLMC registered', 23],
  ['first_aid', 'First aid certificate', 'Sri Lanka Red Cross Society, St John Ambulance', ['care_worker', 'attendant', 'helper'], false, false, false, 'First aid', 30],
  ['bls', 'Basic Life Support (BLS)', 'Hospital or training centre', ['care_worker', 'attendant', 'helper'], false, false, false, 'First aid', 31],
  ['hospital_experience', 'Hospital attendant experience letter', 'Hospital or nursing home', ['attendant'], false, false, false, 'Hospital experience', 40],
  ['housekeeping', 'Housekeeping / domestic worker certificate', 'NVQ or SLBFE', ['helper'], false, false, false, 'Trained housekeeper', 50],
  ['driving_licence', 'Driving licence', 'Department of Motor Traffic', ['helper'], false, false, true, 'Driver', 51],
  ['other', 'Other certificate', 'Enter the institute name', ['care_worker', 'attendant', 'helper'], false, false, false, null, 99],
].map(([code, name, issuer, counts_for, is_professional, is_nurse_registration, needs_number, badge, sort]) => ({
  code, name, issuer, counts_for, is_professional, is_nurse_registration, needs_number, badge, sort,
}));

const tables: Record<string, Row[]> = {
  profiles,
  providers,
  provider_documents: documents,
  provider_references: references,
  care_requests: careRequests,
  request_responses: responses,
  bookings,
  reviews: [],
  reports: [],
  qualification_types: qualificationTypes,
};

const ID_PREFIX: Record<string, string> = {
  provider_documents: 'doc',
  provider_references: 'ref',
  care_requests: 'req',
  request_responses: 'resp',
  bookings: 'bk',
  reviews: 'rev',
  reports: 'rep',
};

// --- Helpers that mirror the SQL functions -------------------------------------

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
};

const qual = (code: string | null) => qualificationTypes.find((q) => q.code === code);
const verifiedDocs = (pid: string) => documents.filter((d) => d.provider_id === pid && d.status === 'verified');

function badges(pid: string): string[] {
  const v = verifiedDocs(pid);
  const out: string[] = [];
  if (v.some((d) => d.kind === 'nic_front') && v.some((d) => d.kind === 'selfie')) out.push('ID verified');
  if (v.some((d) => d.kind === 'police_clearance')) out.push('Police cleared');
  for (const d of v) {
    const b = qual(d.qualification_code)?.badge;
    if (b && !out.includes(b)) out.push(b);
  }
  return out;
}

function level(pid: string): 'nurse' | 'caregiver' | 'any' {
  const v = verifiedDocs(pid).map((d) => qual(d.qualification_code)).filter(Boolean) as Row[];
  if (v.some((q) => q.is_nurse_registration)) return 'nurse';
  if (v.some((q) => q.is_professional)) return 'caregiver';
  return 'any';
}

function matches(p: Row, r: Row): boolean {
  if (p.status !== 'approved' || !p.available_now || p.lat == null) return false;
  if (r.status !== 'open' || new Date(r.expires_at) < new Date() || r.seeker_id === p.id) return false;
  if (!p.types.includes(r.provider_type)) return false;
  if (km(p.lat, p.lng, r.lat, r.lng) > p.radius_km) return false;
  if (r.pref_gender && r.pref_gender !== p.gender) return false;
  if (r.pref_language && !p.languages.includes(r.pref_language)) return false;
  const lv = level(p.id);
  if (r.min_qualification === 'caregiver' && lv === 'any') return false;
  if (r.min_qualification === 'nurse' && lv !== 'nurse') return false;
  return true;
}

const fail = (message: string): Result => ({ data: null, error: { message } });
const ok = (data: any): Result => ({ data, error: null });
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const rpcs: Record<string, (args: Row) => Result> = {
  nearby_requests() {
    const p = providers.find((x) => x.id === ME);
    if (!p) return ok([]);
    const rows = careRequests
      .filter((r) => matches(p, r))
      .map((r) => {
        const { address_line, ward, patient_label, lat, lng, seeker_id, ...safe } = r;
        void address_line; void ward; void patient_label; void lat; void lng; void seeker_id;
        const mine = responses.find((x) => x.request_id === r.id && x.provider_id === ME);
        return { ...safe, distance_km: km(p.lat, p.lng, r.lat, r.lng), my_response: mine?.status ?? null } as Row;
      })
      .sort((a, b) => Number(b.urgency === 'asap') - Number(a.urgency === 'asap') || a.distance_km - b.distance_km);
    return ok(rows);
  },

  respond_to_request({ p_request, p_message, p_rate }) {
    const p = providers.find((x) => x.id === ME);
    const r = careRequests.find((x) => x.id === p_request);
    if (!p || !r || !matches(p, r)) return fail('This request is no longer available to you.');
    const existing = responses.find((x) => x.request_id === r.id && x.provider_id === ME);
    if (existing) Object.assign(existing, { message: p_message ?? '', proposed_rate: p_rate, status: 'interested' });
    else responses.push({ id: newId('resp'), request_id: r.id, provider_id: ME, message: p_message ?? '', proposed_rate: p_rate, status: 'interested', created_at: new Date().toISOString() });
    return ok(null);
  },

  withdraw_response({ p_request }) {
    const x = responses.find((r) => r.request_id === p_request && r.provider_id === ME && r.status === 'interested');
    if (x) x.status = 'withdrawn';
    return ok(null);
  },

  request_responders({ p_request }) {
    const r = careRequests.find((x) => x.id === p_request && x.seeker_id === ME);
    if (!r) return ok([]);
    const rows = responses
      .filter((x) => x.request_id === r.id && ['interested', 'chosen'].includes(x.status))
      .map((x) => {
        const p = providers.find((pp) => pp.id === x.provider_id)!;
        const pr = profiles.find((pp) => pp.id === x.provider_id)!;
        const [first, last] = pr.full_name.split(' ');
        return {
          response_id: x.id,
          provider_id: p.id,
          full_name: last ? `${first} ${last[0]}.` : first,
          gender: p.gender,
          age: p.date_of_birth ? Math.floor((now - new Date(p.date_of_birth).getTime()) / 3.15576e10) : null,
          district: p.district,
          town: p.town,
          languages: p.languages,
          years_experience: p.years_experience,
          bio: p.bio,
          services: p.services,
          rate_hour: p.rate_hour,
          rate_day: p.rate_day,
          rating_avg: p.rating_avg,
          rating_count: p.rating_count,
          badges: badges(p.id),
          distance_km: p.lat != null ? km(p.lat, p.lng, r.lat, r.lng) : null,
          message: x.message,
          proposed_rate: x.proposed_rate,
          status: x.status,
          created_at: x.created_at,
        };
      })
      .sort((a, b) => b.badges.length - a.badges.length || b.rating_avg - a.rating_avg);
    return ok(rows);
  },

  choose_provider({ p_response }) {
    const rr = responses.find((x) => x.id === p_response);
    const r = careRequests.find((x) => x.id === rr?.request_id);
    if (!rr || !r || r.seeker_id !== ME) return fail('Request not found.');
    if (r.status !== 'open') return fail('This request is no longer open.');
    if (rr.status !== 'interested') return fail('This person is no longer available.');
    responses.filter((x) => x.request_id === r.id && x.status === 'interested').forEach((x) => (x.status = x.id === rr.id ? 'chosen' : 'not_chosen'));
    r.status = 'filled';
    const b = { id: newId('bk'), request_id: r.id, seeker_id: ME, provider_id: rr.provider_id, agreed_rate: rr.proposed_rate ?? r.budget_amount, agreed_unit: r.budget_unit, status: 'confirmed', started_at: null, completed_at: null, cancel_reason: null, created_at: new Date().toISOString() };
    bookings.unshift(b);
    return ok(b.id);
  },

  update_booking({ p_booking, p_action, p_reason }) {
    const b = bookings.find((x) => x.id === p_booking);
    if (!b) return fail('Booking not found.');
    const iAmProvider = b.provider_id === ME;
    if (p_action === 'start' && iAmProvider && b.status === 'confirmed') Object.assign(b, { status: 'in_progress', started_at: new Date().toISOString() });
    else if (p_action === 'finish' && iAmProvider && b.status === 'in_progress') Object.assign(b, { status: 'completed', completed_at: new Date().toISOString() });
    else if (p_action === 'cancel' && ['confirmed', 'in_progress'].includes(b.status)) {
      if (!p_reason?.trim()) return fail('Please give a reason.');
      Object.assign(b, { status: 'cancelled', cancel_reason: p_reason, cancelled_by: ME });
    } else return fail(`You cannot ${p_action} this booking now.`);
    return ok(b.status);
  },

  submit_application() {
    const p = providers.find((x) => x.id === ME);
    if (!p) return fail('Start your application first.');
    if (!['draft', 'changes_requested'].includes(p.status)) return fail('This application has already been sent.');
    const mine = documents.filter((d) => d.provider_id === ME);
    const missing: string[] = [];
    if (!p.types.length) missing.push('choose at least one type of work');
    if (!/^([0-9]{9}[VvXx]|[0-9]{12})$/.test(p.nic)) missing.push('a valid NIC number');
    if (p.lat == null) missing.push('your district and location');
    if (!p.services.length) missing.push('at least one service');
    for (const [k, label] of [['nic_front', 'NIC front photo'], ['nic_back', 'NIC back photo'], ['selfie', 'a selfie'], ['gn_certificate', 'Grama Niladhari character certificate']]) {
      if (!mine.some((d) => d.kind === k)) missing.push(label);
    }
    if (p.types.includes('care_worker') && !mine.some((d) => qual(d.qualification_code)?.is_professional && d.status !== 'rejected')) {
      missing.push('a care qualification (NVQ caregiver, nursing diploma, BSc Nursing or similar)');
    }
    if ((p.types.includes('care_worker') || p.types.includes('attendant')) && references.filter((r) => r.provider_id === ME).length < 2) {
      missing.push('two references');
    }
    if (missing.length) return fail('Please add: ' + missing.join('; '));
    Object.assign(p, { status: 'submitted', submitted_at: new Date().toISOString(), review_note: null });
    return ok('submitted');
  },

  admin_review_application({ p_provider, p_decision, p_note }) {
    const p = providers.find((x) => x.id === p_provider);
    if (!p) return fail('Not found.');
    Object.assign(p, { status: p_decision, review_note: p_note ?? null });
    if (p_decision === 'approved') p.approved_at = new Date().toISOString();
    return ok(null);
  },
};

// --- Query builder (the subset of supabase-js the app uses) --------------------

const EMBEDS: Record<string, Record<string, (row: Row) => any>> = {
  care_requests: {
    request_responses: (row) => [{ count: responses.filter((x) => x.request_id === row.id && x.status !== 'withdrawn').length }],
  },
  bookings: { care_requests: (row) => careRequests.find((r) => r.id === row.request_id) ?? null },
  providers: { profiles: (row) => profiles.find((p) => p.id === row.id) ?? null },
};

class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private max: number | null = null;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: Row | null = null;
  private columns = '*';
  private mode: 'many' | 'single' | 'maybe' = 'many';

  constructor(private table: string) {}

  select(columns = '*') {
    this.columns = columns;
    return this;
  }
  insert(row: Row) {
    this.op = 'insert';
    this.payload = row;
    return this;
  }
  update(patch: Row) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }
  upsert(row: Row) {
    this.op = 'upsert';
    this.payload = row;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(col: string, v: any) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  in(col: string, vs: any[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending ?? true };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  single() {
    this.mode = 'single';
    return this;
  }
  maybeSingle() {
    this.mode = 'maybe';
    return this;
  }

  private rows() {
    return (tables[this.table] ??= []);
  }

  private shape(row: Row): Row {
    const out = clone(row);
    for (const m of this.columns.matchAll(/(\w+):(\w+)\(/g)) {
      const [, alias, target] = m;
      const fn = EMBEDS[this.table]?.[target];
      if (fn) out[alias] = clone(fn(row));
    }
    return out;
  }

  private run(): Result {
    const all = this.rows();
    let affected: Row[] = [];
    if (this.op === 'insert') {
      const row: Row = { id: newId(ID_PREFIX[this.table] ?? "row"), created_at: new Date().toISOString(), ...this.payload };
      if (this.table === 'care_requests') {
        row.status = 'open';
        row.expires_at = hours(['asap', 'today'].includes(row.urgency) ? 6 : 48);
      }
      if (this.table === 'provider_documents') Object.assign(row, { status: 'pending', review_note: null });
      if (this.table === 'reviews') this.afterReview(row);
      all.push(row);
      affected = [row];
    } else if (this.op === 'upsert') {
      const existing = all.find((r) => r.id === this.payload!.id);
      if (existing) Object.assign(existing, this.payload);
      else all.push({ ...baseProvider, status: 'draft', submitted_at: null, rating_avg: 0, rating_count: 0, created_at: new Date().toISOString(), ...this.payload });
      affected = [all.find((r) => r.id === this.payload!.id)!];
    } else {
      affected = all.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') affected.forEach((r) => Object.assign(r, this.payload));
      if (this.op === 'delete') tables[this.table] = all.filter((r) => !affected.includes(r));
    }
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      affected = [...affected].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
    }
    if (this.max != null) affected = affected.slice(0, this.max);
    const data = affected.map((r) => this.shape(r));
    if (this.mode === 'single') return data.length === 1 ? ok(data[0]) : fail('Not found.');
    if (this.mode === 'maybe') return ok(data[0] ?? null);
    return ok(this.op === 'select' || this.columns !== '*' ? data : null);
  }

  private afterReview(review: Row) {
    const p = providers.find((x) => x.id === review.target_id);
    if (!p) return;
    p.rating_avg = Math.round(((p.rating_avg * p.rating_count + review.stars) / (p.rating_count + 1)) * 100) / 100;
    p.rating_count += 1;
  }

  then<A = Result, B = never>(onOk?: ((v: Result) => A | PromiseLike<A>) | null, onErr?: ((e: any) => B | PromiseLike<B>) | null) {
    return new Promise<Result>((resolve) => setTimeout(() => resolve(this.run()), 150)).then(onOk, onErr);
  }
}

// --- Auth and storage ------------------------------------------------------------

type Listener = (event: string, session: any) => void;
let session: any = null;
const listeners: Listener[] = [];
const files: Record<string, string> = {};

function signIn(email: string, name?: string, phone?: string) {
  const me = profiles.find((p) => p.id === ME)!;
  if (name) me.full_name = name;
  if (phone) me.phone = phone;
  session = { access_token: 'demo', user: { id: ME, email: email || 'demo@lotuslink.lk' } };
  listeners.forEach((l) => l('SIGNED_IN', session));
  return { data: { session, user: session.user }, error: null };
}

export function createDemoClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        listeners.push(cb);
        return { data: { subscription: { unsubscribe: () => listeners.splice(listeners.indexOf(cb), 1) } } };
      },
      signInWithPassword: async ({ email }: { email: string }) => signIn(email),
      signUp: async ({ email, options }: { email: string; options?: { data?: Row } }) =>
        signIn(email, options?.data?.full_name, options?.data?.phone),
      signOut: async () => {
        session = null;
        listeners.forEach((l) => l('SIGNED_OUT', null));
        return { error: null };
      },
    },
    from: (table: string) => new Query(table),
    rpc: async (name: string, args: Row = {}) => {
      await new Promise((r) => setTimeout(r, 150));
      const fn = rpcs[name];
      return fn ? clone(fn(args)) : fail(`Demo mode has no ${name}()`);
    },
    storage: {
      from: () => ({
        upload: async (path: string) => ok({ path }),
        createSignedUrl: async (path: string) => ok({ signedUrl: files[path] ?? DOC_PLACEHOLDER }),
        remove: async () => ok(null),
      }),
    },
  };
}

/** Demo uploads keep the photo on the phone and just remember where it is. */
export function rememberDemoFile(path: string, uri: string) {
  files[path] = uri;
}
