import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Press } from '@/components/motion';
import { Avatar, Button, ErrorText, Field, Loading, Row, Screen, Section, T, useReveal, type InputRef } from '@/components/ui';
import { useAuth, type Profile } from '@/lib/auth';
import { nameProblem, tidyName } from '@/lib/care';
import { useProblems } from '@/lib/form';
import { tr } from '@/lib/i18n';
import { useLeaveGuard } from '@/lib/leave-guard';
import { cleanPhone, PHONE_HINT, showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';
import { useRepeatCare } from '@/lib/repeat-care';
import { AVATAR_SIDE, canTakePhoto, pickPhoto, tidyAvatars, uploadAvatar } from '@/lib/upload';

export default function EditProfile() {
  const { profile } = useAuth();
  // Opened from a link, the profile may still be on its way; the form starts from it once.
  if (!profile) return <Loading />;
  return <Form key={profile.id} profile={profile} />;
}

/** From here on the name is the one our team checked against the NIC. */
const NAME_CHECKED = ['submitted', 'under_review', 'approved', 'suspended'];

function Form({ profile }: { profile: Profile }) {
  const { refreshProfile, providerStatus } = useAuth();
  const nameLocked = !!providerStatus && NAME_CHECKED.includes(providerStatus);
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(showPhone(profile.phone));
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [eName, setEName] = useState(profile.emergency_name ?? '');
  const [ePhone, setEPhone] = useState(showPhone(profile.emergency_phone));
  const repeatCare = useRepeatCare();
  const [busy, setBusy] = useState<'photo' | 'save' | null>(null);
  const { bad, setBad, typing } = useProblems<'name' | 'phone' | 'eName' | 'ePhone'>();
  const [err, setErr] = useState<string | null>(null);
  const nameBox = useRef<InputRef>(null);
  const phoneBox = useRef<InputRef>(null);
  const eNameBox = useRef<InputRef>(null);
  const ePhoneBox = useRef<InputRef>(null);
  const { scrollRef, at, reveal } = useReveal<'you' | 'emergency'>();

  const changed =
    name !== profile.full_name || phone !== showPhone(profile.phone) || avatar !== profile.avatar_url || eName !== (profile.emergency_name ?? '') || ePhone !== showPhone(profile.emergency_phone);
  const letGo = useLeaveGuard(changed && busy !== 'save');

  async function photo(source: 'camera' | 'library') {
    if (busy) return;
    setErr(null);
    try {
      const f = await pickPhoto(source, source === 'camera', AVATAR_SIDE);
      if (!f) return;
      setBusy('photo');
      const added = await uploadAvatar(profile.id, f);
      setAvatar(added);
      // A photo that was tried and not kept goes away again; the saved one stays until "Save changes".
      void tidyAvatars(profile.id, [profile.avatar_url, added]);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (busy) return;
    setErr(null);
    const number = cleanPhone(phone);
    const other = cleanPhone(ePhone);
    const p: typeof bad = {
      name: nameLocked ? undefined : nameProblem(name),
      phone: number ? undefined : PHONE_HINT,
      eName: other && !eName.trim() ? 'Add their name too, so your carer knows who to ask for.' : undefined,
      ePhone: ePhone.trim() && !other ? PHONE_HINT : eName.trim() && !ePhone.trim() ? 'Add their phone number too, or clear the name.' : undefined,
    };
    setBad(p);
    const boxes = { name: nameBox, phone: phoneBox, eName: eNameBox, ePhone: ePhoneBox };
    const first = (Object.keys(boxes) as (keyof typeof boxes)[]).find((k) => p[k]);
    if (first) {
      reveal(first === 'name' || first === 'phone' ? 'you' : 'emergency');
      return boxes[first].current?.focus();
    }
    setBusy('save');
    const { error } = await supabase
      .from('profiles')
      .update({ ...(nameLocked ? {} : { full_name: tidyName(name) }), phone: number, avatar_url: avatar, emergency_name: eName.trim() || null, emergency_phone: other })
      .eq('id', profile.id);
    if (error) {
      setBusy(null);
      return setErr(errorText(error));
    }
    void tidyAvatars(profile.id, [avatar]);
    await refreshProfile();
    letGo();
    if (router.canGoBack()) router.back();
    else router.replace('/account');
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <Button title="Save changes" onPress={save} loading={busy === 'save'} disabled={busy === 'photo'} />
        </>
      }>
      <Row gap={16}>
        <Press feel="round" to={0.95} onPress={() => photo('library')} accessibilityRole="button" accessibilityLabel={tr('Change photo from gallery')} style={{ borderRadius: 40 }}>
          <Avatar name={name || '?'} url={avatar} size={80} />
        </Press>
        <View style={{ flex: 1, gap: 8 }}>
          <Row gap={8} wrap>
            {canTakePhoto ? <Button title="Take photo" icon="camera-outline" kind="secondary" size="sm" full={false} onPress={() => photo('camera')} loading={busy === 'photo'} /> : null}
            <Button
              title={canTakePhoto ? 'Gallery' : 'Choose a photo'}
              icon="images-outline"
              kind="secondary"
              size="sm"
              full={false}
              onPress={() => photo('library')}
              loading={!canTakePhoto && busy === 'photo'}
              disabled={busy === 'photo'}
            />
          </Row>
          <T v="caption">A clear photo of your face helps families and carers trust you.</T>
        </View>
      </Row>
      <View onLayout={at('you')}>
        <Section title="Your details">
          <Field
            ref={nameBox}
            label="Full name"
            icon="person-outline"
            value={name}
            onChangeText={typing(setName, 'name')}
            autoComplete="name"
            maxLength={80}
            error={bad.name}
            editable={!nameLocked}
            hint={nameLocked ? 'Checked against your NIC. Write to support if it needs to change.' : undefined}
          />
          <Field
            ref={phoneBox}
            label="Mobile number"
            icon="call-outline"
            value={phone}
            onChangeText={typing(setPhone, 'phone')}
            keyboardType="phone-pad"
            maxLength={20}
            hint={repeatCare ? 'Shared only with the person you are booked with, until a day after the visit.' : 'Shared only with the person you are booked with.'}
            error={bad.phone}
            autoComplete="tel"
          />
        </Section>
      </View>
      <View onLayout={at('emergency')}>
        <Section title="Emergency contact">
          <T v="small" style={{ marginTop: -4 }}>
            Someone we can call if something happens. Your carer sees this during a booking, in case they cannot reach you.
          </T>
          <Field ref={eNameBox} label="Name and relationship" value={eName} onChangeText={typing(setEName, 'eName', 'ePhone')} placeholder="For example Nimal (brother)" maxLength={80} error={bad.eName} />
          <Field ref={ePhoneBox} label="Phone" value={ePhone} onChangeText={typing(setEPhone, 'eName', 'ePhone')} keyboardType="phone-pad" maxLength={20} placeholder="077 123 4567" error={bad.ePhone} returnKeyType="done" onSubmitEditing={save} />
        </Section>
      </View>
      <T v="caption">To change your email, contact support.</T>
    </Screen>
  );
}
