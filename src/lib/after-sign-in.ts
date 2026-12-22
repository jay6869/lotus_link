// Where to go once someone has signed in. A link to a booking opens that booking after
// the sign-in screen, and someone who joins to work goes straight to the application.
import { router, type Href } from 'expo-router';

let wanted: { path: string; uid: string | null } | null = null;
let leaving = false;
let busy = false;

/** Remember a page for after signing in. `uid`: whose page it was, when we know; nobody else is sent there. */
export function openLater(path: string | null, uid: string | null = null) {
  if (leaving && path) return;
  wanted = path && path.startsWith('/') && !path.startsWith('//') ? { path, uid } : null;
}

const TABS = ['/', '/carers', '/work', '/bookings', '/inbox', '/account'];

/** Someone pressed "Sign out": whoever signs in next starts on Home, not on the page this person left. */
export function forgetPages() {
  wanted = null;
  leaving = true;
}

/** Opens Home, or the remembered page with Home behind it, so Back always leads somewhere. */
export function goInside(uid: string) {
  const to = wanted && (!wanted.uid || wanted.uid === uid) ? wanted.path : '/';
  wanted = null;
  leaving = false;
  busy = true;
  const isTab = TABS.includes(to.split(/[?#]/)[0]);
  router.replace((isTab && to !== '/' ? to : '/(tabs)') as Href);
  if (!isTab) router.push(to as Href);
}

/** True from the moment someone signs in until the next page is there, so nothing sends them on twice. */
export const isSigningIn = () => busy;
export const setSigningIn = (v: boolean) => {
  busy = v;
};
