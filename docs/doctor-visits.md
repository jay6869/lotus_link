# Doctor visits

Notes for whoever works on this next. The code is on the branch `doctor-visits`, on top of 0.7.0 (`complete-care-module`). It has never run against the live database.

## The idea

The whole doctor visit, not just the number:

1. **Leave home at the right time.** The page works out your turn from how fast this clinic is moving today, takes off your travel time, and says "Leave home at 6:10 PM".
2. **Someone to go along.** One tap asks the checked patient attendants already in Lotus Link. Whoever is chosen sees the live turn and the family's questions.
3. **What the doctor said, for the family.** Advice, medicines, tests and the next visit, written once, only if the patient agrees.
4. **Any hospital.** A number booked elsewhere can be typed in, so no hospital has to sign anything first.
5. **Nothing to refund.** Taking a number is free and the doctor is paid at the clinic.

## Where things are

| What | File |
| --- | --- |
| Turn and leaving time, no screens or network | `src/lib/turns.ts` |
| Types, texts for each state, calls to the database | `src/lib/doctors.ts` |
| Sample data and a line that moves by itself | `src/lib/demo-doctors.ts` |
| The opening lotus, rows used on several pages | `src/components/doctor-cards.tsx` |
| Families: list, doctor, take a number, number from elsewhere | `src/app/doctors/` |
| One visit: live turn, someone to go along, notes | `src/app/visit/` |
| Doctors: my clinic, join, clinic, sessions, running the line | `src/app/desk/` |
| Reviewers: check a doctor | `src/app/admin/doctor/[id].tsx` |
| Tables, access rules and functions | `supabase/migrations/20261229000000_doctor_visits_v10.sql` |

- The app never writes to the tables itself. Everything goes through the functions in the migration, which check who is asking.
- `useDoctors()` is false until the migration has run, so the app can go out before the database is ready.
- `demo-doctors.ts` copies the rules of the SQL functions. Change both together.
- Going along is an ordinary `clinic_escort` care request, so offers, booking, chat and payment are the ones the app already has.

## How the turn is worked out

Before the doctor comes: session start, plus the delay the clinic gave, plus minutes per person for everyone before you. Once the line moves, the real pace takes over bit by bit, so one long visit doesn't throw the time off. The page shows a range as well, and says it can be wrong. `scripts/check-turns.mjs` has the examples.

For a number from another hospital nobody updates the line for us. The carer, or the family, types which number is inside and the times follow.

## Rules to keep

- **SLMC check.** A reviewer looks the doctor up in the public [SLMC register](https://slmc.gov.lk/en/public/registers) before listing. No ratings, no paid places, no commission for sending patients: SLMC's guidelines (2009 edition) don't allow claims of superior skill or fees for procuring patients.
- **The patient agrees.** Notes are saved only with the patient's own agreement. A relative's agreement is not enough for an adult.
- **Who sees what.** The clinic sees name, age and reason. A carer loses the visit a day after it. Other patients see only how many are before them. Pushes never carry health details.
- **Same safety rules as the rest of the app (0.6.0).** Nobody reviews their own doctor details, one account can add 10 visits an hour and 30 a day, and a suspended doctor cannot delete the account to start again.
- **PDPA.** The main duties of the Personal Data Protection Act start on 1 January 2027 ([Data Protection Authority](https://www.dpa.gov.lk)). Health data has stricter rules. Have the consent texts read by a lawyer before launch.

## Before it goes live

1. Run migration 10 (`20261229000000_doctor_visits_v10.sql`) in the Supabase SQL editor, after migrations 1 to 9. It is one transaction: it finishes or changes nothing, and it stops by itself if number 8 is missing. It adds five tables and replaces one existing function, `check_leaving()`. Run it once; a second run stops at the first table. If migration 8 is ever run again later, `check_leaving()` goes back to the version without doctors: run that one function from migration 10 again.
2. Have a native speaker read the new Sinhala and Tamil (added by machine).
3. Try it on real phones with one friendly clinic for a few evenings.
4. Merge.

## Tests

Each one says what failed and ends with an error if something is wrong. None of them reaches the live database.

| Run | Checks | Needs |
| --- | --- | --- |
| `node --experimental-strip-types scripts/check-turns.mjs` | Turn and leaving times | Node only |
| `bash scripts/check-doctor-visits.sh` | Every migration on a throwaway Postgres, then a whole evening at a clinic: who may see and do what | Postgres 15 or newer, Linux or WSL, not root |
| `node scripts/check-click-through.mjs` | Builds the app with sample data and taps through it: family, taking a number, choosing a carer, cancelling, the carer, the clinic desk, joining as a doctor, the reviewer, then Sinhala and Tamil | `npm install --no-save jsdom` once |
| `node scripts/i18n.mjs` | Every text has Sinhala and Tamil | Node only |

After a build, `node scripts/check-click-through.mjs --built book desk` runs only the named parts on it. The click-through runs in jsdom, which has no layout: it finds broken steps and errors, not things that look wrong. The database check stands in for PostGIS with plain arithmetic.

## Not built

- Paying the doctor or a booking fee in the app. If a fee is wanted, `book_doctor()` is the place.
- Live numbers straight from hospital systems. That needs an agreement with each hospital.
- A desk for clinic staff with their own sign-in. Today the doctor's phone runs the line.
- Printed tokens or a waiting room screen.
