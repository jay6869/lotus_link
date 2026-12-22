import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, ErrorText, Field, Row, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { CONTACT_MESSAGE, contactProblem } from '@/lib/contact';
import { errorText, supabase } from '@/lib/supabase';
import { useRepeatCare } from '@/lib/repeat-care';
import { pickPhoto, uploadAvatar } from '@/lib/upload';

export default function EditProfile() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_url ?? null);
  const [eName, setEName] = useState(profile?.emergency_name ?? '');
  const [ePhone, setEPhone] = useState(profile?.emergency_phone ?? '');
  const repeatCare = useRepeatCare();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function photo(source: 'camera' | 'library') {
    setErr(null);
    try {
      const f = await pickPhoto(source, source === 'camera');
      if (!f) return;
      setBusy('photo');
      setAvatar(await uploadAvatar(profile!.id, f));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setErr(null);
    if (!name.trim()) return setErr('Enter your name.');
    // Families see a carer's first name before booking.
    if (contactProblem(name)) return setErr(CONTACT_MESSAGE);
    if (!/^0\d{9}$/.test(phone.trim())) return setErr('Enter a 10-digit mobile number starting with 0.');
    if (ePhone.trim() && !/^0\d{9}$/.test(ePhone.trim())) return setErr('The emergency number needs 10 digits starting with 0.');
    setBusy('save');
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: name.trim(),
        phone: phone.trim(),
        avatar_url: avatar,
        emergency_name: eName.trim() || null,
        emergency_phone: ePhone.trim() || null,
      })
      .eq('id', profile!.id);
    setBusy(null);
    if (error) return setErr(errorText(error));
    await refreshProfile();
    if (router.canGoBack()) router.back();
    else router.replace('/account');
  }

  return (
    <Screen
      keyboard
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Save changes" onPress={save} loading={busy === 'save'} />
        </>
      }>
      <Row gap={16}>
        <Pressable onPress={() => photo('library')} accessibilityRole="button" accessibilityLabel="Change photo from gallery">
          <Avatar name={name || 'You'} url={avatar} size={80} />
        </Pressable>
        <View style={{ flex: 1, gap: 8 }}>
          <Row gap={8} wrap>
            <Button title="Take photo" icon="camera-outline" kind="secondary" size="sm" full={false} onPress={() => photo('camera')} loading={busy === 'photo'} />
            <Button title="From gallery" icon="images-outline" kind="secondary" size="sm" full={false} onPress={() => photo('library')} disabled={busy === 'photo'} />
          </Row>
          <T v="caption">A clear photo of your face helps families and carers trust you.</T>
        </View>
      </Row>
      <Section title="Your details">
        <Field label="Full name" icon="person-outline" value={name} onChangeText={setName} autoComplete="name" />
        <Field label="Mobile number" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={10} hint={repeatCare ? 'Shared only with the person you are booked with, until a day after the visit.' : 'Shared only with the person you are booked with.'} autoComplete="tel" />
      </Section>
      <Section title="Emergency contact">
        <T v="small" style={{ marginTop: -4 }}>
          Someone we can call if something happens. Your carer sees this during a booking, in case they cannot reach you.
        </T>
        <Field label="Name and relationship" value={eName} onChangeText={setEName} placeholder="For example Nimal (brother)" />
        <Field label="Phone" value={ePhone} onChangeText={setEPhone} keyboardType="phone-pad" maxLength={10} placeholder="07XXXXXXXX" />
      </Section>
      <T v="caption">To change your email, contact support.</T>
    </Screen>
  );
}
