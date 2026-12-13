import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, IconCircle, T, type IconName } from '@/components/ui';
import { markWelcomeSeen } from '@/lib/prefs';
import { colors, radius, shadow } from '@/theme';

const SLIDES: { title: string; body: string; icons: [IconName, string, string][] }[] = [
  {
    title: 'Care for the people you love',
    body: 'Find verified care workers, patient attendants and helpers near you, in Sinhala, Tamil or English.',
    icons: [],
  },
  {
    title: 'Post once, carers come to you',
    body: 'Tell us who needs care and when. Carers nearby get an alert and say if they can help. You choose.',
    icons: [
      ['megaphone', colors.accentSoft, colors.accent],
      ['hand-left', colors.primarySoft, colors.primaryDark],
      ['checkmark-circle', colors.infoSoft, colors.info],
    ],
  },
  {
    title: 'Checked, rated and in touch',
    body: 'Every carer shows their NIC check, qualifications and reviews. Chat in the app and get care notes after each visit.',
    icons: [
      ['shield-checkmark', colors.primarySoft, colors.primaryDark],
      ['star', colors.warnSoft, colors.warn],
      ['chatbubbles', colors.accentSoft, colors.accent],
    ],
  },
];

export default function Welcome() {
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;

  function done() {
    markWelcomeSeen();
    router.replace('/sign-in');
  }

  return (
    <LinearGradient colors={['#FBF3EC', colors.bg, '#EEF2E8']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1, padding: 24 }}>
        <View style={{ alignItems: 'flex-end', minHeight: 24 }}>
          {!last ? (
            <Pressable onPress={done} hitSlop={12} accessibilityRole="button">
              <T v="strong" color={colors.muted}>
                Skip
              </T>
            </Pressable>
          ) : null}
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 28 }}>
          {i === 0 ? (
            <View style={[s.logoWrap, shadow]}>
              <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 150, height: 150 }} contentFit="contain" />
            </View>
          ) : (
            <View style={s.iconStack}>
              {slide.icons.map(([name, bg, fg], k) => (
                <View key={name} style={[s.iconCard, shadow, { transform: [{ translateY: k === 1 ? -18 : 0 }] }]}>
                  <IconCircle name={name} size={64} bg={bg} color={fg} />
                </View>
              ))}
            </View>
          )}
          {i === 0 ? (
            <View style={{ alignItems: 'center', gap: 2 }}>
              <T v="display" style={{ fontSize: 38, lineHeight: 46 }}>
                Lotus Link
              </T>
              <T v="caption" style={{ letterSpacing: 3 }}>
                CARE · HOME · YOU
              </T>
            </View>
          ) : null}
          <View style={{ gap: 10, maxWidth: 340 }}>
            <T v="h1" center>
              {slide.title}
            </T>
            <T center color={colors.inkSoft}>
              {slide.body}
            </T>
          </View>
        </View>

        <View style={{ gap: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
            {SLIDES.map((_, k) => (
              <View key={k} style={[s.dot, k === i && s.dotOn]} />
            ))}
          </View>
          <Button title={last ? 'Get started' : 'Next'} icon={last ? undefined : 'arrow-forward'} onPress={() => (last ? done() : setI(i + 1))} />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, alignItems: 'center' }}>
            <Ionicons name="lock-closed" size={13} color={colors.muted} />
            <T v="caption">Your details stay private. Carers never see your NIC or address until you book.</T>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  logoWrap: { width: 200, height: 200, borderRadius: 100, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  iconStack: { flexDirection: 'row', gap: 14, alignItems: 'center', height: 200 },
  iconCard: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 18 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.lineStrong },
  dotOn: { width: 26, backgroundColor: colors.primary },
});
