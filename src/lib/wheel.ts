import { Platform } from 'react-native';

/** The nearest part of the page around this element that can scroll up and down. */
function scrollerOf(start: Element | null): Element | null {
  for (let el = start; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

/**
 * A browser turns the mouse wheel into scrolling only while the mouse is over the page itself. Buttons, titles
 * and bars that float over the page would swallow it, and the mouse rests on one right after pressing "Next".
 * This hands the wheel on to the page underneath. Returns what stops it again.
 */
export function wheelAnywhere(): (() => void) | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !document.elementsFromPoint) return;
  /** Where the last turns of the wheel are taking the page, so quick turns add up. */
  let going: { page: Element; to: number; at: number } | null = null;
  const onWheel = (e: WheelEvent) => {
    const over = e.target instanceof Element ? e.target : null;
    // Ctrl and the wheel zooms the browser; sideways turns belong to rows that scroll sideways.
    if (!over || e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (over.closest('[role=dialog],[role=alertdialog],[aria-modal=true]') || scrollerOf(over)) return;
    let page: Element | null = null;
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) if ((page = scrollerOf(el))) break;
    if (!page) return;
    const turn = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? page.clientHeight : 1);
    const from = going && going.page === page && e.timeStamp - going.at < 300 ? going.to : page.scrollTop;
    const to = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, from + turn));
    going = { page, to, at: e.timeStamp };
    // A touchpad sends many small steps, which are smooth by themselves.
    const glide = Math.abs(turn) >= 50 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Not scrollTo(): React Native puts its own function with other options under that name.
    page.scroll({ top: to, behavior: glide ? 'smooth' : 'auto' });
  };
  window.addEventListener('wheel', onWheel, { passive: true });
  return () => window.removeEventListener('wheel', onWheel);
}
