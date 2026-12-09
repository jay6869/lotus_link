# Lotus Link

Android app (Expo SDK 58 + Supabase) for Sri Lanka. This first module is **Lotus Link Care**: families post a care request and get matched with verified care workers, patient attendants and helpers nearby.

Spec: [Lotus Link Care: care workers module spec](https://claude.ai/artifact/UHqR7YVzN38dBpUTz3zQrY)

The pharmacy stock finder is on hold and is not in this code yet.

## What's in the Care module

| Area | Screens | Database |
| --- | --- | --- |
| Sign in | `src/app/sign-in.tsx` (email + password for now) | `profiles`, created automatically on sign-up |
| Family side | Find care tab, `request/new`, `request/[id]` (see responders, choose one) | `care_requests`, `request_responders()`, `choose_provider()` |
| Provider sign-up | Work tab, `provider/apply` (5 steps: type, profile, qualifications, ID + references, send) | `providers`, `provider_documents`, `provider_references`, `qualification_types`, `submit_application()` |
| Provider work | Work tab feed, `provider/job/[id]` (I'm interested) | `nearby_requests()`, `respond_to_request()` |
| Bookings | Bookings tab, `booking/[id]` (call, start, finish, cancel, rate, report, 1990) | `bookings`, `update_booking()`, `reviews`, `reports` |
| Reviewer | Account tab > Review provider applications, `admin/[id]` | `admin_review_application()`, document verify / reject |

Matching rules live in `provider_matches_request()` in the migration: approved + available provider, right type, request inside their travel radius (PostGIS), gender / language preference, and minimum qualification (qualified caregiver or registered nurse, from **verified** documents only).

## Try it without Supabase (demo mode)

If there is no `.env.local`, the app runs in **demo mode** on fake sample data (`src/lib/demo.ts`). Nothing is saved, and everything resets when the app reloads.

1. `npm install`, then `npx expo start`.
2. Press `w` to open it in your browser, or scan the QR code with **Expo Go** on your phone.
3. Sign in with any email and password. You are both a family and a reviewer:
   - **Find care:** your request for "Aachchi" already has 2 people interested. Open it and tap **Choose**.
   - **Bookings:** a confirmed hospital attendant booking and a completed helper booking (rate it).
   - **Work:** apply as a provider (any photo works), then **Account → Review provider applications**, verify your own documents and approve yourself. The Work tab then shows nearby requests to respond to.
   - **Review queue:** two other sample applications (Tharindu, Selvi) to verify or reject.

As soon as you add `.env.local` with real Supabase settings, the app uses Supabase instead.

## Set up with Supabase (Windows, first time)

1. Install [Node.js LTS](https://nodejs.org) and [Git](https://git-scm.com).
2. Open a terminal in this folder and run `npm install`.
3. Create a free project at [supabase.com](https://supabase.com). Region: Singapore is closest to Sri Lanka.
4. In Supabase, open **SQL Editor**, paste all of `supabase/migrations/20261209000000_care_module.sql`, and run it.
   (Or with the Supabase CLI: `npx supabase link` then `npx supabase db push`.)
5. Copy `.env.example` to `.env.local` and fill in the two values from **Project Settings > API** (Project URL and publishable key).
6. For testing, turn off email confirmation: **Authentication > Sign In / Providers > Email > Confirm email** off.
7. Run `npx expo start`, then press `a` for an Android emulator, or scan the QR code with a development build on your phone.
   The camera, gallery and location need a development build: `npx eas-cli@latest build --profile development --platform android`.

### Make someone a reviewer

Sign up in the app first, then in the Supabase SQL editor:

```sql
update public.profiles set is_admin = true where id = (select id from auth.users where email = 'doctor@example.com');
```

They will see **Review provider applications** on the Account tab.

## Try the whole flow

1. Phone A: create an account, Work tab > Start application. Pick Care worker, fill the profile, add an NVQ certificate photo, NIC front/back, selfie, Grama Niladhari certificate and two references, then Send.
2. Reviewer: Account > Review provider applications > open it, Verify each document, Approve.
3. Phone B (another account): Find care > A care worker > fill the form > Post request. Use a district within the provider's radius.
4. Phone A: Work tab shows the request. Open it > I'm interested.
5. Phone B: open the request > Choose. Both phones now see the booking with names and phone numbers.
6. Phone A: Start, then Finish. Both sides rate each other.

## Not built yet

Push notifications (lists refresh when you pull down), phone number sign-in with SMS, in-app payment (PayHere), live location during a visit, chat, Sinhala and Tamil screens. See the spec's open questions.

## Checks

```bash
npx tsc --noEmit      # types
npx expo export --platform android   # makes sure the Android bundle builds
```
