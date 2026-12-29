import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place as Spot } from '@/components/location-picker';
import { Button, confirm, ErrorState, ErrorText, Field, Loading, Screen, T, TextLink, useReveal, type InputRef } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { DISTRICTS, isExactSpot } from '@/lib/care';
import { myDesk, type Desk, type Place } from '@/lib/doctors';
import { GONE } from '@/lib/errors';
import { useProblems } from '@/lib/form';
import { must, useData } from '@/lib/hooks';
import { useLeaveGuard } from '@/lib/leave-guard';
import { errorText, supabase } from '@/lib/supabase';

/** A clinic of the doctor's own: a new one, or one to change. */
export default function ClinicPlace() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useAuth();
  const { data, error, reload } = useData<Desk | null>(async () => (id ? await myDesk() : null), [id], { wait: !profile });
  if (!id) return <Form />;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const place = data.places.find((p) => p.id === id);
  return place ? <Form key={id} old={place} /> : <ErrorState message={GONE} />;
}

/** A clinic without its own spot on the map shows the middle of its district. */
function spotOf(p?: Place): Spot {
  if (!p) return { district: '', lat: null, lng: null };
  const middle = DISTRICTS.find((d) => d.name === p.district);
  return p.lat != null && p.lng != null ? { district: p.district ?? '', lat: p.lat, lng: p.lng, pinned: true } : { district: p.district ?? '', lat: middle?.lat ?? null, lng: middle?.lng ?? null };
}

const KEYS = ['name', 'address', 'place'] as const;
type Key = (typeof KEYS)[number];

function Form({ old }: { old?: Place }) {
  const [name, setName] = useState(old?.name ?? '');
  const [address, setAddress] = useState(old?.address ?? '');
  const [fee, setFee] = useState(old?.fee != null ? String(old.fee) : '');
  const [spot, setSpot] = useState<Spot>(() => spotOf(old));
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<Key>();
  const { scrollRef, at, reveal } = useReveal<Key>();
  const nameRef = useRef<InputRef>(null);
  const addressRef = useRef<InputRef>(null);
  const changed = name !== (old?.name ?? '') || address !== (old?.address ?? '') || fee !== (old?.fee != null ? String(old.fee) : '') || moved;
  const letGo = useLeaveGuard(changed && !busy);

  const leave = () => {
    letGo();
    if (router.canGoBack()) router.back();
    else router.replace('/desk');
  };

  async function save() {
    if (busy) return;
    const p: typeof bad = {};
    if (name.trim().length < 2) p.name = 'Add the name of the clinic.';
    if (!address.trim()) p.address = 'Add the address, so people can find it.';
    if (!spot.district) p.place = 'Pin the clinic on the map, or choose the district.';
    setBad(p);
    const wrong = KEYS.find((k) => p[k]);
    if (wrong) {
      reveal(wrong);
      if (wrong === 'name') nameRef.current?.focus();
      if (wrong === 'address') addressRef.current?.focus();
      return;
    }
    setErr(null);
    setBusy('save');
    // The middle of a district is not where the clinic is: then the map app searches for the address instead.
    const exact = spot.lat != null && spot.lng != null && isExactSpot(spot.lat, spot.lng);
    try {
      must(
        await supabase.rpc('save_doctor_place', {
          p_id: old?.id ?? null,
          p_name: name.trim(),
          p_address: address.trim(),
          p_district: spot.district,
          p_lat: exact ? spot.lat : null,
          p_lng: exact ? spot.lng : null,
          p_fee: fee ? Number(fee) : null,
        })
      );
      leave();
    } catch (e) {
      setErr(errorText(e));
      setBusy(null);
    }
  }

  async function remove() {
    if (busy || !(await confirm('Remove this clinic?', 'Families don’t see it any more. Visits that are over keep it.', 'Remove', true))) return;
    setErr(null);
    setBusy('remove');
    try {
      must(await supabase.rpc('remove_doctor_place', { p_id: old!.id }));
      leave();
    } catch (e) {
      setErr(errorText(e));
      setBusy(null);
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title={old ? 'Save changes' : 'Add this clinic'} icon={old ? 'checkmark' : 'add'} onPress={save} loading={busy === 'save'} />
        </>
      }>
      <T v="title" header>
        Your clinic
      </T>
      <View onLayout={at('name')}>
        <Field
          ref={nameRef}
          label="Name of the clinic"
          value={name}
          onChangeText={typing(setName, 'name')}
          maxLength={120}
          icon="business-outline"
          error={bad.name}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => addressRef.current?.focus()}
        />
      </View>
      <View onLayout={at('address')}>
        <Field ref={addressRef} label="Address and landmark" value={address} onChangeText={typing(setAddress, 'address')} multiline maxLength={300} icon="location-outline" error={bad.address} />
      </View>
      <Field
        label="Your fee (optional)"
        prefix="Rs."
        value={fee}
        onChangeText={(t) => setFee(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={6}
        hint="Families see it before they take a number, and pay you at the clinic."
      />
      <View onLayout={at('place')}>
        <LocationPicker
          kind="clinic"
          label="Where is the clinic?"
          value={spot}
          onChange={(x) => {
            setSpot(x);
            setMoved(true);
            setBad((b) => ({ ...b, place: undefined }));
          }}
          error={bad.place}
        />
      </View>
      {old ? <TextLink title="Remove this clinic" onPress={remove} /> : null}
    </Screen>
  );
}
