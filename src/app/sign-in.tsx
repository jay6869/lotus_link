import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, ChoiceCard, ErrorText, Field, Row, Screen, Segmented, T, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { demoSignIn } from '@/lib/demo';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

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
    <Screen headerless keyboard gap={16}>
      <Row gap={12} style={{ paddingTop: 8 }}>
        <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 48, height: 48 }} contentFit="contain" accessible={false} />
        <View style={{ flex: 1 }}>
          <T v="display" accessibilityLabel="Lotus Link">
            Lotus Link
          </T>
          <T v="small">Trusted care workers, patient attendants and helpers, near you.</T>
        </View>
      </Row>

      {isDemo ? (
        <Card tone="info">
          <T v="h3" header color={colors.info}>
            Demo mode
          </T>
          <T v="small" color={colors.ink}>
            Sample people and requests, nothing is saved. Pick a side to explore. Carers and families in the demo reply to you.
          </T>
          <Row gap={12} wrap>
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Button title="As a family" icon="people-outline" size="md" onPress={() => tryDemo('family')} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Button title="As a carer" icon="medkit-outline" size="md" kind="secondary" onPress={() => tryDemo('carer')} />
            </View>
          </Row>
        </Card>
      ) : null}

      <Segmented
        label="Account"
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
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="I want to">
            <T v="label">I want to</T>
            <ChoiceCard icon="heart-outline" title="Find care" body="For a parent, a patient or my home" selected={goal === 'family'} onPress={() => setGoal('family')} />
            <ChoiceCard icon="medkit-outline" title="Work as a carer" body="Care worker, attendant or helper" selected={goal === 'carer'} onPress={() => setGoal('carer')} />
          </View>
          <Field label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} autoComplete="name" placeholder="As on your NIC" />
          <Field label="Mobile number" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XXXXXXXX" maxLength={10} autoComplete="tel" />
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
      <View style={{ gap: 8 }}>
        <Field
          label="Password"
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!show}
          autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
          hint={mode === 'sign_up' ? 'At least 6 characters.' : undefined}
        />
        <Row style={{ justifyContent: mode === 'sign_in' ? 'space-between' : 'flex-end' }} gap={12} wrap>
          {mode === 'sign_in' ? <TextLink title="Forgot password?" onPress={forgot} /> : null}
          <TextLink title={show ? 'Hide password' : 'Show password'} onPress={() => setShow(!show)} color={colors.inkSoft} />
        </Row>
      </View>
      <ErrorText text={err} />
      {info ? <Banner tone="ok" icon="checkmark-circle-outline" title={info} /> : null}
      <Button title={mode === 'sign_in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />
      {mode === 'sign_up' ? (
        <T v="caption" center>
          By creating an account you agree to the Lotus Link terms and privacy policy.
        </T>
      ) : null}
    </Screen>
  );
}
