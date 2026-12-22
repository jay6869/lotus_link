import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AlertsRow } from '@/components/alerts';
import { LanguageSwitch } from '@/components/language';
import { TabHeader } from '@/components/care-cards';
import { Avatar, confirm, Group, ListRow, notify, Screen, Section, Segmented, T } from '@/components/ui';
import { useAuth, type Mode } from '@/lib/auth';
import { APPLICATION_STATUS_TEXT } from '@/lib/care';
import { useLang } from '@/lib/i18n';
import { forgetPushOnSignOut } from '@/lib/push';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

export default function Account() {
  const { profile, session, providerStatus, setMode } = useAuth();
  const lang = useLang();
  if (!profile) return null;
  const carer = profile.mode === 'carer';
  const reviewer = profile.mode === 'reviewer';

  async function switchMode(m: Mode) {
    await setMode(m);
    if (m === 'carer' && !providerStatus) router.push('/provider/apply');
  }

  async function signOut() {
    await forgetPushOnSignOut();
    await supabase.auth.signOut();
    router.replace('/sign-in');
  }

  async function deleteAccount() {
    const yes = await confirm(
      'Delete your account?',
      'This removes your profile, requests, bookings, messages and carer application for good. It cannot be undone.',
      'Delete my account',
      true
    );
    if (!yes) return;
    await forgetPushOnSignOut();
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return notify('Could not delete', errorText(error));
    await supabase.auth.signOut();
    router.replace('/sign-in');
  }

  return (
    <Screen tab>
      <TabHeader title="Profile" />
      <Group>
        <Pressable
          onPress={() => router.push('/profile/edit')}
          accessibilityRole="button"
          accessibilityLabel={`${profile.full_name}. Edit profile`}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }, pressed && { backgroundColor: colors.pressed }]}>
          <Avatar name={profile.full_name} url={profile.avatar_url} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{profile.full_name}</T>
            <T v="small" lines={1}>
              {session?.user.email}
            </T>
            {profile.phone ? <T v="small">{profile.phone}</T> : null}
          </View>
          <T v="smallStrong" color={colors.primary}>
            Edit
          </T>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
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
              title="My carer application"
              subtitle={providerStatus ? APPLICATION_STATUS_TEXT[providerStatus] : 'Not started'}
              onPress={() => router.push('/provider/apply')}
            />
          ) : null}
          {providerStatus === 'approved' ? <ListRow icon="eye-outline" title="My public carer profile" subtitle="What families see" onPress={() => router.push(`/carer/${profile.id}`)} /> : null}
          {carer && providerStatus === 'approved' ? <ListRow icon="stats-chart-outline" title="My work record" subtitle="Visits and earnings by month" onPress={() => router.push('/record')} /> : null}
          {!carer ? <ListRow icon="heart-outline" title="Saved carers" onPress={() => router.push('/saved')} /> : null}
          <ListRow
            icon="alert-circle-outline"
            title="Emergency contact"
            subtitle={profile.emergency_phone ? `${profile.emergency_name ?? ''} · ${profile.emergency_phone}` : 'Not added'}
            onPress={() => router.push('/profile/edit')}
          />
          {!carer && !providerStatus ? <ListRow icon="medkit-outline" title="Become a carer" subtitle="Earn by caring for people near you" onPress={() => switchMode('carer')} /> : null}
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
      </Group>

      <Group inset={52}>
        <ListRow icon="log-out-outline" title="Sign out" onPress={signOut} right={<View />} />
        <ListRow icon="trash-outline" title="Delete my account" subtitle="Removes your data for good" onPress={deleteAccount} danger right={<View />} />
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
