import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';

import { statusCopy } from '@/components/application-status';
import { ServiceTags } from '@/components/care-cards';
import { LocationPicker, type Place } from '@/components/location-picker';
import { Press } from '@/components/motion';
import { BackNext, Banner, Button, Card, Chips, ChoiceCard, confirm, ErrorState, ErrorText, Field, Group, KeyValue, Loading, notify, Pill, Row, Screen, Section, StepHeader, Swap, T, Toggle, toggleIn, useReveal } from '@/components/ui';
import { colors } from '@/theme';
import { stateProps } from '@/lib/a11y';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_TEXT,
  DOC_LABELS,
  GENDERS,
  LANGUAGES,
  PROVIDER_TYPES,
  RADII,
  SERVICES,
  dateText,
  isExactSpot,
  isValidNic,
  labelOf,
  nicInfo,
  placeText,
  plural,
  rateText,
  typeInfo,
  typeTitle,
  type ApplicationStatus,
  type DocKind,
  type Provider,
  type ProviderDocument,
  type ProviderReference,
  type ProviderType,
  type QualificationType,
} from '@/lib/care';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useUnsaved } from '@/lib/leave-guard';
import { cleanPhone, PHONE_HINT, showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';
import { canTakePhoto, pickPhoto, signedUrl, uploadProviderFile } from '@/lib/upload';

const STEPS = ['Type of work', 'About you', 'Qualifications', 'ID and references', 'Check and send'];
const ID_DOCS: Exclude<DocKind, 'qualification'>[] = ['nic_front', 'nic_back', 'selfie', 'gn_certificate', 'police_clearance'];
/** The application can be changed before it is sent, and again when the reviewer asks for changes. */
const OPEN: ApplicationStatus[] = ['draft', 'changes_requested'];
/** Below this somebody meant thousands. */
const MIN_RATE = 100;

type Application = { provider: Provider | null; catalogue: QualificationType[]; docs: ProviderDocument[]; refs: ProviderReference[] };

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
    place: { district: p.district, lat: p.lat, lng: p.lng, pinned: p.lat != null && p.lng != null && isExactSpot(p.lat, p.lng) },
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

/** Puts the dashes in while someone types the numbers: 19900521 becomes 1990-05-21. */
const asDate = (typed: string) => {
  const d = typed.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6)].filter(Boolean).join('-');
};

/** Full years since a date written as 1990-05-21, or null when there is no such day. */
function ageFrom(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const born = new Date(y, mo - 1, d);
  if (born.getFullYear() !== y || born.getMonth() !== mo - 1 || born.getDate() !== d) return null;
  const now = new Date();
  const had = now.getMonth() > mo - 1 || (now.getMonth() === mo - 1 && now.getDate() >= d);
  return now.getFullYear() - y - (had ? 0 : 1);
}

const isQualified = (docs: ProviderDocument[], catalogue: QualificationType[]) =>
  docs.some((d) => d.kind === 'qualification' && d.status !== 'rejected' && catalogue.find((q) => q.code === d.qualification_code)?.is_professional);

/** What the application needs before it can be sent, and the step where it is added. */
function checklistOf({ provider: p, docs, refs, catalogue }: Application) {
  const types = p?.types ?? [];
  const has = (k: DocKind) => docs.some((d) => d.kind === k && d.status !== 'rejected');
  const list = [
    { ok: types.length > 0, label: 'Type of work', step: 0 },
    { ok: !!p && isValidNic(p.nic) && p.services.length > 0 && !!p.date_of_birth && !!p.gender && p.languages.length > 0 && p.lat != null, label: 'Your details, NIC number and services', step: 1 },
  ];
  if (types.includes('care_worker')) list.push({ ok: isQualified(docs, catalogue), label: 'A care or nursing qualification', step: 2 });
  for (const k of ID_DOCS) if (k !== 'police_clearance') list.push({ ok: has(k), label: DOC_LABELS[k], step: 3 });
  if (types.some((t) => t !== 'helper')) list.push({ ok: refs.length >= 2, label: 'Two references', step: 3 });
  return list;
}

export default function Apply() {
  const { profile, providerStatus, refreshProfile } = useAuth();
  const uid = profile?.id ?? null;
  const { data, error, reload } = useData<Application>(
    async () => {
      const [p, q, d, r] = await Promise.all([
        supabase.from('providers').select('*').eq('id', uid).maybeSingle(),
        supabase.from('qualification_types').select('*').order('sort'),
        supabase.from('provider_documents').select('*').eq('provider_id', uid).order('created_at'),
        supabase.from('provider_references').select('*').eq('provider_id', uid).order('created_at'),
      ]);
      return { provider: must(p) as Provider | null, catalogue: must(q) ?? [], docs: must(d) ?? [], refs: must(r) ?? [] };
    },
    [uid],
    { live: uid, wait: !uid }
  );
  /** An approved carer changes one part at a time. */
  const [part, setPart] = useState<number | null>(null);

  // The reviewer may have decided while this page was open.
  const status = data?.provider?.status;
  useEffect(() => {
    if (status && status !== providerStatus) refreshProfile();
  }, [status, providerStatus, refreshProfile]);

  if (!data || !uid) {
    const known = providerStatus && !OPEN.includes(providerStatus);
    return (
      <>
        <Stack.Screen options={{ title: tr(providerStatus === 'approved' ? 'My carer details' : known ? 'My application' : 'Become a carer') }} />
        {error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading your application" />}
      </>
    );
  }
  if (!status || OPEN.includes(status)) return <ApplicationForm key="all" uid={uid} a={data} reload={reload} />;
  if (part != null && status === 'approved') return <ApplicationForm key={part} uid={uid} a={data} reload={reload} only={part} onDone={() => setPart(null)} />;
  return <Summary a={data} p={data.provider!} onEdit={status === 'approved' ? setPart : undefined} />;
}

// ---------------------------------------------------------------------------
// Filling it in
// ---------------------------------------------------------------------------

type Key = 'types' | 'nic' | 'dob' | 'gender' | 'languages' | 'place' | 'town' | `services_${ProviderType}` | 'bio' | 'rate';
type Errors = Partial<Record<Key, string>>;
type NewQualification = { code: string | null; institution: string; year: string; number: string };
type NewReference = { name: string; relationship: string; phone: string };
const noQualification: NewQualification = { code: null, institution: '', year: '', number: '' };
const noReference: NewReference = { name: '', relationship: '', phone: '' };
const STILL_SENDING = 'The photo is still being sent. Tap again when it is done.';

/** The whole application, or with `only` a single step of it for a carer who is already approved. */
function ApplicationForm({ uid, a, reload, only, onDone }: { uid: string; a: Application; reload: () => Promise<void>; only?: number; onDone?: () => void }) {
  const { profile, refreshProfile } = useAuth();
  const { provider, catalogue, docs, refs } = a;
  const { scrollRef, at, reveal } = useReveal<Key>();
  const nicRef = useRef<ComponentRef<typeof TextInput>>(null);
  const dobRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [form, setForm] = useState<Form>(() => (provider ? toForm(provider) : emptyForm));
  const [saved, setSaved] = useState(() => JSON.stringify(form));
  const checklist = checklistOf(a);
  // Someone who comes back goes on at the first thing that is missing.
  const [start] = useState(() => only ?? (provider ? (checklist.find((c) => !c.ok)?.step ?? 4) : 0));
  const [step, setStep] = useState(start);
  const [newQual, setNewQual] = useState(noQualification);
  const [newRef, setNewRef] = useState(noReference);
  // A certificate photo on its way. On a slow connection that takes a while, and until it has arrived
  // the certificate still counts as "picked, no photo yet".
  const sending = useRef(0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [err, setErr] = useState<string | null>(null);

  // What our team checked against the NIC stays as it is; the server refuses a change too.
  const checked = !!provider && ['submitted', 'under_review', 'approved', 'suspended'].includes(provider.status);
  const CHECKED_HINT = 'Checked by our team. Write to support if it is wrong.';

  const dirty = JSON.stringify(form) !== saved;
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    if (err) setErr(null);
  };
  /** Something was typed, so what the page said before may not be true any more. */
  const type = (change: () => void) => {
    change();
    if (err) setErr(null);
  };
  // Clear a field's message as soon as it is changed.
  const fix = (k: Key) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  useUnsaved(dirty && !sent);
  // Back goes one step back, and never throws away typed answers without asking.
  const askToLeave = () => confirm('Leave without saving?', 'Your changes on this page are not saved yet.', 'Leave', true);
  const letGo = usePreventRemove(!sent && !!profile && (only != null || step > start || dirty), async ({ repeat }) => {
    if (only == null && step > start) return go(step - 1);
    if (dirty && !(await askToLeave())) return;
    if (onDone) onDone();
    else repeat();
  });

  const movedAt = useRef(0);
  function go(to: number) {
    movedAt.current = Date.now();
    setErrors({});
    setErr(null);
    setStep(to);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  /** What is wrong on a step, per field and in screen order. */
  function check(s: number): Errors {
    const e: Errors = {};
    if (s === 0 && !form.types.length) e.types = 'Choose at least one type of work.';
    if (s === 1) {
      const age = ageFrom(form.date_of_birth);
      if (!isValidNic(form.nic)) e.nic = 'Enter your NIC number: 12 digits, or 9 digits and a V.';
      else if (!nicInfo(form.nic)) e.nic = 'This NIC number does not look right. Check each digit.';
      if (age == null || age > 100) e.dob = 'Enter the date as year, month and day, for example 1990-05-21.';
      else if (age < 18) e.dob = 'You must be 18 or older to work as a carer.';
      if (!form.gender) e.gender = 'Choose one.';
      if (!form.languages.length) e.languages = 'Pick at least one language.';
      if (!form.place.district || form.place.lat == null) e.place = 'Choose the district or share your location.';
      if (contactProblem(form.town)) e.town = CONTACT_MESSAGE;
      for (const t of form.types) if (!SERVICES[t].some((x) => form.services.includes(x.value))) e[`services_${t}`] = 'Pick at least one kind of help.';
      if (contactProblem(form.bio)) e.bio = CONTACT_MESSAGE;
      if ([form.rate_hour, form.rate_day].some((r) => r && Number(r) < MIN_RATE)) e.rate = 'Enter the full amount in rupees, for example 600 an hour or 4500 a day.';
    }
    return e;
  }

  /** Shows the problems and takes the person to the first one. */
  function passes(s: number) {
    const e = check(s);
    setErrors(e);
    const first = (Object.keys(e) as Key[])[0];
    if (!first) return true;
    reveal(first);
    if (first === 'nic') nicRef.current?.focus();
    if (first === 'dob') dobRef.current?.focus();
    return false;
  }

  /** Saves the provider row (creating it the first time). */
  async function save(): Promise<boolean> {
    if (!passes(step)) return false;
    if (provider && !dirty) return true;
    if (provider?.status === 'approved' && [...form.types].sort().join() !== [...provider.types].sort().join()) {
      const yes = await confirm('Change your type of work?', 'We check your profile again first. You do not get new jobs until then. Visits that are booked stay as they are.', 'Save and send');
      if (!yes) return false;
    }
    setErr(null);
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
    const { error } = await supabase.from('providers').upsert(row).select('id').single();
    if (error) {
      setBusy(false);
      setErr(errorText(error));
      return false;
    }
    setSaved(JSON.stringify(form));
    await Promise.all([reload(), refreshProfile()]);
    setBusy(false);
    return true;
  }

  /** Something typed on this step that was never added would be lost by going on. */
  function leftOver() {
    if (step === 2 && newQual.code) return 'Add a photo of the certificate you picked, or tap it again if you don’t want to add it.';
    if (step === 3 && (newRef.name || newRef.relationship || newRef.phone)) return 'Tap “Add reference” to keep the person you typed, or empty the boxes.';
    return null;
  }

  async function next() {
    // The second tap of a double tap would land on the new step.
    if (busy || Date.now() - movedAt.current < 500) return;
    const left = leftOver();
    if (left) return setErr(step === 2 && sending.current > 0 ? STILL_SENDING : left);
    if (step <= 1 && !(await save())) return;
    if (onDone) return onDone();
    go(step + 1);
  }

  async function submit() {
    if (busy || Date.now() - movedAt.current < 500) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('submit_application');
    if (error) {
      setBusy(false);
      return setErr(errorText(error));
    }
    setSent(true);
    letGo();
    notify('Application sent', 'We check your documents and call your references. You get an alert as soon as there is an answer.');
    // This page now shows the application as it was sent.
    await Promise.all([reload(), refreshProfile()]);
  }

  // Filled in from the NIC number, and corrected with it, but never over something typed by hand.
  const fromNic = useRef<{ dob: string; gender: string } | null>(null);
  function typeNic(typed: string) {
    const nic = typed.toUpperCase().replace(/[^0-9VX]/g, '').slice(0, 12);
    const info = nicInfo(nic);
    const before = fromNic.current;
    if (info) fromNic.current = info;
    set({
      nic,
      ...(info && (!form.date_of_birth || form.date_of_birth === before?.dob) ? { date_of_birth: info.dob } : null),
      ...(info && (!form.gender || form.gender === before?.gender) ? { gender: info.gender } : null),
    });
    if (errors.nic || errors.dob || errors.gender) setErrors((e) => ({ ...e, nic: undefined, dob: undefined, gender: undefined }));
  }

  const quals = catalogue.filter((q) => q.counts_for.some((t) => form.types.includes(t)));
  const qualDocs = docs.filter((d) => d.kind === 'qualification');
  const needsRefs = form.types.some((t) => t !== 'helper');
  const complete = checklist.every((c) => c.ok);
  const nicHint = nicInfo(form.nic);
  const agrees = !nicHint || ageFrom(form.date_of_birth) == null || nicHint.dob === form.date_of_birth;

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <BackNext
            back={
              only != null || step > 0 ? (
                <Button
                  title={only != null && step <= 1 ? 'Cancel' : 'Back'}
                  kind="secondary"
                  onPress={async () => {
                    if (only == null) return go(step - 1);
                    if (!dirty || (await askToLeave())) onDone?.();
                  }}
                  accessibilityLabel={only == null ? `Back to step ${step}` : undefined}
                />
              ) : null
            }>
            {only != null ? (
              <Button title={step <= 1 ? 'Save' : 'Done'} icon="checkmark" onPress={next} loading={busy} />
            ) : step < STEPS.length - 1 ? (
              <Button title={step > 1 ? 'Next' : 'Save and continue'} icon="arrow-forward" onPress={next} loading={busy} />
            ) : (
              <Button title="Send application" icon="paper-plane-outline" onPress={submit} loading={busy} disabled={!complete} />
            )}
          </BackNext>
        </>
      }>
      {only != null ? (
        <>
          <Stack.Screen options={{ title: tr('My carer details') }} />
          <T v="title" header>
            {STEPS[step]}
          </T>
        </>
      ) : (
        <StepHeader
          step={step}
          total={STEPS.length}
          title={STEPS[step]}
          right={provider ? <Pill text={APPLICATION_STATUS_TEXT[provider.status]} tone={provider.status === 'changes_requested' ? 'warn' : 'grey'} /> : null}
        />
      )}
      {provider?.review_note ? <Banner tone="warn" icon="chatbox-ellipses-outline" title="Note from the reviewer" body={provider.review_note} /> : null}

      {step === 0 ? (
        <View style={{ gap: 16 }} onLayout={at('types')}>
          <T color={colors.inkSoft}>Choose all the kinds of work you want. You can change this later.</T>
          {PROVIDER_TYPES.map((t) => (
            <ChoiceCard
              key={t.value}
              multi
              icon={`${t.icon}-outline` as typeof t.icon}
              title={t.title}
              body={t.value === 'care_worker' ? `${tr(t.blurb)} ${tr('Needs a care or nursing qualification.')}` : t.blurb}
              selected={form.types.includes(t.value)}
              onPress={() => {
                set({ types: toggleIn(form.types, t.value) });
                fix('types');
              }}
            />
          ))}
          <ErrorText text={errors.types} />
          {only != null ? <T v="caption">After a change here we check your profile again. You do not get new jobs until then.</T> : null}
        </View>
      ) : null}

      {step === 1 ? (
        <>
          <View onLayout={at('nic')}>
            <Field
              ref={nicRef}
              label="NIC number"
              icon="id-card-outline"
              value={form.nic}
              onChangeText={typeNic}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="199012345678"
              hint={checked ? CHECKED_HINT : '12 digits, or 9 digits and a V. Families never see it.'}
              error={errors.nic}
              editable={!checked}
            />
          </View>
          <View onLayout={at('dob')}>
            <Field
              ref={dobRef}
              label="Date of birth"
              icon="calendar-outline"
              value={form.date_of_birth}
              onChangeText={(v) => {
                set({ date_of_birth: asDate(v) });
                fix('dob');
              }}
              keyboardType="number-pad"
              placeholder="1990-05-21"
              hint={checked ? CHECKED_HINT : agrees ? 'Year, month, day. You must be 18 or older.' : trf('Your NIC number says {0}. Check both.', nicHint!.dob)}
              error={errors.dob}
              editable={!checked}
            />
          </View>
          <View onLayout={at('gender')}>
            {checked ? (
              <Field label="Gender" value={tr(GENDERS.find((g) => g.value === form.gender)?.label ?? '')} hint={CHECKED_HINT} editable={false} />
            ) : (
              <Chips
                label="Gender"
                options={GENDERS}
                value={form.gender}
                onChange={(v) => {
                  set({ gender: v });
                  fix('gender');
                }}
                error={errors.gender}
              />
            )}
          </View>
          <View onLayout={at('languages')}>
            <Chips
              label="Languages you speak"
              options={LANGUAGES}
              value={form.languages}
              onChange={(v) => {
                set({ languages: toggleIn(form.languages, v) });
                fix('languages');
              }}
              error={errors.languages}
            />
          </View>
          <View onLayout={at('place')}>
            <LocationPicker
              kind="carer"
              label="Where you live"
              value={form.place}
              onChange={(p) => {
                set({ place: p });
                fix('place');
              }}
              error={errors.place}
            />
          </View>
          <View onLayout={at('town')}>
            <Field
              label="Home town (optional)"
              icon="home-outline"
              value={form.town}
              onChangeText={(v) => {
                set({ town: v });
                fix('town');
              }}
              maxLength={60}
              placeholder="For example Nugegoda"
              error={errors.town ?? contactProblem(form.town)}
            />
          </View>
          <Chips label="How far will you travel?" options={RADII.map((r) => ({ value: r, label: `${r} km` }))} value={form.radius_km} onChange={(v) => set({ radius_km: v })} />
          {form.types.map((t) => (
            <View key={t} onLayout={at(`services_${t}`)}>
              <Chips
                label={form.types.length > 1 ? `Services: ${typeInfo(t).title}` : 'What can you help with?'}
                options={SERVICES[t]}
                value={form.services}
                onChange={(v) => {
                  set({ services: toggleIn(form.services, v) });
                  fix(`services_${t}`);
                }}
                error={errors[`services_${t}`]}
              />
            </View>
          ))}
          <Chips
            label="Years of experience"
            options={[...new Set(['0', '1', '2', '3', '5', '8', '10', '15', '20', form.years_experience])]
              .sort((x, y) => Number(x) - Number(y))
              .map((y) => ({ value: y, label: y === '0' ? 'New' : y === '1' ? '1 year' : `${y} years` }))}
            value={form.years_experience}
            onChange={(v) => set({ years_experience: v })}
          />
          <View onLayout={at('bio')}>
            <Field
              label="About you (optional)"
              value={form.bio}
              onChangeText={(v) => {
                set({ bio: v });
                fix('bio');
              }}
              multiline
              maxLength={600}
              placeholder="Where you have worked and who you have cared for. Families read this first."
              error={errors.bio ?? contactProblem(form.bio)}
            />
          </View>
          <View style={{ gap: 6 }} onLayout={at('rate')}>
            <Row wrap gap={12} style={{ alignItems: 'flex-start' }}>
              {(['rate_hour', 'rate_day'] as const).map((k) => (
                // Side by side only where the whole example fits; on phones one above the other.
                <View key={k} style={{ flexGrow: 1, flexBasis: 220 }}>
                  <Field
                    label={k === 'rate_hour' ? 'Price per hour (optional)' : 'Price per day (optional)'}
                    prefix="Rs."
                    maxLength={6}
                    value={form[k]}
                    onChangeText={(v) => {
                      set({ [k]: v.replace(/\D/g, '') });
                      fix('rate');
                    }}
                    keyboardType="number-pad"
                    placeholder={k === 'rate_hour' ? 'For example 600' : 'For example 4500'}
                  />
                </View>
              ))}
            </Row>
            {errors.rate ? <ErrorText text={errors.rate} /> : <T v="caption">Families see this as your usual price. You can name another one for each job.</T>}
          </View>
          <Group>
            <Row gap={12} style={{ paddingHorizontal: 16, minHeight: 56 }}>
              <T style={{ flex: 1 }}>Can stay overnight</T>
              <Toggle value={form.overnight} label="Can stay overnight" onChange={(v) => set({ overnight: v })} />
            </Row>
            <Row gap={12} style={{ paddingHorizontal: 16, minHeight: 56 }}>
              <T style={{ flex: 1 }}>Can live in</T>
              <Toggle value={form.live_in} label="Can live in" onChange={(v) => set({ live_in: v })} />
            </Row>
          </Group>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Banner
            tone={form.types.includes('care_worker') && !isQualified(docs, catalogue) ? 'warn' : 'info'}
            icon="school-outline"
            title={form.types.includes('care_worker') ? 'Care workers need a qualification' : 'Optional, but earns badges'}
            body={
              form.types.includes('care_worker')
                ? 'Add at least one: NVQ caregiver, SLBFE caregiver course, nursing diploma, BSc Nursing or Nursing Council registration. Take a clear photo of each certificate.'
                : 'Certificates such as first aid or a driving licence show as badges that families look for.'
            }
          />
          {qualDocs.map((d) => (
            <DocCard key={d.id} doc={d} title={catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate'} onChange={reload} />
          ))}
          <AddQualification
            uid={uid}
            options={quals}
            value={newQual}
            onChange={(v) => type(() => setNewQual(v))}
            onAdded={reload}
            onSending={(on) => {
              sending.current += on ? 1 : -1;
              // The photo has arrived (or failed with its own message): "still being sent" is no longer true.
              if (!on) setErr((e) => (e === STILL_SENDING ? null : e));
            }}
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Banner tone="info" icon="lock-closed-outline" title="Private to the review team" body="Only Lotus Link reviewers see these. Families see an “ID verified” badge, never the documents." />
          {ID_DOCS.map((kind) => {
            const existing = docs.filter((d) => d.kind === kind);
            const has = existing.some((d) => d.status !== 'rejected');
            return (
              <Card key={kind}>
                <DocTitle kind={kind} docs={existing} />
                {kind === 'police_clearance' && !has ? <T v="caption">From the Police Clearance Office (Rs. 5,000, needs a passport). Earns a badge.</T> : null}
                {existing.map((d) => (
                  <DocCard key={d.id} doc={d} onChange={reload} />
                ))}
                {!has ? (
                  <PhotoButtons
                    front={kind === 'selfie'}
                    onPicked={async (file) => {
                      await addDocument(uid, file, { kind });
                      await reload();
                    }}
                  />
                ) : null}
              </Card>
            );
          })}
          {needsRefs || refs.length ? (
            <Section title="References">
              <T v="small">Two people who have seen your work: a past employer, a ward sister or a patient’s family. We will call them.</T>
              {refs.map((r) => (
                <ReferenceCard key={r.id} r={r} onRemoved={reload} />
              ))}
              {refs.length < 3 ? <AddReference uid={uid} mine={profile?.phone} refs={refs} value={newRef} onChange={(v) => type(() => setNewRef(v))} onAdded={reload} /> : null}
            </Section>
          ) : null}
        </>
      ) : null}

      {step === 4 && provider ? (
        <>
          {!complete ? <Banner tone="warn" icon="alert-circle-outline" title="A few things are missing" body="Tap an item marked in red to add it. Then come back here and send." /> : null}
          <Group>
            {checklist.map((c) => (
              <Press
                key={c.label}
                feel="row"
                onPress={() => go(c.step)}
                accessibilityRole="button"
                accessibilityLabel={`${tr(c.label)}. ${tr(c.ok ? 'Done' : 'Missing')}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 10 }}>
                <Ionicons name={c.ok ? 'checkmark-circle' : 'alert-circle-outline'} size={22} color={c.ok ? colors.primary : colors.danger} />
                <T style={{ flex: 1 }} color={c.ok ? colors.ink : colors.danger}>
                  {c.label}
                </T>
                <T v="smallStrong" color={colors.primary}>
                  {c.ok ? 'Change' : 'Add'}
                </T>
              </Press>
            ))}
          </Group>
          <Group>
            <View style={{ padding: 16 }}>
              <KeyValue icon="briefcase-outline" k="Work" v={provider.types.map((t) => tr(typeTitle(t))).join(', ')} />
            </View>
            <View style={{ padding: 16 }}>
              <KeyValue icon="location-outline" k="Area" v={areaText(provider)} />
            </View>
            {qualDocs.length ? (
              <View style={{ padding: 16 }}>
                <KeyValue icon="school-outline" k="Qualifications" v={qualDocs.map((d) => catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate').map(tr).join(', ')} />
              </View>
            ) : null}
          </Group>
          <T v="caption">By sending, you agree that Lotus Link may check your documents with the issuer and call your references.</T>
        </>
      ) : null}
    </Screen>
  );
}

const areaText = (p: Provider) => trf('{0}, up to {1} km away', placeText([p.town], p.district), p.radius_km);

// ---------------------------------------------------------------------------
// Reading it: after it was sent, and for a carer who is approved
// ---------------------------------------------------------------------------

/** Nothing can be changed while reviewers have it. An approved carer gets an Edit on each part. */
function Summary({ a, p, onEdit }: { a: Application; p: Provider; onEdit?: (part: number) => void }) {
  const { catalogue, docs, refs } = a;
  const copy = statusCopy(p);
  const quals = docs.filter((d) => d.kind === 'qualification');
  const edit = (part: number, label: string) => (onEdit ? { action: 'Edit', actionLabel: label, onAction: () => onEdit(part) } : null);
  const facts = [
    { icon: 'location-outline' as const, k: 'Works in', v: areaText(p) },
    { icon: 'ribbon-outline' as const, k: 'Experience', v: p.years_experience ? plural(p.years_experience, 'year') : 'New' },
    { icon: 'cash-outline' as const, k: 'Usual prices', v: [p.rate_hour ? rateText(p.rate_hour, 'hour') : null, p.rate_day ? rateText(p.rate_day, 'day') : null].filter(Boolean).join('  ·  ') || 'Not given' },
    { icon: 'moon-outline' as const, k: 'Can do', v: [p.overnight ? tr('Overnight stays') : null, p.live_in ? tr('Live-in') : null].filter(Boolean).join(', ') || 'Day visits' },
    { icon: 'chatbubbles-outline' as const, k: 'Speaks', v: p.languages.map((l) => tr(labelOf(LANGUAGES, l))).join(', ') },
    { icon: 'person-outline' as const, k: 'Born', v: [p.date_of_birth ? dateText(p.date_of_birth) : null, tr(labelOf(GENDERS, p.gender))].filter(Boolean).join(', ') },
    { icon: 'id-card-outline' as const, k: 'NIC number', v: p.nic },
  ].filter((x) => x.v);

  return (
    <Screen
      footer={
        onEdit ? undefined : (
          <Button
            title={copy.help ? 'Get help' : 'Done'}
            icon={copy.help ? 'help-buoy-outline' : 'checkmark'}
            onPress={() => (copy.help ? router.push('/help') : router.canGoBack() ? router.back() : router.replace('/'))}
          />
        )
      }>
      <Stack.Screen options={{ title: tr(onEdit ? 'My carer details' : 'My application') }} />
      <Card tone={onEdit ? 'sage' : undefined}>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Ionicons name={copy.icon} size={24} color={colors.primary} />
          <View style={{ flex: 1, gap: 4 }}>
            <T v="h2" header>
              {copy.title}
            </T>
            <T v="small" color={colors.ink}>
              {copy.body}
            </T>
          </View>
        </Row>
      </Card>
      {p.review_note ? <Banner tone="grey" icon="chatbox-ellipses-outline" title="Note from the reviewer" body={p.review_note} /> : null}

      <Section title="Type of work" {...edit(0, 'Edit your type of work')}>
        <Group>
          {p.types.map((t) => (
            <Row key={t} gap={12} style={{ paddingHorizontal: 16, minHeight: 52 }}>
              <Ionicons name={`${typeInfo(t).icon}-outline` as 'home-outline'} size={22} color={colors.primary} />
              <T style={{ flex: 1 }}>{typeTitle(t)}</T>
            </Row>
          ))}
        </Group>
      </Section>

      <Section title="About you" {...edit(1, 'Edit your details, services and prices')}>
        <ServiceTags services={p.services} max={p.services.length} />
        <Group>
          {facts.map((f) => (
            <View key={f.k} style={{ padding: 16 }}>
              <KeyValue icon={f.icon} k={f.k} v={f.v} />
            </View>
          ))}
          {p.bio ? (
            <View style={{ padding: 16 }}>
              <T raw color={colors.inkSoft}>
                {p.bio}
              </T>
            </View>
          ) : null}
        </Group>
      </Section>

      <Section title="Qualifications" {...edit(2, 'Add or change qualifications')}>
        {quals.length ? (
          quals.map((d) => <DocCard key={d.id} doc={d} title={catalogue.find((q) => q.code === d.qualification_code)?.name ?? 'Certificate'} />)
        ) : (
          <T v="small">None added.</T>
        )}
      </Section>

      <Section title="ID and references" {...edit(3, 'Edit ID photos and references')}>
        {ID_DOCS.map((kind) => {
          const existing = docs.filter((d) => d.kind === kind);
          if (!existing.length) return null;
          return (
            <Card key={kind}>
              <DocTitle kind={kind} docs={existing} />
              {existing.map((d) => (
                <DocCard key={d.id} doc={d} />
              ))}
            </Card>
          );
        })}
        {refs.map((r) => (
          <ReferenceCard key={r.id} r={r} />
        ))}
      </Section>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

const DOC_STATUS = { pending: 'Waiting for review', verified: 'Verified', rejected: 'Rejected' } as const;

function DocStatus({ doc }: { doc: ProviderDocument }) {
  return <Pill text={DOC_STATUS[doc.status]} tone={doc.status === 'verified' ? 'ok' : doc.status === 'rejected' ? 'danger' : 'grey'} icon={doc.status === 'verified' ? 'checkmark' : undefined} />;
}

function DocTitle({ kind, docs }: { kind: Exclude<DocKind, 'qualification'>; docs: ProviderDocument[] }) {
  const has = docs.some((d) => d.status !== 'rejected');
  const icon = kind === 'selfie' ? 'happy-outline' : kind === 'gn_certificate' ? 'document-text-outline' : kind === 'police_clearance' ? 'shield-checkmark-outline' : 'id-card-outline';
  return (
    <Row gap={12} wrap>
      <Ionicons name={has ? 'checkmark-circle' : icon} size={24} color={has ? colors.ok : colors.inkSoft} />
      <T v="strong" style={{ flex: 1, minWidth: 140 }}>
        {DOC_LABELS[kind]}
      </T>
      {docs.length ? <DocStatus doc={docs[docs.length - 1]} /> : null}
    </Row>
  );
}

/** One uploaded photo. With a title it is a card of its own; with onChange it can be removed. */
function DocCard({ doc, title, onChange }: { doc: ProviderDocument; title?: string; onChange?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<'view' | 'remove' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function view() {
    if (url) return setUrl(null);
    setErr(null);
    setBusy('view');
    const link = await signedUrl(doc.file_path);
    setBusy(null);
    if (link) setUrl(link);
    else setErr('The photo could not be opened. Try again.');
  }

  async function remove() {
    if (!(await confirm('Remove this document?', 'The photo is deleted from your application. You can add a new one.', 'Remove', true))) return;
    setErr(null);
    setBusy('remove');
    const { error } = await supabase.from('provider_documents').delete().eq('id', doc.id);
    if (error) {
      setBusy(null);
      return setErr(errorText(error));
    }
    await supabase.storage.from('provider-docs').remove([doc.file_path]);
    onChange?.();
  }

  const body = (
    <>
      {title ? (
        <Row style={{ justifyContent: 'space-between' }} gap={12} wrap>
          <T v="strong" style={{ flex: 1, minWidth: 140 }}>
            {title}
          </T>
          <DocStatus doc={doc} />
        </Row>
      ) : null}
      {doc.institution || doc.year || doc.reference_number ? (
        <T v="small" raw>
          {[doc.institution, doc.year, doc.reference_number && trf('No. {0}', doc.reference_number)].filter(Boolean).join(' · ')}
        </T>
      ) : null}
      {doc.review_note ? <T v="small" color={colors.danger}>{doc.review_note}</T> : null}
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: 240, borderRadius: 12 }} contentFit="contain" accessibilityLabel={tr(title ?? 'Your photo')} onError={() => setErr('The photo could not be opened. Try again.')} /> : null}
      <ErrorText text={err} />
      {/* Text buttons have room around them; without this their words would not line up with the lines above. */}
      <Row style={{ marginLeft: -14 }}>
        <Button title={url ? 'Hide' : 'View'} kind="ghost" size="sm" full={false} onPress={view} loading={busy === 'view'} />
        {onChange && doc.status !== 'verified' ? (
          <Button title="Remove" kind="ghost" size="sm" full={false} accessibilityLabel={title ? `Remove ${title}` : 'Remove this photo'} onPress={remove} loading={busy === 'remove'} />
        ) : null}
      </Row>
    </>
  );
  return title ? <Card>{body}</Card> : <View style={{ gap: 6 }}>{body}</View>;
}

type Photo = NonNullable<Awaited<ReturnType<typeof pickPhoto>>>;

/** `ready` can stop the photo window from opening while something else is still missing. */
function PhotoButtons({ onPicked, front, ready, onSending }: { onPicked: (f: Photo) => Promise<void>; front?: boolean; ready?: () => boolean; onSending?: (on: boolean) => void }) {
  const [busy, setBusy] = useState<'camera' | 'library' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function go(source: 'camera' | 'library') {
    if (busy || (ready && !ready())) return;
    setErr(null);
    try {
      const f = await pickPhoto(source, front);
      if (!f) return;
      setBusy(source);
      onSending?.(true);
      try {
        await onPicked(f);
      } finally {
        onSending?.(false);
      }
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  // A selfie is taken on the spot, unless this is a computer.
  const gallery = !front || !canTakePhoto;
  return (
    <View style={{ gap: 6 }}>
      <Row gap={12}>
        {canTakePhoto ? (
          <View style={{ flex: 1 }}>
            <Button title="Take photo" icon="camera-outline" kind="soft" size="md" onPress={() => go('camera')} loading={busy === 'camera'} disabled={busy === 'library'} />
          </View>
        ) : null}
        {gallery ? (
          <View style={{ flex: 1 }}>
            <Button title={canTakePhoto ? 'Gallery' : 'Choose a photo'} icon="images-outline" kind="soft" size="md" onPress={() => go('library')} loading={busy === 'library'} disabled={busy === 'camera'} />
          </View>
        ) : null}
      </Row>
      {busy ? <T v="caption">Sending the photo. This can take a moment.</T> : null}
      <ErrorText text={err} />
    </View>
  );
}

/** Uploads a photo and adds it to the application. If the second part fails, the photo doesn't stay behind. */
async function addDocument(uid: string, photo: Photo, row: { kind: DocKind; qualification_code?: string; institution?: string | null; year?: number | null; reference_number?: string | null }) {
  const path = await uploadProviderFile(uid, photo, row.qualification_code ?? row.kind);
  const { error } = await supabase.from('provider_documents').insert({ provider_id: uid, file_path: path, ...row });
  if (!error) return;
  await supabase.storage.from('provider-docs').remove([path]);
  throw error;
}

function AddQualification({
  uid,
  options,
  value: v,
  onChange,
  onAdded,
  onSending,
}: {
  uid: string;
  options: QualificationType[];
  value: NewQualification;
  onChange: (v: NewQualification) => void;
  onAdded: () => Promise<void>;
  onSending?: (on: boolean) => void;
}) {
  const [errors, setErrors] = useState<{ year?: string; number?: string }>({});
  const q = options.find((o) => o.code === v.code);
  const thisYear = new Date().getFullYear();

  function ready() {
    const e: typeof errors = {};
    if (v.year && (Number(v.year) < 1950 || Number(v.year) > thisYear)) e.year = `Between 1950 and ${thisYear}.`;
    if (q?.needs_number && !v.number.trim()) e.number = 'Enter the number printed on the certificate.';
    setErrors(e);
    return !e.year && !e.number;
  }

  return (
    <Card tone="sunken" style={{ gap: 12 }}>
      <T v="h3" header>
        Add a qualification
      </T>
      <Group>
        {options.map((o) => {
          const on = v.code === o.code;
          return (
            <Press
              key={o.code}
              feel="row"
              onPress={() => {
                setErrors({});
                onChange({ ...v, code: on ? null : o.code });
              }}
              accessibilityRole="radio"
              {...stateProps({ checked: on })}
              accessibilityLabel={tr(o.name)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10 }}>
              <Swap on={on} off={<Ionicons name="radio-button-off" size={22} color={colors.control} />}>
                <Ionicons name="radio-button-on" size={22} color={colors.primary} />
              </Swap>
              <T v={on ? 'strong' : 'body'} style={{ flex: 1 }}>
                {o.name}
              </T>
            </Press>
          );
        })}
      </Group>
      {q ? (
        <>
          {q.code === 'other' ? null : <T v="caption">Issued by: {q.issuer}</T>}
          <Field label="Institute (optional)" value={v.institution} onChangeText={(institution) => onChange({ ...v, institution })} maxLength={100} placeholder="For example Lanka Hospitals" />
          <Row wrap gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 140 }}>
              <Field
                label="Year (optional)"
                value={v.year}
                onChangeText={(t) => {
                  onChange({ ...v, year: t.replace(/\D/g, '') });
                  setErrors((e) => ({ ...e, year: undefined }));
                }}
                keyboardType="number-pad"
                maxLength={4}
                placeholder={String(thisYear - 3)}
                error={errors.year}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 160 }}>
              <Field
                label={q.needs_number ? 'Certificate number' : 'Number (optional)'}
                value={v.number}
                onChangeText={(number) => {
                  onChange({ ...v, number });
                  setErrors((e) => ({ ...e, number: undefined }));
                }}
                maxLength={40}
                autoCapitalize="characters"
                error={errors.number}
              />
            </View>
          </Row>
          <T v="small">Now add a clear photo of the certificate. That puts it in your application.</T>
          <PhotoButtons
            ready={ready}
            onSending={onSending}
            onPicked={async (photo) => {
              await addDocument(uid, photo, {
                kind: 'qualification',
                qualification_code: q.code,
                institution: v.institution.trim() || null,
                year: v.year ? Number(v.year) : null,
                reference_number: v.number.trim() || null,
              });
              await onAdded();
              onChange(noQualification);
            }}
          />
        </>
      ) : (
        <T v="caption">Tap the certificate you have, then add a photo of it.</T>
      )}
    </Card>
  );
}

function ReferenceCard({ r, onRemoved }: { r: ProviderReference; onRemoved?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function remove() {
    if (!(await confirm('Remove this reference?', `${r.name} will be taken off your application.`, 'Remove', true))) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.from('provider_references').delete().eq('id', r.id);
    if (error) {
      setBusy(false);
      return setErr(errorText(error));
    }
    onRemoved?.();
  }

  return (
    <Card>
      <Row gap={12}>
        <Ionicons name="person-outline" size={22} color={colors.inkSoft} />
        <View style={{ flex: 1 }}>
          <T v="strong" raw>
            {r.name}
          </T>
          <T v="small" raw>
            {r.relationship}
          </T>
          <T v="small" num>
            {showPhone(r.phone)}
          </T>
        </View>
        {r.checked ? <Pill text="Checked" tone="ok" icon="checkmark" /> : null}
      </Row>
      <ErrorText text={err} />
      {onRemoved ? <Button title="Remove" kind="ghost" size="sm" full={false} accessibilityLabel={`Remove reference ${r.name}`} onPress={remove} loading={busy} /> : null}
    </Card>
  );
}

function AddReference({
  uid,
  mine,
  refs,
  value: v,
  onChange,
  onAdded,
}: {
  uid: string;
  /** My own number, which can't vouch for me. */
  mine?: string | null;
  refs: ProviderReference[];
  value: NewReference;
  onChange: (v: NewReference) => void;
  onAdded: () => Promise<void>;
}) {
  const [errors, setErrors] = useState<Partial<NewReference>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const type = (k: keyof NewReference) => (text: string) => {
    onChange({ ...v, [k]: text });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  async function add() {
    if (busy) return;
    const phone = cleanPhone(v.phone);
    const e: Partial<NewReference> = {};
    if (!v.name.trim()) e.name = 'Enter their name.';
    if (!v.relationship.trim()) e.relationship = 'Write how they know you.';
    if (!phone) e.phone = PHONE_HINT;
    else if (phone === cleanPhone(mine)) e.phone = 'This is your own number. Enter theirs.';
    else if (refs.some((r) => cleanPhone(r.phone) === phone)) e.phone = 'You already added a person with this number.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.from('provider_references').insert({ provider_id: uid, name: v.name.trim(), relationship: v.relationship.trim(), phone });
    if (!error) {
      await onAdded();
      onChange(noReference);
    } else setErr(errorText(error));
    setBusy(false);
  }

  return (
    <Card tone="sunken" style={{ gap: 12 }}>
      <T v="h3" header>
        {refs.length < 2 ? 'Add a reference' : 'Add another reference (optional)'}
      </T>
      <Field label="Name" value={v.name} onChangeText={type('name')} maxLength={80} error={errors.name} />
      <Field label="How they know you" value={v.relationship} onChangeText={type('relationship')} maxLength={120} placeholder="For example ward sister" error={errors.relationship} />
      <Field label="Phone" icon="call-outline" value={v.phone} onChangeText={type('phone')} keyboardType="phone-pad" maxLength={20} placeholder="077 123 4567" error={errors.phone} onSubmitEditing={add} />
      <ErrorText text={err} />
      <Button title="Add reference" icon="person-add-outline" kind="secondary" size="md" onPress={add} loading={busy} />
    </Card>
  );
}
