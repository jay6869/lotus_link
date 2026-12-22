import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Chips, confirm, EmptyState, ErrorState, Figures, Group, Loading, notify, Pill, Row, Screen, Section, T } from '@/components/ui';
import { APPLICATION_STATUS_TEXT, timeAgo, typeTitle, type AdminStats, type ApplicationStatus, type Provider } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { colors } from '@/theme';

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
        supabase.from('providers').select('*, profile:profiles!providers_id_fkey(full_name, phone)').in('status', statuses).order('submitted_at', { ascending: true }).limit(100),
        supabase.from('reports').select('*, reported:profiles!reports_reported_id_fkey(full_name)').eq('resolved', false).order('created_at', { ascending: false }).limit(50),
      ]);
      return { stats: must(s) as AdminStats, items: (must(p) ?? []) as Item[], reports: (must(r) ?? []) as Report[] };
    },
    [filter]
  );

  if (!data && error) return <ErrorState title="Reviewers only" message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading reviewer dashboard" />;
  const { stats } = data;

  async function resolve(id: string) {
    if (!(await confirm('Mark this report resolved?', 'It leaves the open list. Do this only after you have followed up with both sides.', 'Mark resolved'))) return;
    const { error: e } = await supabase.from('reports').update({ resolved: true }).eq('id', id);
    if (e) notify('Not saved', errorText(e));
    reload();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Group>
        <View style={{ padding: 16, gap: 16 }}>
          <Figures
            items={[
              { value: String(stats.to_review), label: 'To review' },
              { value: String(stats.open_reports), label: stats.open_reports === 1 ? 'Open report' : 'Open reports' },
              { value: String(stats.approved), label: 'Approved carers' },
            ]}
          />
          <Figures
            items={[
              { value: String(stats.open_requests), label: 'Open requests' },
              { value: String(stats.active_bookings), label: 'Active bookings' },
              { value: String(stats.completed_bookings), label: 'Completed' },
            ]}
          />
        </View>
      </Group>

      <Section title="Carer applications">
        <Chips scroll options={FILTERS} value={filter} onChange={setFilter} />
        {data.items.length === 0 ? (
          <Group>
            <EmptyState icon="checkmark-done-circle-outline" title="Nothing here" body={filter === 'todo' ? 'All applications are reviewed.' : undefined} />
          </Group>
        ) : (
          <Group inset={72}>
            {data.items.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => router.push(`/admin/${p.id}`)}
                accessibilityRole="button"
                accessibilityLabel={[p.profile?.full_name || 'No name', APPLICATION_STATUS_TEXT[p.status], p.types.map(typeTitle).join(', '), p.district, p.submitted_at ? `sent ${timeAgo(p.submitted_at)}` : null].filter(Boolean).join(', ')}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, pressed && { backgroundColor: colors.pressed }]}>
                <Avatar name={p.profile?.full_name || '?'} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T v="h3">{p.profile?.full_name || 'No name'}</T>
                  <T v="small">
                    {p.types.map(typeTitle).join(', ')} · {p.district}
                  </T>
                  <Row gap={8} wrap>
                    <Pill text={APPLICATION_STATUS_TEXT[p.status]} tone={p.status === 'approved' ? 'ok' : p.status === 'submitted' ? 'warn' : 'grey'} />
                    {p.submitted_at ? <T v="caption">Sent {timeAgo(p.submitted_at)}</T> : null}
                  </Row>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </Group>
        )}
      </Section>

      <Section title={`Open reports (${data.reports.length})`}>
        {data.reports.length === 0 ? (
          <T v="small">No open reports.</T>
        ) : (
          <Group>
            {data.reports.map((r) => (
              <View key={r.id} style={{ padding: 16, gap: 8 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={8}>
                  <T v="h3" style={{ flex: 1 }}>
                    About {r.reported?.full_name ?? 'someone'}
                  </T>
                  <T v="caption">{timeAgo(r.created_at)}</T>
                </Row>
                <T>{r.reason}</T>
                <Row gap={8} wrap>
                  {r.booking_id ? <Button title="Open booking" kind="secondary" size="sm" full={false} onPress={() => router.push(`/booking/${r.booking_id}`)} /> : null}
                  <Button title="Mark resolved" kind="soft" size="sm" full={false} icon="checkmark" onPress={() => resolve(r.id)} />
                </Row>
              </View>
            ))}
          </Group>
        )}
      </Section>
    </Screen>
  );
}
