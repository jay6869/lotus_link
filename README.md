# Lotus Link

Android app (Expo SDK 58 + Supabase) for Sri Lanka. This first module is **Lotus Link Care**: families post a care request and get matched with verified care workers, patient attendants and helpers nearby.

Spec: [Lotus Link Care: care workers module spec](https://claude.ai/artifact/UHqR7YVzN38dBpUTz3zQrY)

The pharmacy stock finder is on hold and is not in this code yet.

## What's in the app (version 0.2.0)

**For families**
- Home with quick "Find a care worker / attendant / helper" tiles, upcoming visits, open requests and top-rated carers nearby.
- **Carers** tab: search by name, filter by type, district, gender, language spoken, rating and "available now". Save favourites.
- Carer profile: photo, checks passed (NIC, Grama Niladhari, police), qualifications, services, languages, reviews with a star breakdown, **Request this carer** directly.
- Post a request in 4 short steps (who needs care, where, when, budget). Urgent requests go out as an alert. Offers arrive live; compare and **Choose**.
- Bookings: status timeline, call or chat with the carer, care notes the carer writes during the visit, cancel with a reason, report a problem, rate after the visit, 1990 Suwa Seriya strip on every booking.

**For carers**
- Sign up as a carer and apply in 5 steps: type, profile (NIC fills date of birth and gender), Sri Lankan qualifications (NVQ, nursing diploma, SLMC/SLNC etc.), ID photos and 2 references, then send. Status shows on the home screen.
- Once approved: availability switch, earnings and rating stats, nearby jobs with sort and type filters, send an offer with a message and your rate, withdraw an offer.
- During a booking: Start and Finish visit, add care notes (meals, medicine, vitals, mood), chat with the family, rate the family.

**For everyone**
- Inbox with alerts (new offers, booked, application approved) and messages, unread badges, live updates.
- Account: edit profile and photo, emergency contact, switch between family and carer mode, saved carers, help and safety (1990, 119, 1929), privacy (PDPA summary), delete account.
- Reviewer dashboard (for `is_admin` accounts): stats, application queue with filters, verify or reject each document, approve or reject, warnings when the NIC does not match the date of birth, and the reports queue.

**Not built yet (on purpose):** phone number sign-in with SMS, in-app payments (PayHere), push notifications when the app is closed, live location during a visit, Sinhala and Tamil screens.

## Try it without Supabase (demo mode)

If there is no `.env.local`, the app runs in **demo mode** on fake sample data (`src/lib/demo.ts`). Nothing is saved, and everything resets when the app restarts. The demo also acts out the other side: carers answer your request after a few seconds, families pick you for a job, and chat messages get a reply.

1. `npm install`, then `npx expo start`.
2. Press `w` to open it in your browser, or scan the QR code with **Expo Go** on your phone.
3. On the sign-in screen tap **As a family** or **As a carer** (or sign in with any email and password).
   - **As a family:** open the request for Aachchi and choose someone, request Kumari directly from the Carers tab, chat on the Ruwan booking, rate the finished Fathima booking.
   - **As a carer:** you are Sanduni, an approved care worker. Send an offer on a nearby job, start and finish your confirmed booking, add care notes.
   - **Reviewer:** Account > Reviewer dashboard. Tharindu and Selvi are waiting for review.

As soon as you add `.env.local` with real Supabase settings, the app uses Supabase instead.

## Set up with Supabase (Windows, first time)

1. Install [Node.js LTS](https://nodejs.org) and [Git](https://git-scm.com).
2. Open a terminal in this folder and run `npm install`.
3. Create a free project at [supabase.com](https://supabase.com). Region: Singapore is closest to Sri Lanka.
4. In Supabase, open **SQL Editor** and run the migrations **in order**:
   1. `supabase/migrations/20261209000000_care_module.sql`
   2. `supabase/migrations/20261213000000_care_v2.sql` (chat, alerts, care notes, saved carers, photos, search)

   (Or with the Supabase CLI: `npx supabase link` then `npx supabase db push`.)
5. Copy `.env.example` to `.env.local` and fill in the two values from **Project Settings > API** (Project URL and publishable key).
6. For testing, turn off email confirmation: **Authentication > Sign In / Providers > Email > Confirm email** off.
7. Run `npx expo start` and scan the QR code with Expo Go, or press `w` for the browser.

### Make someone a reviewer

Sign up in the app first, then in the Supabase SQL editor:

```sql
update public.profiles set is_admin = true where id = (select id from auth.users where email = 'doctor@example.com');
```

They will see **Reviewer dashboard** on the Account tab.

## Build an APK to install on a phone

With a free [Expo account](https://expo.dev):

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

It builds in the cloud and gives you a link to download the APK. `.env.local` is not uploaded, so to use real Supabase in that APK, put the same two values in `eas.json` under `build.preview.env` (the publishable key is safe to ship in the app). Left empty, the APK runs in demo mode.

For the Play Store, use `--profile production`. That makes an `.aab` signed with an upload key that EAS keeps for you.

## Checks

```bash
npx tsc --noEmit      # types
npx expo export --platform android   # makes sure the Android bundle builds
```
