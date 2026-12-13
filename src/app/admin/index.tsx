import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, Chips, EmptyState, Loading, Pill, Row, Screen, Section, Stat, T } from '@/components/ui';
import { APPLICATION_STATUS_TEXT, timeAgo, typeTitle, type AdminStats, type ApplicationStatus, type Provider } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

type Item = Provider & { submitted_at: string | null; profile: { full_name: string; phone: string } };
type Report = { id: string; reason: string; created_at: string; booking_id: string | null; resolved: boolean; reported: { full_name: string } | null };

const FILTERS: { value: string; label: string; statuses: ApplicationStatus[] }[] = [
  { value: 'todo', label: 'To review', statuses: ['submitted', 'under_review'] },
  { value: 'changes', label: 'Waiting on carer', statuses: ['changes_requested'] },
  { value: 'approved', label: 'Approved', statuses: ['approved'] },
  { value: 'closed', label: 'Rejected / suspended', statuses: ['rejected', 'suspended'] },
];

export default function AdminHome() {
  const [filter, setFilter] = useState('todo');

  const { data, refreshing, refresh, reload, error } = useData<{ stats: AdminStats; items: Item[]; reports: Report[] }>(
    async () => {
      const statuses = FILTERS.find((f) => f.value === filter)!.statuses;
      const [s, p, r] = await Promise.all([
        supabase.rpc('admin_stats'),
        supabase.from('providers').select('*, profile:profiles(full_name, phone)').in('status', statuses).order('submitted_at', { ascending: true }).limit(100),
        supabase.from('reports').select('*, reported:profiles!reports_reported_id_fkey(full_name)').eq('resolved', false).order('created_at', { ascending: false }).limit(50),
      ]);
      return { stats: must(s) as AdminStats, items: (must(p) ?? []) as Item[], reports: (must(r) ?? []) as Report[] };
    },
    [filter]
  );

  if (error) {
    return (
      <Screen>
        <EmptyState icon="lock-closed" title="Reviewers only" body={error} />
      </Screen>
    );
  }
  if (!data) return <Loading />;
  const { stats } = data;

  async function resolve(id: string) {
    await supabase.from('reports').update({ resolved: true }).eq('id', id);
    reload();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Row gap={10}>
        <Stat label="To review" value={String(stats.to_review)} icon="hourglass" tone="warn" />
        <Stat label="Approved carers" value={String(stats.approved)} icon="shield-checkmark" tone="ok" />
        <Stat label="Open reports" value={String(stats.open_reports)} icon="flag" tone="danger" />
      </Row>
      <Row gap={10}>
        <Stat label="Open requests" value={String(stats.open_requests)} icon="megaphone" tone="info" />
        <Stat label="Active bookings" value={String(stats.active_bookings)} icon="calendar" tone="sage" />
        <Stat label="Completed" value={String(stats.completed_bookings)} icon="checkmark-done" tone="grey" />
      </Row>

      <Section title="Carer applications">
        <Chips scroll options={FILTERS} value={filter} onChange={setFilter} />
        {data.items.length === 0 ? (
          <Card>
            <EmptyState icon="checkmark-done-circle" title="Nothing here" body={filter === 'todo' ? 'All applications are reviewed. Nice work.' : undefined} />
          </Card>
        ) : (
          data.items.map((p) => (
            <Card key={p.id} onPress={() => router.push(`/admin/${p.id}`)}>
              <Row gap={12}>
                <Avatar name={p.profile?.full_name || '?'} size={44} />
                <View style={{ flex: 1 }}>
                  <T v="h3">{p.profile?.full_name || 'No name'}</T>
                  <T v="small">
                    {p.types.map(typeTitle).join(', ')} · {p.district}
                  </T>
                </View>
                <Pill text={APPLICATION_STATUS_TEXT[p.status]} tone={p.status === 'approved' ? 'ok' : p.status === 'submitted' ? 'warn' : 'grey'} />
              </Row>
              {p.submitted_at ? <T v="caption">Sent {timeAgo(p.submitted_at)}</T> : null}
            </Card>
          ))
        )}
      </Section>

      <Section title={`Reports (${data.reports.length})`}>
        {data.reports.length === 0 ? (
          <T v="small">No open reports.</T>
        ) : (
          data.reports.map((r) => (
            <Card key={r.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="h3">About {r.reported?.full_name ?? 'someone'}</T>
                <T v="caption">{timeAgo(r.created_at)}</T>
              </Row>
              <T>{r.reason}</T>
              <Row>
                {r.booking_id ? <Button title="Open booking" kind="secondary" size="sm" full={false} onPress={() => router.push(`/booking/${r.booking_id}`)} /> : null}
                <Button title="Mark resolved" kind="soft" size="sm" full={false} icon="checkmark" onPress={() => resolve(r.id)} />
              </Row>
            </Card>
          ))
        )}
      </Section>
    </Screen>
  );
}
