import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, ErrorState, ErrorText, Field, Loading, Row, Screen, T, TextLink, type InputRef } from '@/components/ui';
import { goInside, openLater } from '@/lib/after-sign-in';
import { useAuth } from '@/lib/auth';
import { useProblems } from '@/lib/form';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

/** Reads key=value pairs from both the query (?code=…) and the fragment (#access_token=…). */
function linkParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const query = (url.split('?')[1] ?? '').split('#')[0];
  const hash = url.split('#')[1] ?? '';
  for (const part of [query, hash]) {
    for (const kv of part.split('&')) {
      const [k, v = ''] = kv.split('=');
      if (k) out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    }
  }
  return out;
}

/**
 * Opened from the "reset your password" email (lotuslink://reset-password#access_token=…).
 * Signs the person in with the link, then lets them choose a new password.
 */
export default function ResetPassword() {
  const url = Linking.useLinkingURL();
  const { session, loading } = useAuth();
  const [state, setState] = useState<'checking' | 'ready' | 'bad' | 'done'>('checking');
  const [problem, setProblem] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'password' | 'again'>();
  const passwordBox = useRef<InputRef>(null);
  const againBox = useRef<InputRef>(null);

  useEffect(() => {
    if (state !== 'checking') return;
    let alive = true;
    (async () => {
      const p = url ? linkParams(url) : {};
      let error: { message: string } | null = null;
      if (p.error_description || p.error) {
        error = { message: p.error_description || p.error };
      } else if (p.access_token && p.refresh_token) {
        ({ error } = await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token }));
      } else if (p.code) {
        ({ error } = await supabase.auth.exchangeCodeForSession(p.code));
      } else if (!session) {
        if (loading) return;
        // Opened without a link (or the link was already used).
        error = { message: 'missing' };
      }
      if (!alive) return;
      if (error) {
        setProblem(/expired|invalid|missing/i.test(error.message) ? null : errorText(error));
        setState('bad');
      } else setState('ready');
    })();
    return () => {
      alive = false;
    };
  }, [url, session, loading, state]);

  async function save() {
    if (busy) return;
    setErr(null);
    const problems = {
      password: password.length < 6 ? 'Your new password needs at least 6 characters.' : undefined,
      again: password !== again ? 'The two passwords are not the same.' : undefined,
    };
    setBad(problems);
    if (problems.password) return passwordBox.current?.focus();
    if (problems.again) return againBox.current?.focus();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setState('done');
  }

  if (state === 'checking') return <Loading label="Checking your link" />;
  if (state === 'bad') {
    return (
      <ErrorState
        title="This link no longer works"
        icon="unlink-outline"
        message={problem ?? 'Reset links work once and expire after an hour. Ask for a new one from the sign-in screen.'}
        onRetry={() => router.replace('/sign-in')}
        retryTitle="Back to sign in"
      />
    );
  }

  function carryOn() {
    openLater(null);
    if (session) goInside(session.user.id);
    else router.replace('/sign-in');
  }

  return (
    <Screen keyboard footer={state === 'done' ? <Button title="Continue" onPress={carryOn} /> : <Button title="Save new password" onPress={save} loading={busy} />}>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          Choose a new password
        </T>
        <T v="small">You will use it with your email to sign in from now on.</T>
      </View>
      {state === 'done' ? (
        <Banner tone="ok" icon="checkmark-circle-outline" title="Password changed" body="You are signed in. Use your new password next time." />
      ) : (
        <>
          <Field
            ref={passwordBox}
            label="New password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={typing(setPassword, 'password', 'again')}
            secureTextEntry={!show}
            autoComplete="new-password"
            hint="At least 6 characters."
            maxLength={72}
            error={bad.password}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => againBox.current?.focus()}
          />
          <Field
            ref={againBox}
            label="Type it again"
            icon="lock-closed-outline"
            value={again}
            onChangeText={typing(setAgain, 'again')}
            secureTextEntry={!show}
            autoComplete="new-password"
            maxLength={72}
            error={bad.again}
            returnKeyType="done"
            onSubmitEditing={save}
          />
          <Row style={{ justifyContent: 'flex-end' }}>
            <TextLink title={show ? 'Hide password' : 'Show password'} onPress={() => setShow(!show)} color={colors.inkSoft} />
          </Row>
          <ErrorText text={err} />
        </>
      )}
    </Screen>
  );
}
