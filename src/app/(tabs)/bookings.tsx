import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Badge, Card, Empty, P, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { BOOKING_TEXT, BOOKING_TONE, formatWhen, serviceLabel, typeTitle, type Booking, type CareRequest } from '@/lib/care';
import { supabase } from '@/lib/supabase';

type Row_ = Booking & { request: Pick<CareRequest, 'provider_type' | 'services' | 'start_at' | 'district'> };

export default function Bookings() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Row_[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { data } = await supabase
      .from('bookings')
      .select('*, request:care_requests(provider_type, services, start_at, district)')
      .order('created_at', { ascending: false })
      .limit(50);
    setRows((data as Row_[]) ?? []);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      {rows.length === 0 ? (
        <Empty title="No bookings yet" body="When you choose someone, or a family chooses you, the booking shows here." />
      ) : (
        rows.map((b) => (
          <Card key={b.id} onPress={() => router.push(`/booking/${b.id}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ fontWeight: '700' }}>
                {typeTitle(b.request.provider_type)} · {b.provider_id === profile?.id ? 'you are helping' : 'for you'}
              </P>
              <Badge text={BOOKING_TEXT[b.status]} tone={BOOKING_TONE[b.status]} />
            </Row>
            <P muted>{b.request.services.map(serviceLabel).join(', ')}</P>
            <P muted>
              {b.request.district} · {formatWhen(b.request.start_at)}
            </P>
          </Card>
        ))
      )}
    </Screen>
  );
}
