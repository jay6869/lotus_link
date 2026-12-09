import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Button, C, Card, Choice, ErrorText, Field, H2, P, Row, Screen, toggleIn } from '@/components/ui';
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
  URGENCY,
  type ProviderType,
} from '@/lib/care';
import { errorText, supabase } from '@/lib/supabase';

const ANY = '__any';

function startTime(urgency: string, date: string, time: string): Date | null {
  if (urgency === 'asap') return new Date(Date.now() + 60 * 60 * 1000);
  if (urgency === 'today') return new Date(Date.now() + 3 * 60 * 60 * 1000);
  // date as YYYY-MM-DD and time as HH:MM, Sri Lanka time (+05:30)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time.padStart(5, '0')}:00+05:30`);
  return isNaN(d.getTime()) ? null : d;
}

export default function NewRequest() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ type?: ProviderType }>();
  const [type, setType] = useState<ProviderType>(params.type ?? 'care_worker');
  const [services, setServices] = useState<string[]>([]);
  const [patientLabel, setPatientLabel] = useState('');
  const [age, setAge] = useState('');
  const [patientGender, setPatientGender] = useState<string | null>(null);
  const [mobility, setMobility] = useState<string | null>(null);
  const [condition, setCondition] = useState('');
  const [setting, setSetting] = useState<'home' | 'hospital'>(type === 'attendant' ? 'hospital' : 'home');
  const [hospital, setHospital] = useState('');
  const [ward, setWard] = useState('');
  const [address, setAddress] = useState('');
  const [place, setPlace] = useState<Place>({ district: '', lat: null, lng: null });
  const [urgency, setUrgency] = useState('scheduled');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('08:00');
  const [pattern, setPattern] = useState('one_visit');
  const [hours, setHours] = useState('');
  const [days, setDays] = useState('1');
  const [prefGender, setPrefGender] = useState<string>(ANY);
  const [prefLanguage, setPrefLanguage] = useState<string>(ANY);
  const [minQual, setMinQual] = useState('any');
  const [budget, setBudget] = useState('');
  const [budgetUnit, setBudgetUnit] = useState('day');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const forPatient = type !== 'helper';

  async function submit() {
    setErr(null);
    const start = startTime(urgency, date, time);
    const problems: string[] = [];
    if (services.length === 0) problems.push('pick at least one kind of help');
    if (!place.district || place.lat == null) problems.push('choose the district or share your location');
    if (!start) problems.push('enter the start date as YYYY-MM-DD and time as HH:MM');
    if (setting === 'hospital' && !hospital.trim()) problems.push('enter the hospital name');
    if (!consent) problems.push('tick the box to share these details with matched people');
    if (problems.length) {
      setErr('Please ' + problems.join(', ') + '.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase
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
          start_at: start!.toISOString(),
          pattern,
          hours_per_day: pattern === 'daily_hours' && hours ? Number(hours) : null,
          days: Math.max(1, Number(days) || 1),
          pref_gender: prefGender === ANY ? null : prefGender,
          pref_language: prefLanguage === ANY ? null : prefLanguage,
          min_qualification: type === 'helper' ? 'any' : minQual,
          budget_amount: budget ? Number(budget) : null,
          budget_unit: budget ? budgetUnit : null,
          notes: notes.trim(),
          consent_health_data: consent,
        })
        .select('id')
        .single();
      if (error) throw error;
      router.replace(`/request/${data.id}`);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Choice
        label="I need"
        options={PROVIDER_TYPES.map((t) => ({ value: t.value, label: t.title }))}
        value={type}
        onChange={(v) => {
          setType(v);
          setServices([]);
        }}
      />
      <Choice label="Help with" options={SERVICES[type]} value={services} onChange={(v) => setServices(toggleIn(services, v))} />

      {forPatient ? (
        <Card>
          <H2>About the person</H2>
          <P muted>Only shared with people who match. Their name and address are shown only after you choose someone.</P>
          <Field label="First name or initials" value={patientLabel} onChangeText={setPatientLabel} placeholder="e.g. Amma, Mr. P" />
          <Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
          <Choice label="Gender" options={GENDERS} value={patientGender} onChange={setPatientGender} />
          <Choice label="Mobility" options={MOBILITY} value={mobility} onChange={setMobility} />
          <Field
            label="Condition, in plain words"
            value={condition}
            onChangeText={setCondition}
            multiline
            placeholder="e.g. recovering from hip surgery, diabetic, needs help to walk"
          />
        </Card>
      ) : null}

      <Card>
        <H2>Where</H2>
        {type !== 'helper' ? (
          <Choice
            options={[
              { value: 'home', label: 'At home' },
              { value: 'hospital', label: 'At a hospital' },
            ]}
            value={setting}
            onChange={(v) => setSetting(v as 'home' | 'hospital')}
          />
        ) : null}
        {setting === 'hospital' ? (
          <>
            <Field label="Hospital" value={hospital} onChangeText={setHospital} placeholder="e.g. National Hospital Colombo" />
            <Field label="Ward and bed (shared after booking)" value={ward} onChangeText={setWard} />
          </>
        ) : (
          <Field label="Address (shared after booking)" value={address} onChangeText={setAddress} multiline />
        )}
        <LocationPicker label="District" value={place} onChange={setPlace} />
      </Card>

      <Card>
        <H2>When</H2>
        <Choice options={URGENCY} value={urgency} onChange={setUrgency} />
        {urgency === 'scheduled' ? (
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Field label="Start date" value={date} onChangeText={setDate} placeholder="2027-01-15" />
            </View>
            <View style={{ width: 110 }}>
              <Field label="Time" value={time} onChangeText={setTime} placeholder="08:00" />
            </View>
          </Row>
        ) : null}
        <Choice label="Pattern" options={PATTERNS} value={pattern} onChange={setPattern} />
        {pattern === 'daily_hours' ? (
          <Field label="Hours per day" value={hours} onChangeText={setHours} keyboardType="number-pad" />
        ) : null}
        <Field label="For how many days" value={days} onChangeText={setDays} keyboardType="number-pad" />
      </Card>

      <Card>
        <H2>Preferences</H2>
        <Choice label="Gender of the provider" options={[{ value: ANY, label: 'No preference' }, ...GENDERS]} value={prefGender} onChange={setPrefGender} />
        <Choice label="Language" options={[{ value: ANY, label: 'Any' }, ...LANGUAGES]} value={prefLanguage} onChange={setPrefLanguage} />
        {type !== 'helper' ? (
          <Choice label="Minimum qualification" options={MIN_QUALIFICATION} value={minQual} onChange={setMinQual} />
        ) : null}
        <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Your budget (Rs.)" value={budget} onChangeText={setBudget} keyboardType="number-pad" placeholder="Optional" />
          </View>
        </Row>
        <Choice options={BUDGET_UNITS} value={budgetUnit} onChange={setBudgetUnit} />
        <Field label="Anything else" value={notes} onChangeText={setNotes} multiline />
      </Card>

      <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <Switch value={consent} onValueChange={setConsent} trackColor={{ true: C.sage }} />
        <P style={{ flex: 1 }}>
          I agree to share these details with verified people who match, so they can decide whether to help.
        </P>
      </Row>
      <ErrorText text={err} />
      <Button title={urgency === 'asap' ? 'Send urgent request' : 'Post request'} onPress={submit} loading={busy} />
    </Screen>
  );
}
