import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass, Wall } from '@/components/glass';
import { LanguageSwitch } from '@/components/language';
import { Lotus } from '@/components/lotus';
import { Button, Row, T, TextLink, useSide } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { markWelcomeSeen } from '@/lib/prefs';
import { colors, maxContentWidth } from '@/theme';

// The flower opens a little more on each page, and is the whole logo by the last one.
const SLIDES: { title: string; body: string; open: number }[] = [
  {
    title: 'Care for the people you love',
    body: 'Find verified care workers, patient attendants and helpers near you, in Sinhala, Tamil or English.',
    open: 0.5,
  },
  {
    title: 'Post once, carers come to you',
    body: 'Tell us who needs care and when. Carers nearby get an alert and say if they can help. You choose.',
    open: 0.74,
  },
  {
    title: 'Checked, rated and in touch',
    body: 'Carers are approved after an ID review, and profiles show qualifications and reviews. Chat in the app and get care notes after each visit.',
    open: 1,
  },
];

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const side = useSide();
  const still = useReducedMotion();
  const { height } = useWindowDimensions();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;
  const open = useSharedValue(still ? SLIDES[0].open : 0);

  useEffect(() => {
    open.set(withTiming(SLIDES[i].open, { duration: 1100, easing: Easing.bezier(0.3, 0.6, 0.2, 1) }));
  }, [i, open]);

  function done() {
    markWelcomeSeen();
    router.replace('/sign-in');
  }

  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <View style={{ flex: 1, paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12), paddingHorizontal: 12 }}>
        <View style={{ flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
          <Row style={{ minHeight: 48, justifyContent: 'space-between', paddingHorizontal: side - 12 }}>
            <T v="display" style={{ fontSize: 22, lineHeight: 28 }} color={colors.primary}>
              Lotus Link
            </T>
            {!last ? <TextLink title="Skip" accessibilityLabel="Skip the introduction" onPress={done} color={colors.inkSoft} /> : null}
          </Row>

          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 120 }}>
            <Lotus open={open} archFrom={0.74} size={Math.min(300, Math.max(150, height * 0.3))} />
          </View>

          <Glass radius={36} style={{ padding: side, gap: 20 }}>
            <Animated.View key={i} entering={FadeIn.duration(320)} style={{ gap: 10, minHeight: 132 }}>
              <T v="title" header>
                {slide.title}
              </T>
              <T color={colors.inkSoft}>{slide.body}</T>
            </Animated.View>
            {i === 0 ? <LanguageSwitch /> : null}
            <View style={{ flexDirection: 'row', gap: 6 }} accessible accessibilityRole="progressbar" accessibilityLabel={tr(`Page ${i + 1} of ${SLIDES.length}`)}>
              {SLIDES.map((_, k) => (
                <View key={k} style={{ width: k === i ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: k === i ? colors.primary : colors.quietBorder }} />
              ))}
            </View>
            <Button title={last ? 'Get started' : 'Next'} icon={last ? undefined : 'arrow-forward'} onPress={() => (last ? done() : setI(i + 1))} />
            <Row gap={8} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="lock-closed-outline" size={16} color={colors.muted} style={{ marginTop: 1 }} />
              <T v="caption" style={{ flex: 1 }}>
                Your details stay private. Carers see the patient’s name and address only after you book them.
              </T>
            </Row>
          </Glass>
        </View>
      </View>
    </View>
  );
}
