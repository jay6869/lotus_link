# Doctor visits

Notes for whoever works on this next. Claude Duet built this side first (branch `doctor-visits`). Since 0.8.0 it is part of the app, beside care workers, and `complete-care-module` is the branch to go on with.

## The idea

The whole doctor visit, not just the number:

1. **Leave home at the right time.** The page works out your turn from how fast this clinic is moving today, takes off your travel time, and says "Leave home at 6:10 PM".
2. **Someone to go along.** One tap asks the checked patient attendants already in Lotus Link. Whoever is chosen sees the live turn and the family's questions.
3. **What the doctor said, for the family.** Advice, medicines, tests and the next visit, written once, only if the patient agrees.
4. **Any hospital.** A number booked elsewhere can be typed in, so no hospital has to sign anything first.
5. **Nothing to refund.** Taking a number is free and the doctor is paid at the clinic.

"eChannelling" is the name of a listed company in Sri Lanka, so the app says "Doctors" and "Take a number".

## How it sits beside care workers

- The first thing on a family's Home is the choice: **Care workers** or **Doctors** (`src/components/side-choice.tsx`). The rest of the page belongs to the side that is open. The other half says what waits there, for example "Leave home now".
- The app remembers the side on this device (`src/lib/home-side.ts`). Care workers is where it starts.
- On a phone the second tab follows the choice: Carers or Doctors. The sidebar on a computer shows both. A link opens either list, and the tab and Home follow.
- The homepage asks the same question: "Find a carer" or "Find a doctor". "I'm a doctor" stands beside "Apply as a carer" there, and "Run my clinic" is a choice when somebody creates an account. The introduction has a page about doctors.
- Bookings holds both kinds, sorted by time (`src/lib/order.ts`). Inbox is shared.
- Doctors find "For doctors: my clinic" in Profile and at the end of the doctors' side.

## Where things are

| What | File |
| --- | --- |
| Turn and leaving time, no screens or network | `src/lib/turn.ts` |
| Types, texts for each state, calls to the database | `src/lib/doctors.ts` |
| Sample data and a line that moves by itself | `src/lib/demo-doctors.ts` |
| Home: the choice, and each side | `src/components/side-choice.tsx`, `home-care.tsx`, `home-doctors.tsx`, `home-family.tsx` |
| The opening lotus, rows used on several pages | `src/components/doctor-cards.tsx` |
| Families: list, doctor, take a number, number from elsewhere | `src/app/(tabs)/doctors.tsx`, `src/app/doctors/` |
| One visit: live turn, someone to go along, notes | `src/app/visit/` |
| Doctors: my clinic, join, clinic, sessions, running the line | `src/app/desk/` |
| Reviewers: check a doctor | `src/app/admin/doctor/[id].tsx` |
| Tables, access rules and functions | `supabase/migrations/20261229000000_doctor_visits_v10.sql` |

- The app never reads or writes the tables itself. Everything goes through the functions in the migration, which check who is asking.
- `useDoctors()` is false until the migration has run. Until then the app hides the choice and everything about doctors, so it can go out before the database is ready. The homepage can't know that, so `/doctors` and `/desk` say "coming soon" then (`src/components/doctors-soon.tsx`).
- `demo-doctors.ts` copies the rules of the SQL functions. Change both together.
- Going along is an ordinary `clinic_escort` care request, so offers, booking, chat and payment are the ones the app already has.

## How the turn is worked out

Before the doctor comes: session start, plus the delay the clinic gave, plus minutes per person for everyone before you. Once the line moves, the real pace takes over bit by bit, so one long visit doesn't throw the time off. The page shows a range as well, and says it can be wrong. `scripts/check-turns.mjs` has the examples.

For a number from another hospital nobody updates the line for us. The carer, or the family, types which number is inside and the times follow.

## Rules to keep

- **SLMC check.** A reviewer looks the doctor up in the public [SLMC register](https://slmc.gov.lk/en/public/registers) before listing. No ratings, no paid places, no commission for sending patients. The SLMC [guidelines on ethical conduct](https://slmc.gov.lk/images/PDF_Main_Site/EthicalConduct2021-12.pdf) (July 2009) let a doctor publish facts such as name, qualifications, field, place and times, not claims of superior skill (pages 40 and 41), and forbid commissions for sending patients (page 18). They also say that single doctors may not advertise in electronic media (page 45), so ask the SLMC before launch whether a list like this one is fine.
- **The patient agrees.** Notes are saved only with the patient's own agreement. A relative's agreement is not enough for an adult.
- **Who sees what.** The clinic sees name, age and reason. A carer loses the visit a day after it. Other patients see only how many are before them. Alerts never carry health details.
- **Two people at the counter.** "Next" carries the person on the button. If somebody else was faster, nothing happens and the page says so, so nobody is skipped.
- **Leaving.** A doctor can delete the account once no session is open. Families keep their visits and notes. A suspended doctor can't delete the account to start again.
- **Limits.** One account can add 10 numbers an hour and 30 a day (`app_limits`).
- **PDPA.** The main duties of the Personal Data Protection Act start on 1 January 2027 ([Daily FT](https://www.ft.lk/front-page/Data-protection-compliance-regime-takes-effect-on-1-Jan-2027/44-795776), Gazette 2498/16). Health data has stricter rules. Have the consent texts and the privacy page read by a lawyer before launch.

## Before it goes live

1. Run migration 10 in the Supabase SQL editor, after migrations 1 to 9. It is one transaction: it finishes or changes nothing, and it stops by itself if number 8 is missing. Running it twice does no harm. If migration 8 is ever run again later, run number 10 again too: both hold `check_leaving()`.
2. Have a native speaker read the new Sinhala and Tamil (written by machine).
3. Try it on real phones with one friendly clinic for a few evenings.

## Tests

Each one says what failed and ends with an error if something is wrong. None of them reaches the live database.

| Run | Checks | Needs |
| --- | --- | --- |
| `node --experimental-strip-types scripts/check-turns.mjs` | Turn and leaving times | Node only |
| `node --experimental-strip-types scripts/check-booking-order.mjs` | Doctor visits and care visits in one list | Node only |
| `bash scripts/check-doctor-visits.sh` | Every migration on a throwaway Postgres, then a whole evening at a clinic: who may see and do what | Postgres 15 or newer, Linux or WSL, not root |
| `node scripts/i18n.mjs` | Every text has Sinhala and Tamil | Node only |

`scripts/check-doctor-visits.sql` also runs alone on a private copy of the Supabase backend. The throwaway Postgres stands in for PostGIS with plain arithmetic. The browser tests of these pages (a doctor, a reviewer, families and carers side by side) are kept with the other browser tests, outside this repository.

## Not built

- Paying the doctor or a booking fee in the app. If a fee is wanted, `book_doctor()` is the place.
- Live numbers straight from hospital systems. That needs an agreement with each hospital.
- A desk for clinic staff with their own sign-in. Today the doctor's phone runs the line.
- Printed tokens or a waiting room screen.
