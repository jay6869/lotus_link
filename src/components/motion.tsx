// How the app moves on a phone, with Reanimated on the screen's own thread. Browsers use motion.web.tsx and motion.css.
// Everything here jumps straight to the end when "Reduce motion" is on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated as Moving, Pressable, StyleSheet, useAnimatedValue, useWindowDimensions, View, type ViewProps } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';

import { FEEL, type AppearProps, type ArriveProps, type BesideProps, type GlideProps, type NudgeProps, type PressProps, type SlotProps, type ThumbProps } from '@/components/motion-types';
import { REPEATS, useOnce } from '@/lib/double-press';
import { spring } from '@/theme';

const down = { duration: 110, easing: Easing.out(Easing.quad) };

/** Anything that can be pressed. A quick second press is ignored (src/lib/double-press.ts), unless it `repeats`. */
export function Press({ children, feel, style, outer, shade, to, repeats, onPress, onPressIn, onPressOut, ...props }: PressProps) {
  const once = useOnce(onPress);
  const usual = FEEL[feel];
  const give = to ?? usual.give;
  const tint = shade ?? usual.shade;
  const held = useSharedValue(0);
  const face = useAnimatedStyle(() => ({ transform: [{ scale: 1 - (1 - give) * held.get() }] }));
  const cover = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, held.get())) }));
  const look = StyleSheet.flatten(style);
  return (
    <Pressable
      {...props}
      {...(repeats ? REPEATS : null)}
      onPress={repeats ? onPress : once}
      onPressIn={(e) => {
        held.set(withTiming(1, down));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        held.set(withSpring(0, spring.press));
        onPressOut?.(e);
      }}
      style={outer}>
      <Animated.View style={[style, face]}>
        {tint === 'transparent' ? null : <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, borderRadius: look?.borderRadius, borderCurve: look?.borderCurve }, cover]} />}
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Only a mouse gets these small signs; on a phone the finger covers them. */
export function Nudge({ kind: _, ...props }: NudgeProps) {
  return <View {...props} />;
}

/** Moves to a new place, size or strength instead of jumping there. */
export function Glide({ x = 0, y = 0, scale = 1, wide = 1, turn = 0, opacity, springy, after = 0, style, ...props }: GlideProps) {
  const at = useAnimatedStyle(() => {
    const go = (to: number) => withDelay(after, withSpring(to, springy ? spring.press : spring.slide));
    const place = { transform: [{ translateX: go(x) }, { translateY: go(y) }, { rotate: withDelay(after, withSpring(`${turn}deg`, spring.slide)) }, { scale: go(scale) }, { scaleX: go(wide) }] };
    return opacity === undefined ? place : { ...place, opacity: withDelay(after, withTiming(opacity, { duration: 180 })) };
  }, [x, y, scale, wide, turn, opacity, springy, after]);
  return <Animated.View {...props} style={[style, at]} />;
}

/**
 * The highlight behind the chosen tab or segment. Its leading edge moves first and the
 * trailing edge catches up, so it stretches like a drop of water.
 */
export function Thumb({ index, count, width, style, children }: ThumbProps) {
  const item = width / Math.max(1, count);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const last = useRef<{ index: number; item: number } | null>(null);
  useEffect(() => {
    if (!item) return;
    const l = index * item;
    const r = l + item;
    const before = last.current;
    last.current = { index, item };
    if (!before || before.item !== item) {
      // First layout or a resize: be in place, don't travel.
      left.set(l);
      right.set(r);
      return;
    }
    const lead = { ...spring.slide, stiffness: 420 };
    const trail = { ...spring.slide, stiffness: 190 };
    const forward = index > before.index;
    left.set(withSpring(l, forward ? trail : lead));
    right.set(withSpring(r, forward ? lead : trail));
  }, [index, item, left, right]);
  const place = useAnimatedStyle(() => {
    // It never leaves its track, however far the springs swing.
    const l = Math.max(0, left.get());
    return { transform: [{ translateX: l }], width: Math.max(0, Math.min(width, right.get()) - l) };
  });
  if (!item || index < 0) return null;
  return (
    <Animated.View pointerEvents="none" style={[s.thumb, place]}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** Room for a small sign that comes and goes, such as the tick of a chip. What stands next to it slides over. */
export function Slot({ open, width, style, children }: SlotProps) {
  const size = useAnimatedStyle(() => ({ width: withTiming(open ? width : 0, { duration: 200 }), opacity: withTiming(open ? 1 : 0, { duration: 160 }) }), [open, width]);
  return <Animated.View style={[{ overflow: 'hidden' }, style, size]}>{children}</Animated.View>;
}

/** Two buttons in a line, the second twice as wide. */
export function Beside({ before, children }: BesideProps) {
  return (
    <View style={s.line}>
      {before ? <View style={{ flex: 1 }}>{before}</View> : null}
      <View style={{ flex: 2 }}>{children}</View>
    </View>
  );
}

/** Something that turns up while the page is already there. Where a phone's animations are switched off, it is just there. */
export function Appear({ still, ...props }: AppearProps) {
  const calm = useReducedMotion();
  const [comes] = useState(!still && !calm);
  if (comes) return <Coming {...props} />;
  const { kind: _, leaving: __, ...rest } = props;
  return <View {...rest} />;
}

/**
 * With React Native's own animations, not with Reanimated's `entering`. On Android that one loses its last step when a
 * slow phone needs longer for a single picture than the whole entrance takes, and then the part stays invisible for
 * good. These end with a new render, so they always arrive.
 */
function Coming({ kind = 'rise', leaving: _, style, ...props }: Omit<AppearProps, 'still'>) {
  const { height } = useWindowDimensions();
  const on = useAnimatedValue(0);
  useEffect(() => {
    const useNativeDriver = true;
    const coming =
      kind === 'pop' ? Moving.spring(on, { toValue: 1, ...spring.press, useNativeDriver })
      : kind === 'sheet' ? Moving.spring(on, { toValue: 1, mass: 0.8, damping: 22, stiffness: 220, useNativeDriver })
      : Moving.timing(on, { toValue: 1, duration: kind === 'dialog' ? 200 : 320, useNativeDriver });
    coming.start();
    return () => coming.stop();
  }, [kind, on]);
  const from = (y: number) => [{ translateY: on.interpolate({ inputRange: [0, 1], outputRange: [y, 0] }) }];
  const now =
    kind === 'pop' ? { transform: [{ scale: on }] }
    : kind === 'sheet' ? { transform: from(height) }
    : kind === 'rise' ? { opacity: on, transform: from(8) }
    : { opacity: on };
  return <Moving.View {...props} style={[style, now]} />;
}

/** An answer that opens under its question. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return open ? <Appear>{children}</Appear> : null;
}

/** Something that is going on right now: a few slow pulses, then it rests. */
export function Pulse({ style, ...props }: ViewProps) {
  const strength = useSharedValue(1);
  useEffect(() => {
    strength.set(withRepeat(withTiming(0.3, { duration: 900, easing: Easing.inOut(Easing.quad) }), 12, true));
  }, [strength]);
  const now = useAnimatedStyle(() => ({ opacity: strength.get() }));
  return <Animated.View {...props} style={[style, now]} />;
}

// A phone moves its pages in by itself, so their parts stay still.
export const useArriveAgain = () => () => {};
export const STAYS: object | null = null;
export const part = (_: number): object | null => null;
export function Arrive({ list: _, last: __, ...props }: ArriveProps) {
  return <View {...props} />;
}

const s = StyleSheet.create({ thumb: { position: 'absolute', top: 0, bottom: 0, left: 0 }, line: { flexDirection: 'row', alignItems: 'center', gap: 12 } });
