import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { AlertsRow } from '@/components/alerts';
import { LanguageSwitch } from '@/components/language';
import { TabHeader } from '@/components/care-cards';
import { Press } from '@/components/motion';
import { Avatar, confirm, Group, ListRow, notify, Screen, Section, Segmented, Sign, T } from '@/components/ui';
import { useAuth, type Mode } from '@/lib/auth';
import { APPLICATION_STATUS_TEXT, type MyBooking } from '@/lib/care';
import { useDoctors } from '@/lib/doctors';
import { trf, useLang } from '@/lib/i18n';
import { closeMyPharmacy, usePharmacies } from '@/lib/pharmacy';
import { showPhone } from '@/lib/phone';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { deleteMyFiles } from '@/lib/upload';
import { colors } from '@/theme';

export default function Account() {
  const { profile, session, providerStatus, setMode, signOut } = useAuth();
  const lang = useLang();
  const doctors = useDoctors();
  const pharmacies = usePharmacies();
  const [busy, setBusy] = useState<'out' | 'delete' | null>(null);
  // "Edit" is a long word in Sinhala and Tamil. On a small phone the name needs the room, and the arrow says enough.
  const roomy = useWindowDimensions().width >= (lang === 'en' ? 340 : 380);
  if (!profile) return null;
  const carer = profile.mode === 'carer';
  const reviewer = profile.mode === 'reviewer';

  async function switchMode(m: Mode) {
    const problem = await setMode(m);
    if (problem) return notify('Not changed', problem);
    if (m === 'carer' && !providerStatus) router.push('/provider/apply');
  }

  // The root layout opens the sign-in screen as soon as nobody is signed in.
  async function leave() {
    if (busy) return;
    setBusy('out');
    await signOut();
  }

  async function deleteAccount() {
    if (busy || !profile) return;
    setBusy('delete');
    const { data, error: e } = await supabase.rpc('my_bookings');
    setBusy(null);
    if (e) return notify('Could not delete', errorText(e));
    // Deleting takes the bookings with it, and the other person would never hear why.
    if (((data ?? []) as MyBooking[]).some((b) => b.status === 'confirmed' || b.status === 'in_progress')) {
      notify('You still have a booking', 'Finish it or cancel it first, so the other person is told. Then you can delete your account.');
      return router.navigate('/bookings');
    }
    const yes = await confirm(
      'Delete your account?',
      'This removes your profile and everything that belongs to it for good: requests, bookings, messages, photos and applications. It cannot be undone.',
      'Delete my account',
      true
    );
    if (!yes) return;
    setBusy('delete');
    try {
      // A carer's checked documents can't be removed one by one. Taking the application back lets them go.
      // (PGRST202: a database from before this step existed. There the files go as they are.)
      const { error: kept } = await supabase.rpc('withdraw_my_application');
      if (kept && kept.code !== 'PGRST202') throw kept;
      if (pharmacies) await closeMyPharmacy();
      await deleteMyFiles(profile.id);
      const { error } = await supabase.rpc('delete_my_account');
      if (error) throw error;
    } catch (err) {
      setBusy(null);
      return notify('Could not delete', errorText(err));
    }
    await signOut();
    notify('Account deleted', 'Your account and everything linked to it is gone.');
  }

  return (
    <Screen tab>
      <TabHeader title="Profile" />
      <Group>
        <Press
          feel="row"
          onPress={() => router.push('/profile/edit')}
          accessibilityRole="button"
          accessibilityLabel={trf('{0}. Edit profile', profile.full_name)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
          <Avatar name={profile.full_name} url={profile.avatar_url} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{profile.full_name}</T>
            {/* A long address breaks before the @, not in the middle of a word. */}
            <T v="small" raw>
              {session?.user.email?.replace('@', '\u200B@')}
            </T>
            {profile.phone ? <T v="small">{showPhone(profile.phone)}</T> : null}
          </View>
          {roomy ? (
            <T v="smallStrong" color={colors.primary}>
              Edit
            </T>
          ) : null}
          <Sign name="chevron-forward" size={18} color={colors.muted} />
        </Press>
      </Group>

      <Section title="Use Lotus Link as">
        <Segmented<Mode>
          label="Use Lotus Link as"
          options={[
            { value: 'family', label: 'Family' },
            { value: 'carer', label: 'Carer' },
            ...(profile.is_admin ? [{ value: 'reviewer' as const, label: 'Reviewer' }] : []),
          ]}
          value={profile.mode}
          onChange={switchMode}
        />
        <T v="small">
          {reviewer ? 'Reviewer mode is for approving carers and following up reports.' : carer ? 'Carer mode shows jobs near you and your work bookings.' : 'Family mode is for finding and booking care.'} You can switch any time.
        </T>
      </Section>

      {reviewer ? null : (
        <Group inset={52}>
          {carer || providerStatus ? (
            <ListRow
              icon="document-text-outline"
              title={providerStatus === 'approved' ? 'My carer details' : 'My carer application'}
              subtitle={providerStatus === 'approved' ? 'Services, prices, area and documents' : providerStatus ? APPLICATION_STATUS_TEXT[providerStatus] : 'Not started'}
              onPress={() => router.push('/provider/apply')}
            />
          ) : null}
          {providerStatus === 'approved' ? <ListRow icon="eye-outline" title="My public carer profile" subtitle="What families see" onPress={() => router.push(`/carer/${profile.id}`)} /> : null}
          {carer && providerStatus === 'approved' ? <ListRow icon="stats-chart-outline" title="My work record" subtitle="Visits and earnings by month" onPress={() => router.push('/record')} /> : null}
          {!carer ? <ListRow icon="heart-outline" title="Saved carers" onPress={() => router.push('/saved')} /> : null}
          <ListRow
            icon="alert-circle-outline"
            title="Emergency contact"
            subtitle={[profile.emergency_name, showPhone(profile.emergency_phone)].filter(Boolean).join(' · ') || 'Not added'}
            onPress={() => router.push('/profile/edit')}
          />
          {!carer && !providerStatus ? <ListRow icon="medkit-outline" title="Become a carer" subtitle="Earn by caring for people near you" onPress={() => switchMode('carer')} /> : null}
          {!carer && doctors ? <ListRow icon="business-outline" title="For doctors: my clinic" subtitle="Give out numbers and run the line from a phone" onPress={() => router.push('/desk')} /> : null}
          {!carer && pharmacies ? <ListRow icon="storefront-outline" title="For pharmacies: my counter" subtitle="Answer families nearby and keep their medicines ready" onPress={() => router.push('/counter')} /> : null}
        </Group>
      )}

      <AlertsRow mode={profile.mode} />

      <Section title="Language">
        <LanguageSwitch onChange={() => setTimeout(() => router.navigate('/account'), 50)} />
        {lang !== 'en' ? <T v="small">Translations are new. If something reads wrong, tell us from Help.</T> : null}
      </Section>

      <Group inset={52}>
        <ListRow icon="help-buoy-outline" title="Help and safety" onPress={() => router.push('/help')} />
        <ListRow icon="lock-closed-outline" title="Privacy and your data" onPress={() => router.push('/privacy')} />
        {pharmacies ? <ListRow icon="ban-outline" title="Blocked people" onPress={() => router.push('/blocked')} /> : null}
        <ListRow icon="document-text-outline" title="Terms of use" onPress={() => router.push('/terms')} />
      </Group>

      <Group inset={52}>
        {session?.user.email ? <ListRow icon="key-outline" title="Change password" onPress={() => router.push('/reset-password')} /> : null}
        <ListRow icon="log-out-outline" title={busy === 'out' ? 'Signing out' : 'Sign out'} onPress={leave} right={<View />} />
        <ListRow icon="trash-outline" title={busy === 'delete' ? 'Deleting your account' : 'Delete my account'} subtitle="Removes your data for good" onPress={deleteAccount} danger right={<View />} />
      </Group>

      <View style={{ gap: 2 }}>
        <T v="caption" center>
          Lotus Link {Constants.expoConfig?.version ?? ''}
          {isDemo ? ' · demo mode' : ''}
        </T>
        <T v="caption" center>
          Made in Sri Lanka
        </T>
      </View>
    </Screen>
  );
}
