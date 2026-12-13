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
