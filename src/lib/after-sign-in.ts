// Where to go once someone has signed in. A link to a booking opens that booking after
// the sign-in screen, and a carer or doctor who joins goes straight to their own form.
import { router, type Href } from 'expo-router';

import { ownLink } from './links';
import { markSignedInBefore, signedInBefore } from './prefs';

let wanted: { path: string; uid: string | null } | null = null;
let leaving = false;
let busy = false;

/** Remember a page for after signing in. `uid`: whose page it was, when we know; nobody else is sent there. */
export function openLater(path: string | null, uid: string | null = null) {
  if (leaving && path) return;
  const own = ownLink(path);
  wanted = own ? { path: own, uid } : null;
}

/** What someone joins for. Everybody can use the family side; it is where a new account starts. */
export type Joining = 'family' | 'carer' | 'doctor';
const FROM_HOMEPAGE: [start: string, as: Joining][] = [
  ['/provider/apply', 'carer'], // "Apply as a carer"
  ['/desk', 'doctor'], // "I'm a doctor"
  ['/doctors', 'family'], // "Find a doctor"
];

/** Which button on the homepage brought someone here, on a device nobody has signed in on: they need a new account first. */
export function comesToJoin(): Joining | null {
  if (!wanted || wanted.uid || signedInBefore()) return null;
  const { path } = wanted;
  return FROM_HOMEPAGE.find(([start]) => path.startsWith(start))?.[1] ?? null;
}

const TABS = ['/', '/carers', '/doctors', '/work', '/bookings', '/inbox', '/account'];

/** Someone pressed "Sign out": whoever signs in next starts on Home, not on the page this person left. */
export function forgetPages() {
  markSignedInBefore();
  wanted = null;
  leaving = true;
}

/** Opens Home, or the remembered page with Home behind it, so Back always leads somewhere. */
export function goInside(uid: string) {
  markSignedInBefore();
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
