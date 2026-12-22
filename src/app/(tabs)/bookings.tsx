import { router } from 'expo-router';
import { useState } from 'react';

import { BookingRow, RequestRow, TabHeader } from '@/components/care-cards';
import { Button, EmptyState, ErrorState, Group, IconButton, Loading, ScreenList, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { effectiveStatus, type CareRequest, type MyBooking } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { nextOfEachPlan, orderActiveBookings, pastBookings } from '@/lib/order';
import { supabase } from '@/lib/supabase';
import { offersOf, saidNo } from '@/lib/visits';
import { colors } from '@/theme';

type Tab = 'upcoming' | 'requests' | 'past';
type Req = CareRequest & { responses: { status: string }[] };
type Item = { kind: 'booking'; b: MyBooking } | { kind: 'request'; r: Req };

export default function Bookings() {
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const carer = profile?.mode === 'carer';
  const [tab, setTab] = useState<Tab>('upcoming');

  const { data, error, refreshing, refresh, reload } = useData<{ bookings: MyBooking[]; requests: Req[] }>(
    async () => {
      const [b, r] = await Promise.all([
        supabase.rpc('my_bookings'),
        supabase.from('care_requests').select('*, responses:request_responses(status)').eq('seeker_id', uid).neq('status', 'filled').order('created_at', { ascending: false }).limit(50),
      ]);
      // What needs a decision comes first, then what is still open, each with the newest on top.
      const rank = (x: Req) => (effectiveStatus(x) !== 'open' ? 2 : offersOf(x) || saidNo(x) ? 0 : 1);
      return { bookings: must(b) as MyBooking[], requests: ((must(r) ?? []) as Req[]).sort((x, y) => rank(x) - rank(y)) };
    },
    [uid],
    { live: uid, wait: !uid }
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading bookings" />;
  const role = carer ? 'carer' : 'family';
  // In progress first, then the earliest upcoming; confirmed visits whose start has passed stay listed.
  // Weekly visits show the next one of each series.
  const upcoming = nextOfEachPlan(orderActiveBookings(data.bookings, role));
  const past = pastBookings(data.bookings, role);
  const requests = data.requests;

  const options = carer
    ? [
        { value: 'upcoming' as Tab, label: 'Upcoming', count: upcoming.length },
        { value: 'past' as Tab, label: 'Past' },
      ]
    : [
        { value: 'upcoming' as Tab, label: 'Upcoming', count: upcoming.length },
        { value: 'requests' as Tab, label: 'Requests', count: requests.filter((r) => effectiveStatus(r) === 'open').length },
        { value: 'past' as Tab, label: 'Past' },
      ];
  const current = carer && tab === 'requests' ? 'upcoming' : tab;

  const items: Item[] =
    current === 'requests' ? requests.map((r) => ({ kind: 'request', r })) : (current === 'past' ? past : upcoming).map((b) => ({ kind: 'booking', b }));

  const empty =
    current === 'upcoming' ? (
      <EmptyState
        icon="calendar-outline"
        title="Nothing booked yet"
        body={carer ? 'Offer to help on requests near you. When a family chooses you, the booking shows here.' : 'Post a request and choose from the carers who offer to help.'}
        action={carer ? 'Find jobs' : 'Post a request'}
        onAction={() => router.push(carer ? '/work' : '/request/new')}
      />
    ) : current === 'requests' ? (
      <EmptyState icon="megaphone-outline" title="No requests" body="Requests you post show here until you choose a carer." action="Post a request" onAction={() => router.push('/request/new')} />
    ) : (
      <EmptyState icon="time-outline" title="No past bookings" body="Finished and cancelled bookings show here." />
    );

  return (
    <ScreenList
      tab
      data={items}
      keyExtractor={(x) => (x.kind === 'booking' ? x.b.id : x.r.id)}
      inset={16}
      refreshing={refreshing}
      onRefresh={refresh}
      renderItem={(x) => (x.kind === 'booking' ? <BookingRow b={x.b} /> : <RequestRow r={x.r} responses={offersOf(x.r)} />)}
      header={
        <>
          <TabHeader
            title="Bookings"
            right={!carer ? <IconButton name="add" label="Post a new request" onPress={() => router.push('/request/new')} bg={colors.primary} color={colors.white} /> : undefined}
          />
          <Segmented label="Show" options={options} value={current} onChange={setTab} />
        </>
      }
      empty={<Group>{empty}</Group>}
      footer={!carer && current !== 'requests' && items.length ? <Button title="Post a new request" kind="soft" icon="add" onPress={() => router.push('/request/new')} /> : null}
    />
  );
}
