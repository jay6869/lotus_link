import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner, Button, Card, ChoiceCard, ErrorText, Field, Row, Segmented, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { demoSignIn } from '@/lib/demo';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors, radius } from '@/theme';

// Email + password for now. Phone OTP comes once an SMS provider is set up in Supabase.
export default function SignIn() {
  const { setMode: setAppMode } = useAuth();
  const [mode, setMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [goal, setGoal] = useState<'family' | 'carer'>('family');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email address.');
    if (password.length < 6) return setErr('Your password needs at least 6 characters.');
    if (mode === 'sign_up' && (!fullName.trim() || !/^0\d{9}$/.test(phone.trim()))) {
      return setErr('Enter your full name and a 10-digit mobile number starting with 0.');
    }
    setBusy(true);
    try {
      if (mode === 'sign_in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace('/(tabs)');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim(), phone: phone.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setInfo('Check your email to confirm your account, then sign in.');
          setMode('sign_in');
          return;
        }
        if (goal === 'carer') {
          await setAppMode('carer');
          router.replace('/(tabs)');
          router.push('/provider/apply');
        } else router.replace('/(tabs)');
      }
    } catch (e) {
      const msg = errorText(e);
      setErr(msg === 'Invalid login credentials' ? 'That email and password do not match. Try again or create an account.' : msg);
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Type your email above first, then tap "Forgot password".');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error) setErr(errorText(error));
    else setInfo('We sent a password reset link to your email.');
  }

  function tryDemo(as: 'family' | 'carer') {
    demoSignIn(as);
    router.replace('/(tabs)');
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={['#F6E4DE', '#EEF2E8']} style={s.hero}>
        <SafeAreaView edges={['top']} style={{ alignItems: 'center', gap: 6, paddingBottom: 28 }}>
          <View style={s.logo}>
            <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 74, height: 74 }} contentFit="contain" />
          </View>
          <T v="display">Lotus Link</T>
          <T v="small" center style={{ maxWidth: 300 }}>
            Trusted care workers, patient attendants and helpers, near you.
          </T>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {isDemo ? (
            <Card tone="pink">
              <T v="h3" color={colors.accent}>
                Demo mode
              </T>
              <T v="small" color={colors.accent}>
                Sample people and requests, nothing is saved. Pick a side to explore. Carers and families in the demo reply to you.
              </T>
              <Row style={{ marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <Button title="As a family" icon="people" size="md" kind="accent" onPress={() => tryDemo('family')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title="As a carer" icon="medkit" size="md" kind="secondary" onPress={() => tryDemo('carer')} />
                </View>
              </Row>
            </Card>
          ) : null}

          <Segmented
            options={[
              { value: 'sign_in', label: 'Sign in' },
              { value: 'sign_up', label: 'Create account' },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v);
              setErr(null);
            }}
          />

          {mode === 'sign_up' ? (
            <>
              <T v="label">I want to</T>
              <ChoiceCard icon="heart" title="Find care" body="For a parent, a patient or my home" selected={goal === 'family'} onPress={() => setGoal('family')} />
              <ChoiceCard icon="medkit" title="Work as a carer" body="Care worker, attendant or helper" selected={goal === 'carer'} onPress={() => setGoal('carer')} />
              <Field label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} autoComplete="name" placeholder="As on your NIC" />
              <Field label="Mobile number" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XXXXXXXX" maxLength={10} />
            </>
          ) : null}
          <Field
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            placeholder="you@example.com"
          />
          <View>
            <Field
              label="Password"
              icon="lock-closed-outline"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!show}
              autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
              hint={mode === 'sign_up' ? 'At least 6 characters.' : undefined}
              placeholder="••••••"
            />
            <Pressable onPress={() => setShow(!show)} style={s.eye} hitSlop={8} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'}>
              <T v="caption" color={colors.primary}>
                {show ? 'Hide' : 'Show'}
              </T>
            </Pressable>
          </View>
          <ErrorText text={err} />
          {info ? <Banner tone="ok" icon="checkmark-circle" title={info} /> : null}
          <Button title={mode === 'sign_in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />
          {mode === 'sign_in' ? (
            <Pressable onPress={forgot} style={{ alignSelf: 'center' }} hitSlop={8}>
              <T v="strong" color={colors.primary}>
                Forgot password?
              </T>
            </Pressable>
          ) : (
            <T v="caption" center>
              By creating an account you agree to the Lotus Link terms and privacy policy.
            </T>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  logo: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  body: { padding: 20, gap: 14, paddingBottom: 48 },
  eye: { position: 'absolute', right: 14, top: 40 },
});
