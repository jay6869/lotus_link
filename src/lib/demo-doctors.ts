/* eslint-disable @typescript-eslint/no-explicit-any */
// Demo mode for doctor visits: the functions of migration 10 on sample data in memory, and a
// clinic that keeps moving by itself. demo.ts plugs this in. Every doctor and clinic here is
// made up, and says so in its name.

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null };
type Rpcs = Record<string, (args: Row) => Result>;

/** What demo.ts lends: its people, bookings and alerts. */
export type DemoWorld = {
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

const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const start = Date.now();
const at = (ms: number) => new Date(start + ms).toISOString();
const stamp = () => new Date().toISOString();
let seq = 1;
const newId = (p: string) => `${p}-new-${seq++}`;
const ok = (data: any): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });
/** A time of day, some days from now. */
const clock = (days: number, hour: number, minute = 0) => {
  const d = new Date(start + days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

const doctors: Row[] = [];
const places: Row[] = [];
const sessions: Row[] = [];
const visits: Row[] = [];
const notes: Row[] = [];
export const doctorTables = { doctors, doctor_visits: visits };

const doctor = (id: string, owner_id: string, full_name: string, slmc_no: string, specialty: string, languages: string[], status = 'approved') =>
  doctors.push({ id, owner_id, full_name, slmc_no, specialty, languages, status, review_note: null, checked_at: status === 'approved' ? at(-40 * DAY) : null, created_at: at(-41 * DAY) });
const place = (id: string, doctor_id: string, name: string, address: string, district: string, lat: number | null, lng: number | null, fee: number) =>
  places.push({ id, doctor_id, name, address, district, lat, lng, fee });
const session = (id: string, doctor_id: string, place_id: string, starts_at: string, minutes_each: number, max_patients: number, x: Row = {}) =>
  sessions.push({ id, doctor_id, place_id, starts_at, minutes_each, max_patients, status: 'open', late_minutes: 0, arrived_at: null, ...x });
const visit = (v: Row) => {
  const row = { id: newId('visit'), owner_id: null, session_id: null, status: 'booked', patient_age: null, reason: '', questions: '', travel_minutes: 30, called_at: null, seen_at: null, request_id: null, out_doctor: null, out_place: null, out_district: null, out_starts_at: null, out_serving: null, out_serving_at: null, out_first: null, out_first_at: null, created_at: at(-2 * DAY), ...v };
  visits.push(row);
  return row;
};
/** People ahead in line, who only exist as numbers. */
const crowd = (session_id: string, from: number, to: number, status = 'booked') => {
  for (let n = from; n <= to; n++) visit({ session_id, number: n, status, patient_label: `Sample ${n}` });
};

doctor('doc-malini', 'x-1', 'Dr. Malini Sample', 'DEMO-101', 'general', ['sinhala', 'english']);
doctor('doc-ravi', 'x-2', 'Dr. Ravi Sample', 'DEMO-102', 'heart', ['tamil', 'english']);
doctor('doc-nuwan', 'x-3', 'Dr. Nuwan Sample', 'DEMO-103', 'child', ['sinhala', 'english']);
doctor('doc-ayesha', 'x-4', 'Dr. Ayesha Sample', 'DEMO-104', 'women', ['tamil', 'sinhala', 'english']);
doctor('doc-farah', 's-nazeer', 'Dr. Farah Sample', 'DEMO-105', 'eye', ['tamil', 'english'], 'submitted');
place('pl-malini', 'doc-malini', 'Sample Family Clinic', '14 Example Road, Nugegoda', 'Colombo', 6.8721, 79.8886, 1500);
place('pl-ravi', 'doc-ravi', 'Sample Heart Clinic', '3 Example Lane, Wellawatte', 'Colombo', 6.8748, 79.8603, 3000);
place('pl-ravi-2', 'doc-ravi', 'Sample Hill Clinic', '27 Example Street, Kandy', 'Kandy', 7.2931, 80.635, 2500);
place('pl-nuwan', 'doc-nuwan', 'Sample Children’s Clinic', '8 Example Avenue, Maharagama', 'Colombo', 6.848, 79.9265, 2000);
place('pl-ayesha', 'doc-ayesha', 'Sample Women’s Clinic', '51 Example Road, Galle', 'Galle', 6.0329, 80.2168, 2200);
place('pl-farah', 'doc-farah', 'Sample Eye Clinic', '19 Example Road, Dehiwala', 'Colombo', null, null, 2500);

// Tonight's session, already running. The doctor came late, and Aachchi has number 14.
session('ses-tonight', 'doc-malini', 'pl-malini', at(-55 * MIN), 9, 30, { late_minutes: 20, arrived_at: at(-33 * MIN) });
crowd('ses-tonight', 1, 3, 'seen');
crowd('ses-tonight', 4, 4, 'inside');
crowd('ses-tonight', 5, 13);
[1, 2, 3].forEach((n) => Object.assign(visits.find((v) => v.session_id === 'ses-tonight' && v.number === n)!, { called_at: at(-(44 - n * 11) * MIN), seen_at: at(-(33 - n * 11 + 0.5) * MIN) }));
Object.assign(visits.find((v) => v.session_id === 'ses-tonight' && v.number === 4)!, { called_at: at(-0.5 * MIN) });
for (const [id, d, p, days, h, each, max, taken] of [
  ['ses-m1', 'doc-malini', 'pl-malini', 1, 17, 9, 30, 6],
  ['ses-m2', 'doc-malini', 'pl-malini', 3, 17, 9, 30, 2],
  ['ses-m3', 'doc-malini', 'pl-malini', 5, 9, 9, 20, 0],
  ['ses-r1', 'doc-ravi', 'pl-ravi', 1, 18, 12, 15, 15],
  ['ses-r2', 'doc-ravi', 'pl-ravi-2', 2, 16, 12, 15, 11],
  ['ses-r3', 'doc-ravi', 'pl-ravi', 4, 18, 12, 15, 3],
  ['ses-n1', 'doc-nuwan', 'pl-nuwan', 1, 16, 8, 25, 9],
  ['ses-n2', 'doc-nuwan', 'pl-nuwan', 2, 16, 8, 25, 1],
  ['ses-a1', 'doc-ayesha', 'pl-ayesha', 2, 15, 15, 12, 4],
] as [string, string, string, number, number, number, number, number][]) {
  session(id, d, p, clock(days, h), each, max);
  crowd(id, 1, taken);
}

let world: DemoWorld;
const doctorOf = (s: Row) => doctors.find((d) => d.id === s.doctor_id)!;
const placeOf = (s: Row) => places.find((p) => p.id === s.place_id)!;
const inLine = (v: Row) => ['booked', 'here', 'inside'].includes(v.status);
const of = (s: Row) => visits.filter((v) => v.session_id === s.id);
const mine = (d: Row | undefined) => d?.owner_id === world.ME;
const showPlace = ({ id, name, address, district, lat, lng, fee }: Row) => ({ id, name, address, district, lat, lng, fee });

/** Mirrors visit_carer(). */
function carerOf(request: string | null) {
  const b = request ? world.bookings.find((x) => x.request_id === request && (['confirmed', 'in_progress'].includes(x.status) || (x.status === 'completed' && Date.now() - new Date(x.completed_at).getTime() < DAY))) : null;
  return b?.provider_id ?? null;
}

/** Mirrors doctor_queue(). */
function queue(s: Row, number: number) {
  const all = of(s);
  const inside = all.filter((v) => v.status === 'inside');
  const seen = all.filter((v) => v.status === 'seen' && v.called_at && v.seen_at);
  return {
    starts_at: s.starts_at,
    late_minutes: s.late_minutes,
    arrived_at: s.arrived_at,
    minutes_each: s.minutes_each,
    ahead: all.filter((v) => v.number < number && inLine(v)).length,
    called_at: inside[0]?.called_at ?? null,
    now_number: inside[0]?.number ?? null,
    seen: seen.length,
    seen_minutes: Math.round(seen.reduce((sum, v) => sum + (v.took ?? (new Date(v.seen_at).getTime() - new Date(v.called_at).getTime()) / MIN), 0)),
  };
}

function tell(v: Row, title: string, body: string) {
  for (const who of [v.owner_id, carerOf(v.request_id)]) if (who) world.notify(who, 'doctor', title, body, `/visit/${v.id}`);
}

/** Mirrors the 'next' step of desk_action(). */
function callNext(s: Row, took?: number) {
  of(s).filter((v) => v.status === 'inside').forEach((v) => Object.assign(v, { status: 'seen', seen_at: stamp(), took }));
  const line = of(s).filter((v) => v.status === 'booked' || v.status === 'here').sort((a, b) => a.number - b.number);
  if (!line.length) return;
  Object.assign(line[0], { status: 'inside', called_at: stamp() });
  tell(line[0], 'It is your turn', `Go in now. Your number is ${line[0].number}.`);
  if (line[3]) tell(line[3], 'Nearly your turn', '3 people are before you.');
}

/** While someone looks at a visit in a clinic they don't run themselves, the line moves every few seconds. */
const moving = new Set<string>();
const EVERY = 9000;
function keepMoving(s: Row) {
  if (moving.has(s.id) || !s.arrived_at || s.status !== 'open' || mine(doctorOf(s))) return;
  moving.add(s.id);
  const t = setInterval(() => {
    const me = of(s).find((v) => v.owner_id && inLine(v));
    if (!me) {
      clearInterval(t);
      moving.delete(s.id);
      return;
    }
    // Seconds here stand for minutes there: each person took about ten.
    callNext(s, 9 + (s.id.length + of(s).filter((v) => v.status === 'seen').length) % 3);
    world.changed();
  }, EVERY);
}

function row(v: Row) {
  const s = sessions.find((x) => x.id === v.session_id);
  const family = v.owner_id === world.ME;
  const n = notes.find((x) => x.visit_id === v.id);
  const r = world.requests.find((x) => x.id === v.request_id);
  const b = r ? [...world.bookings].filter((x) => x.request_id === r.id).sort((x, y) => (x.created_at < y.created_at ? 1 : -1))[0] : undefined;
  const c = b ? world.profileOf(b.provider_id) : undefined;
  return {
    id: v.id,
    role: family ? 'family' : 'carer',
    outside: !s,
    status: v.status,
    number: v.number,
    doctor_id: s?.doctor_id ?? null,
    doctor_name: s ? doctorOf(s).full_name : v.out_doctor,
    specialty: s ? doctorOf(s).specialty : null,
    place: s ? showPlace(placeOf(s)) : { id: null, name: v.out_place, address: '', district: v.out_district, lat: null, lng: null, fee: null },
    session_id: v.session_id,
    session_status: s?.status ?? 'open',
    queue: s
      ? queue(s, v.number)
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
    escort: r
      ? { request_id: r.id, request_status: r.status, offers: world.responses.filter((x) => x.request_id === r.id && x.status === 'interested').length, booking_id: b?.id ?? null, booking_status: b?.status ?? null, carer_name: c?.full_name ?? null, carer_avatar: c?.avatar_url ?? null }
      : null,
    note: n ? { said: n.said, medicines: n.medicines, tests: n.tests, next_on: n.next_on, by: world.firstName(n.author_id), mine: n.author_id === world.ME, updated_at: n.updated_at } : null,
  };
}

const startOf = (v: Row) => sessions.find((s) => s.id === v.session_id)?.starts_at ?? v.out_starts_at;
const canOpen = (v: Row | undefined): v is Row => !!v && (v.owner_id === world.ME || carerOf(v.request_id) === world.ME);
const myDoctor = () => doctors.find((d) => d.owner_id === world.ME);
const recent = (s: Row, h: number) => new Date(s.starts_at).getTime() > Date.now() - h * HOUR;

const rpcs: Rpcs = {
  search_doctors({ p_query, p_specialty, p_district, p_id }) {
    const q = String(p_query ?? '').trim().toLowerCase();
    const rows = doctors
      .filter((d) => d.status === 'approved' && (!p_id || d.id === p_id) && (!p_specialty || d.specialty === p_specialty))
      .map((d) => ({ d, pl: places.filter((p) => p.doctor_id === d.id) }))
      .filter(({ pl }) => !p_district || pl.some((p) => p.district === p_district))
      .filter(({ d, pl }) => !q || [d.full_name, ...pl.map((p) => `${p.name} ${p.address}`)].some((t) => t.toLowerCase().includes(q)))
      .map(({ d, pl }) => {
        const next = sessions.filter((s) => s.doctor_id === d.id && s.status === 'open' && recent(s, 3) && of(s).filter((v) => v.status !== 'cancelled').length < s.max_patients).map((s) => s.starts_at).sort()[0];
        return { id: d.id, full_name: d.full_name, specialty: d.specialty, languages: d.languages, slmc_no: d.slmc_no, checked_at: d.checked_at, places: pl.map(showPlace), next_at: next ?? null };
      })
      .sort((a, b) => (a.next_at ?? '9').localeCompare(b.next_at ?? '9') || a.full_name.localeCompare(b.full_name));
    return ok(rows);
  },

  open_doctor_sessions({ p_doctor }) {
    const d = doctors.find((x) => x.id === p_doctor && x.status === 'approved');
    if (!d) return ok([]);
    return ok(
      sessions
        .filter((s) => s.doctor_id === d.id && s.status === 'open' && recent(s, 3))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((s) => {
          const number = Math.max(0, ...of(s).map((v) => v.number)) + 1;
          return { id: s.id, doctor_id: d.id, doctor_name: d.full_name, specialty: d.specialty, place: showPlace(placeOf(s)), number, left: Math.max(0, s.max_patients - of(s).filter((v) => v.status !== 'cancelled').length), queue: queue(s, number) };
        })
    );
  },

  book_doctor({ p_session, p_patient, p_age, p_reason, p_travel, p_consent }) {
    if (!p_consent) return fail('Tick the box to share these details with the clinic.');
    if (!p_patient?.trim()) return fail('Add who is seeing the doctor.');
    const s = sessions.find((x) => x.id === p_session);
    if (!s || s.status !== 'open' || !recent(s, 3) || doctorOf(s).status !== 'approved') return fail('This session is closed. Pick another time.');
    if (of(s).filter((v) => v.status !== 'cancelled').length >= s.max_patients) return fail('All numbers for this session are taken. Pick another time.');
    if (of(s).filter((v) => v.owner_id === world.ME && inLine(v)).length >= 3) return fail('You already have 3 numbers for this session.');
    const v = visit({ owner_id: world.ME, session_id: s.id, number: Math.max(0, ...of(s).map((x) => x.number)) + 1, patient_label: p_patient.trim(), patient_age: p_age ?? null, reason: p_reason ?? '', travel_minutes: p_travel ?? 30, created_at: stamp() });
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
    if (!p_id) return ok(visits.filter((v) => v.owner_id === world.ME).sort((a, b) => startOf(b).localeCompare(startOf(a))).map(row));
    const v = visits.find((x) => x.id === p_id);
    if (!canOpen(v)) return ok([]);
    const s = sessions.find((x) => x.id === v.session_id);
    if (s) keepMoving(s);
    return ok([row(v)]);
  },

  update_doctor_visit({ p_visit, p_action, p_value }) {
    const v = visits.find((x) => x.id === p_visit);
    if (!canOpen(v)) return fail('Doctor visit not found.');
    const family = v.owner_id === world.ME;
    if (p_action === 'questions') v.questions = String(p_value ?? '').trim().slice(0, 1000);
    else if (p_action === 'link' && family) {
      if (!world.requests.some((r) => r.id === p_value && r.seeker_id === world.ME)) return fail('Request not found.');
      v.request_id = p_value;
    } else if (!['booked', 'here', 'missed', 'inside'].includes(v.status)) return fail('This visit is already over.');
    else if (p_action === 'travel' && family) v.travel_minutes = Number(p_value);
    else if (p_action === 'cancel' && family) v.status = 'cancelled';
    else if (p_action === 'here' && v.status === 'booked') v.status = 'here';
    else if (p_action === 'serving' && !v.session_id) {
      const n = Number(p_value);
      if (!(n >= 1 && n <= 300)) return fail('Check the number.');
      const first = v.out_first == null || n < v.out_first;
      Object.assign(v, { out_serving: n, out_serving_at: stamp() }, first ? { out_first: n, out_first_at: stamp() } : null);
      if (!family && v.number - n >= 1 && v.number - n <= 3) world.notify(v.owner_id, 'doctor', 'Nearly your turn', `Number ${n} is inside now.`, `/visit/${v.id}`);
    } else if (p_action === 'seen' && !v.session_id) Object.assign(v, { status: 'seen', seen_at: stamp() });
    else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  save_doctor_note({ p_visit, p_said, p_medicines, p_tests, p_next_on, p_agreed }) {
    const v = visits.find((x) => x.id === p_visit);
    if (!canOpen(v)) return fail('Doctor visit not found.');
    if (['cancelled', 'booked'].includes(v.status)) return fail('You can write this down once the visit has started.');
    if (!p_agreed) return fail('Ask the patient first, then tick the box.');
    const text = { said: (p_said ?? '').trim(), medicines: (p_medicines ?? '').trim(), tests: (p_tests ?? '').trim(), next_on: p_next_on ?? null };
    if (!text.said && !text.medicines && !text.tests && !text.next_on) return fail('Write something the doctor said.');
    const old = notes.find((n) => n.visit_id === v.id);
    if (old) Object.assign(old, text, { author_id: world.ME, updated_at: stamp() });
    else notes.push({ visit_id: v.id, author_id: world.ME, updated_at: stamp(), ...text });
    if (v.owner_id !== world.ME) world.notify(v.owner_id, 'doctor', 'What the doctor said', 'The notes from the visit are ready to read.', `/visit/${v.id}`);
    world.changed();
    return ok(null);
  },

  visit_of_request({ p_request }) {
    const v = visits.find((x) => x.request_id === p_request);
    return ok(canOpen(v) ? v.id : null);
  },

  apply_as_doctor({ p_name, p_slmc, p_specialty, p_languages }) {
    const d = myDoctor();
    if (d && ['approved', 'suspended', 'rejected'].includes(d.status)) return fail('Your details were already checked. Write to us from Help to change them.');
    const next = { full_name: p_name.trim(), slmc_no: p_slmc.trim(), specialty: p_specialty, languages: p_languages ?? [], status: 'submitted', review_note: null };
    if (d) Object.assign(d, next);
    else doctors.push({ id: newId('doc'), owner_id: world.ME, checked_at: null, created_at: stamp(), ...next });
    return ok(myDoctor()!.id);
  },

  add_doctor_place({ p_name, p_address, p_district, p_lat, p_lng, p_fee }) {
    const d = myDoctor();
    if (!d) return fail('Add your doctor details first.');
    const id = newId('pl');
    places.push({ id, doctor_id: d.id, name: p_name.trim(), address: p_address ?? '', district: p_district, lat: p_lat, lng: p_lng, fee: p_fee });
    return ok(id);
  },

  add_doctor_sessions({ p_place, p_starts_at, p_minutes, p_max, p_weeks }) {
    const d = myDoctor();
    if (d?.status !== 'approved' || !places.some((p) => p.id === p_place && p.doctor_id === d.id)) return fail('You can add sessions once your details are checked.');
    if (new Date(p_starts_at) < new Date()) return fail('That time has passed. Pick a later time.');
    let n = 0;
    for (let w = 0; w < Math.min(8, Math.max(1, p_weeks ?? 1)); w++) {
      const t = new Date(new Date(p_starts_at).getTime() + w * 7 * DAY).toISOString();
      if (sessions.some((s) => s.place_id === p_place && s.starts_at === t)) continue;
      session(newId('ses'), d.id, p_place, t, p_minutes, p_max);
      n++;
    }
    return n ? ok(n) : fail('You already have a session at that time.');
  },

  my_desk() {
    const d = myDoctor();
    if (!d) return ok({ doctor: null, places: [], sessions: [] });
    const { id, full_name, slmc_no, specialty, languages, status, review_note } = d;
    return ok({
      doctor: { id, full_name, slmc_no, specialty, languages, status, review_note },
      places: places.filter((p) => p.doctor_id === d.id).map(showPlace),
      sessions: sessions
        .filter((s) => s.doctor_id === d.id && s.status === 'open' && recent(s, 12))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((s) => ({ id: s.id, starts_at: s.starts_at, place_name: placeOf(s).name, status: s.status, arrived_at: s.arrived_at, max_patients: s.max_patients, taken: of(s).filter((v) => v.status !== 'cancelled').length, waiting: of(s).filter(inLine).length })),
    });
  },

  desk_queue({ p_session }) {
    const s = sessions.find((x) => x.id === p_session);
    if (!s || !mine(doctorOf(s)) || doctorOf(s).status !== 'approved') return fail('Session not found.');
    return ok({
      id: s.id,
      status: s.status,
      max_patients: s.max_patients,
      place_name: placeOf(s).name,
      queue: queue(s, 1000),
      people: of(s).filter((v) => v.status !== 'cancelled').sort((a, b) => a.number - b.number).map((v) => ({ id: v.id, number: v.number, status: v.status, patient_label: v.patient_label, patient_age: v.patient_age, reason: v.reason, walk_in: !!v.walk_in })),
    });
  },

  desk_action({ p_session, p_action, p_visit, p_value }) {
    const s = sessions.find((x) => x.id === p_session);
    if (!s || !mine(doctorOf(s)) || doctorOf(s).status !== 'approved') return fail('Session not found.');
    if (s.status !== 'open') return fail('This session is over.');
    const v = of(s).find((x) => x.id === p_visit);
    const waiting = of(s).filter((x) => ['booked', 'here'].includes(x.status));
    if (p_action === 'arrived') {
      if (s.arrived_at) return ok(null);
      s.arrived_at = stamp();
      waiting.forEach((x) => tell(x, 'The doctor is here', `Your number is ${x.number}. Open it to see when to leave.`));
    } else if (p_action === 'late') {
      if (s.arrived_at) return fail('The doctor is already here.');
      s.late_minutes = Number(p_value);
      waiting.forEach((x) => (s.late_minutes ? tell(x, 'The doctor is running late', `About ${s.late_minutes} minutes behind. Open it to see your new time.`) : tell(x, 'The doctor is on time again', 'Open it to see your new time.')));
    } else if (p_action === 'next') {
      if (!s.arrived_at) return fail('Tap "The doctor is here" first.');
      callNext(s);
    } else if (p_action === 'missed') {
      if (!v || !inLine(v)) return fail('This person is not in the line any more.');
      Object.assign(v, { status: 'missed', called_at: null });
      tell(v, 'Your number was called', 'If you are there, tell the clinic. They can put you back in line.');
    } else if (p_action === 'back') {
      if (v?.status !== 'missed') return fail('This person is not in the line any more.');
      v.status = 'here';
    } else if (p_action === 'here') {
      if (v?.status === 'booked') v.status = 'here';
    } else if (p_action === 'walk_in') {
      visit({ session_id: s.id, number: Math.max(0, ...of(s).map((x) => x.number)) + 1, status: 'here', patient_label: String(p_value ?? '').trim().slice(0, 60) || 'Walk-in', walk_in: true });
    } else if (p_action === 'end') {
      of(s).forEach((x) => (x.status === 'inside' ? Object.assign(x, { status: 'seen', seen_at: stamp() }) : ['booked', 'here'].includes(x.status) ? (x.status = 'missed') : null));
      s.status = 'ended';
    } else if (p_action === 'cancel') {
      s.status = 'cancelled';
      cancelAll(s);
    } else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  admin_doctors({ p_id }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    return ok(
      doctors
        .filter((d) => (p_id ? d.id === p_id : d.status === 'submitted'))
        .map((d) => ({ ...d, account_name: world.profileOf(d.owner_id)?.full_name ?? 'Sample account', account_phone: world.profileOf(d.owner_id)?.phone ?? null, places: places.filter((p) => p.doctor_id === d.id).map(showPlace) }))
    );
  },

  admin_review_doctor({ p_doctor, p_decision, p_note }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    const d = doctors.find((x) => x.id === p_doctor);
    if (!d) return fail('Not found.');
    if (p_decision !== 'approved' && !p_note?.trim()) return fail('Please add a note for the applicant.');
    if (p_decision === 'approved' && doctors.some((x) => x !== d && x.status === 'approved' && x.slmc_no.toUpperCase() === d.slmc_no.toUpperCase())) return fail('Another approved doctor already uses this SLMC number.');
    Object.assign(d, { status: p_decision, review_note: p_note?.trim() || null, checked_at: p_decision === 'approved' ? stamp() : d.checked_at });
    if (['suspended', 'rejected'].includes(p_decision)) {
      for (const s of sessions.filter((x) => x.doctor_id === d.id && x.status === 'open')) {
        s.status = 'cancelled';
        cancelAll(s);
      }
    }
    world.changed();
    return ok(null);
  },
};

function cancelAll(s: Row) {
  for (const x of of(s).filter((v) => ['booked', 'here', 'missed'].includes(v.status))) {
    tell(x, "The doctor can't come", 'Your number is cancelled and nothing was charged. Open it to pick another time.');
    x.status = 'cancelled';
  }
}

/** Plugs doctor visits into the demo, with the demo family's own visits. */
export function doctorDemo(w: DemoWorld): Rpcs {
  world = w;
  visit({ id: 'visit-tonight', owner_id: w.ME, session_id: 'ses-tonight', number: 14, patient_label: 'Aachchi', patient_age: 86, reason: 'Swollen feet since last week', questions: 'Can the pressure tablet be taken at night?\nIs the swelling from the new medicine?', travel_minutes: 30 });
  crowd('ses-tonight', 15, 18);
  visit({ id: 'visit-outside', owner_id: w.ME, number: 22, patient_label: 'Uncle', patient_age: 72, travel_minutes: 45, out_doctor: 'Dr. Kamal Sample', out_place: 'Sample General Hospital', out_district: 'Colombo', out_starts_at: clock(2, 18) });
  visit({ id: 'visit-past', owner_id: w.ME, number: 9, status: 'seen', patient_label: 'Uncle', patient_age: 72, travel_minutes: 45, questions: 'When can he walk outside?', seen_at: at(-13 * DAY), out_doctor: 'Dr. Kamal Sample', out_place: 'Sample General Hospital', out_district: 'Colombo', out_starts_at: clock(-13, 17), out_serving: 9, out_serving_at: at(-13 * DAY), out_first: 5, out_first_at: at(-13 * DAY - HOUR), created_at: at(-15 * DAY) });
  const next = new Date(start + 2 * DAY);
  notes.push({ visit_id: 'visit-past', author_id: 'p-ruwan', said: 'The wound is healing well. He can walk inside the house, and outside from next week.', medicines: 'Same tablets as before. Stop the night tablet.', tests: 'Blood test before the next visit. Bring the old report.', next_on: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`, updated_at: at(-13 * DAY + HOUR) });
  return rpcs;
}

/** The demo carer goes along with a patient this afternoon. Called with the request behind that booking. */
export function carerDemoVisit(request_id: string, owner_id: string, starts_at: string) {
  if (visits.some((v) => v.id === 'visit-along')) return;
  visit({ id: 'visit-along', owner_id, number: 12, patient_label: 'Thaththa', patient_age: 70, travel_minutes: 30, request_id, questions: 'Is it safe to drive again?\nHow long does he need the tablets?', out_doctor: 'Dr. Kamal Sample', out_place: 'Sample General Hospital', out_district: 'Colombo', out_starts_at: starts_at });
}

/** Demo only: a clinic of your own with a line of sample people, to try the counter. */
export function openSampleDesk() {
  if (myDoctor()) return;
  doctor('doc-me', world.ME, 'Dr. Demo Sample', 'DEMO-100', 'general', ['sinhala', 'tamil', 'english']);
  place('pl-me', 'doc-me', 'My Sample Clinic', '1 Example Road, Kirulapone', 'Colombo', 6.8795, 79.8775, 1800);
  session('ses-me', 'doc-me', 'pl-me', at(10 * MIN), 10, 25);
  [['Mr. Sample', 64, 'Pressure check'], ['Baby Sample', 1, 'Fever since yesterday'], ['Mrs. Sample', 48, ''], ['Miss Sample', 23, 'Cough'], ['Grandpa Sample', 79, 'Results of the blood test'], ['Mr. Sample Jr.', 31, '']].forEach(([patient_label, patient_age, reason], i) => visit({ session_id: 'ses-me', number: i + 1, patient_label, patient_age, reason }));
  session('ses-me-2', 'doc-me', 'pl-me', clock(2, 17), 10, 25);
}
