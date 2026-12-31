# Lotus Link

Android app (Expo SDK 58 + Supabase) for Sri Lanka, also as a web app. A family chooses on Home what they need: **care workers** (post a request and get matched with verified care workers, patient attendants and helpers nearby), **doctors** (take a number at a clinic, see the live line and when to leave home) or **pharmacies** (send a medicine list once, see who nearby has it, and collect it there).

Spec of the care workers' side: [Lotus Link Care: care workers module spec](https://claude.ai/artifact/UHqR7YVzN38dBpUTz3zQrY). Doctors' side: [docs/doctor-visits.md](docs/doctor-visits.md). Pharmacies' side: [docs/pharmacy.md](docs/pharmacy.md).

## What's in the app (version 0.9.1)

**For families**
- Home starts with the choice between **care workers**, **doctors** and **pharmacies**. The app remembers it. Bookings and Inbox hold all three.
- Home with quick "Find a care worker / attendant / helper" tiles, upcoming visits, open requests and top-rated carers nearby.
- **Carers** tab: search by name, filter by type, district, gender, language spoken, rating and "available now". Save favourites.
- Carer profile: photo, checks passed (NIC, Grama Niladhari, police), qualifications, services, languages, reviews with a star breakdown, **Request this carer** directly.
- Post a request in 4 short steps (who needs care, where, when, budget). Urgent requests go out as an alert. Offers arrive live; compare and **Choose**. **Edit** a request while it is still open (carers who offered get an alert).
- Bookings: status timeline, call or chat with the carer, care notes the carer writes during the visit, cancel with a reason, report a problem, 1990 Suwa Seriya strip on every booking.
- When the carer finishes, the family **confirms the visit finished** (or reports a problem), then rates.
- **Book again**: one screen, same details as last time, for a carer who has been before. If the carer says yes at your rate, it is booked; if they ask for more, you decide.
- **Weekly visits**: pick the days and the same carer keeps coming. Visits are added two weeks ahead. Skip one visit, or stop them all, from the booking.
- **Find another carer**: when a carer cancels, says no, or is 20 minutes late, the same request goes to other carers nearby in one tap.
- **See how far away the carer is** while they share their location during the visit, with "Open in Google Maps".

**For carers**
- Sign up as a carer and apply in 5 steps: type, profile (NIC fills date of birth and gender), Sri Lankan qualifications (NVQ, nursing diploma, SLMC/SLNC etc.), ID photos and 2 references, then send. Status shows on the home screen.
- Once approved: availability switch, earnings and rating stats, nearby jobs with sort and type filters, send an offer with a message and your rate, withdraw an offer.
- During a booking: Start and Finish visit, add care notes (meals, medicine, vitals, mood), chat with the family, **share location while the app is open** (stops when the visit ends, no background tracking), rate the family.
- Direct requests can be answered with **Accept** or **I can't come**, so the family is not left waiting.
- **My work record**: finished visits, families, families who came back and earnings by month, to keep or share.
- A carer is **paused automatically** for review after any safety report about them, or after 3 ratings of 2 stars or less. Reviewers get an alert.

**Doctor visits** (needs migration 10; how it works and why: [docs/doctor-visits.md](docs/doctor-visits.md))
- Take a number at a doctor's own clinic, or add a number booked anywhere else (any hospital, any app).
- The live turn, and **when to leave home**, worked out from how fast the clinic really moves.
- Ask a checked patient attendant to go along. They see the turn and the family's questions, and write down what the doctor said if the patient agrees.
- Doctors run their clinic from a phone (Profile > "For doctors: my clinic"): sessions, walk-ins, "The doctor is here", "Next", running late. Reviewers check the SLMC number before a doctor is listed.

**Pharmacies** (needs migrations 11 and 12; how it works and the rules behind it: [docs/pharmacy.md](docs/pharmacy.md))
- Write the medicines once, with a photo of the prescription if there is one. Up to 15 checked pharmacies nearby say what they have, what it costs and how long they keep it.
- Choose one: it puts them aside, says when they are ready, and the family collects and pays at the counter. Chat with it, ask for the same again, or ask a helper to collect.
- Pharmacies answer from a phone (Profile > "For pharmacies: my counter"). Reviewers compare the licence with the NMRA's list before families can find a pharmacy, and it leaves the list by itself when the licence runs out.
- Lotus Link sells nothing and shows no public list of medicines, prices or stock.

**Keeping bookings in the app** (the reasons to stay, and the rules that protect both sides)
- Phone numbers, emails and chat apps are refused in offers, requests, carer profiles, reviews and names (`src/lib/contact.ts` in the app, `has_contact_details()` in the database). The examples in `scripts/contact-cases.json` test both.
- The phone number is shared from booking until a day after the visit. The chat stays open.
- "3 families came back" and late cancellations (less than 12 hours before) show on the carer's profile, and both count in the order of the carers list.

**For everyone**
- Sign in with **email and password** or with a **mobile number and SMS code**. Forgot password opens a **set-new-password** screen from the email link.
- **Alerts when the app is closed** (push notifications), including urgent requests. Chat text, care notes and report reasons are never put in the push itself.
- **Sinhala, Tamil and English**: starts in the language of the phone or browser if it is one of these; change it on the welcome screen, sign-in screen or Profile.
- Inbox with alerts and messages, unread badges, live updates.
- Account: edit profile and photo, emergency contact, **change password** (asks for the current one), switch between family and carer mode, saved carers, help and safety (1990, 119, 1929), privacy policy, terms, delete account.
- **Block and report**: anyone a family, carer or pharmacy has to do with can be blocked (they no longer find each other) or reported, also a profile, a doctor or a pharmacy nobody has booked yet. Undo it under Profile > "Blocked people".
- Reviewer side (only for `is_admin` accounts, which start there): the **Review** tab shows the carers waiting for a decision, open safety reports, and family requests that still have no carer, without patient names or addresses. On an application: verify or reject each document, approve, ask for changes or reject, and a warning when the NIC does not match the date of birth. On a report: both phone numbers and how the visit went. Reviewers get an alert for every new application and report.

**Safety rules the database keeps** (since 0.6.0, migration 8; the app only shows what the database allows)
- "3 km away" is worked out from the middle of a square of about one kilometre, for families and carers alike, so nobody can find a home by asking from many places. The exact pin, the address and the patient's name come with the booking.
- A carer's name, NIC, date of birth and gender are locked once a reviewer has checked them. A second account with the same NIC cannot be approved, and reviewers get an alert about it. Nobody can review their own application.
- Limits on how fast one account can post requests, send offers, messages and reports. A report needs a booking shared with the person reported.
- Reviewers read a chat or care notes only where a report was made.
- An account cannot be deleted while a visit is booked or while the team is looking at a report or an application. A photo taken on a phone is saved again without the place and time the camera wrote into it.
- Passwords need 8 characters. A new password signs the other devices out.
- What has been over for 2 years is deleted when a reviewer opens the Review tab (`tidy_old_data()`), as the privacy policy says.

**Not built yet:** in-app payments (PayHere). Families pay carers directly in cash or by bank transfer, and doctors and pharmacies at the counter.

## Try it without Supabase (demo mode)

If there is no `.env.local`, the app runs in **demo mode** on fake sample data (`src/lib/demo.ts`). An app built with the two Supabase values has none of it inside: `metro.config.js` leaves the sample files out. Nothing is saved, and everything resets when the app restarts. The demo also acts out the other side: carers answer your request after a few seconds, families pick you for a job, and chat messages get a reply.

1. `npm install`, then `npx expo start`.
2. Press `w` to open it in your browser, or scan the QR code with **Expo Go** on your phone.
3. On the sign-in screen tap **As a family**, **As a carer** or **As a reviewer** (or sign in with any email and password).
   - **As a family:** open the request for Aachchi and choose someone, request Kumari directly from the Carers tab, chat on the Ruwan booking, rate the finished Fathima booking.
   - **As a carer:** you are Sanduni, an approved care worker. Send an offer on a nearby job, start and finish your confirmed booking, add care notes.
   - **As a reviewer:** Tharindu and Selvi are waiting for review, and there is one open report. Profile switches between the three sides.

As soon as you add `.env.local` with real Supabase settings, the app uses Supabase instead.

## Set up with Supabase (Windows, first time)

1. Install [Node.js LTS](https://nodejs.org) and [Git](https://git-scm.com).
2. Open a terminal in this folder and run `npm install`.
3. Create a free project at [supabase.com](https://supabase.com). Region: Singapore is closest to Sri Lanka.
4. In Supabase, open **SQL Editor** and run the migrations **in order**:
   1. `supabase/migrations/20261209000000_care_module.sql`
   2. `supabase/migrations/20261213000000_care_v2.sql` (chat, alerts, care notes, saved carers, photos, search)
   3. `supabase/migrations/20261218000000_care_v3.sql` (edit requests, family confirms visits, auto-pause, location sharing, push alerts, phone sign-in)
   4. `supabase/migrations/20261218120000_care_v4_api_access.sql` (lets the app reach its tables; new Supabase projects need this, or every screen shows "permission denied")
   5. `supabase/migrations/20261222000000_care_v5_repeat_care.sql` (Book again, weekly visits, find another carer, contact details filter). Until this one is run, the app hides weekly visits and the rest works as before.
   6. `supabase/migrations/20261222140000_care_v6_reviewer_alerts.sql` (reviewers get an alert when a carer applies)
   7. `supabase/migrations/20261222200000_care_v7_fixes.sql` (a request for a later day stays open until its start, alerts when an offer is taken back, a request is cancelled or another carer is chosen, limits on uploaded files)
   8. `supabase/migrations/20261226000000_care_v8_security.sql` (the safety rules above, and speed: the carer search, the unread counter and the access rules). The app works without it, but the weaknesses it closes stay open, so run it before real people sign up.
   9. `supabase/migrations/20261228000000_care_v9_leaving.sql` (a carer whom a family had asked directly can delete the account)
   10. `supabase/migrations/20261229000000_doctor_visits_v10.sql` (doctor visits). It needs number 8 first. Until this one is run, the app hides everything about doctors and the rest works as before.
   11. `supabase/migrations/20261230000000_safety_v11.sql` (blocking people, words that are refused, reports about a profile)
   12. `supabase/migrations/20261230120000_pharmacy_v12.sql` (pharmacies, and deleting what is older than 2 years). Until this one is run, the app hides everything about pharmacies.

   (Or with the Supabase CLI: `npx supabase link` then `npx supabase db push`.)
5. Copy `.env.example` to `.env.local` and fill in the two values from **Project Settings > API** (Project URL and publishable key).
6. For testing, turn off email confirmation: **Authentication > Sign In / Providers > Email > Confirm email** off. On the same page set the **minimum password length to 8** (the app asks for 8; Supabase starts at 6).
7. Run `npx expo start` and scan the QR code with Expo Go, or press `w` for the browser.

## Going live: the switches only you can flip

The code for everything above is done. These steps need your own accounts, so the app cannot do them for you. Until they are done, the matching feature simply stays off or shows a clear message.

### 1. The links in emails (new password, confirm your email)

Supabase > **Authentication > URL Configuration**:

- **Site URL**: the address of the website, `https://<your-site>`. The link in "confirm your email" comes back there; the homepage hands it to the app, which says that it worked. The link signs nobody in.
- **Redirect URLs**: `https://<your-site>/app/reset-password` for the web version, `lotuslink://reset-password` for the phone app (and `http://localhost:8081/reset-password` for testing in the browser). List whole addresses, no `*`: a wildcard would let a reset link be sent to somebody else's page.

The two emails in Sinhala, Tamil and English are in `supabase/templates/`. Paste them under **Authentication > Emails > Templates**: `confirm-email.html` into *Confirm signup* (subject: `Lotus Link: confirm your email · ඊමේල් තහවුරු කරන්න · மின்னஞ்சலை உறுதிப்படுத்துங்கள்`) and `reset-password.html` into *Reset password* (subject: `Lotus Link: a new password · නව මුරපදය · புதிய கடவுச்சொல்`).

### 2. Phone number sign-in (SMS)

1. Supabase > **Authentication > Sign In / Providers > Phone**: turn it on.
2. Pick how the SMS is sent:
   - **Notify.lk** (Sri Lankan, cheap, LKR billing): create an account at [notify.lk](https://notify.lk), get a Sender ID approved, then deploy the hook in this repo:
     ```bash
     npx supabase functions deploy send-sms-notifylk --no-verify-jwt
     npx supabase secrets set NOTIFYLK_USER_ID=... NOTIFYLK_API_KEY=... NOTIFYLK_SENDER_ID=YourSenderID
     ```
     Then Supabase > **Authentication > Hooks > Send SMS hook**: choose HTTPS, paste the function URL, generate the secret, and save it too: `npx supabase secrets set SEND_SMS_HOOK_SECRET='v1,whsec_...'`. Use `NotifyDEMO` as the Sender ID while testing.
   - **Twilio**: pick Twilio in the Phone provider settings and paste the Account SID, Auth Token and Message Service SID. No code needed.
3. Set `EXPO_PUBLIC_PHONE_SIGNIN=on` in `.env.local`, for the website in the settings of its host, and for the phone app among the EAS environment variables (see "Build an APK"). Without it the sign-in screen only offers email (demo mode always shows both; the demo code is `123456`).

### 3. Alerts when the app is closed (push)

1. `npx eas-cli@latest init` links the app to your Expo account. If it says it cannot write to a dynamic config, add the project ID it prints to `app.json` as `"extra": { "eas": { "projectId": "..." } }`.
2. In the [Firebase console](https://console.firebase.google.com) create a project, add an Android app with package `lk.lotuslink.app`, download `google-services.json` and put it in this folder (it is fine to commit). `app.config.js` picks it up.
3. Firebase > Project settings > **Service accounts > Generate new private key**. Upload it with `npx eas-cli@latest credentials` > Android > production > Google Service Account > *Push Notifications (FCM V1)*. Never commit that key (it is in `.gitignore`).
4. Build again (`eas build`). Push does not work in Expo Go or in the browser; use the APK.
5. In Supabase, `pg_net` must be on (**Database > Extensions > pg_net**). Migration 3 turns it on if it can.

### 4. Location sharing

Nothing to set up. The carer's phone asks for location permission the first time they tap **Share my location**. For the Play Store, declare "location while in use" in the Data safety form.

### 5. Sinhala and Tamil

All app text is translated, but by machine. **Have a native speaker check it before launch**, especially medical and safety text:

```bash
node scripts/i18n.mjs --csv   # writes i18n-review.csv (English, Sinhala, Tamil, where it is used)
```

Open it in Excel or Google Sheets, fix the wording, then put the fixes into `src/i18n/strings.json`. After changing any English text in the app, run `node scripts/i18n.mjs` to list text that still needs translating. The reviewer's application and report pages (`src/app/admin`) stay in English. Alerts on the lock screen are still in English (the server writes them).

### 6. Payments

Not built yet. See the decision in the project chat.

### 7. Sign-in safety

Supabase > **Authentication > Sign In / Providers > Email** (the names may read a little differently):

1. **Minimum password length: 8.** The app refuses shorter ones itself, but only this setting stops somebody who talks to Supabase directly.
2. **Require current password when changing password: on.** The app's Change password page sends it. Without the setting, anyone who gets hold of an unlocked phone can set a new password. Reset links from email keep working.
3. **Confirm email: on** before real people sign up, with your own SMTP (**Authentication > Emails > SMTP Settings**), because the built-in sender only writes to your team. New people then sign in after opening the link in the email; a carer, doctor or pharmacy goes on to their own form, also when they opened the email on another device, because what they chose is kept with the account until then.
4. On a paid plan: **Prevent use of leaked passwords**.
5. Leave **Secure password change** (a code by email before a change) off: the app has no page for that code. Leave CAPTCHA off too until the app sends its token, or nobody can sign in.

**Authentication > Sessions**: the access token's lifetime (one hour to start with) is how long a stolen session keeps working after its owner signs out everywhere. Shorter is safer and costs a few more refreshes.

### Make someone a reviewer

Sign up in the app first, then in the Supabase SQL editor:

```sql
update public.profiles set is_admin = true where id = (select id from auth.users where email = 'doctor@example.com');
```

The next time they sign in, the app opens on the **Review** tab. Profile lets them switch to the family or carer side and back.

### Test accounts

People from Google and Apple try every side of the app before each version goes out, and we test on the real site too. Put such accounts in the test group. They only ever meet each other: no real carer, doctor or pharmacy gets an alert from them, and no family finds them. Reviewers see their applications like any other.

```sql
insert into public.test_accounts (user_id)
select id from auth.users where email in ('store-family@example.com', 'store-carer@example.com')
on conflict do nothing;
```

To take somebody out again: `delete from public.test_accounts where user_id = (select id from auth.users where email = 'store-carer@example.com');`. An account in the group that finds nobody is alone in it.

## Website and web app

`website/` is the public homepage. The web version of the app is the same code as the phone app, built for browsers and served under `/app` on the same site. It signs in to the same Supabase project, so families and carers use one account on both. In a wide browser window the tabs become a sidebar.

Build both into `dist-site/`:

```bash
npm run build:site
```

It reads the two Supabase values from `.env.local` (or the host's environment variables) and stops if they are missing, so a public site never ends up on sample data. To try it locally, serve `dist-site/` with any static server that sends `/app/...` paths to `/app/index.html`.

**Security headers.** `vercel.json` tells browsers what the site may do: run scripts from its own files only, talk only to the Supabase project and the map tiles, never be shown inside another site's frame. The last build step (`scripts/harden-site.mjs`) makes the pages fit: it moves every script written into a page to a file of its own, and stops the build if a page has an `onclick="…"`. So when you add something to the homepage, attach it from a script file. **If you move to another Supabase project**, put its address in `vercel.json` in place of the old one (three places in the `Content-Security-Policy` line); the build stops and says so if you forget. A new outside service (a font host, analytics, a video) needs its address in that line too, or the browser blocks it without a word. On Netlify the same rules are written into `_headers` during the build.

Maps on the web version use [OpenFreeMap](https://openfreemap.org) tiles with MapLibre: free, no key, no billing account. Families can pin their home when they post a request; the carer they choose gets a map and a **Directions** button (a plain Google Maps link, also free), and starting a visit more than about 300 m from the pin asks the carer to check. The phone app has no map yet and uses the same Google Maps links.

### Put it online with Netlify (free to start)

1. Sign in at [netlify.com](https://www.netlify.com) with GitHub, then **Add new project > Import an existing project** and pick `lotus_link`. Choose the branch you want live.
2. The build settings come from `netlify.toml`. Before the first deploy, add two environment variables: `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the same values as `.env.local`).
3. Deploy. The homepage is at the root of the address Netlify gives you, and the app is at `/app`.
4. In Supabase > **Authentication > URL Configuration**, set **Site URL** to that address and add `https://<your-address>/app/reset-password` to **Redirect URLs**, so password reset emails open the web app.
5. Later, add your own domain in Netlify under **Domain management**.

`website/_redirects` sends every `/app/...` page to the app.

### Or with Vercel

`vercel.json` holds the same build settings and the `/app` rewrites.

1. In Vercel, **Add New > Project**, import `lotus_link` and leave **Root Directory** as it is.
2. Add the same two environment variables, then deploy.
3. Vercel makes production builds from `main`. To use another branch, push to it once so Vercel builds it, then set it under **Settings > Environments > Production > Branch Tracking** and promote that build to production from **Deployments**.
4. Do step 4 of the Netlify list with the Vercel address.

Vercel's free Hobby plan is for personal, non-commercial use, so move to a paid plan or to Netlify before the business launches.

## Buttons and movement

Everything that can be pressed is a `Press`, with a *feel* from `src/components/motion-types.ts` that says how far it gives and which shade lies over it. Pages, lists, panels and small signs use the other pieces beside it. Phones draw them with Reanimated (`motion.tsx`), browsers with CSS (`motion.web.tsx` only gives things a name, `motion.css` moves them), so the browser version does not carry Reanimated at all.

What keeps it calm and quick:

- Nearly everything that moves is size, place or strength, which a device can do without laying the page out again.
- Nothing keeps moving by itself, except the leaf shadows on the wall (`leaves.web.tsx`): only on computers, and they rest when nobody is there or when the computer can't keep up.
- With "Reduce motion" on, things fade and nothing travels.

## Build an APK to install on a phone

With a free [Expo account](https://expo.dev):

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

It builds in the cloud and gives you a link to download the APK. `.env.local` is not uploaded, so give EAS the same two values once (the publishable key is safe to ship in the app):

```bash
npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://<your-project>.supabase.co --environment preview --environment production --visibility plaintext
npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <publishable key> --environment preview --environment production --visibility plaintext
```

Without them the build stops and says so, instead of making an app that shows sample data. (For an APK with sample data on purpose, add a third one, `DEMO` with the value `1`, and leave the other two out.)

For the Play Store, use `--profile production`. That makes an `.aab` signed with an upload key that EAS keeps for you.

## Checks

```bash
npx tsc --noEmit      # types
npx expo export --platform android   # makes sure the Android bundle builds
node scripts/i18n.mjs # text that still needs Sinhala or Tamil
node scripts/legal-pages.mjs   # writes the public privacy, terms and account pages from src/lib/legal.ts; run it after changing that file
node scripts/check-no-demo.mjs dist-site/app   # a finished build has no sample people in it (the site build runs this by itself)
node --experimental-strip-types scripts/check-booking-order.mjs   # which visits Home and Bookings show first
node --experimental-strip-types scripts/check-contact-filter.mjs  # phone numbers, emails and chat apps that must be caught, and text that must not
node --experimental-strip-types scripts/check-turns.mjs           # turn and leaving times for doctor visits
bash scripts/check-doctor-visits.sh   # every migration on a throwaway Postgres on this computer (Linux or WSL, not as root), then an evening at a clinic
```
