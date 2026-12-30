import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass, Wall } from '@/components/glass';
import { LanguageSwitch } from '@/components/language';
import { Lotus } from '@/components/lotus';
import { Appear } from '@/components/motion';
import { Button, fades, Row, T, TextLink, useSide } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { markWelcomeSeen } from '@/lib/prefs';
import { colors, maxContentWidth } from '@/theme';

// The flower opens a little more on each page, and is the whole logo by the last one.
const SLIDES: { title: string; body: string; open: number }[] = [
  {
    title: 'Care for the people you love',
    body: 'Find checked care workers, doctors and pharmacies near you, in Sinhala, Tamil or English.',
    open: 0.45,
  },
  {
    title: 'Post once, carers come to you',
    body: 'Tell us who needs care and when. Carers nearby get an alert and say if they can help. You choose.',
    open: 0.6,
  },
  {
    title: 'Take a number, wait at home',
    body: 'See when to leave for the doctor. A checked carer can go along and ask your questions.',
    open: 0.74,
  },
  {
    title: 'Ask once, know who has them',
    body: 'Send your list of medicines to pharmacies near you. They tell you what they have and put it aside.',
    open: 0.88,
  },
  {
    title: 'Checked, rated and in touch',
    body: 'Carers are approved after an ID review, and profiles show qualifications and reviews. Chat in the app and get care notes after each visit.',
    open: 1,
  },
];

/** The dot of the page that is open grows into a line; browsers only. */
const STRETCHES: object | null = fades && { transitionProperty: 'width, background-color', transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' };

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const side = useSide();
  const { height } = useWindowDimensions();
  const [card, setCard] = useState(0);
  const top = Math.max(insets.top, 12);
  const bottom = Math.max(insets.bottom, 12);
  // On a small phone, or one held sideways, the flower gives way so that Next stays on the screen.
  const flower = height >= 480 && (!card || height - top - 48 - card - bottom > 60);
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;

  /** "Get started" opens a new account; "Skip" the sign-in page, for people who have one. */
  function done(isNew: boolean) {
    markWelcomeSeen();
    router.replace(isNew ? '/sign-in?new=1' : '/sign-in');
  }

  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: top, paddingBottom: bottom, paddingHorizontal: 12 }}
        showsVerticalScrollIndicator={false}>
        <View style={{ flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
          <Row style={{ minHeight: 48, justifyContent: 'space-between', paddingHorizontal: side - 12 }}>
            <T v="display" style={{ fontSize: 22, lineHeight: 28 }} color={colors.primary}>
              Lotus Link
            </T>
            {!last ? <TextLink title="Skip" accessibilityLabel="Skip the introduction" onPress={() => done(false)} color={colors.inkSoft} /> : null}
          </Row>

          {flower ? (
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', minHeight: 120 }}>
              <Lotus open={slide.open} archFrom={0.74} size={Math.min(300, Math.max(120, height * 0.3))} />
            </View>
          ) : null}

          <View onLayout={(e) => setCard(Math.round(e.nativeEvent.layout.height))}>
            <Glass radius={36} style={{ padding: side, gap: 20 }}>
              <Appear key={i} style={{ gap: 10, minHeight: height < 480 ? 0 : 132 }}>
                <T v="title" header>
                  {slide.title}
                </T>
                <T color={colors.inkSoft}>{slide.body}</T>
              </Appear>
              {i === 0 ? <LanguageSwitch /> : null}
              <View style={{ flexDirection: 'row', gap: 6 }} accessible accessibilityRole="progressbar" accessibilityLabel={tr(`Page ${i + 1} of ${SLIDES.length}`)}>
                {SLIDES.map((_, k) => (
                  <View key={k} style={[{ width: k === i ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: k === i ? colors.primary : colors.quietBorder }, fades, STRETCHES]} />
                ))}
              </View>
              <Button title={last ? 'Get started' : 'Next'} icon={last ? undefined : 'arrow-forward'} onPress={() => (last ? done(true) : setI(i + 1))} />
              <Row gap={8} style={{ alignItems: 'flex-start' }}>
                <Ionicons name="lock-closed-outline" size={16} color={colors.muted} style={{ marginTop: 1 }} />
                <T v="caption" style={{ flex: 1 }}>
                  Your details stay private. Carers see the patient’s name and address only after you book them.
                </T>
              </Row>
            </Glass>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
