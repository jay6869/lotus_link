import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Chips, ErrorState, ErrorText, Field, Loading, Screen, T, toggleIn, useReveal, type InputRef } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LANGUAGES } from '@/lib/care';
import { myDesk, SPECIALTIES, type Desk, type Specialty } from '@/lib/doctors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { useLeaveGuard } from '@/lib/leave-guard';
import { errorText, supabase } from '@/lib/supabase';

/** A doctor asks to be listed, or changes what our team asked about. */
export default function Join() {
  const { profile } = useAuth();
  const { data, error, reload } = useData<Desk>(myDesk, [], { wait: !profile });
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return <Form d={data.doctor} hasPlace={data.places.length > 0} />;
}

const KEYS = ['name', 'slmc', 'kind'] as const;
type Key = (typeof KEYS)[number];

function Form({ d, hasPlace }: { d: Desk['doctor']; hasPlace: boolean }) {
  const { profile } = useAuth();
  const [first] = useState({
    name: d?.full_name ?? (profile?.full_name ? `Dr. ${profile.full_name}` : ''),
    slmc: d?.slmc_no ?? '',
    kind: (d?.specialty ?? null) as Specialty | null,
    languages: d?.languages ?? ['sinhala'],
  });
  const [name, setName] = useState(first.name);
  const [slmc, setSlmc] = useState(first.slmc);
  const [kind, setKind] = useState<Specialty | null>(first.kind);
  const [languages, setLanguages] = useState<string[]>(first.languages);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const slmcRef = useRef<InputRef>(null);
  const letGo = useLeaveGuard((name !== first.name || slmc !== first.slmc || kind !== first.kind) && !busy);

  async function send() {
    if (busy) return;
    const p: typeof bad = {};
    if (name.trim().length < 3) p.name = 'Enter your name as it is in the SLMC register.';
    if (slmc.trim().length < 2) p.slmc = 'Enter your SLMC registration number.';
    if (!kind) p.kind = 'Choose one.';
    setBad(p);
    const wrong = KEYS.find((k) => p[k]);
    if (wrong) return reveal(wrong);
    setErr(null);
    setBusy(true);
    try {
      must(await supabase.rpc('apply_as_doctor', { p_name: name.trim(), p_slmc: slmc.trim(), p_specialty: kind, p_languages: languages }));
      letGo();
      router.replace(hasPlace ? '/desk' : '/desk/place');
    } catch (e) {
      setErr(errorText(e));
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
        <Field
          label="Name in the SLMC register"
          value={name}
          onChangeText={typing(setName, 'name')}
          maxLength={80}
          icon="person-outline"
          error={bad.name}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => slmcRef.current?.focus()}
        />
      </View>
      <View onLayout={at('slmc')}>
        <Field
          ref={slmcRef}
          label="SLMC registration number"
          value={slmc}
          onChangeText={typing(setSlmc, 'slmc')}
          maxLength={20}
          icon="shield-checkmark-outline"
          autoCapitalize="characters"
          hint="Families see this number, so they can check it too."
          error={bad.slmc}
        />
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
      <Chips label="Languages you speak with patients" options={LANGUAGES} value={languages} onChange={(v) => setLanguages(toggleIn(languages, v))} />
    </Screen>
  );
}
