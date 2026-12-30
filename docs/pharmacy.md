# Pharmacies

Notes for whoever works on this next. Built in 0.9.0, beside care workers and doctors.

## The idea

A family writes its list once. The checked pharmacies nearby say what they have, what it costs and how long they keep it. The family chooses one, that pharmacy puts the medicines aside, and somebody collects and pays at the counter.

There is no stock to keep up to date and no price list, because the answers are messages. A pharmacy needs a phone and two minutes, no new till system. It is also what the law allows (see "Rules to keep").

## How a request goes

1. **The list.** Up to 10 medicines with strength, kind and number, whether there is a prescription, a photo of it if wanted, and when they are needed. "Ask for the same again" fills it from an earlier one.
2. **Who gets it.** The 15 nearest checked pharmacies within 10 km, or in the same district within 50 km. Or one the family picked from the list.
3. **The answers.** For each medicine: have it or not, price, brand. And how long they keep it: 2, 6, 24 or 48 hours. Pharmacies can answer for 24 hours.
4. **Choosing.** The chosen pharmacy sees the first name, the phone number and the photo, and both can chat. The others are told that another one was chosen.
5. **Ready, collected.** The pharmacy says "Ready to collect". The family says "I have the medicines", or the pharmacy says that they were collected. After that the photo is deleted.

If the pharmacy can't keep them after all, or the time runs out, the family can choose another answer.

## Who sees what

| | The pharmacies that were asked | The chosen one | Reviewers, only after a report |
| --- | --- | --- | --- |
| List, note, when | yes | yes | yes |
| Distance, to about a kilometre | yes | yes | the district |
| First name | no | yes | the name |
| Phone number | no | until the medicines are collected | yes |
| Photo of the prescription | no | until the medicines are collected | never |
| Chat | no | until a week after that | yes |

Alerts never name a person, a medicine or a pharmacy. A blocked person and a pharmacy never meet again (`blocked_people`).

## Where things are

| What | File |
| --- | --- |
| Types, texts for each state, calls to the database | `src/lib/pharmacy.ts` |
| Sample data, with pharmacies that answer by themselves | `src/lib/demo-pharmacy.ts` |
| Home: the third choice | `src/components/side-choice.tsx`, `home-pharmacy.tsx` |
| Cards, rows, opening hours, chat | `src/components/pharmacy-cards.tsx`, `hours.tsx`, `chat.tsx` |
| Families: list, one pharmacy, ask, one request, chat | `src/app/(tabs)/pharmacies.tsx`, `src/app/pharmacies/`, `src/app/medicine/` |
| Pharmacies: my counter, join, hours, one request | `src/app/counter/` |
| Reviewers: check a pharmacy, a reported request | `src/app/admin/pharmacy/[id].tsx`, `src/app/admin/medicine/[id].tsx` |
| Blocking and reporting, for every side | `src/lib/safety.ts`, `src/components/safety.tsx`, `src/app/blocked.tsx` |
| Tables, access rules and functions | `supabase/migrations/20261230000000_safety_v11.sql`, `20261230120000_pharmacy_v12.sql` |

- The app never reads or writes the tables itself, except the chat, which arrives live. Everything else goes through the functions in the migration, which check who is asking.
- `usePharmacies()` is false until the migration has run. Until then the app hides everything about pharmacies, and `/pharmacies`, `/medicine/new` and `/counter` say "coming soon" (`src/components/pharmacies-soon.tsx`), because the homepage links there.
- `demo-pharmacy.ts` copies the rules of the SQL functions. Change both together.
- Limits: 6 requests an hour and 15 a day for one account, 5 going on at the same time (`app_limits`, `ask_pharmacies()`).

## Rules to keep

Not legal advice. Have a lawyer read this part before launch.

- **No advertising of medicines.** Section 55 of the [NMRA Act, No. 5 of 2015](https://www.nmra.gov.lk/) allows none without approval, and a public notice about price or availability counts. So nothing public names a medicine, a price or who has what: not the homepage, not the page of a pharmacy, not an alert, not the store listing. Prices are seen by the one family that asked.
- **Nothing is sold here.** Lotus Link takes no order and no money for medicines. The words are "ask", "put aside" and "collect", never "buy" or "order". A sale happens at the counter, between the pharmacist and the person with the paper.
- **The paper counts.** The photo only helps the pharmacist to read the names. Every screen says that the pharmacy has to see the prescription.
- **Only licensed pharmacies.** A reviewer compares the licence with the [list of the NMRA](https://www.nmra.gov.lk/pages/pharmacy) and the pharmacist with the [SLMC register](https://slmc.gov.lk/en/practitioners/pharmacists). A pharmacy leaves the list by itself on the day its licence runs out, and comes back when a reviewer has seen the new one.
- **Strictly controlled medicines are refused.** The words are in the table `refused_words`, so the list can change without a new app. A doctor or pharmacist should go through it before launch.
- **No delivery by pharmacies.** The NMRA was still working on a [guideline for home delivery](https://www.nmra.gov.lk/announcements/draft-guideline-for-the-establishment-of-home-delivery-service-for-supply-of-therapeutic-goods-by-licensed-retail-pharmacies) in 2025. A helper from Lotus Link who collects for the family is an errand, not a pharmacy that delivers.
- **No ratings, no paid places.** As with doctors.
- **Health data.** The list is health data, so the family agrees before it goes out, for this one list. Everything goes 2 years after the end (`tidy_old_data()`), the photo at once.

## Before it goes live

1. Run migrations 11 and 12 in the Supabase SQL editor, after 1 to 10. Each is one transaction: it finishes or changes nothing. Running them twice does no harm. If 8 or 10 is ever run again later, run 11 and 12 again too: they hold newer versions of the same functions.
2. Ask the NMRA in writing whether answering a family's question about price and availability in private is fine.
3. Have a native speaker read the Sinhala and Tamil, and a doctor or pharmacist the refused words.
4. Start with a handful of pharmacies in one town. A request that nobody answers is worse than none.

## Tests

`node scripts/i18n.mjs` finds missing Sinhala and Tamil. `node scripts/check-no-demo.mjs` finds sample data that a real build would need. The tests of the database rules (109 checks) and the browser tests (a family, a pharmacy and a reviewer side by side) are kept with the other ones, outside this repository.

## Not built

- Live stock. It needs a link to each till system, and a public list of it would be advertising.
- Paying in the app, delivery by the pharmacy, insurance.
- Several people at one pharmacy with their own sign-in. Today one account runs the counter.
- The suppliers' side of the first plan (pharmacies asking wholesalers).
