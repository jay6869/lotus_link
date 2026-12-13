import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Avatar, Banner, Button, Card, ChoiceCard, Chips, ErrorText, Field, KeyValue, Progress, Row, Screen, Segmented, T, Toggle, toggleIn } from '@/components/ui';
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
  SERVICE_ICONS,
  START_TIMES,
  URGENCY,
  durationText,
  estimateTotal,
  formatLkr,
  formatWhen,
  labelOf,
  nextDays,
  serviceLabel,
  typeInfo,
  type ProviderType,
  type SearchProvider,
} from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

const STEPS = ['What help', 'Who it is for', 'Where and when', 'Preferences'];
const HOURS = [2, 4, 6, 8, 10, 12];

export default function NewRequest() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ type?: ProviderType; carer?: string }>();
  const { data: carer } = useData<SearchProvider | null>(
    async () => (params.carer ? ((must(await supabase.rpc('search_providers', { p_id: params.carer })) as SearchProvider[])[0] ?? null) : null),
    [params.carer]
  );

  const [step, setStep] = useState(0);
  const [type, setType] = useState<ProviderType>(params.type ?? 'care_worker');
  const [services, setServices] = useState<string[]>([]);
  const [patientLabel, setPatientLabel] = useState('');
  const [age, setAge] = useState('');
  const [patientGender, setPatientGender] = useState<string | null>(null);
  const [mobility, setMobility] = useState<string | null>(null);
  const [condition, setCondition] = useState('');
  const [setting, setSetting] = useState<'home' | 'hospital'>(params.type === 'attendant' ? 'hospital' : 'home');
  const [hospital, setHospital] = useState('');
  const [ward, setWard] = useState('');
  const [address, setAddress] = useState('');
  const [place, setPlace] = useState<Place>({ district: '', lat: null, lng: null });
  const [urgency, setUrgency] = useState('scheduled');
  const [day, setDay] = useState(nextDays()[1].value);
  const [hour, setHour] = useState(8);
  const [pattern, setPattern] = useState('one_visit');
  const [hours, setHours] = useState(4);
  const [days, setDays] = useState(1);
  const [prefGender, setPrefGender] = useState('');
  const [prefLanguage, setPrefLanguage] = useState('');
  const [minQual, setMinQual] = useState('any');
  const [budget, setBudget] = useState('');
  const [budgetUnit, setBudgetUnit] = useState('day');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const direct = !!params.carer;
  const types = carer ? PROVIDER_TYPES.filter((t) => carer.types.includes(t.value)) : PROVIDER_TYPES;
  const offered = carer ? SERVICES[type].filter((s) => carer.services.includes(s.value)) : SERVICES[type];
  const serviceOptions = offered.length ? offered : SERVICES[type];

  function startAt(): Date {
    if (urgency === 'asap') return new Date(Date.now() + 60 * 60 * 1000);
    if (urgency === 'today') return new Date(Date.now() + 3 * 60 * 60 * 1000);
    const d = new Date(day);
    d.setHours(hour, 0, 0, 0);
    return d;
  }

  function check(s: number): string | null {
    if (s === 0 && services.length === 0) return 'Pick at least one kind of help.';
    if (s === 1 && type !== 'helper' && !patientLabel.trim()) return 'Add a first name or nickname, for example "Amma".';
    if (s === 2) {
      if (setting === 'hospital' && !hospital.trim()) return 'Enter the hospital name.';
      if (!place.district || place.lat == null) return 'Choose the district or share your location.';
      if (urgency === 'scheduled' && startAt() < new Date()) return 'That time has passed. Pick a later time.';
    }
    if (s === 3 && !consent) return 'Tick the box to share these details with carers who match.';
    return null;
  }

  function next() {
    const problem = check(step);
    setErr(problem);
    if (!problem) setStep(step + 1);
  }

  async function submit() {
    const problem = check(3);
    setErr(problem);
    if (problem) return;
    setBusy(true);
    try {
      const data = must(
        await supabase
          .from('care_requests')
          .insert({
            seeker_id: profile!.id,
            provider_type: type,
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
            start_at: startAt().toISOString(),
            pattern,
            hours_per_day: pattern === 'daily_hours' || pattern === 'one_visit' ? hours : null,
            days,
            pref_gender: direct ? null : prefGender || null,
            pref_language: direct ? null : prefLanguage || null,
            min_qualification: type === 'helper' || direct ? 'any' : minQual,
            budget_amount: budget ? Number(budget) : null,
            budget_unit: budget ? budgetUnit : null,
            notes: notes.trim(),
            consent_health_data: consent,
            target_provider_id: params.carer ?? null,
          })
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

  const shape = { pattern, hours_per_day: pattern === 'daily_hours' || pattern === 'one_visit' ? hours : null, days };
  const total = estimateTotal(budget ? Number(budget) : null, budgetUnit, shape);

  return (
    <Screen
      footer={
        <>
          <ErrorText text={err} />
          <Row>
            {step > 0 ? (
              <View style={{ flex: 1 }}>
                <Button title="Back" kind="secondary" onPress={() => { setErr(null); setStep(step - 1); }} />
              </View>
            ) : null}
            <View style={{ flex: 2 }}>
              {step < STEPS.length - 1 ? (
                <Button title="Next" icon="arrow-forward" onPress={next} />
              ) : (
                <Button
                  title={direct ? `Send to ${carer?.full_name.split(' ')[0] ?? 'carer'}` : urgency === 'asap' ? 'Send urgent alert' : 'Post request'}
                  icon="paper-plane"
                  kind={urgency === 'asap' ? 'accent' : 'primary'}
                  onPress={submit}
                  loading={busy}
                />
              )}
            </View>
          </Row>
        </>
      }>
      <View style={{ gap: 8 }}>
        <Progress step={step} total={STEPS.length} />
        <T v="caption">
          Step {step + 1} of {STEPS.length}
        </T>
        <T v="h1">{STEPS[step]}</T>
      </View>

      {carer ? (
        <Card tone="sage">
          <Row gap={12}>
            <Avatar name={carer.full_name} url={carer.avatar_url} size={44} verified />
            <View style={{ flex: 1 }}>
              <T v="strong">Request to {carer.full_name}</T>
              <T v="small">Only {carer.full_name.split(' ')[0]} gets this request. If they say no, you can post it to everyone.</T>
            </View>
          </Row>
        </Card>
      ) : null}

      {step === 0 ? (
        <>
          {types.map((t) => (
            <ChoiceCard
              key={t.value}
              icon={t.icon}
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
          <Chips
            label="Help with (pick all that apply)"
            options={serviceOptions.map((s) => ({ ...s, icon: SERVICE_ICONS[s.value] }))}
            value={services}
            onChange={(v) => setServices(toggleIn(services, v))}
          />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Banner
            tone="info"
            icon="lock-closed"
            title="Kept private until you book"
            body="Carers see age, mobility and the condition so they know if they can help. The name and address are shown only to the carer you choose."
          />
          <Field label={type === 'helper' ? 'Who is it for? (optional)' : 'First name or nickname'} value={patientLabel} onChangeText={setPatientLabel} placeholder="e.g. Amma, Thaththa, Mr. P" icon="person-outline" />
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 110 }}>
              <Field label="Age" value={age} onChangeText={(v) => setAge(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} />
            </View>
            <View style={{ flex: 1 }}>
              <Chips label="Gender" options={GENDERS} value={patientGender} onChange={setPatientGender} />
            </View>
          </Row>
          {type !== 'helper' ? (
            <>
              <Chips
                label="How do they move?"
                options={MOBILITY.map((m) => ({ ...m, icon: m.value === 'independent' ? ('walk' as const) : m.value === 'needs_help' ? ('accessibility' as const) : ('bed' as const) }))}
                value={mobility}
                onChange={setMobility}
              />
              <Field
                label="Condition, in plain words"
                value={condition}
                onChangeText={setCondition}
                multiline
                placeholder="e.g. recovering from hip surgery, diabetic, needs help to walk"
              />
            </>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          {type !== 'helper' ? (
            <Segmented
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
              <Field label="Hospital" icon="business-outline" value={hospital} onChangeText={setHospital} placeholder="e.g. National Hospital Colombo" />
              <Field label="Ward and bed" value={ward} onChangeText={setWard} hint="Shared only with the carer you choose." />
            </>
          ) : (
            <Field label="Address" icon="home-outline" value={address} onChangeText={setAddress} multiline hint="Shared only with the carer you choose." />
          )}
          <LocationPicker label="Area" value={place} onChange={setPlace} />
          <Chips label="When should they start?" options={URGENCY.map((u) => ({ ...u, icon: u.value === 'asap' ? ('flash' as const) : undefined }))} value={urgency} onChange={setUrgency} />
          {urgency === 'scheduled' ? (
            <>
              <Chips scroll options={nextDays()} value={day} onChange={setDay} />
              <Chips scroll options={START_TIMES} value={hour} onChange={setHour} />
            </>
          ) : null}
          <Chips label="How long?" options={PATTERNS} value={pattern} onChange={setPattern} />
          {pattern === 'daily_hours' || pattern === 'one_visit' ? (
            <Chips label={pattern === 'one_visit' ? 'Hours' : 'Hours each day'} options={HOURS.map((h) => ({ value: h, label: `${h} h` }))} value={hours} onChange={setHours} />
          ) : null}
          {pattern !== 'one_visit' ? <Stepper label={pattern === 'overnight' ? 'Nights' : 'Days'} value={days} onChange={setDays} /> : null}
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
          <Row style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Your budget" prefix="Rs." value={budget} onChangeText={(v) => setBudget(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Optional" />
            </View>
          </Row>
          <Segmented options={BUDGET_UNITS} value={budgetUnit} onChange={setBudgetUnit} />
          <T v="caption">Typical in Colombo: care worker Rs. 3,500 to 5,000 a day, nurse Rs. 6,000 to 9,000, helper Rs. 350 to 500 an hour.</T>
          <Field label="Anything else carers should know" value={notes} onChangeText={setNotes} multiline placeholder="e.g. we have a dog, halal food, no stairs" />

          <Card tone="cream" style={{ borderWidth: 1, borderColor: colors.line }}>
            <T v="h3">Summary</T>
            <KeyValue icon={typeInfo(type).icon} k="Help" v={`${typeInfo(type).title}: ${services.map(serviceLabel).join(', ')}`} />
            <KeyValue icon="person-outline" k="For" v={[patientLabel, age && `${age} yrs`, labelOf(MOBILITY, mobility)].filter(Boolean).join(', ')} />
            <KeyValue icon="location-outline" k="Where" v={setting === 'hospital' ? `${hospital}, ${place.district}` : place.district} />
            <KeyValue icon="calendar-outline" k="Starts" v={urgency === 'scheduled' ? formatWhen(startAt().toISOString()) : labelOf(URGENCY, urgency)} />
            <KeyValue icon="time-outline" k="How long" v={durationText(shape)} />
            {total ? <KeyValue icon="cash-outline" k="Estimated total" v={`${formatLkr(total)} (paid to the carer directly)`} /> : null}
          </Card>

          <Pressable onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: consent }}>
            <Toggle value={consent} onChange={setConsent} />
            <T v="small" style={{ flex: 1 }} color={colors.ink}>
              I agree to share these care details with verified carers who match, so they can decide whether to help.
            </T>
          </Pressable>
        </>
      ) : null}
    </Screen>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T v="label">{label}</T>
      <Row gap={14}>
        <Button title="−" kind="secondary" size="sm" full={false} onPress={() => onChange(Math.max(1, value - 1))} />
        <T v="h2" style={{ minWidth: 30, textAlign: 'center' }}>
          {value}
        </T>
        <Button title="+" kind="secondary" size="sm" full={false} onPress={() => onChange(Math.min(90, value + 1))} />
      </Row>
    </Row>
  );
}
