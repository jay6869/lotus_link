import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { ReviewersOnly } from '@/components/reviewers-only';
import { Banner, Button, Checkbox, confirm, ErrorState, ErrorText, Field, Group, KeyValue, ListRow, Loading, Pill, Screen, Section, T } from '@/components/ui';
import { dateText, directionsUrl, plural, timeAgo } from '@/lib/care';
import { GONE } from '@/lib/errors';
import { must, useData } from '@/lib/hooks';
import { daysLeft, HOUR_ROWS, spanText, type PharmacyDetails, type PharmacyStatus, type PharmacyToCheck } from '@/lib/pharmacy';
import { showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';
import { colors } from '@/theme';

/** The authority's own page: the list of pharmacies with a valid licence is linked there. */
const NMRA = 'https://www.nmra.gov.lk/pages/pharmacy';
/** Pharmacists are registered with the Sri Lanka Medical Council. */
const SLMC = 'https://slmc.gov.lk/en/practitioners/pharmacists';
const STATUS: Record<PharmacyStatus, string> = { submitted: 'Waiting for a check', approved: 'Approved', changes_requested: 'Changes needed', rejected: 'Not approved', suspended: 'Suspended' };

export default function PharmacyCheck() {
  return (
    <ReviewersOnly>
      <Check />
    </ReviewersOnly>
  );
}

const hoursOf = (d: PharmacyDetails) => HOUR_ROWS.map((r) => `${r.label}: ${spanText(d.hours[r.key])}`).join('\n');
const FACTS: { k: string; v: (d: PharmacyDetails) => string }[] = [
  { k: 'Name', v: (d) => d.name },
  { k: 'Licence number', v: (d) => d.licence_no },
  { k: 'Valid until', v: (d) => dateText(d.licence_until) },
  { k: 'Pharmacist in charge', v: (d) => d.pharmacist_name },
  { k: 'SLMC number of the pharmacist', v: (d) => d.pharmacist_no },
  { k: 'Address', v: (d) => `${d.address}, ${d.district}` },
  { k: 'Phone', v: (d) => showPhone(d.phone) },
  { k: 'Opening hours', v: hoursOf },
];

/** A reviewer compares the licence with the authority's list before families can ask a pharmacy. */
function Check() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useData<{ p: PharmacyToCheck | null; photo: string | null; now: number }>(async () => {
    const p = (must(await supabase.rpc('admin_pharmacies', { p_id: id })) as PharmacyToCheck[])[0] ?? null;
    return { p, photo: p ? await signedUrl((p.changes ?? p).licence_photo, 'pharmacy-docs') : null, now: Date.now() };
  }, [id]);
  const [matches, setMatches] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<PharmacyStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading pharmacy" />;
  const { p, photo, now } = data;
  if (!p) return <ErrorState message={GONE} />;
  /** What is to be checked: new details of a listed pharmacy, or everything of a new one. */
  const d: PharmacyDetails = p.changes ?? p;
  const toDecide = p.status !== 'approved' || !!p.changes;
  const left = daysLeft(d.licence_until, now);

  async function decide(decision: PharmacyStatus) {
    if (busy) return;
    if (decision === 'approved' && !matches) return setErr('Compare the licence with the list of the NMRA first, then tick the box.');
    if (decision !== 'approved' && !note.trim()) return setErr('Write a note first. The pharmacy reads it.');
    if (decision === 'suspended' && !(await confirm('Take this pharmacy off the list?', 'Families whose medicines are reserved there are told to choose another one.', 'Suspend', true))) return;
    if (decision === 'rejected' && !(await confirm('Reject this pharmacy?', 'They read your note and can’t apply again with this account.', 'Reject', true))) return;
    setErr(null);
    setBusy(decision);
    const { error: problem } = await supabase.rpc('admin_review_pharmacy', { p_pharmacy: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(null);
    if (problem) return setErr(errorText(problem));
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  return (
    <Screen keyboard>
      <View style={{ gap: 6 }}>
        <Pill text={p.changes ? 'New details to check' : STATUS[p.status]} tone={p.changes ? 'warn' : p.status === 'approved' ? 'ok' : p.status === 'submitted' ? 'info' : 'warn'} />
        <T v="title" header raw>
          {p.name}
        </T>
        <T v="small">
          {'Sent '}
          {timeAgo(p.sent_at)}
          {' by '}
          {[p.account_name, showPhone(p.account_phone)].filter(Boolean).join(', ')}
        </T>
      </View>

      {left < 0 ? (
        <Banner tone="danger" icon="alert-circle-outline" title="This licence has run out" body="It can’t be approved. Ask for the new one." />
      ) : left <= 30 ? (
        <Banner tone="warn" icon="time-outline" title={left ? `This licence runs out in ${plural(left, 'day')}` : 'This licence runs out today'} body="Requests stop by themselves on that day. The pharmacy is reminded a month before." />
      ) : null}

      <Group>
        {FACTS.map((f) => {
          const value = f.v(d);
          const before = p.changes ? f.v(p) : value;
          return (
            <View key={f.k} style={{ padding: 16, gap: 4 }}>
              <KeyValue k={before !== value ? `${f.k} (new)` : f.k} v={value} />
              {before !== value ? <T v="small">Until now: {before}</T> : null}
            </View>
          );
        })}
        {p.review_note ? (
          <View style={{ padding: 16 }}>
            <KeyValue k="Last note" v={p.review_note} />
          </View>
        ) : null}
      </Group>

      <Section title="Photo of the licence">
        {photo ? (
          <Image source={{ uri: photo }} style={{ width: '100%', height: 420, borderRadius: 18, backgroundColor: colors.sunken }} contentFit="contain" accessibilityLabel="Photo of the licence" />
        ) : (
          <T v="small">The photo could not be opened. Ask for a new one.</T>
        )}
        {photo ? <Button title="Open it large" kind="soft" size="md" icon="open-outline" onPress={() => Linking.openURL(photo)} /> : null}
      </Section>

      <Section title="Check">
        <Group>
          <ListRow role="link" icon="open-outline" title="Open the NMRA page" subtitle="Find the pharmacy in the list of valid licences: name, number, address and date." onPress={() => Linking.openURL(NMRA)} />
          <ListRow role="link" icon="open-outline" title="Open the SLMC page for pharmacists" subtitle="Compare the name and the number of the pharmacist." onPress={() => Linking.openURL(SLMC)} />
          <ListRow role="link" icon="map-outline" title="See the place on the map" subtitle="It has to be where the address says." onPress={() => Linking.openURL(directionsUrl({ lat: d.lat, lng: d.lng }))} />
        </Group>
        <Banner tone="info" title="The list shows that a pharmacy exists, not that this account is theirs" body="Call the pharmacy on a number you find yourself before you approve." />
        {toDecide ? (
          <Checkbox
            checked={matches}
            onChange={(v) => {
              setMatches(v);
              setErr(null);
            }}
            label="The licence is valid and on the list, the pharmacist is registered, and I confirmed that this account belongs to the pharmacy."
          />
        ) : null}
      </Section>
      <Field label="Note to the pharmacy" value={note} onChangeText={setNote} multiline maxLength={500} hint="Needed for everything except approving." />
      <ErrorText text={err} />
      <View style={{ gap: 10 }}>
        {toDecide ? <Button title={p.changes ? 'Approve the new details' : 'Approve'} icon="checkmark" onPress={() => decide('approved')} loading={busy === 'approved'} /> : null}
        {p.status === 'submitted' || p.changes ? <Button title={p.changes ? 'Keep the old details' : 'Ask for changes'} kind="secondary" onPress={() => decide('changes_requested')} loading={busy === 'changes_requested'} /> : null}
        {p.status === 'submitted' ? <Button title="Reject" kind="danger" onPress={() => decide('rejected')} loading={busy === 'rejected'} /> : null}
        {p.status === 'approved' ? <Button title="Suspend" kind="danger" onPress={() => decide('suspended')} loading={busy === 'suspended'} /> : null}
      </View>
    </Screen>
  );
}
