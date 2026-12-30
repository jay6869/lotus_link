import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import {
  BackNext,
  Avatar,
  Banner,
  Button,
  Card,
  Checkbox,
  ChoiceCard,
  Chips,
  EmptyState,
  ErrorState,
  ErrorText,
  Field,
  Group,
  IconButton,
  KeyValue,
  Loading,
  Row,
  Screen,
  Segmented,
  StepHeader,
  T,
  TextLink,
  Toggle,
  toggleIn,
  useReveal,
  type InputRef,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  BUDGET_UNITS,
  GENDERS,
  LANGUAGES,
  MIN_QUALIFICATION,
  MOBILITY,
  PATTERNS,
  PROVIDER_TYPES,
  SERVICES,
  START_TIMES,
  URGENCY,
  WEEKDAY_CHIPS,
  durationText,
  effectiveStatus,
  estimateTotal,
  everyText,
  firstName,
  firstVisit,
  formatLkr,
  formatWhen,
  isExactSpot,
  labelOf,
  lankaTime,
  nextDays,
  personText,
  repeatDays,
  serviceLabel,
  startOfDay,
  toLankaDays,
  typeInfo,
  whenText,
  type CareRequest,
  type ProviderType,
  type SearchProvider,
} from '@/lib/care';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useUnsaved } from '@/lib/leave-guard';
import { hasRepeatCare, useRepeatCare } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const STEPS = ['What help is needed?', 'Who is it for?', 'Where and when?', 'Anything else?'];
const HOURS = [2, 4, 6, 8, 10, 12];
type Key = 'services' | 'patient' | 'age' | 'condition' | 'hospital' | 'place' | 'time' | 'repeat' | 'budget' | 'notes' | 'consent';
type Errors = Partial<Record<Key, string>>;

/** What someone has filled in so far. Kept until the request is sent (src/lib/draft.ts). */
type Draft = {
  step: number;
  type: ProviderType;
  picked: Partial<Record<ProviderType, string[]>>;
  patientLabel: string;
  age: string;
  patientGender: string | null;
  mobility: string | null;
  condition: string;
  setting: 'home' | 'hospital';
  hospital: string;
  ward: string;
  address: string;
  place: Place;
  urgency: string;
  day: string;
  hour: number;
  pattern: string;
  hours: number;
  days: number;
  weekdays: number[] | null;
  prefGender: string;
  prefLanguage: string;
  minQual: string;
  budget: string;
  budgetUnit: string;
  notes: string;
};

type Params = { edit?: string; like?: string; type?: ProviderType; service?: string; carer?: string };

/**
 * New request, ?like=<id> to start from an earlier one, ?edit=<id> to change an open one, or ?carer=<id> to ask one carer.
 * ?type= and ?service= choose the kind of help.
 */
export default function NewRequest() {
  const { profile } = useAuth();
  const { edit, like, carer: carerId } = useLocalSearchParams<Params>();
  const from = edit ?? like;
  const { data, error, reload } = useData<{ request: CareRequest | null; carer: SearchProvider | null }>(
    async () => {
      const request = from ? (must(await supabase.from('care_requests').select('*').eq('id', from).single()) as CareRequest) : null;
      const who = carerId ?? (edit ? request?.target_provider_id : null);
      const found = who ? ((must(await supabase.rpc('search_providers', { p_id: who })) as SearchProvider[])[0] ?? null) : null;
      // Before migration 5 a carer who is set to busy never sees a request, not even one sent only to them.
      const carer = carerId && found && !found.available_now && !(await hasRepeatCare()) ? null : found;
      return { request, carer };
    },
    [from, carerId],
    { wait: !profile }
  );
  // "Start again" empties the form by starting a new one.
  const [round, setRound] = useState(0);
  if (!profile || (!data && !error)) return <Loading label={from ? 'Loading request' : undefined} />;
  if (!data) return <ErrorState message={error} onRetry={reload} />;
  if (edit && data.request && effectiveStatus(data.request) !== 'open') {
    return <ErrorState title="This request can't be changed" icon="lock-closed-outline" message="Only an open request can be edited. Post a new request instead." retryTitle="New request" onRetry={() => router.replace('/request/new')} />;
  }
  // Paused, or no longer with us. Sending it anyway would leave the family waiting for nobody.
  if (carerId && !data.carer) {
    return (
      <Screen>
        <EmptyState
          icon="person-outline"
          title="This carer can't take requests now"
          body="You can post your request to every checked carer near you instead, and choose from their offers."
          action="Ask other carers"
          onAction={() => router.replace('/request/new')}
        />
      </Screen>
    );
  }
  const key = `request.${profile.id}.${carerId ?? ''}`;
  return (
    <RequestForm
      key={`${from ?? ''}${carerId ?? ''}${round}`}
      initial={data.request ?? undefined}
      editing={!!edit}
      carer={data.carer}
      carerId={carerId ?? (edit ? data.request?.target_provider_id : null) ?? undefined}
      draftKey={from ? undefined : key}
      onStartAgain={() => {
        clearDraft(key);
        setRound((n) => n + 1);
      }}
    />
  );
}

/** A start time from an earlier request that isn't one of the choices becomes the closest one. */
const closestHour = (h: number) => START_TIMES.reduce((best, t) => (Math.abs(t.value - h) < Math.abs(best - h) ? t.value : best), START_TIMES[0].value);

function RequestForm({
  initial,
  editing,
  carer,
  carerId,
  draftKey,
  onStartAgain,
}: {
  initial?: CareRequest;
  editing: boolean;
  carer: SearchProvider | null;
  carerId?: string;
  /** Where to keep what is typed. Changes to a posted request are not kept. */
  draftKey?: string;
  onStartAgain: () => void;
}) {
  const { profile, session } = useAuth();
  const params = useLocalSearchParams<Params>();
  const repeatCare = useRepeatCare();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const patientRef = useRef<InputRef>(null);
  const ageRef = useRef<InputRef>(null);
  const hospitalRef = useRef<InputRef>(null);
  const budgetRef = useRef<InputRef>(null);

  const i = initial;
  // Picking a kind of help on Home starts there, whatever was being filled in before.
  const [d] = useState(() => {
    const kept = draftKey ? readDraft<Draft>(draftKey) : null;
    return kept && (!params.type || kept.type === params.type) ? kept : null;
  });
  const then = i ? new Date(i.start_at) : null;
  // An earlier request gives everything but the day, unless that day is still to come.
  const [keepsTime] = useState(() => !!then && (editing || then.getTime() > Date.now()));
  const [restored, setRestored] = useState(!!d);
  const [step, setStep] = useState(d?.step ?? 0);
  // A carer who was asked directly may not do every type of work.
  const [type, setType] = useState<ProviderType>(() => {
    const wanted = i?.provider_type ?? d?.type ?? params.type;
    const can = carer?.types ?? PROVIDER_TYPES.map((t) => t.value);
    return wanted && can.includes(wanted) ? wanted : can.includes('care_worker') ? 'care_worker' : (can[0] ?? 'care_worker');
  });
  // Kept for each type, so looking at another type and coming back loses nothing.
  const [picked, setPicked] = useState<Partial<Record<ProviderType, string[]>>>(() => {
    const kept = d?.picked ?? (i ? { [i.provider_type]: i.services } : {});
    // "Find someone to collect them" on a medicine request starts with that kind of help chosen.
    const wanted = SERVICES[type].some((s) => s.value === params.service) ? params.service! : null;
    return wanted && !kept[type]?.includes(wanted) ? { ...kept, [type]: [...(kept[type] ?? []), wanted] } : kept;
  });
  const services = picked[type] ?? [];
  const setServices = (v: string[]) => setPicked((cur) => ({ ...cur, [type]: v }));
  const [patientLabel, setPatientLabel] = useState(i?.patient_label ?? d?.patientLabel ?? '');
  const [age, setAge] = useState(i?.patient_age != null ? String(i.patient_age) : (d?.age ?? ''));
  const [patientGender, setPatientGender] = useState<string | null>(i?.patient_gender ?? d?.patientGender ?? null);
  const [mobility, setMobility] = useState<string | null>(i?.mobility ?? d?.mobility ?? null);
  const [condition, setCondition] = useState(i?.condition ?? d?.condition ?? '');
  const [setting, setSetting] = useState<'home' | 'hospital'>(i?.setting ?? d?.setting ?? (type === 'attendant' ? 'hospital' : 'home'));
  const [hospital, setHospital] = useState(i?.hospital_name ?? d?.hospital ?? '');
  const [ward, setWard] = useState(i?.ward ?? d?.ward ?? '');
  const [address, setAddress] = useState(i?.address_line ?? d?.address ?? '');
  const [place, setPlace] = useState<Place>(i ? { district: i.district, lat: i.lat, lng: i.lng, pinned: isExactSpot(i.lat, i.lng) } : (d?.place ?? { district: '', lat: null, lng: null }));
  // "Today" starts in three hours. Late in the evening that is already tomorrow.
  const [late] = useState(() => startOfDay(new Date(Date.now() + 3 * 60 * 60 * 1000)) > startOfDay(new Date()));
  const [urgency, setUrgency] = useState(editing && i ? i.urgency : d && !(late && d.urgency === 'today') ? d.urgency : 'scheduled');
  const [day, setDay] = useState(() => {
    if (then && keepsTime) return startOfDay(then).toISOString();
    // A day that has passed since the form was left makes no sense any more.
    return d && new Date(d.day) >= startOfDay(new Date()) ? d.day : nextDays()[1].value;
  });
  const [hour, setHour] = useState(then ? (editing ? then.getHours() : closestHour(then.getHours())) : (d?.hour ?? 8));
  const [pattern, setPattern] = useState(i?.pattern ?? d?.pattern ?? 'one_visit');
  const [hours, setHours] = useState(i?.hours_per_day ?? d?.hours ?? 4);
  const [days, setDays] = useState(i?.days ?? d?.days ?? 1);
  /** Weekly visits on these days, or null for one booking. */
  const [weekdays, setWeekdays] = useState<number[] | null>(i ? repeatDays(i) : (d?.weekdays ?? null));
  const [prefGender, setPrefGender] = useState(i?.pref_gender ?? d?.prefGender ?? '');
  const [prefLanguage, setPrefLanguage] = useState(i?.pref_language ?? d?.prefLanguage ?? '');
  const [minQual, setMinQual] = useState(i?.min_qualification ?? d?.minQual ?? 'any');
  const [budget, setBudget] = useState(i?.budget_amount != null ? String(i.budget_amount) : (d?.budget ?? ''));
  const [budgetUnit, setBudgetUnit] = useState(i?.budget_unit ?? d?.budgetUnit ?? 'day');
  const [notes, setNotes] = useState(i?.notes ?? d?.notes ?? '');
  // Agreed when the request was first posted.
  const [consent, setConsent] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [err, setErr] = useState<string | null>(null);

  // Going back by accident, or refreshing the page, must not lose what was typed.
  const now: Draft = { step, type, picked, patientLabel, age, patientGender, mobility, condition, setting, hospital, ward, address, place, urgency, day, hour, pattern, hours, days, weekdays, prefGender, prefLanguage, minQual, budget, budgetUnit, notes };
  const text = JSON.stringify(now);
  const [untouched] = useState(text);
  const changed = text !== untouched && !sent;
  useEffect(() => {
    if (!draftKey || !changed) return;
    const t = setTimeout(() => saveDraft(draftKey, JSON.parse(text)), 250);
    return () => clearTimeout(t);
  }, [draftKey, changed, text]);
  useUnsaved(changed && !draftKey);

  // Back (in the header, on the phone, or in the browser) goes one step back, not out of the form.
  const letGo = usePreventRemove(step > 0 && !sent && !!session, () => go(step - 1));

  const direct = !!carerId;
  const carerName = carer ? firstName(carer.full_name) : 'carer';
  // The type of help is fixed once posted: carers offered on that type.
  const types = editing ? PROVIDER_TYPES.filter((t) => t.value === type) : carer ? PROVIDER_TYPES.filter((t) => carer.types.includes(t.value)) : PROVIDER_TYPES;
  const offered = carer ? SERVICES[type].filter((s) => carer.services.includes(s.value)) : SERVICES[type];
  const serviceOptions = offered.length ? offered : SERVICES[type];

  // Only single visits and single nights repeat.
  const canRepeat = repeatCare && urgency === 'scheduled' && (pattern === 'one_visit' || pattern === 'overnight');
  const weekly = canRepeat ? weekdays : null;

  const urgencies = URGENCY.filter((u) => u.value !== 'today' || !late || urgency === 'today');

  function startAt(): Date {
    // Weekly visits begin on the first chosen day.
    if (weekly?.length && !(editing && initial && repeatDays(initial)?.join() === weekly.join() && new Date(initial.start_at).getHours() === hour)) return firstVisit(weekly, hour)!;
    // An urgent request keeps its original start time, unless that has passed or the urgency changes.
    if (editing && initial && urgency === initial.urgency && urgency !== 'scheduled' && new Date(initial.start_at) > new Date()) return new Date(initial.start_at);
    if (urgency === 'asap') return new Date(Date.now() + 60 * 60 * 1000);
    if (urgency === 'today') return new Date(Date.now() + 3 * 60 * 60 * 1000);
    const d = new Date(day);
    d.setHours(hour, 0, 0, 0);
    return d;
  }

  /** Same rules as before, now reported per field, in screen order. */
  function check(s: number): Errors {
    const e: Errors = {};
    if (s === 0 && services.length === 0) e.services = 'Pick at least one kind of help.';
    if (s === 1 && type !== 'helper' && !patientLabel.trim()) e.patient = 'Add a first name or nickname, for example "Amma".';
    if (s === 1 && age && Number(age) > 120) e.age = 'Check the age. It needs to be between 0 and 120.';
    if (s === 1 && contactProblem(condition)) e.condition = CONTACT_MESSAGE;
    if (s === 2) {
      if (setting === 'hospital' && !hospital.trim()) e.hospital = 'Enter the hospital name.';
      else if (setting === 'hospital' && contactProblem(hospital)) e.hospital = CONTACT_MESSAGE;
      if (!place.district || place.lat == null) e.place = 'Choose the district or share your location.';
      if (weekly && !weekly.length) e.repeat = 'Pick at least one day.';
      else if (urgency === 'scheduled' && startAt() < new Date()) e.time = 'That time has passed. Pick a later time.';
    }
    if (s === 3 && budget && Number(budget) < 100) e.budget = 'Enter the full amount in rupees, for example 3500, or leave it empty.';
    if (s === 3 && contactProblem(notes)) e.notes = CONTACT_MESSAGE;
    if (s === 3 && !consent) e.consent = 'Tick the box to share these details with carers who match.';
    return e;
  }

  /** Shows the problems and takes the person to the first one. */
  function passes(s: number) {
    const e = check(s);
    setErrors(e);
    const first = (Object.keys(e) as Key[])[0];
    if (!first) return true;
    reveal(first);
    if (first === 'patient') patientRef.current?.focus();
    if (first === 'age') ageRef.current?.focus();
    if (first === 'hospital') hospitalRef.current?.focus();
    if (first === 'budget') budgetRef.current?.focus();
    return false;
  }

  const movedAt = useRef(0);
  function go(to: number) {
    movedAt.current = Date.now();
    setErrors({});
    setErr(null);
    setRestored(false);
    setStep(to);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function next() {
    // The second tap of a double tap would land on the new step and show its errors.
    if (Date.now() - movedAt.current < 500) return;
    if (passes(step)) go(step + 1);
  }

  // Clear a field's message as soon as it is fixed.
  const fix = (k: Key) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  /** Leaves the form for good: it was sent. */
  function leave(to: () => void) {
    if (draftKey) clearDraft(draftKey);
    setSent(true);
    letGo();
    to();
  }

  const sending = useRef(false);
  async function submit() {
    if (sending.current || Date.now() - movedAt.current < 500) return;
    // An earlier step can have run out of time while the form was open.
    for (const s of [0, 1, 2]) {
      if (!Object.keys(check(s)).length) continue;
      go(s);
      setErrors(check(s));
      return;
    }
    if (!passes(3)) return;
    const start = startAt();
    setErr(null);
    setBusy(true);
    sending.current = true;
    const fields = {
      services,
      patient_label: patientLabel.trim(),
      patient_age: age ? Number(age) : null,
      patient_gender: patientGender,
      mobility,
      condition: condition.trim(),
      setting,
      hospital_name: setting === 'hospital' ? hospital.trim() : null,
      ward: setting === 'hospital' ? ward.trim() || null : null,
      address_line: address.trim() || null,
      district: place.district,
      lat: place.lat,
      lng: place.lng,
      urgency,
      start_at: start.toISOString(),
      pattern,
      hours_per_day: pattern === 'daily_hours' || pattern === 'one_visit' ? hours : null,
      days: weekly ? 1 : days,
      pref_gender: direct ? null : prefGender || null,
      pref_language: direct ? null : prefLanguage || null,
      min_qualification: type === 'helper' || direct ? 'any' : minQual,
      budget_amount: budget ? Number(budget) : null,
      budget_unit: budget ? budgetUnit : null,
      notes: notes.trim(),
      ...(repeatCare ? { repeat_weekdays: weekly ? toLankaDays(weekly, start) : null } : {}),
    };
    try {
      if (editing && initial) {
        // An offer is a number for each hour or day: another unit would turn 3,500 a day into 3,500 an hour.
        if ((initial.budget_unit ?? 'day') !== (fields.budget_unit ?? 'day')) {
          const offers = must(await supabase.from('request_responses').select('id').eq('request_id', initial.id).eq('status', 'interested')) as { id: string }[];
          if (offers.length) return setErr('Carers already offered a price for this. To pay another way, for example by the hour, cancel this request and post a new one.');
        }
        must(await supabase.from('care_requests').update(fields).eq('id', initial.id));
        leave(() => (router.canGoBack() ? router.back() : router.replace(`/request/${initial.id}`)));
        return;
      }
      const data = must(
        await supabase
          .from('care_requests')
          .insert({ ...fields, seeker_id: profile!.id, provider_type: type, consent_health_data: consent, target_provider_id: carerId ?? null })
          .select('id')
          .single()
      ) as { id: string };
      leave(() => router.replace(`/request/${data.id}`));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // Someone abroad picks times on their own clock, so say what the carer will read.
  const there = urgency === 'scheduled' && (!weekly || weekly.length) ? lankaTime(startAt()) : null;
  const shape = { pattern, hours_per_day: pattern === 'daily_hours' || pattern === 'one_visit' ? hours : null, days: weekly ? 1 : days };
  const lasts = weekly?.length ? `${everyText(weekly)} · ${pattern === 'overnight' ? 'Overnight' : `${hours} h`}` : durationText(shape);
  const total = estimateTotal(budget ? Number(budget) : null, budgetUnit, shape);
  const last = step === STEPS.length - 1;
  const submitTitle = editing ? 'Save changes' : direct ? `Send to ${carerName}` : urgency === 'asap' ? 'Send urgent alert' : 'Post request';

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <BackNext back={step > 0 ? <Button title="Back" kind="secondary" onPress={() => go(step - 1)} accessibilityLabel={`Back to step ${step}`} /> : null}>
            {last ? (
              <Button title={submitTitle} icon={editing ? 'checkmark' : 'paper-plane-outline'} onPress={submit} loading={busy} />
            ) : (
              <Button title="Next" icon="arrow-forward" onPress={next} accessibilityLabel={`Next, step ${step + 2} of ${STEPS.length}`} />
            )}
          </BackNext>
        </>
      }>
      {editing ? <Stack.Screen options={{ title: tr('Edit request') }} /> : null}
      <StepHeader step={step} total={STEPS.length} title={STEPS[step]} />

      {restored ? (
        <Row gap={12} wrap style={{ justifyContent: 'space-between', marginTop: -8 }}>
          <T v="small" style={{ flexShrink: 1 }}>
            We kept what you filled in earlier.
          </T>
          <TextLink title="Start again" accessibilityLabel="Start again with an empty form" onPress={onStartAgain} />
        </Row>
      ) : null}

      {carer ? (
        <Card tone="sage">
          <Row gap={12}>
            <Avatar name={carer.full_name} url={carer.avatar_url} size={44} verified={carer.badges.includes('ID verified')} />
            <View style={{ flex: 1 }}>
              <T v="strong">Request to {carer.full_name}</T>
              <T v="small">
                {editing ? `${carerName} sees your changes.` : `Only ${carerName} gets this request. If they say no, you can post it to everyone.`}
              </T>
            </View>
          </Row>
        </Card>
      ) : null}

      {step === 0 ? (
        <>
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={tr('Type of help')}>
            <T v="label">Type of help</T>
            {types.map((t) => (
              <ChoiceCard
                key={t.value}
                icon={`${t.icon}-outline` as typeof t.icon}
                title={t.title}
                body={t.blurb}
                selected={type === t.value}
                onPress={() => {
                  if (t.value === type) return;
                  setType(t.value);
                  setErrors({});
                  if (t.value === 'helper') setSetting('home');
                  if (t.value === 'attendant') setSetting('hospital');
                }}
              />
            ))}
          </View>
          <View onLayout={at('services')}>
            <Chips
              label="Help with (pick all that apply)"
              options={serviceOptions}
              value={services}
              onChange={(v) => {
                setServices(toggleIn(services, v));
                fix('services');
              }}
              error={errors.services}
            />
          </View>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Banner
            tone="info"
            icon="lock-closed-outline"
            title="Kept private until you book"
            body="Carers see age, mobility and the condition so they know if they can help. The name and address are shown only to the carer you choose."
          />
          <View onLayout={at('patient')}>
            <Field
              ref={patientRef}
              label={type === 'helper' ? 'Who is it for? (optional)' : 'First name or nickname'}
              value={patientLabel}
              onChangeText={(v) => {
                setPatientLabel(v);
                fix('patient');
              }}
              placeholder="For example Amma or Mr. P"
              icon="person-outline"
              maxLength={60}
              error={errors.patient}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => ageRef.current?.focus()}
            />
          </View>
          <View onLayout={at('age')}>
            <Field
              ref={ageRef}
              label="Age (optional)"
              value={age}
              onChangeText={(v) => {
                setAge(v.replace(/\D/g, ''));
                fix('age');
              }}
              keyboardType="number-pad"
              maxLength={3}
              error={errors.age}
              onSubmitEditing={next}
            />
          </View>
          <Chips label="Gender (optional)" options={GENDERS} value={patientGender} onChange={setPatientGender} />
          {type !== 'helper' ? (
            <>
              <Chips
                label="How do they move?"
                options={MOBILITY.map((m) => ({ ...m, icon: m.value === 'independent' ? ('walk-outline' as const) : m.value === 'needs_help' ? ('accessibility-outline' as const) : ('bed-outline' as const) }))}
                value={mobility}
                onChange={setMobility}
              />
              <View onLayout={at('condition')}>
                <Field
                  label="Condition, in plain words (optional)"
                  value={condition}
                  onChangeText={(v) => {
                    setCondition(v);
                    fix('condition');
                  }}
                  multiline
                  maxLength={600}
                  error={errors.condition ?? contactProblem(condition)}
                  placeholder="For example: recovering from hip surgery, diabetic, needs help to walk"
                />
              </View>
            </>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          {type !== 'helper' ? (
            <Segmented
              label="Where is the care?"
              options={[
                { value: 'home', label: 'At home' },
                { value: 'hospital', label: 'At a hospital' },
              ]}
              value={setting}
              onChange={setSetting}
            />
          ) : null}
          {setting === 'hospital' ? (
            <>
              <View onLayout={at('hospital')}>
                <Field
                  ref={hospitalRef}
                  label="Hospital"
                  icon="business-outline"
                  value={hospital}
                  onChangeText={(v) => {
                    setHospital(v);
                    fix('hospital');
                  }}
                  placeholder="For example National Hospital Colombo"
                  maxLength={120}
                  error={errors.hospital}
                />
              </View>
              <Field label="Ward and bed (optional)" value={ward} onChangeText={setWard} maxLength={80} hint="Shared only with the carer you choose." />
            </>
          ) : (
            <Field
              label="Address and landmark (optional)"
              icon="home-outline"
              value={address}
              onChangeText={setAddress}
              multiline
              maxLength={300}
              placeholder="House number and road, and a landmark, for example opposite the temple"
              hint="Shared only with the carer you choose."
            />
          )}
          <View onLayout={at('place')}>
            <LocationPicker
              kind={setting}
              label={setting === 'hospital' ? 'Which district is the hospital in?' : 'Where is the home?'}
              value={place}
              onChange={(p) => {
                setPlace(p);
                fix('place');
              }}
              error={errors.place}
            />
          </View>
          <View onLayout={at('time')} style={{ gap: 16 }}>
            <Chips
              label="When should they start?"
              options={urgencies.map((u) => ({ ...u, icon: u.value === 'asap' ? ('flash-outline' as const) : undefined }))}
              value={urgency}
              onChange={(v) => {
                setUrgency(v);
                fix('time');
              }}
            />
            {urgency === 'scheduled' ? (
              <>
                {weekly ? null : (
                  <Chips
                    label="Day"
                    scroll
                    options={nextDays()}
                    value={day}
                    onChange={(v) => {
                      setDay(v);
                      fix('time');
                    }}
                  />
                )}
                <Chips
                  label="Start time"
                  scroll
                  options={START_TIMES}
                  value={hour}
                  onChange={(v) => {
                    setHour(v);
                    fix('time');
                  }}
                  error={errors.time}
                />
                {there ? <Banner tone="info" icon="globe-outline" title={trf('In Sri Lanka that is {0}', there)} body="You are on another time zone. The carer sees the Sri Lanka time." /> : null}
              </>
            ) : null}
          </View>
          <Chips label="How long?" options={PATTERNS} value={pattern} onChange={setPattern} />
          {pattern === 'daily_hours' || pattern === 'one_visit' ? (
            <Chips label={pattern === 'one_visit' ? 'Hours' : 'Hours each day'} options={HOURS.map((h) => ({ value: h, label: `${h} hours` }))} value={hours} onChange={setHours} />
          ) : null}
          {pattern !== 'one_visit' && !weekly ? <Stepper label={pattern === 'overnight' ? 'Nights' : 'Days'} value={days} onChange={setDays} /> : null}
          {canRepeat ? (
            <View onLayout={at('repeat')}>
              <Group>
                <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="h3">Repeat every week</T>
                    <T v="small">The same carer comes on the days you pick, until one of you stops it.</T>
                  </View>
                  <Toggle value={!!weekly} label="Repeat every week" onChange={(v) => setWeekdays(v ? [new Date(day).getDay()] : null)} />
                </Row>
                {weekly ? (
                  <View style={{ padding: 16, gap: 12 }}>
                    <Chips
                      label="On these days"
                      options={WEEKDAY_CHIPS}
                      value={weekly}
                      onChange={(d) => {
                        setWeekdays(toggleIn(weekly, d));
                        fix('repeat');
                      }}
                      error={errors.repeat}
                    />
                    {weekly.length ? <T v="small">{trf('First visit: {0}', whenText(startAt().toISOString()))}</T> : null}
                  </View>
                ) : null}
              </Group>
            </View>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          {!direct ? (
            <>
              <Chips label="Carer's gender" options={[{ value: '', label: 'No preference' }, ...GENDERS]} value={prefGender} onChange={setPrefGender} />
              <Chips label="Speaks" options={[{ value: '', label: 'Any' }, ...LANGUAGES]} value={prefLanguage} onChange={setPrefLanguage} />
              {type !== 'helper' ? <Chips label="Minimum qualification" options={MIN_QUALIFICATION} value={minQual} onChange={setMinQual} /> : null}
            </>
          ) : null}
          <View style={{ gap: 10 }} onLayout={at('budget')}>
            <Field
              ref={budgetRef}
              label="Your budget (optional)"
              prefix="Rs."
              value={budget}
              onChangeText={(v) => {
                setBudget(v.replace(/\D/g, ''));
                fix('budget');
              }}
              keyboardType="number-pad"
              maxLength={7}
              placeholder="Leave empty to ask for offers"
              error={errors.budget}
            />
            <Segmented label="Budget is" options={BUDGET_UNITS} value={budgetUnit} onChange={setBudgetUnit} />
            <T v="caption">Typical in Colombo: care worker Rs. 3,500 to 5,000 a day, nurse Rs. 6,000 to 9,000, helper Rs. 350 to 500 an hour.</T>
          </View>
          <View onLayout={at('notes')}>
            <Field
              label="Anything else carers should know (optional)"
              value={notes}
              onChangeText={(v) => {
                setNotes(v);
                fix('notes');
              }}
              multiline
              maxLength={600}
              placeholder="For example: we have a dog, halal food, no stairs"
              error={errors.notes ?? contactProblem(notes)}
            />
          </View>

          <View style={{ gap: 8 }}>
            <T v="h2" header>
              {editing ? 'Check your changes' : 'Check before you send'}
            </T>
            <Group>
              {[
                { icon: typeInfo(type).icon, k: 'Help', v: `${tr(typeInfo(type).title)}: ${services.map((x) => tr(serviceLabel(x))).join(', ')}` },
                { icon: 'person-outline' as const, k: 'For', v: personText({ name: patientLabel.trim(), age, mobility }) },
                { icon: 'location-outline' as const, k: 'Where', v: setting === 'hospital' ? `${hospital.trim()}, ${tr(place.district)}` : place.district },
                { icon: 'calendar-outline' as const, k: 'Starts', v: urgency === 'scheduled' ? `${formatWhen(startAt().toISOString())}${there ? ` (${trf('in Sri Lanka: {0}', there)})` : ''}` : labelOf(URGENCY, urgency) },
                { icon: 'time-outline' as const, k: 'How long', v: lasts },
                ...(total ? [{ icon: 'cash-outline' as const, k: 'Estimated total', v: weekly ? `${formatLkr(total)} a visit, paid to the carer directly` : `${formatLkr(total)}, paid to the carer directly` }] : []),
              ]
                .filter((x) => x.v)
                .map((x) => (
                  <View key={x.k} style={{ padding: 16 }}>
                    <KeyValue icon={x.icon} k={x.k} v={x.v} />
                  </View>
                ))}
            </Group>
          </View>

          {!editing ? (
            <View onLayout={at('consent')}>
              <Checkbox
                checked={consent}
                onChange={(v) => {
                  setConsent(v);
                  if (v) fix('consent');
                }}
                label="I agree to share these care details with verified carers who match, so they can decide whether to help."
                error={errors.consent}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }} gap={12}>
      <T v="label">{label}</T>
      <Row gap={12}>
        <IconButton name="remove" label={`Fewer ${label.toLowerCase()}`} onPress={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} bg={colors.surface} size={44} repeats />
        <T v="h2" num style={{ minWidth: 32, textAlign: 'center' }} accessibilityLabel={`${value} ${label.toLowerCase()}`}>
          {value}
        </T>
        <IconButton name="add" label={`More ${label.toLowerCase()}`} onPress={() => onChange(Math.min(90, value + 1))} disabled={value >= 90} bg={colors.surface} size={44} repeats />
      </Row>
    </Row>
  );
}
