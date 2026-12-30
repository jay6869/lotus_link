import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Press, Pulse, Thumb } from '@/components/motion';
import { fades, Sign, Swap, T, type IconName } from '@/components/ui';
import { spaceKey, stateProps } from '@/lib/a11y';
import type { HomeSide } from '@/lib/home-side';
import { tr, trf } from '@/lib/i18n';
import { colors, radius, shadow } from '@/theme';

/** What waits on a side, in a few words. `now`: somebody has to do something about it. */
export type Waiting = { text: string; now?: boolean } | null;

const SIDES: Record<HomeSide, { title: string; short: string; about: string; icon: [on: IconName, off: IconName] }> = {
  care: { title: 'Care workers', short: 'Carers', about: 'Help at home or in hospital', icon: ['people', 'people-outline'] },
  doctors: { title: 'Doctors', short: 'Doctors', about: 'Take a number and wait at home', icon: ['medkit', 'medkit-outline'] },
  pharmacy: { title: 'Pharmacies', short: 'Pharmacies', about: 'Ask who has your medicines', icon: ['storefront', 'storefront-outline'] },
};

/**
 * The first choice in the app: a care worker, a doctor or a pharmacy. What waits on the sides nobody is
 * looking at is said here too, so nothing is missed.
 *
 * Two sides share a phone's width with a line of text each. Three have room for a name, and what waits on
 * the others stands below them. On a wide screen every side has its line again.
 */
export function SideChoice({ value, onChange, waiting, sides }: { value: HomeSide; onChange: (side: HomeSide) => void; waiting: Partial<Record<HomeSide, Waiting>>; sides: HomeSide[] }) {
  const roomy = useWindowDimensions().width >= 560;
  const [track, setTrack] = useState(0);
  const short = sides.length > 2 && !roomy;
  const news = short ? sides.filter((x) => x !== value && waiting[x]) : [];
  return (
    <View style={s.tray}>
      <View style={{ flexDirection: 'row' }} accessibilityRole="tablist" accessibilityLabel={tr('What do you need?')}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setTrack(e.nativeEvent.layout.width)}>
          <Thumb index={sides.indexOf(value)} count={sides.length} width={track} style={s.chosen} />
        </View>
        {sides.map((x) => {
          const side = SIDES[x];
          const on = x === value;
          const waits = on ? null : waiting[x];
          return (
            <Press
              key={x}
              feel="tab"
              to={0.975}
              onPress={() => onChange(x)}
              outer={{ flex: 1 }}
              style={[s.half, short ? s.short : roomy && sides.length < 3 && s.halfRoomy]}
              accessibilityRole="tab"
              accessibilityLabel={`${tr(side.title)}. ${tr(waits?.text ?? side.about)}`}
              {...stateProps({ selected: on })}
              {...spaceKey(() => onChange(x))}>
              <View style={s.sign}>
                <Swap on={on} off={<Disc icon={side.icon[1]} />}>
                  <Disc icon={side.icon[0]} on />
                </Swap>
              </View>
              {short ? (
                <T v="smallStrong" center color={on ? colors.ink : colors.inkSoft} style={fades}>
                  {side.short}
                </T>
              ) : (
                <View style={[{ gap: 2 }, roomy && sides.length < 3 ? { flex: 1 } : s.words]}>
                  <T v="h3" color={on ? colors.ink : colors.inkSoft} style={fades}>
                    {side.title}
                  </T>
                  <View style={s.line}>
                    {waits?.now ? <Dot key={waits.text} /> : null}
                    <T v={waits ? 'smallStrong' : 'small'} color={waits ? colors.primary : colors.muted} num style={{ flexShrink: 1 }}>
                      {waits?.text ?? side.about}
                    </T>
                  </View>
                </View>
              )}
            </Press>
          );
        })}
      </View>
      {news.map((x) => (
        <Press key={x} feel="row" onPress={() => onChange(x)} accessibilityRole="button" accessibilityLabel={trf('{0}: {1}', tr(SIDES[x].title), tr(waiting[x]!.text))} style={s.news}>
          {waiting[x]!.now ? <Dot key={waiting[x]!.text} /> : null}
          <T v="smallStrong" color={colors.primary} num raw style={{ flex: 1 }}>
            {trf('{0}: {1}', tr(SIDES[x].short), tr(waiting[x]!.text))}
          </T>
          <Sign name="chevron-forward" size={16} color={colors.muted} />
        </Press>
      ))}
    </View>
  );
}

function Dot() {
  return (
    <Pulse style={s.dot}>
      <View style={s.dotIn} />
    </Pulse>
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
  tray: { padding: PAD, borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.rim, backgroundColor: 'rgba(255,255,255,0.34)', boxShadow: shadow.card },
  chosen: { borderRadius: radius.xl - PAD, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.86)', boxShadow: '0px 6px 18px rgba(70,58,42,0.13), 0px 1px 3px rgba(70,58,42,0.08), inset 0px 1px 0px rgba(255,255,255,1)' },
  half: { flex: 1, gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, borderRadius: radius.xl - PAD, borderCurve: 'continuous' },
  halfRoomy: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 18 },
  short: { alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingTop: 14, paddingBottom: 12 },
  sign: { width: 46, height: 46 },
  // Two lines of small text, so the page below stays where it is when the words change.
  words: { minHeight: 23 + 2 + 40 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 8, height: 20, justifyContent: 'center' },
  dotIn: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.rose },
  disc: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft, boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.8)' },
  discOn: { backgroundColor: colors.primary, backgroundImage: 'linear-gradient(to bottom, #52644A, #45543D)', boxShadow: 'inset 0px 1px 1px rgba(255,255,255,0.30), 0px 3px 8px rgba(58,50,40,0.18)' },
  news: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, marginTop: 2, borderRadius: radius.lg, borderCurve: 'continuous' },
});
