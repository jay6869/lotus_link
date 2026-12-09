import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Badge, Card, Choice, Empty, P, Row, Screen } from '@/components/ui';
import { APPLICATION_STATUS_TEXT, typeTitle, type ApplicationStatus, type Provider } from '@/lib/care';
import { supabase } from '@/lib/supabase';

type Item = Provider & { submitted_at: string | null; profile: { full_name: string; phone: string } };

const FILTERS: { value: string; label: string; statuses: ApplicationStatus[] }[] = [
  { value: 'todo', label: 'To review', statuses: ['submitted', 'under_review'] },
  { value: 'changes', label: 'Waiting on provider', statuses: ['changes_requested'] },
  { value: 'approved', label: 'Approved', statuses: ['approved'] },
  { value: 'closed', label: 'Rejected / suspended', statuses: ['rejected', 'suspended'] },
];

export default function AdminQueue() {
  const [filter, setFilter] = useState('todo');
  const [items, setItems] = useState<Item[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const statuses = FILTERS.find((f) => f.value === filter)!.statuses;
    const { data } = await supabase
      .from('providers')
      .select('*, profile:profiles(full_name, phone)')
      .in('status', statuses)
      .order('submitted_at', { ascending: true, nullsFirst: false })
      .limit(100);
    setItems((data as Item[]) ?? []);
    setRefreshing(false);
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <Choice options={FILTERS} value={filter} onChange={setFilter} />
      {items.length === 0 ? (
        <Empty title="Nothing here" />
      ) : (
        items.map((p) => (
          <Card key={p.id} onPress={() => router.push(`/admin/${p.id}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ fontWeight: '700' }}>{p.profile.full_name || 'No name'}</P>
              <Badge text={APPLICATION_STATUS_TEXT[p.status]} tone={p.status === 'approved' ? 'sage' : 'grey'} />
            </Row>
            <P muted>
              {p.types.map(typeTitle).join(', ')} · {p.district}
            </P>
            {p.submitted_at ? <P muted>Sent {new Date(p.submitted_at).toLocaleDateString('en-LK')}</P> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
