import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { LanguageSwitch } from '@/components/language';
import { Banner, Button, Card, ChoiceCard, ErrorText, Field, Row, Screen, Segmented, T, TextLink } from '@/components/ui';
import { useAuth, type Mode } from '@/lib/auth';
import { toE164 } from '@/lib/care';
import { contactProblem } from '@/lib/contact';
import { demoSignIn } from '@/lib/demo';
import { setReviewerAway } from '@/lib/prefs';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

/**
 * Phone sign-in needs an SMS provider in Supabase (Auth > Providers > Phone), so it
 * shows only when EXPO_PUBLIC_PHONE_SIGNIN=on, and always in demo mode (code 123456).
 */
const PHONE_SIGNIN = isDemo || process.env.EXPO_PUBLIC_PHONE_SIGNIN === 'on';

export default function SignIn() {
  const { setMode: setAppMode } = useAuth();
  const [mode, setMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [goal, setGoal] = useState<'family' | 'carer'>('family');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Nobody is signed in here, so a reviewer who signs in next starts on the review side.
  useEffect(() => setReviewerAway(null), []);

  async function submit() {
    setErr(null);
    setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email address.');
    if (password.length < 6) return setErr('Your password needs at least 6 characters.');
    if (mode === 'sign_up' && (!fullName.trim() || !/^0\d{9}$/.test(phone.trim()))) {
      return setErr('Enter your full name and a 10-digit mobile number starting with 0.');
    }
    if (mode === 'sign_up' && contactProblem(fullName)) return setErr('Write only your name here. Your number has its own box.');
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
        await afterSignIn(true);
      }
    } catch (e) {
      const msg = errorText(e);
      setErr(msg === 'Invalid login credentials' ? 'That email and password do not match. Try again or create an account.' : msg);
    } finally {
      setBusy(false);
    }
  }

  // A new code can be asked for after a minute. canResend is set to false
  // where the code is sent, so the effect only starts the timer.
  useEffect(() => {
    if (!codeSentTo) return;
    const t = setTimeout(() => setCanResend(true), 60000);
    return () => clearTimeout(t);
  }, [codeSentTo, sentCount]);

  async function afterSignIn(isNew: boolean) {
    if (isNew && goal === 'carer') {
      await setAppMode('carer');
      router.replace('/(tabs)');
      router.push('/provider/apply');
    } else router.replace('/(tabs)');
  }

  async function sendCode() {
    setErr(null);
    setInfo(null);
    const e164 = toE164(phone);
    if (!e164) return setErr('Enter your mobile number, for example 0771234567.');
    if (mode === 'sign_up' && !fullName.trim()) return setErr('Enter your full name.');
    if (mode === 'sign_up' && contactProblem(fullName)) return setErr('Write only your name here. Your number has its own box.');
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      phone: e164,
      options: { shouldCreateUser: mode === 'sign_up', ...(mode === 'sign_up' ? { data: { full_name: fullName.trim(), phone: e164 } } : {}) },
    });
    setBusy(false);
    if (error) {
      return setErr(/signups not allowed|user not found/i.test(error.message) ? 'No account uses this number yet. Choose "Create account".' : errorText(error));
    }
    setCode('');
    setCanResend(false);
    setSentCount((n) => n + 1);
    setCodeSentTo(e164);
  }

  async function verifyCode() {
    setErr(null);
    if (!codeSentTo) return;
    if (!/^\d{6}$/.test(code.trim())) return setErr('Enter the 6-digit code from the SMS.');
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: codeSentTo, token: code.trim(), type: 'sms' });
    setBusy(false);
    if (error) return setErr(/expired|invalid/i.test(error.message) ? 'That code is wrong or too old. Check the SMS or ask for a new code.' : errorText(error));
    await afterSignIn(mode === 'sign_up');
  }

  async function forgot() {
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Type your email above first, then tap "Forgot password".');
    // The email link opens the app on the "new password" screen.
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: Linking.createURL(`${Platform.OS === 'web' ? (process.env.EXPO_BASE_URL ?? '') : ''}/reset-password`) });
    if (error) setErr(errorText(error));
    else setInfo('We sent a password reset link to your email.');
  }

  function tryDemo(as: Mode) {
    demoSignIn(as);
    router.replace('/(tabs)');
  }

  return (
    <Screen headerless keyboard gap={16}>
      <Row gap={14} style={{ paddingTop: 8 }}>
        <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 64, height: 64 }} contentFit="contain" accessible={false} />
        <View style={{ flex: 1 }}>
          <T v="display" accessibilityLabel="Lotus Link">
            Lotus Link
          </T>
          <T v="small">Trusted care workers, patient attendants and helpers, near you.</T>
        </View>
      </Row>
      <LanguageSwitch />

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
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Button title="As a reviewer" icon="shield-checkmark-outline" size="md" kind="secondary" onPress={() => tryDemo('reviewer')} />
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
          setCodeSentTo(null);
        }}
      />

      {PHONE_SIGNIN ? (
        <Segmented
          label="Use"
          options={[
            { value: 'email', label: 'Email' },
            { value: 'phone', label: 'Phone number' },
          ]}
          value={method}
          onChange={(v) => {
            setMethod(v);
            setErr(null);
            setInfo(null);
            setCodeSentTo(null);
          }}
        />
      ) : null}

      {mode === 'sign_up' && !codeSentTo ? (
        <>
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="I want to">
            <T v="label">I want to</T>
            <ChoiceCard icon="heart-outline" title="Find care" body="For a parent, a patient or my home" selected={goal === 'family'} onPress={() => setGoal('family')} />
            <ChoiceCard icon="medkit-outline" title="Work as a carer" body="Care worker, attendant or helper" selected={goal === 'carer'} onPress={() => setGoal('carer')} />
          </View>
          <Field label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} autoComplete="name" placeholder="As on your NIC" />
          {method === 'email' ? (
            <Field label="Mobile number" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XXXXXXXX" maxLength={10} autoComplete="tel" />
          ) : null}
        </>
      ) : null}

      {method === 'phone' ? (
        codeSentTo ? (
          <View style={{ gap: 12 }}>
            <T v="small">
              We sent a 6-digit code by SMS to {codeSentTo.replace(/^\+94/, '0')}. It can take a minute to arrive.
            </T>
            <Field
              label="Code from the SMS"
              icon="keypad-outline"
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              hint={isDemo ? 'Demo mode: use 123456.' : undefined}
            />
            <Row style={{ justifyContent: 'space-between' }} gap={12} wrap>
              <TextLink title="Change number" onPress={() => setCodeSentTo(null)} color={colors.inkSoft} />
              <TextLink title={canResend ? 'Send a new code' : 'New code in a minute'} onPress={sendCode} disabled={!canResend || busy} />
            </Row>
          </View>
        ) : (
          <Field
            label="Mobile number"
            icon="call-outline"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="07XXXXXXXX"
            maxLength={15}
            autoComplete="tel"
            hint="We send a code by SMS. Normal SMS charges may apply."
          />
        )
      ) : (
        <>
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
        </>
      )}
      <ErrorText text={err} />
      {info ? <Banner tone="ok" icon="checkmark-circle-outline" title={info} /> : null}
      {method === 'phone' ? (
        codeSentTo ? (
          <Button title="Verify and continue" onPress={verifyCode} loading={busy} />
        ) : (
          <Button title="Send code" icon="chatbox-ellipses-outline" onPress={sendCode} loading={busy} />
        )
      ) : (
        <Button title={mode === 'sign_in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />
      )}
      {mode === 'sign_up' ? (
        <T v="caption" center>
          By creating an account you agree to the Lotus Link terms and privacy policy.
        </T>
      ) : null}
    </Screen>
  );
}
