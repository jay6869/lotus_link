import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { ReviewersOnly } from '@/components/reviewers-only';
import { Banner, Button, Checkbox, confirm, ErrorState, ErrorText, Field, Group, KeyValue, ListRow, Loading, Pill, Screen, Section, T } from '@/components/ui';
import { formatLkr, labelOf, LANGUAGES, timeAgo } from '@/lib/care';
import { specialtyLabel, type DoctorStatus, type DoctorToCheck } from '@/lib/doctors';
import { GONE } from '@/lib/errors';
import { must, useData } from '@/lib/hooks';
import { showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';

/** The Sri Lanka Medical Council's own list of who may practise. */
const REGISTER = 'https://slmc.gov.lk/en/public/registers';
const STATUS: Record<DoctorStatus, string> = { submitted: 'Waiting for a check', approved: 'Approved', changes_requested: 'Changes needed', rejected: 'Not approved', suspended: 'Suspended' };

export default function DoctorCheck() {
  return (
    <ReviewersOnly>
      <Check />
    </ReviewersOnly>
  );
}

/** A reviewer compares a doctor's number with the register before families can see them. */
function Check() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<{ d: DoctorToCheck | null }>(async () => ({ d: (must(await supabase.rpc('admin_doctors', { p_id: id })) as DoctorToCheck[])[0] ?? null }), [id]);
  const [matches, setMatches] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<DoctorStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctor" />;
  const d = data.d;
  if (!d) return <ErrorState message={GONE} />;

  async function decide(decision: DoctorStatus) {
    if (busy) return;
    if (decision === 'approved' && !matches) return setErr('Look the doctor up in the SLMC register first, then tick the box.');
    if (decision !== 'approved' && !note.trim()) return setErr('Write a note first. The doctor reads it.');
    if (decision === 'suspended' && !(await confirm('Take this doctor off the list?', 'Open sessions are cancelled and everyone with a number is told.', 'Suspend', true))) return;
    if (decision === 'rejected' && !(await confirm('Reject this doctor?', 'They read your note and can’t apply again with this account.', 'Reject', true))) return;
    setErr(null);
    setBusy(decision);
    const { error: problem } = await supabase.rpc('admin_review_doctor', { p_doctor: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(null);
    if (problem) return setErr(errorText(problem));
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  const facts = [
    { k: 'SLMC number', v: d.slmc_no },
    { k: 'Account', v: [d.account_name, showPhone(d.account_phone)].filter(Boolean).join(' · ') },
    { k: 'Languages', v: d.languages.map((l) => labelOf(LANGUAGES, l)).join(', ') },
    { k: 'Clinics', v: d.places.map((p) => `${p.name}, ${[p.address, p.district].filter(Boolean).join(', ')}${p.fee != null ? ` (${formatLkr(p.fee)})` : ''}`).join('\n') || 'None yet' },
    { k: 'Last note', v: d.review_note ?? '' },
  ].filter((x) => x.v);

  return (
    <Screen keyboard>
      <View style={{ gap: 6 }}>
        <Pill text={STATUS[d.status]} tone={d.status === 'approved' ? 'ok' : d.status === 'submitted' ? 'info' : 'warn'} />
        <T v="title" header raw>
          {d.full_name}
        </T>
        <T v="small">
          {specialtyLabel(d.specialty)}
          {' · sent '}
          {timeAgo(d.sent_at)}
        </T>
      </View>
      <Group>
        {facts.map((x) => (
          <View key={x.k} style={{ padding: 16 }}>
            <KeyValue k={x.k} v={x.v} />
          </View>
        ))}
      </Group>
      <Section title="Check">
        <Group>
          <ListRow role="link" icon="open-outline" title="Open the SLMC register" subtitle="Compare the name, the number and the kind of doctor." onPress={() => Linking.openURL(REGISTER)} />
        </Group>
        <Banner
          tone="info"
          title="The register shows that a doctor exists, not that this account is theirs"
          body="Call the clinic on a number you find yourself, or see their SLMC card and NIC, before you approve."
        />
        {d.status === 'approved' ? null : (
          <Checkbox
            checked={matches}
            onChange={(v) => {
              setMatches(v);
              setErr(null);
            }}
            label="The number, name and current registration match, and I confirmed that this account belongs to the doctor."
          />
        )}
      </Section>
      <Field label="Note to the doctor" value={note} onChangeText={setNote} multiline maxLength={500} hint="Needed for everything except approving." />
      <ErrorText text={err} />
      <View style={{ gap: 10 }}>
        {d.status !== 'approved' ? <Button title="Approve" icon="checkmark" onPress={() => decide('approved')} loading={busy === 'approved'} /> : null}
        {d.status === 'submitted' ? <Button title="Ask for changes" kind="secondary" onPress={() => decide('changes_requested')} loading={busy === 'changes_requested'} /> : null}
        {d.status === 'submitted' ? <Button title="Reject" kind="danger" onPress={() => decide('rejected')} loading={busy === 'rejected'} /> : null}
        {d.status === 'approved' ? <Button title="Suspend" kind="danger" onPress={() => decide('suspended')} loading={busy === 'suspended'} /> : null}
      </View>
    </Screen>
  );
}
