import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { ReviewersOnly } from '@/components/reviewers-only';
import { Avatar, Banner, Button, confirm, ErrorState, ErrorText, Field, Group, KeyValue, Loading, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { colors } from '@/theme';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  GENDERS,
  LANGUAGES,
  dateText,
  formatLkr,
  labelOf,
  nicInfo,
  plural,
  serviceLabel,
  typeTitle,
  type ApplicationStatus,
  type DocKind,
  type Provider,
  type ProviderDocument,
  type ProviderReference,
  type QualificationType,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';

type Full = Provider & { profile: { full_name: string; phone: string | null } };
type Data = { p: Full; docs: ProviderDocument[]; refs: ProviderReference[]; catalogue: QualificationType[] };

const NEEDED: Exclude<DocKind, 'qualification'>[] = ['nic_front', 'nic_back', 'selfie', 'gn_certificate'];

/** What families are promised was checked, and has not been marked as checked here. */
function unchecked({ p, docs, refs, catalogue }: Data): string[] {
  const ok = (d: ProviderDocument) => d.status === 'verified';
  const list: string[] = NEEDED.filter((k) => !docs.some((d) => d.kind === k && ok(d))).map((k) => DOC_LABELS[k]);
  if (p.types.includes('care_worker') && !docs.some((d) => d.kind === 'qualification' && ok(d) && catalogue.find((q) => q.code === d.qualification_code)?.is_professional)) list.push('a care or nursing qualification');
  const missing = 2 - refs.filter((r) => r.checked).length;
  if (p.types.some((t) => t !== 'helper') && missing > 0) list.push(missing === 2 ? 'two references' : 'one more reference');
  return list;
}

export default function ReviewApplicationPage() {
  return (
    <ReviewersOnly>
      <ReviewApplication />
    </ReviewersOnly>
  );
}

function ReviewApplication() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<ApplicationStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const { data, error: loadErr, reload: load } = useData<Data>(async () => {
    const [a, d, r, q] = await Promise.all([
      supabase.from('providers').select('*, profile:profiles!providers_id_fkey(full_name, phone)').eq('id', id).single(),
      supabase.from('provider_documents').select('*').eq('provider_id', id).order('kind'),
      supabase.from('provider_references').select('*').eq('provider_id', id),
      supabase.from('qualification_types').select('*'),
    ]);
    return { p: must(a) as Full, docs: must(d) ?? [], refs: must(r) ?? [], catalogue: must(q) ?? [] };
  }, [id]);

  if (!data && loadErr) return <ErrorState message={loadErr} onRetry={load} />;
  if (!data) return <Loading label="Loading application" />;
  const { p, docs, refs, catalogue } = data;
  const left = unchecked(data);

  async function decide(decision: ApplicationStatus) {
    if (busy) return;
    setErr(null);
    if ((decision === 'changes_requested' || decision === 'rejected' || decision === 'suspended') && !note.trim()) {
      return setErr('Write a note so the carer knows why.');
    }
    const name = p.profile.full_name || 'this carer';
    if (decision === 'approved' && left.length) {
      if (!(await confirm(`Approve ${name} without all checks?`, `Not marked as checked: ${left.join(', ')}. Families are told that every carer was checked.`, 'Approve anyway', true))) return;
    } else if (decision === 'approved' && !(await confirm(`Approve ${name}?`, 'They can see and offer on jobs straight away, and families can find them.', 'Approve'))) return;
    if (decision === 'changes_requested' && p.status === 'approved' && !(await confirm(`Ask ${name} for changes?`, 'They stop getting jobs until they send their application again and you approve it.', 'Ask for changes', true))) return;
    if (decision === 'rejected' && !(await confirm(`Reject ${name}?`, 'They will see your note and cannot take jobs.', 'Reject', true))) return;
    if (decision === 'suspended' && !(await confirm(`Suspend ${name}?`, 'They stop getting jobs and disappear from search until you approve them again.', 'Suspend', true))) return;
    setBusy(decision);
    const { error } = await supabase.rpc('admin_review_application', { p_provider: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(null);
    if (error) return setErr(errorText(error));
    if (decision === 'under_review') return load();
    if (router.canGoBack()) router.back();
    else router.replace('/admin');
  }

  const age = p.date_of_birth ? Math.floor((now - new Date(p.date_of_birth).getTime()) / 3.15576e10) : null;

  const fromNic = nicInfo(p.nic);
  const nicMismatch = fromNic && p.date_of_birth && fromNic.dob !== p.date_of_birth;
  const verified = docs.filter((d) => d.status === 'verified').length;
  const facts = [
    { icon: 'id-card-outline' as const, k: 'NIC', v: p.nic },
    { icon: 'person-outline' as const, k: 'Gender, age', v: [labelOf(GENDERS, p.gender), p.date_of_birth && age != null ? `${plural(age, 'year')} (born ${dateText(p.date_of_birth)})` : ''].filter(Boolean).join(', ') },
    { icon: 'call-outline' as const, k: 'Phone', v: showPhone(p.profile.phone) },
    { icon: 'location-outline' as const, k: 'Area', v: `${p.town && p.town.trim().toLowerCase() !== p.district.toLowerCase() ? p.town + ', ' : ''}${p.district}, travels ${p.radius_km} km` },
    { icon: 'chatbubbles-outline' as const, k: 'Languages', v: p.languages.map((l) => labelOf(LANGUAGES, l)).join(', ') },
    { icon: 'time-outline' as const, k: 'Experience', v: p.years_experience ? plural(p.years_experience, 'year') : 'New' },
    { icon: 'list-outline' as const, k: 'Services', v: p.services.map(serviceLabel).join(', ') },
    { icon: 'cash-outline' as const, k: 'Rates', v: [p.rate_hour ? `${formatLkr(p.rate_hour)}/h` : '', p.rate_day ? `${formatLkr(p.rate_day)}/day` : ''].filter(Boolean).join(' · ') },
    { icon: 'document-text-outline' as const, k: 'About', v: p.bio },
  ].filter((x) => x.v);

  return (
    <Screen keyboard>
      <View style={{ gap: 12 }}>
        <Row gap={12}>
          <Avatar name={p.profile.full_name} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h1" header>
              {p.profile.full_name}
            </T>
            <T v="small">{p.types.map(typeTitle).join(', ')}</T>
          </View>
        </Row>
        <Row gap={8} wrap>
          <Pill text={APPLICATION_STATUS_TEXT[p.status]} tone={p.status === 'approved' ? 'ok' : p.status === 'rejected' || p.status === 'suspended' ? 'danger' : 'warn'} />
          <T v="caption" num>
            {verified} of {docs.length} documents verified · {refs.filter((r) => r.checked).length} of {refs.length} references checked
          </T>
        </Row>
      </View>

      {nicMismatch ? <Banner tone="danger" icon="alert-circle-outline" title="Date of birth does not match the NIC" body={`The NIC number says ${dateText(fromNic.dob)}. Check the NIC photo.`} /> : null}

      <Section title="Details">
        <Group>
          {facts.map((x) => (
            <View key={x.k} style={{ padding: 16 }}>
              <KeyValue icon={x.icon} k={x.k} v={x.v} />
            </View>
          ))}
        </Group>
        {p.profile.phone ? <Button title="Call carer" icon="call-outline" kind="secondary" size="md" onPress={() => Linking.openURL(`tel:${p.profile.phone}`)} /> : null}
      </Section>

      <Section title={`Documents (${verified} of ${docs.length} verified)`}>
        {docs.length === 0 ? <T v="small">No documents uploaded.</T> : null}
        {docs.map((d) => (
          <DocReview
            key={d.id}
            doc={d}
            title={d.kind === 'qualification' ? catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Qualification' : DOC_LABELS[d.kind]}
            onChange={load}
          />
        ))}
      </Section>

      <Section title="References">
        {refs.length === 0 ? <T v="small">None given.</T> : null}
        {refs.length ? (
          <Group>
            {refs.map((r) => (
              <View key={r.id} style={{ padding: 16, gap: 10 }}>
                <View style={{ gap: 2 }}>
                  <T v="strong">{r.name}</T>
                  <T v="small">{r.relationship}</T>
                  <T v="strong" num selectable>
                    {showPhone(r.phone)}
                  </T>
                </View>
                <ReferenceCheck r={r} onChange={load} />
              </View>
            ))}
          </Group>
        ) : null}
      </Section>

      <Section title="Decision">
        {p.status !== 'approved' && left.length ? <Banner tone="warn" icon="alert-circle-outline" title="Not marked as checked yet" body={left.join(', ')} /> : null}
        <Field
          label="Note to the carer"
          value={note}
          onChangeText={(v) => {
            setNote(v);
            setErr(null);
          }}
          multiline
          maxLength={600}
          placeholder="Needed for changes, rejection or suspension"
        />
        <ErrorText text={err} />
        {p.status === 'submitted' ? <Button title="Start review" kind="secondary" onPress={() => decide('under_review')} loading={busy === 'under_review'} disabled={!!busy} /> : null}
        {p.status !== 'approved' ? <Button title="Approve" icon="checkmark-circle-outline" onPress={() => decide('approved')} loading={busy === 'approved'} disabled={!!busy} /> : null}
        <Button title="Ask for changes" kind="secondary" onPress={() => decide('changes_requested')} loading={busy === 'changes_requested'} disabled={!!busy} />
      </Section>

      {p.status === 'rejected' ? null : (
        <Section title={p.status === 'approved' ? 'Suspend this carer' : 'Reject this application'}>
          <T v="small" style={{ marginTop: -4 }}>
            {p.status === 'approved'
              ? 'Only for safety or serious complaints. They stop getting jobs until you approve them again.'
              : 'Only when the carer cannot work with Lotus Link. For missing or unclear documents, ask for changes instead.'}
          </T>
          {p.status === 'approved' ? (
            <Button title="Suspend carer" kind="danger" onPress={() => decide('suspended')} loading={busy === 'suspended'} disabled={!!busy} />
          ) : (
            <Button title="Reject application" kind="danger" onPress={() => decide('rejected')} loading={busy === 'rejected'} disabled={!!busy} />
          )}
        </Section>
      )}
    </Screen>
  );
}

function ReferenceCheck({ r, onChange }: { r: ProviderReference; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function set(checked: boolean) {
    if (busy) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.from('provider_references').update({ checked }).eq('id', r.id);
    if (error) setErr(errorText(error));
    else await onChange();
    setBusy(false);
  }
  return (
    <>
      <Row gap={12}>
        <Button title="Call" icon="call-outline" kind="secondary" size="sm" full={false} onPress={() => Linking.openURL(`tel:${r.phone}`)} accessibilityLabel={`Call ${r.name}`} />
        <View style={{ flex: 1 }} />
        <T v="small">Checked</T>
        <Toggle value={r.checked} label={`${r.name} checked`} onChange={set} disabled={busy} />
      </Row>
      <ErrorText text={err} />
    </>
  );
}

function DocReview({ doc, title, onChange }: { doc: ProviderDocument; title: string; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState(doc.review_note ?? '');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function view() {
    if (url) return setUrl(null);
    setErr(null);
    const link = await signedUrl(doc.file_path);
    if (link) setUrl(link);
    else setErr('The document could not be opened. Try again.');
  }

  async function set(status: 'verified' | 'rejected') {
    if (busy) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.from('provider_documents').update({ status, review_note: status === 'rejected' ? note.trim() || 'Not clear' : null }).eq('id', doc.id);
    setBusy(false);
    if (error) return setErr(errorText(error));
    setRejecting(false);
    onChange();
  }

  return (
    <Group>
      <View style={{ padding: 16, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={8}>
          <T v="strong" style={{ flex: 1 }}>
            {title}
          </T>
          <Pill text={{ pending: 'Pending', verified: 'Verified', rejected: 'Rejected' }[doc.status]} tone={doc.status === 'verified' ? 'ok' : doc.status === 'rejected' ? 'danger' : 'grey'} />
        </Row>
        {doc.institution || doc.year || doc.reference_number ? (
          <T v="small">{[doc.institution, doc.year, doc.reference_number && `No. ${doc.reference_number}`].filter(Boolean).join(' · ')}</T>
        ) : null}
        {doc.status === 'rejected' && doc.review_note ? <T v="small" color={colors.danger}>Reason: {doc.review_note}</T> : null}
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 260, borderRadius: 8 }} contentFit="contain" accessibilityLabel={`${title}, document photo`} /> : null}
        <Row gap={8} wrap style={{ marginLeft: -14 }}>
          <Button title={url ? 'Hide document' : 'View document'} icon="eye-outline" kind="ghost" size="sm" full={false} onPress={view} />
          {url ? <Button title="Open full size" icon="expand-outline" kind="ghost" size="sm" full={false} onPress={() => Linking.openURL(url)} /> : null}
        </Row>
        <ErrorText text={err} />
        {rejecting ? (
          <View style={{ gap: 10 }}>
            <Field label="Reason the carer will see" value={note} onChangeText={setNote} maxLength={300} placeholder="For example: photo is blurred, retake in daylight" />
            <Row gap={12}>
              <View style={{ flex: 1 }}>
                <Button title="Back" kind="secondary" size="md" onPress={() => setRejecting(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Reject document" kind="danger" size="md" onPress={() => set('rejected')} loading={busy} />
              </View>
            </Row>
          </View>
        ) : (
          <Row gap={12} wrap>
            {doc.status !== 'verified' ? (
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <Button title="Verify" icon="checkmark" size="md" onPress={() => set('verified')} loading={busy} />
              </View>
            ) : null}
            {doc.status !== 'rejected' ? (
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <Button title="Reject…" kind="secondary" size="md" onPress={() => setRejecting(true)} disabled={busy} />
              </View>
            ) : null}
          </Row>
        )}
      </View>
    </Group>
  );
}
