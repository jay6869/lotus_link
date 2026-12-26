import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Checkbox, Chips, ErrorState, ErrorText, Field, Loading, Screen, T, useReveal } from '@/components/ui';
import { dateText } from '@/lib/care';
import { doctorVisit, type DoctorVisit } from '@/lib/doctors';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { must, useData } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';

const AGAIN = [
  { value: 0, label: 'No date' },
  { value: 7, label: '1 week' },
  { value: 14, label: '2 weeks' },
  { value: 28, label: '4 weeks' },
  { value: 42, label: '6 weeks' },
  { value: 91, label: '3 months' },
  { value: 182, label: '6 months' },
];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function NotesPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<DoctorVisit>(() => doctorVisit(id), [id]);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return <Form v={data} />;
}

type Draft = { said: string; medicines: string; tests: string; again: number | null };

function Form({ v }: { v: DoctorVisit }) {
  const n = v.note;
  const key = `doctor.${v.id}`;
  // Typed in a waiting room on a phone: a call or a wrong tap must not lose it.
  const [d, setD] = useState<Draft>(() => readDraft<Draft>(key) ?? { said: n?.said ?? '', medicines: n?.medicines ?? '', tests: n?.tests ?? '', again: null });
  const [agreed, setAgreed] = useState(!!n);
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { scrollRef, at, reveal } = useReveal<'agreed'>();
  const set = (patch: Partial<Draft>) => {
    const next = { ...d, ...patch };
    setD(next);
    saveDraft(key, next);
  };
  // Counted from the visit, as the doctor means it.
  const visitDay = new Date(v.seen_at ?? v.queue.starts_at);
  const on = d.again == null ? (n?.next_on ?? null) : d.again === 0 ? null : ymd(new Date(visitDay.getFullYear(), visitDay.getMonth(), visitDay.getDate() + d.again));

  async function save() {
    if (busy) return;
    if (!agreed) {
      setBad('Ask the patient first, then tick the box.');
      return reveal('agreed');
    }
    setErr(null);
    setBusy(true);
    try {
      must(await supabase.rpc('save_doctor_note', { p_visit: v.id, p_said: d.said, p_medicines: d.medicines, p_tests: d.tests, p_next_on: on, p_agreed: agreed }));
      clearDraft(key);
      if (router.canGoBack()) router.back();
      else router.replace(`/visit/${v.id}`);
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
          <Button title="Save for the family" icon="checkmark" onPress={save} loading={busy} />
        </>
      }>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          What did the doctor say?
        </T>
        <T v="small">In plain words, as you heard it. Leave empty what the doctor didn’t mention.</T>
      </View>
      {v.questions ? (
        <Card>
          <T v="label">You wanted to ask</T>
          <T raw>{v.questions}</T>
        </Card>
      ) : null}
      <Field label="Advice" value={d.said} onChangeText={(said) => set({ said })} multiline maxLength={2000} placeholder="For example: the pressure is better. Walk every morning. Less salt." />
      <Field label="Medicines" value={d.medicines} onChangeText={(medicines) => set({ medicines })} multiline maxLength={1000} placeholder="Copy the names and times from the prescription" />
      <Field label="Tests" value={d.tests} onChangeText={(tests) => set({ tests })} multiline maxLength={1000} placeholder="For example: blood test before the next visit" />
      <Chips label="When to come again" options={AGAIN} value={d.again ?? (n?.next_on ? null : 0)} onChange={(again) => set({ again })} />
      {on ? <T v="small">{trf('Next visit around {0}', dateText(on))}</T> : null}
      <View onLayout={at('agreed')}>
        <Checkbox
          checked={agreed}
          onChange={(x) => {
            setAgreed(x);
            setBad(null);
          }}
          label={trf('{0} agrees that this is written down for the family.', v.patient_label)}
          error={bad}
        />
      </View>
    </Screen>
  );
}
