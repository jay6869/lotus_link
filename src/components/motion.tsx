import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { REPEATS, useOnce } from '@/lib/double-press';
import { spring } from '@/theme';

/** A button that gives a little under the finger. Springs jump straight to the end when "Reduce motion" is on. */
export function Springy({
  children,
  outer,
  to = 0.965,
  repeats,
  onPress,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, 'children'> & { children?: ReactNode; /** Layout of the whole control (flex, alignSelf). */ outer?: StyleProp<ViewStyle>; to?: number; /** Meant to be pressed quickly many times, such as + and −. */ repeats?: boolean }) {
  const once = useOnce(onPress);
  const scale = useSharedValue(1);
  const move = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={[outer, move]}>
      <Pressable
        {...props}
        {...(repeats ? REPEATS : null)}
        onPress={repeats ? onPress : once}
        onPressIn={(e) => {
          scale.set(withSpring(to, spring.press));
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          scale.set(withSpring(1, spring.press));
          onPressOut?.(e);
        }}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * The highlight behind the chosen tab or segment. Its leading edge moves first and the
 * trailing edge catches up, so it stretches like a drop of water.
 */
export function SlidingThumb({ index, count, width, style, children }: { index: number; count: number; width: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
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
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: left.get() }], width: Math.max(0, right.get() - left.get()) }));
  if (!item || index < 0) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.thumb, Platform.OS === 'web' ? ({ willChange: 'transform' } as object) : null, place]}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ thumb: { position: 'absolute', top: 0, bottom: 0, left: 0 } });
