import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import { Leaves, useLeaves } from '@/components/leaves';
import { colors, radius as radii, shadow } from '@/theme';

// ---------------------------------------------------------------------------
// The look: a picture of a sunlit wall behind everything, and panes of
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

/** For whoever draws the wall once, behind several screens; those don't draw it again. */
export function WallProvider({ children }: { children: ReactNode }) {
  return <Behind value={true}>{children}</Behind>;
}

/** The wall behind a screen. */
export function Wall() {
  const drawn = useContext(Behind);
  const { width, height } = useWindowDimensions();
  const leaves = useLeaves();
  if (drawn) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, overflow: 'hidden' }]}>
      <Image
        // wall-plain is the wide one without the shadows of the leaves, which move on their own then.
        source={leaves ? require('@/assets/images/wall-plain.webp') : width > 700 ? require('@/assets/images/wall-wide.webp') : require('@/assets/images/wall-phone.webp')}
        // A fixed size, so the wall doesn't move when the keyboard opens.
        style={{ position: 'absolute', top: 0, left: 0, width, height }}
        contentFit="cover"
        contentPosition="bottom left"
        cachePolicy="memory-disk"
        accessible={false}
      />
      {leaves ? <Leaves width={width} height={height} /> : null}
    </View>
  );
}

/** Where a page fades out under something that floats over it: gone completely up to `solid`, whole again from `end` (both measured from the edge of the screen). */
export type Edge = { solid: number; end: number } | null;

/**
 * Content dissolves into the light as it slides under the status bar, header, footer or tab bar,
 * instead of meeting a hard bar. A browser fades the page itself out (put this style on the thing
 * that scrolls), so the wall behind stays untouched; phones paint the wall's colour over it with EdgeFade.
 */
export function edgeMask(top: Edge, bottom: Edge): ViewStyle | null {
  if (Platform.OS !== 'web' || (!top && !bottom)) return null;
  const stops = [
    ...(top ? [`transparent ${Math.round(top.solid)}px`, `#000 ${Math.round(top.end)}px`] : ['#000 0px']),
    ...(bottom ? [`#000 calc(100% - ${Math.round(bottom.end)}px)`, `transparent calc(100% - ${Math.round(bottom.solid)}px)`] : ['#000 100%']),
  ];
  const image = `linear-gradient(to bottom, ${stops.join(', ')})`;
  return { maskImage: image, WebkitMaskImage: image } as object;
}

export function EdgeFade({ edge, side = 'top' }: { edge: Edge; side?: 'top' | 'bottom' }) {
  if (Platform.OS === 'web' || !edge || edge.end <= 0) return null;
  // The wall's own colours, from the edge of the screen inwards.
  const [first, then] = side === 'top' ? ['250,245,239', '250,245,239'] : ['211,210,192', '225,218,204'];
  const until = Math.min(0.92, Math.max(0, edge.solid / edge.end));
  // Nothing of the page may shine through behind a title, so the first part is solid.
  const stops = [`rgba(${first},1)`, `rgba(${then},1)`, `rgba(${then},0)`] as const;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={side === 'top' ? stops : [stops[2], stops[1], stops[0]]}
      locations={side === 'top' ? [0, until, 1] : [0, 1 - until, 1]}
      style={[{ position: 'absolute', left: 0, right: 0, height: edge.end }, side === 'top' ? { top: 0 } : { bottom: 0 }]}
    />
  );
}

const s = StyleSheet.create({
  clip: { overflow: 'hidden' },
  solid: { backgroundColor: colors.solid },
  // Budget Android phones can't blur live without dropping frames, and words behind a clear pane would show through as
  // sharp as they are. So it is solid there.
  android: { backgroundColor: '#FDFAF6' },
  web: { backgroundColor: 'rgba(255,253,250,0.58)', backdropFilter: 'blur(22px) saturate(170%)', WebkitBackdropFilter: 'blur(22px) saturate(170%)' } as object,
  dense: { backgroundColor: Platform.OS === 'android' ? '#FCF8F2' : 'rgba(253,249,244,0.84)' },
  rim: { borderWidth: 1, borderColor: colors.rim, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.9), inset 0px -8px 18px rgba(255,255,255,0.22)' },
});
