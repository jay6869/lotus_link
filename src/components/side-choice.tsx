import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Press, Pulse, Thumb } from '@/components/motion';
import { fades, Swap, T, type IconName } from '@/components/ui';
import { spaceKey, stateProps } from '@/lib/a11y';
import type { HomeSide } from '@/lib/home-side';
import { tr } from '@/lib/i18n';
import { colors, radius, shadow } from '@/theme';

/** What waits on a side, in a few words. `now`: somebody has to do something about it. */
export type Waiting = { text: string; now?: boolean } | null;

const SIDES: { value: HomeSide; title: string; about: string; icon: [on: IconName, off: IconName] }[] = [
  { value: 'care', title: 'Care workers', about: 'Help at home or in hospital', icon: ['people', 'people-outline'] },
  { value: 'doctors', title: 'Doctors', about: 'Take a number and wait at home', icon: ['medkit', 'medkit-outline'] },
];

/**
 * The first choice in the app: a care worker or a doctor. The half that is open says what it is for;
 * the other one says what waits there, so nothing is missed on the side nobody is looking at.
 */
export function SideChoice({ value, onChange, waiting }: { value: HomeSide; onChange: (side: HomeSide) => void; waiting: Partial<Record<HomeSide, Waiting>> }) {
  const roomy = useWindowDimensions().width >= 560;
  const [track, setTrack] = useState(0);
  return (
    <View style={s.tray} accessibilityRole="tablist" accessibilityLabel={tr('What do you need?')}>
      <View style={s.track} pointerEvents="none" onLayout={(e) => setTrack(e.nativeEvent.layout.width)}>
        <Thumb index={SIDES.findIndex((x) => x.value === value)} count={SIDES.length} width={track} style={s.chosen} />
      </View>
      {SIDES.map((x) => {
        const on = x.value === value;
        const news = on ? null : waiting[x.value];
        return (
          <Press
            key={x.value}
            feel="tab"
            to={0.975}
            onPress={() => onChange(x.value)}
            outer={{ flex: 1 }}
            style={[s.half, roomy && s.halfRoomy]}
            accessibilityRole="tab"
            accessibilityLabel={`${tr(x.title)}. ${tr(news?.text ?? x.about)}`}
            {...stateProps({ selected: on })}
            {...spaceKey(() => onChange(x.value))}>
            <View style={s.sign}>
              <Swap on={on} off={<Disc icon={x.icon[1]} />}>
                <Disc icon={x.icon[0]} on />
              </Swap>
            </View>
            <View style={[{ gap: 2 }, roomy ? { flex: 1 } : s.words]}>
              <T v="h3" color={on ? colors.ink : colors.inkSoft} style={fades}>
                {x.title}
              </T>
              <View style={s.line}>
                {news?.now ? (
                  <Pulse key={news.text} style={s.dot}>
                    <View style={s.dotIn} />
                  </Pulse>
                ) : null}
                <T v={news ? 'smallStrong' : 'small'} color={news ? colors.primary : colors.muted} num style={{ flexShrink: 1 }}>
                  {news?.text ?? x.about}
                </T>
              </View>
            </View>
          </Press>
        );
      })}
    </View>
  );
}

function Disc({ icon, on }: { icon: IconName; on?: boolean }) {
  return (
    <View style={[s.disc, on ? s.discOn : null]}>
      <Ionicons name={icon} size={24} color={on ? colors.white : colors.primary} />
    </View>
  );
}

const PAD = 5;
const s = StyleSheet.create({
  tray: { flexDirection: 'row', padding: PAD, borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, backgroundColor: 'rgba(255,255,255,0.34)', boxShadow: shadow.card },
  track: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, right: PAD },
  chosen: { borderRadius: radius.xl - PAD, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.86)', boxShadow: '0px 6px 18px rgba(70,58,42,0.13), 0px 1px 3px rgba(70,58,42,0.08), inset 0px 1px 0px rgba(255,255,255,1)' },
  half: { flex: 1, gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, borderRadius: radius.xl - PAD, borderCurve: 'continuous' },
  halfRoomy: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 18 },
  sign: { width: 46, height: 46 },
  // Two lines of small text, so the page below stays where it is when the words change.
  words: { minHeight: 23 + 2 + 40 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 8, height: 20, justifyContent: 'center' },
  dotIn: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.rose },
  disc: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.8)' },
  discOn: { backgroundColor: colors.primary, backgroundImage: 'linear-gradient(to bottom, #52644A, #45543D)', boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.30), 0px 3px 8px rgba(58,50,40,0.18)' },
});
