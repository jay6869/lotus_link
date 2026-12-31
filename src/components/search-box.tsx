import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';

import { Appear, Press } from '@/components/motion';
import { caret, Ring } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, fonts, radius } from '@/theme';

/** The search box above a list, with a cross that empties it. */
export function SearchBox({ value, onChange, onClear, onSubmit, placeholder, label }: { value: string; onChange: (v: string) => void; onClear: () => void; onSubmit: () => void; placeholder: string; label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.control, paddingLeft: 14, paddingRight: 6, minHeight: 48 }}>
      <Ring on={focused} radius={radius.pill} />
      <Ionicons name="search" size={18} color={colors.muted} />
      <TextInput
        {...caret}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        placeholder={tr(placeholder)}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={tr(label)}
        style={[fonts.regular, { flex: 1, paddingVertical: 12, fontSize: 16, color: colors.ink, minWidth: 0 }, Platform.OS === 'web' && { outlineStyle: 'solid' as const, outlineWidth: 0 }]}
      />
      {value ? (
        <Press feel="round" onPress={onClear} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('Clear search')} style={{ padding: 8, borderRadius: 18 }}>
          <Appear kind="pop">
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Appear>
        </Press>
      ) : null}
    </View>
  );
}
