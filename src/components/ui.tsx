import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Lotus Link brand colours (see project-files/logo/lotus-link/README.md)
export const C = {
  sage: '#6B7B5E',
  deepSage: '#5F7155',
  leaf: '#7A8C6A',
  pink: '#E8A39C',
  rose: '#B8665E',
  cream: '#F7F2EA',
  card: '#FFFDF9',
  dark: '#1E2A22',
  muted: '#6A7268',
  line: '#E4DDD1',
  danger: '#B3261E',
  warn: '#9A6B00',
  ok: '#2F6B3A',
};

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  edges = ['bottom'],
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: ('top' | 'bottom')[];
}) {
  return (
    <SafeAreaView style={s.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
          {children}
        </ScrollView>
      ) : (
        <View style={[s.scroll, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}
export function H2({ children }: { children: ReactNode }) {
  return <Text style={s.h2}>{children}</Text>;
}
export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[s.p, muted && { color: C.muted }, style]}>{children}</Text>;
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: ViewStyle }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
}) {
  const bg = { primary: C.deepSage, secondary: C.card, danger: C.danger, ghost: 'transparent' }[kind];
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : C.deepSage;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, borderColor: kind === 'secondary' ? C.deepSage : bg },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#A39E94" style={[s.input, props.multiline && { minHeight: 80 }]} {...props} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Single or multiple choice shown as tappable chips. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: { value: T; label: string }[];
  value: T | T[] | null | undefined;
  onChange: (v: T) => void;
}) {
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.chips}>
        {options.map((o) => (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            style={[s.chip, selected(o.value) && s.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: selected(o.value) }}>
            <Text style={[s.chipText, selected(o.value) && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function toggleIn<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function Badge({ text, tone = 'sage' }: { text: string; tone?: 'sage' | 'pink' | 'warn' | 'danger' | 'grey' }) {
  const colors = {
    sage: ['#E3EADB', C.deepSage],
    pink: ['#F8E1DE', C.rose],
    warn: ['#FBEFD3', C.warn],
    danger: ['#F7DCDA', C.danger],
    grey: ['#ECE8E1', C.muted],
  }[tone];
  return (
    <View style={[s.badge, { backgroundColor: colors[0] }]}>
      <Text style={[s.badgeText, { color: colors[1] }]}>{text}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.cream }}>
      <ActivityIndicator color={C.deepSage} size="large" />
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ paddingVertical: 32, alignItems: 'center', gap: 6 }}>
      <Text style={[s.h2, { textAlign: 'center' }]}>{title}</Text>
      {body ? <P muted style={{ textAlign: 'center' }}>{body}</P> : null}
    </View>
  );
}

export function ErrorText({ text }: { text?: string | null }) {
  if (!text) return null;
  return <Text style={{ color: C.danger, fontSize: 14 }}>{text}</Text>;
}

export function KeyValue({ k, v }: { k: string; v?: ReactNode }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 2 }}>
      <Text style={[s.p, { color: C.muted, width: 120 }]}>{k}</Text>
      <Text style={[s.p, { flex: 1 }]}>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.cream },
  scroll: { padding: 16, gap: 14, paddingBottom: 48 },
  h1: { fontSize: 26, fontWeight: '700', color: C.dark },
  h2: { fontSize: 18, fontWeight: '700', color: C.dark },
  p: { fontSize: 15, color: C.dark, lineHeight: 21 },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: C.line,
  },
  button: {
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: C.dark },
  hint: { fontSize: 12, color: C.muted },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: C.dark,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.sage,
    backgroundColor: '#fff',
  },
  chipOn: { backgroundColor: C.sage, borderColor: C.sage },
  chipText: { color: C.deepSage, fontSize: 14 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '600' },
});

/** Yes/no question that works on Android and in the browser (Alert buttons do nothing on web). */
export function confirm(title: string, message: string, okText: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, onPress: () => resolve(true) },
    ])
  );
}

/** One-button message that also shows in the browser. */
export function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}
