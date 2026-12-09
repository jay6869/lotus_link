import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Badge, Card, Empty, H2, P, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PROVIDER_TYPES, effectiveStatus, formatWhen, serviceLabel, typeTitle, type CareRequest } from '@/lib/care';
import { supabase } from '@/lib/supabase';

const STATUS_TONE = { open: 'sage', filled: 'pink', cancelled: 'grey', expired: 'grey' } as const;
const STATUS_TEXT = { open: 'Looking', filled: 'Booked', cancelled: 'Cancelled', expired: 'Expired' } as const;

export default function FindCare() {
  const { profile } = useAuth();
  const [requests, setRequests] = useState<(CareRequest & { responses: { count: number }[] })[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { data } = await supabase
      .from('care_requests')
      .select('*, responses:request_responses(count)')
      .eq('seeker_id', profile?.id ?? '')
      .order('created_at', { ascending: false })
      .limit(30);
    setRequests((data as typeof requests) ?? []);
    setRefreshing(false);
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <H2>Who do you need?</H2>
      {PROVIDER_TYPES.map((t) => (
        <Card key={t.value} onPress={() => router.push({ pathname: '/request/new', params: { type: t.value } })}>
          <P style={{ fontWeight: '700', fontSize: 17 }}>{t.seekerTitle}</P>
          <P muted>{t.blurb}</P>
        </Card>
      ))}

      <H2>Your requests</H2>
      {requests.length === 0 ? (
        <Empty title="No requests yet" body="Post a request and nearby verified people will respond." />
      ) : (
        requests.map((r) => {
          const st = effectiveStatus(r);
          const count = r.responses?.[0]?.count ?? 0;
          return (
            <Card key={r.id} onPress={() => router.push(`/request/${r.id}`)}>
              <Row style={{ justifyContent: 'space-between' }}>
                <P style={{ fontWeight: '700' }}>{typeTitle(r.provider_type)}</P>
                <Badge text={STATUS_TEXT[st]} tone={STATUS_TONE[st]} />
              </Row>
              <P muted>{r.services.map(serviceLabel).join(', ')}</P>
              <P muted>
                {r.district} · starts {formatWhen(r.start_at)}
              </P>
              {st === 'open' ? <P>{count === 0 ? 'Waiting for responses…' : `${count} interested`}</P> : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}
