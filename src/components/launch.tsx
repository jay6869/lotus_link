import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { LotusMark } from '@/components/lotus';
import { colors } from '@/theme';

const BLOOM = 1400;
const LEAVE = 420;
/** The bud on the system splash screen is this wide (imageWidth in app.json), so the hand-over can't be seen. */
const SPLASH_WIDTH = 200;

/**
 * Opening the app: the system splash shows a closed bud; this takes over on the same spot,
 * opens the flower into the logo, then clears to the first screen once it is ready.
 */
export function Launch({ ready }: { ready: boolean }) {
  const still = useReducedMotion();
  const open = useSharedValue(still ? 1 : 0);
  const leave = useSharedValue(0);
  const [bloomed, setBloomed] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!bloomed || !ready) return;
    leave.set(withTiming(1, { duration: LEAVE, easing: Easing.out(Easing.quad) }));
    const t = setTimeout(() => setGone(true), LEAVE + 40);
    return () => clearTimeout(t);
  }, [bloomed, ready, leave]);

  const page = useAnimatedStyle(() => ({ opacity: 1 - leave.get() }));
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: 1 + leave.get() * 0.12 }] }));

  function start() {
    SplashScreen.hideAsync().catch(() => {});
    if (!still) open.set(withTiming(1, { duration: BLOOM, easing: Easing.bezier(0.3, 0.55, 0.3, 1) }));
    setTimeout(() => setBloomed(true), still ? 300 : BLOOM + 120);
  }

  if (gone) return null;
  return (
    <Animated.View onLayout={start} style={[StyleSheet.absoluteFill, styles.page, page]} accessible accessibilityRole="progressbar" accessibilityLabel="Lotus Link">
      <Animated.View style={mark}>
        <LotusMark open={open} size={SPLASH_WIDTH} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ page: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' } });
