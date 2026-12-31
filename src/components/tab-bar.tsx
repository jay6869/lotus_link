import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeFade, Glass } from '@/components/glass';
import { Appear, Glide, Press, Thumb } from '@/components/motion';
import { bottomEdge, fades, useBelow, useKeyboardShown } from '@/components/ui';
import { spaceKey, stateProps } from '@/lib/a11y';
import { tr } from '@/lib/i18n';
import { colors, fonts, radius, space } from '@/theme';

const MAX_LABEL_SCALE = 1.4;
const PAD = 5;
/** In a wide browser window the tabs become a sidebar, like most web apps. */
const SIDEBAR_FROM = 1024;
const SIDEBAR_WIDTH = 272;

export function useSidebar() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= SIDEBAR_FROM;
}

/** Where the floating bar sits and how tall it is, for the bar itself and for the screens behind it. */
function useBarSize() {
  const insets = useSafeAreaInsets();
  const below = useBelow(12);
  const { fontScale } = useWindowDimensions();
  const height = PAD * 2 + 8 + 26 + 2 + Math.ceil(15 * Math.min(fontScale, MAX_LABEL_SCALE)) + 6;
  // An iPhone keeps more room for its home line than the line needs, so the bar moves into it a little.
  const bottom = Platform.OS === 'android' ? below : insets.bottom > 20 ? insets.bottom - 10 : insets.bottom + 12;
  return { height, bottom };
}

/** Room that tab screens leave at the end of their content. */
export function useTabBarSpace() {
  const { height, bottom } = useBarSize();
  return useSidebar() ? 0 : height + bottom;
}

/** Floating glass tabs: a pill on phones, a side panel on desktop. */
export function TabBar({ state, descriptors, emitter, navigateToTab, hidden }: BottomTabBarProps & { hidden: string[] }) {
  const side = useSidebar();
  const { height, bottom } = useBarSize();
  const keyboard = useKeyboardShown();
  const [inner, setInner] = useState(0);
  const routes = state.routes.filter((r) => !hidden.includes(r.name) && descriptors[r.key]?.options.title);
  // -1: the page that is open has no tab here.
  const at = routes.findIndex((r) => r.key === state.routes[state.index].key);
  // On the smallest phones "Pharmacies" is wider than its tab. Phones shrink it by themselves, browsers don't.
  const narrow = !side && inner > 0 && inner / routes.length < 58;

  const items = routes.map((route) => {
    const { options } = descriptors[route.key];
    const focused = route.key === state.routes[state.index].key;
    const color = focused ? colors.primary : colors.muted;
    const badge = options.tabBarBadge;
    const press = () => {
      const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !e.defaultPrevented) navigateToTab(route.key);
    };
    return (
      <Press
        // Not route.key: that one changes the first time a tab is opened, and the button would start anew under the finger.
        key={route.name}
        feel="tab"
        to={side ? 0.98 : 0.92}
        outer={side ? undefined : styles.item}
        onPress={press}
        onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
        accessibilityRole="tab"
        {...stateProps({ selected: focused })}
        {...spaceKey(press)}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title}
        style={side ? styles.sidePress : [styles.press, narrow && styles.close, { borderRadius: height / 2 - PAD }]}>
        <Glide springy scale={focused && !side ? 1.08 : 1} style={styles.icon}>
          {options.tabBarIcon?.({ focused, color, size: 24 })}
          {badge ? (
            <Appear key={badge} kind="pop" style={styles.badge}>
              <Text allowFontScaling={false} style={[fonts.bold, styles.badgeText]}>
                {badge}
              </Text>
            </Appear>
          ) : null}
        </Glide>
        <Text
          maxFontSizeMultiplier={MAX_LABEL_SCALE}
          numberOfLines={1}
          adjustsFontSizeToFit={!side}
          minimumFontScale={0.75}
          style={[focused ? fonts.semibold : fonts.medium, side ? styles.sideLabel : styles.label, narrow && styles.narrow, fades, { color }]}>
          {options.title}
        </Text>
      </Press>
    );
  });

  if (side) {
    return (
      <View style={styles.sideWrap}>
        <Glass radius={radius.xl} style={{ flex: 1, padding: space.lg }}>
          <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Lotus Link">
            <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 40, height: 40 }} contentFit="contain" accessible={false} />
            <Text style={[fonts.wordmark, { fontSize: 24, lineHeight: 30, color: colors.primary }]}>Lotus Link</Text>
          </View>
          <View accessibilityRole="tablist" accessibilityLabel={tr('Main menu')}>
            {at < 0 ? null : <Glide pointerEvents="none" y={at * SIDE_ITEM} style={[styles.thumb, styles.sideThumb]} />}
            {items}
          </View>
        </Glass>
      </View>
    );
  }
  // The keyboard needs the room more than the tabs do.
  if (keyboard && Platform.OS !== 'web') return null;
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <EdgeFade side="bottom" edge={bottomEdge(bottom, height)} />
      {/* It takes the presses right around the bar too, so nothing the page hides there is pressed by mistake. */}
      <View testID="tab-bar" style={[styles.around, { paddingBottom: bottom }]}>
        <Glass radius={height / 2} style={[styles.bar, { height }]}>
          <View style={{ flex: 1, flexDirection: 'row' }} accessibilityRole="tablist" onLayout={(e) => setInner(e.nativeEvent.layout.width)}>
            {at < 0 ? null : <Thumb index={at} count={routes.length} width={inner} style={[styles.thumb, { borderRadius: height / 2 - PAD }]} />}
            {items}
          </View>
        </Glass>
      </View>
    </View>
  );
}

const SIDE_ITEM = 52;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  around: { width: '100%', maxWidth: 480 + 2 * space.lg, paddingHorizontal: space.lg },
  bar: { padding: PAD },
  item: { flex: 1, minWidth: 0 },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  icon: { width: 30, height: 26, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, lineHeight: 15, letterSpacing: -0.1, maxWidth: '100%', textAlign: 'center' },
  narrow: { fontSize: 10, letterSpacing: -0.25 },
  close: { paddingHorizontal: 0 },
  thumb: { backgroundColor: 'rgba(124,136,101,0.20)', boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.75), inset 0px -1px 1px rgba(255,255,255,0.35)' },
  badge: { position: 'absolute', top: -5, left: 17, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.rose },
  badgeText: { fontSize: 11, lineHeight: 15, color: colors.white },
  sideWrap: { width: SIDEBAR_WIDTH, padding: space.lg, paddingRight: 0 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 24 },
  sidePress: { height: SIDE_ITEM, borderRadius: SIDE_ITEM / 2, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14 },
  sideLabel: { fontSize: 16, lineHeight: 22 },
  sideThumb: { position: 'absolute', left: 0, right: 0, top: 0, height: SIDE_ITEM, borderRadius: SIDE_ITEM / 2 },
});
