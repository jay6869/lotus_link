import { router, type Href } from 'expo-router';
import { useState } from 'react';

import { BookingRow, RequestRow, TabHeader } from '@/components/care-cards';
import { VisitRow } from '@/components/doctor-cards';
import { MedicineRow } from '@/components/pharmacy-cards';
import { Button, EmptyState, ErrorState, Group, IconButton, Loading, ScreenList, Segmented, type IconName } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { effectiveStatus, type CareRequest, type MyBooking } from '@/lib/care';
import { doctorVisits, splitVisits, useDoctors, type DoctorVisit } from '@/lib/doctors';
import { useHomeSide, type HomeSide } from '@/lib/home-side';
import { must, useData } from '@/lib/hooks';
import { nextOfEachPlan, orderActiveBookings, pastBookings, pastWithDoctorVisits, withDoctorVisits } from '@/lib/order';
import { myMedicines, splitMedicines, tidyPrescriptions, usePharmacies, type MedicineRequest } from '@/lib/pharmacy';
import { supabase } from '@/lib/supabase';
import { offersOf, saidNo } from '@/lib/visits';
import { colors } from '@/theme';

type Tab = 'upcoming' | 'requests' | 'past';
type Req = CareRequest & { responses: { status: string }[] };
type Item = { kind: 'booking'; b: MyBooking } | { kind: 'visit'; v: DoctorVisit } | { kind: 'medicine'; m: MedicineRequest } | { kind: 'request'; r: Req };
const idOf = (x: Item) => (x.kind === 'booking' ? x.b.id : x.kind === 'visit' ? x.v.id : x.kind === 'medicine' ? x.m.id : x.r.id);
/** When something was, for the list of what is over. */
const timeOf = (x: Item) => Date.parse(x.kind === 'booking' ? x.b.start_at : x.kind === 'visit' ? x.v.queue.starts_at : x.kind === 'medicine' ? x.m.created_at : x.r.created_at);

/** What the buttons here start is what somebody chose on Home. */
const START: Record<HomeSide, { title: string; label: string; icon: IconName; to: Href; empty: string }> = {
  care: { title: 'Post a new request', label: 'Post a new request', icon: 'add', to: '/request/new', empty: 'Post a request and choose from the carers who offer to help.' },
  doctors: { title: 'Find a doctor', label: 'Take a number', icon: 'search', to: '/doctors', empty: 'Take a number at a clinic, or add one you already have. It shows here with the time to leave home.' },
  pharmacy: { title: 'Ask for medicines', label: 'Ask for medicines', icon: 'add', to: '/medicine/new', empty: 'Write down the medicines you need. Your request stays here until you have them.' },
};

export default function Bookings() {
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const carer = profile?.mode === 'carer';
  const [tab, setTab] = useState<Tab>('upcoming');
  const doctors = useDoctors();
  const pharmacies = usePharmacies();
  const side = useHomeSide();
  const start = START[side];

  const { data, error, refreshing, refresh, reload } = useData<{ bookings: MyBooking[]; requests: Req[]; visits: DoctorVisit[]; medicines: MedicineRequest[]; now: number }>(
    async () => {
      const [b, r, visits, medicines] = await Promise.all([
        supabase.rpc('my_bookings'),
        supabase.from('care_requests').select('*, responses:request_responses(status)').eq('seeker_id', uid).neq('status', 'filled').order('created_at', { ascending: false }).limit(50),
        doctors && !carer ? doctorVisits() : [],
        pharmacies && !carer ? myMedicines() : [],
      ]);
      tidyPrescriptions(medicines, Date.now());
      // What needs a decision comes first, then what is still open, each with the newest on top.
      const rank = (x: Req) => (effectiveStatus(x) !== 'open' ? 2 : offersOf(x) || saidNo(x) ? 0 : 1);
      return { bookings: must(b) as MyBooking[], requests: ((must(r) ?? []) as Req[]).sort((x, y) => rank(x) - rank(y)), visits, medicines, now: Date.now() };
    },
    [uid, carer, doctors, pharmacies],
    { live: uid, wait: !uid }
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading bookings" />;
  const role = carer ? 'carer' : 'family';
  // In progress first, then the earliest upcoming; confirmed visits whose start has passed stay listed.
  // Weekly visits show the next one of each series.
  const doctorSide = splitVisits(data.visits, data.now);
  const planned: Item[] = withDoctorVisits(nextOfEachPlan(orderActiveBookings(data.bookings, role)), doctorSide.up, data.now);
  const medicines = splitMedicines(data.medicines, data.now);
  // Medicines are for today or the next days: right after a carer who is there now.
  const isNow = (x: Item) => x.kind === 'booking' && x.b.status === 'in_progress';
  const upcoming: Item[] = [...planned.filter(isNow), ...medicines.up.map((m) => ({ kind: 'medicine' as const, m })), ...planned.filter((x) => !isNow(x))];
  const over: Item[] = pastWithDoctorVisits(pastBookings(data.bookings, role), doctorSide.past);
  const past = medicines.past.length ? [...over, ...medicines.past.map((m) => ({ kind: 'medicine' as const, m }))].sort((x, y) => timeOf(y) - timeOf(x)) : over;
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

  const items: Item[] = current === 'requests' ? requests.map((r) => ({ kind: 'request', r })) : current === 'past' ? past : upcoming;

  const empty =
    current === 'upcoming' ? (
      <EmptyState
        icon="calendar-outline"
        title="Nothing booked yet"
        body={carer ? 'Offer to help on requests near you. When a family chooses you, the booking shows here.' : start.empty}
        action={carer ? 'Find jobs' : side === 'care' ? 'Post a request' : start.title}
        onAction={() => router.push(carer ? '/work' : start.to)}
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
      keyExtractor={idOf}
      inset={16}
      refreshing={refreshing}
      onRefresh={refresh}
      renderItem={(x) =>
        x.kind === 'booking' ? <BookingRow b={x.b} /> : x.kind === 'visit' ? <VisitRow v={x.v} now={data.now} /> : x.kind === 'medicine' ? <MedicineRow r={x.m} now={data.now} /> : <RequestRow r={x.r} responses={offersOf(x.r)} />
      }
      header={
        <>
          <TabHeader
            title="Bookings"
            right={!carer ? <IconButton name="add" label={start.label} onPress={() => router.push(start.to)} bg={colors.primary} color={colors.white} /> : undefined}
          />
          <Segmented label="Show" options={options} value={current} onChange={setTab} />
        </>
      }
      empty={<Group>{empty}</Group>}
      footer={
        !carer && current !== 'requests' && items.length ? <Button title={start.title} kind="soft" icon={start.icon} onPress={() => router.push(start.to)} /> : null
      }
    />
  );
}
