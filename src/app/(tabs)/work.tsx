import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { JobCard, TabHeader } from '@/components/care-cards';
import { Banner, Button, Card, Chips, EmptyState, KeyValue, Loading, Pill, Row, Screen, Segmented, T, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { APPLICATION_STATUS_TEXT, PROVIDER_TYPES, formatWhen, typeInfo, type NearbyRequest, type Provider, type ProviderType } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';

type Sort = 'near' | 'new' | 'pay';

export default function Work() {
  const { profile, refreshProfile } = useAuth();
  const uid = profile?.id ?? null;
  const [tab, setTab] = useState<'open' | 'offered'>('open');
  const [type, setType] = useState<ProviderType | 'all'>('all');
  const [sort, setSort] = useState<Sort>('near');

  const { data, setData, refreshing, refresh } = useData<{ provider: Provider | null; jobs: NearbyRequest[] }>(
    async () => {
      const p = must(await supabase.from('providers').select('*').eq('id', uid).maybeSingle()) as Provider | null;
      const jobs = p?.status === 'approved' ? (must(await supabase.rpc('nearby_requests')) as NearbyRequest[]) : [];
      return { provider: p, jobs };
    },
    [uid],
    { live: uid }
  );

  if (!data) return <Loading />;
  const p = data.provider;

  if (!p || p.status !== 'approved') {
    const steps = [
      { done: !!p, label: 'Fill in your profile and type of work' },
      { done: !!p && p.status !== 'draft', label: 'Add NIC, selfie, Grama Niladhari certificate and qualifications' },
      { done: !!p && ['submitted', 'under_review'].includes(p.status), label: 'Send for review' },
      { done: false, label: 'Get approved and see jobs near you' },
    ];
    return (
      <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
        <TabHeader title="Jobs" />
        {p?.status === 'changes_requested' ? <Banner tone="warn" icon="alert-circle" title="Changes needed" body={p.review_note ?? 'Open your application to see what to fix.'} /> : null}
        {p?.status === 'rejected' || p?.status === 'suspended' ? (
          <Banner tone="danger" icon="close-circle" title={APPLICATION_STATUS_TEXT[p.status]} body={p.review_note ?? 'Contact support if you think this is a mistake.'} />
        ) : null}
        <Card>
          <T v="h2">{p ? APPLICATION_STATUS_TEXT[p.status] : 'Work with Lotus Link'}</T>
          <T v="small">
            {p?.status === 'submitted' || p?.status === 'under_review'
              ? `Sent ${p.submitted_at ? formatWhen(p.submitted_at) : ''}. We check documents and call your references, usually within 2 working days.`
              : 'Care workers, patient attendants and helpers can apply. Once approved you get alerts for requests near you and choose the ones you want.'}
          </T>
          <View style={{ gap: 10, marginTop: 6 }}>
            {steps.map((s, i) => (
              <Row key={i} gap={10}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: s.done ? colors.primary : colors.surfaceAlt,
                    borderWidth: s.done ? 0 : 1.5,
                    borderColor: colors.lineStrong,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <T v="caption" color={s.done ? colors.white : colors.muted}>
                    {s.done ? '✓' : i + 1}
                  </T>
                </View>
                <T v="body" style={{ flex: 1 }} color={s.done ? colors.ink : colors.inkSoft}>
                  {s.label}
                </T>
              </Row>
            ))}
          </View>
        </Card>
        <Button title={p ? 'Open my application' : 'Start my application'} icon="document-text" onPress={() => router.push('/provider/apply')} />
        <Card tone="cream" style={{ borderWidth: 1, borderColor: colors.line }}>
          <T v="h3">What you need</T>
          <KeyValue icon="id-card-outline" k="Identity" v="NIC (front and back) and a selfie" />
          <KeyValue icon="document-outline" k="Character" v="Grama Niladhari character certificate" />
          <KeyValue icon="school-outline" k="Care workers" v="A care or nursing qualification, such as NVQ Level 3 or 4" />
          <KeyValue icon="people-outline" k="References" v="Two people who have seen your work" />
          <KeyValue icon="shield-checkmark-outline" k="Optional" v="Police clearance certificate, for an extra badge" />
        </Card>
        {p?.status === 'approved' ? null : (
          <Button
            title="Back to family mode"
            kind="ghost"
            onPress={async () => {
              await supabase.from('profiles').update({ mode: 'family' }).eq('id', uid);
              await refreshProfile();
              router.replace('/(tabs)');
            }}
          />
        )}
      </Screen>
    );
  }

  async function setAvailable(v: boolean) {
    setData({ ...data!, provider: { ...p!, available_now: v } });
    await supabase.from('providers').update({ available_now: v }).eq('id', p!.id);
    refresh();
  }

  const myTypes = PROVIDER_TYPES.filter((t) => p.types.includes(t.value));
  let list = data.jobs.filter((j) => (tab === 'offered' ? j.my_response === 'interested' : j.my_response !== 'interested'));
  if (type !== 'all') list = list.filter((j) => j.provider_type === type);
  list = [...list].sort((a, b) =>
    Number(b.is_direct) - Number(a.is_direct) ||
    (sort === 'near' ? a.distance_km - b.distance_km : sort === 'new' ? (a.created_at < b.created_at ? 1 : -1) : (b.budget_amount ?? 0) - (a.budget_amount ?? 0))
  );
  const offered = data.jobs.filter((j) => j.my_response === 'interested').length;

  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      <TabHeader
        title="Jobs near you"
        subtitle={`Within ${p.radius_km} km of ${p.town || p.district}`}
        right={
          <Row gap={6}>
            <Pill text={p.available_now ? 'On' : 'Off'} tone={p.available_now ? 'ok' : 'grey'} />
            <Toggle value={p.available_now} onChange={setAvailable} label="Available for new jobs" />
          </Row>
        }
      />
      <Segmented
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
          options={[{ value: 'all' as const, label: 'All types' }, ...myTypes.map((t) => ({ value: t.value, label: t.plural, icon: typeInfo(t.value).icon }))]}
          value={type}
          onChange={setType}
        />
      ) : null}
      <Chips
        scroll
        options={[
          { value: 'near' as Sort, label: 'Nearest', icon: 'navigate-outline' as const },
          { value: 'new' as Sort, label: 'Newest', icon: 'time-outline' as const },
          { value: 'pay' as Sort, label: 'Best pay', icon: 'cash-outline' as const },
        ]}
        value={sort}
        onChange={setSort}
      />
      {!p.available_now ? <Banner tone="warn" icon="moon" title="You are off" body="You can still see requests, but you won't get new alerts until you turn availability on." /> : null}
      {list.length ? (
        list.map((j) => <JobCard key={j.id} j={j} />)
      ) : (
        <Card>
          <EmptyState
            icon={tab === 'offered' ? 'hand-left-outline' : 'notifications-outline'}
            title={tab === 'offered' ? 'No open offers' : 'No requests near you right now'}
            body={tab === 'offered' ? 'When you offer to help on a request, it shows here until the family decides.' : 'We will alert you when a family nearby needs help. You can widen your travel distance in your profile.'}
            action={tab === 'offered' ? undefined : 'Edit my carer profile'}
            onAction={() => router.push('/provider/apply')}
          />
        </Card>
      )}
    </Screen>
  );
}
