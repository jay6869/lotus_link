import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { TabHeader } from '@/components/care-cards';
import { Avatar, Button, Card, confirm, ListRow, notify, Pill, Row, Screen, Segmented, T } from '@/components/ui';
import { useAuth, type Mode } from '@/lib/auth';
import { APPLICATION_STATUS_TEXT } from '@/lib/care';
import { errorText, isDemo, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

export default function Account() {
  const { profile, session, providerStatus, setMode } = useAuth();
  if (!profile) return null;
  const carer = profile.mode === 'carer';

  async function switchMode(m: Mode) {
    await setMode(m);
    if (m === 'carer' && !providerStatus) router.push('/provider/apply');
  }

  async function signOut() {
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
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return notify('Could not delete', errorText(error));
    await supabase.auth.signOut();
    router.replace('/sign-in');
  }

  return (
    <Screen edges={['top']}>
      <TabHeader title="Profile" />
      <Pressable onPress={() => router.push('/profile/edit')} accessibilityRole="button">
        <Card>
          <Row gap={14}>
            <Avatar name={profile.full_name} url={profile.avatar_url} size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h2">{profile.full_name}</T>
              <T v="small">{session?.user.email}</T>
              <T v="small">{profile.phone}</T>
            </View>
            <Pill text="Edit" tone="sage" icon="pencil" />
          </Row>
        </Card>
      </Pressable>

      <Card>
        <T v="label">Use Lotus Link as</T>
        <Segmented
          options={[
            { value: 'family', label: 'Family' },
            { value: 'carer', label: 'Carer' },
          ]}
          value={profile.mode}
          onChange={switchMode}
        />
        <T v="caption">
          {carer ? 'Carer mode shows jobs near you and your work bookings.' : 'Family mode is for finding and booking care.'} You can switch any time.
        </T>
      </Card>

      <Card pad={8} style={{ gap: 0 }}>
        {carer || providerStatus ? (
          <ListRow
            icon="document-text-outline"
            title="My carer application"
            subtitle={providerStatus ? APPLICATION_STATUS_TEXT[providerStatus] : 'Not started'}
            onPress={() => router.push('/provider/apply')}
          />
        ) : null}
        {providerStatus === 'approved' ? <ListRow icon="eye-outline" title="My public carer profile" subtitle="What families see" onPress={() => router.push(`/carer/${profile.id}`)} /> : null}
        {!carer ? <ListRow icon="heart-outline" title="Saved carers" onPress={() => router.push('/saved')} /> : null}
        <ListRow
          icon="alert-circle-outline"
          title="Emergency contact"
          subtitle={profile.emergency_phone ? `${profile.emergency_name ?? ''} · ${profile.emergency_phone}` : 'Not added'}
          onPress={() => router.push('/profile/edit')}
        />
        {!carer && !providerStatus ? <ListRow icon="medkit-outline" title="Become a carer" subtitle="Earn by caring for people near you" onPress={() => switchMode('carer')} /> : null}
      </Card>

      {profile.is_admin ? (
        <Card pad={8} style={{ gap: 0 }}>
          <ListRow icon="shield-checkmark-outline" title="Reviewer dashboard" subtitle="Approve carers, handle reports" onPress={() => router.push('/admin')} />
        </Card>
      ) : null}

      <Card pad={8} style={{ gap: 0 }}>
        <ListRow icon="help-buoy-outline" title="Help and safety" onPress={() => router.push('/help')} />
        <ListRow icon="lock-closed-outline" title="Privacy and your data" onPress={() => router.push('/privacy')} />
        <ListRow icon="language-outline" title="Language" value="English" subtitle="Sinhala and Tamil coming soon" />
      </Card>

      <Button title="Sign out" kind="secondary" icon="log-out-outline" onPress={signOut} />
      <Button title="Delete my account" kind="ghost" onPress={deleteAccount} />
      <T v="caption" center>
        Lotus Link {Constants.expoConfig?.version ?? ''}
        {isDemo ? ' · demo mode' : ''}
      </T>
      <T v="caption" center color={colors.muted}>
        Made in Sri Lanka
      </T>
    </Screen>
  );
}
