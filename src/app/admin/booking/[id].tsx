import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { ReviewersOnly } from '@/components/reviewers-only';
import { Avatar, Button, ErrorState, Group, KeyValue, ListRow, Loading, Pill, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { BOOKING_TEXT, BOOKING_TONE, CARE_LOG_KINDS, durationText, firstName, formatWhen, perText, timeAgo, typeInfo, whenText, type Booking, type CareLog, type CareRequest } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { showPhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';

type Person = { id: string; full_name: string; phone: string | null };
type Report = { id: string; reporter_id: string; reason: string; created_at: string };
type Visit = Pick<CareRequest, 'provider_type' | 'district' | 'setting' | 'start_at' | 'pattern' | 'hours_per_day' | 'days'>;
type Data = { booking: Booking; visit: Visit; people: Person[]; reports: Report[]; logs: CareLog[] };

export default function ReviewBookingPage() {
  return (
    <ReviewersOnly>
      <ReviewBooking />
    </ReviewersOnly>
  );
}

/**
 * What a reviewer needs to follow up a report: what was said, both phone numbers, and how
 * the visit went. Read only, and without the patient's name, condition or address.
 */
function ReviewBooking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload, refreshing, refresh } = useData<Data>(async () => {
    const booking = must(await supabase.from('bookings').select('*').eq('id', id).single()) as Booking;
    const [v, p, r, l] = await Promise.all([
      supabase.from('care_requests').select('provider_type, district, setting, start_at, pattern, hours_per_day, days').eq('id', booking.request_id).single(),
      supabase.from('profiles').select('id, full_name, phone').in('id', [booking.seeker_id, booking.provider_id]),
      supabase.from('reports').select('id, reporter_id, reason, created_at').eq('booking_id', id).order('created_at', { ascending: false }),
      supabase.from('care_logs').select('*').eq('booking_id', id).order('created_at', { ascending: false }),
    ]);
    return { booking, visit: must(v) as Visit, people: must(p) as Person[], reports: must(r) as Report[], logs: must(l) as CareLog[] };
  }, [id]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading booking" />;
  const { booking, visit, people, reports, logs } = data;
  const person = (who: string) => people.find((x) => x.id === who);
  const name = (who: string | null | undefined) => (who === booking.seeker_id ? 'the family' : who === booking.provider_id ? 'the carer' : 'someone else');
  const facts: { icon: IconName; k: string; v: string | null }[] = [
    { icon: 'time-outline', k: 'How long', v: durationText(visit) },
    { icon: 'location-outline', k: 'Where', v: `${visit.setting === 'hospital' ? 'Hospital' : 'Home'}, ${visit.district}` },
    { icon: 'cash-outline', k: 'Agreed rate', v: perText(booking.agreed_rate, booking.agreed_unit) },
    { icon: 'calendar-outline', k: 'Booked', v: formatWhen(booking.created_at) },
    { icon: 'log-in-outline', k: 'Carer started the visit', v: booking.started_at ? formatWhen(booking.started_at) : null },
    { icon: 'log-out-outline', k: 'Carer finished the visit', v: booking.completed_at ? formatWhen(booking.completed_at) : null },
    { icon: 'checkmark-circle-outline', k: 'Family confirmed', v: booking.family_confirmed_at ? formatWhen(booking.family_confirmed_at) : null },
    { icon: 'close-circle-outline', k: `Cancelled by ${name(booking.cancelled_by)}`, v: booking.status === 'cancelled' ? booking.cancel_reason || 'No reason given' : null },
  ];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Pill text={BOOKING_TEXT[booking.status]} tone={BOOKING_TONE[booking.status]} />
        <T v="title" header num>
          {whenText(visit.start_at)}
        </T>
        <T v="small">{typeInfo(visit.provider_type).title}</T>
      </View>

      {reports.length ? (
        <Section title={reports.length === 1 ? 'Report' : `Reports (${reports.length})`}>
          <Group>
            {reports.map((r) => (
              <View key={r.id} style={{ padding: 16, gap: 4 }}>
                <T raw>{r.reason}</T>
                <T v="caption">
                  Sent by {name(r.reporter_id)}, {timeAgo(r.created_at)}
                </T>
              </View>
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title="Call both sides">
        <Group>
          <Contact p={person(booking.seeker_id)} role="Family" />
          <Contact p={person(booking.provider_id)} role="Carer" />
          <ListRow icon="id-card-outline" title="Open the carer's application" onPress={() => router.push(`/admin/${booking.provider_id}`)} />
        </Group>
      </Section>

      <Section title="The visit">
        <Group>
          {facts
            .filter((x) => x.v)
            .map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={x.v} />
              </View>
            ))}
        </Group>
      </Section>

      <Section title="Care notes">
        {logs.length ? (
          <Group>
            {logs.map((l) => (
              <View key={l.id} style={{ padding: 16, gap: 2 }}>
                <Row style={{ justifyContent: 'space-between' }} gap={8}>
                  <T v="strong" style={{ flex: 1 }}>
                    {(CARE_LOG_KINDS.find((k) => k.value === l.kind) ?? CARE_LOG_KINDS[0]).label}
                  </T>
                  <T v="caption">{timeAgo(l.created_at)}</T>
                </Row>
                <T raw>{l.body}</T>
              </View>
            ))}
          </Group>
        ) : (
          <T v="small">The carer wrote no notes for this visit.</T>
        )}
      </Section>
    </Screen>
  );
}

function Contact({ p, role }: { p?: Person; role: string }) {
  const name = p?.full_name || 'No name';
  return (
    <Row gap={12} style={{ padding: 16 }}>
      <Avatar name={name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" raw>
          {name}
        </T>
        <T v="small" selectable>
          {p?.phone ? `${role} · ${showPhone(p.phone).replace(/ /g, '\u00A0')}` : role}
        </T>
      </View>
      <Button title="Call" icon="call-outline" kind="secondary" size="sm" full={false} disabled={!p?.phone} onPress={() => Linking.openURL(`tel:${p?.phone}`)} accessibilityLabel={p?.phone ? `Call ${firstName(name)}` : `${firstName(name)} has no phone number`} />
    </Row>
  );
}
