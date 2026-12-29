import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { ARC, ARC_LENGTH, ARC_WIDTH, BASE, BOX, CROSS, CROSS_BASE, H, LAYERS, partOf, TRACK, W, type Layer, type LotusProps } from '@/components/lotus-shape';
import { HIDDEN } from '@/lib/a11y';
import { tr } from '@/lib/i18n';
import { colors } from '@/theme';

// The flower on phones. Browsers draw it with CSS (lotus.web.tsx).

function PetalLayer({ layer, open }: { layer: Layer; open: SharedValue<number> }) {
  const { turn, from, to, grow } = layer;
  // Transform and opacity only, on the UI thread: no layout, no redraw, smooth while the app is busy.
  const move = useAnimatedStyle(() => {
    const t = partOf(open.get(), from, to);
    return {
      opacity: turn === 0 ? 1 : Math.min(1, t * 4),
      transform: [{ rotate: `${turn * (1 - t)}deg` }, { scale: grow + (1 - grow) * t }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.base, move]}>
      <Svg width="100%" height="100%" viewBox={BOX}>
        <Path d={layer.d} fill={layer.fill} />
      </Svg>
    </Animated.View>
  );
}

const APath = Animated.createAnimatedComponent(Path);

function Arch({ open, from, track }: { open: SharedValue<number>; from: number; track?: boolean }) {
  const draw = useAnimatedProps(() => ({ strokeDashoffset: ARC_LENGTH * (1 - partOf(open.get(), from, 0.95)) }));
  const cross = useAnimatedStyle(() => {
    const t = partOf(open.get(), 0.76, 1);
    return { opacity: t, transform: [{ scale: 0.5 + 0.5 * t }] };
  });
  return (
    <>
      <View style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox={BOX}>
          {track ? <Path d={ARC} stroke={colors.sage} strokeOpacity={TRACK} strokeWidth={ARC_WIDTH} fill="none" /> : null}
          <APath d={ARC} stroke={colors.sage} strokeWidth={ARC_WIDTH} fill="none" strokeDasharray={[ARC_LENGTH, ARC_LENGTH]} animatedProps={draw} />
        </Svg>
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.crossBase, cross]}>
        <Svg width="100%" height="100%" viewBox={BOX}>
          <Path d={CROSS} fill={colors.sage} />
        </Svg>
      </Animated.View>
    </>
  );
}

/** The mark at any moment between a closed bud (0) and the full logo (1), for whoever moves it. */
export function LotusMark({ open, size, archFrom = 0.3, track }: Omit<LotusProps, 'open'> & { open: SharedValue<number> }) {
  return (
    <View style={{ width: size, height: (size * H) / W }} {...HIDDEN} pointerEvents="none">
      <Arch open={open} from={archFrom} track={track} />
      {LAYERS.map((l) => (
        <PetalLayer key={l.d} layer={l} open={open} />
      ))}
    </View>
  );
}

/** The mark, which opens or closes by itself to where it is told. */
export function Lotus({ open, ...props }: LotusProps) {
  const now = useSharedValue(useReducedMotion() ? open : 0);
  useEffect(() => {
    now.set(withTiming(open, { duration: 1100, easing: Easing.bezier(0.3, 0.6, 0.2, 1) }));
  }, [open, now]);
  return <LotusMark open={now} {...props} />;
}

const ease = Easing.bezier(0.22, 0.8, 0.24, 1);

/** Opens the flower once, then lets it breathe while the app is still working. */
export function LotusLoader({ size = 132, label }: { size?: number; label?: string }) {
  const still = useReducedMotion();
  const open = useSharedValue(still ? 1 : 0);
  const shown = useSharedValue(0);
  useEffect(() => {
    // Quick loads finish before this shows, so there is no flash.
    shown.set(withDelay(160, withTiming(1, { duration: 260, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never));
    if (still) return;
    open.set(
      withDelay(
        160,
        withSequence(withTiming(1, { duration: 1500, easing: ease }), withRepeat(withTiming(0.5, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true))
      )
    );
    return () => cancelAnimation(open);
  }, [open, shown, still]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <Animated.View style={[{ alignItems: 'center' }, fade]} accessible accessibilityRole="progressbar" accessibilityLabel={tr(label ?? 'Loading')}>
      <LotusMark open={open} size={size} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { transformOrigin: ['50%', `${BASE}%`, 0] },
  crossBase: { transformOrigin: ['50%', `${CROSS_BASE}%`, 0] },
});
