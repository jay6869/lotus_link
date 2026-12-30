import { router } from 'expo-router';
import { useState } from 'react';

import { HoursEditor } from '@/components/hours';
import { Button, ErrorState, ErrorText, Field, Loading, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { GONE } from '@/lib/errors';
import { useProblems } from '@/lib/form';
import { useData } from '@/lib/hooks';
import { useLeaveGuard } from '@/lib/leave-guard';
import { myPharmacy, updateMyPharmacy, type MyPharmacy } from '@/lib/pharmacy';
import { cleanPhone, PHONE_HINT, showPhone } from '@/lib/phone';
import { errorText } from '@/lib/supabase';

/** What a pharmacy changes itself, without another check. */
export default function PhoneAndHours() {
  const { profile } = useAuth();
  const { data, error, reload } = useData<{ p: MyPharmacy | null }>(async () => ({ p: await myPharmacy() }), [], { wait: !profile });
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return data.p ? <Form p={data.p} /> : <ErrorState message={GONE} />;
}

function Form({ p }: { p: MyPharmacy }) {
  const [first] = useState({ phone: showPhone(p.phone), hours: p.hours });
  const [phone, setPhone] = useState(first.phone);
  const [hours, setHours] = useState(first.hours);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'phone' | 'hours'>();
  const letGo = useLeaveGuard((phone !== first.phone || JSON.stringify(hours) !== JSON.stringify(first.hours)) && !busy);

  async function save() {
    if (busy) return;
    const number = cleanPhone(phone);
    const wrong: typeof bad = {};
    if (!number) wrong.phone = PHONE_HINT;
    if (!hours.week && !hours.sat && !hours.sun) wrong.hours = 'Set the hours for at least one kind of day.';
    setBad(wrong);
    if (wrong.phone || wrong.hours) return;
    setErr(null);
    setBusy(true);
    try {
      await updateMyPharmacy(number!, hours, p.paused);
      letGo();
      if (router.canGoBack()) router.back();
      else router.replace('/counter');
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Screen
      keyboard
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Save changes" icon="checkmark" onPress={save} loading={busy} />
        </>
      }>
      <T v="title" header>
        Phone and opening hours
      </T>
      <Field label="Phone number of the pharmacy" value={phone} onChangeText={typing(setPhone, 'phone')} keyboardType="phone-pad" autoComplete="tel" maxLength={24} icon="call-outline" hint="Families see it and can call you." error={bad.phone} />
      <HoursEditor
        value={hours}
        onChange={(h) => {
          setHours(h);
          setBad((b) => ({ ...b, hours: undefined }));
        }}
        error={bad.hours}
      />
    </Screen>
  );
}
