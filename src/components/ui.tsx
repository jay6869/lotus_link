import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Children, createElement, Fragment, isValidElement, useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentLang, tr } from '@/lib/i18n';
import { avatarTints, colors, fonts, maxContentWidth, overlayShadow, radius, space, tabular } from '@/theme';

// ---------------------------------------------------------------------------
// Language. Every text in the kit goes through this Text, which shows the
// Sinhala or Tamil version when one exists (src/lib/i18n.ts). Mixed text such
// as {n} visits is joined first, so "{0} visits" can be translated as a whole.
// ---------------------------------------------------------------------------
function trChildren(children: ReactNode): ReactNode[] {
  const list = Array.isArray(children) ? (children as ReactNode[]) : [children];
  const plain = list.every((c) => c == null || typeof c === 'boolean' || typeof c === 'string' || typeof c === 'number');
  if (plain) {
    const joined = list.map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : '')).join('');
    return [tr(joined)];
  }
  return list.map((c) => (typeof c === 'string' ? tr(c) : c));
}

// Sinhala and Tamil letters are taller than English ones: give lines more room.
const TALL = 1.2;
function tallStyle(style: TextProps['style']): TextProps['style'] {
  const flat = StyleSheet.flatten(style);
  return flat?.lineHeight ? [style, { lineHeight: Math.round(flat.lineHeight * TALL) }] : style;
}

/** `raw` is for people's own words (chat, notes, reviews): shown as written, never translated. */
function Text({ raw, ...props }: TextProps & { children?: ReactNode; raw?: boolean }) {
  if (currentLang() === 'en') return <RNText {...props} />;
  if (raw) return <RNText {...props} style={tallStyle(props.style)} />;
  const { children, accessibilityLabel, style, ...rest } = props;
  return createElement(RNText, { ...rest, accessibilityLabel: tr(accessibilityLabel), style: tallStyle(style) }, ...trChildren(children));
}

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type InputRef = ComponentRef<typeof TextInput>;
export { colors };

// ---------------------------------------------------------------------------
// Text. One small scale in logical units; everything wraps and scales with the
// phone's text size.
// ---------------------------------------------------------------------------
type Variant = 'title' | 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'strong' | 'small' | 'smallStrong' | 'caption' | 'label' | 'number';

const variants: Record<Variant, TextStyle> = {
  title: { ...fonts.bold, fontSize: 28, lineHeight: 34, color: colors.ink, letterSpacing: -0.4 },
  display: { ...fonts.wordmark, fontSize: 28, lineHeight: 34, color: colors.ink },
  h1: { ...fonts.bold, fontSize: 28, lineHeight: 34, color: colors.ink, letterSpacing: -0.4 },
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
}) {
  return (
    <Text
      raw={raw}
      numberOfLines={lines}
      accessibilityRole={header ? 'header' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={[variants[v], color ? { color } : null, center ? { textAlign: 'center' } : null, num ? tabular : null, style]}>
      {children}
    </Text>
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

/** Lifts its content above the keyboard, below the stack header (measured, not guessed). */
export function KeyboardShell({ children }: { children: ReactNode }) {
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={{ flex: 1 }}>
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
  const at = (key: K) => (e: LayoutChangeEvent) => {
    ys.current[key] = e.nativeEvent.layout.y;
  };
  const reveal = (key: K) => {
    const y = ys.current[key];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: !reduced });
  };
  return { scrollRef, at, reveal };
}

/**
 * A page. Insets have one owner each:
 * - top: the stack header, or this Screen when `tab` (tab screens have no header);
 * - bottom: the tab bar when `tab`, the footer when there is one, otherwise the scroll padding.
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
  /** Persistent actions pinned to the bottom (Back/Next, Send). */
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
  const side = useSide();
  const kb = useKeyboardShown();
  const content: StyleProp<ViewStyle> = [
    s.column,
    {
      paddingHorizontal: padded ? side : 0,
      paddingTop: tab ? 8 : space.md,
      paddingBottom: footer || tab ? space.xl : insets.bottom + space.xl,
      gap,
    },
  ];
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={[content, { flex: 1 }]}>{children}</View>
  );
  const page = (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: tab || headerless ? insets.top : 0 }}>
      {body}
      {footer ? (
        <View style={[s.footer, { paddingBottom: kb ? space.md : Math.max(insets.bottom, space.md) }]}>
          <View style={[s.column, { paddingHorizontal: side, gap: space.sm }]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
  return keyboard ? <KeyboardShell>{page}</KeyboardShell> : page;
}

/**
 * A long list page: one virtualised vertical list (no ScrollView around it).
 * Items sit on one white group with inset hairlines, like Group.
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
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: tab ? insets.top : 0 }}>
      <FlatList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={({ item, index }) => (
          <View style={[s.column, { paddingHorizontal: side }]}>
            <View
              style={[
                { backgroundColor: colors.surface, overflow: 'hidden' },
                index === 0 && { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
                index === last && { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
              ]}>
              {index > 0 ? <Divider inset={inset} /> : null}
              {renderItem(item)}
            </View>
          </View>
        )}
        ListHeaderComponent={header ? <View style={[s.column, { paddingHorizontal: side, paddingTop: tab ? 8 : space.md, paddingBottom: space.lg, gap: space.lg }]}>{header}</View> : undefined}
        ListEmptyComponent={empty ? <View style={[s.column, { paddingHorizontal: side }]}>{empty}</View> : undefined}
        ListFooterComponent={<View style={[s.column, { paddingHorizontal: side, paddingTop: space.lg, paddingBottom: tab ? space.xl : insets.bottom + space.xl, gap: space.md }]}>{footer}</View>}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        windowSize={7}
      />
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
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }} gap={space.md}>
        <T v="h2" header style={{ flex: 1 }}>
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

/** One flat white group; related rows are separated by inset hairlines. */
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
  sage: colors.primarySoft,
  warn: colors.warnSoft,
  danger: colors.dangerSoft,
  info: colors.infoSoft,
  sunken: colors.sunken,
} as const;

/** A single flat surface. Never put one inside another. */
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tr(accessibilityLabel)} style={({ pressed }) => [base, pressed && { backgroundColor: tone === 'white' ? colors.pressed : toneBg[tone], opacity: tone === 'white' ? 1 : 0.85 }]}>
      {children}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
type ButtonKind = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'dangerSolid' | 'accent';

const buttonPalette: Record<ButtonKind, { bg: string; pressed: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.white, border: colors.primary },
  accent: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.white, border: colors.primary },
  secondary: { bg: colors.surface, pressed: colors.pressed, fg: colors.primary, border: '#C3CCC5' },
  soft: { bg: colors.primarySoft, pressed: '#DCEADF', fg: colors.primary, border: colors.primarySoft },
  ghost: { bg: 'transparent', pressed: colors.sunken, fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.dangerSoft, pressed: '#F9DCD9', fg: colors.danger, border: colors.dangerSoft },
  dangerSolid: { bg: colors.danger, pressed: '#8E2627', fg: colors.white, border: colors.danger },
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
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr(accessibilityLabel ?? title)}
      accessibilityHint={tr(accessibilityHint)}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      onPress={onPress}
      disabled={off}
      hitSlop={size === 'sm' ? 4 : undefined}
      style={({ pressed }) => [
        s.button,
        { minHeight: h, backgroundColor: pressed ? p.pressed : p.bg, borderColor: p.border, paddingHorizontal: size === 'sm' ? 14 : 20 },
        full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' },
        disabled && !loading && { opacity: 0.45 },
      ]}>
      <Row gap={8} style={{ justifyContent: 'center', flexShrink: 1 }}>
        {loading ? <ActivityIndicator color={p.fg} size="small" /> : icon ? <Ionicons name={icon} size={fs + 3} color={p.fg} /> : null}
        <Text style={[fonts.semibold, { fontSize: fs, lineHeight: fs + 6, color: p.fg, textAlign: 'center', flexShrink: 1 }]}>{title}</Text>
      </Row>
    </Pressable>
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
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={tr(accessibilityLabel ?? title)}
      accessibilityState={{ disabled: !!disabled }}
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
}: {
  name: IconName;
  onPress: () => void;
  badge?: number;
  color?: string;
  bg?: string;
  size?: number;
  label: string;
  disabled?: boolean;
}) {
  const slop = Math.max(0, Math.ceil((48 - size) / 2));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? tr(`${label}, ${badge} unread`) : tr(label)}
      onPress={onPress}
      disabled={disabled}
      hitSlop={slop}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: pressed ? colors.sunken : bg, alignItems: 'center', justifyContent: 'center' },
        disabled && { opacity: 0.45 },
      ]}>
      <Ionicons name={name} size={Math.round(size * 0.52)} color={color} />
      {badge ? (
        <View style={s.badge} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={[fonts.bold, s.badgeText]}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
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
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {url ? (
        <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.sunken }} contentFit="cover" transition={120} />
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
          accessibilityState={{ checked: value === n }}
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
        <View key={x.label} style={s.figure} accessible accessibilityLabel={tr(x.accessibilityLabel) ?? `${x.value} ${tr(x.label)}`}>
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
  return (
    <Pressable
      onPress={onPress}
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

/** Quiet placeholder blocks shaped like the page, for first loads. */
export function Loading({ label }: { label?: string }) {
  const side = useSide();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }} accessible accessibilityRole="progressbar" accessibilityLabel={tr(label ?? 'Loading')}>
      <View style={[s.column, { paddingHorizontal: side, paddingTop: 24, gap: 24 }]}>
        <View style={{ gap: 10 }}>
          <View style={[s.block, { width: '30%', height: 14 }]} />
          <View style={[s.block, { width: '55%', height: 26 }]} />
        </View>
        <View style={[s.group, { padding: 16, gap: 12 }]}>
          <View style={[s.block, { width: '70%', height: 16 }]} />
          <View style={[s.block, { width: '45%', height: 14 }]} />
        </View>
        <View style={[s.group, { padding: 16, gap: 12 }]}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ gap: 8 }}>
              <View style={[s.block, { width: '60%', height: 16 }]} />
              <View style={[s.block, { width: '85%', height: 14 }]} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** A failed first load: say so plainly and offer Retry. */
export function ErrorState({
  message,
  onRetry,
  title = "Couldn't load this",
  retryTitle = 'Try again',
}: {
  message?: string | null;
  onRetry?: () => void;
  title?: string;
  retryTitle?: string;
}) {
  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingVertical: 40, gap: 10 }} accessibilityLiveRegion="polite">
        <Ionicons name="cloud-offline-outline" size={30} color={colors.muted} />
        <T v="h3" center>
          {title}
        </T>
        <T v="small" center style={{ maxWidth: 360 }}>
          {message && !/fetch|network/i.test(message) ? message : 'Check your internet connection and try again.'}
        </T>
        {onRetry ? (
          <View style={{ marginTop: 8 }}>
            <Button title={retryTitle} icon={retryTitle === 'Try again' ? 'refresh' : undefined} kind="soft" size="md" full={false} onPress={onRetry} />
          </View>
        ) : null}
      </View>
    </Screen>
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
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.primary : colors.line }} />
      ))}
    </View>
  );
}

/** "Step 2 of 4" + progress + one heading. */
export function StepHeader({ step, total, title, right }: { step: number; total: number; title: string; right?: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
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
  const off = props.editable === false;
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
          style={[s.input, props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }, off && { color: colors.inkSoft }, props.style]}
        />
      </View>
      {error ? (
        <Row gap={6} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} style={{ marginTop: 2 }} />
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[variants.small, { color: colors.danger, flex: 1 }]}>
            {error}
          </Text>
        </Row>
      ) : hint ? (
        <T v="caption">{hint}</T>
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
  const on = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  const chips = options.map((o) => {
    const sel = on(o.value);
    return (
      <Pressable
        key={String(o.value)}
        onPress={() => onChange(o.value)}
        accessibilityRole={multi ? 'checkbox' : 'radio'}
        accessibilityState={multi ? { checked: sel } : { selected: sel, checked: sel }}
        accessibilityLabel={tr(o.label)}
        hitSlop={{ top: 4, bottom: 4 }}
        style={({ pressed }) => [s.chip, sel && s.chipOn, pressed && { backgroundColor: sel ? '#DCEADF' : colors.pressed }]}>
        {sel ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : o.icon ? <Ionicons name={o.icon} size={15} color={colors.inkSoft} /> : null}
        <Text style={[fonts.medium, s.chipText, sel && { color: colors.primary }]}>{o.label}</Text>
      </Pressable>
    );
  });
  return (
    <View style={{ gap: 8 }} accessibilityRole={multi ? undefined : 'radiogroup'} accessibilityLabel={tr(label)}>
      {label ? <T v="label">{label}</T> : null}
      {scroll ? (
        <ScrollView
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
  const stack = options.some((o) => o.count && (o.label.length + String(o.count).length + 3) * 8.2 + 18 > avail);
  return (
    <View style={s.segment} accessibilityRole="tablist" accessibilityLabel={tr(label)}>
      {options.map((o) => {
        const on = o.value === value;
        const text = [on ? fonts.semibold : fonts.medium, tabular, { fontSize: 15, lineHeight: 20, color: on ? colors.ink : colors.inkSoft, textAlign: 'center' as const }];
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [s.segmentItem, on && s.segmentOn, pressed && !on && { backgroundColor: colors.pressed }]}
            accessibilityRole="tab"
            accessibilityLabel={o.count ? `${tr(o.label)}, ${o.count}` : tr(o.label)}
            accessibilityState={{ selected: on }}>
            {stack ? (
              <>
                <Text style={text}>{o.label}</Text>
                <Text style={[text, { fontSize: 13, lineHeight: 18 }]}>{o.count ? String(o.count) : ' '}</Text>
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
      accessibilityState={{ checked: !!selected, disabled: !!disabled }}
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

/** Native switch in brand colours (also on web, where the default thumb is teal). */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      accessibilityLabel={tr(label)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      trackColor={{ true: colors.primary, false: colors.control }}
      thumbColor={colors.white}
      ios_backgroundColor={colors.control}
      {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.white } as object) : {})}
    />
  );
}

/** An explicit, accessible yes/no box with its sentence. */
export function Checkbox({ checked, onChange, label, error }: { checked: boolean; onChange: (v: boolean) => void; label: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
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
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(24,33,28,0.32)' }]} onPress={onClose} accessibilityLabel={tr('Close')} accessibilityRole="button" />
        <View style={[s.sheet, overlayShadow, { paddingBottom: Math.max(insets.bottom, space.md) }]} accessibilityViewIsModal>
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
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Dialogs that also work in the browser (Alert buttons do nothing on web)
// ---------------------------------------------------------------------------
export function confirm(title: string, message: string, okText: string, destructive = false): Promise<boolean> {
  [title, message, okText] = [tr(title), tr(message), tr(okText)];
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: tr('Not now'), style: 'cancel', onPress: () => resolve(false) },
      { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ])
  );
}

export function notify(title: string, message: string) {
  [title, message] = [tr(title), tr(message)];
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

const s = StyleSheet.create({
  column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  footer: {
    backgroundColor: colors.surface,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  card: { borderRadius: radius.lg, gap: space.md },
  button: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, paddingVertical: 8 },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.bg,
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
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 8 },
  figure: { flexGrow: 1, flexBasis: 92, gap: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: 12, paddingHorizontal: 16 },
  block: { backgroundColor: colors.sunken, borderRadius: 6 },
  banner: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: 12,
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
    borderColor: '#C3CCC5',
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.ink, fontSize: 15, lineHeight: 20, flexShrink: 1 },
  segment: { flexDirection: 'row', backgroundColor: colors.sunken, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  choiceOn: { borderColor: colors.primary, borderWidth: 2, padding: space.lg - 1, backgroundColor: '#F5F9F6' },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 1.5, borderColor: colors.control, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '90%', width: '100%', maxWidth: 720, alignSelf: 'center' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: 8, marginBottom: 8 },
});
