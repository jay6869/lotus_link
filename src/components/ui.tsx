import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { avatarTints, colors, fonts, radius, shadow, space } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { colors };

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------
type Variant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'strong' | 'small' | 'caption' | 'label';

const variants: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: colors.ink },
  h1: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.ink, letterSpacing: -0.3 },
  h2: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 25, color: colors.ink, letterSpacing: -0.2 },
  h3: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.ink },
  strong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.inkSoft, letterSpacing: 0.2 },
};

export function T({
  v = 'body',
  color,
  center,
  lines,
  style,
  children,
}: {
  v?: Variant;
  color?: string;
  center?: boolean;
  lines?: number;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
}) {
  return (
    <Text numberOfLines={lines} style={[variants[v], color ? { color } : null, center ? { textAlign: 'center' } : null, style]}>
      {children}
    </Text>
  );
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  footer,
  edges = ['bottom'],
  padded = true,
  bg = colors.bg,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  edges?: ('top' | 'bottom')[];
  padded?: boolean;
  bg?: string;
}) {
  const content = padded ? s.content : s.contentFlush;
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: bg }]} edges={footer ? edges.filter((e) => e !== 'bottom') : edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}>
          {children}
        </ScrollView>
      ) : (
        <View style={[content, { flex: 1 }]}>{children}</View>
      )}
      {footer ? (
        <SafeAreaView edges={['bottom']} style={s.footer}>
          {footer}
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

export function Row({ children, gap = space.sm, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Spacer() {
  return <View style={{ flex: 1 }} />;
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.line, marginVertical: space.xs }} />;
}

export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children?: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h2">{title}</T>
        {action ? (
          <Pressable onPress={onAction} hitSlop={10}>
            <T v="strong" color={colors.primary}>
              {action}
            </T>
          </Pressable>
        ) : null}
      </Row>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------
export function Card({
  children,
  onPress,
  style,
  tone = 'white',
  pad = space.lg,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  tone?: 'white' | 'sage' | 'pink' | 'cream' | 'warn' | 'danger' | 'info';
  pad?: number;
}) {
  const bg = {
    white: colors.surface,
    sage: colors.primarySoft,
    pink: colors.accentSoft,
    cream: colors.surfaceAlt,
    warn: colors.warnSoft,
    danger: colors.dangerSoft,
    info: colors.infoSoft,
  }[tone];
  const base = [s.card, { backgroundColor: bg, padding: pad }, tone === 'white' ? shadow : null, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.9 }]}>
      {children}
    </Pressable>
  );
}

export function IconCircle({
  name,
  size = 44,
  color = colors.primary,
  bg = colors.primarySoft,
}: {
  name: IconName;
  size?: number;
  color?: string;
  bg?: string;
}) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.48} color={color} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
type ButtonKind = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'accent';

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  size = 'lg',
  full = true,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'lg' | 'md' | 'sm';
  full?: boolean;
}) {
  const palette: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    accent: { bg: colors.accent, fg: colors.white, border: colors.accent },
    secondary: { bg: colors.surface, fg: colors.primaryDark, border: colors.lineStrong },
    soft: { bg: colors.primarySoft, fg: colors.primaryDark, border: colors.primarySoft },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
  };
  const p = palette[kind];
  const h = { lg: 54, md: 44, sm: 36 }[size];
  const fs = { lg: 16, md: 15, sm: 13 }[size];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.button,
        { minHeight: h, backgroundColor: p.bg, borderColor: p.border, paddingHorizontal: size === 'sm' ? 14 : 20 },
        full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.85 },
      ]}>
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <Row gap={8}>
          {icon ? <Ionicons name={icon} size={fs + 3} color={p.fg} /> : null}
          <Text style={{ fontFamily: fonts.semibold, fontSize: fs, color: p.fg }}>{title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  badge,
  color = colors.ink,
  bg = colors.surface,
  size = 42,
  label,
}: {
  name: IconName;
  onPress: () => void;
  badge?: number;
  color?: string;
  bg?: string;
  size?: number;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
        bg === colors.surface ? shadow : null,
        pressed && { opacity: 0.7 },
      ]}>
      <Ionicons name={name} size={size * 0.5} color={color} />
      {badge ? (
        <View style={s.badgeDot}>
          <Text style={{ color: colors.white, fontFamily: fonts.bold, fontSize: 10 }}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Data display
// ---------------------------------------------------------------------------
export function Avatar({ name, url, size = 48, verified }: { name: string; url?: string | null; size?: number; verified?: boolean }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const tint = avatarTints[(name.charCodeAt(0) || 0) % avatarTints.length];
  return (
    <View style={{ width: size, height: size }}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: size * 0.36, color: tint[1] }}>{initials || '?'}</Text>
        </View>
      )}
      {verified ? (
        <View style={[s.verified, { width: Math.max(16, size * 0.34), height: Math.max(16, size * 0.34), borderRadius: size }]}>
          <Ionicons name="checkmark" size={Math.max(10, size * 0.22)} color={colors.white} />
        </View>
      ) : null}
    </View>
  );
}

export type Tone = 'sage' | 'pink' | 'warn' | 'danger' | 'grey' | 'info' | 'ok';
export const toneColors: Record<Tone, [string, string]> = {
  sage: [colors.primarySoft, colors.primaryDark],
  pink: [colors.accentSoft, colors.accent],
  warn: [colors.warnSoft, colors.warn],
  danger: [colors.dangerSoft, colors.danger],
  grey: ['#EFEBE4', colors.inkSoft],
  info: [colors.infoSoft, colors.info],
  ok: [colors.okSoft, colors.ok],
};

export function Pill({ text, tone = 'sage', icon }: { text: string; tone?: Tone; icon?: IconName }) {
  const [bg, fg] = toneColors[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: fg }}>{text}</Text>
    </View>
  );
}

export function Stars({ value, count, size = 14 }: { value: number; count?: number; size?: number }) {
  return (
    <Row gap={4}>
      <Ionicons name="star" size={size} color="#D99A00" />
      <Text style={{ fontFamily: fonts.semibold, fontSize: size, color: colors.ink }}>{count === 0 ? 'New' : Number(value).toFixed(1)}</Text>
      {count ? <T v="caption">({count})</T> : null}
    </Row>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <Row gap={6}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n} stars`}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={34} color="#D99A00" />
        </Pressable>
      ))}
    </Row>
  );
}

export function Stat({ label, value, icon, tone = 'sage' }: { label: string; value: string; icon: IconName; tone?: Tone }) {
  const [bg, fg] = toneColors[tone];
  return (
    <View style={[s.stat, shadow]}>
      <IconCircle name={icon} size={34} bg={bg} color={fg} />
      <T v="h2" style={{ marginTop: 8 }} lines={1}>
        {value}
      </T>
      <T v="caption" lines={1}>
        {label}
      </T>
    </View>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  danger,
  right,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [s.listRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
      {icon ? (
        <IconCircle name={icon} size={38} bg={danger ? colors.dangerSoft : colors.primarySoft} color={danger ? colors.danger : colors.primary} />
      ) : null}
      <View style={{ flex: 1 }}>
        <T v="strong" color={danger ? colors.danger : colors.ink}>
          {title}
        </T>
        {subtitle ? <T v="small">{subtitle}</T> : null}
      </View>
      {value ? <T v="small">{value}</T> : null}
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </Pressable>
  );
}

export function KeyValue({ icon, k, v }: { icon?: IconName; k: string; v?: ReactNode }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <Row gap={12} style={{ alignItems: 'flex-start', paddingVertical: 4 }}>
      {icon ? <Ionicons name={icon} size={18} color={colors.primary} style={{ marginTop: 9 }} /> : null}
      <View style={{ flex: 1 }}>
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
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 10 }}>
      <IconCircle name={icon} size={72} />
      <T v="h3" center>
        {title}
      </T>
      {body ? (
        <T v="small" center>
          {body}
        </T>
      ) : null}
      {action && onAction ? (
        <View style={{ marginTop: 6 }}>
          <Button title={action} onPress={onAction} size="md" full={false} kind="soft" />
        </View>
      ) : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: 12 }}>
      <ActivityIndicator color={colors.primary} size="large" />
      {label ? <T v="small">{label}</T> : null}
    </View>
  );
}

export function Banner({ tone = 'info', icon = 'information-circle', title, body }: { tone?: Tone; icon?: IconName; title: string; body?: string }) {
  const [bg, fg] = toneColors[tone];
  return (
    <View style={[s.banner, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={22} color={fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong" color={fg}>
          {title}
        </T>
        {body ? (
          <T v="small" color={fg}>
            {body}
          </T>
        ) : null}
      </View>
    </View>
  );
}

export function ErrorText({ text }: { text?: string | null }) {
  if (!text) return null;
  return <Banner tone="danger" icon="alert-circle" title={text} />;
}

export function Progress({ step, total }: { step: number; total: number }) {
  return (
    <Row gap={6}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= step ? colors.primary : colors.lineStrong }} />
      ))}
    </Row>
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
  ...props
}: TextInputProps & { label?: string; hint?: string; icon?: IconName; prefix?: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="label">{label}</T> : null}
      <View
        style={[
          s.inputWrap,
          props.multiline && { alignItems: 'flex-start', paddingVertical: 4 },
          error ? { borderColor: colors.danger } : null,
          props.editable === false && { backgroundColor: colors.surfaceAlt },
        ]}>
        {icon ? <Ionicons name={icon} size={18} color={colors.muted} style={props.multiline ? { marginTop: 13 } : null} /> : null}
        {prefix ? (
          <T v="strong" color={colors.inkSoft}>
            {prefix}
          </T>
        ) : null}
        <TextInput
          placeholderTextColor="#A8A39A"
          accessibilityLabel={label}
          {...props}
          style={[s.input, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, props.style]}
        />
      </View>
      {error ? (
        <T v="small" color={colors.danger}>
          {error}
        </T>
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
}: {
  label?: string;
  options: { value: V; label: string; icon?: IconName }[];
  value: V | V[] | null | undefined;
  onChange: (v: V) => void;
  scroll?: boolean;
}) {
  const on = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  const chips = options.map((o) => (
    <Pressable
      key={String(o.value)}
      onPress={() => onChange(o.value)}
      accessibilityRole="button"
      accessibilityState={{ selected: on(o.value) }}
      style={[s.chip, on(o.value) && s.chipOn]}>
      {o.icon ? <Ionicons name={o.icon} size={15} color={on(o.value) ? colors.white : colors.primary} /> : null}
      <Text style={[s.chipText, on(o.value) && { color: colors.white }]}>{o.label}</Text>
    </Pressable>
  ));
  return (
    <View style={{ gap: 8 }}>
      {label ? <T v="label">{label}</T> : null}
      {scroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
          {chips}
        </ScrollView>
      ) : (
        <View style={s.chipWrap}>{chips}</View>
      )}
    </View>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string; count?: number }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View style={s.segment}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[s.segmentItem, on && s.segmentOn, on && shadow]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}>
            <Text numberOfLines={1} style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 14, color: on ? colors.ink : colors.muted }}>
              {o.label}
              {o.count ? ` · ${o.count}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A tappable card choice with icon, used for big decisions (type of care, mode). */
export function ChoiceCard({
  icon,
  title,
  body,
  selected,
  onPress,
  multi,
}: {
  icon: IconName;
  title: string;
  body?: string;
  selected?: boolean;
  onPress: () => void;
  multi?: boolean;
}) {
  const tick = multi ? (selected ? 'checkbox' : 'square-outline') : selected ? 'checkmark-circle' : 'ellipse-outline';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[s.choiceCard, selected ? s.choiceOn : shadow]}>
      <IconCircle name={icon} size={46} bg={selected ? colors.primary : colors.primarySoft} color={selected ? colors.white : colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3">{title}</T>
        {body ? <T v="small">{body}</T> : null}
      </View>
      <Ionicons name={tick} size={24} color={selected ? colors.primary : colors.lineStrong} />
    </Pressable>
  );
}

/** On/off switch in brand colours (also on web, where the default thumb is teal). */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      accessibilityLabel={label}
      trackColor={{ true: colors.primary, false: colors.lineStrong }}
      thumbColor={colors.white}
      {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.white } as object) : {})}
    />
  );
}

export function toggleIn<V>(list: V[], v: V): V[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

// ---------------------------------------------------------------------------
// Dialogs that also work in the browser (Alert buttons do nothing on web)
// ---------------------------------------------------------------------------
export function confirm(title: string, message: string, okText: string, destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ])
  );
}

export function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.lg, paddingBottom: 48 },
  contentFlush: { gap: space.lg, paddingBottom: 48 },
  footer: {
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 8,
  },
  card: { borderRadius: radius.lg, gap: space.sm },
  button: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: colors.bg,
  },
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
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, minWidth: 96 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 4, borderRadius: radius.md },
  banner: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, paddingVertical: 13, minWidth: 0 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.medium, color: colors.inkSoft, fontSize: 14, flexShrink: 1 },
  segment: { flexDirection: 'row', backgroundColor: '#EBE4D8', borderRadius: radius.pill, padding: 4 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 6, borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.surface },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  choiceOn: { borderColor: colors.primary, backgroundColor: '#F6F9F3' },
});
