import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Switch, View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Badge, Button, C, Card, Choice, ErrorText, Field, H2, KeyValue, Loading, P, Row, Screen, toggleIn } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  GENDERS,
  LANGUAGES,
  PROVIDER_TYPES,
  RADII,
  SERVICES,
  isValidNic,
  typeTitle,
  type DocKind,
  type Provider,
  type ProviderDocument,
  type ProviderReference,
  type ProviderType,
  type QualificationType,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';
import { pickPhoto, signedUrl, uploadProviderFile } from '@/lib/upload';

const STEPS = ['Type of work', 'Profile', 'Qualifications', 'ID and references', 'Send'];
const ID_DOCS: Exclude<DocKind, 'qualification'>[] = ['nic_front', 'nic_back', 'selfie', 'gn_certificate', 'police_clearance'];

type Form = {
  types: ProviderType[];
  nic: string;
  gender: string | null;
  date_of_birth: string;
  languages: string[];
  place: Place;
  town: string;
  radius_km: number;
  years_experience: string;
  bio: string;
  services: string[];
  rate_hour: string;
  rate_day: string;
  live_in: boolean;
  overnight: boolean;
};

const emptyForm: Form = {
  types: [],
  nic: '',
  gender: null,
  date_of_birth: '',
  languages: [],
  place: { district: '', lat: null, lng: null },
  town: '',
  radius_km: 10,
  years_experience: '0',
  bio: '',
  services: [],
  rate_hour: '',
  rate_day: '',
  live_in: false,
  overnight: false,
};

function toForm(p: Provider): Form {
  return {
    types: p.types,
    nic: p.nic,
    gender: p.gender,
    date_of_birth: p.date_of_birth ?? '',
    languages: p.languages,
    place: { district: p.district, lat: p.lat, lng: p.lng },
    town: p.town,
    radius_km: p.radius_km,
    years_experience: String(p.years_experience),
    bio: p.bio,
    services: p.services,
    rate_hour: p.rate_hour?.toString() ?? '',
    rate_day: p.rate_day?.toString() ?? '',
    live_in: p.live_in,
    overnight: p.overnight,
  };
}

export default function Apply() {
  const { profile } = useAuth();
  const uid = profile?.id ?? '';
  const [step, setStep] = useState(0);
  const [provider, setProvider] = useState<Provider | null | undefined>(undefined);
  const [form, setForm] = useState<Form>(emptyForm);
  const [catalogue, setCatalogue] = useState<QualificationType[]>([]);
  const [docs, setDocs] = useState<ProviderDocument[]>([]);
  const [refs, setRefs] = useState<ProviderReference[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!uid) return;
    const [p, q, d, r] = await Promise.all([
      supabase.from('providers').select('*').eq('id', uid).maybeSingle(),
      supabase.from('qualification_types').select('*').order('sort'),
      supabase.from('provider_documents').select('*').eq('provider_id', uid).order('created_at'),
      supabase.from('provider_references').select('*').eq('provider_id', uid).order('created_at'),
    ]);
    setProvider(p.data);
    if (p.data) setForm(toForm(p.data));
    setCatalogue(q.data ?? []);
    setDocs(d.data ?? []);
    setRefs(r.data ?? []);
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (provider === undefined) return <Loading />;

  const locked = provider != null && ['submitted', 'under_review', 'rejected', 'suspended'].includes(provider.status);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  /** Saves the provider row (creating it the first time). */
  async function saveProfile(): Promise<boolean> {
    setErr(null);
    if (form.types.length === 0) {
      setErr('Choose at least one type of work.');
      return false;
    }
    if (step >= 1) {
      const problems: string[] = [];
      if (!isValidNic(form.nic)) problems.push('a valid NIC (9 digits + V, or 12 digits)');
      if (!form.gender) problems.push('gender');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date_of_birth)) problems.push('date of birth as YYYY-MM-DD');
      if (form.languages.length === 0) problems.push('languages');
      if (!form.place.district || form.place.lat == null) problems.push('your district or location');
      if (form.services.length === 0) problems.push('at least one service');
      if (problems.length) {
        setErr('Please add ' + problems.join(', ') + '.');
        return false;
      }
    }
    setBusy(true);
    const row = {
      id: uid,
      types: form.types,
      nic: form.nic.trim().toUpperCase(),
      gender: form.gender,
      date_of_birth: form.date_of_birth || null,
      languages: form.languages,
      district: form.place.district,
      lat: form.place.lat,
      lng: form.place.lng,
      town: form.town.trim(),
      radius_km: form.radius_km,
      years_experience: Number(form.years_experience) || 0,
      bio: form.bio.trim(),
      services: form.services.filter((s) => form.types.some((t) => SERVICES[t].some((x) => x.value === s))),
      rate_hour: form.rate_hour ? Number(form.rate_hour) : null,
      rate_day: form.rate_day ? Number(form.rate_day) : null,
      live_in: form.live_in,
      overnight: form.overnight,
    };
    const { data, error } = await supabase.from('providers').upsert(row).select('*').single();
    setBusy(false);
    if (error) {
      setErr(errorText(error));
      return false;
    }
    setProvider(data);
    return true;
  }

  async function next() {
    if (!locked && step <= 1 && !(await saveProfile())) return;
    setErr(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit() {
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('submit_application');
    setBusy(false);
    if (error) return setErr(errorText(error));
    Alert.alert('Application sent', 'We will check your documents and call your references. You will see the result in the Work tab.');
    router.back();
  }

  const quals = catalogue.filter((q) => q.counts_for.some((t) => form.types.includes(t)));
  const qualDocs = docs.filter((d) => d.kind === 'qualification');

  return (
    <Screen>
      <Row>
        {STEPS.map((s, i) => (
          <Badge key={s} text={`${i + 1}. ${s}`} tone={i === step ? 'sage' : 'grey'} />
        ))}
      </Row>
      {provider ? (
        <P muted>
          Status: {APPLICATION_STATUS_TEXT[provider.status]}
          {provider.review_note ? ` · Reviewer note: ${provider.review_note}` : ''}
        </P>
      ) : null}
      {locked ? <P muted>Your application is with the reviewers, so it can't be changed right now.</P> : null}

      {step === 0 ? (
        <>
          <H2>What work do you want to do?</H2>
          {PROVIDER_TYPES.map((t) => {
            const on = form.types.includes(t.value);
            return (
              <Card key={t.value} onPress={locked ? undefined : () => set('types', toggleIn(form.types, t.value))} style={on ? { borderColor: C.sage, borderWidth: 2 } : undefined}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <P style={{ fontWeight: '700', fontSize: 17 }}>{t.title}</P>
                  {on ? <Badge text="Selected" /> : null}
                </Row>
                <P muted>{t.blurb}</P>
                {t.value === 'care_worker' ? <P muted>Needs a care or nursing qualification.</P> : null}
              </Card>
            );
          })}
          {provider?.status === 'approved' ? (
            <P muted>Changing your types sends your profile back for a quick review.</P>
          ) : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Field label="NIC number" value={form.nic} onChangeText={(v) => set('nic', v)} autoCapitalize="characters" placeholder="199012345678 or 901234567V" editable={!locked} />
          <Choice label="Gender" options={GENDERS} value={form.gender} onChange={(v) => !locked && set('gender', v)} />
          <Field label="Date of birth" value={form.date_of_birth} onChangeText={(v) => set('date_of_birth', v)} placeholder="1990-05-21" editable={!locked} hint="You must be 18 or older." />
          <Choice label="Languages you speak" options={LANGUAGES} value={form.languages} onChange={(v) => !locked && set('languages', toggleIn(form.languages, v))} />
          <LocationPicker label="Your district" value={form.place} onChange={(p) => !locked && set('place', p)} />
          <Field label="Home town" value={form.town} onChangeText={(v) => set('town', v)} editable={!locked} />
          <Choice
            label="How far will you travel?"
            options={RADII.map((r) => ({ value: r, label: `${r} km` }))}
            value={form.radius_km}
            onChange={(v) => !locked && set('radius_km', v)}
          />
          {form.types.map((t) => (
            <Choice
              key={t}
              label={`Services (${typeTitle(t)})`}
              options={SERVICES[t]}
              value={form.services}
              onChange={(v) => !locked && set('services', toggleIn(form.services, v))}
            />
          ))}
          <Field label="Years of experience" value={form.years_experience} onChangeText={(v) => set('years_experience', v)} keyboardType="number-pad" editable={!locked} />
          <Field label="About you" value={form.bio} onChangeText={(v) => set('bio', v)} multiline placeholder="Where you have worked, who you have cared for" editable={!locked} />
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Field label="Rate per hour (Rs.)" value={form.rate_hour} onChangeText={(v) => set('rate_hour', v)} keyboardType="number-pad" editable={!locked} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Rate per day (Rs.)" value={form.rate_day} onChangeText={(v) => set('rate_day', v)} keyboardType="number-pad" editable={!locked} />
            </View>
          </Row>
          <Row>
            <Switch value={form.overnight} onValueChange={(v) => {
                if (!locked) set('overnight', v);
              }} trackColor={{ true: C.sage }} />
            <P>Can do overnight</P>
            <Switch value={form.live_in} onValueChange={(v) => {
                if (!locked) set('live_in', v);
              }} trackColor={{ true: C.sage }} />
            <P>Can live in</P>
          </Row>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <H2>Qualifications</H2>
          <P muted>
            {form.types.includes('care_worker')
              ? 'Care workers need at least one care or nursing qualification. Add each certificate with a clear photo.'
              : 'Optional, but certificates such as first aid earn badges that families look for.'}
          </P>
          {qualDocs.map((d) => (
            <DocCard key={d.id} doc={d} title={catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate'} onChange={load} locked={locked} />
          ))}
          {!locked ? <AddQualification uid={uid} options={quals} onAdded={load} /> : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <H2>Identity</H2>
          <P muted>Only Lotus Link reviewers can see these. Families never see your NIC.</P>
          {ID_DOCS.map((kind) => {
            const existing = docs.filter((d) => d.kind === kind);
            return (
              <Card key={kind}>
                <P style={{ fontWeight: '600' }}>{DOC_LABELS[kind]}</P>
                {existing.map((d) => (
                  <DocCard key={d.id} doc={d} title="" onChange={load} locked={locked} compact />
                ))}
                {!locked && existing.every((d) => d.status === 'rejected') ? (
                  <PhotoButtons
                    front={kind === 'selfie'}
                    onPicked={async (file) => {
                      const path = await uploadProviderFile(uid, file, kind);
                      const { error } = await supabase.from('provider_documents').insert({ provider_id: uid, kind, file_path: path });
                      if (error) throw error;
                      load();
                    }}
                  />
                ) : null}
              </Card>
            );
          })}
          {form.types.some((t) => t !== 'helper') ? (
            <>
              <H2>References</H2>
              <P muted>Two people who have seen your work: a past employer, ward sister or a patient's family.</P>
              {refs.map((r) => (
                <Card key={r.id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <P style={{ fontWeight: '600' }}>{r.name}</P>
                    {r.checked ? <Badge text="Checked" /> : null}
                  </Row>
                  <P muted>
                    {r.relationship} · {r.phone}
                  </P>
                  {!locked ? (
                    <Button
                      title="Remove"
                      kind="ghost"
                      onPress={async () => {
                        await supabase.from('provider_references').delete().eq('id', r.id);
                        load();
                      }}
                    />
                  ) : null}
                </Card>
              ))}
              {!locked ? <AddReference uid={uid} onAdded={load} /> : null}
            </>
          ) : null}
        </>
      ) : null}

      {step === 4 && provider ? (
        <>
          <H2>Check and send</H2>
          <Card>
            <KeyValue k="Work" v={provider.types.map(typeTitle).join(', ')} />
            <KeyValue k="NIC" v={provider.nic} />
            <KeyValue k="Area" v={`${provider.town || provider.district}, within ${provider.radius_km} km`} />
            <KeyValue k="Qualifications" v={String(qualDocs.length)} />
            <KeyValue k="ID documents" v={ID_DOCS.filter((k) => docs.some((d) => d.kind === k)).map((k) => DOC_LABELS[k]).join(', ')} />
            <KeyValue k="References" v={String(refs.length)} />
          </Card>
          {provider.status === 'draft' || provider.status === 'changes_requested' ? (
            <Button title="Send application" onPress={submit} loading={busy} />
          ) : (
            <P muted>Status: {APPLICATION_STATUS_TEXT[provider.status]}</P>
          )}
        </>
      ) : null}

      <ErrorText text={err} />
      <Row style={{ flexWrap: 'nowrap' }}>
        {step > 0 ? (
          <View style={{ flex: 1 }}>
            <Button title="Back" kind="secondary" onPress={() => setStep(step - 1)} />
          </View>
        ) : null}
        {step < STEPS.length - 1 ? (
          <View style={{ flex: 1 }}>
            <Button title={locked || step > 1 ? 'Next' : 'Save and continue'} onPress={next} loading={busy} />
          </View>
        ) : null}
      </Row>
    </Screen>
  );
}

function PhotoButtons({ onPicked, front }: { onPicked: (f: NonNullable<Awaited<ReturnType<typeof pickPhoto>>>) => Promise<void>; front?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go(source: 'camera' | 'library') {
    setErr(null);
    try {
      const f = await pickPhoto(source, front);
      if (!f) return;
      setBusy(true);
      await onPicked(f);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Button title="Take photo" kind="secondary" onPress={() => go('camera')} loading={busy} />
        </View>
        {!front ? (
          <View style={{ flex: 1 }}>
            <Button title="From gallery" kind="secondary" onPress={() => go('library')} disabled={busy} />
          </View>
        ) : null}
      </Row>
      <ErrorText text={err} />
    </View>
  );
}

function DocCard({ doc, title, onChange, locked, compact }: { doc: ProviderDocument; title: string; onChange: () => void; locked: boolean; compact?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const tone = doc.status === 'verified' ? 'sage' : doc.status === 'rejected' ? 'danger' : 'grey';
  const body = (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        {title ? <P style={{ fontWeight: '600', flex: 1 }}>{title}</P> : <View />}
        <Badge text={{ pending: 'Waiting for review', verified: 'Verified', rejected: 'Rejected' }[doc.status]} tone={tone} />
      </Row>
      {doc.institution || doc.year || doc.reference_number ? (
        <P muted>{[doc.institution, doc.year, doc.reference_number && `No. ${doc.reference_number}`].filter(Boolean).join(' · ')}</P>
      ) : null}
      {doc.review_note ? <P style={{ color: C.danger }}>{doc.review_note}</P> : null}
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 200, borderRadius: 8 }} contentFit="contain" /> : null}
      <Row>
        <Button title={url ? 'Hide' : 'View'} kind="ghost" onPress={async () => setUrl(url ? null : await signedUrl(doc.file_path))} />
        {!locked && doc.status !== 'verified' ? (
          <Button
            title="Remove"
            kind="ghost"
            onPress={async () => {
              await supabase.from('provider_documents').delete().eq('id', doc.id);
              await supabase.storage.from('provider-docs').remove([doc.file_path]);
              onChange();
            }}
          />
        ) : null}
      </Row>
    </>
  );
  return compact ? <View style={{ gap: 6 }}>{body}</View> : <Card>{body}</Card>;
}

function AddQualification({ uid, options, onAdded }: { uid: string; options: QualificationType[]; onAdded: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [institution, setInstitution] = useState('');
  const [year, setYear] = useState('');
  const [number, setNumber] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const q = options.find((o) => o.code === code);

  return (
    <Card>
      <H2>Add a qualification</H2>
      <Choice options={options.map((o) => ({ value: o.code, label: o.name }))} value={code} onChange={setCode} />
      {q ? (
        <>
          <P muted>Issued by: {q.issuer}</P>
          <Field label="Institute" value={institution} onChangeText={setInstitution} placeholder="e.g. Lanka Hospitals Academy" />
          <Field label="Year" value={year} onChangeText={setYear} keyboardType="number-pad" />
          <Field
            label={q.needs_number ? 'Certificate or registration number' : 'Certificate number (if any)'}
            value={number}
            onChangeText={setNumber}
          />
          <ErrorText text={err} />
          <PhotoButtons
            onPicked={async (file) => {
              setErr(null);
              if (q.needs_number && !number.trim()) {
                setErr('Please enter the number first.');
                return;
              }
              const path = await uploadProviderFile(uid, file, q.code);
              const { error } = await supabase.from('provider_documents').insert({
                provider_id: uid,
                kind: 'qualification',
                qualification_code: q.code,
                institution: institution.trim() || null,
                year: year ? Number(year) : null,
                reference_number: number.trim() || null,
                file_path: path,
              });
              if (error) throw error;
              setCode(null);
              setInstitution('');
              setYear('');
              setNumber('');
              onAdded();
            }}
          />
        </>
      ) : null}
    </Card>
  );
}

function AddReference({ uid, onAdded }: { uid: string; onAdded: () => void }) {
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="How they know you" value={relationship} onChangeText={setRelationship} placeholder="e.g. Ward sister at Asiri Hospital" />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <ErrorText text={err} />
      <Button
        title="Add reference"
        kind="secondary"
        onPress={async () => {
          if (!name.trim() || !relationship.trim() || !/^0\d{9}$/.test(phone.trim())) {
            setErr('Enter a name, how they know you, and a 10-digit phone number.');
            return;
          }
          const { error } = await supabase
            .from('provider_references')
            .insert({ provider_id: uid, name: name.trim(), relationship: relationship.trim(), phone: phone.trim() });
          if (error) return setErr(errorText(error));
          setName('');
          setRelationship('');
          setPhone('');
          setErr(null);
          onAdded();
        }}
      />
    </Card>
  );
}
