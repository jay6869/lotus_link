import './supabase'; // installs localStorage on native (expo-sqlite)

const WELCOME_KEY = 'lotus.welcome.seen';

export function welcomeSeen(): boolean {
  try {
    return globalThis.localStorage?.getItem(WELCOME_KEY) === '1';
  } catch {
    return true;
  }
}

export function markWelcomeSeen() {
  try {
    globalThis.localStorage?.setItem(WELCOME_KEY, '1');
  } catch {
    // Not important if it fails: the intro just shows again.
  }
}

const KNOWN_KEY = 'lotus.signed.in.before';

/** True once anyone has signed in on this device, so they have an account already. */
export function signedInBefore(): boolean {
  try {
    return globalThis.localStorage?.getItem(KNOWN_KEY) === '1';
  } catch {
    return true;
  }
}

export function markSignedInBefore() {
  try {
    globalThis.localStorage?.setItem(KNOWN_KEY, '1');
  } catch {
    // Not important if it fails: the homepage's buttons offer a new account first.
  }
}

const AWAY_KEY = 'lotus.reviewer.away';

/** True while this reviewer has switched to the family or carer side on this device. */
export function reviewerAway(userId: string): boolean {
  try {
    return globalThis.localStorage?.getItem(AWAY_KEY) === userId;
  } catch {
    return false;
  }
}

/** Pass null to start on the review side again. */
export function setReviewerAway(userId: string | null) {
  try {
    if (userId) globalThis.localStorage?.setItem(AWAY_KEY, userId);
    else globalThis.localStorage?.removeItem(AWAY_KEY);
  } catch {
    // Not important if it fails: the reviewer starts on the review side.
  }
}
