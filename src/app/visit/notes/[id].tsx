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

/** Days until the next visit. 0 is "no date"; null keeps the date that was saved before. */
type Draft = { said: string; medicines: string; tests: string; again: number | null };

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

/** What the doctor said, written down by the family or by the carer who went along. */
export default function VisitNotes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<DoctorVisit>(() => doctorVisit(id), [id]);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return <Form v={data} />;
}

function Form({ v }: { v: DoctorVisit }) {
  const old = v.note;
  const key = `doctor.notes.${v.id}`;
  const [words, setWords] = useState<Draft>(() => readDraft<Draft>(key) ?? { said: old?.said ?? '', medicines: old?.medicines ?? '', tests: old?.tests ?? '', again: null });
  const [agreed, setAgreed] = useState(!!old);
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { scrollRef, at, reveal } = useReveal<'agreed'>();
  const write = (part: Partial<Draft>) => {
    const next = { ...words, ...part };
    setWords(next);
    saveDraft(key, next);
  };

  const day = new Date(v.seen_at ?? v.queue.starts_at);
  const next = words.again == null ? (old?.next_on ?? null) : words.again ? ymd(new Date(day.getFullYear(), day.getMonth(), day.getDate() + words.again)) : null;

  async function save() {
    if (busy) return;
    if (!agreed) {
      setBad('Ask the patient first, then tick the box.');
      reveal('agreed');
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      must(await supabase.rpc('save_doctor_note', { p_visit: v.id, p_said: words.said, p_medicines: words.medicines, p_tests: words.tests, p_next_on: next, p_agreed: agreed }));
      clearDraft(key);
      if (router.canGoBack()) router.back();
      else router.replace(`/visit/${v.id}`);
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
      <Field label="Advice" value={words.said} onChangeText={(said) => write({ said })} multiline maxLength={2000} placeholder="For example: the pressure is better. Walk every morning. Less salt." />
      <Field label="Medicines" value={words.medicines} onChangeText={(medicines) => write({ medicines })} multiline maxLength={1000} placeholder="Copy the names and times from the prescription" />
      <Field label="Tests" value={words.tests} onChangeText={(tests) => write({ tests })} multiline maxLength={1000} placeholder="For example: blood test before the next visit" />
      <View style={{ gap: 8 }}>
        <Chips label="When to come again" options={AGAIN} value={words.again ?? (old?.next_on ? null : 0)} onChange={(again) => write({ again })} />
        {next ? <T v="small">{trf('Next visit around {0}', dateText(next))}</T> : null}
      </View>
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
