import { router } from 'expo-router';
import { useState } from 'react';

import { BookingCard, RequestCard, TabHeader } from '@/components/care-cards';
import { Button, Card, EmptyState, IconButton, Loading, Screen, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { type CareRequest, type MyBooking } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

type Tab = 'upcoming' | 'requests' | 'past';

export default function Bookings() {
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const carer = profile?.mode === 'carer';
  const [tab, setTab] = useState<Tab>('upcoming');

  const { data, refreshing, refresh } = useData<{ bookings: MyBooking[]; requests: (CareRequest & { responses: { count: number }[] })[] }>(
    async () => {
      const [b, r] = await Promise.all([
        supabase.rpc('my_bookings'),
        supabase.from('care_requests').select('*, responses:request_responses(count)').eq('seeker_id', uid).order('created_at', { ascending: false }).limit(50),
      ]);
      return { bookings: must(b) as MyBooking[], requests: (must(r) ?? []) as (CareRequest & { responses: { count: number }[] })[] };
    },
    [uid],
    { live: uid }
  );

  if (!data) return <Loading />;
  const mine = data.bookings.filter((b) => b.role === (carer ? 'carer' : 'family'));
  const upcoming = mine.filter((b) => ['confirmed', 'in_progress'].includes(b.status));
  const past = mine.filter((b) => !['confirmed', 'in_progress'].includes(b.status));
  const requests = data.requests.filter((r) => r.status !== 'filled');

  const options = carer
    ? [
        { value: 'upcoming' as Tab, label: 'Upcoming', count: upcoming.length },
        { value: 'past' as Tab, label: 'Past', count: past.length },
      ]
    : [
        { value: 'upcoming' as Tab, label: 'Upcoming', count: upcoming.length },
        { value: 'requests' as Tab, label: 'Requests', count: requests.filter((r) => r.status === 'open').length },
        { value: 'past' as Tab, label: 'Past' },
      ];
  const current = carer && tab === 'requests' ? 'upcoming' : tab;

  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      <TabHeader
        title="Bookings"
        right={!carer ? <IconButton name="add" label="New request" onPress={() => router.push('/request/new')} bg="#5F7155" color="#FFFFFF" /> : undefined}
      />
      <Segmented options={options} value={current} onChange={setTab} />

      {current === 'upcoming' ? (
        upcoming.length ? (
          upcoming.map((b) => <BookingCard key={b.id} b={b} />)
        ) : (
          <Card>
            <EmptyState
              icon="calendar-outline"
              title="Nothing booked yet"
              body={carer ? 'Offer to help on requests near you. When a family chooses you, the booking shows here.' : 'Post a request and choose from the carers who offer to help.'}
              action={carer ? 'Find jobs' : 'Post a request'}
              onAction={() => router.push(carer ? '/work' : '/request/new')}
            />
          </Card>
        )
      ) : null}

      {current === 'requests' ? (
        requests.length ? (
          <>
            {requests.map((r) => (
              <RequestCard key={r.id} r={r} responses={r.responses?.[0]?.count ?? 0} />
            ))}
          </>
        ) : (
          <Card>
            <EmptyState icon="megaphone-outline" title="No requests" body="Requests you post show here until you choose a carer." action="Post a request" onAction={() => router.push('/request/new')} />
          </Card>
        )
      ) : null}

      {current === 'past' ? (
        past.length ? (
          past.map((b) => <BookingCard key={b.id} b={b} />)
        ) : (
          <Card>
            <EmptyState icon="time-outline" title="No past bookings" body="Finished and cancelled bookings show here." />
          </Card>
        )
      ) : null}

      {!carer && current !== 'requests' ? <Button title="Post a new request" kind="soft" icon="add" onPress={() => router.push('/request/new')} /> : null}
    </Screen>
  );
}
