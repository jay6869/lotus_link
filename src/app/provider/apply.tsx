import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Banner, Button, Card, ChoiceCard, Chips, confirm, ErrorText, Field, Group, KeyValue, Loading, notify, Pill, Row, Screen, Section, StepHeader, T, Toggle, toggleIn } from '@/components/ui';
import { colors } from '@/theme';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  GENDERS,
  LANGUAGES,
  PROVIDER_TYPES,
  RADII,
  SERVICES,
  formatWhen,
  isValidNic,
  nicInfo,
  typeInfo,
  typeTitle,
  type DocKind,
  type Provider,
  type ProviderDocument,
  type ProviderReference,
  type ProviderType,
  type QualificationType,
} from '@/lib/care';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { errorText, supabase } from '@/lib/supabase';
import { pickPhoto, signedUrl, uploadProviderFile } from '@/lib/upload';

const STEPS = ['Type of work', 'About you', 'Qualifications', 'ID and references', 'Check and send'];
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
  const { profile, refreshProfile } = useAuth();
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

  if (provider === undefined) return <Loading label="Loading your application" />;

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
      if (contactProblem(form.bio) || contactProblem(form.town)) {
        setErr(CONTACT_MESSAGE);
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
    refreshProfile();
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
    await refreshProfile();
    notify('Application sent', 'We will check your documents and call your references, usually within 2 working days. You will get a notification.');
    // Opened from an alert link there may be nothing to go back to.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const quals = catalogue.filter((q) => q.counts_for.some((t) => form.types.includes(t)));
  const qualDocs = docs.filter((d) => d.kind === 'qualification');

  const idDone = ID_DOCS.filter((k) => k !== 'police_clearance').every((k) => docs.some((d) => d.kind === k && d.status !== 'rejected'));
  const needsRefs = form.types.some((t) => t !== 'helper');
  const checklist = [
    { ok: form.types.length > 0, label: 'Type of work' },
    { ok: !!provider && isValidNic(provider.nic) && provider.services.length > 0, label: 'Profile, NIC and services' },
    { ok: !form.types.includes('care_worker') || qualDocs.some((d) => d.status !== 'rejected' && catalogue.find((q) => q.code === d.qualification_code)?.is_professional), label: form.types.includes('care_worker') ? 'A care or nursing qualification' : 'Qualifications (optional)' },
    { ok: idDone, label: 'NIC photos, selfie and Grama Niladhari certificate' },
    { ok: !needsRefs || refs.length >= 2, label: needsRefs ? 'Two references' : 'References (optional)' },
  ];
  const nicHint = nicInfo(form.nic);

  return (
    <Screen
      footer={
        <>
          <ErrorText text={err} />
          <Row gap={12}>
            {step > 0 ? (
              <View style={{ flex: 1 }}>
                <Button
                  title="Back"
                  kind="secondary"
                  onPress={() => {
                    setErr(null);
                    setStep(step - 1);
                  }}
                />
              </View>
            ) : null}
            <View style={{ flex: 2 }}>
              {step < STEPS.length - 1 ? (
                <Button title={locked || step > 1 ? 'Next' : 'Save and continue'} icon="arrow-forward" onPress={next} loading={busy} />
              ) : provider && (provider.status === 'draft' || provider.status === 'changes_requested') ? (
                <Button title="Send application" icon="paper-plane-outline" onPress={submit} loading={busy} disabled={!checklist.every((c) => c.ok)} />
              ) : (
                <Button title="Done" onPress={() => router.back()} />
              )}
            </View>
          </Row>
        </>
      }>
      <StepHeader
        step={step}
        total={STEPS.length}
        title={STEPS[step]}
        right={provider ? <Pill text={APPLICATION_STATUS_TEXT[provider.status]} tone={provider.status === 'approved' ? 'ok' : provider.status === 'changes_requested' ? 'warn' : provider.status === 'draft' ? 'grey' : 'info'} /> : null}
      />
      {provider?.review_note ? <Banner tone="warn" icon="chatbox-ellipses-outline" title="Note from the reviewer" body={provider.review_note} /> : null}
      {locked ? <Banner tone="info" icon="lock-closed-outline" title="Locked while we review" body="Your application is with the reviewers, so it can't be changed right now." /> : null}

      {step === 0 ? (
        <>
          <T color={colors.inkSoft}>Choose all the kinds of work you want. You can change this later.</T>
          {PROVIDER_TYPES.map((t) => (
            <ChoiceCard
              key={t.value}
              multi
              icon={`${t.icon}-outline` as typeof t.icon}
              title={t.title}
              body={t.value === 'care_worker' ? `${t.blurb} Needs a care or nursing qualification.` : t.blurb}
              selected={form.types.includes(t.value)}
              onPress={() => !locked && set('types', toggleIn(form.types, t.value))}
            />
          ))}
          {provider?.status === 'approved' ? <T v="caption">Changing your types sends your profile back for a quick review.</T> : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Field
            label="NIC number"
            icon="id-card-outline"
            value={form.nic}
            onChangeText={(v) => {
              set('nic', v);
              const info = nicInfo(v);
              if (info) setForm((f) => ({ ...f, nic: v, date_of_birth: f.date_of_birth || info.dob, gender: f.gender ?? info.gender }));
            }}
            autoCapitalize="characters"
            placeholder="199012345678 or 901234567V"
            editable={!locked}
            hint={nicHint ? `Born ${nicHint.dob}. Families never see your NIC.` : 'Families never see your NIC.'}
          />
          <Field label="Date of birth" value={form.date_of_birth} onChangeText={(v) => set('date_of_birth', v)} placeholder="1990-05-21" editable={!locked} hint="Year-month-day. You must be 18 or older." />
          <Chips label="Gender" options={GENDERS} value={form.gender} onChange={(v) => !locked && set('gender', v)} />
          <Chips label="Languages you speak" options={LANGUAGES} value={form.languages} onChange={(v) => !locked && set('languages', toggleIn(form.languages, v))} />
          <LocationPicker label="Where you live" value={form.place} onChange={(p) => !locked && set('place', p)} />
          <Field label="Home town" icon="home-outline" value={form.town} onChangeText={(v) => set('town', v)} editable={!locked} placeholder="For example Nugegoda" error={locked ? null : contactProblem(form.town)} />
          <Chips label="How far will you travel?" options={RADII.map((r) => ({ value: r, label: `${r} km` }))} value={form.radius_km} onChange={(v) => !locked && set('radius_km', v)} />
          {form.types.map((t) => (
            <Chips
              key={t}
              label={`Services: ${typeInfo(t).title}`}
              options={SERVICES[t]}
              value={form.services}
              onChange={(v) => !locked && set('services', toggleIn(form.services, v))}
            />
          ))}
          <Chips
            label="Years of experience"
            options={[...new Set(['0', '1', '2', '3', '5', '8', '10', '15', form.years_experience])]
              .sort((a, b) => Number(a) - Number(b))
              .map((y) => ({ value: y, label: y === '0' ? 'New' : `${y} yrs` }))}
            value={form.years_experience}
            onChange={(v) => !locked && set('years_experience', v)}
          />
          <Field label="About you" value={form.bio} onChangeText={(v) => set('bio', v)} multiline placeholder="Where you have worked and who you have cared for. Families read this first." editable={!locked} error={locked ? null : contactProblem(form.bio)} />
          <Row wrap gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Field label="Rate per hour" prefix="Rs." maxLength={7} value={form.rate_hour} onChangeText={(v) => set('rate_hour', v.replace(/\D/g, ''))} keyboardType="number-pad" editable={!locked} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Field label="Rate per day" prefix="Rs." maxLength={7} value={form.rate_day} onChangeText={(v) => set('rate_day', v.replace(/\D/g, ''))} keyboardType="number-pad" editable={!locked} />
            </View>
          </Row>
          <Group>
            <Row gap={12} style={{ paddingHorizontal: 16, minHeight: 56 }}>
              <T style={{ flex: 1 }}>Can stay overnight</T>
              <Toggle
                value={form.overnight}
                label="Can stay overnight"
                disabled={locked}
                onChange={(v) => {
                  if (!locked) set('overnight', v);
                }}
              />
            </Row>
            <Row gap={12} style={{ paddingHorizontal: 16, minHeight: 56 }}>
              <T style={{ flex: 1 }}>Can live in</T>
              <Toggle
                value={form.live_in}
                label="Can live in"
                disabled={locked}
                onChange={(v) => {
                  if (!locked) set('live_in', v);
                }}
              />
            </Row>
          </Group>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Banner
            tone={form.types.includes('care_worker') ? 'warn' : 'info'}
            icon="school-outline"
            title={form.types.includes('care_worker') ? 'Care workers need a qualification' : 'Optional, but earns badges'}
            body={
              form.types.includes('care_worker')
                ? 'Add at least one: NVQ caregiver, SLBFE caregiver course, nursing diploma, BSc Nursing or Nursing Council registration. Take a clear photo of each certificate.'
                : 'Certificates such as first aid or a driving licence show as badges that families look for.'
            }
          />
          {qualDocs.map((d) => (
            <DocCard key={d.id} doc={d} title={catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate'} onChange={load} locked={locked} />
          ))}
          {!locked ? <AddQualification uid={uid} options={quals} onAdded={load} /> : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Banner tone="info" icon="lock-closed-outline" title="Private to the review team" body="Only Lotus Link reviewers see these. Families see a 'ID verified' badge, never the documents." />
          {ID_DOCS.map((kind) => {
            const existing = docs.filter((d) => d.kind === kind);
            const has = existing.some((d) => d.status !== 'rejected');
            return (
              <Card key={kind}>
                <Row gap={12}>
                  <Ionicons name={has ? 'checkmark-circle' : kind === 'selfie' ? 'happy-outline' : kind === 'gn_certificate' ? 'document-text-outline' : kind === 'police_clearance' ? 'shield-checkmark-outline' : 'id-card-outline'} size={24} color={has ? colors.ok : colors.inkSoft} />
                  <T v="strong" style={{ flex: 1 }}>
                    {DOC_LABELS[kind]}
                  </T>
                  {existing.length ? <DocStatus doc={existing[existing.length - 1]} /> : null}
                </Row>
                {kind === 'police_clearance' && !has ? <T v="caption">From the Police Clearance Office (Rs. 5,000, needs a passport). Earns a badge.</T> : null}
                {existing.map((d) => (
                  <DocCard key={d.id} doc={d} title="" onChange={load} locked={locked} compact />
                ))}
                {!locked && !has ? (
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
          {needsRefs ? (
            <Section title="References">
              <T v="small">Two people who have seen your work: a past employer, a ward sister or a patient’s family. We will call them.</T>
              {refs.map((r) => (
                <Card key={r.id}>
                  <Row gap={12}>
                    <Ionicons name="person-outline" size={22} color={colors.inkSoft} />
                    <View style={{ flex: 1 }}>
                      <T v="strong">{r.name}</T>
                      <T v="small">
                        {r.relationship} · {r.phone}
                      </T>
                    </View>
                    {r.checked ? <Pill text="Checked" tone="ok" /> : null}
                  </Row>
                  {!locked ? (
                    <Button
                      title="Remove"
                      kind="ghost"
                      size="sm"
                      full={false}
                      accessibilityLabel={`Remove reference ${r.name}`}
                      onPress={async () => {
                        if (!(await confirm('Remove this reference?', `${r.name} will be taken off your application.`, 'Remove', true))) return;
                        await supabase.from('provider_references').delete().eq('id', r.id);
                        load();
                      }}
                    />
                  ) : null}
                </Card>
              ))}
              {!locked && refs.length < 3 ? <AddReference uid={uid} onAdded={load} /> : null}
            </Section>
          ) : null}
        </>
      ) : null}

      {step === 4 && provider ? (
        <>
          <Card style={{ gap: 10 }}>
            {checklist.map((c) => (
              <Row key={c.label} gap={10} style={{ alignItems: 'flex-start' }}>
                <Ionicons name={c.ok ? 'checkmark-circle' : 'alert-circle-outline'} size={22} color={c.ok ? colors.primary : colors.danger} accessibilityLabel={c.ok ? 'Done' : 'Missing'} />
                <T style={{ flex: 1 }} color={c.ok ? colors.ink : colors.danger}>
                  {c.label}
                </T>
              </Row>
            ))}
          </Card>
          <Card>
            <KeyValue icon="briefcase-outline" k="Work" v={provider.types.map(typeTitle).join(', ')} />
            <KeyValue icon="location-outline" k="Area" v={`${provider.town || provider.district}, within ${provider.radius_km} km`} />
            <KeyValue icon="school-outline" k="Qualifications" v={qualDocs.length ? qualDocs.map((d) => catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate').join(', ') : 'None added'} />
            <KeyValue icon="people-outline" k="References" v={String(refs.length)} />
            {provider.submitted_at && provider.status !== 'draft' ? <KeyValue icon="time-outline" k="Sent" v={formatWhen(provider.submitted_at)} /> : null}
          </Card>
          {!checklist.every((c) => c.ok) && (provider.status === 'draft' || provider.status === 'changes_requested') ? (
            <Banner tone="warn" icon="alert-circle-outline" title="A few things are missing" body="Go back and add the items marked in red, then send." />
          ) : null}
          <T v="caption">By sending, you agree that Lotus Link may check your documents with the issuer and call your references.</T>
        </>
      ) : null}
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
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Button title="Take photo" icon="camera-outline" kind="soft" size="md" onPress={() => go('camera')} loading={busy} />
        </View>
        {!front ? (
          <View style={{ flex: 1 }}>
            <Button title="Gallery" icon="images-outline" kind="soft" size="md" onPress={() => go('library')} disabled={busy} />
          </View>
        ) : null}
      </Row>
      <ErrorText text={err} />
    </View>
  );
}

function DocStatus({ doc }: { doc: ProviderDocument }) {
  const tone = doc.status === 'verified' ? 'ok' : doc.status === 'rejected' ? 'danger' : 'grey';
  return <Pill text={{ pending: 'Waiting for review', verified: 'Verified', rejected: 'Rejected' }[doc.status]} tone={tone} icon={doc.status === 'verified' ? 'checkmark' : undefined} />;
}

function DocCard({ doc, title, onChange, locked, compact }: { doc: ProviderDocument; title: string; onChange: () => void; locked: boolean; compact?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const tone = doc.status === 'verified' ? 'ok' : doc.status === 'rejected' ? 'danger' : 'grey';
  const body = (
    <>
      {!compact ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="strong" style={{ flex: 1 }}>
            {title}
          </T>
          <Pill text={{ pending: 'Waiting for review', verified: 'Verified', rejected: 'Rejected' }[doc.status]} tone={tone} />
        </Row>
      ) : null}
      {doc.institution || doc.year || doc.reference_number ? (
        <T v="small">{[doc.institution, doc.year, doc.reference_number && `No. ${doc.reference_number}`].filter(Boolean).join(' · ')}</T>
      ) : null}
      {doc.review_note ? <T v="small" color={colors.danger}>{doc.review_note}</T> : null}
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 200, borderRadius: 12 }} contentFit="contain" /> : null}
      <Row>
        <Button title={url ? 'Hide' : 'View'} kind="ghost" size="sm" full={false} onPress={async () => setUrl(url ? null : await signedUrl(doc.file_path))} />
        {!locked && doc.status !== 'verified' ? (
          <Button
            title="Remove"
            kind="ghost"
            size="sm"
            full={false}
            accessibilityLabel={title ? `Remove ${title}` : 'Remove this photo'}
            onPress={async () => {
              if (!(await confirm('Remove this document?', 'The photo is deleted from your application. You can add a new one.', 'Remove', true))) return;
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
    <Card tone="sunken" style={{ gap: 12 }}>
      <T v="h3">Add a qualification</T>
      <Group>
        {options.map((o) => {
          const on = code === o.code;
          return (
            <Pressable
              key={o.code}
              onPress={() => setCode(on ? null : o.code)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={o.name}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10 }, pressed && { backgroundColor: colors.pressed }]}>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.primary : colors.control} />
              <T v={on ? 'strong' : 'body'} style={{ flex: 1 }}>
                {o.name}
              </T>
            </Pressable>
          );
        })}
      </Group>
      {q ? (
        <>
          <T v="caption">Issued by: {q.issuer}</T>
          <Field label="Institute" value={institution} onChangeText={setInstitution} placeholder="For example Lanka Hospitals Academy" />
          <Row wrap gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 120 }}>
              <Field label="Year" value={year} onChangeText={(v) => setYear(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 160 }}>
              <Field label={q.needs_number ? 'Certificate number' : 'Number (if any)'} value={number} onChangeText={setNumber} />
            </View>
          </Row>
          <ErrorText text={err} />
          <PhotoButtons
            onPicked={async (file) => {
              setErr(null);
              if (q.needs_number && !number.trim()) {
                setErr('Please enter the certificate number first.');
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
      ) : (
        <T v="caption">Tap the certificate you have, then add a photo of it.</T>
      )}
    </Card>
  );
}

function AddReference({ uid, onAdded }: { uid: string; onAdded: () => void }) {
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card tone="sunken" style={{ gap: 12 }}>
      <T v="h3">Add a reference</T>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="How they know you" value={relationship} onChangeText={setRelationship} placeholder="For example ward sister at Asiri Hospital" />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={10} placeholder="07XXXXXXXX" />
      <ErrorText text={err} />
      <Button
        title="Add reference"
        icon="person-add-outline"
        kind="secondary"
        size="md"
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
