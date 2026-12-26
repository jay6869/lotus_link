import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Button, ErrorText, Field, Screen, T, useReveal } from '@/components/ui';
import { isExactSpot } from '@/lib/care';
import { useProblems } from '@/lib/form';
import { must } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';

/** A clinic where the doctor sees people. */
export default function AddPlace() {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [fee, setFee] = useState('');
  const [place, setPlace] = useState<Place>({ district: '', lat: null, lng: null });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { bad, setBad, typing } = useProblems<'name' | 'address' | 'place'>();
  const { scrollRef, at, reveal } = useReveal<'name' | 'address' | 'place'>();

  async function add() {
    if (busy) return;
    const e: typeof bad = {};
    if (name.trim().length < 2) e.name = 'Add the name of the clinic.';
    if (!address.trim()) e.address = 'Add the address, so people can find it.';
    if (!place.district) e.place = 'Choose the district or share your location.';
    setBad(e);
    const first = (['name', 'address', 'place'] as const).find((k) => e[k]);
    if (first) return reveal(first);
    setErr(null);
    setBusy(true);
    // The middle of the district is no use for directions: then the address does it.
    const exact = place.lat != null && place.lng != null && isExactSpot(place.lat, place.lng);
    try {
      must(await supabase.rpc('add_doctor_place', { p_name: name.trim(), p_address: address.trim(), p_district: place.district, p_lat: exact ? place.lat : null, p_lng: exact ? place.lng : null, p_fee: fee ? Number(fee) : null }));
      if (router.canGoBack()) router.back();
      else router.replace('/desk');
    } catch (x) {
      setErr(errorText(x));
      setBusy(false);
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Add this clinic" icon="add" onPress={add} loading={busy} />
        </>
      }>
      <T v="title" header>
        Your clinic
      </T>
      <View onLayout={at('name')}>
        <Field label="Name of the clinic" value={name} onChangeText={typing(setName, 'name')} maxLength={120} icon="business-outline" error={bad.name} />
      </View>
      <View onLayout={at('address')}>
        <Field label="Address and landmark" value={address} onChangeText={typing(setAddress, 'address')} multiline maxLength={300} icon="location-outline" error={bad.address} />
      </View>
      <Field label="Your fee (optional)" prefix="Rs." value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} hint="Families see it before they take a number, and pay you at the clinic." />
      <View onLayout={at('place')}>
        <LocationPicker
          kind="hospital"
          label="Which district is the clinic in?"
          value={place}
          onChange={(p) => {
            setPlace(p);
            setBad((b) => ({ ...b, place: undefined }));
          }}
          error={bad.place}
        />
      </View>
    </Screen>
  );
}
