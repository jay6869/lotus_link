import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, C, Choice, ErrorText, Field, H1, P, Screen } from '@/components/ui';
import { errorText, isDemo, supabase } from '@/lib/supabase';

// First build uses email + password. Switch to phone OTP once an SMS provider is set up in Supabase.
export default function SignIn() {
  const [mode, setMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    setInfo(null);
    if (mode === 'sign_up' && (!fullName.trim() || !/^0\d{9}$/.test(phone.trim()))) {
      setErr('Enter your full name and a 10-digit phone number starting with 0.');
      return;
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
        if (data.session) router.replace('/(tabs)');
        else setInfo('Check your email to confirm your account, then sign in.');
      }
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', marginTop: 24, gap: 8 }}>
        <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 96, height: 96 }} contentFit="contain" />
        <H1>Lotus Link Care</H1>
        <P muted style={{ textAlign: 'center' }}>
          Find trusted care workers, patient attendants and helpers near you, or sign up to offer care.
        </P>
      </View>
      {isDemo ? (
        <View style={{ backgroundColor: '#F8E1DE', borderRadius: 12, padding: 12 }}>
          <P style={{ color: C.rose, fontWeight: '600' }}>Demo mode</P>
          <P style={{ color: C.rose }}>
            Sample people and requests, nothing is saved. Sign in with any email and password. You are a reviewer too, so you can approve
            your own application.
          </P>
        </View>
      ) : null}
      <Choice
        options={[
          { value: 'sign_in', label: 'Sign in' },
          { value: 'sign_up', label: 'Create account' },
        ]}
        value={mode}
        onChange={(v) => setMode(v as typeof mode)}
      />
      {mode === 'sign_up' ? (
        <>
          <Field label="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" />
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XXXXXXXX" />
        </>
      ) : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" hint={mode === 'sign_up' ? 'At least 6 characters.' : undefined} />
      <ErrorText text={err} />
      {info ? <P style={{ color: C.ok }}>{info}</P> : null}
      <Button title={mode === 'sign_in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />
    </Screen>
  );
}
