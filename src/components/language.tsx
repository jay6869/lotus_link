import { Text, View } from 'react-native';

import { Press } from '@/components/motion';
import { fades } from '@/components/ui';
import { spaceKey, stateProps } from '@/lib/a11y';
import { LANGUAGES, setLang, useLang, type Lang } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

/**
 * සිංහල · தமிழ் · English, each written in its own script so anyone can find
 * theirs, whatever language the app is in now.
 */
export function LanguageSwitch({ onChange }: { onChange?: (l: Lang) => void }) {
  const lang = useLang();
  const pick = (l: Lang) => {
    setLang(l);
    onChange?.(l);
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="Language / භාෂාව / மொழி">
      {LANGUAGES.map((l) => {
        const on = l.value === lang;
        return (
          <Press
            key={l.value}
            feel="chip"
            onPress={() => pick(l.value)}
            accessibilityRole="radio"
            {...stateProps({ checked: on })}
            {...spaceKey(() => pick(l.value))}
            accessibilityLabel={`${l.label} (${l.english})`}
            hitSlop={4}
            style={{
              minHeight: 40,
              paddingHorizontal: 14,
              borderRadius: 20,
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: on ? colors.primary : colors.quietBorder,
              backgroundColor: on ? colors.primarySoft : colors.surface,
              borderCurve: 'continuous',
            }}>
            <Text style={[on ? fonts.semibold : fonts.regular, fades, { fontSize: 15, lineHeight: 22, color: on ? colors.primary : colors.ink }]}>{l.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}
