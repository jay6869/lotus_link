// Finds phone numbers, emails, links and chat apps in text that other people see
// before a booking (offers, request notes, carer profiles, reviews). After a booking
// both sides can call and chat, so chat itself is not checked.
//
// The database has the same rules in has_contact_details() (migration 5) and has the
// last word; this copy tells people while they type. Keep the two in step:
// scripts/contact-cases.json holds the examples both are tested against.
// No imports, so scripts/check-contact-filter.mjs can run it directly.

/** The database raises the same sentence. */
export const CONTACT_MESSAGE = 'Please leave out phone numbers, emails and chat apps. You can call each other and chat here once the visit is booked.';

// Anything but digits and letters may sit between the digits of a phone number.
const LETTERS = 'a-z\\u0d80-\\u0dff\\u0b80-\\u0bff';
const SEP = `[^0-9${LETTERS}]{0,4}`;

const INVISIBLE = /[\u200b-\u200f\u2060\ufeff\ufe0f\u20e3]/g;
const OTHER_DIGITS = '௦௧௨௩௪௫௬௭௮௯෦෧෨෩෪෫෬෭෮෯٠١٢٣٤٥٦٧٨٩';

const WAYS_TO_WRITE = [
  /[a-z0-9._%+-]+ ?(@|\(at\)|\[at\]) ?[a-z0-9-]+ ?(\.|\(dot\)|\[dot\]) ?[a-z]{2,}/,
  /(^|[^a-z])(gmail|hotmail|yahoo ?mail)(?![a-z])/,
  /https?:\/\/|www\.|(^|[^a-z0-9])(wa|t|fb|m)\.me(?![a-z])|[a-z0-9-]\.(com|lk|net|org|link)(?![a-z])/,
  /(^|[^a-z])(what'?s ?app|wh?ats?app?|viber|telegram|messenger|facebook|fb|instagram|insta|tiktok|imo|skype|wechat)(?![a-z])/,
  /වට්ස|වට්සැප්|වයිබර|ෆේස්බුක්|ටෙලිග්ර|வாட்ஸ|வாட்சப்|வைபர|பேஸ்புக்|டெலிகிராம்/,
];

// Digits written as words, in English, Sinhala and Tamil.
const NUMBER_WORDS = [
  'zero|oh|binduwa|binduva|bindu|බින්දුව|බිංදුව|බින්දු|බිංදු|poojiyam|பூஜ்யம்|பூஜ்ஜியம்|பூச்சியம்|சைபர்',
  'one|eka|එක|onru|ondru|onnu|ஒன்று|ஒண்ணு',
  'two|deka|දෙක|rendu|irandu|இரண்டு|ரெண்டு',
  'three|thuna|tuna|තුන|moonu|moondru|மூன்று|மூணு',
  'four|hathara|hatara|හතර|naalu|naangu|நான்கு|நாலு',
  'five|paha|පහ|anju|ainthu|ஐந்து|அஞ்சு',
  'six|haya|හය|aaru|ஆறு',
  'seven|hatha|hata|හත|ezhu|elu|ஏழு',
  'eight|ata|අට|ettu|எட்டு',
  'nine|nawaya|navaya|namaya|නවය|නමය|onbathu|ombathu|ஒன்பது|ஒம்பது',
].map((words) => new RegExp(`(^|[^${LETTERS}])(?:${words})(?=$|[^${LETTERS}])`, 'g'));

// 077 123 4567 and 011 234 5678; 94 77 123 4567; +44 ...; 77 123 4567.
const PHONES = [
  new RegExp(`(^|[^0-9])0(${SEP}[0-9]){9}`),
  new RegExp(`(^|[^0-9])94${SEP}[1-9](${SEP}[0-9]){8}(?![0-9])`),
  new RegExp(`\\+(${SEP}[0-9]){9}`),
  /(^|[^0-9,.])7[0-8][ .-]?[0-9]{3}[ .-]?[0-9]{4}(?![0-9])/,
  /(^|[^0-9,.])7[0-8][0-9][ .-][0-9]{3}[ .-][0-9]{3}(?![0-9])/,
];

export function hasContactDetails(text?: string | null): boolean {
  if (!text) return false;
  let t = text.normalize('NFKC').toLowerCase().replace(INVISIBLE, '');
  t = t.replace(/[௦-௯෦-෯٠-٩]/g, (d) => String(OTHER_DIGITS.indexOf(d) % 10));
  if (WAYS_TO_WRITE.some((re) => re.test(t))) return true;

  NUMBER_WORDS.forEach((re, n) => {
    t = t.replace(re, `$1${n}`);
  });
  t = t
    .replace(/double ?([0-9])/g, '$1$1')
    .replace(/triple ?([0-9])/g, '$1$1$1')
    // Letters that stand in for digits: O77, 07l.
    .replace(/(^|[^a-z])o(?=[^0-9a-z]{0,2}[0-9])/g, (_, before) => `${before}0`)
    .replace(/([0-9])o(?![a-z])/g, (_, digit) => `${digit}0`)
    .replace(/([0-9][^0-9a-z]{0,2})[il|](?=[0-9])/g, (_, before) => `${before}1`)
    // Dates and times are runs of digits too, but not phone numbers. No lookbehind (?<!…) here:
    // iPhones before iOS 16.4 can't read it, and the whole web app would stay blank.
    .replace(/(^|[^0-9])(?:0?[1-9]|[12][0-9]|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:20[0-9]{2}|[0-9]{2})(?![.-]?[0-9])/g, '$1 x ')
    .replace(/(^|[^0-9])20[0-9]{2}[./-](?:0?[1-9]|1[0-2])[./-](?:0?[1-9]|[12][0-9]|3[01])(?![0-9])/g, '$1 x ')
    .replace(/(^|[^0-9.:])(?:[01]?[0-9]|2[0-4])[:.][0-5][0-9](?![.:]?[0-9])/g, '$1 x ');
  return PHONES.some((re) => re.test(t));
}

/** The problem to show under a field, or null when the text is fine. */
export const contactProblem = (text?: string | null) => (hasContactDetails(text) ? CONTACT_MESSAGE : null);
