import type { User } from '@supabase/supabase-js';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { LanguageSwitch } from '@/components/language';
import { Banner, Button, Card, ChoiceCard, ErrorText, Field, Row, Screen, Segmented, T, TextLink, type IconName, type InputRef } from '@/components/ui';
import { comesToJoin, goInside, openLater, setSigningIn, type Joining } from '@/lib/after-sign-in';
import { useAuth, type Mode } from '@/lib/auth';
import { nameProblem, tidyName } from '@/lib/care';
import { demoSignIn } from '@/lib/demo';
import { useProblems } from '@/lib/form';
import { tr } from '@/lib/i18n';
import { PASSWORD_MIN } from '@/lib/password';
import { cleanPhone, PHONE_HINT, toE164 } from '@/lib/phone';
import { setReviewerAway } from '@/lib/prefs';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

/**
 * Phone sign-in needs an SMS provider in Supabase (Auth > Providers > Phone), so it
 * shows only when EXPO_PUBLIC_PHONE_SIGNIN=on, and always in demo mode (code 123456).
 */
const PHONE_SIGNIN = isDemo || process.env.EXPO_PUBLIC_PHONE_SIGNIN === 'on';

/** What a new account is for. A carer, a doctor and a pharmacy go on to their own form. */
const GOALS: { value: Joining; icon: IconName; title: string; body: string; next?: string }[] = [
  { value: 'family', icon: 'heart-outline', title: 'Find care, a doctor or medicines', body: 'For a parent, a patient or my home' },
  { value: 'carer', icon: 'medkit-outline', title: 'Work as a carer', body: 'Care worker, attendant or helper', next: '/provider/apply' },
  { value: 'doctor', icon: 'business-outline', title: 'Run my clinic', body: 'For doctors in the SLMC register', next: '/desk' },
  { value: 'pharmacy', icon: 'storefront-outline', title: 'Run my pharmacy', body: 'For pharmacies with an NMRA licence', next: '/counter' },
];

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

export default function SignIn() {
  const { setMode: setAppMode } = useAuth();
  // Someone new, from "Get started" or one of the homepage's buttons, starts with a new account.
  // `email` is there when someone opened the link that confirms their address (public/index.html): "ok", or "old" for a link that no longer works.
  const { new: getStarted, email: fromLink } = useLocalSearchParams<{ new?: string; email?: string }>();
  const [joining] = useState(comesToJoin);
  const [mode, setMode] = useState<'sign_in' | 'sign_up'>(joining || getStarted ? 'sign_up' : 'sign_in');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [goal, setGoal] = useState<Joining>(joining ?? 'family');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  // Where the link to confirm a new account went. It can be sent again, a minute after the last one.
  const [mail, setMail] = useState<{ to: string; justSent: boolean } | null>(null);
  const [busy, setBusy] = useState<'main' | 'forgot' | 'again' | null>(null);
  const { bad, setBad, typing } = useProblems<'name' | 'phone' | 'email' | 'password' | 'code'>();
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const nameBox = useRef<InputRef>(null);
  const phoneBox = useRef<InputRef>(null);
  const emailBox = useRef<InputRef>(null);
  const passwordBox = useRef<InputRef>(null);

  // Nobody is signed in here, so a reviewer who signs in next starts on the review side.
  useEffect(() => setReviewerAway(null), []);

  function clean() {
    setErr(null);
    setInfo(null);
    setBad({});
  }

  /** Shows every problem next to its own box and goes to the first one. True when there is nothing to fix. */
  function check(p: typeof bad) {
    setBad(p);
    const boxes = { name: nameBox, phone: phoneBox, email: emailBox, password: passwordBox, code: null };
    const first = (Object.keys(boxes) as (keyof typeof boxes)[]).find((k) => p[k]);
    if (first) boxes[first]?.current?.focus();
    return !first;
  }

  async function submit() {
    if (busy) return;
    clean();
    const isNew = mode === 'sign_up';
    const number = cleanPhone(phone);
    const fine = check({
      name: isNew ? nameProblem(fullName) : undefined,
      phone: isNew && !number ? PHONE_HINT : undefined,
      email: isEmail(email.trim()) ? undefined : 'Enter your email address, for example you@example.com.',
      password: !password ? 'Enter your password.' : isNew && password.length < PASSWORD_MIN ? 'Your password needs at least 8 characters.' : undefined,
    });
    if (!fine) return;
    setBusy('main');
    setSigningIn(true);
    try {
      if (!isNew) {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        await afterSignIn(data.user, false);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: tidyName(fullName), phone: number!, ...(goal === 'family' ? {} : { goal }) } },
        });
        if (error) throw error;
        if (!data.session) {
          setSigningIn(false);
          setMail({ to: email.trim(), justSent: true });
          setInfo('Check your email to confirm your account, then sign in. If no email comes, you may already have an account: sign in, or use "Forgot password?".');
          setMode('sign_in');
          return;
        }
        await afterSignIn(data.session.user, true);
      }
    } catch (e) {
      setSigningIn(false);
      setErr(errorText(e));
      if ((e as { code?: string }).code === 'email_not_confirmed') setMail((m) => (m?.to === email.trim() ? m : { to: email.trim(), justSent: false }));
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!mail?.justSent) return;
    const t = setTimeout(() => setMail((m) => m && { ...m, justSent: false }), 60000);
    return () => clearTimeout(t);
  }, [mail]);

  /** The link to confirm a new account, once more. */
  async function sendAgain() {
    if (busy || !mail) return;
    clean();
    setBusy('again');
    const { error } = await supabase.auth.resend({ type: 'signup', email: mail.to });
    setBusy(null);
    if (error) return setErr(errorText(error));
    setMail({ to: mail.to, justSent: true });
    setInfo('The email is on its way again. It can take a few minutes. Check your spam folder too.');
  }

  // A new code can be asked for after a minute. canResend is set to false
  // where the code is sent, so the effect only starts the timer.
  useEffect(() => {
    if (!codeSentTo) return;
    const t = setTimeout(() => setCanResend(true), 60000);
    return () => clearTimeout(t);
  }, [codeSentTo, sentCount]);

  /**
   * A new carer, doctor or pharmacy goes on to their own form. Where a new account waits for its email
   * first, they sign in later, perhaps on another device, so what they chose is kept with the account
   * until it is used.
   */
  async function afterSignIn(user: User, isNew: boolean) {
    const kept = user.user_metadata?.goal as unknown;
    const chosen = isNew ? goal : kept;
    if (chosen === 'carer') await setAppMode('carer');
    const next = GOALS.find((g) => g.value === chosen)?.next;
    if (next) openLater(next);
    if (kept) supabase.auth.updateUser({ data: { goal: null } }).catch(() => {});
    goInside(user.id);
  }

  async function sendCode() {
    if (busy) return;
    clean();
    const e164 = toE164(phone);
    const isNew = mode === 'sign_up';
    if (!check({ name: isNew ? nameProblem(fullName) : undefined, phone: e164 ? undefined : 'Enter your mobile number, for example 077 123 4567.' })) return;
    setBusy('main');
    const { error } = await supabase.auth.signInWithOtp({
      phone: e164!,
      options: { shouldCreateUser: isNew, ...(isNew ? { data: { full_name: tidyName(fullName), phone: cleanPhone(phone) } } : {}) },
    });
    setBusy(null);
    if (error) {
      return setErr(/signups not allowed|user not found/i.test(error.message) ? 'No account uses this number yet. Choose "Create account".' : errorText(error));
    }
    setCode('');
    setCanResend(false);
    setSentCount((n) => n + 1);
    setCodeSentTo(e164);
  }

  async function verifyCode() {
    if (busy || !codeSentTo) return;
    clean();
    if (!check({ code: /^\d{6}$/.test(code.trim()) ? undefined : 'Enter the 6-digit code from the SMS.' })) return;
    setBusy('main');
    setSigningIn(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ phone: codeSentTo, token: code.trim(), type: 'sms' });
      if (error) {
        setSigningIn(false);
        return setErr(/expired|invalid/i.test(error.message) ? 'That code is wrong or too old. Check the SMS or ask for a new code.' : errorText(error));
      }
      if (data.user) await afterSignIn(data.user, mode === 'sign_up');
    } catch (e) {
      setSigningIn(false);
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function forgot() {
    if (busy) return;
    clean();
    if (!check({ email: isEmail(email.trim()) ? undefined : 'Type your email here first, then tap "Forgot password?".' })) return;
    setBusy('forgot');
    // The email link opens the app on the "new password" screen.
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: Linking.createURL(`${Platform.OS === 'web' ? (process.env.EXPO_BASE_URL ?? '') : ''}/reset-password`) });
    setBusy(null);
    if (error) setErr(errorText(error));
    // The server doesn't say whether an account exists, so this doesn't promise one.
    else if (Platform.OS === 'web') setInfo('If there is an account with this email, a link to choose a new password is on its way. It can take a few minutes. Check your spam folder too.');
    else setInfo('If there is an account with this email, a link to choose a new password is on its way. Open it on this phone. Check your spam folder too.');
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
          <T v="small">Checked care workers, doctors and pharmacies, near you.</T>
        </View>
      </Row>
      <LanguageSwitch />
      {fromLink === 'ok' ? <Banner tone="ok" icon="checkmark-circle-outline" title="Your email is confirmed" body="You can sign in now, here or in the phone app." /> : null}
      {fromLink === 'old' ? <Banner tone="warn" icon="time-outline" title="This link is too old or was used before" body="Try to sign in. If your email still needs confirming, we can send you a new link." /> : null}

      {isDemo ? (
        <Card tone="info">
          <T v="h3" header color={colors.info}>
            Demo mode
          </T>
          <T v="small" color={colors.ink}>
            Sample people and requests, nothing is saved. Pick a side to explore. Carers, families and pharmacies in the demo reply to you.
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
          clean();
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
            clean();
            setCodeSentTo(null);
          }}
        />
      ) : null}

      {mode === 'sign_up' && !codeSentTo ? (
        <>
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={tr('I want to')}>
            <T v="label">I want to</T>
            {GOALS.map((g) => (
              <ChoiceCard key={g.value} icon={g.icon} title={g.title} body={g.body} selected={goal === g.value} onPress={() => setGoal(g.value)} />
            ))}
          </View>
          <Field
            ref={nameBox}
            label="Full name"
            icon="person-outline"
            value={fullName}
            onChangeText={typing(setFullName, 'name')}
            autoComplete="name"
            placeholder="As on your NIC"
            maxLength={80}
            error={bad.name}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => phoneBox.current?.focus()}
          />
          {method === 'email' ? (
            <Field
              ref={phoneBox}
              label="Mobile number"
              icon="call-outline"
              value={phone}
              onChangeText={typing(setPhone, 'phone')}
              keyboardType="phone-pad"
              placeholder="077 123 4567"
              maxLength={20}
              autoComplete="tel"
              error={bad.phone}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => emailBox.current?.focus()}
            />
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
              onChangeText={typing((v) => setCode(v.replace(/\D/g, '')), 'code')}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              hint={isDemo ? 'Demo mode: use 123456.' : undefined}
              error={bad.code}
              returnKeyType="done"
              onSubmitEditing={verifyCode}
            />
            <Row style={{ justifyContent: 'space-between' }} gap={12} wrap>
              <TextLink title="Change number" onPress={() => setCodeSentTo(null)} color={colors.inkSoft} />
              <TextLink title={canResend ? 'Send a new code' : 'New code in a minute'} onPress={sendCode} disabled={!canResend || !!busy} />
            </Row>
          </View>
        ) : (
          <Field
            ref={phoneBox}
            label="Mobile number"
            icon="call-outline"
            value={phone}
            onChangeText={typing(setPhone, 'phone')}
            keyboardType="phone-pad"
            placeholder="077 123 4567"
            maxLength={20}
            autoComplete="tel"
            hint="We send a code by SMS. Normal SMS charges may apply."
            error={bad.phone}
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
        )
      ) : (
        <>
          <Field
            ref={emailBox}
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={typing(setEmail, 'email')}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardType="email-address"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            error={bad.email}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => (password ? submit() : passwordBox.current?.focus())}
          />
          <View style={{ gap: 8 }}>
            <Field
              ref={passwordBox}
              label="Password"
              icon="lock-closed-outline"
              value={password}
              onChangeText={typing(setPassword, 'password')}
              secureTextEntry={!show}
              autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
              hint={mode === 'sign_up' ? 'At least 8 characters.' : undefined}
              maxLength={72}
              error={bad.password}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <Row style={{ justifyContent: mode === 'sign_in' ? 'space-between' : 'flex-end' }} gap={12} wrap>
              {mode === 'sign_in' ? <TextLink title={busy === 'forgot' ? 'Sending the link' : 'Forgot password?'} onPress={forgot} disabled={busy === 'forgot'} /> : null}
              <TextLink title={show ? 'Hide password' : 'Show password'} onPress={() => setShow(!show)} color={colors.inkSoft} />
            </Row>
          </View>
        </>
      )}
      <ErrorText text={err} />
      {info ? <Banner tone="ok" icon="checkmark-circle-outline" title={info} /> : null}
      {mail && mode === 'sign_in' && method === 'email' ? (
        <TextLink title={busy === 'again' ? 'Sending' : mail.justSent ? 'Send it again in a minute' : 'Send the email again'} onPress={sendAgain} disabled={mail.justSent || !!busy} />
      ) : null}
      {method === 'phone' ? (
        codeSentTo ? (
          <Button title="Verify and continue" onPress={verifyCode} loading={busy === 'main'} />
        ) : (
          <Button title="Send code" icon="chatbox-ellipses-outline" onPress={sendCode} loading={busy === 'main'} />
        )
      ) : (
        <Button title={mode === 'sign_in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy === 'main'} />
      )}
      <View style={{ gap: 14, alignItems: 'center', paddingTop: 4 }}>
        {mode === 'sign_up' ? (
          <T v="caption" center>
            By creating an account you agree to the terms of use and the privacy page below.
          </T>
        ) : null}
        <Row gap={20} wrap style={{ justifyContent: 'center' }}>
          <TextLink role="link" title="Terms of use" onPress={() => router.push('/terms')} color={colors.inkSoft} />
          <TextLink role="link" title="Privacy" onPress={() => router.push('/privacy')} color={colors.inkSoft} />
          <TextLink role="link" title="Help and safety" onPress={() => router.push('/help')} color={colors.inkSoft} />
        </Row>
      </View>
    </Screen>
  );
}
