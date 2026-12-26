import type { SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Banner, Button, ErrorState, ErrorText, Field, Loading, Row, Screen, T, TextLink, type InputRef } from '@/components/ui';
import { goInside, openLater } from '@/lib/after-sign-in';
import { useAuth } from '@/lib/auth';
import { useProblems } from '@/lib/form';
import { trf } from '@/lib/i18n';
import { PASSWORD_MIN } from '@/lib/password';
import { isOffline } from '@/lib/errors';
import { errorText, isDemo, oneTimeClient, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

/** Reads key=value pairs from both the query (?error=…) and the fragment (#access_token=…). Null when the link is broken. */
function linkParams(url: string): Record<string, string> | null {
  try {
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
  } catch {
    return null;
  }
}

/**
 * The link this page was opened with. In a browser, public/index.html has already taken it out of
 * the address bar and kept it in memory for us (once); on a phone it is the link that opened the app.
 */
function openedWith(fromApp: string | null): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return fromApp;
  const page = window as unknown as { lotusLink?: string };
  const kept = page.lotusLink ?? null;
  delete page.lotusLink;
  try {
    // A link opened some other way (the page was already open): out of the address bar as well.
    if (window.location.hash || window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname);
  } catch {
    // An old browser: the page still works.
  }
  return kept ?? fromApp;
}

/**
 * A new password, in one of two ways.
 *
 * From the "reset your password" email (lotuslink://reset-password#access_token=…): the link is
 * proof enough, so the old password is not asked. The link never signs anyone in here. It is
 * kept in memory only, the page says whose account it is for, and afterwards every device signs
 * in again with the new password. A link somebody else made can so never leave a person inside
 * a stranger's account, and never replaces the account that is signed in on this device.
 *
 * From Profile, while signed in: the current password is asked first.
 */
export default function ResetPassword() {
  const url = Linking.useLinkingURL();
  const { session, loading, signOut } = useAuth();
  const [state, setState] = useState<'checking' | 'link' | 'signed-in' | 'bad' | 'done'>('checking');
  const [problem, setProblem] = useState<string | null>(null);
  // Link only: the account it belongs to, and whether this device was signed in to another one.
  const [who, setWho] = useState('');
  const [otherAccount, setOtherAccount] = useState(false);
  const [byLink, setByLink] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'current' | 'password' | 'again'>();
  const currentBox = useRef<InputRef>(null);
  const passwordBox = useRef<InputRef>(null);
  const againBox = useRef<InputRef>(null);
  const linkClient = useRef<SupabaseClient | null>(null);
  const linkUser = useRef<string | null>(null);
  const started = useRef(false);
  const opened = useRef<string | null | undefined>(undefined);

  // Read here, not inside save(): a page without a sign-in must not trip over it.
  const myEmail = session?.user.email ?? null;
  const myId = session?.user.id ?? null;

  useEffect(() => {
    if (state !== 'checking' || started.current) return;
    let alive = true;
    (async () => {
      // Read once: after that the link is gone from the page, and this run owns it whatever else changes.
      const link = opened.current === undefined ? (opened.current = openedWith(url)) : opened.current;
      const p = link ? linkParams(link) : {};
      // What a link says about itself is never shown: anyone can write a link.
      if (!p || p.error || p.error_code || p.error_description) return setState('bad');
      if (p.access_token && p.refresh_token) {
        started.current = true;
        const client = oneTimeClient() ?? supabase;
        const { data, error } = await client.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
        if (error || !data.user) {
          if (isOffline(error)) setProblem(errorText(error));
          return setState('bad');
        }
        linkClient.current = client;
        linkUser.current = data.user.id;
        setWho(data.user.email ?? '');
        setByLink(true);
        return setState('link');
      }
      // No link: someone who is signed in changes their own password. Anyone else has nothing to do here.
      if (loading || !alive) return;
      setState(myEmail ? 'signed-in' : 'bad');
    })();
    return () => {
      alive = false;
    };
  }, [url, myEmail, loading, state]);

  async function save() {
    if (busy) return;
    setErr(null);
    const problems = {
      current: state === 'signed-in' && !current ? 'Enter your current password.' : undefined,
      password: password.length < PASSWORD_MIN ? 'Your new password needs at least 8 characters.' : undefined,
      again: password !== again ? 'The two passwords are not the same.' : undefined,
    };
    setBad(problems);
    if (problems.current) return currentBox.current?.focus();
    if (problems.password) return passwordBox.current?.focus();
    if (problems.again) return againBox.current?.focus();
    setBusy(true);
    try {
      if (state === 'link') {
        const client = linkClient.current!;
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        // Every device signs in again with the new password, also one a stranger may have got into.
        const mine = myId === linkUser.current;
        setOtherAccount(!!myId && !mine);
        await client.auth.signOut({ scope: 'global' }).catch(() => {});
        if (mine && !isDemo) await signOut();
      } else {
        // The server only asks for the old password when its settings say so. It is always checked here first.
        if (!myEmail) return router.replace('/sign-in');
        const check = oneTimeClient();
        if (check) {
          const { error: wrong } = await check.auth.signInWithPassword({ email: myEmail, password: current });
          if (wrong) {
            if (!/invalid login credentials|invalid_credentials/i.test(`${wrong.message} ${wrong.code ?? ''}`)) throw wrong;
            setBad({ current: 'That is not your current password.' });
            return currentBox.current?.focus();
          }
          await check.auth.signOut({ scope: 'local' }).catch(() => {});
        }
        const { error } = await supabase.auth.updateUser({ password, current_password: current });
        if (error) throw error;
      }
      setState('done');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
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
    if (!myId) return router.replace('/sign-in');
    // From Profile: back to it. After a link on a device that is signed in to another account: into that one.
    if (!byLink && router.canGoBack()) return router.back();
    goInside(myId);
  }

  const done = state === 'done';
  // After a link nobody is signed in to that account here; after a change from Profile the person still is.
  const signInNext = done && byLink && !otherAccount;
  return (
    <Screen keyboard footer={done ? <Button title={signInNext ? 'Sign in' : 'Continue'} onPress={carryOn} /> : <Button title="Save new password" onPress={save} loading={busy} />}>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          Choose a new password
        </T>
        <T v="small">You will use it with your email to sign in from now on.</T>
        {who && !done ? <T v="small">{trf('This is for the account {0}.', who)}</T> : null}
      </View>
      {done ? (
        <Banner
          tone="ok"
          icon="checkmark-circle-outline"
          title="Password changed"
          body={
            otherAccount
              ? trf('The new password is for {0}. This device is still signed in to another account.', who)
              : byLink
                ? 'Sign in with your email and your new password.'
                : 'Your other devices will have to sign in again. Use your new password on them.'
          }
        />
      ) : (
        <>
          {state === 'signed-in' ? (
            <Field
              ref={currentBox}
              label="Current password"
              icon="key-outline"
              value={current}
              onChangeText={typing(setCurrent, 'current')}
              secureTextEntry={!show}
              autoComplete="current-password"
              maxLength={72}
              error={bad.current}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordBox.current?.focus()}
            />
          ) : null}
          <Field
            ref={passwordBox}
            label="New password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={typing(setPassword, 'password', 'again')}
            secureTextEntry={!show}
            autoComplete="new-password"
            hint="At least 8 characters."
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
