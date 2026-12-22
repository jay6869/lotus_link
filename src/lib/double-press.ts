// Many people double-click everything. The second press would answer the question the first one
// opened, press whatever now lies in the same place on the next page, or open a page twice.
import { useRef } from 'react';
import { Platform } from 'react-native';

/** Two presses closer together than this are one press. */
export const QUICK_MS = 400;
const NEAR_PX = 24;

/** For a control people press quickly many times, such as + and −. */
export const REPEATS: object | null = Platform.OS === 'web' ? { dataSet: { repeats: 'yes' } } : null;
/** Text boxes and maps have their own use for a double click. */
const FREE = ['input', 'textarea', '[data-repeats]', '.maplibregl-map'].join();

/** Ignores the second click anywhere in the page, whatever is there by then. Browsers only; returns how to stop. */
export function ignoreSecondClick() {
  if (Platform.OS !== 'web') return;
  let last = { at: -QUICK_MS, x: 0, y: 0 };
  const onClick = (e: MouseEvent) => {
    if (!e.detail) return; // Pressed with a key, or by a screen reader.
    const second = e.timeStamp - last.at < QUICK_MS && Math.abs(e.clientX - last.x) < NEAR_PX && Math.abs(e.clientY - last.y) < NEAR_PX;
    if (second && !(e.target as Element | null)?.closest(FREE)) {
      e.preventDefault();
      e.stopPropagation();
    } else last = { at: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  window.addEventListener('click', onClick, true);
  return () => window.removeEventListener('click', onClick, true);
}

/** Ignores a quick second press of one control. On a phone it can land before the next page covers the button. */
export function useOnce<A extends unknown[]>(press: ((...args: A) => void) | null | undefined) {
  const last = useRef(0);
  if (!press) return undefined;
  return (...args: A) => {
    const now = Date.now();
    if (now - last.current < QUICK_MS) return;
    last.current = now;
    press(...args);
  };
}
