// The doctor side of demo mode: made-up doctors and clinics kept in memory, with the same calls
// and the same rules as migration 10. See demo.ts for the rest.
import type { DoctorVisit, Specialty, VisitStatus } from './doctors';

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null };

/** What the doctor side needs from the rest of the sample data. */
type World = {
  ME: string;
  isReviewer: () => boolean;
  firstName: (id: string) => string;
  profileOf: (id: string) => Row | undefined;
  requests: Row[];
  responses: Row[];
  bookings: Row[];
  notify: (user: string, kind: string, title: string, body: string, link: string | null) => void;
  changed: () => void;
};
let world: World;

const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const start = Date.now();
const ago = (ms: number) => new Date(start - ms).toISOString();
const stamp = () => new Date().toISOString();
/** A time of day, some days from now. */
const at = (days: number, hour: number, minute = 0) => {
  const d = new Date(start + days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};
let seq = 1;
const newId = (prefix: string) => `${prefix}-new-${seq++}`;
const ok = (data: any): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });

// --- Sample doctors, clinics and evenings ------------------------------------------

const doctors: Row[] = [];
const places: Row[] = [];
const sessions: Row[] = [];
const visits: Row[] = [];
const notes: Row[] = [];

/** So the app finds these tables, like it does in a database with migration 10. */
export const doctorTables: Record<string, Row[]> = { doctors, doctor_visits: visits };

const doctor = (id: string, owner_id: string, full_name: string, slmc_no: string, specialty: Specialty, languages: string[], status = 'approved') =>
  doctors.push({ id, owner_id, full_name, slmc_no, specialty, languages, status, review_note: null, checked_at: status === 'approved' ? ago(40 * DAY) : null, sent_at: ago(41 * DAY) });
const place = (id: string, doctor_id: string, name: string, address: string, district: string, lat: number | null, lng: number | null, fee: number | null) =>
  places.push({ id, doctor_id, name, address, district, lat, lng, fee });
const session = (id: string, doctor_id: string, place_id: string, starts_at: string, minutes_each: number, max_patients: number, more: Row = {}) =>
  sessions.push({ id, doctor_id, place_id, starts_at, minutes_each, max_patients, status: 'open', late_minutes: 0, arrived_at: null, ...more });

function visit(row: Row): Row {
  const full: Row = {
    id: newId('visit'),
    owner_id: null,
    session_id: null,
    status: 'booked',
    patient_age: null,
    reason: '',
    questions: '',
    travel_minutes: 30,
    called_at: null,
    seen_at: null,
    request_id: null,
    walk_in: false,
    out_doctor: null,
    out_place: null,
    out_district: null,
    out_starts_at: null,
    out_serving: null,
    out_serving_at: null,
    out_first: null,
    out_first_at: null,
    created_at: ago(2 * DAY),
    ...row,
  };
  visits.push(full);
  return full;
}
/** Other people in the line. Their names are only seen at the clinic's own desk. */
const others = (session_id: string, from: number, to: number, status: VisitStatus = 'booked') => {
  for (let n = from; n <= to; n++) visit({ session_id, number: n, status, patient_label: `Sample ${n}` });
};

doctor('doc-malini', 'x-1', 'Dr. Malini Sample', 'DEMO-101', 'general', ['sinhala', 'english']);
doctor('doc-ravi', 'x-2', 'Dr. Ravi Sample', 'DEMO-102', 'heart', ['tamil', 'english']);
doctor('doc-nuwan', 'x-3', 'Dr. Nuwan Sample', 'DEMO-103', 'child', ['sinhala', 'english']);
doctor('doc-ayesha', 'x-4', 'Dr. Ayesha Sample', 'DEMO-104', 'women', ['tamil', 'sinhala', 'english']);
doctor('doc-kavindi', 'x-5', 'Dr. Kavindi Sample', 'DEMO-106', 'teeth', ['sinhala', 'english']);
doctor('doc-siva', 'x-6', 'Dr. Siva Sample', 'DEMO-107', 'elders', ['tamil', 'english']);
doctor('doc-farah', 's-nazeer', 'Dr. Farah Sample', 'DEMO-105', 'eye', ['tamil', 'english'], 'submitted');

place('pl-malini', 'doc-malini', 'Sample Family Clinic', '14 Example Road, Nugegoda', 'Colombo', 6.8721, 79.8886, 1500);
place('pl-ravi', 'doc-ravi', 'Sample Heart Clinic', '3 Example Lane, Wellawatte', 'Colombo', 6.8748, 79.8603, 3000);
place('pl-ravi-2', 'doc-ravi', 'Sample Hill Clinic', '27 Example Street, Kandy', 'Kandy', 7.2931, 80.635, 2500);
place('pl-nuwan', 'doc-nuwan', 'Sample Children’s Clinic', '8 Example Avenue, Maharagama', 'Colombo', 6.848, 79.9265, 2000);
place('pl-ayesha', 'doc-ayesha', 'Sample Women’s Clinic', '51 Example Road, Galle', 'Galle', 6.0329, 80.2168, 2200);
place('pl-kavindi', 'doc-kavindi', 'Sample Dental Clinic', '9 Example Road, Kirulapone', 'Colombo', 6.879, 79.877, 1800);
place('pl-siva', 'doc-siva', 'Sample North Clinic', '40 Example Road, Jaffna', 'Jaffna', 9.6615, 80.0255, 1200);
place('pl-farah', 'doc-farah', 'Sample Eye Clinic', '19 Example Road, Dehiwala', 'Colombo', null, null, 2500);

// One evening is going on: the doctor came 20 minutes late, three people were seen and number 4 is inside.
session('ses-tonight', 'doc-malini', 'pl-malini', ago(55 * MIN), 9, 30, { late_minutes: 20, arrived_at: ago(33 * MIN) });
others('ses-tonight', 1, 3, 'seen');
others('ses-tonight', 4, 4, 'inside');
others('ses-tonight', 5, 13);
const tonight = (n: number) => visits.find((v) => v.session_id === 'ses-tonight' && v.number === n)!;
for (const n of [1, 2, 3]) Object.assign(tonight(n), { called_at: ago((44 - 11 * n) * MIN), seen_at: ago((33.5 - 11 * n) * MIN) });
tonight(4).called_at = ago(MIN / 2);

for (const [id, d, p, days, hour, each, most, taken] of [
  ['ses-m1', 'doc-malini', 'pl-malini', 1, 17, 9, 30, 6],
  ['ses-m2', 'doc-malini', 'pl-malini', 3, 17, 9, 30, 2],
  ['ses-m3', 'doc-malini', 'pl-malini', 5, 9, 9, 20, 0],
  ['ses-r1', 'doc-ravi', 'pl-ravi', 1, 18, 12, 15, 15],
  ['ses-r2', 'doc-ravi', 'pl-ravi-2', 2, 16, 12, 15, 11],
  ['ses-r3', 'doc-ravi', 'pl-ravi', 4, 18, 12, 15, 3],
  ['ses-n1', 'doc-nuwan', 'pl-nuwan', 1, 16, 8, 25, 9],
  ['ses-n2', 'doc-nuwan', 'pl-nuwan', 2, 16, 8, 25, 1],
  ['ses-a1', 'doc-ayesha', 'pl-ayesha', 2, 15, 15, 12, 4],
  ['ses-k1', 'doc-kavindi', 'pl-kavindi', 1, 9, 20, 12, 5],
  ['ses-k2', 'doc-kavindi', 'pl-kavindi', 3, 16, 20, 9, 0],
  ['ses-s1', 'doc-siva', 'pl-siva', 2, 10, 12, 20, 7],
] as const) {
  session(id, d, p, at(days, hour), each, most);
  others(id, 1, taken);
}

// --- Helpers that mirror the SQL functions -------------------------------------------

const doctorOf = (s: Row) => doctors.find((d) => d.id === s.doctor_id)!;
const placeOf = (s: Row) => places.find((p) => p.id === s.place_id)!;
/** The clinics a doctor lists now. A removed one stays with the visits that were there. */
const placesOf = (d: Row) => places.filter((p) => p.doctor_id === d.id && !p.removed);
const inLine = (v: Row) => ['booked', 'here', 'inside'].includes(v.status);
const peopleOf = (s: Row) => visits.filter((v) => v.session_id === s.id);
const taken = (s: Row) => peopleOf(s).filter((v) => v.status !== 'cancelled').length;
const nextNumber = (s: Row) => Math.max(0, ...peopleOf(s).map((v) => v.number)) + 1;
const mine = (d?: Row) => d?.owner_id === world.ME;
const myDoctor = () => doctors.find((d) => d.owner_id === world.ME);
/** Started less than this many hours ago, or not yet. */
const startsAfter = (s: Row, hoursAgo: number) => new Date(s.starts_at).getTime() > Date.now() - hoursAgo * HOUR;
const publicPlace = ({ id, name, address, district, lat, lng, fee }: Row) => ({ id, name, address, district, lat, lng, fee });
const startOf = (v: Row): string => sessions.find((s) => s.id === v.session_id)?.starts_at ?? v.out_starts_at;

/** Mirrors visit_carer(): who goes along, until a day after the visit. */
function carerOf(requestId: string | null): string | null {
  if (!requestId) return null;
  const b = world.bookings.find(
    (x) => x.request_id === requestId && (['confirmed', 'in_progress'].includes(x.status) || (x.status === 'completed' && Date.now() - new Date(x.completed_at).getTime() < DAY))
  );
  return b?.provider_id ?? null;
}
/** Mirrors session_is_live(): still going on, or still to come. */
const isLive = (s: Row) => s.status === 'open' && startsAfter(s, 14);
const maySee = (v?: Row) => !!v && (v.owner_id === world.ME || carerOf(v.request_id) === world.ME);

/** Mirrors doctor_queue(): the line as this number sees it. */
function queueFor(s: Row, number: number) {
  const all = peopleOf(s);
  const inside = all.find((v) => v.status === 'inside');
  const done = all.filter((v) => v.status === 'seen' && v.called_at && v.seen_at);
  return {
    starts_at: s.starts_at,
    late_minutes: s.late_minutes,
    arrived_at: s.arrived_at,
    minutes_each: s.minutes_each,
    ahead: all.filter((v) => v.number < number && inLine(v)).length,
    called_at: inside?.called_at ?? null,
    now_number: inside?.number ?? null,
    seen: done.length,
    // `took`: in the sample somebody goes in every few seconds, but counts as the usual minutes.
    seen_minutes: Math.round(done.reduce((sum, v) => sum + (v.took ?? (new Date(v.seen_at).getTime() - new Date(v.called_at).getTime()) / MIN), 0)),
  };
}

function tell(v: Row, title: string, body: string) {
  for (const person of [v.owner_id, carerOf(v.request_id)]) if (person) world.notify(person, 'doctor', title, body, `/visit/${v.id}`);
}

const byNumber = (a: Row, b: Row) => a.number - b.number;

/** Mirrors doctor_tell_near(): everyone with three people or fewer before them hears it once. */
function tellNear(s: Row) {
  peopleOf(s)
    .filter(inLine)
    .sort(byNumber)
    .slice(0, 4)
    .forEach((v, ahead) => {
      if (!ahead || v.status === 'inside' || v.near) return;
      v.near = true;
      tell(v, 'Nearly your turn', ahead === 1 ? 'One person is before you.' : `${ahead} people are before you.`);
    });
}

/** The one who is inside is finished, and the next one goes in. */
function callNext(s: Row, took?: number) {
  for (const v of peopleOf(s)) if (v.status === 'inside') Object.assign(v, { status: 'seen', seen_at: stamp(), took });
  const first = peopleOf(s)
    .filter((v) => v.status === 'booked' || v.status === 'here')
    .sort(byNumber)[0];
  if (!first) return;
  Object.assign(first, { status: 'inside', called_at: stamp() });
  tell(first, 'It is your turn', `Go in now. Your number is ${first.number}.`);
  tellNear(s);
}

/** Mirrors doctor_visit_off(): nobody is needed to go along any more, unless a carer was chosen already. */
function takeOff(v: Row) {
  v.status = 'cancelled';
  const request = world.requests.find((r) => r.id === v.request_id);
  if (request?.status === 'open') request.status = 'cancelled';
}

/** Mirrors doctor_session_off(). */
function cancelAll(s: Row) {
  for (const v of peopleOf(s)) {
    if (v.status === 'inside') Object.assign(v, { status: 'seen', seen_at: stamp() });
    if (!['booked', 'here', 'missed'].includes(v.status)) continue;
    tell(v, "The doctor can't come", 'Your number is cancelled and nothing was charged. Open it to pick another time.');
    takeOff(v);
  }
  s.status = 'cancelled';
}

/** While somebody looks at their number, the sample line moves on. */
const moving = new Set<string>();
function keepMoving(s: Row) {
  if (moving.has(s.id) || !s.arrived_at || s.status !== 'open' || mine(doctorOf(s))) return;
  moving.add(s.id);
  const timer = setInterval(() => {
    if (!peopleOf(s).some((v) => v.owner_id && inLine(v))) {
      clearInterval(timer);
      moving.delete(s.id);
      return;
    }
    callNext(s, 9 + (peopleOf(s).filter((v) => v.status === 'seen').length % 3));
    world.changed();
  }, 9000);
}

/** Mirrors my_doctor_visits(): one visit as its family, or the carer who goes along, sees it. */
function view(v: Row): DoctorVisit {
  const s = sessions.find((x) => x.id === v.session_id);
  const family = v.owner_id === world.ME;
  const note = notes.find((n) => n.visit_id === v.id);
  const request = world.requests.find((r) => r.id === v.request_id);
  const booking = request && [...world.bookings].filter((b) => b.request_id === request.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  const carer = booking && world.profileOf(booking.provider_id);
  return {
    id: v.id,
    role: family ? 'family' : 'carer',
    outside: !s,
    status: v.status,
    number: v.number,
    doctor_id: s?.doctor_id ?? null,
    doctor_name: s ? doctorOf(s).full_name : v.out_doctor,
    specialty: s ? doctorOf(s).specialty : null,
    place: s ? publicPlace(placeOf(s)) : { id: null, name: v.out_place, address: '', district: v.out_district, lat: null, lng: null, fee: null },
    session_id: v.session_id,
    session_status: s?.status ?? 'open',
    queue: s
      ? queueFor(s, v.number)
      : {
          starts_at: v.out_starts_at,
          late_minutes: 0,
          arrived_at: v.out_first_at,
          minutes_each: 8,
          ahead: Math.max(0, v.number - (v.out_serving ?? 1)),
          called_at: v.out_serving_at,
          now_number: v.out_serving,
          seen: v.out_serving != null ? v.out_serving - v.out_first : 0,
          seen_minutes: v.out_serving_at ? Math.round((new Date(v.out_serving_at).getTime() - new Date(v.out_first_at).getTime()) / MIN) : 0,
        },
    patient_label: v.patient_label,
    patient_age: v.patient_age,
    reason: family ? v.reason : '',
    questions: v.questions,
    travel_minutes: v.travel_minutes,
    seen_at: v.seen_at,
    created_at: v.created_at,
    escort: request
      ? {
          request_id: request.id,
          request_status: request.status,
          offers: world.responses.filter((r) => r.request_id === request.id && r.status === 'interested').length,
          booking_id: booking?.id ?? null,
          booking_status: booking?.status ?? null,
          carer_name: carer?.full_name ?? null,
          carer_avatar: carer?.avatar_url ?? null,
        }
      : null,
    note: note ? { said: note.said, medicines: note.medicines, tests: note.tests, next_on: note.next_on, by: world.firstName(note.author_id), mine: note.author_id === world.ME, updated_at: note.updated_at } : null,
  };
}

// --- The calls --------------------------------------------------------------------------

const calls: Record<string, (args: Row) => Result> = {
  search_doctors({ p_query, p_specialty, p_district, p_id, p_limit }) {
    const q = String(p_query ?? '').trim().toLowerCase();
    const found = doctors
      .filter((d) => d.status === 'approved' && (!p_id || d.id === p_id) && (!p_specialty || d.specialty === p_specialty))
      .map((d) => ({ d, at: placesOf(d) }))
      .filter((x) => !p_district || x.at.some((p) => p.district === p_district))
      .filter((x) => !q || [x.d.full_name, ...x.at.map((p) => `${p.name} ${p.address}`)].some((t) => t.toLowerCase().includes(q)))
      .map(({ d, at: where }) => ({
        id: d.id,
        full_name: d.full_name,
        specialty: d.specialty,
        languages: d.languages,
        slmc_no: d.slmc_no,
        checked_at: d.checked_at,
        places: where.map(publicPlace),
        next_at:
          sessions
            .filter((s) => s.doctor_id === d.id && s.status === 'open' && startsAfter(s, 3) && taken(s) < s.max_patients)
            .map((s) => s.starts_at)
            .sort()[0] ?? null,
      }));
    return ok(found.sort((a, b) => (a.next_at ?? '9').localeCompare(b.next_at ?? '9') || a.full_name.localeCompare(b.full_name)).slice(0, p_limit ?? 100));
  },

  open_doctor_sessions({ p_doctor }) {
    const d = doctors.find((x) => x.id === p_doctor && x.status === 'approved');
    if (!d) return ok([]);
    return ok(
      sessions
        .filter((s) => s.doctor_id === d.id && s.status === 'open' && startsAfter(s, 3))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((s) => ({
          id: s.id,
          doctor_id: d.id,
          doctor_name: d.full_name,
          specialty: d.specialty,
          place: publicPlace(placeOf(s)),
          number: nextNumber(s),
          left: Math.max(0, s.max_patients - taken(s)),
          queue: queueFor(s, nextNumber(s)),
        }))
    );
  },

  book_doctor({ p_session, p_patient, p_age, p_reason, p_travel, p_consent }) {
    if (!p_consent) return fail('Tick the box to share these details with the clinic.');
    if (!p_patient?.trim()) return fail('Add who is seeing the doctor.');
    const s = sessions.find((x) => x.id === p_session);
    if (!s || s.status !== 'open' || !startsAfter(s, 3) || doctorOf(s).status !== 'approved') return fail('This session is closed. Pick another time.');
    if (taken(s) >= s.max_patients) return fail('All numbers for this session are taken. Pick another time.');
    if (peopleOf(s).filter((v) => v.owner_id === world.ME && inLine(v)).length >= 3) return fail('You already have 3 numbers for this session.');
    const v = visit({ owner_id: world.ME, session_id: s.id, number: nextNumber(s), patient_label: p_patient.trim(), patient_age: p_age ?? null, reason: p_reason ?? '', travel_minutes: p_travel ?? 30, created_at: stamp() });
    world.changed();
    return ok(v.id);
  },

  add_doctor_number({ p_doctor, p_place, p_district, p_starts_at, p_number, p_patient, p_age, p_travel, p_consent }) {
    if (!p_consent) return fail('Tick the box to keep these details in Lotus Link.');
    if (!p_patient?.trim()) return fail('Add who is seeing the doctor.');
    if (!p_doctor?.trim() || !p_place?.trim()) return fail('Add the doctor and the hospital.');
    if (new Date(p_starts_at).getTime() < Date.now() - 12 * HOUR) return fail('That time has passed. Pick a later time.');
    const v = visit({ owner_id: world.ME, number: p_number, patient_label: p_patient.trim(), patient_age: p_age ?? null, travel_minutes: p_travel ?? 30, out_doctor: p_doctor.trim(), out_place: p_place.trim(), out_district: p_district, out_starts_at: p_starts_at, created_at: stamp() });
    world.changed();
    return ok(v.id);
  },

  my_doctor_visits({ p_id }) {
    if (!p_id) {
      return ok(
        visits
          .filter((v) => v.owner_id === world.ME)
          .sort((a, b) => startOf(b).localeCompare(startOf(a)))
          .map(view)
      );
    }
    const v = visits.find((x) => x.id === p_id);
    if (!v || !maySee(v)) return ok([]);
    const s = sessions.find((x) => x.id === v.session_id);
    if (s) keepMoving(s);
    return ok([view(v)]);
  },

  update_doctor_visit({ p_visit, p_action, p_value }) {
    const v = visits.find((x) => x.id === p_visit);
    if (!v || !maySee(v)) return fail('Doctor visit not found.');
    const family = v.owner_id === world.ME;
    const s = sessions.find((x) => x.id === v.session_id);
    if (p_action === 'questions' && family) v.questions = String(p_value ?? '').trim().slice(0, 1000);
    else if (p_action === 'link' && family) {
      if (!world.requests.some((r) => r.id === p_value && r.seeker_id === world.ME)) return fail('Request not found.');
      v.request_id = p_value;
    } else if (!['booked', 'here', 'missed', 'inside'].includes(v.status)) return fail('This visit is already over.');
    else if (p_action === 'travel' && family) v.travel_minutes = Number(p_value);
    else if (p_action === 'cancel' && family && v.status !== 'inside') {
      takeOff(v);
      const carer = carerOf(v.request_id);
      if (carer) world.notify(carer, 'doctor', 'The doctor visit is cancelled', 'Ask the family if they still need you.', `/visit/${v.id}`);
      if (s?.arrived_at && isLive(s)) tellNear(s);
    } else if (p_action === 'here' && v.status === 'booked') v.status = 'here';
    else if (p_action === 'serving' && !v.session_id) {
      const n = Number(p_value);
      if (!(n >= 1 && n <= 300)) return fail('Check the number.');
      Object.assign(v, { out_serving: n, out_serving_at: stamp() });
      if (v.out_first == null || n < v.out_first) Object.assign(v, { out_first: n, out_first_at: stamp() });
      if (!family && v.number - n >= 1 && v.number - n <= 3) world.notify(v.owner_id, 'doctor', 'Nearly your turn', `Number ${n} is inside now.`, `/visit/${v.id}`);
    } else if (p_action === 'seen' && family && !(s && isLive(s))) Object.assign(v, { status: 'seen', seen_at: stamp() });
    else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  save_doctor_note({ p_visit, p_said, p_medicines, p_tests, p_next_on, p_agreed }) {
    const v = visits.find((x) => x.id === p_visit);
    if (!v || !maySee(v)) return fail('Doctor visit not found.');
    if (v.status === 'cancelled' || v.status === 'booked') return fail('You can write this down once the visit has started.');
    if (!p_agreed) return fail('Ask the patient first, then tick the box.');
    const words = { said: (p_said ?? '').trim(), medicines: (p_medicines ?? '').trim(), tests: (p_tests ?? '').trim(), next_on: p_next_on ?? null };
    if (!(words.said || words.medicines || words.tests || words.next_on)) return fail('Write something the doctor said.');
    const old = notes.find((n) => n.visit_id === v.id);
    if (old) Object.assign(old, words, { author_id: world.ME, updated_at: stamp() });
    else notes.push({ visit_id: v.id, author_id: world.ME, updated_at: stamp(), ...words });
    if (v.owner_id !== world.ME) world.notify(v.owner_id, 'doctor', 'What the doctor said', 'The notes from the visit are ready to read.', `/visit/${v.id}`);
    world.changed();
    return ok(null);
  },

  visit_of_request({ p_request }) {
    const v = visits.find((x) => x.request_id === p_request);
    return ok(v && maySee(v) ? v.id : null);
  },

  apply_as_doctor({ p_name, p_slmc, p_specialty, p_languages }) {
    const old = myDoctor();
    if (old && ['approved', 'suspended', 'rejected'].includes(old.status)) return fail('Your details were already checked. Write to us from Help to change them.');
    const details = { full_name: p_name.trim(), slmc_no: p_slmc.trim(), specialty: p_specialty, languages: p_languages ?? [], status: 'submitted', review_note: null };
    if (old) Object.assign(old, details, old.status === 'submitted' ? null : { sent_at: stamp() });
    else doctors.push({ id: newId('doc'), owner_id: world.ME, checked_at: null, sent_at: stamp(), ...details });
    return ok(myDoctor()!.id);
  },

  /** A new clinic, or changes to one that is there. */
  save_doctor_place({ p_id, p_name, p_address, p_district, p_lat, p_lng, p_fee }) {
    const d = myDoctor();
    if (!d) return fail('Add your doctor details first.');
    if (!(p_name?.trim().length >= 2) || !p_address?.trim() || !p_district) return fail('Add the name, the address and the district of the clinic.');
    if (p_id) {
      const old = places.find((p) => p.id === p_id && p.doctor_id === d.id && !p.removed);
      if (!old) return fail('Clinic not found.');
      Object.assign(old, { name: p_name.trim(), address: p_address.trim(), district: p_district, lat: p_lat, lng: p_lng, fee: p_fee });
      return ok(old.id);
    }
    if (placesOf(d).length >= 10) return fail('You can list up to 10 places.');
    const id = newId('pl');
    place(id, d.id, p_name.trim(), p_address.trim(), p_district, p_lat, p_lng, p_fee);
    return ok(id);
  },

  remove_doctor_place({ p_id }) {
    const old = places.find((p) => p.id === p_id && p.doctor_id === myDoctor()?.id && !p.removed);
    if (!old) return fail('Clinic not found.');
    if (sessions.some((s) => s.place_id === p_id && isLive(s))) return fail('Cancel the sessions at this clinic first.');
    old.removed = true;
    return ok(null);
  },

  add_doctor_sessions({ p_place, p_starts_at, p_minutes, p_max, p_weeks }) {
    const d = myDoctor();
    if (d?.status !== 'approved' || !placesOf(d).some((p) => p.id === p_place)) return fail('You can add sessions once your details are checked.');
    if (new Date(p_starts_at) < new Date()) return fail('That time has passed. Pick a later time.');
    let added = 0;
    for (let week = 0; week < Math.min(8, Math.max(1, p_weeks ?? 1)); week++) {
      const when = new Date(new Date(p_starts_at).getTime() + 7 * week * DAY).toISOString();
      if (sessions.some((s) => s.doctor_id === d.id && s.starts_at === when && s.status === 'open')) continue;
      session(newId('ses'), d.id, p_place, when, p_minutes, p_max);
      added++;
    }
    return added ? ok(added) : fail('You already have a session at that time.');
  },

  my_desk() {
    const d = myDoctor();
    if (!d) return ok({ doctor: null, places: [], sessions: [] });
    const { id, full_name, slmc_no, specialty, languages, status, review_note } = d;
    return ok({
      doctor: { id, full_name, slmc_no, specialty, languages, status, review_note },
      places: placesOf(d).map(publicPlace),
      sessions: sessions
        .filter((s) => s.doctor_id === d.id && isLive(s))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((s) => ({ id: s.id, starts_at: s.starts_at, place_name: placeOf(s).name, status: s.status, arrived_at: s.arrived_at, max_patients: s.max_patients, taken: taken(s), waiting: peopleOf(s).filter(inLine).length })),
    });
  },

  desk_queue({ p_session }) {
    const s = sessions.find((x) => x.id === p_session);
    if (!s || !mine(doctorOf(s)) || doctorOf(s).status !== 'approved' || !startsAfter(s, 48)) return fail('Session not found.');
    return ok({
      id: s.id,
      status: s.status,
      max_patients: s.max_patients,
      place_name: placeOf(s).name,
      queue: queueFor(s, 100000),
      people: peopleOf(s)
        .filter((v) => v.status !== 'cancelled')
        .sort(byNumber)
        .map((v) => ({ id: v.id, number: v.number, status: v.status, patient_label: v.patient_label, patient_age: v.patient_age, reason: v.reason, walk_in: v.walk_in })),
    });
  },

  desk_action({ p_session, p_action, p_visit, p_value }) {
    const s = sessions.find((x) => x.id === p_session);
    if (!s || !mine(doctorOf(s)) || doctorOf(s).status !== 'approved') return fail('Session not found.');
    if (s.status !== 'open') return fail('This session is over.');
    const v = peopleOf(s).find((x) => x.id === p_visit);
    const waiting = peopleOf(s).filter((x) => x.status === 'booked' || x.status === 'here');
    if (p_action === 'arrived') {
      if (s.arrived_at) return ok(null);
      s.arrived_at = stamp();
      waiting.forEach((x) => tell(x, 'The doctor is here', `Your number is ${x.number}. Open it to see when to leave.`));
    } else if (p_action === 'late') {
      if (s.arrived_at) return fail('The doctor is already here.');
      if (!(Number(p_value) >= 0 && Number(p_value) <= 240)) return fail('Check the number.');
      if (Number(p_value) === s.late_minutes) return ok(null);
      s.late_minutes = Number(p_value);
      waiting.forEach((x) =>
        s.late_minutes ? tell(x, 'The doctor is running late', `About ${s.late_minutes} minutes behind. Open it to see your new time.`) : tell(x, 'The doctor is on time again', 'Open it to see your new time.')
      );
    } else if (p_action === 'next') {
      if (!s.arrived_at) return fail('Tap "The doctor is here" first.');
      // Two people at the counter who tap together must not skip somebody.
      const first = waiting.sort(byNumber)[0];
      if ((p_visit ?? null) !== (first?.id ?? null)) return fail('The line has moved on. Look who is next.');
      callNext(s);
    } else if (p_action === 'missed') {
      if (!v || !inLine(v)) return fail('This person is not in the line any more.');
      Object.assign(v, { status: 'missed', called_at: null });
      tell(v, 'Your number was called', 'If you are there, tell the clinic. They can put you back in line.');
      if (s.arrived_at) tellNear(s);
    } else if (p_action === 'back') {
      if (v?.status !== 'missed') return fail('This person is not in the line any more.');
      v.status = 'here';
    } else if (p_action === 'here') {
      if (v?.status === 'booked') v.status = 'here';
    } else if (p_action === 'walk_in') {
      if (nextNumber(s) > 300) return fail('All numbers for this session are taken. Pick another time.');
      visit({ session_id: s.id, number: nextNumber(s), status: 'here', patient_label: String(p_value ?? '').trim().slice(0, 60), walk_in: true, created_at: stamp() });
    } else if (p_action === 'end') {
      for (const x of peopleOf(s)) {
        if (x.status === 'inside') Object.assign(x, { status: 'seen', seen_at: stamp() });
        else if (x.status === 'booked' || x.status === 'here') {
          x.status = 'missed';
          tell(x, 'The clinic has finished', 'Your number was not called. Open it to pick another time.');
        }
      }
      s.status = 'ended';
    } else if (p_action === 'cancel') {
      if (peopleOf(s).some((x) => x.status === 'inside' || x.status === 'seen')) return fail("That can't be changed now.");
      cancelAll(s);
    } else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  admin_doctors({ p_id, p_all }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    return ok(
      doctors
        .filter((d) => (p_id ? d.id === p_id : p_all || d.status === 'submitted'))
        // Who waits comes first, the longest wait on top.
        .sort((a, b) => Number(b.status === 'submitted') - Number(a.status === 'submitted') || a.sent_at.localeCompare(b.sent_at))
        .map((d) => ({
          ...d,
          account_name: world.profileOf(d.owner_id)?.full_name ?? 'Sample account',
          account_phone: world.profileOf(d.owner_id)?.phone ?? null,
          places: placesOf(d).map(publicPlace),
        }))
    );
  },

  admin_review_doctor({ p_doctor, p_decision, p_note }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    const d = doctors.find((x) => x.id === p_doctor);
    if (!d) return fail('Not found.');
    if (p_decision !== 'approved' && !p_note?.trim()) return fail('Please add a note for the applicant.');
    if (p_decision === 'approved' && doctors.some((x) => x !== d && x.status === 'approved' && x.slmc_no.toUpperCase() === d.slmc_no.toUpperCase())) return fail('Another approved doctor already uses this SLMC number.');
    Object.assign(d, { status: p_decision, review_note: p_note?.trim() || null, checked_at: p_decision === 'approved' ? stamp() : d.checked_at });
    if (p_decision === 'suspended' || p_decision === 'rejected') sessions.filter((s) => s.doctor_id === d.id && s.status === 'open').forEach(cancelAll);
    world.changed();
    return ok(null);
  },
};

/** The doctor calls for the sample backend, with three visits of the demo person's own. */
export function doctorDemo(w: World) {
  world = w;
  visit({
    id: 'visit-tonight',
    owner_id: w.ME,
    session_id: 'ses-tonight',
    number: 14,
    patient_label: 'Aachchi',
    patient_age: 86,
    reason: 'Swollen feet since last week',
    questions: 'Can the pressure tablet be taken at night?\nIs the swelling from the new medicine?',
  });
  others('ses-tonight', 15, 18);
  visit({ id: 'visit-outside', owner_id: w.ME, number: 22, patient_label: 'Uncle', patient_age: 72, travel_minutes: 45, out_doctor: 'Dr. Kamal Sample', out_place: 'Sample General Hospital', out_district: 'Colombo', out_starts_at: at(2, 18) });
  visit({
    id: 'visit-past',
    owner_id: w.ME,
    number: 9,
    status: 'seen',
    patient_label: 'Uncle',
    patient_age: 72,
    travel_minutes: 45,
    questions: 'When can he walk outside?',
    seen_at: ago(13 * DAY),
    out_doctor: 'Dr. Kamal Sample',
    out_place: 'Sample General Hospital',
    out_district: 'Colombo',
    out_starts_at: at(-13, 17),
    out_serving: 9,
    out_serving_at: ago(13 * DAY),
    out_first: 5,
    out_first_at: ago(13 * DAY + HOUR),
    created_at: ago(15 * DAY),
  });
  const again = new Date(start + 2 * DAY);
  notes.push({
    visit_id: 'visit-past',
    author_id: 'p-ruwan',
    said: 'The wound is healing well. He can walk inside the house, and outside from next week.',
    medicines: 'Same tablets as before. Stop the night tablet.',
    tests: 'Blood test before the next visit. Bring the old report.',
    next_on: `${again.getFullYear()}-${String(again.getMonth() + 1).padStart(2, '0')}-${String(again.getDate()).padStart(2, '0')}`,
    updated_at: ago(13 * DAY - HOUR),
  });
  return calls;
}

/** The demo carer goes along to a doctor: the number the family gave them. */
export function carerDemoVisit(requestId: string, family: string, startsAt: string) {
  if (visits.some((v) => v.id === 'visit-along')) return;
  visit({
    id: 'visit-along',
    owner_id: family,
    number: 12,
    patient_label: 'Thaththa',
    patient_age: 70,
    request_id: requestId,
    questions: 'Is it safe to drive again?\nHow long does he need the tablets?',
    out_doctor: 'Dr. Kamal Sample',
    out_place: 'Sample General Hospital',
    out_district: 'Colombo',
    out_starts_at: startsAt,
  });
}

/** A checked doctor with a clinic that opens in ten minutes, to try the desk without waiting for a reviewer. */
export function openSampleDesk() {
  if (myDoctor()) return;
  doctor('doc-me', world.ME, 'Dr. Demo Sample', 'DEMO-100', 'general', ['sinhala', 'tamil', 'english']);
  place('pl-me', 'doc-me', 'My Sample Clinic', '1 Example Road, Kirulapone', 'Colombo', 6.8795, 79.8775, 1800);
  session('ses-me', 'doc-me', 'pl-me', new Date(Date.now() + 10 * MIN).toISOString(), 10, 25);
  (
    [
      ['Mr. Sample', 64, 'Pressure check'],
      ['Baby Sample', 1, 'Fever since yesterday'],
      ['Mrs. Sample', 48, ''],
      ['Miss Sample', 23, 'Cough'],
      ['Grandpa Sample', 79, 'Results of the blood test'],
      ['Mr. Sample Jr.', 31, ''],
    ] as const
  ).forEach(([patient_label, patient_age, reason], i) => visit({ session_id: 'ses-me', number: i + 1, patient_label, patient_age, reason }));
  session('ses-me-2', 'doc-me', 'pl-me', at(2, 17), 10, 25);
}
