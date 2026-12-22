// Phone numbers, however people type them: 077 123 4567, 077-1234567, 0771234567,
// 771234567, +94 77 123 4567, 0094771234567 and +94 (0)77 123 4567 are the same number.
// They are saved as 0771234567. A family living abroad can use its own number, with the
// country code (+44 …), which is saved with the +.

export const PHONE_HINT = 'Enter a phone number with 10 digits, for example 077 123 4567.';

/** The number as we save it, or null when it can't be a phone number. */
export function cleanPhone(typed?: string | null): string | null {
  const text = (typed ?? '').trim();
  if (!text || /[^\d\s().+/-]/.test(text)) return null;
  const plus = text.startsWith('+') || text.startsWith('00');
  let d = text.replace(/\D/g, '');
  if (text.startsWith('00')) d = d.slice(2);
  const lk = d.match(/^94(0?)([1-9]\d{8})$/);
  if (lk) return `0${lk[2]}`;
  if (plus) return !d.startsWith('94') && /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : null;
  if (/^0[1-9]\d{8}$/.test(d)) return d;
  return /^[1-9]\d{8}$/.test(d) ? `0${d}` : null;
}

/** +94771234567 for a Sri Lankan mobile, or null (sign-in codes are sent there only). */
export function toE164(typed: string): string | null {
  const n = cleanPhone(typed);
  return n && /^07\d{8}$/.test(n) ? `+94${n.slice(1)}` : null;
}

/** 077 123 4567: easier to read out and to type into another phone. */
export function showPhone(saved?: string | null): string {
  const n = cleanPhone(saved);
  if (!n) return saved ?? '';
  return n.startsWith('0') ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n;
}
