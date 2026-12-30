// The pharmacy side of demo mode: made-up pharmacies and requests kept in memory, with the same
// calls and the same rules as migrations 11 (blocking and reporting) and 12. See demo.ts for the rest.
import { hasContactDetails } from './contact';
import type { CounterState, Hours, Line, Medicine, Need, PharmacyDetails, PharmacyStatus } from './pharmacy';

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null };

/** What this side needs from the rest of the sample data. */
type World = {
  ME: string;
  isReviewer: () => boolean;
  firstName: (id: string) => string;
  profileOf: (id: string) => Row | undefined;
  /** The owner of a sample doctor. */
  ownerOfDoctor: (id: string) => string | undefined;
  bookings: Row[];
  requests: Row[];
  responses: Row[];
  plans: Row[];
  favourites: Row[];
  reports: Row[];
  insert: (table: string, row: Row) => Row;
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
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const dayFromNow = (days: number) => new Date(start + days * DAY).toISOString().slice(0, 10);
let seq = 1;
const newId = (prefix: string) => `${prefix}-new-${seq++}`;
const ok = (data: any): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

// --- Sample pharmacies ---------------------------------------------------------------

const pharmacies: Row[] = [];
const requests: Row[] = [];
const answers: Row[] = [];
const chats: Row[] = [];
const blocks: Row[] = [];

/** So the app finds these tables, like it does in a database with migration 12. */
export const pharmacyTables: Record<string, Row[]> = { pharmacies, medicine_requests: requests, medicine_messages: chats };
/** What the database fills in and checks when a message is sent. */
export const pharmacyTriggers: Record<string, { before?: (row: Row) => string | null; after?: (row: Row) => void }> = {
  medicine_messages: {
    before(m) {
      const r = requests.find((x) => x.id === m.request_id);
      if (!r || !chatOpen(r)) return 'This chat is closed.';
      if (!String(m.body ?? '').trim()) return 'Message is empty.';
      if (isBlocked(otherSide(r))) return "You can't write to this person.";
      Object.assign(m, { pharmacy_id: r.pharmacy_id, read_at: null });
      return null;
    },
    after(m) {
      if (m.sender_id !== world.ME) return;
      const r = requests.find((x) => x.id === m.request_id)!;
      const family = r.owner_id === world.ME;
      later(2500, () => {
        if (!chatOpen(r) || isBlocked(otherSide(r))) return;
        const body = family ? ['Yes, that is fine.', 'We keep them at the counter for you.', 'Thank you for letting us know.'][seq++ % 3] : ['Thank you, I am on my way.', 'Okay, thank you.', 'Yes, that brand is fine.'][seq++ % 3];
        world.insert('medicine_messages', { request_id: r.id, pharmacy_id: r.pharmacy_id, sender_id: otherSide(r), body, read_at: null });
        world.notify(world.ME, 'message', family ? 'Message from your pharmacy' : 'Message about a medicine request', body, `/medicine/chat/${r.id}`);
      });
    },
  },
};

const LONG: Hours = { week: [480, 1290], sat: [480, 1290], sun: [540, 1080] };
const SHORT: Hours = { week: [510, 1200], sat: [510, 840], sun: null };
const ALWAYS: Hours = { week: [0, 1440], sat: [0, 1440], sun: [0, 1440] };

const pharmacy = (id: string, owner_id: string, name: string, licence_no: string, address: string, district: string, lat: number, lng: number, phone: string, hours: Hours, status: PharmacyStatus = 'approved') =>
  pharmacies.push({
    id,
    owner_id,
    name,
    licence_no,
    licence_until: dayFromNow(330),
    licence_photo: 'sample/licence.jpg',
    pharmacist_name: 'Sample Pharmacist',
    pharmacist_no: 'DEMO-P1',
    phone,
    address,
    district,
    lat,
    lng,
    hours,
    paused: false,
    status,
    review_note: null,
    changes: null,
    checked_at: status === 'approved' ? ago(30 * DAY) : null,
    sent_at: ago(status === 'approved' ? 31 * DAY : 5 * HOUR),
  });
pharmacy('ph-nugegoda', 'y-1', 'Sample Pharmacy Nugegoda', 'DEMO-201', '22 Example Road, Nugegoda', 'Colombo', 6.8712, 79.8891, '0112000001', LONG);
pharmacy('ph-wellawatte', 'y-2', 'Example Chemist', 'DEMO-202', '5 Example Lane, Wellawatte', 'Colombo', 6.8752, 79.8599, '0112000002', ALWAYS);
pharmacy('ph-kirulapone', 'y-3', 'Sample Health Pharmacy', 'DEMO-203', '41 Example Road, Kirulapone', 'Colombo', 6.8801, 79.8766, '0112000003', SHORT);
pharmacy('ph-maharagama', 'y-4', 'Example Family Pharmacy', 'DEMO-204', '9 Example Avenue, Maharagama', 'Colombo', 6.8477, 79.9259, '0112000004', LONG);
pharmacy('ph-kandy', 'y-5', 'Sample Hill Pharmacy', 'DEMO-205', '3 Example Street, Kandy', 'Kandy', 7.2934, 80.6345, '0812000005', LONG);
pharmacy('ph-galle', 'y-6', 'Sample South Pharmacy', 'DEMO-206', '18 Example Road, Galle', 'Galle', 6.0331, 80.2172, '0912000006', SHORT);
pharmacy('ph-dehiwala', 's-nazeer', 'Sample Beach Pharmacy', 'DEMO-207', '77 Example Road, Dehiwala', 'Colombo', 6.8517, 79.8652, '0112000007', LONG, 'submitted');

// --- Helpers that mirror the SQL functions ---------------------------------------------

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const away = (p: Row, lat: number, lng: number) => Math.max(1, Math.round(km(p.lat, p.lng, round2(lat), round2(lng))));
const today = () => new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 10);
const isChecked = (p: Row) => p.status === 'approved' && p.licence_until >= today();
const ownPharmacy = () => pharmacies.find((p) => p.owner_id === world.ME);
const pharmacyOf = (id: string | null) => pharmacies.find((p) => p.id === id);
const shown = (p: Row) => ({ id: p.id, name: p.name, address: p.address, district: p.district, lat: p.lat, lng: p.lng, phone: p.phone, hours: p.hours, paused: p.paused, licence_no: p.licence_no, checked_at: p.checked_at });
const isOpen = (r: Row) => r.status === 'open' && r.closes_at > stamp();
const chatOpen = (r: Row) => !!r.pharmacy_id && (['reserved', 'ready'].includes(r.status) || (r.status === 'collected' && Date.parse(r.ended_at) > Date.now() - 7 * DAY));
const otherSide = (r: Row): string => (r.owner_id === world.ME ? pharmacyOf(r.pharmacy_id)?.owner_id : r.owner_id);
const lastIn = (r: Row) => {
  const m = chats.filter((x) => x.request_id === r.id && x.pharmacy_id === r.pharmacy_id).at(-1);
  return { last_message: m?.body ?? null, last_message_at: m?.created_at ?? null };
};
const unreadIn = (r: Row) => chats.filter((m) => m.request_id === r.id && m.pharmacy_id === r.pharmacy_id && m.sender_id !== world.ME && !m.read_at).length;
export const isBlocked = (person?: string) => blocks.some((b) => b.person_id === person);
/** Unread messages about medicines, for the number on the inbox. */
export const unreadMedicines = () => requests.filter((r) => r.owner_id === world.ME || (r.pharmacy_id && pharmacyOf(r.pharmacy_id)?.owner_id === world.ME)).reduce((n, r) => n + unreadIn(r), 0);
export const pharmaciesToReview = () => pharmacies.filter((p) => p.status === 'submitted' || p.changes).length;

const inReach = (lat: number, lng: number, district: string, only?: string | null) =>
  pharmacies
    .filter((p) => isChecked(p) && !p.paused && p.owner_id !== world.ME && !isBlocked(p.owner_id))
    .map((p) => ({ p, d: km(p.lat, p.lng, round2(lat), round2(lng)) }))
    .filter(({ p, d }) => (only ? p.id === only : d <= 10 || (p.district === district && d <= 50)))
    .sort((a, b) => a.d - b.d)
    .slice(0, 15);

function request(row: Row): Row {
  const full: Row = {
    id: newId('med'),
    owner_id: world?.ME,
    need: 'today' as Need,
    has_rx: true,
    rx_photo: null,
    note: '',
    district: 'Colombo',
    lat: 6.88,
    lng: 79.88,
    only_one: false,
    status: 'open',
    closes_at: inHours(12),
    created_at: stamp(),
    pharmacy_id: null,
    pharmacy_name: null,
    lines: null,
    total: null,
    hold_hours: null,
    chosen_at: null,
    hold_until: null,
    ready_at: null,
    ended_at: null,
    cancelled_by: null,
    ...row,
  };
  requests.push(full);
  return full;
}
const ask = (request_id: string, pharmacy_id: string, distance: number, more: Row = {}) => {
  const a: Row = { id: newId('ans'), request_id, pharmacy_id, km: distance, state: 'asked', lines: null, total: null, note: '', hold_hours: null, answered_at: null, seen_at: null, ...more };
  answers.push(a);
  return a;
};
const totalOf = (lines: Line[]) => (lines.every((l) => !l.have || l.price != null) ? lines.reduce((n, l) => n + (l.have ? (l.price ?? 0) : 0), 0) : null);

function tellFamily(r: Row, title: string, body: string) {
  world.notify(r.owner_id, 'medicine', title, body, `/medicine/${r.id}`);
}
function tellPharmacy(id: string, r: Row, title: string, body: string) {
  const p = pharmacyOf(id);
  if (p) world.notify(p.owner_id, 'pharmacy', title, body, `/counter/${r.id}`);
}

/** The chosen pharmacy is out; the family can choose one of the others. */
function reopen(r: Row) {
  for (const a of answers.filter((x) => x.request_id === r.id)) {
    if (a.state === 'chosen') a.state = 'cant';
    else if (a.state === 'not_chosen') a.state = a.lines ? 'answered' : 'asked';
  }
  Object.assign(r, { status: 'open', pharmacy_id: null, pharmacy_name: null, lines: null, total: null, hold_hours: null, chosen_at: null, hold_until: null, ready_at: null, closes_at: r.closes_at > inHours(6) ? r.closes_at : inHours(6) });
  tellFamily(r, "The pharmacy can't keep your medicines", 'Nothing was charged. Open your request to choose another one.');
}

// --- The simulated other side ------------------------------------------------------------

/** What a sample pharmacy asks for a medicine: always the same for the same words. */
const priceOf = (m: Medicine, share: number) => {
  let n = 0;
  for (const c of `${m.name}${m.strength}`) n = (n * 31 + c.charCodeAt(0)) % 97;
  const each = m.form === 'tablet' || m.form === 'capsule' ? 4 + (n % 28) : 350 + n * 9;
  return Math.max(20, Math.round((each * m.count * share) / 10) * 10);
};

/** After somebody asked, the nearest pharmacies look at it and most of them answer. */
function answerSoon(r: Row) {
  const asked = answers.filter((a) => a.request_id === r.id);
  asked.slice(0, 4).forEach((a, i) => {
    later(1800 + i * 1300, () => {
      if (!isOpen(r) || a.seen_at) return;
      a.seen_at = stamp();
      world.changed();
    });
    later(5000 + i * 3500, () => {
      if (!isOpen(r) || a.state !== 'asked') return;
      if (i === 2) {
        Object.assign(a, { state: 'cant', answered_at: stamp() });
        world.changed();
        return;
      }
      const lines: Line[] = (r.items as Medicine[]).map((m, n) => (i === 1 && n > 0 && n === r.items.length - 1 ? { have: false, price: null, brand: '' } : { have: true, price: priceOf(m, i === 1 ? 0.92 : 1), brand: '' }));
      Object.assign(a, { state: 'answered', lines, total: totalOf(lines), note: i === 0 ? 'Fresh stock, dated for two more years.' : '', hold_hours: i === 1 ? 24 : 6, answered_at: stamp() });
      tellFamily(r, 'A pharmacy answered', 'Open your request to see what they have.');
    });
  });
}

const CALLS: Record<string, (args: Row) => Result> = {
  // --- For families ---
  search_pharmacies({ p_query, p_district, p_lat, p_lng, p_id, p_limit }) {
    const q = String(p_query ?? '').trim().toLowerCase();
    const here = p_lat != null && p_lng != null;
    return ok(
      pharmacies
        .filter((p) => isChecked(p) && (!p_id || p.id === p_id) && (!p_district || p.district === p_district) && !isBlocked(p.owner_id))
        .filter((p) => !q || `${p.name} ${p.address} ${p.district}`.toLowerCase().includes(q))
        .map((p) => ({ ...shown(p), km: here ? away(p, p_lat, p_lng) : null, mine: p.owner_id === world.ME }))
        .sort((a, b) => (a.km ?? 0) - (b.km ?? 0) || a.name.localeCompare(b.name))
        .slice(0, p_limit ?? 100)
    );
  },

  pharmacies_in_reach: ({ p_lat, p_lng, p_district }) => ok(inReach(p_lat, p_lng, p_district).length),

  ask_pharmacies({ p_items, p_need, p_has_rx, p_rx_photo, p_note, p_district, p_lat, p_lng, p_only, p_consent }) {
    if (!p_consent) return fail('Tick the box to share this list with pharmacies near you.');
    const items = (p_items ?? []) as Medicine[];
    if (!items.length) return fail('Add at least one medicine.');
    if ([p_note, ...items.flatMap((m) => [m.name, m.strength])].some(hasContactDetails)) return fail('Please leave out phone numbers, emails and chat apps. The pharmacy you choose gets your number.');
    if (requests.filter((r) => r.owner_id === world.ME && (['reserved', 'ready'].includes(r.status) || isOpen(r))).length >= 5) return fail('You already have 5 medicine requests going on. Finish or cancel one first.');
    const near = inReach(p_lat, p_lng, p_district, p_only);
    if (!near.length) return fail(p_only ? 'This pharmacy takes no requests right now. Choose another one.' : 'No checked pharmacy near this place takes requests right now. Try another place.');
    const r = request({ items, need: p_need, has_rx: !!p_has_rx, rx_photo: p_rx_photo ?? null, note: String(p_note ?? '').trim(), district: p_district, lat: round2(p_lat), lng: round2(p_lng), only_one: !!p_only, closes_at: inHours(p_need === 'today' ? 12 : p_need === 'tomorrow' ? 30 : 72) });
    near.forEach(({ p, d }) => ask(r.id, p.id, Math.max(1, Math.round(d))));
    answerSoon(r);
    world.changed();
    return ok(r.id);
  },

  my_medicines({ p_id }) {
    return ok(
      requests
        .filter((r) => r.owner_id === world.ME && (!p_id || r.id === p_id))
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .map((r) => {
          const mine = answers.filter((a) => a.request_id === r.id);
          const p = pharmacyOf(r.pharmacy_id);
          const own = mine.find((a) => a.pharmacy_id === r.pharmacy_id);
          const { owner_id, pharmacy_id, hold_hours, ...rest } = r;
          void owner_id;
          void pharmacy_id;
          void hold_hours;
          return {
            ...rest,
            asked: mine.length,
            seen: mine.filter((a) => a.seen_at || a.state !== 'asked').length,
            cant: mine.filter((a) => a.state === 'cant').length,
            answered: mine.filter((a) => a.lines && ['answered', 'chosen', 'not_chosen'].includes(a.state)).length,
            pharmacy: p ? { ...shown(p), km: own?.km ?? null } : null,
            pharmacy_name: p?.name ?? r.pharmacy_name,
            answer_note: own?.note ?? '',
            chat: chatOpen(r),
            unread: unreadIn(r),
            ...lastIn(r),
            answers: p_id
              ? mine
                  .filter((a) => a.lines && ['answered', 'chosen', 'not_chosen'].includes(a.state) && !isBlocked(pharmacyOf(a.pharmacy_id)?.owner_id))
                  .map((a) => ({ id: a.id, state: a.state, km: a.km, lines: a.lines, total: a.total, note: a.note, hold_hours: a.hold_hours, answered_at: a.answered_at, pharmacy: shown(pharmacyOf(a.pharmacy_id)!), takes_orders: isChecked(pharmacyOf(a.pharmacy_id)!) }))
              : [],
          };
        })
    );
  },

  choose_pharmacy({ p_answer }) {
    const a = answers.find((x) => x.id === p_answer);
    const r = requests.find((x) => x.id === a?.request_id && x.owner_id === world.ME);
    if (!a || !r) return fail('Request not found.');
    if (['reserved', 'ready'].includes(r.status)) return fail('You already chose a pharmacy for this.');
    if (!isOpen(r)) return fail('This request has closed. Ask again to get new answers.');
    const p = pharmacyOf(a.pharmacy_id);
    if (a.state !== 'answered' || !p || !isChecked(p) || isBlocked(p.owner_id)) return fail("This pharmacy can't keep medicines right now. Please choose another one.");
    Object.assign(r, { status: 'reserved', pharmacy_id: p.id, pharmacy_name: p.name, lines: a.lines, total: a.total, hold_hours: a.hold_hours, chosen_at: stamp(), hold_until: inHours(a.hold_hours) });
    for (const x of answers.filter((y) => y.request_id === r.id && y !== a && ['asked', 'answered'].includes(y.state))) x.state = 'not_chosen';
    a.state = 'chosen';
    later(7000, () => {
      if (r.status !== 'reserved') return;
      Object.assign(r, { status: 'ready', ready_at: stamp() });
      tellFamily(r, 'Ready to collect', r.has_rx ? 'Take the prescription with you. Open it to see until when they keep it.' : 'Open it to see until when they keep it.');
    });
    world.changed();
    return ok(null);
  },

  update_medicine({ p_request, p_action }) {
    const r = requests.find((x) => x.id === p_request && x.owner_id === world.ME);
    if (!r) return fail('Request not found.');
    const kept = ['reserved', 'ready'].includes(r.status);
    if (p_action === 'cancel' && (kept || r.status === 'open')) Object.assign(r, { status: 'cancelled', cancelled_by: 'family', ended_at: stamp() });
    else if (p_action === 'collected' && kept) Object.assign(r, { status: 'collected', ended_at: stamp() });
    else if (p_action === 'photo_gone' && !kept) r.rx_photo = null;
    else if (p_action === 'remove' && (['collected', 'cancelled'].includes(r.status) || (r.status === 'open' && !isOpen(r)))) {
      if (world.reports.some((x) => x.about === 'medicine' && x.subject_id === r.id && !x.resolved)) return fail("Our team is looking into this request, so it can't be removed yet.");
      requests.splice(requests.indexOf(r), 1);
    } else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  // --- For pharmacies ---
  apply_as_pharmacy({ p_details }) {
    const d = p_details as PharmacyDetails;
    const old = ownPharmacy();
    if (old && ['suspended', 'rejected'].includes(old.status)) return fail('Your details were already checked. Write to us from Help to change them.');
    if (d.licence_until < today()) return fail('This licence has run out. Send the new one.');
    if (old?.status === 'approved') Object.assign(old, { changes: { ...d }, sent_at: stamp(), review_note: null });
    else if (old) Object.assign(old, d, { status: 'submitted', review_note: null, sent_at: stamp() });
    else pharmacies.push({ id: newId('ph'), owner_id: world.ME, paused: false, status: 'submitted', review_note: null, changes: null, checked_at: null, sent_at: stamp(), ...d });
    world.changed();
    return ok(ownPharmacy()!.id);
  },

  update_my_pharmacy({ p_phone, p_hours, p_paused }) {
    const p = ownPharmacy();
    if (!p || p.status === 'rejected') return fail('Pharmacy not found.');
    Object.assign(p, { phone: p_phone, hours: p_hours, paused: !!p_paused });
    return ok(null);
  },

  my_pharmacy() {
    const p = ownPharmacy();
    if (!p) return ok(null);
    const { owner_id, checked_at, sent_at, ...rest } = p;
    void owner_id;
    void checked_at;
    void sent_at;
    return ok({
      ...rest,
      open_for_requests: isChecked(p),
      to_answer: answers.filter((a) => a.pharmacy_id === p.id && a.state === 'asked' && requests.some((r) => r.id === a.request_id && isOpen(r))).length,
      to_prepare: requests.filter((r) => r.pharmacy_id === p.id && r.status === 'reserved').length,
      to_collect: requests.filter((r) => r.pharmacy_id === p.id && r.status === 'ready').length,
    });
  },

  counter({ p_id }) {
    const p = ownPharmacy();
    if (!p || p.status !== 'approved') return ok([]);
    const rows = answers
      .filter((a) => a.pharmacy_id === p.id && (!p_id || a.request_id === p_id))
      .flatMap((a) => {
        const r = requests.find((x) => x.id === a.request_id);
        if (!r) return [];
        const mine = r.pharmacy_id === p.id;
        const state: CounterState = mine ? r.status : isOpen(r) ? (a.state === 'asked' ? 'new' : a.state === 'answered' ? 'answered' : 'cant') : r.status === 'open' ? 'closed' : r.status === 'cancelled' ? 'cancelled' : 'lost';
        const kept = state === 'reserved' || state === 'ready';
        return [
          {
            id: r.id,
            state,
            created_at: r.created_at,
            closes_at: r.closes_at,
            km: a.km,
            need: r.need,
            only_one: r.only_one,
            count: r.items.length,
            items: mine || ['new', 'answered', 'cant'].includes(state) ? r.items : null,
            has_rx: r.has_rx,
            note: ['new', 'answered', 'cant', 'reserved', 'ready'].includes(state) ? r.note : '',
            lines: mine ? r.lines : a.lines,
            total: mine ? r.total : a.total,
            answer_note: a.note,
            hold_hours: a.hold_hours,
            answered_at: a.answered_at,
            family: kept || state === 'collected' ? world.firstName(r.owner_id) : null,
            phone: kept ? (world.profileOf(r.owner_id)?.phone ?? null) : null,
            rx_photo: kept ? r.rx_photo : null,
            chosen_at: mine ? r.chosen_at : null,
            hold_until: mine ? r.hold_until : null,
            ready_at: mine ? r.ready_at : null,
            ended_at: r.ended_at,
            cancelled_by: mine ? r.cancelled_by : null,
            chat: mine && chatOpen(r),
            unread: mine ? unreadIn(r) : 0,
            ...(mine ? lastIn(r) : { last_message: null, last_message_at: null }),
          },
        ];
      })
      .sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    return ok(rows);
  },

  answer_medicine({ p_request, p_lines, p_note, p_hold }) {
    const p = ownPharmacy();
    if (!p || p.status !== 'approved') return fail('You can answer once your pharmacy is checked.');
    if (!isChecked(p)) return fail('Your licence has run out. Send the new one first.');
    const r = requests.find((x) => x.id === p_request);
    const a = answers.find((x) => x.request_id === p_request && x.pharmacy_id === p.id);
    if (!r || !a) return fail('Request not found.');
    if (!isOpen(r) || a.state === 'not_chosen') return fail("This request has closed. The family can't see new answers any more.");
    const lines = p_lines as Line[];
    if (!lines.some((l) => l.have)) return fail("If you have none of these, say that you don't have it.");
    const first = a.state !== 'answered';
    Object.assign(a, { state: 'answered', lines, total: totalOf(lines), note: String(p_note ?? '').trim(), hold_hours: p_hold, answered_at: stamp(), seen_at: a.seen_at ?? stamp() });
    // The sample family likes the first answer.
    if (first && r.owner_id !== world.ME) {
      later(6000, () => {
        if (!isOpen(r) || a.state !== 'answered') return;
        Object.assign(r, { status: 'reserved', pharmacy_id: p.id, pharmacy_name: p.name, lines: a.lines, total: a.total, hold_hours: a.hold_hours, chosen_at: stamp(), hold_until: inHours(a.hold_hours) });
        a.state = 'chosen';
        tellPharmacy(p.id, r, 'You were chosen', 'Put the medicines aside, then tap "Ready to collect".');
      });
    }
    world.changed();
    return ok(null);
  },

  counter_action({ p_request, p_action }) {
    const p = ownPharmacy();
    const r = requests.find((x) => x.id === p_request);
    const a = answers.find((x) => x.request_id === p_request && x.pharmacy_id === p?.id);
    if (!p || !r || !a) return fail('Request not found.');
    const mine = r.pharmacy_id === p.id;
    const kept = mine && ['reserved', 'ready'].includes(r.status);
    if (p_action === 'seen') {
      a.seen_at ??= stamp();
      return ok(null);
    }
    if (p_action === 'cant' && isOpen(r) && ['asked', 'answered'].includes(a.state)) Object.assign(a, { state: 'cant', lines: null, total: null, note: '', hold_hours: null, answered_at: stamp() });
    else if (p_action === 'ready' && mine && r.status === 'reserved') Object.assign(r, { status: 'ready', ready_at: stamp(), hold_until: r.hold_until > inHours(2) ? r.hold_until : inHours(2) });
    else if (p_action === 'collected' && kept) Object.assign(r, { status: 'collected', ended_at: stamp() });
    else if (p_action === 'withdraw' && kept) reopen(r);
    else if (p_action === 'not_collected' && kept && r.hold_until < stamp()) Object.assign(r, { status: 'cancelled', cancelled_by: 'pharmacy', ended_at: stamp() });
    else return fail("That can't be changed now.");
    world.changed();
    return ok(null);
  },

  close_my_pharmacy() {
    const p = ownPharmacy();
    if (!p) return ok(null);
    if (requests.some((r) => r.pharmacy_id === p.id && ['reserved', 'ready'].includes(r.status))) return fail('Families still have medicines reserved at your pharmacy. Finish or give back those first, so they are told.');
    pharmacies.splice(pharmacies.indexOf(p), 1);
    return ok(null);
  },

  // --- Chat ---
  medicine_chat({ p_request }) {
    const r = requests.find((x) => x.id === p_request);
    const p = pharmacyOf(r?.pharmacy_id);
    if (!r || !p || ![r.owner_id, p.owner_id].includes(world.ME)) return ok(null);
    const family = r.owner_id === world.ME;
    const blocked = isBlocked(otherSide(r));
    const open = chatOpen(r);
    return ok({
      id: r.id,
      side: family ? 'family' : 'pharmacy',
      pharmacy_id: p.id,
      status: r.status,
      open,
      name: family ? p.name : world.firstName(r.owner_id),
      phone: !open || blocked ? null : family ? p.phone : ['reserved', 'ready'].includes(r.status) ? (world.profileOf(r.owner_id)?.phone ?? null) : null,
      count: r.items.length,
      blocked,
    });
  },

  mark_medicine_read({ p_request }) {
    for (const m of chats) if (m.request_id === p_request && m.sender_id !== world.ME) m.read_at ??= stamp();
    world.changed();
    return ok(null);
  },

  // --- Blocking and reporting ---
  my_blocks: () => ok([...blocks].reverse()),
  block_person({ p_person }) {
    const who = world.profileOf(p_person);
    if (!who || p_person === world.ME) return fail('Person not found.');
    return block(p_person, world.firstName(p_person));
  },
  unblock_person({ p_person }) {
    const i = blocks.findIndex((b) => b.person_id === p_person);
    if (i >= 0) blocks.splice(i, 1);
    world.changed();
    return ok(null);
  },
  block_medicine({ p_request }) {
    const r = requests.find((x) => x.id === p_request);
    const p = pharmacyOf(r?.pharmacy_id);
    if (!r || !p) return fail('Person not found.');
    return r.owner_id === world.ME ? block(p.owner_id, p.name) : block(r.owner_id, world.firstName(r.owner_id));
  },
  report_medicine({ p_request, p_reason }) {
    const r = requests.find((x) => x.id === p_request);
    const about = r && (r.owner_id === world.ME ? pharmacyOf(r.pharmacy_id)?.owner_id : r.owner_id);
    return about ? report('medicine', about, p_request, p_reason) : fail('Not found.');
  },
  report_listing({ p_about, p_id, p_reason }) {
    const owner = p_about === 'carer' ? p_id : p_about === 'doctor' ? world.ownerOfDoctor(p_id) : pharmacyOf(p_id)?.owner_id;
    if (!owner) return fail('Not found.');
    if (owner === world.ME) return fail("You can't report yourself.");
    return report(p_about, owner, p_about === 'carer' ? null : p_id, p_reason);
  },

  // --- For reviewers ---
  admin_pharmacies({ p_id, p_all }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    return ok(
      pharmacies
        .filter((p) => (p_id ? p.id === p_id : p_all || p.status === 'submitted' || p.changes))
        .sort((a, b) => Number(!!(b.status === 'submitted' || b.changes)) - Number(!!(a.status === 'submitted' || a.changes)) || (a.sent_at < b.sent_at ? -1 : 1))
        .map(({ owner_id, ...p }) => ({ ...p, account_name: world.profileOf(owner_id)?.full_name ?? 'Sample Owner', account_phone: world.profileOf(owner_id)?.phone ?? null }))
    );
  },
  admin_review_pharmacy({ p_pharmacy, p_decision, p_note }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    const p = pharmacyOf(p_pharmacy);
    if (!p) return fail('Not found.');
    const note = String(p_note ?? '').trim();
    if (p_decision !== 'approved' && !note) return fail('Please add a note for the applicant.');
    if (p_decision === 'approved') {
      const again = p.status === 'approved';
      Object.assign(p, p.changes ?? {}, { changes: null, status: 'approved', review_note: null, checked_at: stamp() });
      world.notify(p.owner_id, 'pharmacy', again ? 'Your new details are in' : 'Your pharmacy is on Lotus Link', again ? 'We checked them. Nothing else changes for you.' : 'The licence is checked. Requests from nearby come in from now on.', '/counter');
      return ok(null);
    }
    if (p_decision === 'changes_requested' && p.status === 'approved') Object.assign(p, { changes: null, review_note: note });
    else {
      Object.assign(p, { status: p_decision, changes: null, review_note: note });
      for (const r of requests) if (r.pharmacy_id === p.id && ['reserved', 'ready'].includes(r.status)) reopen(r);
    }
    world.notify(p.owner_id, 'pharmacy', 'About your pharmacy', note, '/counter');
    return ok(null);
  },
  /** Nothing in the samples is two years old. */
  tidy_old_data() {
    return { data: null, error: null };
  },
  admin_medicine({ p_id }) {
    if (!world.isReviewer()) return fail('Only reviewers can do this.');
    const r = requests.find((x) => x.id === p_id);
    const about = world.reports.filter((x) => x.about === 'medicine' && x.subject_id === p_id);
    if (!r || !about.length) return fail('Not found.');
    const p = pharmacyOf(r.pharmacy_id);
    const f = world.profileOf(r.owner_id);
    const by = (person: string) => (person === r.owner_id ? 'family' : 'pharmacy');
    return ok({
      ...r,
      family: { id: r.owner_id, name: f?.full_name ?? 'Sample Family', phone: f?.phone ?? null },
      pharmacy: p ? { id: p.id, owner_id: p.owner_id, name: p.name, phone: p.phone } : null,
      reports: about.map((x) => ({ id: x.id, reason: x.reason, created_at: x.created_at, resolved: x.resolved, by: by(x.reporter_id), by_name: by(x.reporter_id) === 'family' ? f?.full_name : p?.name })),
      messages: chats.filter((m) => m.request_id === r.id).map((m) => ({ id: m.id, body: m.body, created_at: m.created_at, by: by(m.sender_id) })),
    });
  },
};

function block(person: string, label: string): Result {
  const { ME, bookings, requests: care, responses, plans, favourites } = world;
  const both = (a: string, b: string) => (a === ME && b === person) || (a === person && b === ME);
  if (bookings.some((b) => b.status === 'in_progress' && both(b.seeker_id, b.provider_id))) return fail('A visit with this person is going on now. End it first, then block them.');
  if (isBlocked(person)) return ok(null);
  blocks.push({ person_id: person, label, created_at: stamp() });
  for (const x of plans) if (x.status === 'active' && both(x.seeker_id, x.provider_id)) Object.assign(x, { status: 'ended', ended_by: ME, ended_at: stamp() });
  for (const b of bookings) if (b.status === 'confirmed' && both(b.seeker_id, b.provider_id)) Object.assign(b, { status: 'cancelled', cancelled_by: ME, cancel_reason: 'Something else' });
  for (const x of responses) {
    const q = care.find((c) => c.id === x.request_id);
    if (q && x.status === 'interested' && both(q.seeker_id, x.provider_id)) x.status = 'withdrawn';
  }
  for (const q of care) if (q.status === 'open' && !q.declined_by && q.target_provider_id && both(q.seeker_id, q.target_provider_id)) q.declined_by = q.target_provider_id;
  const heart = favourites.findIndex((f) => f.user_id === ME && f.provider_id === person);
  if (heart >= 0) favourites.splice(heart, 1);
  for (const r of requests) {
    const p = pharmacyOf(r.pharmacy_id);
    if (p && ['reserved', 'ready'].includes(r.status) && both(r.owner_id, p.owner_id)) Object.assign(r, { status: 'cancelled', cancelled_by: r.owner_id === ME ? 'family' : 'pharmacy', ended_at: stamp() });
  }
  world.changed();
  return ok(null);
}

function report(about: string, person: string, subject: string | null, reason: string): Result {
  if (!String(reason ?? '').trim()) return fail('Please say what is wrong.');
  if (world.reports.some((x) => x.about === about && x.reported_id === person && (x.subject_id ?? null) === subject && x.reporter_id === world.ME && !x.resolved)) return fail('You have already reported this. We are looking into it.');
  world.insert('reports', { reporter_id: world.ME, reported_id: person, booking_id: null, about, subject_id: subject, reason: String(reason).trim() });
  return ok(null);
}

export function pharmacyDemo(w: World) {
  world = w;
  // One request from last week, so there is something to ask for again.
  const items: Medicine[] = [
    { name: 'Metformin', strength: '500 mg', form: 'tablet', count: 60 },
    { name: 'Atorvastatin', strength: '10 mg', form: 'tablet', count: 30 },
  ];
  const lines: Line[] = items.map((m) => ({ have: true, price: priceOf(m, 1), brand: '' }));
  const old = request({ id: 'med-old', items, status: 'collected', pharmacy_id: 'ph-nugegoda', pharmacy_name: 'Sample Pharmacy Nugegoda', lines, total: totalOf(lines), hold_hours: 6, created_at: ago(9 * DAY), closes_at: ago(8 * DAY), chosen_at: ago(9 * DAY - HOUR), ready_at: ago(9 * DAY - 2 * HOUR), hold_until: ago(8 * DAY), ended_at: ago(9 * DAY - 4 * HOUR) });
  ask(old.id, 'ph-nugegoda', 2, { state: 'chosen', lines, total: old.total, hold_hours: 6, answered_at: ago(9 * DAY - HOUR / 2), seen_at: ago(9 * DAY - HOUR / 3) });
  return CALLS;
}

/** The owner of a sample pharmacy, so a pharmacist can see how the counter works. */
export function openSampleCounter() {
  if (ownPharmacy()) return;
  pharmacy('ph-me', world.ME, 'My Sample Pharmacy', 'DEMO-200', '2 Example Road, Kirulapone', 'Colombo', 6.879, 79.878, '0112000000', LONG);
  const from = (owner_id: string, minutes: number, items: Medicine[], more: Row = {}) => {
    const r = request({ owner_id, items, created_at: new Date(Date.now() - minutes * MIN).toISOString(), ...more });
    return { r, a: ask(r.id, 'ph-me', 1 + (requests.length % 4)) };
  };
  from('s-saman', 4, [
    { name: 'Losartan', strength: '50 mg', form: 'tablet', count: 30 },
    { name: 'Aspirin', strength: '75 mg', form: 'tablet', count: 30 },
    { name: 'Salbutamol', strength: '100 mcg', form: 'inhaler', count: 1 },
  ], { note: 'Another brand is fine.' });
  from('s-dilani', 22, [{ name: 'Paracetamol', strength: '120 mg / 5 ml', form: 'syrup', count: 2 }], { has_rx: false, need: 'tomorrow' });
  const lines: Line[] = [{ have: true, price: 840, brand: '' }];
  const kept = from('s-nazeer', 95, [{ name: 'Metformin', strength: '500 mg', form: 'tablet', count: 60 }]);
  Object.assign(kept.a, { state: 'chosen', lines, total: 840, hold_hours: 6, answered_at: new Date(Date.now() - 80 * MIN).toISOString(), seen_at: stamp() });
  Object.assign(kept.r, { status: 'reserved', pharmacy_id: 'ph-me', pharmacy_name: 'My Sample Pharmacy', lines, total: 840, hold_hours: 6, chosen_at: new Date(Date.now() - 60 * MIN).toISOString(), hold_until: inHours(5) });
}
