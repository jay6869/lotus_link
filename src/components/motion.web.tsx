// How the app moves in a browser. This file only names things (data-press, data-glide, …); motion.css moves them,
// beside the program, so they stay smooth while the next page is being put together.
import './motion.css';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';

import { FEEL, type AppearProps, type ArriveProps, type BesideProps, type GlideProps, type NudgeProps, type PressProps, type SlotProps, type ThumbProps } from '@/components/motion-types';
import { useOnce } from '@/lib/double-press';

/** Names something for motion.css. */
const named = (data: Record<string, string | undefined>) => ({ dataSet: data }) as object;

/** Even the quickest click, tap or key is seen this long. */
const SEEN = { mouse: 110, finger: 150, key: 110 };
const ENDS = ['pointerup', 'pointercancel', 'keyup'];
let latest: Event | undefined;
let letGo: (() => void) | undefined;

/**
 * Marks what is being pressed (data-held). The browser's own `:active` won't do: with a finger it comes only
 * after the finger is lifted, and it marks everything around the control as well.
 */
function mark(control: HTMLElement, by: keyof typeof SEEN) {
  letGo?.();
  if (control.getAttribute('aria-disabled') === 'true') return;
  const since = performance.now();
  control.setAttribute('data-held', by);
  const hide = () => control.removeAttribute('data-held');
  const end = (e?: Event) => {
    for (const name of ENDS) removeEventListener(name, end, true);
    letGo = undefined;
    // Cancelled: it became a scroll.
    if (!e || e.type === 'pointercancel') return hide();
    setTimeout(hide, Math.max(0, SEEN[by] - (performance.now() - since)));
  };
  letGo = end;
  for (const name of ENDS) addEventListener(name, end, true);
}

function hold(e: PointerEvent<HTMLElement>) {
  // The innermost control hears it first, so of a heart on a card only the heart gives.
  if (e.button || latest === e.nativeEvent) return;
  latest = e.nativeEvent;
  mark(e.currentTarget, e.pointerType === 'mouse' ? 'mouse' : 'finger');
}

/** Enter and the space bar press as well. */
function key(e: KeyboardEvent<HTMLElement>) {
  if (e.target === e.currentTarget && !e.repeat && (e.key === 'Enter' || e.key === ' ')) mark(e.currentTarget, 'key');
}

/** The light on a filled button is where the mouse or the finger is. */
function light(e: PointerEvent<HTMLElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  const face = (e.currentTarget.firstElementChild as HTMLElement | null)?.style;
  face?.setProperty('--x', `${Math.round(e.clientX - box.left)}px`);
  face?.setProperty('--y', `${Math.round(e.clientY - box.top)}px`);
}
const HELD = { onPointerDown: hold, onKeyDownCapture: key } as object;
const HELD_LIT = {
  onKeyDownCapture: key,
  onPointerDown: (e: PointerEvent<HTMLElement>) => {
    light(e);
    hold(e);
  },
  onPointerMove: light,
} as object;

/** Anything that can be pressed. A quick second press is ignored (src/lib/double-press.ts), unless it `repeats`. */
export function Press({ children, feel, style, outer, shade, to, repeats, onPress, ...props }: PressProps) {
  const once = useOnce(onPress);
  const usual = FEEL[feel];
  return (
    <Pressable {...props} {...named({ press: feel, repeats: repeats ? 'yes' : undefined })} {...(feel === 'solid' ? HELD_LIT : HELD)} onPress={repeats ? onPress : once} style={outer}>
      <View {...named({ face: '' })} style={[style, { '--give': String(to ?? usual.give), '--shade': shade ?? usual.shade } as object]}>
        {children}
      </View>
    </Pressable>
  );
}

export function Nudge({ kind, ...props }: NudgeProps) {
  return <View {...props} {...named({ nudge: kind })} />;
}

/** Moves to a new place, size or strength instead of jumping there. */
export function Glide({ x = 0, y = 0, scale = 1, wide = 1, turn = 0, opacity, springy, after, style, ...props }: GlideProps) {
  const transform = [{ translateX: x }, { translateY: y }, { rotate: `${turn}deg` }, { scale }, { scaleX: wide }];
  const at = { opacity, transform, transitionDelay: after ? `${after}ms` : undefined };
  return <View {...props} {...named({ glide: springy ? 'springy' : '' })} style={[style, at as object]} />;
}

/** The highlight behind the chosen tab or segment. It never leaves its track, and stretches only when it travels. */
export function Thumb({ index, count, style, children }: ThumbProps) {
  const [start] = useState(index);
  const [moved, setMoved] = useState(false);
  if (index !== start && !moved) setMoved(true);
  if (index < 0) return null;
  return (
    <View pointerEvents="none" {...named({ glide: 'thumb' })} style={[s.thumb, { width: `${100 / Math.max(1, count)}%`, transform: [{ translateX: `${index * 100}%` }] }]}>
      <View {...named({ stretch: moved ? (index % 2 ? 'odd' : 'even') : undefined })} style={[StyleSheet.absoluteFill, style]}>
        {children}
      </View>
    </View>
  );
}

/** Room for a small sign that comes and goes, such as the tick of a chip. What stands next to it slides over. */
export function Slot({ open, width, style, children }: SlotProps) {
  return (
    <View {...named({ slot: open ? 'open' : '' })} style={[{ width: open ? width : 0 }, style]}>
      {children}
    </View>
  );
}

/** Two buttons in a line, the second twice as wide. The first one comes and goes from under the second. */
export function Beside({ before, children }: BesideProps) {
  // The one that goes stays until the other one lies over it.
  const [shown, setShown] = useState(before);
  const [going, setGoing] = useState<ReactNode>(null);
  if (before !== shown) {
    setShown(before);
    setGoing(before ? null : shown);
  }
  useEffect(() => {
    if (!going) return;
    const gone = setTimeout(() => setGoing(null), 440);
    return () => clearTimeout(gone);
  }, [going]);
  return (
    <View style={s.line}>
      <View {...named({ beside: before ? 'on' : '' })} aria-hidden={!before} pointerEvents={before ? 'auto' : 'none'}>
        {before ?? going}
      </View>
      <View style={{ flex: 1, zIndex: 1 }}>{children}</View>
    </View>
  );
}

/** Something that turns up while the page is already there. */
export function Appear({ kind = 'rise', still, leaving, ...props }: AppearProps) {
  return <View {...props} {...named({ appear: still ? undefined : kind, leaving: leaving ? '' : undefined })} />;
}

/** An answer that opens under its question. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <View {...named({ fold: open ? 'open' : '' })}>
      <View>{children}</View>
    </View>
  );
}

/** Something that is going on right now: a few slow pulses, then it rests. */
export function Pulse(props: ViewProps) {
  return <View {...props} {...named({ live: '' })} />;
}

const Again = createContext(() => {});
/** For a page that shows something new without being a new page, such as the next step of a form. */
export const useArriveAgain = () => useContext(Again);
/** What stays in place meanwhile, such as the heading of that form. */
export const STAYS = named({ stay: '' });
/** The first lines of a list come in one after the other. */
export const part = (n: number) => (n < 8 ? named({ part: String(Math.min(n, 5)) }) : null);

/**
 * The parts of a page come in one after the other when it opens. The name is taken away again once they are in,
 * so nothing repeats when somebody comes back to the page, or when a part of it is added later.
 */
export function Arrive({ list, last, ...props }: ArriveProps) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [now, setNow] = useState<'page' | 'again' | null>('page');
  const again = useCallback(() => setNow('again'), []);
  useEffect(() => {
    if (!now) return;
    let here = true;
    const moving = (box.current as unknown as HTMLElement).getAnimations?.({ subtree: true }) ?? [];
    const coming = moving.filter((a) => /^(arrive|fade)$/.test((a as CSSAnimation).animationName));
    Promise.allSettled(coming.map((a) => a.finished)).then(() => here && setNow(null));
    return () => {
      here = false;
    };
  }, [now]);
  return (
    <Again value={again}>
      <View {...props} ref={box} {...named({ arrive: now ? (list ? 'list' : last ? 'last' : now) : undefined })} />
    </Again>
  );
}

const s = StyleSheet.create({ thumb: { position: 'absolute', top: 0, bottom: 0, left: 0 }, line: { flexDirection: 'row', alignItems: 'center' } });
