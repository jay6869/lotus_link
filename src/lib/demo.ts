/* eslint-disable @typescript-eslint/no-explicit-any */
// Demo mode: a fake, in-memory stand-in for Supabase so the app can be tried
// without a backend. It runs when .env.local has no Supabase settings.
// Data resets every time the app reloads. Only the calls the app makes are supported.
// It also plays the "other side": carers answer your requests, families reply in chat.

import { CONTACT_MESSAGE, hasContactDetails } from './contact';
import { carerDemoVisit, doctorDemo, doctorTables } from './demo-doctors';
import { isBlocked, pharmaciesToReview, pharmacyDemo, pharmacyTables, pharmacyTriggers, unreadMedicines } from './demo-pharmacy';

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null };

const ME = 'demo-user';
const now = Date.now();
const hours = (h: number) => new Date(now + h * 3600 * 1000).toISOString();
const stamp = () => new Date().toISOString();
let seq = 1;
const newId = (prefix: string) => `${prefix}-${seq++}`;
/** A drawn page that says "Sample document". It is kept here so the sample app asks no other site for it. */
const DOC_PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAeAAAAFACAMAAABTFl9JAAAASFBMVEX38ur07+ft6uHl49jh39Td3NHd3MvX18vP0MPLzb/Jzbi8wLCor53ZqaChqZWcpZGVn4qOmIOFkXp+jHRxgWdpeV5idFhfcVWmAikfAAAGjklEQVR42u3daXvhagCAYQmGirFk/f//9EQ2SyhtR4/E/XyaqURc7y2Lt8pkIkmSJEmSJEmSJD3YSoMP8HsDO4oN/RgMGLAAC7AAC7AACzBgwIAFWIAFWIAFGDBgwAIswAIswAIswIANEWABFmABFmABBgwYsAB/oU2RPLbgn6KYMfs94MU2yfI02UVTwGME3hRt2UiBt0X8xsDrokiiaRB+7HLAIwQOsiIJ6n/OdoDHB7woimjsF1lvDbzsAQfLTZLmWbwOq//uiv1kvkuz5HAf002ap80N1S1/9scfdMDh+nDVtl/2N7bP8mQddMDzbbmhdNNd3IXruFwxjg73lxSb7ik4/fyBXGzwsOBsV96+qW7/aC8xNm8JPCuKiyNz1A5I2o7rMqv+H03mafWPOGgH8iM/WbIFbhbvj+i6/nG8aICjeu0ibx5et+L+BvCNB3KxwXLBRf2TJARcDmSxXZwB76N5GMyirPbaFXG6nQezfZFP03gRhOt2ny9vyfbzYLrO69N4AzzPizQq72BzeWxYHWyDMMr2NXA58skyDFdpkVcPYJEXWXm5N11stteBbzyQyw0eFtzVt28coiezw86QxZtVeHlDXiyq4Sq21ZE7LdL6cixu9tRdvatVctEROC7SsNlhs7P7TJvLuRKyAk6bBafNUylpjgTtE68HfOOBXG5w1x6Uts0Lv/cGLk9g9fEu34SX+3ZUDVceNsNUfDTH8DxoRrwBiasRrIHn3Y5bXqCvzi/nupPkAbj8/6o7Kcx6l3tXgK8/kN4GuwWXzZpvDnwYw2iTtKes5lKnO2vt2kun8ogXtOMW1iOedifXrAOOmlsr9/XZuT0PumP17HTBWUV0suIN4OsPpLfBbsFpUR2DANejHDenrO6SpQXet0BZ76R4vC4LW+By+PO8uXqqj6ndsyA97suz9llR7XkV8Pp8Ju3qVfS1B9LbYLdg2BwzANfDkVUDdzjFHa6y2iF+EDg4AT72S8DnGwR8o33F9NHNQqR3ga8fom/MeH7xEB23z47VHeDeBgHfKC7y0+Gb3z9EX7vIOl5L9efMPr3I+nN+kbVvVbZ3gHsbBHw2bbhtd5vy1Utcj3Y1nkH8APC1l0lJe7F2Wf9lUr1gePVl0rp8udu8yv0cuLfBHvDx5PCWc9H5bjUNwsU6q199hHk1/bBM0vvn4KSa6IguJjqy8iRe3uNsuT4f+MuJjtVhoiO4NdExLe+1Wnp3D/hygz3gwxMwfF/grjw6narMFvFd4G6qcnY6VblIu7sMvz9V2T6O3b2LrN4Ge8BB+s5TlfNol6R5nsbr9vj4cZjx30wnDwBPFvus/8uGINoffokQr+cP/LIhP/tlQ9L9sqF+HEk0uQ98scEe8GRabudtgb9fN5ACLMACDBgwYAEWYAEWYAEWYMCAAQuwAAuwAAswYMCABViABViABRgwYMACLMACLMACLMCAAQMWYAEWYP0+8B/9qwADBgwYMGDAgAEDFmABBmwmS4AFGLAAC7AAC7AACzBgwIAFWIAFWIAFGDBgwAIswBoIsDdDDuMdmYABAwYswAIswAIMGDBgM1lmsgRYgAVYgAUYMGDAAizAAizAAizAgAEDFmABFmAB1r8D9obGV/lWBsCAAQMGDFiAAQMGDBgwYMBmssxkAQYswAIswAIswIABAxZgARZgARZgwIABC7AAC7AA67eAvVVyGO/IBAwYMGABFmABBgwYMGDAZrLMZAmwAOvT/h4DPGLcnyADHoruN40BvzLvnZ8BHjLvl24BPDTf79wIeCi8P1wC8JB9vyoM+NV8/91igAfq+yVhwAP0/cqigIfo+4WFAQ/S9/HFAQ/T9+EVAL8O8FPWADxU3wfXATzMA/TDKwEe7A782FreVfkK37vw3XdsPLAeYMCAnw389wfAfwEPAvhpawIGDPjJwD94U+z9dQEDBgwY8PiA9Qq+99cGDFiABViAAQMGDBgwYMCAAQuwni9sLhowYMACrP9F+InvyRJgPc70eu+L1gvsws/8ywYB1pOF/fnouM/C/j545Luwv/Aft7DP6Bj3Qdqn7Ixb2OdkjVvYJ92NW9hnVY5b2KfNjlvY50UPWtgnvr+3sO9sGAOxb10ZvbDvTRo/sW8+ewNi3134TsbfuRvAA0H+7l0AHnmAAQuwAAuwAAuwAAMGDFiABViABViAAQMGLMACLMACLMACDBgwYAEWYAHWU4A19AC/M7AkSZIkSZIkSZJ00n/3tFf+IFdSHgAAAABJRU5ErkJggg==';
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

// --- Seed data ----------------------------------------------------------------

const person = (id: string, full_name: string, phone: string): Row => ({
  id,
  full_name,
  phone,
  is_admin: false,
  avatar_url: null,
  emergency_name: null,
  emergency_phone: null,
  mode: 'family',
});

const profiles: Row[] = [
  { ...person(ME, 'Demo User', '0770000000'), emergency_name: 'Nimal (brother)', emergency_phone: '0711112222' },
  person('p-nimali', 'Nimali Perera', '0771234567'),
  person('p-kumari', 'Kumari Fernando', '0772345678'),
  person('p-ruwan', 'Ruwan Jayasinghe', '0713456789'),
  person('p-fathima', 'Fathima Rizwan', '0754567890'),
  person('p-anoma', 'Anoma Dissanayake', '0719876543'),
  person('p-sunil', 'Sunil Bandara', '0758765432'),
  person('p-tharindu', 'Tharindu Silva', '0765678901'),
  person('p-selvi', 'Selvi Rajan', '0776789012'),
  person('s-saman', 'Saman Silva', '0717890123'),
  person('s-dilani', 'Dilani Wickramasinghe', '0778901234'),
  person('s-nazeer', 'Mohamed Nazeer', '0779012345'),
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
  { ...baseProvider, id: 'p-nimali', types: ['care_worker', 'attendant'], nic: '199012345678', gender: 'female', date_of_birth: '1990-04-12', district: 'Colombo', town: 'Nugegoda', lat: 6.8649, lng: 79.8997, years_experience: 6, bio: 'NVQ Level 4 caregiver. Five years at a private elder care home in Kotte. Patient with dementia and bedridden elders.', services: ['elder_care', 'dementia_care', 'bedridden_care', 'medication'], rate_hour: 600, rate_day: 4500, status: 'approved', rating_avg: 4.8, rating_count: 23 },
  { ...baseProvider, id: 'p-kumari', types: ['care_worker'], nic: '198523456789', gender: 'female', date_of_birth: '1985-09-03', district: 'Colombo', town: 'Dehiwala', lat: 6.8511, lng: 79.8659, years_experience: 12, bio: 'Registered nurse (SLNC). Former ward sister at Kalubowila, now doing home nursing: dressings, BP and sugar checks, after-surgery care.', services: ['post_surgery', 'wound_care', 'vitals', 'elder_care', 'palliative'], rate_hour: 1200, rate_day: 8000, status: 'approved', rating_avg: 4.9, rating_count: 41, languages: ['sinhala', 'tamil', 'english'] },
  { ...baseProvider, id: 'p-ruwan', types: ['attendant'], nic: '881234567V', gender: 'male', date_of_birth: '1988-01-20', district: 'Colombo', town: 'Borella', lat: 6.9147, lng: 79.8778, years_experience: 4, bio: 'Hospital attendant at NHSL wards for four years. Night stays, feeding and helping patients to the bathroom.', services: ['hospital_bedside', 'night_stay', 'feeding_toileting', 'discharge_help'], rate_hour: 400, rate_day: 3500, status: 'approved', rating_avg: 4.6, rating_count: 12 },
  { ...baseProvider, id: 'p-fathima', types: ['helper'], nic: '199578901234', gender: 'female', date_of_birth: '1995-06-30', district: 'Colombo', town: 'Dematagoda', lat: 6.9357, lng: 79.8781, years_experience: 3, bio: 'Cleaning, cooking and pharmacy runs for elderly families. Halal cooking.', services: ['cleaning', 'cooking', 'pharmacy_runs', 'errands'], rate_hour: 350, rate_day: 2800, status: 'approved', rating_avg: 4.7, rating_count: 9, languages: ['tamil', 'sinhala'], overnight: false },
  { ...baseProvider, id: 'p-anoma', types: ['care_worker', 'helper'], nic: '199245678123', gender: 'female', date_of_birth: '1992-03-15', district: 'Colombo', town: 'Maharagama', lat: 6.848, lng: 79.9265, years_experience: 5, bio: 'NVQ Level 3 caregiver and first aid trained. Live-in elder care, cooking and companionship.', services: ['elder_care', 'companionship', 'cooking', 'medication'], rate_hour: 500, rate_day: 3800, status: 'approved', rating_avg: 4.5, rating_count: 7, live_in: true, available_now: false },
  { ...baseProvider, id: 'p-sunil', types: ['helper'], nic: '197812345V', gender: 'male', date_of_birth: '1978-08-08', district: 'Kandy', town: 'Peradeniya', lat: 7.2575, lng: 80.5972, years_experience: 15, bio: 'Driver and helper. Takes elders to clinics and channelling, helps with shopping and moving.', services: ['driving', 'errands', 'moving', 'gardening'], rate_hour: 450, rate_day: 3500, status: 'approved', rating_avg: 4.4, rating_count: 15, overnight: false },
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

const ID_KINDS = ['nic_front', 'nic_back', 'selfie', 'gn_certificate'];

const documents: Row[] = [
  ...['p-nimali', 'p-kumari', 'p-ruwan', 'p-fathima', 'p-anoma', 'p-sunil'].flatMap((p) => ID_KINDS.map((k) => doc(p, k, 'verified'))),
  doc('p-nimali', 'qualification', 'verified', { qualification_code: 'nvq_caregiver_l4', institution: 'Lanka Hospitals Academy', year: 2021, reference_number: 'NVQ/4/2021/1182' }),
  doc('p-nimali', 'qualification', 'verified', { qualification_code: 'first_aid', institution: 'Sri Lanka Red Cross Society', year: 2024 }),
  doc('p-kumari', 'qualification', 'verified', { qualification_code: 'diploma_nursing', institution: 'School of Nursing, Colombo', year: 2008 }),
  doc('p-kumari', 'qualification', 'verified', { qualification_code: 'slnc_registration', reference_number: 'SLNC 23871' }),
  doc('p-kumari', 'police_clearance', 'verified'),
  doc('p-ruwan', 'qualification', 'verified', { qualification_code: 'hospital_experience', institution: 'National Hospital of Sri Lanka' }),
  doc('p-anoma', 'qualification', 'verified', { qualification_code: 'nvq_caregiver_l3', institution: 'TVEC Maharagama', year: 2020, reference_number: 'NVQ/3/2020/0719' }),
  doc('p-anoma', 'qualification', 'verified', { qualification_code: 'first_aid', institution: 'St John Ambulance', year: 2023 }),
  doc('p-sunil', 'qualification', 'verified', { qualification_code: 'driving_licence', reference_number: 'B1234567' }),
  doc('p-sunil', 'police_clearance', 'verified'),
  ...ID_KINDS.map((k) => doc('p-tharindu', k, 'pending')),
  doc('p-tharindu', 'qualification', 'pending', { qualification_code: 'nvq_caregiver_l3', institution: 'Lanka Hospitals Academy', year: 2025, reference_number: 'NVQ/3/2025/0441' }),
  ...ID_KINDS.map((k) => doc('p-selvi', k, 'pending')),
];

const references: Row[] = [
  { id: newId('ref'), provider_id: 'p-tharindu', name: 'Mrs. Gunawardena', relationship: 'Patient family, cared for her father 1 year', phone: '0712223344', checked: false, created_at: hours(-20) },
  { id: newId('ref'), provider_id: 'p-tharindu', name: 'Sister Perera', relationship: 'Ward sister, training placement', phone: '0773334455', checked: true, created_at: hours(-20) },
  { id: newId('ref'), provider_id: 'p-selvi', name: 'Mr. Kandasamy', relationship: 'Past employer', phone: '0764445566', checked: false, created_at: hours(-5) },
  { id: newId('ref'), provider_id: 'p-selvi', name: 'Mrs. Rodrigo', relationship: 'Neighbour, patient family', phone: '0715556677', checked: false, created_at: hours(-5) },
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
  target_provider_id: null,
  repeat_weekdays: null,
  auto_book: false,
  declined_by: null,
  replaces_booking_id: null,
  expires_at: hours(40),
  created_at: hours(-2),
  ...r,
});

const careRequests: Row[] = [
  // Open requests from other families, for the Jobs tab.
  request({ seeker_id: 's-saman', provider_type: 'care_worker', services: ['elder_care', 'medication'], patient_label: 'Amma', patient_age: 81, patient_gender: 'female', mobility: 'needs_help', condition: 'Diabetic, weak after a fall last month', district: 'Colombo', lat: 6.879, lng: 79.877, address_line: '45/2 Temple Road, Kirulapone', urgency: 'asap', start_at: hours(1), pattern: 'daily_hours', hours_per_day: 8, days: 14, budget_amount: 4000, budget_unit: 'day', expires_at: hours(5), created_at: hours(-0.4) }),
  request({ seeker_id: 's-dilani', provider_type: 'attendant', services: ['hospital_bedside', 'night_stay'], patient_label: 'Mr. W', patient_age: 67, patient_gender: 'male', mobility: 'bedridden', condition: 'Recovering from bypass surgery', setting: 'hospital', hospital_name: 'National Hospital of Sri Lanka', ward: 'Ward 45, bed 12', district: 'Colombo', lat: 6.9189, lng: 79.8676, start_at: hours(9), pattern: 'overnight', days: 5, pref_gender: 'male', budget_amount: 3500, budget_unit: 'day' }),
  request({ seeker_id: 's-nazeer', provider_type: 'helper', services: ['cleaning', 'cooking'], district: 'Colombo', lat: 6.9094, lng: 79.8946, address_line: 'Rajagiriya', start_at: hours(30), pattern: 'daily_hours', hours_per_day: 4, days: 7, budget_amount: 400, budget_unit: 'hour', notes: 'Elderly couple, halal cooking please.' }),
  request({ seeker_id: 's-saman', provider_type: 'care_worker', services: ['post_surgery', 'wound_care'], patient_label: 'Thaththa', patient_age: 74, patient_gender: 'male', mobility: 'needs_help', condition: 'Hip replacement, dressing changes', district: 'Colombo', lat: 6.8747, lng: 79.8605, start_at: hours(20), days: 10, min_qualification: 'nurse', budget_amount: 7000, budget_unit: 'day' }),
  request({ seeker_id: 's-dilani', provider_type: 'care_worker', services: ['elder_care', 'companionship'], patient_label: 'Achchi', patient_age: 88, patient_gender: 'female', mobility: 'independent', condition: 'Lives alone, needs company and meals', district: 'Colombo', lat: 6.8868, lng: 79.8937, start_at: hours(50), pattern: 'daily_hours', hours_per_day: 6, days: 30, budget_amount: 3500, budget_unit: 'day', created_at: hours(-6) }),
  // The demo user's own requests, for the Home and Bookings tabs.
  request({ id: 'req-mine-open', seeker_id: ME, provider_type: 'care_worker', services: ['elder_care', 'dementia_care'], patient_label: 'Aachchi', patient_age: 86, patient_gender: 'female', mobility: 'needs_help', condition: 'Early dementia, needs company and meals', district: 'Colombo', lat: 6.8868, lng: 79.8737, address_line: '12 Lauries Road, Bambalapitiya', start_at: hours(26), pattern: 'daily_hours', hours_per_day: 8, days: 30, budget_amount: 4500, budget_unit: 'day', created_at: hours(-3) }),
  request({ id: 'req-mine-booked', seeker_id: ME, provider_type: 'attendant', services: ['hospital_bedside', 'night_stay'], patient_label: 'Uncle', patient_age: 72, patient_gender: 'male', mobility: 'bedridden', setting: 'hospital', hospital_name: 'Asiri Central Hospital', ward: 'Room 512', district: 'Colombo', lat: 6.9183, lng: 79.8693, start_at: hours(4), pattern: 'overnight', days: 3, budget_amount: 3500, budget_unit: 'day', status: 'filled', created_at: hours(-30) }),
  request({ id: 'req-mine-done', seeker_id: ME, provider_type: 'helper', services: ['cleaning', 'pharmacy_runs'], district: 'Colombo', lat: 6.8868, lng: 79.8737, address_line: '12 Lauries Road, Bambalapitiya', start_at: hours(-120), days: 1, budget_amount: 2800, budget_unit: 'day', status: 'filled', created_at: hours(-150) }),
  request({ id: 'req-clinic', seeker_id: 's-nazeer', provider_type: 'helper', services: ['clinic_escort', 'driving'], district: 'Kandy', lat: 7.2906, lng: 80.6337, address_line: 'Katugastota Road, Kandy', start_at: hours(-36), days: 1, budget_amount: 3500, budget_unit: 'day', status: 'filled', created_at: hours(-60) }),
  // A visit whose carer cancelled this morning, to try "Find another carer".
  request({ id: 'req-mine-left', seeker_id: ME, provider_type: 'helper', services: ['cooking', 'companionship'], patient_label: 'Aachchi', patient_age: 86, patient_gender: 'female', district: 'Colombo', lat: 6.8868, lng: 79.8737, address_line: '12 Lauries Road, Bambalapitiya', start_at: hours(46), hours_per_day: 4, budget_amount: 450, budget_unit: 'hour', status: 'filled', created_at: hours(-60) }),
];

const responses: Row[] = [
  { id: newId('resp'), request_id: 'req-mine-open', provider_id: 'p-nimali', message: 'I have cared for two dementia patients. I can start tomorrow at 8 AM.', proposed_rate: 4500, status: 'interested', created_at: hours(-2) },
  { id: newId('resp'), request_id: 'req-mine-open', provider_id: 'p-kumari', message: 'Registered nurse. I can also check her blood pressure and sugar every day.', proposed_rate: 6500, status: 'interested', created_at: hours(-1) },
  { id: newId('resp'), request_id: 'req-mine-booked', provider_id: 'p-ruwan', message: '', proposed_rate: null, status: 'chosen', created_at: hours(-28) },
  { id: newId('resp'), request_id: 'req-mine-done', provider_id: 'p-fathima', message: '', proposed_rate: null, status: 'chosen', created_at: hours(-148) },
];

const booking = (b: Row): Row => ({ started_at: null, completed_at: null, cancel_reason: null, cancelled_by: null, cancelled_at: null, family_confirmed_at: null, plan_id: null, visit_on: null, ...b });

const bookings: Row[] = [
  booking({ id: 'bk-ruwan', request_id: 'req-mine-booked', seeker_id: ME, provider_id: 'p-ruwan', agreed_rate: 3500, agreed_unit: 'day', status: 'confirmed', created_at: hours(-27) }),
  booking({ id: 'bk-fathima', request_id: 'req-mine-done', seeker_id: ME, provider_id: 'p-fathima', agreed_rate: 2800, agreed_unit: 'day', status: 'completed', started_at: hours(-120), completed_at: hours(-114), created_at: hours(-147) }),
  booking({ id: 'bk-anoma', request_id: 'req-mine-left', seeker_id: ME, provider_id: 'p-anoma', agreed_rate: 450, agreed_unit: 'hour', status: 'cancelled', cancelled_by: 'p-anoma', cancelled_at: hours(-1), cancel_reason: 'Not well', created_at: hours(-55) }),
  booking({ id: 'bk-clinic', request_id: 'req-clinic', seeker_id: 's-nazeer', provider_id: 'p-sunil', agreed_rate: 3500, agreed_unit: 'day', status: 'completed', started_at: hours(-35), completed_at: hours(-31), family_confirmed_at: hours(-30), created_at: hours(-58) }),
];

const carePlans: Row[] = [];

const review = (target_id: string, author_id: string, stars: number, comment: string, h: number): Row => ({
  id: newId('rev'),
  booking_id: null,
  author_id,
  target_id,
  stars,
  comment,
  created_at: hours(h),
});

const reviews: Row[] = [
  review('p-nimali', 's-saman', 5, 'Very kind with Amma. Always on time and kept a note of her medicines.', -50),
  review('p-nimali', 's-dilani', 5, 'Patient and gentle. Our grandmother asks for her by name.', -300),
  review('p-nimali', 's-nazeer', 4, 'Good care. Needed a little reminding about meal times at first.', -800),
  review('p-kumari', 's-dilani', 5, 'Changed the dressings perfectly after the surgery. Explained everything.', -90),
  review('p-kumari', 's-saman', 5, 'A real nurse, very professional.', -600),
  review('p-ruwan', 's-dilani', 5, 'Stayed every night at NHSL. Helped the nurses a lot.', -200),
  review('p-ruwan', 's-nazeer', 4, 'Reliable and strong, could lift my father easily.', -700),
  review('p-fathima', 's-saman', 5, 'House spotless and food was lovely.', -400),
  review('p-anoma', 's-saman', 4, 'Good company for my mother.', -500),
  review('p-sunil', 's-dilani', 5, 'Took Appachchi to Kandy hospital clinic and waited with him.', -350),
];

const messages: Row[] = [
  { id: newId('msg'), booking_id: 'bk-ruwan', sender_id: 'p-ruwan', body: 'Hello, I will be at Asiri Central by 7 PM. Which room?', read_at: hours(-20), created_at: hours(-20) },
  { id: newId('msg'), booking_id: 'bk-ruwan', sender_id: ME, body: 'Room 512, 5th floor. Please ask for the nurse station first.', read_at: hours(-19), created_at: hours(-19.5) },
  { id: newId('msg'), booking_id: 'bk-ruwan', sender_id: 'p-ruwan', body: 'Okay, I will bring my own food. See you tonight.', read_at: null, created_at: hours(-0.5) },
  { id: newId('msg'), booking_id: 'bk-fathima', sender_id: 'p-fathima', body: 'I have the medicines from Healthguard. Coming now.', read_at: hours(-117), created_at: hours(-117) },
];

const careLogs: Row[] = [
  { id: newId('log'), booking_id: 'bk-fathima', author_id: 'p-fathima', kind: 'activity', body: 'Cleaned the kitchen, bathroom and living room.', created_at: hours(-118) },
  { id: newId('log'), booking_id: 'bk-fathima', author_id: 'p-fathima', kind: 'medication', body: 'Picked up the monthly medicines from Healthguard. Receipt on the fridge.', created_at: hours(-116) },
  { id: newId('log'), booking_id: 'bk-fathima', author_id: 'p-fathima', kind: 'meal', body: 'Cooked rice and three curries for lunch and dinner.', created_at: hours(-115) },
];

const notification = (user_id: string, kind: string, title: string, body: string, link: string | null, h: number, read = false): Row => ({
  id: newId('ntf'),
  user_id,
  kind,
  title,
  body,
  link,
  read_at: read ? hours(h) : null,
  created_at: hours(h),
});

const notifications: Row[] = [
  notification(ME, 'message', 'Message from Ruwan', 'Okay, I will bring my own food. See you tonight.', '/chat/bk-ruwan', -0.5),
  notification(ME, 'response', 'Kumari can help', 'Registered nurse. I can also check her blood pressure and sugar every day.', '/request/req-mine-open', -1),
  notification(ME, 'response', 'Nimali can help', 'I have cared for two dementia patients. I can start tomorrow at 8 AM.', '/request/req-mine-open', -2, true),
  notification(ME, 'booking', 'Visit finished', 'Please rate Fathima.', '/booking/bk-fathima', -114, true),
];

/** Holds the demo person's alerts for the sides of the app they are not using. */
const AWAY = 'me-away';
notifications.push(
  notification(AWAY, 'review', 'New carer application', 'Selvi, Colombo is waiting for review.', '/admin/p-selvi', -5),
  notification(AWAY, 'review', 'New carer application', 'Tharindu, Gampaha is waiting for review.', '/admin/p-tharindu', -20, true),
  notification(AWAY, 'review', 'New safety report', 'Very late: came 1 hour late to take my father to the clinic.', '/admin', -30, true)
);

const favourites: Row[] = [{ user_id: ME, provider_id: 'p-kumari', created_at: hours(-48) }];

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

const reports: Row[] = [
  { id: newId('rep'), reporter_id: 's-nazeer', reported_id: 'p-sunil', booking_id: 'bk-clinic', reason: 'Very late: came 1 hour late to take my father to the clinic.', resolved: false, created_at: hours(-30) },
];

// Carers sharing their location: the demo carer Ruwan is on his way to you.
const visitLocations: Row[] = [{ booking_id: 'bk-ruwan', lat: 6.9365, lng: 79.8815, accuracy_m: 30, updated_at: hours(-0.02) }];
const pushTokens: Row[] = [];
// Families who booked these carers more than once, before the demo starts.
const RETURNING: Record<string, number> = { 'p-nimali': 6, 'p-kumari': 9, 'p-ruwan': 3, 'p-fathima': 2 };

const tables: Record<string, Row[]> = {
  profiles,
  providers,
  provider_documents: documents,
  provider_references: references,
  care_requests: careRequests,
  request_responses: responses,
  bookings,
  care_plans: carePlans,
  reviews,
  reports,
  qualification_types: qualificationTypes,
  notifications,
  messages,
  care_logs: careLogs,
  favourites,
  visit_locations: visitLocations,
  push_tokens: pushTokens,
  ...doctorTables,
  ...pharmacyTables,
};

const ID_PREFIX: Record<string, string> = {
  provider_documents: 'doc',
  provider_references: 'ref',
  care_requests: 'req',
  request_responses: 'resp',
  bookings: 'bk',
  reviews: 'rev',
  reports: 'rep',
  notifications: 'ntf',
  messages: 'msg',
  care_logs: 'log',
  medicine_messages: 'mmsg',
};

/** Columns the database fills in when a row is inserted. */
const DEFAULTS: Record<string, () => Row> = {
  messages: () => ({ sender_id: ME, read_at: null }),
  medicine_messages: () => ({ sender_id: ME, read_at: null }),
  care_logs: () => ({ author_id: ME }),
  favourites: () => ({ user_id: ME }),
  reviews: () => ({ author_id: ME }),
  reports: () => ({ reporter_id: ME, resolved: false, about: 'visit', subject_id: null }),
  provider_references: () => ({ checked: false }),
  provider_documents: () => ({ status: 'pending', review_note: null }),
  care_requests: () => ({ seeker_id: ME, status: 'open', target_provider_id: null, repeat_weekdays: null, auto_book: false, declined_by: null, replaces_booking_id: null }),
};

// --- Helpers that mirror the SQL functions -------------------------------------

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
};

/** Like the server: other people's places are only ever told in whole kilometres, at least 1, so nobody can be found by measuring. */
const rough = (d: number) => Math.max(1, Math.round(d));

const qual = (code: string | null) => qualificationTypes.find((q) => q.code === code);
const verifiedDocs = (pid: string) => documents.filter((d) => d.provider_id === pid && d.status === 'verified');
const profileOf = (id: string) => profiles.find((p) => p.id === id);
const firstName = (id: string) => (profileOf(id)?.full_name ?? 'Someone').split(' ')[0];
const shortName = (id: string) => {
  const [first, last] = (profileOf(id)?.full_name ?? 'Someone').split(' ');
  return last ? `${first} ${last[0]}.` : first;
};
const ageOf = (dob: string | null) => (dob ? Math.floor((now - new Date(dob).getTime()) / 3.15576e10) : null);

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

/** Mirrors provider_matches_request(): a direct request only goes to its carer. */
function matches(p: Row, r: Row, ignoreAvailability = false): boolean {
  if (p.status !== 'approved' || p.lat == null) return false;
  if (r.status !== 'open' || new Date(r.expires_at) < new Date() || r.seeker_id === p.id) return false;
  if (r.declined_by === p.id) return false;
  if (r.target_provider_id) return r.target_provider_id === p.id && p.types.includes(r.provider_type);
  if (r.replaces_booking_id && bookings.some((b) => b.id === r.replaces_booking_id && b.provider_id === p.id)) return false;
  if (!ignoreAvailability && !p.available_now) return false;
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
const clone = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

const completedJobs = (pid: string) => bookings.filter((b) => b.provider_id === pid && b.status === 'completed').length;

/** Mirrors provider_track_record(). */
function trackRecord(pid: string) {
  const perFamily = new Map<string, number>();
  bookings.filter((b) => b.provider_id === pid && b.status === 'completed').forEach((b) => perFamily.set(b.seeker_id, (perFamily.get(b.seeker_id) ?? 0) + 1));
  const late = bookings.filter((b) => {
    if (b.provider_id !== pid || b.status !== 'cancelled' || b.cancelled_by !== pid || !b.cancelled_at) return false;
    const start = new Date(careRequests.find((r) => r.id === b.request_id)!.start_at).getTime();
    return new Date(b.cancelled_at).getTime() > start - 12 * 3600 * 1000;
  });
  return { repeat_families: (RETURNING[pid] ?? 0) + [...perFamily.values()].filter((n) => n > 1).length, late_cancels: late.length };
}

/** Have these two booked before? Mirrors the check in care_request_defaults(). */
const known = (seeker: string, pid: string | null) => !!pid && bookings.some((b) => b.seeker_id === seeker && b.provider_id === pid && b.status !== 'cancelled');

const DAY = 24 * 3600 * 1000;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Mirrors top_up_plan(): the visits of the next 14 days. */
function topUpPlan(planId: string | null) {
  const plan = carePlans.find((x) => x.id === planId && x.status === 'active');
  if (!plan || providers.find((p) => p.id === plan.provider_id)?.status !== 'approved') return 0;
  const first = careRequests.find((r) => r.id === plan.request_id)!;
  const start = new Date(first.start_at);
  let added = 0;
  for (let i = 1; start.getTime() + i * DAY < Date.now() + 14 * DAY; i++) {
    const at = new Date(start.getTime() + i * DAY);
    if (at.getTime() < Date.now() || !plan.weekdays.includes(at.getDay())) continue;
    if (bookings.some((b) => b.plan_id === plan.id && b.visit_on === dayKey(at))) continue;
    const r = { ...first, id: newId('req'), start_at: at.toISOString(), days: 1, status: 'filled', target_provider_id: plan.provider_id, repeat_weekdays: null, auto_book: false, replaces_booking_id: null, created_at: stamp() };
    careRequests.push(r);
    bookings.push(booking({ id: newId('bk'), request_id: r.id, seeker_id: plan.seeker_id, provider_id: plan.provider_id, agreed_rate: plan.agreed_rate, agreed_unit: plan.agreed_unit, status: 'confirmed', plan_id: plan.id, visit_on: dayKey(at), created_at: stamp() }));
    added++;
  }
  return added;
}

/** Mirrors alert_carers() and the two demo carers who answer after a few seconds. */
function alertCarers(r: Row) {
  const me = providers.find((p) => p.id === ME);
  if (me && matches(me, r)) notify(ME, 'request', r.urgency === 'asap' ? 'Urgent request nearby' : 'New care request nearby', `${r.provider_type} needed in ${r.district}`, `/job/${r.id}`);
  if (r.seeker_id !== ME) return;
  const candidates = providers.filter((p) => p.id !== ME && matches(p, r, true)).slice(0, 2);
  const fallback = providers.filter((p) => p.id !== ME && p.status === 'approved' && p.types.includes(r.provider_type) && !r.target_provider_id && r.declined_by !== p.id);
  const pool = candidates.length ? candidates : fallback.slice(0, 2);
  const asked = r.target_provider_id;
  pool.forEach((p, i) =>
    later(4000 + i * 4000, () => {
      if (r.status !== 'open' || r.target_provider_id !== asked || responses.some((x) => x.request_id === r.id && x.provider_id === p.id)) return;
      const rate = r.budget_amount ?? (r.budget_unit === 'hour' ? p.rate_hour : p.rate_day);
      if (asked && new Date(r.start_at).getTime() - Date.now() < 12 * 3600e3) {
        // Asked at short notice, the demo carer says no, to show what the family sees then.
        r.declined_by = p.id;
        notify(ME, 'booking', `${firstName(p.id)} can't come this time`, 'Open your request to ask other carers nearby.', `/request/${r.id}`);
        return;
      }
      if (r.auto_book && r.budget_amount) {
        // Someone who knows the family says yes, and it is booked.
        const rr = insertRow('request_responses', { request_id: r.id, provider_id: p.id, message: '', proposed_rate: null, status: 'interested' });
        const b = choose(rr, r);
        notify(ME, 'booked', `${firstName(p.id)} said yes`, r.repeat_weekdays ? 'Your weekly visits are booked.' : 'The visit is booked.', `/booking/${b.id}`);
        return;
      }
      const msg = [`Hello, I am free then and live in ${p.town}. I can come.`, `I have done this kind of work for ${p.years_experience} years. Happy to help.`][i];
      insertRow('request_responses', { request_id: r.id, provider_id: p.id, message: msg, proposed_rate: rate, status: 'interested' });
      notify(ME, 'response', `${firstName(p.id)} can help`, msg, `/request/${r.id}`);
    })
  );
}

function publicCarer(p: Row, lat?: number | null, lng?: number | null): Row {
  const pr = profileOf(p.id)!;
  return {
    id: p.id,
    full_name: shortName(p.id),
    avatar_url: pr.avatar_url,
    types: p.types,
    gender: p.gender,
    age: ageOf(p.date_of_birth),
    district: p.district,
    town: p.town,
    languages: p.languages,
    years_experience: p.years_experience,
    bio: p.bio,
    services: p.services,
    rate_hour: p.rate_hour,
    rate_day: p.rate_day,
    live_in: p.live_in,
    overnight: p.overnight,
    available_now: p.available_now,
    rating_avg: p.rating_avg,
    rating_count: p.rating_count,
    badges: badges(p.id),
    level: level(p.id),
    distance_km: lat != null && lng != null && p.lat != null ? rough(km(lat, lng, p.lat, p.lng)) : null,
    completed_jobs: completedJobs(p.id),
    ...trackRecord(p.id),
    my_last_booking: bookings.filter((b) => b.seeker_id === ME && b.provider_id === p.id && b.status === 'completed').sort((a, b) => (a.completed_at < b.completed_at ? 1 : -1))[0]?.id ?? null,
    is_saved: favourites.some((f) => f.user_id === ME && f.provider_id === p.id),
  };
}

function earned(b: Row) {
  const r = careRequests.find((x) => x.id === b.request_id);
  const rate = b.agreed_rate ?? 0;
  if (b.agreed_unit === 'hour') return rate * (r?.hours_per_day ?? 1) * (r?.days ?? 1);
  if (b.agreed_unit === 'day') return rate * (r?.days ?? 1);
  return rate;
}

// --- Simulated location sharing ------------------------------------------------------

/** A carer about 2.5 km away who gets closer each time they share. */
const trips: Record<string, { lat: number; lng: number; to: { lat: number; lng: number } }> = {};

/** The demo carer's next position for a booking (used by location-share.ts in demo mode). */
export function demoLocationTick(bookingId: string, to: { lat: number; lng: number }) {
  const t = (trips[bookingId] ??= { lat: to.lat + 0.018, lng: to.lng + 0.012, to });
  t.lat += (t.to.lat - t.lat) * 0.3;
  t.lng += (t.to.lng - t.lng) * 0.3;
  return { latitude: t.lat, longitude: t.lng, accuracy: 25 };
}

/** The family's view: other demo carers who share move closer over time, as if driving. */
function moveSimulatedCarers() {
  for (const v of visitLocations) {
    const b = bookings.find((x) => x.id === v.booking_id);
    if (!b || b.provider_id === ME) continue;
    if (Date.now() - new Date(v.updated_at).getTime() < 15000) continue;
    const r = careRequests.find((x) => x.id === b.request_id);
    if (!r) continue;
    trips[b.id] ??= { lat: v.lat, lng: v.lng, to: { lat: r.lat, lng: r.lng } };
    const next = demoLocationTick(b.id, { lat: r.lat, lng: r.lng });
    Object.assign(v, { lat: next.latitude, lng: next.longitude, accuracy_m: 25, updated_at: stamp() });
  }
}

/** Mirrors pause_provider(): an approved carer goes back to review and reviewers hear about it. */
function pauseProvider(pid: string, note: string) {
  const p = providers.find((x) => x.id === pid && x.status === 'approved');
  if (!p) return;
  Object.assign(p, { status: 'under_review', review_note: note });
  notify(pid, 'application', 'Your carer profile is paused', note, '/work');
  profiles.filter((x) => x.is_admin).forEach((a) => notify(a.id, 'review', 'Carer paused for review', `${firstName(pid)}: ${note}`, `/admin/${pid}`));
}

// --- Realtime ---------------------------------------------------------------------

type ChannelListener = { table: string; event: string; filter?: [string, string]; cb: (payload: any) => void };
const channels = new Set<DemoChannel>();
const changeListeners = new Set<() => void>();

/**
 * QA aid, demo mode only: the next write to these tables fails like a dropped
 * connection, so failure and retry paths can be checked without a real backend.
 * In a browser: __lotusDemo.failNext('providers').
 */
const failNext = new Set<string>();
export function demoFailNext(table: string) {
  failNext.add(table);
}

class DemoChannel {
  listeners: ChannelListener[] = [];
  on(_type: string, opts: { event: string; table: string; filter?: string }, cb: (payload: any) => void) {
    const m = opts.filter?.match(/^(\w+)=eq\.(.+)$/);
    this.listeners.push({ table: opts.table, event: opts.event, filter: m ? [m[1], m[2]] : undefined, cb });
    return this;
  }
  subscribe() {
    channels.add(this);
    return this;
  }
  unsubscribe() {
    channels.delete(this);
  }
}

function emit(table: string, event: 'INSERT' | 'UPDATE' | 'DELETE', row: Row) {
  for (const ch of channels) {
    for (const l of ch.listeners) {
      if (l.table !== table || (l.event !== '*' && l.event !== event)) continue;
      if (l.filter && String(row[l.filter[0]]) !== l.filter[1]) continue;
      l.cb({ eventType: event, new: clone(row), old: {} });
    }
  }
  changeListeners.forEach((fn) => fn());
}

function insertRow(table: string, row: Row): Row {
  const full: Row = { id: newId(ID_PREFIX[table] ?? 'row'), created_at: stamp(), ...(DEFAULTS[table]?.() ?? {}), ...row };
  (tables[table] ??= []).push(full);
  emit(table, 'INSERT', full);
  return full;
}

function notify(user_id: string, kind: string, title: string, body: string, link: string | null) {
  insertRow('notifications', { user_id, kind, title, body, link, read_at: null });
}

// --- Triggers and the simulated other side -----------------------------------------

const REPLIES = [
  'Okay, noted. Thank you.',
  'Sure, I will do that.',
  'Thank you for letting me know.',
  'Yes, that is fine with me.',
  'I will call you when I reach.',
];

const triggers: Record<string, { before?: (row: Row) => string | null; after?: (row: Row) => void }> = {
  ...pharmacyTriggers,
  care_requests: {
    before(row) {
      if ([row.notes, row.condition, row.hospital_name].some(hasContactDetails)) return CONTACT_MESSAGE;
      row.expires_at = hours(['asap', 'today'].includes(row.urgency) ? 6 : 48);
      row.auto_book = !!row.auto_book && !!row.budget_amount && known(row.seeker_id, row.target_provider_id);
      return null;
    },
    after: alertCarers,
  },
  messages: {
    before(row) {
      const b = bookings.find((x) => x.id === row.booking_id);
      if (!b || ![b.seeker_id, b.provider_id].includes(row.sender_id)) return 'You are not part of this booking.';
      if (!String(row.body ?? '').trim()) return 'Message is empty.';
      if (isBlocked(b.seeker_id === ME ? b.provider_id : b.seeker_id)) return 'You blocked this person. Unblock them first, under Profile.';
      return null;
    },
    after(m) {
      const b = bookings.find((x) => x.id === m.booking_id)!;
      const other = m.sender_id === b.seeker_id ? b.provider_id : b.seeker_id;
      if (other !== ME) {
        // The demo carer or family types back.
        later(2500, () => {
          const reply = insertRow('messages', { booking_id: b.id, sender_id: other, body: REPLIES[seq % REPLIES.length], read_at: null });
          notify(ME, 'message', `Message from ${firstName(other)}`, reply.body, `/chat/${b.id}`);
        });
      }
    },
  },
  care_logs: {
    before(row) {
      const b = bookings.find((x) => x.id === row.booking_id);
      if (!b || b.provider_id !== ME || !['confirmed', 'in_progress'].includes(b.status)) return 'Only the carer can add notes while the booking is active.';
      if (!String(row.body ?? '').trim()) return 'Please write something.';
      return null;
    },
  },
  reviews: {
    before(row) {
      const b = bookings.find((x) => x.id === row.booking_id);
      if (!b || b.status !== 'completed') return 'You can rate after the visit is finished.';
      if (hasContactDetails(row.comment)) return CONTACT_MESSAGE;
      if (reviews.some((r) => r.booking_id === row.booking_id && r.author_id === ME)) return 'You already rated this booking.';
      return null;
    },
    after(review) {
      const p = providers.find((x) => x.id === review.target_id);
      const b = bookings.find((x) => x.id === review.booking_id);
      if (!p || b?.provider_id !== p.id) return;
      p.rating_avg = Math.round(((p.rating_avg * p.rating_count + review.stars) / (p.rating_count + 1)) * 100) / 100;
      p.rating_count += 1;
      // Mirrors after_review_check(): 3 low ratings since approval pause the carer.
      const since = p.approved_at ?? '';
      const low = reviews.filter((r) => r.target_id === p.id && r.stars <= 2 && r.created_at >= since && bookings.some((x) => x.id === r.booking_id && x.provider_id === p.id));
      if (low.length >= 3) pauseProvider(p.id, 'Paused after 3 low ratings. A reviewer will look at the recent visits and call you.');
    },
  },
  reports: {
    after(rep) {
      // Mirrors after_report_insert(): a report about a visit pauses the carer while it is checked.
      const b = bookings.find((x) => x.id === rep.booking_id);
      if (rep.about === 'visit' && b?.provider_id === rep.reported_id) {
        pauseProvider(rep.reported_id, 'Paused while a safety report is checked. A reviewer will call you.');
      }
      profiles.filter((x) => x.is_admin).forEach((a) => notify(a.id, 'review', 'New safety report', String(rep.reason).slice(0, 120), '/admin'));
    },
  },
  favourites: {
    before(row) {
      return favourites.some((f) => f.user_id === row.user_id && f.provider_id === row.provider_id) ? 'Already saved.' : null;
    },
  },
};

// --- RPCs ----------------------------------------------------------------------------

const rpcs: Record<string, (args: Row) => Result> = {
  nearby_requests({ p_id }) {
    const p = providers.find((x) => x.id === ME);
    if (!p) return ok([]);
    const rows = careRequests
      .filter((r) => (!p_id || r.id === p_id) && matches(p, r) && !isBlocked(r.seeker_id))
      .map((r) => {
        const { address_line, ward, patient_label, lat, lng, seeker_id, target_provider_id, ...safe } = r;
        void address_line; void ward; void patient_label;
        const mine = responses.find((x) => x.request_id === r.id && x.provider_id === ME);
        return {
          ...safe,
          distance_km: rough(km(p.lat, p.lng, lat, lng)),
          my_response: mine?.status ?? null,
          is_direct: target_provider_id != null,
          known_family: known(seeker_id, target_provider_id) ? firstName(seeker_id) : null,
          response_count: responses.filter((x) => x.request_id === r.id && x.status === 'interested').length,
        } as Row;
      })
      .sort((a, b) => Number(b.is_direct) - Number(a.is_direct) || Number(b.urgency === 'asap') - Number(a.urgency === 'asap') || a.distance_km - b.distance_km);
    return ok(rows);
  },

  respond_to_request({ p_request, p_message, p_rate }) {
    const p = providers.find((x) => x.id === ME);
    const r = careRequests.find((x) => x.id === p_request);
    if (!p || !r || !matches(p, r)) return fail('This request is no longer available to you.');
    if (hasContactDetails(p_message)) return fail(CONTACT_MESSAGE);
    const existing = responses.find((x) => x.request_id === r.id && x.provider_id === ME);
    if (existing) Object.assign(existing, { message: p_message ?? '', proposed_rate: p_rate, status: 'interested' });
    else insertRow('request_responses', { request_id: r.id, provider_id: ME, message: p_message ?? '', proposed_rate: p_rate, status: 'interested' });
    // A family who knows you asked at a rate: your yes books it.
    if (r.auto_book && r.budget_amount && (p_rate ?? r.budget_amount) <= r.budget_amount) {
      choose(responses.find((x) => x.request_id === r.id && x.provider_id === ME)!, r);
      return ok(null);
    }
    // The demo family picks you a few seconds later.
    later(6000, () => {
      const mine = responses.find((x) => x.request_id === r.id && x.provider_id === ME);
      if (r.status !== 'open' || mine?.status !== 'interested') return;
      choose(mine, r);
    });
    return ok(null);
  },

  withdraw_response({ p_request }) {
    const x = responses.find((r) => r.request_id === p_request && r.provider_id === ME && r.status === 'interested');
    if (x) x.status = 'withdrawn';
    return ok(null);
  },

  decline_request({ p_request }) {
    const r = careRequests.find((x) => x.id === p_request && x.target_provider_id === ME && x.status === 'open' && !x.declined_by);
    if (!r) return fail('This request is no longer available to you.');
    r.declined_by = ME;
    return ok(null);
  },

  open_request_to_all({ p_request }) {
    const r = careRequests.find((x) => x.id === p_request && x.seeker_id === ME);
    if (!r) return fail('Request not found.');
    if (r.status !== 'open') return fail('This request is no longer open.');
    if (new Date(r.start_at) <= new Date()) return fail('That time has passed. Pick a later time.');
    Object.assign(r, { target_provider_id: null, auto_book: false, expires_at: hours(48) });
    alertCarers(r);
    return ok(null);
  },

  replace_carer({ p_booking }) {
    const b = bookings.find((x) => x.id === p_booking && x.seeker_id === ME);
    if (!b) return fail('Booking not found.');
    if (!['confirmed', 'cancelled'].includes(b.status)) return fail('This visit has already started.');
    const old = careRequests.find((x) => x.id === b.request_id)!;
    const plan = carePlans.find((x) => x.id === b.plan_id && x.status === 'ended' && x.ended_by !== ME);
    const made = careRequests.find((x) => x.replaces_booking_id === b.id && ['open', 'filled'].includes(x.status));
    if (made) return ok(made.id);
    if (b.status === 'confirmed') Object.assign(b, { status: 'cancelled', cancelled_by: ME, cancelled_at: stamp(), cancel_reason: 'Carer did not come' });
    const start = Math.max(new Date(old.start_at).getTime(), Date.now() + 3600 * 1000);
    const wait = (start - Date.now()) / 3600000;
    const r = insertRow('care_requests', {
      ...old,
      id: newId('req'),
      created_at: stamp(),
      status: 'open',
      target_provider_id: null,
      auto_book: false,
      declined_by: null,
      urgency: wait < 3 ? 'asap' : wait < 12 ? 'today' : 'scheduled',
      start_at: new Date(start).toISOString(),
      expires_at: new Date(Date.now() + (wait < 12 ? 6 : 48) * 3600 * 1000).toISOString(),
      budget_amount: b.agreed_rate ?? old.budget_amount,
      budget_unit: b.agreed_unit ?? old.budget_unit,
      repeat_weekdays: plan?.weekdays ?? null,
      replaces_booking_id: b.id,
    });
    alertCarers(r);
    return ok(r.id);
  },

  top_up_my_plans() {
    return ok(carePlans.reduce((n, x) => n + topUpPlan(x.id), 0));
  },

  end_care_plan({ p_plan }) {
    const plan = carePlans.find((x) => x.id === p_plan && [x.seeker_id, x.provider_id].includes(ME));
    if (!plan) return fail('Booking not found.');
    if (plan.status !== 'active') return fail('These weekly visits have already stopped.');
    Object.assign(plan, { status: 'ended', ended_by: ME, ended_at: stamp() });
    const left = bookings.filter((b) => b.plan_id === plan.id && b.status === 'confirmed' && new Date(careRequests.find((r) => r.id === b.request_id)!.start_at) > new Date());
    left.forEach((b) => Object.assign(b, { status: 'cancelled', cancelled_by: ME, cancelled_at: stamp(), cancel_reason: 'Weekly visits stopped' }));
    changeListeners.forEach((fn) => fn());
    return ok(left.length);
  },

  booking_contact({ p_booking }) {
    const b = bookings.find((x) => x.id === p_booking && [x.seeker_id, x.provider_id].includes(ME));
    if (!b) return ok([]);
    const o = profileOf(b.provider_id === ME ? b.seeker_id : b.provider_id)!;
    const current = ['confirmed', 'in_progress'].includes(b.status) || (b.status === 'completed' && Date.now() - new Date(b.completed_at).getTime() < DAY);
    return ok([
      {
        id: o.id,
        full_name: o.full_name,
        avatar_url: o.avatar_url,
        phone: current ? o.phone : null,
        emergency_name: current ? o.emergency_name : null,
        emergency_phone: current ? o.emergency_phone : null,
      },
    ]);
  },

  request_responders({ p_request }) {
    const r = careRequests.find((x) => x.id === p_request && x.seeker_id === ME);
    if (!r) return ok([]);
    const rows = responses
      .filter((x) => x.request_id === r.id && ['interested', 'chosen'].includes(x.status))
      .map((x) => {
        const p = providers.find((pp) => pp.id === x.provider_id)!;
        const c = publicCarer(p, r.lat, r.lng);
        return {
          response_id: x.id,
          provider_id: p.id,
          full_name: c.full_name,
          avatar_url: c.avatar_url,
          gender: c.gender,
          age: c.age,
          district: c.district,
          town: c.town,
          languages: c.languages,
          years_experience: c.years_experience,
          bio: c.bio,
          services: c.services,
          rate_hour: c.rate_hour,
          rate_day: c.rate_day,
          rating_avg: c.rating_avg,
          rating_count: c.rating_count,
          badges: c.badges,
          level: c.level,
          distance_km: c.distance_km,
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
    return ok(choose(rr, r).id);
  },

  update_booking({ p_booking, p_action, p_reason }) {
    const b = bookings.find((x) => x.id === p_booking);
    if (!b) return fail('Booking not found.');
    const iAmProvider = b.provider_id === ME;
    if (p_action === 'start' && iAmProvider && b.status === 'confirmed') Object.assign(b, { status: 'in_progress', started_at: stamp() });
    else if (p_action === 'finish' && iAmProvider && b.status === 'in_progress') {
      Object.assign(b, { status: 'completed', completed_at: stamp() });
      // The demo family confirms a few seconds later.
      later(4000, () => {
        if (b.family_confirmed_at) return;
        b.family_confirmed_at = stamp();
        notify(ME, 'booking', `${firstName(b.seeker_id)} confirmed the visit`, 'The visit is now complete. Thank you for your work.', `/booking/${b.id}`);
        emit('bookings', 'UPDATE', b);
      });
    } else if (p_action === 'confirm' && b.seeker_id === ME && b.status === 'completed' && !b.family_confirmed_at) {
      b.family_confirmed_at = stamp();
    } else if (p_action === 'cancel' && ['confirmed', 'in_progress'].includes(b.status)) {
      if (!p_reason?.trim()) return fail('Please give a reason.');
      Object.assign(b, { status: 'cancelled', cancel_reason: p_reason, cancelled_by: ME, cancelled_at: stamp() });
    } else return fail(`You cannot ${p_action} this booking now.`);
    if (['completed', 'cancelled'].includes(b.status)) {
      const i = visitLocations.findIndex((v) => v.booking_id === b.id);
      if (i >= 0) visitLocations.splice(i, 1);
      topUpPlan(b.plan_id);
    }
    emit('bookings', 'UPDATE', b);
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
    Object.assign(p, { status: 'submitted', submitted_at: stamp(), review_note: null });
    return ok('submitted');
  },

  admin_review_application({ p_provider, p_decision, p_note }) {
    const p = providers.find((x) => x.id === p_provider);
    if (!p) return fail('Not found.');
    if (['approved', 'changes_requested', 'rejected', 'suspended'].includes(p_decision) && !p_note && p_decision !== 'approved') {
      return fail('Please add a note for the applicant.');
    }
    Object.assign(p, { status: p_decision, review_note: p_note ?? null });
    if (p_decision === 'approved') p.approved_at = stamp();
    const text: Record<string, [string, string]> = {
      approved: ['You are approved', 'Switch to carer mode to see requests near you.'],
      changes_requested: ['Changes needed on your application', p_note ?? ''],
      rejected: ['Application not approved', p_note ?? ''],
      suspended: ['Your carer account is suspended', p_note ?? ''],
    };
    if (text[p_decision]) notify(p.id, 'application', text[p_decision][0], text[p_decision][1], p_decision === 'changes_requested' ? '/provider/apply' : '/work');
    return ok(null);
  },

  search_providers(a) {
    const q = String(a.p_query ?? '').trim().toLowerCase();
    const rows = providers
      .filter((p) => p.status === 'approved' && p.id !== ME && !isBlocked(p.id))
      .filter((p) => !a.p_id || p.id === a.p_id)
      .filter((p) => !a.p_type || p.types.includes(a.p_type))
      .filter((p) => !a.p_district || p.district === a.p_district)
      .filter((p) => !a.p_gender || p.gender === a.p_gender)
      .filter((p) => !a.p_language || p.languages.includes(a.p_language))
      .filter((p) => p.rating_avg >= (a.p_min_rating ?? 0))
      .filter((p) => !a.p_only_saved || favourites.some((f) => f.user_id === ME && f.provider_id === p.id))
      .filter(
        (p) =>
          !q ||
          [profileOf(p.id)?.full_name, p.bio, p.town, ...p.services.map((s: string) => s.replace(/_/g, ' '))].some((t) =>
            String(t ?? '').toLowerCase().includes(q)
          )
      )
      .map((p) => publicCarer(p, a.p_lat, a.p_lng))
      .sort(
        (x, y) =>
          Number(y.available_now) - Number(x.available_now) ||
          y.badges.length - x.badges.length ||
          y.rating_avg - x.rating_avg ||
          y.rating_count - x.rating_count
      );
    // An approved demo carer can still open their own public profile by id.
    if (a.p_id === ME) {
      const me = providers.find((p) => p.id === ME && p.status === 'approved');
      if (me) return ok([publicCarer(me, a.p_lat, a.p_lng)]);
    }
    return ok(rows);
  },

  provider_reviews({ p_provider }) {
    return ok(
      reviews
        .filter((r) => r.target_id === p_provider)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .map((r) => ({ stars: r.stars, comment: r.comment, author: firstName(r.author_id), created_at: r.created_at }))
    );
  },

  my_unread() {
    const mine = new Set(bookings.filter((b) => b.seeker_id === ME || b.provider_id === ME).map((b) => b.id));
    return ok([
      {
        alerts: notifications.filter((n) => n.user_id === ME && !n.read_at && n.kind !== 'message').length,
        messages: messages.filter((m) => mine.has(m.booking_id) && m.sender_id !== ME && !m.read_at).length + unreadMedicines(),
      },
    ]);
  },

  my_bookings() {
    const order: Record<string, number> = { in_progress: 0, confirmed: 1 };
    const rows = bookings
      .filter((b) => b.seeker_id === ME || b.provider_id === ME)
      .map((b) => {
        const r = careRequests.find((x) => x.id === b.request_id)!;
        const carer = b.provider_id === ME;
        const otherId = carer ? b.seeker_id : b.provider_id;
        const o = profileOf(otherId)!;
        const thread = messages.filter((m) => m.booking_id === b.id).sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
        const last = thread[thread.length - 1];
        return {
          id: b.id,
          request_id: b.request_id,
          role: carer ? 'carer' : 'family',
          status: b.status,
          other_id: otherId,
          other_name: o.full_name,
          other_avatar: o.avatar_url,
          provider_type: r.provider_type,
          services: r.services,
          start_at: r.start_at,
          pattern: r.pattern,
          days: r.days,
          district: r.district,
          setting: r.setting,
          hospital_name: r.hospital_name,
          agreed_rate: b.agreed_rate,
          agreed_unit: b.agreed_unit,
          unread: thread.filter((m) => m.sender_id !== ME && !m.read_at).length,
          last_message: last?.body ?? null,
          last_message_at: last?.created_at ?? null,
          created_at: b.created_at,
          hours_per_day: r.hours_per_day,
          plan_id: b.plan_id,
          repeat_weekdays: carePlans.find((x) => x.id === b.plan_id && x.status === 'active')?.weekdays ?? null,
          carer_cancelled: b.status === 'cancelled' && b.cancelled_by === b.provider_id,
          replaced: careRequests.some((x) => x.replaces_booking_id === b.id && ['open', 'filled'].includes(x.status)),
        };
      })
      .sort((a, b) => (order[a.status] ?? 2) - (order[b.status] ?? 2) || (a.start_at < b.start_at ? 1 : -1));
    return ok(rows);
  },

  mark_messages_read({ p_booking }) {
    const t = stamp();
    messages.filter((m) => m.booking_id === p_booking && m.sender_id !== ME && !m.read_at).forEach((m) => (m.read_at = t));
    notifications.filter((n) => n.user_id === ME && n.link === `/chat/${p_booking}` && !n.read_at).forEach((n) => (n.read_at = t));
    changeListeners.forEach((fn) => fn());
    return ok(null);
  },

  provider_dashboard() {
    const done = bookings.filter((b) => b.provider_id === ME && b.status === 'completed');
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    return ok({
      completed_jobs: done.length,
      earned_total: done.reduce((s, b) => s + earned(b), 0),
      earned_month: done.filter((b) => b.completed_at >= monthStart).reduce((s, b) => s + earned(b), 0),
      upcoming: bookings.filter((b) => b.provider_id === ME && ['confirmed', 'in_progress'].includes(b.status)).length,
      nearby: rpcs.nearby_requests({}).data.length,
      responses_open: responses.filter((r) => r.provider_id === ME && r.status === 'interested').length,
    });
  },

  admin_stats() {
    if (!profileOf(ME)?.is_admin) return fail('Only reviewers can do this.');
    return ok({
      to_review: providers.filter((p) => ['submitted', 'under_review'].includes(p.status)).length,
      approved: providers.filter((p) => p.status === 'approved').length,
      open_requests: careRequests.filter((r) => r.status === 'open' && new Date(r.expires_at) > new Date()).length,
      active_bookings: bookings.filter((b) => ['confirmed', 'in_progress'].includes(b.status)).length,
      completed_bookings: bookings.filter((b) => b.status === 'completed').length,
      open_reports: reports.filter((r) => !r.resolved).length,
      doctors_to_review: doctorTables.doctors.filter((d) => d.status === 'submitted').length,
      pharmacies_to_review: pharmaciesToReview(),
    });
  },

  share_visit_location({ p_booking, p_lat, p_lng, p_accuracy }) {
    const b = bookings.find((x) => x.id === p_booking);
    if (!b || b.provider_id !== ME) return fail('Booking not found.');
    if (!['confirmed', 'in_progress'].includes(b.status)) return fail('Location sharing ends when the visit ends.');
    const row = { booking_id: b.id, lat: p_lat, lng: p_lng, accuracy_m: p_accuracy ?? null, updated_at: stamp() };
    const existing = visitLocations.find((v) => v.booking_id === b.id);
    if (existing) Object.assign(existing, row);
    else visitLocations.push(row);
    return ok(null);
  },

  stop_visit_location({ p_booking }) {
    const i = visitLocations.findIndex((v) => v.booking_id === p_booking && bookings.some((b) => b.id === p_booking && b.provider_id === ME));
    if (i >= 0) visitLocations.splice(i, 1);
    return ok(null);
  },

  save_push_token({ p_token, p_platform }) {
    if (!/^Expo(nent)?PushToken\[[^\]]+\]$/.test(String(p_token))) return fail('That is not a push token.');
    const existing = pushTokens.find((t) => t.token === p_token);
    if (existing) Object.assign(existing, { user_id: ME, platform: p_platform ?? 'android', updated_at: stamp() });
    else pushTokens.push({ token: p_token, user_id: ME, platform: p_platform ?? 'android', updated_at: stamp() });
    return ok(null);
  },

  delete_push_token({ p_token }) {
    const i = pushTokens.findIndex((t) => t.token === p_token && t.user_id === ME);
    if (i >= 0) pushTokens.splice(i, 1);
    return ok(null);
  },

  delete_my_account() {
    signOutNow();
    return ok(null);
  },
};

/** Shared by choose_provider() and the simulated family choosing the demo carer. */
function choose(rr: Row, r: Row): Row {
  responses
    .filter((x) => x.request_id === r.id && x.status === 'interested')
    .forEach((x) => (x.status = x.id === rr.id ? 'chosen' : 'not_chosen'));
  r.status = 'filled';
  const b = booking({
    id: newId('bk'),
    request_id: r.id,
    seeker_id: r.seeker_id,
    provider_id: rr.provider_id,
    agreed_rate: rr.proposed_rate ?? r.budget_amount,
    agreed_unit: r.budget_unit ?? 'day',
    status: 'confirmed',
    created_at: stamp(),
  });
  if (r.repeat_weekdays?.length) {
    const plan = { id: newId('plan'), seeker_id: r.seeker_id, provider_id: rr.provider_id, request_id: r.id, weekdays: r.repeat_weekdays, start_time: '', agreed_rate: b.agreed_rate, agreed_unit: b.agreed_unit, status: 'active', ended_by: null, ended_at: null };
    carePlans.push(plan);
    Object.assign(b, { plan_id: plan.id, visit_on: dayKey(new Date(r.start_at)) });
  }
  bookings.unshift(b);
  topUpPlan(b.plan_id);
  if (rr.provider_id === ME) {
    notify(ME, 'booked', 'You have a new booking', `${firstName(r.seeker_id)} chose you. Open it to see the address.`, `/booking/${b.id}`);
    later(2000, () => {
      const m = insertRow('messages', { booking_id: b.id, sender_id: r.seeker_id, body: 'Hello, thank you for accepting. Please call me when you leave home.', read_at: null });
      notify(ME, 'message', `Message from ${firstName(r.seeker_id)}`, m.body, `/chat/${b.id}`);
    });
  }
  emit('bookings', 'INSERT', b);
  return b;
}

// The doctor side keeps its own sample data and calls.
Object.assign(
  rpcs,
  doctorDemo({ ME, isReviewer: () => !!profileOf(ME)?.is_admin, firstName, profileOf, requests: careRequests, responses, bookings, notify, changed: () => changeListeners.forEach((fn) => fn()) })
);
// So does the pharmacy side, with blocking and reporting people.
Object.assign(
  rpcs,
  pharmacyDemo({
    ME,
    isReviewer: () => !!profileOf(ME)?.is_admin,
    firstName,
    profileOf,
    ownerOfDoctor: (id) => doctorTables.doctors.find((d) => d.id === id)?.owner_id,
    bookings,
    requests: careRequests,
    responses,
    plans: carePlans,
    favourites,
    reports,
    insert: (table, row) => {
      const saved = insertRow(table, row);
      triggers[table]?.after?.(saved);
      return saved;
    },
    notify,
    changed: () => changeListeners.forEach((fn) => fn()),
  })
);

// --- Query builder (the subset of supabase-js the app uses) --------------------

const EMBEDS: Record<string, Record<string, (row: Row) => any>> = {
  care_requests: {
    request_responses: (row) => responses.filter((x) => x.request_id === row.id).map((x) => ({ status: x.status })),
    bookings: (row) => bookings.filter((b) => b.request_id === row.id).map((b) => ({ id: b.id, status: b.status })),
  },
  bookings: { care_requests: (row) => careRequests.find((r) => r.id === row.request_id) ?? null },
  providers: { profiles: (row) => profileOf(row.id) ?? null },
  provider_documents: {
    providers: (row) => {
      const p = providers.find((x) => x.id === row.provider_id);
      return p ? { ...p, profile: profileOf(p.id) ?? null } : null;
    },
  },
  reports: {
    profiles: (row) => profileOf(row.reported_id) ?? null,
  },
};
/**
 * Tables that are linked in more than one way (profiles and providers also meet in favourites).
 * The real database refuses to join them unless the query names the link, as in
 * profiles!providers_id_fkey(...), so the demo refuses it too.
 */
const NEEDS_LINK_NAME = ['providers.profiles', 'reports.profiles', 'bookings.care_requests', 'care_requests.bookings'];

class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private orderBy: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: Row | Row[] | null = null;
  private columns = '*';
  private returning = false;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private countOnly = false;

  constructor(private table: string) {}

  select(columns = '*', opts?: { count?: string; head?: boolean }) {
    this.columns = columns;
    if (this.op !== 'select') this.returning = true;
    if (opts?.head) this.countOnly = true;
    return this;
  }
  insert(row: Row | Row[]) {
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
  neq(col: string, v: any) {
    this.filters.push((r) => r[col] !== v);
    return this;
  }
  is(col: string, v: any) {
    this.filters.push((r) => (r[col] ?? null) === v);
    return this;
  }
  in(col: string, vs: any[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  gte(col: string, v: any) {
    this.filters.push((r) => r[col] >= v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ col, asc: opts?.ascending ?? true });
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
    if (this.table === 'visit_locations') moveSimulatedCarers();
    return (tables[this.table] ??= []);
  }

  private shape(row: Row): Row {
    const out = clone(row);
    for (const m of this.columns.matchAll(/(\w+):(\w+)(?:!\w+)?\(/g)) {
      const [, alias, target] = m;
      const fn = EMBEDS[this.table]?.[target];
      if (fn) out[alias] = clone(fn(row));
    }
    return out;
  }

  private run(): Result {
    if (this.op !== 'select' && failNext.delete(this.table)) return fail('Network request failed');
    for (const [, target, link] of this.columns.matchAll(/(\w+)(!\w+)?\(/g)) {
      if (!link && NEEDS_LINK_NAME.includes(`${this.table}.${target}`)) return fail(`Could not embed because more than one relationship was found for '${this.table}' and '${target}'`);
    }
    const all = this.rows();
    let affected: Row[] = [];
    if (this.op === 'insert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload!];
      for (const input of list) {
        const row: Row = { ...(DEFAULTS[this.table]?.() ?? {}), ...input };
        const t = triggers[this.table];
        const problem = t?.before?.(row);
        if (problem) return fail(problem);
        const saved = insertRow(this.table, row);
        t?.after?.(saved);
        affected.push(saved);
      }
    } else if (this.op === 'upsert') {
      const p = this.payload as Row;
      const existing = all.find((r) => r.id === p.id);
      if (existing) {
        if (this.table === 'providers' && existing.status === 'approved' && p.types && JSON.stringify(p.types) !== JSON.stringify(existing.types)) {
          existing.status = 'submitted';
        }
        Object.assign(existing, p);
      } else all.push({ ...baseProvider, status: 'draft', submitted_at: null, rating_avg: 0, rating_count: 0, available_now: true, created_at: stamp(), ...p });
      affected = [all.find((r) => r.id === p.id)!];
    } else {
      affected = all.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') {
        affected.forEach((r) => Object.assign(r, this.payload));
        affected.forEach((r) => emit(this.table, 'UPDATE', r));
      }
      if (this.op === 'delete') {
        // Remove in place: the RPCs above hold on to these same arrays.
        for (const r of affected) all.splice(all.indexOf(r), 1);
        affected.forEach((r) => emit(this.table, 'DELETE', r));
      }
    }
    for (const { col, asc } of [...this.orderBy].reverse()) {
      affected = [...affected].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
    }
    if (this.max != null) affected = affected.slice(0, this.max);
    if (this.countOnly) return { data: null, error: null, count: affected.length } as Result;
    const data = affected.map((r) => this.shape(r));
    const wantRows = this.op === 'select' || this.returning;
    if (this.mode === 'single') return data.length === 1 ? ok(data[0]) : fail('Not found.');
    if (this.mode === 'maybe') return ok(data[0] ?? null);
    return ok(wantRows ? data : null);
  }

  then<A = Result, B = never>(onOk?: ((v: Result) => A | PromiseLike<A>) | null, onErr?: ((e: any) => B | PromiseLike<B>) | null) {
    return new Promise<Result>((resolve) => setTimeout(() => resolve(this.run()), 120)).then(onOk, onErr);
  }
}

// --- Demo carer side ----------------------------------------------------------------

/** Makes the demo user an approved carer with one upcoming and one finished job. */
function seedCarer() {
  if (providers.some((p) => p.id === ME)) return;
  providers.push({
    ...baseProvider,
    id: ME,
    types: ['care_worker', 'attendant'],
    nic: '199170312345',
    gender: 'female',
    date_of_birth: '1991-07-21',
    district: 'Colombo',
    town: 'Kirulapone',
    lat: 6.8795,
    lng: 79.8775,
    years_experience: 5,
    bio: 'NVQ Level 4 caregiver. Five years with elders at home and at Asiri hospital.',
    services: ['elder_care', 'dementia_care', 'medication', 'hospital_bedside', 'night_stay'],
    rate_hour: 600,
    rate_day: 4500,
    status: 'approved',
    rating_avg: 4.8,
    rating_count: 6,
  });
  documents.push(...ID_KINDS.map((k) => doc(ME, k, 'verified')));
  documents.push(doc(ME, 'qualification', 'verified', { qualification_code: 'nvq_caregiver_l4', institution: 'Lanka Hospitals Academy', year: 2020, reference_number: 'NVQ/4/2020/0081' }));
  references.push(
    { id: newId('ref'), provider_id: ME, name: 'Mrs. Mendis', relationship: 'Cared for her mother for 2 years', phone: '0711231234', checked: true, created_at: hours(-400) },
    { id: newId('ref'), provider_id: ME, name: 'Sister Fonseka', relationship: 'Ward sister, Asiri Central', phone: '0774564567', checked: true, created_at: hours(-400) }
  );
  const upcoming = request({ id: 'req-for-me', seeker_id: 's-nazeer', provider_type: 'care_worker', services: ['elder_care', 'medication'], patient_label: 'Umma', patient_age: 79, patient_gender: 'female', mobility: 'needs_help', condition: 'High blood pressure, needs help to bathe', district: 'Colombo', lat: 6.9094, lng: 79.8946, address_line: '22 Lake Drive, Rajagiriya', start_at: hours(3), pattern: 'daily_hours', hours_per_day: 6, days: 5, budget_amount: 4000, budget_unit: 'day', status: 'filled', created_at: hours(-26) });
  const past = request({ id: 'req-for-me-done', seeker_id: 's-dilani', provider_type: 'attendant', services: ['hospital_bedside', 'night_stay'], patient_label: 'Thaththa', patient_age: 70, patient_gender: 'male', mobility: 'bedridden', setting: 'hospital', hospital_name: 'Lanka Hospitals', ward: 'Room 304', district: 'Colombo', lat: 6.8935, lng: 79.8788, start_at: hours(-96), pattern: 'overnight', days: 2, budget_amount: 3500, budget_unit: 'day', status: 'filled', created_at: hours(-120) });
  // The same family asks for this carer again, every week.
  const next = new Date(now + 2 * DAY);
  next.setHours(8, 0, 0, 0);
  const again = request({ id: 'req-for-me-again', seeker_id: 's-dilani', provider_type: 'care_worker', services: ['elder_care', 'medication'], patient_label: 'Thaththa', patient_age: 70, patient_gender: 'male', mobility: 'needs_help', condition: 'Home from hospital, needs help to bathe and walk', district: 'Colombo', lat: 6.8868, lng: 79.8937, address_line: '7 Park Lane, Colombo 5', start_at: next.toISOString(), hours_per_day: 4, budget_amount: 3000, budget_unit: 'day', target_provider_id: ME, auto_book: true, repeat_weekdays: [next.getDay(), (next.getDay() + 3) % 7], created_at: hours(-0.7) });
  careRequests.push(upcoming, past, again);
  responses.push(
    { id: newId('resp'), request_id: upcoming.id, provider_id: ME, message: 'I can help.', proposed_rate: 4000, status: 'chosen', created_at: hours(-25) },
    { id: newId('resp'), request_id: past.id, provider_id: ME, message: '', proposed_rate: 3500, status: 'chosen', created_at: hours(-118) }
  );
  bookings.push(
    booking({ id: 'bk-me-upcoming', request_id: upcoming.id, seeker_id: 's-nazeer', provider_id: ME, agreed_rate: 4000, agreed_unit: 'day', status: 'confirmed', created_at: hours(-24) }),
    booking({ id: 'bk-me-done', request_id: past.id, seeker_id: 's-dilani', provider_id: ME, agreed_rate: 3500, agreed_unit: 'day', status: 'completed', started_at: hours(-96), completed_at: hours(-50), family_confirmed_at: hours(-49), created_at: hours(-117) })
  );
  // Someone to go along to a doctor in half an hour.
  const clinic = request({ id: 'req-for-me-doctor', seeker_id: 's-dilani', provider_type: 'attendant', services: ['clinic_escort'], patient_label: 'Thaththa', patient_age: 70, patient_gender: 'male', mobility: 'needs_help', district: 'Colombo', lat: 6.8868, lng: 79.8937, address_line: '7 Park Lane, Colombo 5', start_at: hours(1), hours_per_day: 4, budget_amount: 600, budget_unit: 'hour', status: 'filled', created_at: hours(-20) });
  careRequests.push(clinic);
  responses.push({ id: newId('resp'), request_id: clinic.id, provider_id: ME, message: '', proposed_rate: 600, status: 'chosen', created_at: hours(-19) });
  bookings.push(booking({ id: 'bk-me-doctor', request_id: clinic.id, seeker_id: 's-dilani', provider_id: ME, agreed_rate: 600, agreed_unit: 'hour', status: 'confirmed', created_at: hours(-18) }));
  carerDemoVisit(clinic.id, 's-dilani', hours(0.5));
  reviews.push({ ...review(ME, 's-dilani', 5, 'Took great care of Thaththa both nights.', -48), booking_id: 'bk-me-done' });
  messages.push({ id: newId('msg'), booking_id: 'bk-me-upcoming', sender_id: 's-nazeer', body: 'The gate code is 1234. Umma is usually awake by 7.', read_at: null, created_at: hours(-1) });
  notifications.push(
    notification(ME, 'message', 'Message from Mohamed', 'The gate code is 1234. Umma is usually awake by 7.', '/chat/bk-me-upcoming', -1),
    notification(ME, 'booked', 'You have a new booking', 'Mohamed chose you. Open it to see the address.', '/booking/bk-me-upcoming', -24, true),
    notification(ME, 'application', 'You are approved', 'Switch to carer mode to see requests near you.', '/work', -300, true)
  );
}

// --- Auth and storage ------------------------------------------------------------

type Listener = (event: string, session: any) => void;
let session: any = null;
const listeners: Listener[] = [];
const files: Record<string, string> = {};
let pendingName: string | undefined;

function signIn(email: string, name?: string, phone?: string) {
  const me = profileOf(ME)!;
  if (name) me.full_name = name;
  if (phone) me.phone = phone;
  session = { access_token: 'demo', user: { id: ME, email: email || 'demo@lotuslink.lk' } };
  listeners.forEach((l) => l('SIGNED_IN', session));
  return { data: { session, user: session.user }, error: null };
}

function signOutNow() {
  session = null;
  listeners.forEach((l) => l('SIGNED_OUT', null));
}

/** Demo shortcut on the sign-in screen: try the app as a family, a carer or a reviewer. */
export function demoSignIn(as: 'family' | 'carer' | 'reviewer', email = 'demo@lotuslink.lk') {
  const me = profileOf(ME)!;
  me.is_admin = as === 'reviewer';
  if (as === 'carer') {
    seedCarer();
    Object.assign(me, { full_name: 'Sanduni Perera', mode: 'carer' });
  } else if (as === 'family') {
    Object.assign(me, { full_name: me.full_name === 'Sanduni Perera' ? 'Demo User' : me.full_name, mode: 'family' });
  }
  // One demo person plays all three, so alerts for the other sides wait until you go back.
  for (const n of notifications) {
    if (n.user_id === ME || n.user_id === AWAY) n.user_id = (n.kind === 'review') === (as === 'reviewer') ? ME : AWAY;
  }
  return signIn(email);
}

/** Lets screens refresh when the demo's simulated people do something. */
export function onDemoChange(fn: () => void) {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}

export function createDemoClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        listeners.push(cb);
        return { data: { subscription: { unsubscribe: () => listeners.splice(listeners.indexOf(cb), 1) } } };
      },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        await new Promise((r) => setTimeout(r, 300));
        if (!password || password.length < 6) return { data: { session: null }, error: { message: 'Invalid login credentials' } };
        // The test logins (family@, carer@ and reviewer@example.com) open the same side here.
        const side = /^(family|carer|reviewer)@/i.exec(email)?.[1].toLowerCase();
        return side ? demoSignIn(side as 'family' | 'carer' | 'reviewer', email) : signIn(email);
      },
      signUp: async ({ email, options }: { email: string; options?: { data?: Row } }) =>
        signIn(email, options?.data?.full_name, options?.data?.phone),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      // Phone sign-in: demo mode accepts the code 123456.
      signInWithOtp: async ({ phone, options }: { phone: string; options?: { data?: Row } }) => {
        await new Promise((r) => setTimeout(r, 300));
        pendingName = options?.data?.full_name;
        return /^\+947\d{8}$/.test(phone) ? { data: {}, error: null } : { data: null, error: { message: 'Enter a Sri Lankan mobile number.' } };
      },
      verifyOtp: async ({ phone, token }: { phone: string; token: string }) => {
        await new Promise((r) => setTimeout(r, 300));
        if (token !== '123456') return { data: { session: null }, error: { message: 'Token has expired or is invalid' } };
        return signIn('', pendingName, phone);
      },
      // Reset-password link: any tokens work in the demo.
      setSession: async () => signIn('demo@lotuslink.lk'),
      exchangeCodeForSession: async () => signIn('demo@lotuslink.lk'),
      updateUser: async ({ password }: { password?: string }) =>
        password && password.length >= 8 ? { data: { user: session?.user ?? null }, error: null } : { data: null, error: { message: 'Password should be at least 8 characters.' } },
      signOut: async () => {
        signOutNow();
        return { error: null };
      },
    },
    from: (table: string) => new Query(table),
    rpc: async (name: string, args: Row = {}) => {
      await new Promise((r) => setTimeout(r, 120));
      const fn = rpcs[name];
      return fn ? clone(fn(args)) : fail(`Demo mode has no ${name}()`);
    },
    channel: () => new DemoChannel(),
    removeChannel: async (ch: DemoChannel) => {
      ch.unsubscribe();
      return 'ok';
    },
    storage: {
      from: () => ({
        upload: async (path: string) => ok({ path }),
        createSignedUrl: async (path: string) => ok({ signedUrl: files[path] ?? DOC_PLACEHOLDER }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: files[path] ?? path } }),
        remove: async () => ok(null),
      }),
    },
  };
}

/** Demo uploads keep the photo on the phone and just remember where it is. */
export function rememberDemoFile(path: string, uri: string) {
  files[path] = uri;
}
