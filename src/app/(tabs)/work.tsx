import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ApplicationStatusPanel } from '@/components/application-status';
import { AvailabilityRow, JobRow, TabHeader } from '@/components/care-cards';
import { Chips, EmptyState, ErrorState, Group, KeyValue, Loading, Screen, ScreenList, Section, Segmented, TextLink } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useAvailability } from '@/lib/availability';
import { PROVIDER_TYPES, payPerDay, startPassed, type NearbyRequest, type Provider, type ProviderType } from '@/lib/care';
import { must, useData, useEvery } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

type Sort = 'near' | 'new' | 'pay';

export default function Work() {
  const { profile, setMode } = useAuth();
  const uid = profile?.id ?? null;
  const [tab, setTab] = useState<'open' | 'offered'>('open');
  const [type, setType] = useState<ProviderType | 'all'>('all');
  const [sort, setSort] = useState<Sort>('near');

  const { data, error, refreshing, refresh, reload } = useData<{ provider: Provider | null; jobs: NearbyRequest[] }>(
    async () => {
      const p = must(await supabase.from('providers').select('*').eq('id', uid).maybeSingle()) as Provider | null;
      const jobs = p?.status === 'approved' ? (must(await supabase.rpc('nearby_requests')) as NearbyRequest[]).filter((j) => !startPassed(j)) : [];
      return { provider: p, jobs };
    },
    [uid],
    { live: uid, wait: !uid }
  );
  const p = data?.provider ?? null;
  const availability = useAvailability(p?.id ?? null, p?.available_now, reload);
  useEvery(p?.status === 'approved' ? 60000 : null, reload);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading jobs" />;

  if (!p || p.status !== 'approved') {
    return (
      <Screen tab refreshing={refreshing} onRefresh={refresh}>
        <TabHeader title="Jobs" />
        <ApplicationStatusPanel p={p} />
        <Section title="What you need">
          <Group>
            {[
              { icon: 'id-card-outline' as const, k: 'Identity', v: 'NIC (front and back) and a selfie' },
              { icon: 'document-outline' as const, k: 'Character', v: 'Grama Niladhari character certificate' },
              { icon: 'school-outline' as const, k: 'Care workers', v: 'A care or nursing qualification, such as NVQ Level 3 or 4' },
              { icon: 'people-outline' as const, k: 'References', v: 'Two people who have seen your work' },
              { icon: 'shield-checkmark-outline' as const, k: 'Optional', v: 'Police clearance certificate, for an extra badge' },
            ].map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={x.v} />
              </View>
            ))}
          </Group>
        </Section>
        <View style={{ alignItems: 'flex-start' }}>
          <TextLink
            title="Back to family mode"
            onPress={async () => {
              await setMode('family');
              router.replace('/(tabs)');
            }}
          />
        </View>
      </Screen>
    );
  }

  const myTypes = PROVIDER_TYPES.filter((t) => p.types.includes(t.value));
  let list = data.jobs.filter((j) => (tab === 'offered' ? j.my_response === 'interested' : j.my_response !== 'interested'));
  const otherTypes = type !== 'all' && list.length > 0;
  if (type !== 'all') list = list.filter((j) => j.provider_type === type);
  list = [...list].sort(
    (a, b) =>
      Number(b.is_direct) - Number(a.is_direct) ||
      (sort === 'near' ? a.distance_km - b.distance_km : sort === 'new' ? (a.created_at < b.created_at ? 1 : -1) : payPerDay(b) - payPerDay(a))
  );
  const offered = data.jobs.filter((j) => j.my_response === 'interested').length;

  return (
    <ScreenList
      tab
      data={list}
      keyExtractor={(j) => j.id}
      refreshing={refreshing}
      onRefresh={refresh}
      renderItem={(j) => <JobRow j={j} />}
      header={
        <>
          <TabHeader title="Jobs near you" subtitle={`Within ${p.radius_km} km of ${p.town || p.district}`} />
          <AvailabilityRow a={availability} />
          <Segmented
            label="Show"
            options={[
              { value: 'open', label: 'Open requests', count: data.jobs.length - offered },
              { value: 'offered', label: 'My offers', count: offered },
            ]}
            value={tab}
            onChange={setTab}
          />
          {myTypes.length > 1 ? (
            <Chips
              scroll
              label="Type"
              options={[{ value: 'all' as const, label: 'All types' }, ...myTypes.map((t) => ({ value: t.value, label: t.plural }))]}
              value={type}
              onChange={setType}
            />
          ) : null}
          <Chips
            scroll
            label="Sort by"
            options={[
              { value: 'near' as Sort, label: 'Nearest' },
              { value: 'new' as Sort, label: 'Newest' },
              { value: 'pay' as Sort, label: 'Best pay' },
            ]}
            value={sort}
            onChange={setSort}
          />
        </>
      }
      empty={
        <Group>
          {otherTypes ? (
            <EmptyState icon="funnel-outline" title="Nothing of this type" body="There are requests of another type of work." action="Show all types" onAction={() => setType('all')} />
          ) : (
            <EmptyState
              icon={tab === 'offered' ? 'hand-left-outline' : 'notifications-outline'}
              title={tab === 'offered' ? 'No open offers' : 'No requests near you right now'}
              body={
                tab === 'offered'
                  ? 'When you offer to help on a request, it shows here until the family decides.'
                  : availability.value
                    ? 'We will alert you when a family nearby needs help. You can travel further: change it in your carer details.'
                    : 'Turn on availability to receive nearby requests. You can also change how far you travel in your carer details.'
              }
              action={tab === 'offered' ? undefined : 'My carer details'}
              onAction={() => router.push('/provider/apply')}
            />
          )}
        </Group>
      }
    />
  );
}
