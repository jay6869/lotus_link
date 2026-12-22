import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius as radii, shadow } from '@/theme';

// ---------------------------------------------------------------------------
// The look: one still picture of a sunlit wall behind everything, and panes of
// glass over it. Cards don't blur anything live (the wall is already soft, so
// see-through white looks the same and scrolling stays fast on cheap phones).
// Only the few floating pieces (tab bar, footers, sheets) use real blur.
// ---------------------------------------------------------------------------

/** iOS 26 and later draw Apple's own Liquid Glass. */
const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** True when the phone is set to "Reduce transparency": glass becomes solid. */
function useSolid() {
  const [solid, setSolid] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then(setSolid)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setSolid);
    return () => sub.remove();
  }, []);
  return solid;
}

/** A floating pane of glass: the tab bar, footers, the message box, sheets, header buttons. */
export function Glass({
  children,
  style,
  radius = radii.xl,
  interactive,
  onLayout,
  float = true,
  dense,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** iOS 26: the glass reacts to touch. */
  interactive?: boolean;
  onLayout?: (e: LayoutChangeEvent) => void;
  float?: boolean;
  /** Sheets: less see-through, because a lot of text sits on them. */
  dense?: boolean;
}) {
  const solid = useSolid();
  const shape: ViewStyle = { borderRadius: radius, borderCurve: 'continuous' };
  const lift: ViewStyle | null = float ? { boxShadow: shadow.float } : null;

  if (LIQUID && !solid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} onLayout={onLayout} style={[shape, style]}>
        {children}
      </GlassView>
    );
  }
  const paint = solid ? s.solid : Platform.OS === 'web' ? s.web : Platform.OS === 'ios' ? null : s.android;
  return (
    <View onLayout={onLayout} style={[shape, lift, paint, dense && !solid ? s.dense : null, style]}>
      {Platform.OS === 'ios' && !solid ? <BlurView tint="systemThinMaterialLight" intensity={70} style={[StyleSheet.absoluteFill, shape, s.clip]} /> : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, s.rim]} />
      {children}
    </View>
  );
}

const Behind = createContext(false);

/** The tabs draw the wall once, behind all of them; screens inside don't draw it again. */
export function WallProvider({ children }: { children: ReactNode }) {
  return <Behind value={true}>{children}</Behind>;
}

/** The wall behind a screen. */
export function Wall() {
  const drawn = useContext(Behind);
  const { width, height } = useWindowDimensions();
  if (drawn) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, overflow: 'hidden' }]}>
      <Image
        source={width > 700 ? require('@/assets/images/wall-wide.webp') : require('@/assets/images/wall-phone.webp')}
        // A fixed size, so the wall doesn't move when the keyboard opens.
        style={{ position: 'absolute', top: 0, left: 0, width, height }}
        contentFit="cover"
        contentPosition="bottom left"
        cachePolicy="memory-disk"
        accessible={false}
      />
    </View>
  );
}

/** Content dissolves into the light as it slides under the status bar and header, instead of meeting a hard bar. */
export function EdgeFade({ height, side = 'top' }: { height: number; side?: 'top' | 'bottom' }) {
  if (height <= 0) return null;
  const wall = side === 'top' ? '250,245,239' : '236,229,217';
  const stops = [`rgba(${wall},0.97)`, `rgba(${wall},${side === 'top' ? 0.86 : 0.93})`, `rgba(${wall},0)`] as const;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={side === 'top' ? stops : [stops[2], stops[1], stops[0]]}
      locations={[0, 0.5, 1]}
      style={[{ position: 'absolute', left: 0, right: 0, height }, side === 'top' ? { top: 0 } : { bottom: 0 }]}
    />
  );
}

const s = StyleSheet.create({
  clip: { overflow: 'hidden' },
  solid: { backgroundColor: colors.solid },
  // Budget Android phones can't blur live without dropping frames, so the pane is nearly opaque there.
  android: { backgroundColor: 'rgba(253,250,246,0.93)' },
  web: { backgroundColor: 'rgba(255,253,250,0.58)', backdropFilter: 'blur(22px) saturate(170%)', WebkitBackdropFilter: 'blur(22px) saturate(170%)' } as object,
  dense: { backgroundColor: Platform.OS === 'android' ? 'rgba(252,248,242,0.98)' : 'rgba(253,249,244,0.84)' },
  rim: { borderWidth: 1, borderColor: colors.rim, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.9), inset 0px -8px 18px rgba(255,255,255,0.22)' },
});
