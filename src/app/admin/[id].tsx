import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';

import { Avatar, Button, Card, ErrorText, Field, KeyValue, Loading, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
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

  const load = useCallback(async () => {
    const [a, d, r, q] = await Promise.all([
      supabase.from('providers').select('*, profile:profiles(full_name, phone)').eq('id', id).single(),
      supabase.from('provider_documents').select('*').eq('provider_id', id).order('kind'),
      supabase.from('provider_references').select('*').eq('provider_id', id),
      supabase.from('qualification_types').select('*'),
    ]);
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
    setErr(null);
    if ((decision === 'changes_requested' || decision === 'rejected' || decision === 'suspended') && !note.trim()) {
      return setErr('Write a note so the provider knows why.');
    }
    setBusy(true);
    const { error } = await supabase.rpc('admin_review_application', { p_provider: id, p_decision: decision, p_note: note.trim() || null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    if (decision === 'under_review') return load();
    router.back();
  }

  if (!p) return <Loading />;
  const age = p.date_of_birth ? Math.floor((Date.now() - new Date(p.date_of_birth).getTime()) / 3.15576e10) : null;

  const fromNic = nicInfo(p.nic);
  const nicMismatch = fromNic && p.date_of_birth && fromNic.dob !== p.date_of_birth;
  return (
    <Screen>
      <Card>
        <Row gap={12}>
          <Avatar name={p.profile.full_name} size={56} />
          <View style={{ flex: 1 }}>
            <T v="h2">{p.profile.full_name}</T>
            <T v="small">{p.types.map(typeTitle).join(', ')}</T>
          </View>
          <Pill text={APPLICATION_STATUS_TEXT[p.status]} tone={p.status === 'approved' ? 'ok' : 'warn'} />
        </Row>
        <KeyValue icon="id-card-outline" k="NIC" v={p.nic} />
        {nicMismatch ? <T v="small" color={colors.danger}>Date of birth does not match the NIC ({fromNic.dob}). Check the NIC photo.</T> : null}
        <KeyValue icon="person-outline" k="Gender, age" v={[p.gender, age ? `${age} yrs` : ''].filter(Boolean).join(', ')} />
        <KeyValue icon="call-outline" k="Phone" v={p.profile.phone} />
        <KeyValue icon="location-outline" k="Area" v={`${p.town ? p.town + ', ' : ''}${p.district}, travels ${p.radius_km} km`} />
        <KeyValue icon="chatbubbles-outline" k="Languages" v={p.languages.map((l) => labelOf(LANGUAGES, l)).join(', ')} />
        <KeyValue icon="time-outline" k="Experience" v={`${p.years_experience} years`} />
        <KeyValue icon="list-outline" k="Services" v={p.services.map(serviceLabel).join(', ')} />
        <KeyValue icon="cash-outline" k="Rates" v={[p.rate_hour ? `${formatLkr(p.rate_hour)}/h` : '', p.rate_day ? `${formatLkr(p.rate_day)}/day` : ''].filter(Boolean).join(' · ')} />
        <KeyValue icon="document-text-outline" k="About" v={p.bio} />
        {p.profile.phone ? <Button title="Call carer" icon="call-outline" kind="soft" size="md" onPress={() => Linking.openURL(`tel:${p.profile.phone}`)} /> : null}
      </Card>

      <Section title={`Documents (${docs.filter((d) => d.status === 'verified').length}/${docs.length} verified)`}>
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
        {refs.map((r) => (
          <Card key={r.id}>
            <T v="strong">{r.name}</T>
            <T v="small">
              {r.relationship} · {r.phone}
            </T>
            <Row>
              <Button title="Call" icon="call-outline" kind="soft" size="sm" full={false} onPress={() => Linking.openURL(`tel:${r.phone}`)} />
              <View style={{ flex: 1 }} />
              <T v="small">Checked</T>
              <Toggle value={r.checked} onChange={async (v) => {
                  await supabase.from('provider_references').update({ checked: v }).eq('id', r.id);
                  load();
                }} />
            </Row>
          </Card>
        ))}
      </Section>

      <Section title="Decision">
        <Field label="Note to the carer" value={note} onChangeText={setNote} multiline placeholder="Needed for changes, rejection or suspension" />
        <ErrorText text={err} />
        {p.status === 'submitted' ? <Button title="Start review" kind="secondary" onPress={() => decide('under_review')} loading={busy} /> : null}
        {p.status !== 'approved' ? <Button title="Approve" icon="checkmark-circle" onPress={() => decide('approved')} loading={busy} /> : null}
        <Button title="Ask for changes" kind="secondary" onPress={() => decide('changes_requested')} disabled={busy} />
        {p.status === 'approved' ? (
          <Button title="Suspend" kind="danger" onPress={() => decide('suspended')} disabled={busy} />
        ) : (
          <Button title="Reject" kind="danger" onPress={() => decide('rejected')} disabled={busy} />
        )}
      </Section>
    </Screen>
  );
}

function DocReview({ doc, title, onChange }: { doc: ProviderDocument; title: string; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState(doc.review_note ?? '');

  async function set(status: 'verified' | 'rejected') {
    await supabase.from('provider_documents').update({ status, review_note: status === 'rejected' ? note.trim() || 'Not clear' : null }).eq('id', doc.id);
    onChange();
  }

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="strong" style={{ flex: 1 }}>
          {title}
        </T>
        <Pill text={{ pending: 'Pending', verified: 'Verified', rejected: 'Rejected' }[doc.status]} tone={doc.status === 'verified' ? 'ok' : doc.status === 'rejected' ? 'danger' : 'grey'} />
      </Row>
      {doc.institution || doc.year || doc.reference_number ? (
        <T v="small">{[doc.institution, doc.year, doc.reference_number && `No. ${doc.reference_number}`].filter(Boolean).join(' · ')}</T>
      ) : null}
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 260, borderRadius: 8 }} contentFit="contain" /> : null}
      <Button title={url ? 'Hide' : 'View document'} icon="eye-outline" kind="ghost" size="sm" full={false} onPress={async () => setUrl(url ? null : await signedUrl(doc.file_path))} />
      <Field label="Reason if rejecting" value={note} onChangeText={setNote} />
      <Row>
        <View style={{ flex: 1 }}>
          <Button title="Verify" icon="checkmark" size="md" onPress={() => set('verified')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Reject" kind="danger" size="md" onPress={() => set('rejected')} />
        </View>
      </Row>
    </Card>
  );
}
