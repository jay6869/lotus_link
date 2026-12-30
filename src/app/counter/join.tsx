import { Image } from 'expo-image';
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { HoursEditor } from '@/components/hours';
import { LocationPicker, type Place } from '@/components/location-picker';
import { PharmaciesSoon } from '@/components/pharmacies-soon';
import { PhotoButtons } from '@/components/photo-buttons';
import { BackNext, Banner, Button, Card, ErrorState, ErrorText, Field, Loading, Row, Screen, StepHeader, T, TextLink, useReveal, type InputRef } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { asDate, dateText, isExactSpot, realDate } from '@/lib/care';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { useProblems } from '@/lib/form';
import { useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { applyAsPharmacy, daysLeft, myPharmacy, usePharmaciesSoon, type Hours, type MyPharmacy, type PharmacyDetails } from '@/lib/pharmacy';
import { cleanPhone, PHONE_HINT, showPhone } from '@/lib/phone';
import { errorText } from '@/lib/supabase';
import { removeFiles, signedUrl, uploadPrivateFile, type PickedFile } from '@/lib/upload';
import { colors } from '@/theme';

/** A pharmacy asks to be listed, sends a new licence, or changes what our team asked about. */
export default function JoinAsPharmacy() {
  const { profile } = useAuth();
  const soon = usePharmaciesSoon();
  const { data, error, reload } = useData<{ p: MyPharmacy | null }>(async () => ({ p: await myPharmacy() }), [], { wait: !profile });
  if (soon) return <PharmaciesSoon counter />;
  if (!profile || !data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const { p } = data;
  if (p && (p.status === 'rejected' || p.status === 'suspended')) {
    return <ErrorState icon="storefront-outline" title="Your details were already checked" message="Write to us from Help to change them." retryTitle="Go to Help" onRetry={() => router.replace('/help')} />;
  }
  return <Form uid={profile.id} old={p} phone={profile.phone} />;
}

type Draft = { step: number; name: string; address: string; spot: Place; licence: string; until: string; photo: string; pharmacist: string; pharmacistNo: string; phone: string; hours: Hours };
type Key = 'name' | 'address' | 'spot' | 'licence' | 'until' | 'photo' | 'pharmacist' | 'pharmacistNo' | 'phone' | 'hours';
const STEPS = ['Name and place', 'Licence and pharmacist', 'Phone and opening hours'];
const ON_STEP: Key[][] = [
  ['name', 'address', 'spot'],
  ['licence', 'until', 'photo', 'pharmacist', 'pharmacistNo'],
  ['phone', 'hours'],
];
const HOURS: Hours = { week: [480, 1260], sat: [480, 1260], sun: null };

function Form({ uid, old, phone: mine }: { uid: string; old: MyPharmacy | null; phone: string | null }) {
  const draftKey = `pharmacy.${uid}`;
  const [d] = useState(() => readDraft<Draft>(draftKey));
  const [first] = useState((): Draft => {
    const x: PharmacyDetails | null = old ? (old.changes ?? old) : null;
    return {
      step: 0,
      name: x?.name ?? '',
      address: x?.address ?? '',
      spot: x ? { district: x.district, lat: x.lat, lng: x.lng, pinned: true } : { district: '', lat: null, lng: null },
      licence: x?.licence_no ?? '',
      until: x?.licence_until ?? '',
      photo: x?.licence_photo ?? '',
      pharmacist: x?.pharmacist_name ?? '',
      pharmacistNo: x?.pharmacist_no ?? '',
      phone: showPhone(x?.phone ?? mine),
      hours: x?.hours ?? HOURS,
    };
  });
  const [f, setF] = useState<Draft>(d ?? first);
  const [restored, setRestored] = useState(!!d);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const addressRef = useRef<InputRef>(null);
  const untilRef = useRef<InputRef>(null);
  const numberRef = useRef<InputRef>(null);
  const { step } = f;

  const set = (patch: Partial<Draft>) => {
    setF((x) => ({ ...x, ...patch }));
    const keys = Object.keys(patch) as Key[];
    if (keys.some((k) => bad[k])) setBad((b) => Object.fromEntries(Object.entries(b).filter(([k]) => !keys.includes(k as Key))));
  };

  // Going back by accident, or refreshing the page, must not lose what was typed.
  const text = JSON.stringify(f);
  const changed = text !== JSON.stringify(first) && !sent;
  useEffect(() => {
    if (!changed) return;
    const t = setTimeout(() => saveDraft(draftKey, JSON.parse(text)), 250);
    return () => clearTimeout(t);
  }, [draftKey, changed, text]);
  // Back (in the header, on the phone, or in the browser) goes one step back, not out of the form.
  const letGo = usePreventRemove(step > 0 && !sent, () => go(step - 1));

  function problems(s: number): Partial<Record<Key, string>> {
    const p: Partial<Record<Key, string>> = {};
    if (s === 0) {
      if (f.name.trim().length < 3) p.name = 'Enter the name as it is on the licence.';
      if (f.address.trim().length < 5) p.address = 'Add the address, so people can find it.';
      if (f.spot.lat == null || f.spot.lng == null || !isExactSpot(f.spot.lat, f.spot.lng)) p.spot = 'Show where the pharmacy is on the map.';
    }
    if (s === 1) {
      if (f.licence.trim().length < 3) p.licence = 'Enter the number on the licence.';
      if (!realDate(f.until)) p.until = 'Enter the day the licence runs out, for example 2027-06-30.';
      else if (daysLeft(f.until, Date.now()) < 0) p.until = 'This licence has run out. Send the new one.';
      else if (daysLeft(f.until, Date.now()) > 3650) p.until = 'Check the date on the licence.';
      if (!f.photo) p.photo = 'Add a photo of the licence.';
      if (f.pharmacist.trim().length < 3) p.pharmacist = 'Enter the name of the pharmacist.';
      if (f.pharmacistNo.trim().length < 2) p.pharmacistNo = 'Enter the registration number of the pharmacist.';
    }
    if (s === 2) {
      if (!cleanPhone(f.phone)) p.phone = PHONE_HINT;
      if (!f.hours.week && !f.hours.sat && !f.hours.sun) p.hours = 'Set the hours for at least one kind of day.';
    }
    return p;
  }

  const movedAt = useRef(0);
  function go(to: number) {
    movedAt.current = Date.now();
    setBad({});
    setErr(null);
    setRestored(false);
    setF((x) => ({ ...x, step: to }));
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }
  function passes(s: number) {
    const p = problems(s);
    setBad(p);
    const wrong = ON_STEP[s].find((k) => p[k]);
    if (wrong) reveal(wrong);
    return !wrong;
  }
  function next() {
    // The second tap of a double tap would land on the new step and show its errors.
    if (Date.now() - movedAt.current < 500) return;
    if (passes(step)) go(step + 1);
  }

  async function send() {
    if (busy || Date.now() - movedAt.current < 500) return;
    // Something on an earlier page can have become wrong, such as a licence that ran out over night.
    for (const s of [0, 1]) {
      if (Object.keys(problems(s)).length) {
        go(s);
        setBad(problems(s));
        return;
      }
    }
    if (!passes(2)) return;
    setErr(null);
    setBusy(true);
    try {
      await applyAsPharmacy({
        name: f.name.trim(),
        licence_no: f.licence.trim(),
        licence_until: f.until,
        licence_photo: f.photo,
        pharmacist_name: f.pharmacist.trim(),
        pharmacist_no: f.pharmacistNo.trim(),
        phone: cleanPhone(f.phone)!,
        address: f.address.trim(),
        district: f.spot.district,
        lat: f.spot.lat!,
        lng: f.spot.lng!,
        hours: f.hours,
      });
      clearDraft(draftKey);
      setSent(true);
      letGo();
      if (old && router.canGoBack()) router.back();
      else router.replace('/counter');
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  async function addPhoto(file: PickedFile) {
    const path = await uploadPrivateFile('pharmacy-docs', uid, file, 'licence');
    // A photo nobody was shown yet has no reason to stay.
    if (f.photo && f.photo !== first.photo) removeFiles('pharmacy-docs', [f.photo]).catch(() => {});
    set({ photo: path });
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <BackNext back={step > 0 ? <Button title="Back" kind="secondary" onPress={() => go(step - 1)} accessibilityLabel={`Back to step ${step}`} /> : null}>
            {step < 2 ? (
              <Button title="Next" icon="arrow-forward" onPress={next} accessibilityLabel={`Next, step ${step + 2} of ${STEPS.length}`} />
            ) : (
              <Button title="Send for checking" icon="paper-plane-outline" onPress={send} loading={busy} />
            )}
          </BackNext>
        </>
      }>
      <StepHeader step={step} total={STEPS.length} title={STEPS[step]} />
      {restored ? (
        <Row gap={12} wrap style={{ justifyContent: 'space-between', marginTop: -8 }}>
          <T v="small" style={{ flexShrink: 1 }}>
            We kept what you filled in earlier.
          </T>
          <TextLink
            title="Start again"
            accessibilityLabel="Start again with an empty form"
            onPress={() => {
              clearDraft(draftKey);
              setRestored(false);
              setBad({});
              setF(first);
            }}
          />
        </Row>
      ) : null}

      {step === 0 ? (
        <>
          {old?.status === 'approved' ? <Banner tone="info" icon="information-circle-outline" title="We check new details first" body="Families see the old ones until then, and you can go on answering." /> : null}
          <View onLayout={at('name')}>
            <Field
              label="Name of the pharmacy"
              value={f.name}
              onChangeText={(name) => set({ name })}
              maxLength={100}
              icon="storefront-outline"
              hint="As it is on the licence."
              error={bad.name}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => addressRef.current?.focus()}
            />
          </View>
          <View onLayout={at('address')}>
            <Field ref={addressRef} label="Address and landmark" value={f.address} onChangeText={(address) => set({ address })} multiline maxLength={300} icon="location-outline" error={bad.address} />
          </View>
          <View onLayout={at('spot')}>
            <LocationPicker kind="pharmacy" label="Where is the pharmacy?" value={f.spot} onChange={(spot) => set({ spot })} error={bad.spot} />
          </View>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <T v="small">We compare this with the list of the National Medicines Regulatory Authority before families can see your pharmacy.</T>
          <View onLayout={at('licence')}>
            <Field
              label="Number of the pharmacy licence"
              value={f.licence}
              onChangeText={(licence) => set({ licence })}
              maxLength={40}
              icon="shield-checkmark-outline"
              autoCapitalize="characters"
              autoCorrect={false}
              hint="Families see this number, so they can check it too."
              error={bad.licence}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => untilRef.current?.focus()}
            />
          </View>
          <View onLayout={at('until')}>
            <Field
              ref={untilRef}
              label="Valid until"
              value={f.until}
              onChangeText={(v) => set({ until: asDate(v) })}
              keyboardType="number-pad"
              maxLength={10}
              icon="calendar-outline"
              placeholder={tr('Year-month-day')}
              hint={realDate(f.until) ? dateText(f.until) : 'Year, month and day, as on the licence.'}
              error={bad.until}
            />
          </View>
          <View onLayout={at('photo')} style={{ gap: 8 }}>
            <Card>
              <T v="h3">Photo of the licence</T>
              <T v="small">Only our team sees it. Everything on it has to be readable.</T>
              {f.photo ? <LicencePhoto path={f.photo} /> : null}
              <PhotoButtons onPicked={addPhoto} />
            </Card>
            <ErrorText text={bad.photo ?? null} />
          </View>
          <View onLayout={at('pharmacist')}>
            <Field
              label="Name of the pharmacist"
              value={f.pharmacist}
              onChangeText={(pharmacist) => set({ pharmacist })}
              maxLength={80}
              icon="person-outline"
              hint="The registered pharmacist who is in charge. Only our team sees it."
              error={bad.pharmacist}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => numberRef.current?.focus()}
            />
          </View>
          <View onLayout={at('pharmacistNo')}>
            <Field ref={numberRef} label="SLMC registration number of the pharmacist" value={f.pharmacistNo} onChangeText={(pharmacistNo) => set({ pharmacistNo })} maxLength={20} icon="id-card-outline" autoCapitalize="characters" autoCorrect={false} error={bad.pharmacistNo} />
          </View>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <View onLayout={at('phone')}>
            <Field label="Phone number of the pharmacy" value={f.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" autoComplete="tel" maxLength={24} icon="call-outline" hint="Families see it and can call you." error={bad.phone} />
          </View>
          <View onLayout={at('hours')}>
            <HoursEditor value={f.hours} onChange={(hours) => set({ hours })} error={bad.hours} />
          </View>
          <T v="caption">{trf('By sending this you confirm that {0} has a valid licence and that a registered pharmacist gives out the medicines.', f.name.trim())}</T>
        </>
      ) : null}
    </Screen>
  );
}

/** The photo as our team will see it. */
function LicencePhoto({ path }: { path: string }) {
  const { data: url } = useData(() => signedUrl(path, 'pharmacy-docs'), [path]);
  return url ? <Image source={{ uri: url }} style={{ width: '100%', height: 220, borderRadius: 14, backgroundColor: colors.sunken }} contentFit="contain" accessibilityLabel={tr('Photo of the licence')} /> : <T v="small">Photo added</T>;
}
