import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DoctorsSoon } from '@/components/doctors-soon';
import { Banner, Button, Card, EmptyState, ErrorState, Group, ListRow, Loading, notify, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatLkr, placeText, plural, whenText } from '@/lib/care';
import { openSampleDesk } from '@/lib/demo-doctors';
import { myDesk, specialtyLabel, useDoctors, useDoctorsSoon, type Desk } from '@/lib/doctors';
import { useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { isDemo } from '@/lib/supabase';

/** "For doctors": apply once, list the clinics, add the days, and run each evening's line from here. */
export default function MyClinic() {
  const { profile } = useAuth();
  const known = useDoctors() !== undefined;
  const soon = useDoctorsSoon();
  const { data, error, reload, refreshing, refresh } = useData<Desk>(myDesk, [], { live: profile?.id ?? null, wait: !profile || !known || soon });

  if (soon) return <DoctorsSoon clinic />;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (!data.doctor) return <Welcome onSample={reload} />;

  const { doctor, places, sessions } = data;
  const listed = doctor.status === 'approved';
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 4 }}>
        <T v="title" header raw>
          {doctor.full_name}
        </T>
        <T v="small">
          {specialtyLabel(doctor.specialty)}
          {' · '}
          {trf('SLMC number {0}', doctor.slmc_no)}
        </T>
      </View>

      {listed ? null : doctor.status === 'submitted' ? (
        <Banner tone="info" icon="time-outline" title="We are checking your SLMC number" body="You get an alert when it is done. You can add your clinics now." />
      ) : (
        <Card tone="warn">
          <T v="h3">{doctor.status === 'changes_requested' ? 'Please change something' : 'Your clinic is not listed'}</T>
          {doctor.review_note ? <T raw>{doctor.review_note}</T> : null}
          {doctor.status === 'changes_requested' ? <Button title="Change my details" kind="secondary" size="md" onPress={() => router.push('/desk/join')} /> : null}
        </Card>
      )}

      {listed ? (
        <Section
          title="Sessions"
          action={sessions.length ? 'Add' : undefined}
          actionLabel="Add a session"
          onAction={() => (places.length ? router.push('/desk/add') : notify('Add a clinic first', 'Then you can add the days you are there.'))}>
          <Group>
            {sessions.length ? (
              sessions.map((s) => (
                <ListRow
                  key={s.id}
                  icon={s.arrived_at ? 'radio-button-on' : 'calendar-outline'}
                  title={whenText(s.starts_at)}
                  subtitle={`${s.place_name} · ${s.arrived_at ? tr(plural(s.waiting, 'person waiting', 'people waiting')) : trf('{0} of {1} numbers taken', s.taken, s.max_patients)}`}
                  onPress={() => router.push(`/desk/${s.id}`)}
                />
              ))
            ) : (
              <EmptyState
                icon="calendar-outline"
                title="No sessions yet"
                body="Add the days and times you are at the clinic. Families can take numbers right away."
                action="Add a session"
                onAction={() => router.push(places.length ? '/desk/add' : '/desk/place')}
              />
            )}
          </Group>
        </Section>
      ) : null}

      <Section title="My clinics">
        <Group>
          {places.map((p) => (
            <ListRow
              key={p.id}
              icon="business-outline"
              title={p.name}
              subtitle={[placeText([p.address], p.district ?? ''), p.fee != null ? formatLkr(p.fee) : null].filter(Boolean).join(' · ')}
              accessibilityLabel={`${p.name}, ${tr('Change this clinic')}`}
              onPress={() => router.push(`/desk/place?id=${p.id}`)}
            />
          ))}
          <ListRow icon="add" title="Add a clinic" onPress={() => router.push('/desk/place')} />
        </Group>
      </Section>
    </Screen>
  );
}

function Welcome({ onSample }: { onSample: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  async function sample() {
    setBusy(true);
    openSampleDesk();
    await onSample();
    setBusy(false);
  }
  return (
    <Screen
      footer={
        <>
          <Button title="List my clinic" icon="add" onPress={() => router.push('/desk/join')} />
          {isDemo ? <Button title="Open a sample clinic" kind="secondary" loading={busy} onPress={sample} /> : null}
        </>
      }>
      <T v="title" header>
        Run your clinic from a phone
      </T>
      <T>Two taps run the evening: “The doctor is here” and “Next”. Families wait at home and come when their turn is near.</T>
      <Group>
        <ListRow icon="ticket-outline" title="Numbers for everyone" subtitle="People at home take one in the app. Walk-ins get one at the counter." />
        <ListRow icon="people-outline" title="A calmer waiting room" subtitle="Everyone sees the real time, also when you are late." />
        <ListRow icon="shield-checkmark-outline" title="Checked doctors only" subtitle="We look up your SLMC number before you are listed. There are no ratings and no paid places." />
      </Group>
    </Screen>
  );
}
