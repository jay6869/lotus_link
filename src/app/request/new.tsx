import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import {
  Avatar,
  Banner,
  Button,
  Card,
  Checkbox,
  ChoiceCard,
  Chips,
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
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useRepeatCare } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const STEPS = ['What help is needed?', 'Who is it for?', 'Where and when?', 'Anything else?'];
const HOURS = [2, 4, 6, 8, 10, 12];
type Key = 'services' | 'patient' | 'condition' | 'hospital' | 'place' | 'time' | 'repeat' | 'notes' | 'consent';
type Errors = Partial<Record<Key, string>>;

/** New request, ?like=<id> to start from an earlier one, or ?edit=<id> to change an open one. */
export default function NewRequest() {
  const { edit, like } = useLocalSearchParams<{ edit?: string; like?: string }>();
  const from = edit ?? like;
  const { data, error, reload } = useData<CareRequest | null>(
    async () => (from ? (must(await supabase.from('care_requests').select('*').eq('id', from).single()) as CareRequest) : null),
    [from]
  );
  if (!from) return <RequestForm />;
  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading request" />;
  if (!edit) return <RequestForm initial={data} />;
  if (effectiveStatus(data) !== 'open') {
    return <ErrorState title="This request can't be changed" message="Only an open request can be edited. Post a new request instead." />;
  }
  return <RequestForm initial={data} editing />;
}

function RequestForm({ initial, editing = false }: { initial?: CareRequest; editing?: boolean }) {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ type?: ProviderType; carer?: string }>();
  const carerId = params.carer ?? (editing ? initial?.target_provider_id : null) ?? undefined;
  const repeatCare = useRepeatCare();
  const { data: carer } = useData<SearchProvider | null>(
    async () => (carerId ? ((must(await supabase.rpc('search_providers', { p_id: carerId })) as SearchProvider[])[0] ?? null) : null),
    [carerId]
  );
  const { scrollRef, at, reveal } = useReveal<Key>();
  const patientRef = useRef<InputRef>(null);
  const hospitalRef = useRef<InputRef>(null);

  const i = initial;
  const then = i ? new Date(i.start_at) : null;
  // An earlier request gives everything but the day, unless that day is still to come.
  const [keepsTime] = useState(() => !!then && (editing || then.getTime() > Date.now()));
  const [step, setStep] = useState(0);
  const [type, setType] = useState<ProviderType>(i?.provider_type ?? params.type ?? 'care_worker');
  const [services, setServices] = useState<string[]>(i?.services ?? []);
  const [patientLabel, setPatientLabel] = useState(i?.patient_label ?? '');
  const [age, setAge] = useState(i?.patient_age != null ? String(i.patient_age) : '');
  const [patientGender, setPatientGender] = useState<string | null>(i?.patient_gender ?? null);
  const [mobility, setMobility] = useState<string | null>(i?.mobility ?? null);
  const [condition, setCondition] = useState(i?.condition ?? '');
  const [setting, setSetting] = useState<'home' | 'hospital'>(i?.setting ?? (params.type === 'attendant' ? 'hospital' : 'home'));
  const [hospital, setHospital] = useState(i?.hospital_name ?? '');
  const [ward, setWard] = useState(i?.ward ?? '');
  const [address, setAddress] = useState(i?.address_line ?? '');
  const [place, setPlace] = useState<Place>(i ? { district: i.district, lat: i.lat, lng: i.lng, pinned: isExactSpot(i.lat, i.lng) } : { district: '', lat: null, lng: null });
  const [urgency, setUrgency] = useState(editing && i ? i.urgency : 'scheduled');
  const [day, setDay] = useState(then && keepsTime ? startOfDay(then).toISOString() : nextDays()[1].value);
  const [hour, setHour] = useState(then ? then.getHours() : 8);
  const [pattern, setPattern] = useState(i?.pattern ?? 'one_visit');
  const [hours, setHours] = useState(i?.hours_per_day ?? 4);
  const [days, setDays] = useState(i?.days ?? 1);
  /** Weekly visits on these days, or null for one booking. */
  const [weekdays, setWeekdays] = useState<number[] | null>(i ? repeatDays(i) : null);
  const [prefGender, setPrefGender] = useState(i?.pref_gender ?? '');
  const [prefLanguage, setPrefLanguage] = useState(i?.pref_language ?? '');
  const [minQual, setMinQual] = useState(i?.min_qualification ?? 'any');
  const [budget, setBudget] = useState(i?.budget_amount != null ? String(i.budget_amount) : '');
  const [budgetUnit, setBudgetUnit] = useState(i?.budget_unit ?? 'day');
  const [notes, setNotes] = useState(i?.notes ?? '');
  // Agreed when the request was first posted.
  const [consent, setConsent] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [err, setErr] = useState<string | null>(null);

  const direct = !!carerId;
  const carerName = carer ? firstName(carer.full_name) : 'carer';
  // The type of help is fixed once posted: carers offered on that type.
  const types = editing ? PROVIDER_TYPES.filter((t) => t.value === type) : carer ? PROVIDER_TYPES.filter((t) => carer.types.includes(t.value)) : PROVIDER_TYPES;
  const offered = carer ? SERVICES[type].filter((s) => carer.services.includes(s.value)) : SERVICES[type];
  const serviceOptions = offered.length ? offered : SERVICES[type];

  // Only single visits and single nights repeat.
  const canRepeat = repeatCare && urgency === 'scheduled' && (pattern === 'one_visit' || pattern === 'overnight');
  const weekly = canRepeat ? weekdays : null;

  function startAt(): Date {
    // Weekly visits begin on the first chosen day.
    if (weekly?.length && !(editing && initial && repeatDays(initial)?.join() === weekly.join() && new Date(initial.start_at).getHours() === hour)) return firstVisit(weekly, hour)!;
    // An urgent request keeps its original start time unless the urgency changes.
    if (editing && initial && urgency === initial.urgency && urgency !== 'scheduled') return new Date(initial.start_at);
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
    if (s === 1 && contactProblem(condition)) e.condition = CONTACT_MESSAGE;
    if (s === 2) {
      if (setting === 'hospital' && !hospital.trim()) e.hospital = 'Enter the hospital name.';
      else if (setting === 'hospital' && contactProblem(hospital)) e.hospital = CONTACT_MESSAGE;
      if (!place.district || place.lat == null) e.place = 'Choose the district or share your location.';
      if (weekly && !weekly.length) e.repeat = 'Pick at least one day.';
      else if (urgency === 'scheduled' && startAt() < new Date()) e.time = 'That time has passed. Pick a later time.';
    }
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
    if (first === 'hospital') hospitalRef.current?.focus();
    return false;
  }

  function go(to: number) {
    setErrors({});
    setErr(null);
    setStep(to);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  // Clear a field's message as soon as it is fixed.
  const fix = (k: Key) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  async function submit() {
    if (!passes(3)) return;
    const start = startAt();
    setErr(null);
    setBusy(true);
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
        must(await supabase.from('care_requests').update(fields).eq('id', initial.id));
        if (router.canGoBack()) router.back();
        else router.replace(`/request/${initial.id}`);
        return;
      }
      const data = must(
        await supabase
          .from('care_requests')
          .insert({ ...fields, seeker_id: profile!.id, provider_type: type, consent_health_data: consent, target_provider_id: carerId ?? null })
          .select('id')
          .single()
      ) as { id: string };
      router.replace(`/request/${data.id}`);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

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
          <Row gap={12}>
            {step > 0 ? (
              <View style={{ flex: 1 }}>
                <Button title="Back" kind="secondary" onPress={() => go(step - 1)} accessibilityLabel={`Back to step ${step}`} />
              </View>
            ) : null}
            <View style={{ flex: 2 }}>
              {last ? (
                <Button title={submitTitle} icon={editing ? 'checkmark' : 'paper-plane-outline'} onPress={submit} loading={busy} />
              ) : (
                <Button title="Next" icon="arrow-forward" onPress={() => passes(step) && go(step + 1)} accessibilityLabel={`Next, step ${step + 2} of ${STEPS.length}`} />
              )}
            </View>
          </Row>
        </>
      }>
      {editing ? <Stack.Screen options={{ title: tr('Edit request') }} /> : null}
      <StepHeader step={step} total={STEPS.length} title={STEPS[step]} />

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
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="Type of help">
            <T v="label">Type of help</T>
            {types.map((t) => (
              <ChoiceCard
                key={t.value}
                icon={`${t.icon}-outline` as typeof t.icon}
                title={t.title}
                body={t.blurb}
                selected={type === t.value}
                onPress={() => {
                  setType(t.value);
                  setServices([]);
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
              error={errors.patient}
              returnKeyType="next"
            />
          </View>
          <View style={{ maxWidth: 160 }}>
            <Field label="Age (optional)" value={age} onChangeText={(v) => setAge(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} />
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
                  error={errors.hospital}
                />
              </View>
              <Field label="Ward and bed (optional)" value={ward} onChangeText={setWard} hint="Shared only with the carer you choose." />
            </>
          ) : (
            <Field
              label="Address and landmark (optional)"
              icon="home-outline"
              value={address}
              onChangeText={setAddress}
              multiline
              placeholder="House number and road, and a landmark, for example opposite the temple"
              hint="Shared only with the carer you choose."
            />
          )}
          <View onLayout={at('place')}>
            <LocationPicker
              map
              label={setting === 'hospital' ? 'Area' : 'Where is the home?'}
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
              options={URGENCY.map((u) => ({ ...u, icon: u.value === 'asap' ? ('flash-outline' as const) : undefined }))}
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
          <View style={{ gap: 10 }}>
            <Field label="Your budget (optional)" prefix="Rs." value={budget} onChangeText={(v) => setBudget(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={7} placeholder="Leave empty to ask for offers" />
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
                { icon: typeInfo(type).icon, k: 'Help', v: `${typeInfo(type).title}: ${services.map(serviceLabel).join(', ')}` },
                { icon: 'person-outline' as const, k: 'For', v: personText({ name: patientLabel.trim(), age, mobility }) },
                { icon: 'location-outline' as const, k: 'Where', v: setting === 'hospital' ? `${hospital.trim()}, ${place.district}` : place.district },
                { icon: 'calendar-outline' as const, k: 'Starts', v: urgency === 'scheduled' ? formatWhen(startAt().toISOString()) : labelOf(URGENCY, urgency) },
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
        <IconButton name="remove" label={`Fewer ${label.toLowerCase()}`} onPress={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} bg={colors.surface} size={44} />
        <T v="h2" num style={{ minWidth: 32, textAlign: 'center' }} accessibilityLabel={`${value} ${label.toLowerCase()}`}>
          {value}
        </T>
        <IconButton name="add" label={`More ${label.toLowerCase()}`} onPress={() => onChange(Math.min(90, value + 1))} disabled={value >= 90} bg={colors.surface} size={44} />
      </Row>
    </Row>
  );
}
