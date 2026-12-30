// Sinhala and Tamil.
//
// The app is written in English. Every piece of text passes through the UI kit
// (src/components/ui.tsx), which looks it up here, so screens do not need to
// change. Translations live in src/i18n/strings.json, keyed by the English text.
// Text with changing parts is stored with numbered holes:
//   "{0} confirmed the visit": { si: "{0} සංචාරය තහවුරු කළා", ta: "{0} வருகையை உறுதிப்படுத்தினார்" }
// `node scripts/i18n.mjs` lists text that still has no translation.
//
// Changing the language remounts the app (see _layout.tsx), so nothing needs
// to subscribe to it except the root.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import 'expo-sqlite/localStorage/install';

import strings from '../i18n/strings.json';

export type Lang = 'en' | 'si' | 'ta';
export const LANGUAGES: { value: Lang; label: string; english: string }[] = [
  { value: 'si', label: 'සිංහල', english: 'Sinhala' },
  { value: 'ta', label: 'தமிழ்', english: 'Tamil' },
  { value: 'en', label: 'English', english: 'English' },
];

const KEY = 'lotus.lang';
type Entry = { si?: string; ta?: string };
const table = strings as Record<string, Entry>;

/** The language chosen before, or else the first one this phone or browser is set to that we have. */
function stored(): Lang {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    if (v === 'si' || v === 'ta' || v === 'en') return v;
  } catch {
    // Nothing is kept in this browser.
  }
  try {
    const device = Platform.OS === 'web' ? navigator.languages : [Intl.DateTimeFormat().resolvedOptions().locale];
    const known = device.map((l) => l.slice(0, 2)).find((l) => l === 'si' || l === 'ta' || l === 'en');
    return (known as Lang | undefined) ?? 'en';
  } catch {
    return 'en';
  }
}

let lang: Lang = stored();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => lang;

export function currentLang(): Lang {
  return lang;
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Tells the browser which language the page is in, so that it is read aloud with the right voice. */
function markPage() {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
markPage();

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  markPage();
  cache.clear();
  try {
    globalThis.localStorage?.setItem(KEY, next);
  } catch {
    // Still changes for this session.
  }
  listeners.forEach((l) => l());
}

// Text with holes becomes a pattern. Longer fixed text is tried first, so
// "{0} confirmed the visit" wins over "{0} the visit".
type Pattern = { re: RegExp; entry: Entry; fixed: number; letters: number; dotted: boolean };
const patterns: Pattern[] = Object.entries(table)
  .filter(([k]) => /\{\d+\}/.test(k))
  .map(([k, entry]) => {
    const parts = k.split(/(\{\d+\})/);
    const order: number[] = [];
    const src = parts
      .map((p) => {
        const m = /^\{(\d+)\}$/.exec(p);
        if (m) {
          order.push(Number(m[1]));
          return '([\\s\\S]*?)';
        }
        return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('');
    const fixedText = parts.filter((p) => !/^\{\d+\}$/.test(p)).join('');
    const fixed = fixedText.length;
    const letters = (fixedText.match(/\p{L}/gu) ?? []).length;
    const re = new RegExp(`^${src}$`);
    // Remember which hole each capture fills.
    (re as RegExp & { order?: number[] }).order = order;
    return { re, entry, fixed, letters, dotted: /\s·\s/.test(fixedText) };
  })
  .sort((a, b) => b.fixed - a.fixed);

const cache = new Map<string, string>();
// "Rs. 2,800" and "ප.ව. 8:39" have a full stop, but don't end a sentence there.
const SENTENCE = /[.!?]\s+[^\s\d]/;
const NUMERIC = /^[\d\s.,:+\-/()%]*$/;

function lookup(text: string, depth: number): string {
  const l = lang as 'si' | 'ta';
  const exact = table[text]?.[l];
  if (exact) return exact;
  // Keep surrounding spaces and a final full stop that were added in code.
  const trimmed = text.trim();
  if (trimmed !== text && trimmed) {
    const inner = lookup(trimmed, depth);
    if (inner !== trimmed) return text.replace(trimmed, inner);
  }
  if (depth > 2 || text.length > 600) return text;
  if (/\s·\s/.test(text)) {
    // A whole template such as "Alert sent · {0}" first, then each part of
    // "Patient attendant · Asiri Hospital · 3 nights" on its own.
    const whole = fromPattern(text, depth, true);
    if (whole !== null) return whole;
    return text.split(/(\s·\s)/).map((part, i) => (i % 2 ? part : lookup(part, depth + 1))).join('');
  }
  return fromPattern(text, depth, false) ?? text;
}

function fromPattern(text: string, depth: number, dottedOnly: boolean): string | null {
  const l = lang as 'si' | 'ta';
  for (const p of patterns) {
    if (dottedOnly && !p.dotted) continue;
    const target = p.entry[l];
    if (!target) continue;
    const m = p.re.exec(text);
    if (!m) continue;
    // Guard people's own words (chat, notes): a hole never holds a sentence or a
    // paragraph, and text with almost no fixed words ("{0} for {1}") only
    // matches when the holes are numbers.
    const holes = m.slice(1);
    if (holes.some((h) => h.length > 80 || SENTENCE.test(h))) continue;
    if (p.letters < 4 && !holes.every((h) => NUMERIC.test(h))) continue;
    const order = (p.re as RegExp & { order?: number[] }).order ?? [];
    const values: string[] = [];
    order.forEach((hole, i) => {
      values[hole] = lookup(m[i + 1], depth + 1);
    });
    return target.replace(/\{(\d+)\}/g, (_, n) => values[Number(n)] ?? '');
  }
  return null;
}

/** The text in the chosen language, or the English text if there is no translation yet. */
export function tr(text: string): string;
export function tr(text: string | undefined): string | undefined;
export function tr(text: string | undefined): string | undefined {
  if (!text || lang === 'en') return text;
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const out = lookup(text, 0);
  if (cache.size > 3000) cache.clear();
  cache.set(text, out);
  return out;
}

// Units and what stands with them, in all three languages. Sinhala puts the unit before the number.
const UNIT_AFTER =
  /([\d+]) (?=(?:km|m|mg|mcg|ml|g|IU|d|h|min|AM|PM|(?:minute|hour|night|day|week|month|year)s?)(?!\p{L})|(?:கி\.மீ|மீட்ட|நிமிட|மணி|இரவு|நாள்|நாட்|வார|மாத|ஆண்டு|வயது))/gu;
const UNIT_BEFORE =
  /(Rs\.|No\.|Level|රු\.|කි\.මී\.|මීටර්|මිනිත්තු|විනාඩි|පැය|රාත්‍රී|දින|සති|මාස|වසර|අවුරුදු|අංක|පෙ\.ව\.|ප\.ව\.|ரூ\.|மு\.ப\.|பி\.ப\.|இல\.) (?=\d)/g;

// Tamil puts its endings after a hyphen: "8:43-க்கு" is one word.
const ENDING_AFTER = /(\d)-(?=[\u0B80-\u0BFF])/g;

/** Keeps a number and its unit on one line: "3.7 km", "2 years", "පැය 4", "5 நாட்கள்". */
export const withUnits = (text: string) =>
  /\d/.test(text) ? text.replace(UNIT_AFTER, '$1\u00A0').replace(UNIT_BEFORE, '$1\u00A0').replace(ENDING_AFTER, '$1\u2011') : text;

/** A label for a screen reader, put together from parts that are each translated by themselves. */
export const spoken = (parts: (string | number | null | undefined | false)[]) => parts.filter(Boolean).map((p) => tr(String(p))).join(', ');

/**
 * Fills a template from the table directly: trf('{0} for {1}', a, b).
 * Use it where code joins words itself, so the word order can change by language.
 */
export function trf(key: string, ...values: (string | number)[]): string {
  const template = (lang !== 'en' && table[key]?.[lang]) || key;
  return template.replace(/\{(\d+)\}/g, (_, n) => String(values[Number(n)] ?? ''));
}
