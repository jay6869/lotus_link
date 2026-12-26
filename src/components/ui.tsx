import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Children, createContext, createElement, Fragment, isValidElement, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text as RNText,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { SlideInDown, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeFade, edgeMask, Glass, Wall, type Edge } from '@/components/glass';
import { LotusLoader } from '@/components/lotus';
import { SlidingThumb, Springy } from '@/components/motion';
import { HIDDEN, spaceKey, stateProps } from '@/lib/a11y';
import { ask } from '@/lib/dialogs';
import { useOnce } from '@/lib/double-press';
import { GONE, OFFLINE } from '@/lib/errors';
import { currentLang, tr, withUnits } from '@/lib/i18n';
import { ownPhoto } from '@/lib/links';
import { avatarTints, colors, fonts, maxContentWidth, radius, shadow, space, spring, tabular } from '@/theme';

// ---------------------------------------------------------------------------
// Language. Every text in the kit goes through this Text, which shows the
// Sinhala or Tamil version when one exists (src/lib/i18n.ts). Mixed text such
// as {n} visits is joined first, so "{0} visits" can be translated as a whole,
// and a number and its unit stay on one line.
// ---------------------------------------------------------------------------
function trChildren(children: ReactNode): ReactNode[] {
  const list = Array.isArray(children) ? (children as ReactNode[]) : [children];
  const plain = list.every((c) => c == null || typeof c === 'boolean' || typeof c === 'string' || typeof c === 'number');
  if (plain) {
    const joined = list.map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : '')).join('');
    return [withUnits(tr(joined))];
  }
  return list.map((c) => (typeof c === 'string' ? withUnits(tr(c)) : c));
}

// Sinhala and Tamil letters are taller than English ones: give lines more room.
const TALL = 1.2;
function tallStyle(style: TextProps['style']): TextProps['style'] {
  const flat = StyleSheet.flatten(style);
  return flat?.lineHeight ? [style, { lineHeight: Math.round(flat.lineHeight * TALL) }] : style;
}

/** `raw` is for people's own words (chat, notes, reviews): shown as written, never translated. */
function Text({ raw, ...props }: TextProps & { children?: ReactNode; raw?: boolean }) {
  const { children, accessibilityLabel, ...rest } = props;
  const style = currentLang() === 'en' ? props.style : tallStyle(props.style);
  if (raw) return <RNText {...props} style={style} />;
  return createElement(RNText, { ...rest, accessibilityLabel: tr(accessibilityLabel), style }, ...trChildren(children));
}

const WEB = Platform.OS === 'web';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type InputRef = ComponentRef<typeof TextInput>;
export { colors };

// ---------------------------------------------------------------------------
// Text. One small scale in logical units; everything wraps and scales with the
// phone's text size.
// ---------------------------------------------------------------------------
type Variant = 'title' | 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'strong' | 'small' | 'smallStrong' | 'caption' | 'label' | 'number';

const variants: Record<Variant, TextStyle> = {
  title: { ...fonts.wordmark, fontSize: 32, lineHeight: 38, color: colors.ink, letterSpacing: -0.3 },
  display: { ...fonts.wordmark, fontSize: 32, lineHeight: 38, color: colors.ink },
  h1: { ...fonts.wordmark, fontSize: 32, lineHeight: 38, color: colors.ink, letterSpacing: -0.3 },
  h2: { ...fonts.semibold, fontSize: 20, lineHeight: 26, color: colors.ink, letterSpacing: -0.2 },
  h3: { ...fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.ink },
  body: { ...fonts.regular, fontSize: 16, lineHeight: 23, color: colors.ink },
  strong: { ...fonts.semibold, fontSize: 16, lineHeight: 23, color: colors.ink },
  small: { ...fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  smallStrong: { ...fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },
  caption: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { ...fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },
  number: { ...fonts.semibold, fontSize: 20, lineHeight: 26, color: colors.ink, ...tabular },
};

const scriptTitle: TextStyle = { ...fonts.semibold, fontSize: 28, lineHeight: 36, letterSpacing: 0 };

export function T({
  v = 'body',
  color,
  center,
  lines,
  num,
  header,
  style,
  children,
  accessibilityLabel,
  raw,
  selectable,
}: {
  v?: Variant;
  color?: string;
  center?: boolean;
  /** Only for secondary text that has a full version elsewhere. */
  lines?: number;
  /** Tabular figures for times, money and counts. */
  num?: boolean;
  header?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  accessibilityLabel?: string;
  /** People's own words: never translated. */
  raw?: boolean;
  /** Can be marked and copied on a phone too (a phone number, for example). */
  selectable?: boolean;
}) {
  // The serif has no Sinhala or Tamil letters; the phone's own font needs more weight to read as a title.
  const script = (v === 'title' || v === 'h1') && currentLang() !== 'en' ? scriptTitle : null;
  return (
    <Text
      raw={raw}
      selectable={selectable}
      numberOfLines={lines}
      accessibilityRole={header ? 'header' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={[variants[v], script, color ? { color } : null, center ? { textAlign: 'center' } : null, num ? tabular : null, style]}>
      {children}
    </Text>
  );
}

/**
 * A title that is, or holds, someone's name. On a narrow phone a long name gets smaller letters,
 * so it never breaks in the middle. `beside` is the width of what stands next to it, gap included.
 */
export function NameTitle({ children, beside }: { children: string; beside: number }) {
  const { width } = useWindowDimensions();
  const side = useSide();
  const base = currentLang() === 'en' ? variants.h1.fontSize! : scriptTitle.fontSize!;
  const longest = Math.max(1, ...children.split(/\s+/).map((w) => w.length));
  // Letters are at most this wide on average, compared with their size.
  const fits = Math.floor((Math.min(width, maxContentWidth) - 2 * side - beside) / (longest * 0.62));
  const size = Math.max(20, Math.min(base, fits));
  return (
    <T v="h1" header style={size < base ? { fontSize: size, lineHeight: size + 7 } : null}>
      {children}
    </T>
  );
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/** Side margin: 16 on very narrow phones, 20 elsewhere. */
export function useSide() {
  const { width } = useWindowDimensions();
  return width < 360 ? 16 : 20;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduced)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

export function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return shown;
}

/** Lifts its content above the keyboard. Pages start at the top of the window (headers float over them), so no offset. */
export function KeyboardShell({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {children}
    </KeyboardAvoidingView>
  );
}

/**
 * Lets a form scroll to its first problem. Wrap each checked field, as a direct
 * child of Screen, in <View onLayout={at('key')}>, pass scrollRef to Screen and
 * call reveal('key'). Text fields can also be focused through their own ref.
 */
export function useReveal<K extends string>() {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<Partial<Record<K, number>>>({});
  const reduced = useReducedMotion();
  const header = useHeaderHeight();
  const at = (key: K) => (e: LayoutChangeEvent) => {
    ys.current[key] = e.nativeEvent.layout.y;
  };
  const reveal = (key: K) => {
    const y = ys.current[key];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - header - space.lg), animated: !reduced });
  };
  return { scrollRef, at, reveal };
}

/** How much room the floating tab bar takes at the bottom of a tab screen (0 with the desktop sidebar). */
export const TabBarSpace = createContext(0);

/** Space above the first line: clear of the status bar and the floating header. */
function useTop(own?: boolean) {
  const insets = useSafeAreaInsets();
  const header = useHeaderHeight();
  const { width } = useWindowDimensions();
  return own ? Math.max(insets.top, WEB ? (width >= 1024 ? 28 : 12) : 0) : header;
}

/**
 * The page is hidden down to the bottom of the header's title, so its text never runs through it.
 * There is nothing to fade under when a browser gives the page no status bar and there is no header.
 */
export const topEdge = (top: number): Edge => (top > 28 ? { solid: top - 12, end: top + 6 } : null);
/** Under a floating pane of glass: nothing shows below it, and the page comes back behind its upper half. */
export const bottomEdge = (gap: number, height: number): Edge => ({ solid: gap + height * 0.35, end: gap + height * 0.85 });

/** Below this width (small phones, or a phone set to large text) words get the room that is otherwise left empty. */
const NARROW = 380;
/** From this size on (tablets and computers) a page's buttons follow its content instead of staying at the bottom of the window. */
const ROOMY = { width: 700, height: 500 };
/** The space between the end of a page and its buttons. */
const BEFORE_ACTIONS = 36;
/** A page that goes on below its buttons fades out in that space, and is gone this far above them, so nothing touches them. */
const CLEAR_OF_ACTIONS = 12;

/** Remembers how tall something is. A browser reports 0 for a page that waits behind another one; that is not its size. */
const sized = (keep: (height: number) => void) => (e: LayoutChangeEvent) => {
  const h = Math.ceil(e.nativeEvent.layout.height);
  if (h > 0) keep(h);
};

/** Web pages slide in gently; phones use the system's own screen transition. */
function PageIn({ children, still }: { children: ReactNode; still?: boolean }) {
  return <View style={[{ flex: 1 }, WEB && !still ? s.pageIn : null]}>{children}</View>;
}

/**
 * A page: the wall, then content that scrolls under the status bar, header, footer and tab bar,
 * all of which float over it.
 */
export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  footer,
  tab,
  padded = true,
  keyboard,
  gap = space.xl,
  scrollRef,
  headerless,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /**
   * The buttons this page ends with (Back/Next, Send), in line with its cards. A phone keeps them at the
   * bottom, in reach of the thumb. With more room they come right after the content, and stay at the
   * bottom of the window only while the page is longer than that.
   */
  footer?: ReactNode;
  /** A tab root: owns the top inset; the tab bar owns the bottom. */
  tab?: boolean;
  padded?: boolean;
  /** Has text fields: keep the focused field and footer above the keyboard. */
  keyboard?: boolean;
  gap?: number;
  /** For forms that scroll to the first problem (see useReveal). */
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  /** A stack screen without a header (welcome, sign-in): owns the top inset too. */
  headerless?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const side = useSide();
  const kb = useKeyboardShown();
  const top = useTop(tab || headerless);
  const tabSpace = useContext(TabBarSpace);
  const roomy = width >= ROOMY.width && height >= ROOMY.height;
  const [footerHeight, setFooterHeight] = useState(52);
  /** How tall the window is for this page, and where its content ends. */
  const [room, setRoom] = useState(0);
  const [contentEnd, setContentEnd] = useState(0);
  const footerGap = kb ? space.sm : Math.max(insets.bottom, roomy ? space.xl : space.lg);
  const footerTop = footerGap + footerHeight;
  const known = room > 0 && contentEnd > 0;
  const follows = roomy && known && contentEnd + BEFORE_ACTIONS + footerTop <= room;
  const above = topEdge(top);
  const below = footer ? (follows ? null : { solid: footerTop + CLEAR_OF_ACTIONS, end: footerTop + BEFORE_ACTIONS }) : tab && tabSpace ? bottomEdge(tabSpace * 0.15, tabSpace * 0.85) : null;
  const inside: StyleProp<ViewStyle> = [s.column, { paddingHorizontal: padded ? side : 0, paddingTop: top + (tab ? 8 : space.sm), gap }];
  const paddingBottom = footer ? footerTop + BEFORE_ACTIONS : tab ? tabSpace + space.xl : insets.bottom + space.xl;
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={[{ flex: 1 }, edgeMask(above, below)]}
      contentContainerStyle={{ paddingBottom }}
      onLayout={footer ? sized(setRoom) : undefined}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} progressViewOffset={top} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
      }>
      <View style={inside} onLayout={footer ? sized(setContentEnd) : undefined}>
        {children}
      </View>
    </ScrollView>
  ) : (
    <View style={[inside, { flex: 1, paddingBottom }]}>{children}</View>
  );
  const page = (
    <PageIn still={tab}>
      {body}
      <EdgeFade edge={above} />
      {footer ? <EdgeFade side="bottom" edge={below} /> : null}
      {footer ? (
        <View
          testID="page-actions"
          pointerEvents="box-none"
          // Not shown until its place is known, so it never jumps there.
          style={[s.footer, follows ? { top: contentEnd + BEFORE_ACTIONS } : { bottom: 0 }, roomy && scroll && !known ? { opacity: 0 } : null]}>
          {/* It takes the presses between and below the buttons, so nothing the page hides there is pressed by mistake. */}
          <View style={[s.column, { paddingHorizontal: side, paddingBottom: follows ? 0 : footerGap }]}>
            <View onLayout={sized(setFooterHeight)} style={{ gap: space.md }}>
              {footer}
            </View>
          </View>
        </View>
      ) : null}
    </PageIn>
  );
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      {keyboard ? <KeyboardShell>{page}</KeyboardShell> : page}
    </View>
  );
}

/**
 * A long list page: one virtualised vertical list (no ScrollView around it).
 * Items sit on one pane of glass with inset hairlines, like Group.
 */
export function ScreenList<I>({
  data,
  keyExtractor,
  renderItem,
  header,
  empty,
  footer,
  tab,
  refreshing,
  onRefresh,
  inset = space.lg,
}: {
  data: I[];
  keyExtractor: (item: I) => string;
  renderItem: (item: I) => ReactNode;
  header?: ReactNode;
  empty?: ReactNode;
  footer?: ReactNode;
  tab?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  inset?: number;
}) {
  const insets = useSafeAreaInsets();
  const side = useSide();
  const last = data.length - 1;
  const top = useTop(tab);
  const tabSpace = useContext(TabBarSpace);
  const above = topEdge(top);
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <FlatList
        style={[{ flex: 1 }, edgeMask(above, tab && tabSpace ? bottomEdge(tabSpace * 0.15, tabSpace * 0.85) : null)]}
        data={data}
        keyExtractor={keyExtractor}
        renderItem={({ item, index }) => (
          <View style={[s.column, { paddingHorizontal: side }]}>
            <View
              style={[
                s.slice,
                index === 0 && { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
                index === last && { borderBottomWidth: 1, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
              ]}>
              {index > 0 ? <Divider inset={inset} /> : null}
              {renderItem(item)}
            </View>
          </View>
        )}
        ListHeaderComponent={header ? <View style={[s.column, { paddingHorizontal: side, paddingTop: top + 8, paddingBottom: space.lg, gap: space.lg }]}>{header}</View> : <View style={{ height: top + 8 }} />}
        ListEmptyComponent={empty ? <View style={[s.column, { paddingHorizontal: side }]}>{empty}</View> : undefined}
        ListFooterComponent={<View style={[s.column, { paddingHorizontal: side, paddingTop: space.lg, paddingBottom: (tab ? tabSpace : insets.bottom) + space.xl, gap: space.md }]}>{footer}</View>}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} progressViewOffset={top} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        windowSize={7}
      />
      <EdgeFade edge={above} />
    </View>
  );
}

export function Row({ children, gap = space.sm, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Spacer() {
  return <View style={{ flex: 1 }} />;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: inset }} />;
}

/** A section heading with an optional plain-text action ("All jobs"). */
export function Section({
  title,
  action,
  actionLabel,
  onAction,
  children,
  gap = space.md,
}: {
  title: string;
  action?: string;
  /** Specific name for screen readers, e.g. "See all bookings". */
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
  gap?: number;
}) {
  return (
    <View style={{ gap }}>
      {/* Longer words in Sinhala and Tamil put the link on its own line instead of off the screen. */}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', rowGap: 4 }} gap={space.md}>
        <T v="h2" header style={{ flexGrow: 1, flexShrink: 1 }}>
          {title}
        </T>
        {action && onAction ? <TextLink title={action} accessibilityLabel={actionLabel} onPress={onAction} /> : null}
      </Row>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

/** One pane of glass; related rows are separated by inset hairlines. */
export function Group({ children, inset = space.lg, style }: { children: ReactNode; inset?: number; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter((c) => isValidElement(c));
  return (
    <View style={[s.group, style]}>
      {items.map((child, i) => (
        <Fragment key={(isValidElement(child) && child.key) || i}>
          {i > 0 ? <Divider inset={inset} /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

const toneBg = {
  white: colors.surface,
  sage: colors.sageGlass,
  warn: colors.warnSoft,
  danger: colors.dangerSoft,
  info: colors.infoSoft,
  sunken: colors.sunken,
} as const;

/** A single pane of glass. Never put one inside another. */
export function Card({
  children,
  onPress,
  style,
  tone = 'white',
  pad = space.lg,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  tone?: keyof typeof toneBg;
  pad?: number;
  accessibilityLabel?: string;
}) {
  const base: StyleProp<ViewStyle> = [s.card, { backgroundColor: toneBg[tone], padding: pad }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Springy to={0.98} onPress={onPress} accessibilityRole="button" accessibilityLabel={tr(accessibilityLabel)} style={base}>
      {children}
    </Springy>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
type ButtonKind = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'dangerSolid' | 'accent';

const buttonPalette: Record<ButtonKind, { bg: string; pressed: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.white, border: 'transparent' },
  accent: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.white, border: 'transparent' },
  secondary: { bg: 'rgba(255,255,255,0.72)', pressed: 'rgba(255,255,255,0.95)', fg: colors.primary, border: colors.quietBorder },
  soft: { bg: colors.primarySoft, pressed: colors.primarySoftPressed, fg: colors.primary, border: 'transparent' },
  ghost: { bg: 'transparent', pressed: colors.sunken, fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.dangerSoft, pressed: colors.dangerSoftPressed, fg: colors.danger, border: 'transparent' },
  dangerSolid: { bg: colors.danger, pressed: '#842422', fg: colors.white, border: 'transparent' },
};

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  size = 'lg',
  full = true,
  accessibilityLabel,
  accessibilityHint,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'lg' | 'md' | 'sm';
  full?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const p = buttonPalette[kind];
  const h = { lg: 52, md: 48, sm: 40 }[size];
  const fs = { lg: 16, md: 16, sm: 14 }[size];
  const narrow = useWindowDimensions().width < NARROW;
  const off = disabled || loading;
  const filled = p.fg === colors.white;
  const mark = loading ? <ActivityIndicator color={p.fg} size="small" /> : icon ? <Ionicons name={icon} size={fs + 3} color={p.fg} /> : null;
  // An arrow that points on comes after the word: "Next →".
  const onward = icon === 'arrow-forward';
  return (
    <Springy
      outer={full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start', maxWidth: '100%' }}
      accessibilityRole="button"
      accessibilityLabel={tr(accessibilityLabel ?? title)}
      accessibilityHint={tr(accessibilityHint)}
      {...stateProps({ disabled: !!disabled, busy: !!loading })}
      onPress={onPress}
      disabled={off}
      hitSlop={size === 'sm' ? 4 : undefined}
      style={({ pressed }) => [
        s.button,
        { minHeight: h, borderRadius: h / 2, backgroundColor: pressed ? p.pressed : p.bg, paddingHorizontal: { lg: narrow ? 14 : 20, md: narrow ? 12 : 16, sm: 14 }[size] },
        // Without an outline the light along the top edge sits right on the edge, not a line further in.
        p.border === 'transparent' ? null : { borderWidth: 1, borderColor: p.border },
        filled && !off ? { boxShadow: shadow.button } : null,
        disabled && !loading && { opacity: 0.45 },
      ]}>
      <Row gap={8} style={{ justifyContent: 'center', flexShrink: 1 }}>
        {onward ? null : mark}
        <Text style={[fonts.semibold, { fontSize: fs, lineHeight: fs + 6, color: p.fg, textAlign: 'center', flexShrink: 1 }]}>{title}</Text>
        {onward ? mark : null}
      </Row>
    </Springy>
  );
}

/** Plain text navigation ("All bookings"). */
export function TextLink({
  title,
  onPress,
  accessibilityLabel,
  color = colors.primary,
  role = 'button',
  disabled,
}: {
  title: string;
  onPress: () => void;
  accessibilityLabel?: string;
  color?: string;
  role?: 'button' | 'link';
  disabled?: boolean;
}) {
  const once = useOnce(onPress);
  return (
    <Pressable
      onPress={once}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={tr(accessibilityLabel ?? title)}
      {...stateProps({ disabled: !!disabled })}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      style={({ pressed }) => [{ minHeight: 24, justifyContent: 'center' }, pressed && { opacity: 0.55 }]}>
      <Text style={[fonts.semibold, { fontSize: 15, lineHeight: 20, color: disabled ? colors.muted : color }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  badge,
  color = colors.ink,
  bg = 'transparent',
  size = 44,
  label,
  disabled,
  repeats,
}: {
  name: IconName;
  onPress: () => void;
  badge?: number;
  color?: string;
  bg?: string;
  size?: number;
  label: string;
  disabled?: boolean;
  /** Pressed quickly many times, such as + and −. */
  repeats?: boolean;
}) {
  const slop = Math.max(0, Math.ceil((48 - size) / 2));
  return (
    <Springy
      to={0.9}
      accessibilityRole="button"
      accessibilityLabel={badge ? tr(`${label}, ${badge} unread`) : tr(label)}
      onPress={onPress}
      repeats={repeats}
      disabled={disabled}
      hitSlop={slop}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: pressed ? colors.sunken : bg, alignItems: 'center', justifyContent: 'center' },
        disabled && { opacity: 0.45 },
      ]}>
      <Ionicons name={name} size={Math.round(size * 0.52)} color={color} />
      {badge ? (
        <View style={s.badge} {...HIDDEN}>
          <Text style={[fonts.bold, s.badgeText]}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Springy>
  );
}

/** A round button in the header. iOS puts its own glass around header buttons; elsewhere we draw it. */
export function HeaderButton({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) {
  if (Platform.OS === 'ios') return <IconButton name={name} label={label} onPress={onPress} size={40} color={colors.primary} />;
  return (
    <Glass radius={22} style={{ marginHorizontal: WEB ? 12 : 0 }}>
      <IconButton name={name} label={label} onPress={onPress} size={44} color={colors.primary} />
    </Glass>
  );
}

// ---------------------------------------------------------------------------
// Data display
// ---------------------------------------------------------------------------
export function Avatar({ name, url, size = 44, verified }: { name: string; url?: string | null; size?: number; verified?: boolean }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const tint = avatarTints[(name.charCodeAt(0) || 0) % avatarTints.length];
  // Only photos from our own storage are loaded, whatever address the profile holds.
  const photo = ownPhoto(url);
  return (
    <View style={{ width: size, height: size }} {...HIDDEN}>
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.sunken }} contentFit="cover" transition={120} />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
          <Text allowFontScaling={false} style={[fonts.semibold, { fontSize: size * 0.36, color: tint[1] }]}>
            {initials || '?'}
          </Text>
        </View>
      )}
      {verified ? (
        <View style={[s.verified, { width: Math.max(16, size * 0.32), height: Math.max(16, size * 0.32), borderRadius: size }]}>
          <Ionicons name="checkmark" size={Math.max(10, size * 0.2)} color={colors.white} />
        </View>
      ) : null}
    </View>
  );
}

export type Tone = 'sage' | 'pink' | 'warn' | 'danger' | 'grey' | 'info' | 'ok';
export const toneColors: Record<Tone, [string, string]> = {
  sage: [colors.primarySoft, colors.primary],
  ok: [colors.okSoft, colors.ok],
  pink: [colors.roseSoft, colors.rose],
  warn: [colors.warnSoft, colors.warn],
  danger: [colors.dangerSoft, colors.danger],
  grey: [colors.sunken, colors.inkSoft],
  info: [colors.infoSoft, colors.info],
};

/** A compact status label. Always text, never colour alone. */
export function Pill({ text, tone = 'sage', icon }: { text: string; tone?: Tone; icon?: IconName }) {
  const [bg, fg] = toneColors[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={13} color={fg} /> : null}
      <Text style={[fonts.medium, { fontSize: 13, lineHeight: 18, color: fg }]}>{text}</Text>
    </View>
  );
}

/** Small red "Urgent" label with a symbol. The only loud thing on a screen. */
export function UrgentLabel({ text = 'Urgent' }: { text?: string }) {
  return (
    <Row gap={4}>
      <Ionicons name="flash" size={14} color={colors.danger} />
      <Text style={[fonts.semibold, { fontSize: 13, lineHeight: 18, color: colors.danger }]}>{text}</Text>
    </Row>
  );
}

export function Stars({ value, count, size = 14 }: { value: number; count?: number; size?: number }) {
  const isNew = count === 0;
  const label = isNew ? 'New, no ratings yet' : `Rated ${Number(value).toFixed(1)} out of 5${count ? ` from ${count === 1 ? '1 review' : `${count} reviews`}` : ''}`;
  return (
    <View accessible accessibilityLabel={tr(label)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name={isNew ? 'star-outline' : 'star'} size={size} color={colors.star} />
      <Text style={[fonts.semibold, tabular, { fontSize: size, lineHeight: size + 6, color: colors.ink }]}>{isNew ? 'New' : Number(value).toFixed(1)}</Text>
      {count ? (
        <Text style={[fonts.regular, tabular, { fontSize: size, lineHeight: size + 6, color: colors.muted }]}>({count})</Text>
      ) : null}
    </View>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <Row gap={4} style={{ alignSelf: 'flex-start' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          onPress={() => onChange(n)}
          hitSlop={4}
          accessibilityRole="radio"
          {...stateProps({ checked: value === n })}
          {...spaceKey(() => onChange(n))}
          accessibilityLabel={tr(`${n} ${n === 1 ? 'star' : 'stars'}`)}
          style={({ pressed }) => [{ padding: 4 }, pressed && { opacity: 0.6 }]}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={34} color={colors.star} />
        </Pressable>
      ))}
    </Row>
  );
}

/** A few figures in one quiet row that stacks when there is no room. */
export function Figures({ items }: { items: { value: string; label: string; accessibilityLabel?: string }[] }) {
  return (
    <View style={s.figures}>
      {items.map((x) => (
        <View key={x.label} style={[s.figure, { flexBasis: Math.max(84, roughWidth(x.value) * 1.35) }]} accessible accessibilityLabel={tr(x.accessibilityLabel) ?? `${x.value} ${tr(x.label)}`}>
          <T v="number">{x.value}</T>
          <T v="caption">{x.label}</T>
        </View>
      ))}
    </View>
  );
}

/** @deprecated kept for compatibility; prefer Figures. */
export function Stat({ label, value }: { label: string; value: string; icon?: IconName; tone?: Tone }) {
  return <Figures items={[{ value, label }]} />;
}

/** A row inside a Group: settings, links, choices. */
export function ListRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  danger,
  right,
  accessibilityLabel,
  role = 'button',
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: ReactNode;
  accessibilityLabel?: string;
  role?: 'button' | 'link';
}) {
  const once = useOnce(onPress);
  return (
    <Pressable
      onPress={once}
      disabled={!onPress}
      accessibilityRole={onPress ? role : undefined}
      accessibilityLabel={tr(accessibilityLabel) ?? [title, subtitle, value].filter(Boolean).map((x) => tr(x)).join(', ')}
      style={({ pressed }) => [s.listRow, pressed && { backgroundColor: colors.pressed }]}>
      {icon ? <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.inkSoft} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" color={danger ? colors.danger : colors.ink}>
          {title}
        </T>
        {subtitle ? <T v="small">{subtitle}</T> : null}
      </View>
      {value ? (
        <T v="small" color={colors.muted}>
          {value}
        </T>
      ) : null}
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </Pressable>
  );
}

export function KeyValue({ icon, k, v }: { icon?: IconName; k: string; v?: ReactNode }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <Row gap={12} style={{ alignItems: 'flex-start' }}>
      {icon ? <Ionicons name={icon} size={18} color={colors.muted} style={{ marginTop: 2 }} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="caption">{k}</T>
        {typeof v === 'string' || typeof v === 'number' ? <T>{v}</T> : v}
      </View>
    </Row>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, paddingHorizontal: 16, gap: 8 }}>
      <Ionicons name={icon} size={28} color={colors.muted} />
      <T v="h3" center>
        {title}
      </T>
      {body ? (
        <T v="small" center style={{ maxWidth: 420 }}>
          {body}
        </T>
      ) : null}
      {action && onAction ? (
        <View style={{ marginTop: 8 }}>
          <Button title={action} onPress={onAction} size="md" full={false} kind="soft" />
        </View>
      ) : null}
    </View>
  );
}

/** A first load: the lotus opens and breathes until the page is ready. */
export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 48 }}>
        <LotusLoader label={label} />
      </View>
    </View>
  );
}

type Trouble = {
  message?: string | null;
  onRetry?: () => unknown;
  title?: string;
  icon?: IconName;
  retryTitle?: string;
  /** Another way out, under Retry. */
  children?: ReactNode;
};

function TroubleBody({ message, onRetry, title = "Couldn't load this", icon = 'cloud-offline-outline', retryTitle = 'Try again', children }: Trouble) {
  const [busy, setBusy] = useState(false);
  if (message === GONE) {
    return <EmptyState icon="compass-outline" title="This page isn't here" body="The link may be old, or it was typed with a mistake." action="Go to Home" onAction={() => router.replace('/(tabs)')} />;
  }
  async function again() {
    setBusy(true);
    try {
      await onRetry?.();
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, gap: 10 }} accessibilityLiveRegion="polite">
      <Ionicons name={icon} size={30} color={colors.muted} />
      <T v="h3" center header>
        {title}
      </T>
      <T v="small" center style={{ maxWidth: 360 }}>
        {message ?? OFFLINE}
      </T>
      {onRetry ? (
        <View style={{ marginTop: 8, gap: 8, alignItems: 'center' }}>
          <Button title={retryTitle} icon={retryTitle === 'Try again' ? 'refresh' : undefined} kind="soft" size="md" full={false} onPress={again} loading={busy} />
          {children}
        </View>
      ) : null}
    </View>
  );
}

/** A failed first load: say so plainly and offer Retry. */
export function ErrorState(props: Trouble) {
  return (
    <Screen>
      <TroubleBody {...props} />
    </Screen>
  );
}

/** The same, filling the whole window when no page can be shown at all. */
export function ErrorPage(props: Trouble) {
  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <TroubleBody {...props} />
      </View>
    </View>
  );
}

export function Banner({ tone = 'info', icon = 'information-circle-outline', title, body }: { tone?: Tone; icon?: IconName; title: string; body?: string }) {
  const [bg, fg] = toneColors[tone];
  return (
    <View
      style={[s.banner, { backgroundColor: bg }]}
      accessible
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'danger' ? 'polite' : undefined}>
      <Ionicons name={icon} size={20} color={fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="smallStrong" color={tone === 'grey' ? colors.ink : fg}>
          {title}
        </T>
        {body ? (
          <T v="small" color={tone === 'grey' ? colors.inkSoft : fg}>
            {body}
          </T>
        ) : null}
      </View>
    </View>
  );
}

export function ErrorText({ text }: { text?: string | null }) {
  if (!text) return null;
  return <Banner tone="danger" icon="alert-circle-outline" title={text} />;
}

export function Progress({ step, total }: { step: number; total: number }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={tr(`Step ${step + 1} of ${total}`)}
      accessibilityValue={{ min: 1, max: total, now: step + 1 }}
      style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.primary : colors.quietBorder }} />
      ))}
    </View>
  );
}

/**
 * The way back and the way on, side by side. The way on is twice as wide. On a narrow phone each is
 * as wide as its words need instead, so they stay on one line.
 */
export function BackNext({ back, children }: { back?: ReactNode; children: ReactNode }) {
  const narrow = useWindowDimensions().width < NARROW;
  return (
    <Row gap={12}>
      {back ? <View style={narrow ? { flexGrow: 1 } : { flex: 1 }}>{back}</View> : null}
      <View style={narrow ? { flexGrow: 2, flexShrink: 1 } : { flex: 2 }}>{children}</View>
    </Row>
  );
}

/** "Step 2 of 4" + progress + one heading. */
export function StepHeader({ step, total, title, right }: { step: number; total: number; title: string; right?: ReactNode }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const shown = useRef(step);
  // In a browser a new step starts here: Tab goes on to its first field, Page Down scrolls it and a screen reader reads its title.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (WEB) (box.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, [step]);
  return (
    <View ref={box} tabIndex={WEB ? -1 : undefined} style={[{ gap: 10 }, WEB && ({ outlineStyle: 'none' } as object)]}>
      <Progress step={step} total={total} />
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="caption">
          Step {step + 1} of {total}
        </T>
        {right}
      </Row>
      <T v="title" header>
        {title}
      </T>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** Newer browsers can fit a text box to its text by themselves. */
const FITS_TEXT = WEB && typeof CSS !== 'undefined' && !!CSS.supports?.('field-sizing', 'content');

export function Field({
  label,
  hint,
  icon,
  prefix,
  error,
  ref,
  ...props
}: TextInputProps & { label?: string; hint?: string; icon?: IconName; prefix?: string; error?: string | null; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const [focused, setFocused] = useState(false);
  const [tall, setTall] = useState(0);
  const id = useId();
  const off = props.editable === false;
  // A phone lets a box for longer text grow with it. A browser keeps it as it is and hides the rest, unless told otherwise.
  const grow = WEB && !!props.multiline;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="label">{label}</T> : null}
      <View
        style={[
          s.inputWrap,
          props.multiline && { alignItems: 'flex-start' },
          focused && { borderColor: colors.primary, borderWidth: 2, paddingHorizontal: 13 },
          error ? { borderColor: colors.danger, borderWidth: 2, paddingHorizontal: 13 } : null,
          off && { backgroundColor: colors.sunken, borderColor: colors.line },
        ]}>
        {icon ? <Ionicons name={icon} size={18} color={colors.muted} style={props.multiline ? { marginTop: 14 } : null} /> : null}
        {prefix ? (
          <T v="body" color={colors.inkSoft}>
            {prefix}
          </T>
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={tr(label)}
          accessibilityHint={tr(error ?? hint)}
          {...(WEB ? { 'aria-describedby': error || hint ? id : undefined, 'aria-invalid': !!error || undefined } : null)}
          {...(grow && !FITS_TEXT ? { onContentSizeChange: (e: { nativeEvent: { contentSize: { height: number } } }) => setTall(e.nativeEvent.contentSize.height) } : null)}
          {...props}
          placeholder={tr(props.placeholder)}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          // The box around it shows the focus, so the browser's own square outline isn't needed.
          style={[s.input, WEB && { outlineStyle: 'solid' as const, outlineWidth: 0 }, props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }, grow && (FITS_TEXT ? ({ fieldSizing: 'content' } as object) : tall > 96 && { height: tall }), off && { color: colors.inkSoft }, props.style]}
        />
      </View>
      {error || hint ? (
        <View nativeID={id}>
          {error ? (
            <Row gap={6} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="alert-circle" size={16} color={colors.danger} style={{ marginTop: 2 }} />
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[variants.small, { color: colors.danger, flex: 1 }]}>
                {error}
              </Text>
            </Row>
          ) : (
            <T v="caption">{hint}</T>
          )}
        </View>
      ) : null}
    </View>
  );
}

export function Chips<V extends string | number>({
  label,
  options,
  value,
  onChange,
  scroll,
  error,
}: {
  label?: string;
  options: { value: V; label: string; icon?: IconName }[];
  value: V | V[] | null | undefined;
  onChange: (v: V) => void;
  scroll?: boolean;
  error?: string | null;
}) {
  const side = useSide();
  const multi = Array.isArray(value);
  // A mouse can't swipe a row sideways, so on a computer the chips go on more lines instead.
  const { width } = useWindowDimensions();
  const swipe = scroll && !(WEB && width >= 700);
  const on = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  // A row that scrolls opens with the chosen chip in view.
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const chips = options.map((o) => {
    const sel = on(o.value);
    return (
      <Pressable
        key={String(o.value)}
        onLayout={
          swipe && sel
            ? (e) => {
                const { x } = e.nativeEvent.layout;
                if (!placed.current && x > 160) strip.current?.scrollTo({ x: x - 120, animated: false });
                placed.current = true;
              }
            : undefined
        }
        onPress={() => onChange(o.value)}
        accessibilityRole={multi ? 'checkbox' : 'radio'}
        {...stateProps(multi ? { checked: sel } : { selected: sel, checked: sel })}
        {...spaceKey(() => onChange(o.value))}
        accessibilityLabel={tr(o.label)}
        hitSlop={{ top: 4, bottom: 4 }}
        style={({ pressed }) => [s.chip, sel && s.chipOn, pressed && { backgroundColor: colors.primarySoftPressed }]}>
        {sel ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : o.icon ? <Ionicons name={o.icon} size={15} color={colors.inkSoft} /> : null}
        <Text style={[fonts.medium, s.chipText, sel && { color: colors.primary }]}>{o.label}</Text>
      </Pressable>
    );
  });
  return (
    <View style={{ gap: 8 }} accessibilityRole={multi ? undefined : 'radiogroup'} accessibilityLabel={tr(label)}>
      {label ? <T v="label">{label}</T> : null}
      {swipe ? (
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -side }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: side }}
          keyboardShouldPersistTaps="handled">
          {chips}
        </ScrollView>
      ) : (
        <View style={s.chipWrap}>{chips}</View>
      )}
      {error ? (
        <Row gap={6}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text accessibilityRole="alert" style={[variants.small, { color: colors.danger, flex: 1 }]}>
            {error}
          </Text>
        </Row>
      ) : null}
    </View>
  );
}

/** About how wide a short label is at 15 px. Tamil letters are much wider than Latin ones, and vowel signs add little. */
const roughWidth = (label: string) =>
  [...label.replace(/[\u0B82\u0BBE-\u0BCD\u0D81-\u0D83\u0DCA-\u0DDF\u200D]/g, '')].reduce(
    (sum, c) => sum + (c >= '\u0B80' && c <= '\u0BFF' ? 14.5 : c >= '\u0D80' && c <= '\u0DFF' ? 11 : c === ' ' || c === '·' ? 4.2 : 8.8),
    0
  );

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string; count?: number }[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  // When a label and its count can't share one line, put each count under its label.
  const avail = (width / fontScale - 46) / options.length;
  const stack = options.some((o) => o.count && roughWidth(`${tr(o.label)} · ${o.count}`) + 8 > avail);
  const [track, setTrack] = useState(0);
  return (
    <View style={s.segment} accessibilityRole="tablist" accessibilityLabel={tr(label)}>
      <View style={s.segmentTrack} pointerEvents="none" onLayout={(e) => setTrack(e.nativeEvent.layout.width)}>
        <SlidingThumb index={options.findIndex((o) => o.value === value)} count={options.length} width={track} style={s.segmentOn} />
      </View>
      {options.map((o) => {
        const on = o.value === value;
        const text = [on ? fonts.semibold : fonts.medium, tabular, { fontSize: 15, lineHeight: 20, color: on ? colors.ink : colors.inkSoft, textAlign: 'center' as const }];
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [s.segmentItem, pressed && !on && { opacity: 0.6 }]}
            accessibilityRole="tab"
            accessibilityLabel={o.count ? `${tr(o.label)}, ${o.count}` : tr(o.label)}
            {...stateProps({ selected: on })}
            {...spaceKey(() => onChange(o.value))}>
            {stack ? (
              <>
                <Text style={text}>{o.label}</Text>
                {o.count ? <Text style={[text, { fontSize: 13, lineHeight: 18 }]}>{String(o.count)}</Text> : null}
              </>
            ) : (
              <Text style={text}>
                {tr(o.label)}
                {o.count ? `\u00A0·\u00A0${o.count}` : ''}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A large single or multiple choice, used for type of care and roles. */
export function ChoiceCard({
  icon,
  title,
  body,
  selected,
  onPress,
  multi,
  disabled,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  selected?: boolean;
  onPress: () => void;
  multi?: boolean;
  disabled?: boolean;
}) {
  const tick = multi ? (selected ? 'checkbox' : 'square-outline') : selected ? 'radio-button-on' : 'radio-button-off';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      {...stateProps({ checked: !!selected, disabled: !!disabled })}
      {...(disabled ? null : spaceKey(onPress))}
      accessibilityLabel={body ? `${tr(title)}. ${tr(body)}` : tr(title)}
      style={({ pressed }) => [s.choice, selected && s.choiceOn, pressed && !selected && { backgroundColor: colors.pressed }, disabled && { opacity: 0.6 }]}>
      {icon ? <Ionicons name={icon} size={22} color={selected ? colors.primary : colors.inkSoft} style={{ marginTop: 1 }} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3">{title}</T>
        {body ? <T v="small">{body}</T> : null}
      </View>
      <Ionicons name={tick} size={22} color={selected ? colors.primary : colors.control} style={{ marginTop: 1 }} />
    </Pressable>
  );
}

/** The iPhone switch: Apple's own on iOS, drawn to match on Android and the web. */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  if (Platform.OS !== 'ios') return <DrawnSwitch value={value} onChange={onChange} label={label} disabled={disabled} />;
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      accessibilityLabel={tr(label)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      trackColor={{ true: colors.primary, false: undefined }}
      thumbColor={colors.white}
    />
  );
}

function DrawnSwitch({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(value ? 20 : 0, spring.slide) }] }), [value]);
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={tr(label)}
      {...stateProps({ checked: value, disabled: !!disabled })}
      {...(disabled ? null : spaceKey(() => onChange(!value)))}
      hitSlop={10}
      style={[s.switchTrack, value ? s.switchOn : null, disabled && { opacity: 0.5 }]}>
      <Animated.View style={[s.switchThumb, thumb]} />
    </Pressable>
  );
}

/** An explicit, accessible yes/no box with its sentence. */
export function Checkbox({ checked, onChange, label, error }: { checked: boolean; onChange: (v: boolean) => void; label: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        {...stateProps({ checked })}
        {...spaceKey(() => onChange(!checked))}
        accessibilityLabel={tr(label)}
        style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 4 }, pressed && { opacity: 0.7 }]}>
        <View style={[s.box, checked && { backgroundColor: colors.primary, borderColor: colors.primary }, error && !checked ? { borderColor: colors.danger } : null]}>
          {checked ? <Ionicons name="checkmark" size={18} color={colors.white} /> : null}
        </View>
        <T v="body" style={{ flex: 1 }}>
          {label}
        </T>
      </Pressable>
      {error ? (
        <Row gap={6}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text accessibilityRole="alert" style={[variants.small, { color: colors.danger, flex: 1 }]}>
            {error}
          </Text>
        </Row>
      ) : null}
    </View>
  );
}

export function toggleIn<V>(list: V[], v: V): V[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

// ---------------------------------------------------------------------------
// Sheet: a focused panel over the page (filters). Elevation lives here only.
// ---------------------------------------------------------------------------
export function Sheet({
  visible,
  onClose,
  title,
  headerAction,
  footer,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  headerAction?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const side = useSide();
  return (
    <Modal visible={visible} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, space.sm), paddingHorizontal: space.sm }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(35,34,26,0.34)' }]} onPress={onClose} accessibilityLabel={tr('Close')} accessibilityRole="button" />
        <Animated.View entering={SlideInDown.springify().mass(0.8).damping(22).stiffness(220)} style={s.sheetWrap} accessibilityViewIsModal>
          <Glass radius={36} float={false} dense style={[s.sheet, { paddingBottom: space.lg }]}>
          <View style={s.grabber} />
          <Row style={{ paddingHorizontal: side, paddingBottom: 8, justifyContent: 'space-between' }}>
            <T v="h2" header style={{ flex: 1 }}>
              {title}
            </T>
            {headerAction}
            <IconButton name="close" label="Close" onPress={onClose} size={40} bg={colors.sunken} />
          </Row>
          <ScrollView contentContainerStyle={{ paddingHorizontal: side, paddingBottom: 16, gap: 20 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: side, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }}>{footer}</View> : null}
          </Glass>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Dialogs: the phone's own alert, or the app's own panel in a browser (dialog.tsx)
// ---------------------------------------------------------------------------
export function confirm(title: string, message: string, okText: string, destructive = false): Promise<boolean> {
  [title, message, okText] = [tr(title), tr(message), tr(okText)];
  if (WEB) return ask({ title, message, ok: okText, cancel: tr('Not now'), danger: destructive });
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: tr('Not now'), style: 'cancel', onPress: () => resolve(false) },
        { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      // Android closes the alert when someone taps next to it: that is a "not now" too.
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  );
}

export function notify(title: string, message: string) {
  [title, message] = [tr(title), tr(message)];
  if (WEB) ask({ title, message, ok: tr('OK'), cancel: null, danger: false });
  else Alert.alert(title, message);
}

const s = StyleSheet.create({
  column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  pageIn: { animationKeyframes: { from: { opacity: 0, transform: [{ translateX: 18 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } }, animationDuration: '320ms', animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)' } as object,
  footer: { position: 'absolute', left: 0, right: 0 },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, overflow: 'hidden', boxShadow: shadow.card },
  slice: { backgroundColor: colors.surface, borderCurve: 'continuous', borderColor: colors.rim, borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
  card: { borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, gap: space.md, boxShadow: shadow.card },
  button: { alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FBF7F1',
  },
  badgeText: { color: colors.white, fontSize: 11, lineHeight: 13 },
  verified: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, alignSelf: 'flex-start' },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 14 },
  figure: { flexGrow: 1, gap: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: 12, paddingHorizontal: 16 },
  banner: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  input: { flex: 1, ...fonts.regular, fontSize: 16, lineHeight: 22, color: colors.ink, paddingVertical: 12, minWidth: 0 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.quietBorder,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.ink, fontSize: 15, lineHeight: 20, flexShrink: 1 },
  segment: { flexDirection: 'row', backgroundColor: colors.sunken, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, paddingVertical: 8, paddingHorizontal: 4, borderRadius: radius.pill },
  segmentTrack: { position: 'absolute', top: 3, bottom: 3, left: 3, right: 3 },
  segmentOn: { backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: radius.pill, boxShadow: '0px 2px 8px rgba(70,58,42,0.14), inset 0px 1px 0px rgba(255,255,255,1)' },
  switchTrack: { width: 51, height: 31, borderRadius: 16, padding: 1, borderWidth: 1, borderColor: colors.control, backgroundColor: 'rgba(255,255,255,0.55)' },
  switchOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  switchThumb: { width: 27, height: 27, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: 'rgba(74,90,66,0.22)', boxShadow: '0px 2px 6px rgba(35,39,31,0.28)' },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: space.lg,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.rim,
    boxShadow: shadow.card,
  },
  choiceOn: { borderColor: colors.primary, borderWidth: 2, padding: space.lg - 1, backgroundColor: 'rgba(255,255,255,0.82)' },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 1.5, borderColor: colors.control, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  sheetWrap: { maxHeight: '100%', width: '100%', maxWidth: 720, alignSelf: 'center', borderRadius: 36, boxShadow: shadow.sheet },
  sheet: { maxHeight: '100%' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.quietBorder, marginTop: 8, marginBottom: 8 },
});
