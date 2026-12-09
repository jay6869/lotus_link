import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Switch } from 'react-native';

import { Badge, Button, C, Card, ErrorText, Field, H2, KeyValue, Loading, P, Row, Screen } from '@/components/ui';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  formatLkr,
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

  return (
    <Screen>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{p.profile.full_name}</H2>
          <Badge text={APPLICATION_STATUS_TEXT[p.status]} />
        </Row>
        <KeyValue k="Work" v={p.types.map(typeTitle).join(', ')} />
        <KeyValue k="NIC" v={p.nic} />
        <KeyValue k="Gender, age" v={[p.gender, age ? `${age} yrs` : ''].filter(Boolean).join(', ')} />
        <KeyValue k="Phone" v={p.profile.phone} />
        <KeyValue k="Area" v={`${p.town ? p.town + ', ' : ''}${p.district}, ${p.radius_km} km`} />
        <KeyValue k="Languages" v={p.languages.join(', ')} />
        <KeyValue k="Experience" v={`${p.years_experience} years`} />
        <KeyValue k="Services" v={p.services.map(serviceLabel).join(', ')} />
        <KeyValue k="Rates" v={[p.rate_hour ? `${formatLkr(p.rate_hour)}/h` : '', p.rate_day ? `${formatLkr(p.rate_day)}/day` : ''].filter(Boolean).join(' · ')} />
        <KeyValue k="About" v={p.bio} />
        {p.profile.phone ? <Button title="Call provider" kind="ghost" onPress={() => Linking.openURL(`tel:${p.profile.phone}`)} /> : null}
      </Card>

      <H2>Documents</H2>
      {docs.length === 0 ? <P muted>No documents uploaded.</P> : null}
      {docs.map((d) => (
        <DocReview
          key={d.id}
          doc={d}
          title={d.kind === 'qualification' ? catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Qualification' : DOC_LABELS[d.kind]}
          onChange={load}
        />
      ))}

      <H2>References</H2>
      {refs.length === 0 ? <P muted>None given.</P> : null}
      {refs.map((r) => (
        <Card key={r.id}>
          <P style={{ fontWeight: '600' }}>{r.name}</P>
          <P muted>
            {r.relationship} · {r.phone}
          </P>
          <Row>
            <Button title="Call" kind="ghost" onPress={() => Linking.openURL(`tel:${r.phone}`)} />
            <Switch
              value={r.checked}
              trackColor={{ true: C.sage }}
              onValueChange={async (v) => {
                await supabase.from('provider_references').update({ checked: v }).eq('id', r.id);
                load();
              }}
            />
            <P>Checked</P>
          </Row>
        </Card>
      ))}

      <H2>Decision</H2>
      <Field label="Note to the provider" value={note} onChangeText={setNote} multiline placeholder="Needed for changes, rejection or suspension" />
      <ErrorText text={err} />
      {p.status === 'submitted' ? <Button title="Start review" kind="secondary" onPress={() => decide('under_review')} loading={busy} /> : null}
      <Button title="Approve" onPress={() => decide('approved')} loading={busy} />
      <Button title="Ask for changes" kind="secondary" onPress={() => decide('changes_requested')} disabled={busy} />
      {p.status === 'approved' ? (
        <Button title="Suspend" kind="danger" onPress={() => decide('suspended')} disabled={busy} />
      ) : (
        <Button title="Reject" kind="danger" onPress={() => decide('rejected')} disabled={busy} />
      )}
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
        <P style={{ fontWeight: '600', flex: 1 }}>{title}</P>
        <Badge text={doc.status} tone={doc.status === 'verified' ? 'sage' : doc.status === 'rejected' ? 'danger' : 'grey'} />
      </Row>
      {doc.institution || doc.year || doc.reference_number ? (
        <P muted>{[doc.institution, doc.year, doc.reference_number && `No. ${doc.reference_number}`].filter(Boolean).join(' · ')}</P>
      ) : null}
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 260, borderRadius: 8 }} contentFit="contain" /> : null}
      <Button title={url ? 'Hide' : 'View document'} kind="ghost" onPress={async () => setUrl(url ? null : await signedUrl(doc.file_path))} />
      <Field label="Reason if rejecting" value={note} onChangeText={setNote} />
      <Row style={{ flexWrap: 'nowrap' }}>
        <Button title="Verify" onPress={() => set('verified')} />
        <Button title="Reject" kind="secondary" onPress={() => set('rejected')} />
      </Row>
    </Card>
  );
}
