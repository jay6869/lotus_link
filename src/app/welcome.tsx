import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LanguageSwitch } from '@/components/language';
import { Button, Row, T, TextLink, useSide, type IconName } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { markWelcomeSeen } from '@/lib/prefs';
import { colors, maxContentWidth } from '@/theme';

const SLIDES: { title: string; body: string; icon: IconName | null }[] = [
  {
    title: 'Care for the people you love',
    body: 'Find verified care workers, patient attendants and helpers near you, in Sinhala, Tamil or English.',
    icon: null,
  },
  {
    title: 'Post once, carers come to you',
    body: 'Tell us who needs care and when. Carers nearby get an alert and say if they can help. You choose.',
    icon: 'megaphone-outline',
  },
  {
    title: 'Checked, rated and in touch',
    body: 'Carers are approved after an ID review, and profiles show qualifications and reviews. Chat in the app and get care notes after each visit.',
    icon: 'shield-checkmark-outline',
  },
];

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const side = useSide();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;

  function done() {
    markWelcomeSeen();
    router.replace('/sign-in');
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: side }}>
      <View style={{ flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
        <View style={{ alignItems: 'flex-end', minHeight: 48, justifyContent: 'center' }}>{!last ? <TextLink title="Skip" accessibilityLabel="Skip the introduction" onPress={done} color={colors.inkSoft} /> : null}</View>

        <View style={{ flex: 1, justifyContent: 'center', gap: 28 }}>
          {slide.icon ? (
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={slide.icon} size={34} color={colors.primary} />
            </View>
          ) : (
            <Row gap={14}>
              <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 64, height: 64 }} contentFit="contain" accessibilityIgnoresInvertColors accessible={false} />
              <View>
                <T v="display" accessibilityLabel="Lotus Link">
                  Lotus Link
                </T>
                <T v="caption">Care · Home · You</T>
              </View>
            </Row>
          )}
          <View style={{ gap: 12, maxWidth: 420 }}>
            <T v="title" header>
              {slide.title}
            </T>
            <T color={colors.inkSoft}>{slide.body}</T>
          </View>
          {i === 0 ? <LanguageSwitch /> : null}
        </View>

        <View style={{ gap: 20 }}>
          <View style={{ flexDirection: 'row', gap: 8 }} accessible accessibilityRole="progressbar" accessibilityLabel={tr(`Page ${i + 1} of ${SLIDES.length}`)}>
            {SLIDES.map((_, k) => (
              <View key={k} style={{ width: k === i ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: k === i ? colors.primary : colors.line }} />
            ))}
          </View>
          <Button title={last ? 'Get started' : 'Next'} icon={last ? undefined : 'arrow-forward'} onPress={() => (last ? done() : setI(i + 1))} />
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.muted} style={{ marginTop: 1 }} />
            <T v="caption" style={{ flex: 1 }}>
              Your details stay private. Carers see the patient’s name and address only after you book them.
            </T>
          </Row>
        </View>
      </View>
    </View>
  );
}
