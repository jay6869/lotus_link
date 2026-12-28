// On a computer the leaf shadows on the wall sway a little, as if a window was open behind you.
// They are two see-through pictures over the plain wall, moved by CSS (leaves.css), so the app itself does nothing for it.
import './leaves.css';

import { useEffect, useRef, useSyncExternalStore } from 'react';

const COMPUTER = '(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
const asked = typeof matchMedia === 'undefined' ? null : matchMedia(COMPUTER);
function watch(changed: () => void) {
  asked?.addEventListener?.('change', changed);
  return () => asked?.removeEventListener?.('change', changed);
}

/** Whether this screen gets them. Phones, small windows and people who asked for less motion see the still picture. */
export const useLeaves = () => useSyncExternalStore(watch, () => !!asked?.matches, () => false);

/** A picture from the app's own files is an address, or an address with a size. */
const address = (picture: string | { uri: string }) => (typeof picture === 'string' ? picture : picture.uri);
const FAR = address(require('@/assets/images/leaves-far.webp'));
const NEAR = address(require('@/assets/images/leaves-near.webp'));

/** Nobody is looking after this long without a touch of the mouse or a key. */
const AWAY = 60_000;
/** A computer that needs longer than this for a picture on the screen can't draw them smoothly. */
const SLOW_FRAME = 24;

/** Lies over the plain wall and covers the window the same way. */
export function Leaves({ width, height }: { width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rest = (on: boolean) => box.current?.classList.toggle('rest', on);
    let last = Date.now();
    let tired = false;
    const here = () => {
      if (Date.now() - last > AWAY && !tired) rest(false);
      last = Date.now();
    };
    const EVENTS = ['pointermove', 'pointerdown', 'wheel', 'keydown'];
    EVENTS.forEach((e) => addEventListener(e, here, { passive: true }));
    const look = setInterval(() => Date.now() - last > AWAY && rest(true), 10_000);
    // Once the page has settled: does this computer keep up? If not they stay where they are.
    let frame = 0;
    const gaps: number[] = [];
    let before = 0;
    const measure = (now: number) => {
      if (before) gaps.push(now - before);
      before = now;
      if (gaps.length < 60) frame = requestAnimationFrame(measure);
      else if (gaps.sort((a, b) => a - b)[30] > SLOW_FRAME) rest((tired = true));
    };
    const start = setTimeout(() => (frame = requestAnimationFrame(measure)), 4000);
    return () => {
      EVENTS.forEach((e) => removeEventListener(e, here));
      clearInterval(look);
      clearTimeout(start);
      cancelAnimationFrame(frame);
    };
  }, []);
  const wide = Math.max(width, height * 1.6);
  return (
    <div ref={box} className="leaves" style={{ width: wide, height: wide / 1.6 }}>
      <img className="far" src={FAR} alt="" />
      <img className="near" src={NEAR} alt="" />
    </div>
  );
}
