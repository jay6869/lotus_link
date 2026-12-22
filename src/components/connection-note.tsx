import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useReachable } from '@/lib/connection';
import { colors, fonts, radius, shadow } from '@/theme';

/** Says that the phone is offline, so nobody takes an old list for the latest one. Goes away by itself. */
export function ConnectionNote() {
  const { profile } = useAuth();
  const reachable = useReachable();
  const insets = useSafeAreaInsets();
  // Without an account open there is nothing old to see, and signing in says itself what is wrong.
  if (reachable || !profile) return null;
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" role="status" style={[s.wrap, { top: insets.top + 10 }]}>
      <View style={s.pill}>
        <Ionicons name="cloud-offline-outline" size={17} color={colors.white} />
        <T v="caption" color={colors.white} style={[fonts.semibold, { flexShrink: 1 }]}>
          No connection. This may be old.
        </T>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 64, right: 64, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.ink, boxShadow: shadow.float },
});
