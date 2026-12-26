import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { ReviewersOnly } from '@/components/reviewers-only';
import { Banner, Button, Checkbox, confirm, ErrorState, ErrorText, Field, Group, KeyValue, ListRow, Loading, Pill, Screen, Section, T } from '@/components/ui';
import { formatLkr, LANGUAGES, labelOf, timeAgo } from '@/lib/care';
import { specialtyLabel, type DoctorToCheck } from '@/lib/doctors';
import { GONE } from '@/lib/errors';
import { must, useData } from '@/lib/hooks';
import { showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';

type Decision = Exclude<DoctorToCheck['status'], 'submitted'>;

const STATUS = { submitted: 'Waiting for a check', approved: 'Approved', changes_requested: 'Changes needed', rejected: 'Not approved', suspended: 'Suspended' };

export default function DoctorReviewPage() {
  return (
    <ReviewersOnly>
      <DoctorReview />
    </ReviewersOnly>
  );
}

/** One question for the reviewer: is this person in the SLMC register, with this number? */
function DoctorReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<{ d: DoctorToCheck | null }>(async () => ({ d: (must(await supabase.rpc('admin_doctors', { p_id: id })) as DoctorToCheck[])[0] ?? null }), [id]);
  const [looked, setLooked] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Decision | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctor" />;
  const d = data.d;
  if (!d) return <ErrorState message={GONE} />;

  async function decide(decision: Decision) {
    if (busy) return;
    if (decision === 'approved' && !looked) return setErr('Look the doctor up in the SLMC register first, then tick the box.');
    if (decision !== 'approved' && !note.trim()) return setErr('Write a note first. The doctor reads it.');
    if (decision === 'suspended' && !(await confirm('Take this doctor off the list?', 'Open sessions are cancelled and everyone with a number is told.', 'Suspend', true))) return;
    setErr(null);
    setBusy(decision);
    const { error: e } = await supabase.rpc('admin_review_doctor', { p_doctor: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(null);
    if (e) return setErr(errorText(e));
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  return (
    <Screen keyboard>
      <View style={{ gap: 6 }}>
        <Pill text={STATUS[d.status]} tone={d.status === 'approved' ? 'ok' : d.status === 'submitted' ? 'info' : 'warn'} />
        <T v="title" header>
          {d.full_name}
        </T>
        <T v="small">
          {specialtyLabel(d.specialty)} · sent {timeAgo(d.created_at)}
        </T>
      </View>
      <Group>
        {[
          { k: 'SLMC number', v: d.slmc_no },
          { k: 'Account', v: [d.account_name, showPhone(d.account_phone)].filter(Boolean).join(' · ') },
          { k: 'Languages', v: d.languages.map((l) => labelOf(LANGUAGES, l)).join(', ') },
          { k: 'Clinics', v: d.places.map((p) => `${p.name}, ${p.district}${p.fee != null ? ` (${formatLkr(p.fee)})` : ''}`).join('\n') || 'None yet' },
          { k: 'Last note', v: d.review_note ?? '' },
        ]
          .filter((x) => x.v)
          .map((x) => (
            <View key={x.k} style={{ padding: 16 }}>
              <KeyValue k={x.k} v={x.v} />
            </View>
          ))}
      </Group>
      <Section title="Check">
        <Group>
          <ListRow role="link" icon="open-outline" title="Open the SLMC register" subtitle="Search by number or name. It is free." onPress={() => Linking.openURL('https://slmc.gov.lk/en/public/registers')} />
        </Group>
        <Banner tone="info" title="The register shows that a doctor exists, not that this account is theirs" body="Call the clinic on a number you find yourself, or see their SLMC card and NIC, before you approve." />
        <Checkbox checked={looked} onChange={setLooked} label="The number, name and current registration match, and I confirmed that this account belongs to the doctor." />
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
