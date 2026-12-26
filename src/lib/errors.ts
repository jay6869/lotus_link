// Turns whatever went wrong into a sentence a family or a carer can act on.
//
// The server answers in its own language ("new row for relation … violates check
// constraint"), and nobody using the app should ever see that. Sentences we wrote
// ourselves, in the app or in the database (raise exception), pass through as they are.

/** Nothing came back at all: no internet, or the server can't be reached. */
export const OFFLINE = "Can't reach Lotus Link. Check your internet connection and try again.";
/** A booking, request or person that was removed, or an address that was typed wrong. Trying again won't help. */
export const GONE = "This isn't here any more. It may have been removed, or the link is wrong.";
const OURS = 'Something went wrong on our side. Try again in a moment.';

type Raw = { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown };

const NO_CONNECTION = /failed to fetch|fetch failed|load failed|network ?request failed|networkerror|network error|timed? ?out|aborted|err_internet/i;

/** Codes and wording from sign-in, the database and file storage, first match wins. */
const KNOWN: [test: RegExp, text: string][] = [
  // Sign-in
  [/invalid login credentials|invalid_credentials/i, 'That email and password do not match. Try again or create an account.'],
  [/user already registered|already been registered|user_already_exists|email_exists/i, 'There is already an account with this email. Sign in instead, or use "Forgot password?".'],
  [/phone_exists/i, 'There is already an account with this number. Sign in instead.'],
  [/email not confirmed|email_not_confirmed/i, 'Confirm your email first: open the link we sent you, then sign in.'],
  [/validate email|email_address_invalid|email address .* is invalid|email_address_not_authorized/i, "We can't send email to that address. Check the spelling, or use another one."],
  [/same_password|should be different from the old/i, 'Choose a password that is different from your old one.'],
  [/current_password_invalid|current_password_required|current password/i, 'That is not your current password.'],
  [/weak_password|password should be|password is known to be weak|pwned/i, 'Choose a stronger password. Use at least 8 characters that are hard to guess.'],
  [/rate limit|rate_limit|too many requests|only request this after|\b429\b/i, 'Too many tries. Wait a few minutes and try again.'],
  [/signups not allowed|signup is disabled|signup_disabled/i, 'New accounts are closed at the moment. Try again later.'],
  [/jwt|refresh token|refresh_token|session_not_found|session from session_id|auth session missing|not signed in|PGRST30[0-3]/i, 'You have been signed out. Sign in again to go on.'],
  // Database
  [/PGRST116|22P02|23503/, GONE],
  [/2200[78]|date\/time field/i, "That date doesn't exist. Check the day, month and year."],
  [/patient_age/i, 'Check the age. It needs to be between 0 and 120.'],
  [/care_logs_body/i, 'Keep each note under 1,000 characters.'],
  [/messages_body/i, 'Keep each message under 2,000 characters.'],
  [/23505|duplicate key|already exists/i, 'This is already saved.'],
  [/23514|23502|22003|22001|violates check constraint|out of range|null value in column/i, "Some of these details can't be saved. Check what you typed and try again."],
  [/42501|permission denied|row-level security|unauthorized|\b403\b/i, "This account can't do that. Sign out and in again, then try once more."],
  // Photos and documents
  [/exceeded the maximum allowed size|payload too large|entity too large|\b413\b/i, 'That file is too big. Choose a smaller photo.'],
  [/mime type|invalid_mime|unsupported (?:media|file)/i, "That kind of file can't be used. Choose a photo (JPG or PNG)."],
];

/** Our own sentences start like a sentence, end like one and hold no code words. */
const written = (text: string) => /^[A-Z“"]/.test(text) && (/[.?!]"?$/.test(text) || text.startsWith('Please add: ')) && !/[_{}<>=;]|relation "|column|syntax|constraint|undefined|null value|JSON|function|TypeError|Error:/.test(text);

export function errorText(e: unknown): string {
  if (!e) return OURS;
  const raw: Raw = typeof e === 'string' ? { message: e } : (e as Raw);
  const message = typeof raw.message === 'string' ? raw.message : '';
  const code = String(raw.code ?? '');
  // The database raises our own sentences with this code.
  if (code === 'P0001' && message) return message;
  if (NO_CONNECTION.test(message) || raw.name === 'AuthRetryableFetchError') return OFFLINE;
  const all = `${message} ${code} ${String(raw.status ?? '')} ${String(raw.statusCode ?? '')}`;
  for (const [test, text] of KNOWN) if (test.test(all)) return text;
  return written(message) ? message : OURS;
}

export const isOffline = (e: unknown) => errorText(e) === OFFLINE;
