import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';

import { Avatar, Banner, Button, confirm, ErrorState, ErrorText, Field, Group, KeyValue, Loading, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { colors } from '@/theme';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  LANGUAGES,
  formatLkr,
  labelOf,
  nicInfo,
  serviceLabel,
  typeTitle,
  type ApplicationStatus,
  type Provider,
  type ProviderDocument,
  type ProviderReference,
  type QualificationType,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';

type Full = Provider & { profile: { full_name: string; phone: string } };

export default function ReviewApplication() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Full | null>(null);
  const [docs, setDocs] = useState<ProviderDocument[]>([]);
  const [refs, setRefs] = useState<ProviderReference[]>([]);
  const [catalogue, setCatalogue] = useState<QualificationType[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const [a, d, r, q] = await Promise.all([
      supabase.from('providers').select('*, profile:profiles!providers_id_fkey(full_name, phone)').eq('id', id).single(),
      supabase.from('provider_documents').select('*').eq('provider_id', id).order('kind'),
      supabase.from('provider_references').select('*').eq('provider_id', id),
      supabase.from('qualification_types').select('*'),
    ]);
    if (a.error) {
      setLoadErr(errorText(a.error));
      return;
    }
    setLoadErr(null);
    setP(a.data as Full);
    setDocs(d.data ?? []);
    setRefs(r.data ?? []);
    setCatalogue(q.data ?? []);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function decide(decision: ApplicationStatus) {
    if (busy) return;
    setErr(null);
    if ((decision === 'changes_requested' || decision === 'rejected' || decision === 'suspended') && !note.trim()) {
      return setErr('Write a note so the provider knows why.');
    }
    const name = p?.profile.full_name ?? 'this carer';
    if (decision === 'approved' && !(await confirm(`Approve ${name}?`, 'They can see and offer on jobs straight away, and families can find them.', 'Approve'))) return;
    if (decision === 'rejected' && !(await confirm(`Reject ${name}?`, 'They will see your note and cannot take jobs.', 'Reject', true))) return;
    if (decision === 'suspended' && !(await confirm(`Suspend ${name}?`, 'They stop getting jobs and disappear from search until you approve them again.', 'Suspend', true))) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_review_application', { p_provider: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    if (decision === 'under_review') return load();
    if (router.canGoBack()) router.back();
    else router.replace('/admin');
  }

  if (!p && loadErr) return <ErrorState message={loadErr} onRetry={load} />;
  if (!p) return <Loading label="Loading application" />;
  const age = p.date_of_birth ? Math.floor((now - new Date(p.date_of_birth).getTime()) / 3.15576e10) : null;

  const fromNic = nicInfo(p.nic);
  const nicMismatch = fromNic && p.date_of_birth && fromNic.dob !== p.date_of_birth;
  const verified = docs.filter((d) => d.status === 'verified').length;
  const facts = [
    { icon: 'id-card-outline' as const, k: 'NIC', v: p.nic },
    { icon: 'person-outline' as const, k: 'Gender, age', v: [p.gender, age ? `${age} years` : ''].filter(Boolean).join(', ') },
    { icon: 'call-outline' as const, k: 'Phone', v: p.profile.phone },
    { icon: 'location-outline' as const, k: 'Area', v: `${p.town ? p.town + ', ' : ''}${p.district}, travels ${p.radius_km} km` },
    { icon: 'chatbubbles-outline' as const, k: 'Languages', v: p.languages.map((l) => labelOf(LANGUAGES, l)).join(', ') },
    { icon: 'time-outline' as const, k: 'Experience', v: `${p.years_experience} years` },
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

      {nicMismatch ? <Banner tone="danger" icon="alert-circle-outline" title="Date of birth does not match the NIC" body={`The NIC gives ${fromNic.dob}. Check the NIC photo.`} /> : null}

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
                  <T v="small">
                    {r.relationship} · {r.phone}
                  </T>
                </View>
                <Row gap={12}>
                  <Button title="Call" icon="call-outline" kind="secondary" size="sm" full={false} onPress={() => Linking.openURL(`tel:${r.phone}`)} accessibilityLabel={`Call ${r.name}`} />
                  <View style={{ flex: 1 }} />
                  <T v="small">Checked</T>
                  <Toggle
                    value={r.checked}
                    label={`${r.name} checked`}
                    onChange={async (v) => {
                      await supabase.from('provider_references').update({ checked: v }).eq('id', r.id);
                      load();
                    }}
                  />
                </Row>
              </View>
            ))}
          </Group>
        ) : null}
      </Section>

      <Section title="Decision">
        <Field label="Note to the carer" value={note} onChangeText={setNote} multiline placeholder="Needed for changes, rejection or suspension" />
        <ErrorText text={err} />
        {p.status === 'submitted' ? <Button title="Start review" kind="secondary" onPress={() => decide('under_review')} loading={busy} /> : null}
        {p.status !== 'approved' ? <Button title="Approve" icon="checkmark-circle-outline" onPress={() => decide('approved')} loading={busy} /> : null}
        <Button title="Ask for changes" kind="secondary" onPress={() => decide('changes_requested')} disabled={busy} />
      </Section>

      <Section title={p.status === 'approved' ? 'Suspend this carer' : 'Reject this application'}>
        <T v="small" style={{ marginTop: -4 }}>
          {p.status === 'approved'
            ? 'Only for safety or serious complaints. They stop getting jobs until you approve them again.'
            : 'Only when the carer cannot work with Lotus Link. For missing or unclear documents, ask for changes instead.'}
        </T>
        {p.status === 'approved' ? (
          <Button title="Suspend carer" kind="danger" onPress={() => decide('suspended')} disabled={busy} />
        ) : (
          <Button title="Reject application" kind="danger" onPress={() => decide('rejected')} disabled={busy} />
        )}
      </Section>
    </Screen>
  );
}

function DocReview({ doc, title, onChange }: { doc: ProviderDocument; title: string; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState(doc.review_note ?? '');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
        <Button title={url ? 'Hide document' : 'View document'} icon="eye-outline" kind="ghost" size="sm" full={false} onPress={async () => setUrl(url ? null : await signedUrl(doc.file_path))} />
        <ErrorText text={err} />
        {rejecting ? (
          <View style={{ gap: 10 }}>
            <Field label="Reason the carer will see" value={note} onChangeText={setNote} placeholder="For example: photo is blurred, retake in daylight" />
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
