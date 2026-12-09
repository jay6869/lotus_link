import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, C, Card, ErrorText, Field, H2, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorText, supabase } from '@/lib/supabase';

export default function Account() {
  const { profile, session, refreshProfile } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile]);

  async function save() {
    setErr(null);
    setMsg(null);
    if (!name.trim() || !/^0\d{9}$/.test(phone.trim())) return setErr('Enter your name and a 10-digit phone number.');
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim(), phone: phone.trim() }).eq('id', profile!.id);
    setBusy(false);
    if (error) return setErr(errorText(error));
    await refreshProfile();
    setMsg('Saved.');
  }

  return (
    <Screen>
      <Card>
        <H2>Your details</H2>
        <P muted>{session?.user.email}</P>
        <Field label="Full name" value={name} onChangeText={setName} />
        <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" hint="Shared only with the person you are booked with." />
        <ErrorText text={err} />
        {msg ? <P style={{ color: C.ok }}>{msg}</P> : null}
        <Button title="Save" onPress={save} loading={busy} />
      </Card>
      {profile?.is_admin ? <Button title="Review provider applications" kind="secondary" onPress={() => router.push('/admin')} /> : null}
      <Button
        title="Sign out"
        kind="ghost"
        onPress={async () => {
          await supabase.auth.signOut();
          router.replace('/sign-in');
        }}
      />
    </Screen>
  );
}
