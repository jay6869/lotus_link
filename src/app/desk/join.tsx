import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chips, ErrorState, ErrorText, Field, Loading, Screen, T, toggleIn, useReveal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LANGUAGES } from '@/lib/care';
import { myDesk, SPECIALTIES, type Desk } from '@/lib/doctors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';

export default function JoinPage() {
  const { profile } = useAuth();
  const { data, error, reload } = useData<Desk>(myDesk, [], { wait: !profile });
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return <Form d={data.doctor} places={data.places.length} />;
}

function Form({ d, places }: { d: Desk['doctor']; places: number }) {
  const { profile } = useAuth();
  const [name, setName] = useState(d?.full_name ?? (profile?.full_name ? `Dr. ${profile.full_name}` : ''));
  const [slmc, setSlmc] = useState(d?.slmc_no ?? '');
  const [kind, setKind] = useState<string | null>(d?.specialty ?? null);
  const [languages, setLanguages] = useState<string[]>(d?.languages ?? ['sinhala']);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'name' | 'slmc' | 'kind'>();
  const { scrollRef, at, reveal } = useReveal<'name' | 'slmc' | 'kind'>();

  async function send() {
    if (busy) return;
    const e: typeof bad = {};
    if (name.trim().length < 3) e.name = 'Enter your name as it is in the SLMC register.';
    if (slmc.trim().length < 2) e.slmc = 'Enter your SLMC registration number.';
    if (!kind) e.kind = 'Choose one.';
    setBad(e);
    const first = (['name', 'slmc', 'kind'] as const).find((k) => e[k]);
    if (first) return reveal(first);
    setErr(null);
    setBusy(true);
    try {
      must(await supabase.rpc('apply_as_doctor', { p_name: name.trim(), p_slmc: slmc.trim(), p_specialty: kind, p_languages: languages }));
      if (places) router.replace('/desk');
      else router.replace('/desk/place');
    } catch (x) {
      setErr(errorText(x));
      setBusy(false);
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Send for checking" icon="paper-plane-outline" onPress={send} loading={busy} />
        </>
      }>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          About you
        </T>
        <T v="small">We compare this with the Sri Lanka Medical Council register before families can see you.</T>
      </View>
      <View onLayout={at('name')}>
        <Field label="Name in the SLMC register" value={name} onChangeText={typing(setName, 'name')} maxLength={80} icon="person-outline" error={bad.name} />
      </View>
      <View onLayout={at('slmc')}>
        <Field label="SLMC registration number" value={slmc} onChangeText={typing(setSlmc, 'slmc')} maxLength={20} icon="shield-checkmark-outline" autoCapitalize="characters" hint="Families see this number, so they can check it too." error={bad.slmc} />
      </View>
      <View onLayout={at('kind')}>
        <Chips
          label="What kind of doctor?"
          options={SPECIALTIES}
          value={kind}
          onChange={(v) => {
            setKind(v);
            setBad((b) => ({ ...b, kind: undefined }));
          }}
          error={bad.kind}
        />
      </View>
      <Chips label="Languages you speak with patients" options={LANGUAGES} value={languages} onChange={(l) => setLanguages(toggleIn(languages, l))} />
    </Screen>
  );
}
