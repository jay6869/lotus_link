// The privacy page, the terms and how to delete an account, in one place. The app shows them, and
// scripts/legal-pages.mjs writes the website's public pages from them (privacy.html, terms.html and
// delete-account.html): the app stores and the law ask for pages that open without the app.
//
// What is written here is a promise. Change the app or the database first, then the words, then LEGAL_DATE.

export type Point = { title: string; body: string };

/** The day these words last changed. */
export const LEGAL_DATE = '2026-12-31';

/** The registered business, once there is one: name, registration number and address. Shown as it is written. */
export const OWNER: string | null = null;

/** What the website calls its pages. A store wants the first one to say what it is. */
export const PAGE_TITLES = { privacy: 'Privacy policy', terms: 'Terms of use', leave: 'Delete your account' };

export const PRIVACY_INTRO = 'Lotus Link only asks for what is needed to match care safely. Here is what happens to your information.';
export const PRIVACY: Point[] = [
  {
    title: 'Who is responsible',
    body: 'Lotus Link in Sri Lanka runs this app and website and decides how your information is used. For anything on this page, write to privacy@lotuslink.lk.',
  },
  {
    title: 'What we collect from everyone',
    body: 'Your name, mobile number, email and language, a profile photo if you add one, and the messages, ratings and reports you write. If you turn on alerts, the address that lets them reach your phone. There are no adverts and no tracking tools in Lotus Link.',
  },
  {
    title: 'What families tell us',
    body: 'For care: the person’s first name or nickname, age, mobility, condition, the address and your notes. For a doctor: the patient’s name and age, what the visit is about and your questions. For medicines: the list, and a photo of the prescription if you add one.',
  },
  {
    title: 'What carers, doctors and pharmacies send us',
    body: 'Carers: NIC, date of birth, selfie, Grama Niladhari certificate, qualifications, references, and police clearance if they have it. Doctors: their SLMC number and where they see patients. Pharmacies: the licence with a photo, the name and SLMC number of the pharmacist, the address and the phone number.',
  },
  {
    title: 'What we use it for',
    body: 'To find care, a doctor or medicines for you, to run what you booked, to check carers, doctors and pharmacies, to look into reports, and to do what the law asks of us. We don’t sell your information and don’t use it for anything else.',
  },
  {
    title: 'Who can see it',
    body: 'Carers who match a request see the area, age, mobility and condition only. The name, address and phone number are shared only with the carer you choose. ID cards, certificates and licences are seen only by the Lotus Link review team.',
  },
  {
    title: 'Health details',
    body: 'Health details are sensitive under the Personal Data Protection Act No. 9 of 2022. We ask for your consent before we share them, and only the carers, clinics and pharmacies you ask get them. You can take your consent back by cancelling the request or deleting your account.',
  },
  {
    title: 'Location',
    body: 'If you allow it, the app uses where you are to find who is near. Others see only the area or a distance. During a booked visit a carer can choose to share where they are, while Lotus Link is open on their phone. Only the family on that booking can see it. We keep only the latest position and delete it when the visit ends. Nobody is tracked in the background.',
  },
  {
    title: 'Doctor visits',
    body: 'The clinic you choose sees the name, age and what the visit is about. A carer who goes along sees the name, the number and your questions, until a day after the visit. What the doctor said is written down only if the patient agrees, and only the family and that carer can read it. Other patients see only how many people are before them.',
  },
  {
    title: 'Medicines',
    body: 'The pharmacies you ask see the list, your note and about how far away you are, but not your name. Only the pharmacy you choose sees your first name. Until the medicines are collected, it also sees your number and the photo of the prescription. After that it can’t open the photo any more, and the app deletes it when you next look at your requests. Our review team never sees the photo.',
  },
  {
    title: 'Alerts and sign-in codes',
    body: 'Alerts on your lock screen say what changed, such as a new offer or a booking update. Chat messages, care notes and reports are never shown in the alert itself. If you sign in with your mobile number, we send a one-time code by SMS.',
  },
  {
    title: 'Companies that work for us',
    body: 'The database, the sign-in and the files are with Supabase, on servers in Ireland. Vercel delivers the website. Alerts travel through Expo and Google or Apple, codes through an SMS company, emails through an email service. The map comes from OpenFreeMap, which gets your internet address and the part of the map you look at, but not who you are. So your information is also kept outside Sri Lanka. These companies may use it only to do this work and have to protect it as we do. Directions open in Google Maps, where the rules of Google apply.',
  },
  {
    title: 'How we protect it',
    body: 'Everything travels encrypted. The database gives each person only what their side may see. ID cards, licences and prescriptions are in closed storage, and a link to one works for a few minutes only. If something goes wrong with your information, we tell the Data Protection Authority, and we tell you if it can harm you.',
  },
  {
    title: 'How long we keep it',
    body: 'Care requests, bookings, doctor visits, medicine requests and their messages: until 2 years after they are over, for safety reviews. Documents and licences: as long as the account is there. When you delete your account, everything linked to it is deleted at once. Backup copies are overwritten within 30 days.',
  },
  {
    title: 'What the app decides by itself',
    body: 'People check every carer, doctor and pharmacy. Only one thing happens by itself: a carer’s profile is paused after a safety report or 3 low ratings, until someone on our team has looked into it.',
  },
  {
    title: 'Your rights',
    body: 'You can see and correct your details in Profile, ask us for a copy, take back your consent, or tell us to stop using something. Delete your account in Profile and everything linked to it is removed. Write to privacy@lotuslink.lk and we answer within 21 working days. You can also complain to the Data Protection Authority of Sri Lanka.',
  },
  {
    title: 'Children',
    body: 'Accounts are for people who are 18 or older. For a child, a parent or guardian asks for the care.',
  },
  {
    title: 'When this page changes',
    body: 'The date on this page shows when it last changed. Before we use your information in a new way, we ask you.',
  },
];

export const TERMS_INTRO = 'The rules for using Lotus Link, in plain words. You agree to them when you create an account.';
export const TERMS: Point[] = [
  {
    title: 'What Lotus Link does',
    body: 'Lotus Link helps families find care workers, patient attendants and helpers, take a number to see a doctor, and ask pharmacies for medicines. Carers, doctors and pharmacies work for themselves, not for Lotus Link. What is agreed for a visit or a purchase is between them and the family.',
  },
  {
    title: 'Your account',
    body: 'Use your real name and your own phone number, and keep your password to yourself. You need to be 18 or older to have an account.',
  },
  {
    title: 'Checks on carers',
    body: 'Before a carer is approved, our team looks at their NIC, selfie, Grama Niladhari certificate and qualifications, and calls their references. A check is not a guarantee, so meet the carer first and follow the safety tips in Help.',
  },
  {
    title: 'Checks on doctors and pharmacies',
    body: 'Before families can find them here, we look up a doctor’s SLMC number and a pharmacy’s licence. That shows they are registered. It says nothing about how good a treatment is.',
  },
  {
    title: 'Medicines',
    body: 'Lotus Link sells no medicines. Pharmacies tell you if they have yours and what they cost. You choose one, and you collect and pay there. The pharmacist decides what can be given, and needs to see the prescription for every medicine that asks for one. Strictly controlled medicines can’t be asked for here.',
  },
  {
    title: 'Paying',
    body: 'The rate is agreed in the booking. The family pays the carer directly, in cash or by bank transfer, and pays doctors and pharmacies there. Lotus Link is free while we launch. It does not take or hold payments.',
  },
  {
    title: 'Cancelling',
    body: 'Either side can cancel. Do it as early as you can, so the other person can make other plans.',
  },
  {
    title: 'Fair use',
    body: 'Be respectful and honest. Do not ask for money before a visit, share someone else’s details or try to get around the checks. We can pause an account while we look into a report.',
  },
  {
    title: 'What is not allowed',
    body: 'Insults, threats, hate, sexual or violent content, false details, adverts, and anything against the law. If you see it, report it on that page and block the person. Our team looks at reports within 24 hours, removes what breaks these rules and closes the accounts behind it.',
  },
  {
    title: 'Not a medical or emergency service',
    body: 'In an emergency call 1990. Lotus Link is not a medical device and does not diagnose, treat, cure or prevent any medical condition. Ask a doctor or a pharmacist before you decide anything about your health. Injections, drips and wound dressing need a registered nurse.',
  },
  {
    title: 'What we can’t promise',
    body: 'We do our checks with care, but we can’t promise that a carer, doctor or pharmacy will do what was agreed, or that Lotus Link always works. Each of them answers for their own work. Nothing here takes away the rights you have by law.',
  },
  {
    title: 'Leaving',
    body: 'You can delete your account at any time, in Profile or on our website. We can close an account that breaks these rules.',
  },
  {
    title: 'Which law applies',
    body: 'The law of Sri Lanka. If you are not happy with something, write to support@lotuslink.lk first, and we try to put it right with you.',
  },
];

export const LEAVE_INTRO = 'You can delete your Lotus Link account yourself, at any time. You don’t need the phone app for it.';
/** The steps on the website's "Delete your account" page. */
export const LEAVE_STEPS = [
  'Open Lotus Link and sign in.',
  'Finish or cancel what is still booked or put aside for you, so the other side is told.',
  'Open Profile, tap "Delete my account" and confirm.',
];
export const LEAVE: Point[] = [
  {
    title: 'You can’t sign in any more?',
    body: 'Write to privacy@lotuslink.lk from the email address of your account and ask us to delete it. We do it within 21 working days and write back when it is done.',
  },
  {
    title: 'What is deleted',
    body: 'Your profile, photos and documents, and your care requests, bookings, messages, care notes, doctor visits, medicine requests, ratings and reports. They are gone at once, for the other side too, and can’t be brought back.',
  },
  {
    title: 'What is kept',
    body: 'Nothing in the app. Backup copies are overwritten within 30 days. While our team looks into a safety report about an account, it can’t be deleted in the app. Write to us, and we tell you when it can.',
  },
];
