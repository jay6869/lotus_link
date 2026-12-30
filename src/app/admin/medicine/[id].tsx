import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { MedicineList, Total } from '@/components/pharmacy-cards';
import { ReviewersOnly } from '@/components/reviewers-only';
import { Avatar, Button, ErrorState, Group, KeyValue, ListRow, Loading, Pill, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { firstName, formatWhen, timeAgo } from '@/lib/care';
import { GONE } from '@/lib/errors';
import { must, useData } from '@/lib/hooks';
import { needText, type MedicineStatus, type ReportedMedicine } from '@/lib/pharmacy';
import { showPhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';

const STATUS: Record<MedicineStatus, string> = { open: 'Open', reserved: 'Put aside', ready: 'Ready to collect', collected: 'Collected', cancelled: 'Cancelled' };

export default function ReportedMedicinePage() {
  return (
    <ReviewersOnly>
      <Reported />
    </ReviewersOnly>
  );
}

/** What a reviewer needs to follow up a report about medicines. Read only, and never the prescription itself. */
function Reported() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: r, error, reload, refreshing, refresh } = useData<ReportedMedicine>(async () => {
    const x = must(await supabase.rpc('admin_medicine', { p_id: id })) as ReportedMedicine | null;
    if (!x) throw new Error(GONE);
    return x;
  }, [id]);

  if (!r) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading request" />;
  const by = (who: 'family' | 'pharmacy') => (who === 'family' ? 'the family' : 'the pharmacy');
  const facts: { icon: IconName; k: string; v: string | null }[] = [
    { icon: 'time-outline', k: 'Needed', v: needText(r.need) },
    { icon: 'document-text-outline', k: 'Prescription', v: r.has_rx ? 'The family says it has one' : 'The family says it has none' },
    { icon: 'location-outline', k: 'District', v: r.district },
    { icon: 'chatbox-ellipses-outline', k: 'Note from the family', v: r.note || null },
    { icon: 'calendar-outline', k: 'Asked', v: formatWhen(r.created_at) },
    { icon: 'hand-left-outline', k: 'Pharmacy chosen', v: r.chosen_at ? formatWhen(r.chosen_at) : null },
    { icon: 'bag-check-outline', k: 'Ready to collect', v: r.ready_at ? formatWhen(r.ready_at) : null },
    { icon: 'checkmark-done-outline', k: r.status === 'cancelled' ? `Cancelled by ${by(r.cancelled_by ?? 'family')}` : 'Collected', v: r.ended_at ? formatWhen(r.ended_at) : null },
  ];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Pill text={STATUS[r.status]} tone={r.status === 'collected' ? 'ok' : r.status === 'cancelled' ? 'grey' : 'info'} />
        <T v="title" header>
          Medicine request
        </T>
        <T v="small">{timeAgo(r.created_at)}</T>
      </View>

      <Section title={r.reports.length === 1 ? 'Report' : `Reports (${r.reports.length})`}>
        <Group>
          {r.reports.map((x) => (
            <View key={x.id} style={{ padding: 16, gap: 4 }}>
              <T raw>{x.reason}</T>
              <T v="caption">
                Sent by {by(x.by)}
                {x.by_name ? ` (${x.by_name})` : ''}, {timeAgo(x.created_at)}
                {x.resolved ? ', resolved' : ''}
              </T>
            </View>
          ))}
        </Group>
      </Section>

      <Section title="Call both sides">
        <Group>
          <Contact name={r.family.name} phone={r.family.phone} role="Family" />
          {r.pharmacy ? <Contact name={r.pharmacy.name} phone={r.pharmacy.phone} role="Pharmacy" /> : null}
          {r.pharmacy ? <ListRow icon="storefront-outline" title="Open the pharmacy" onPress={() => router.push(`/admin/pharmacy/${r.pharmacy!.id}`)} /> : null}
        </Group>
      </Section>

      <Section title="The medicines">
        <Group>
          <View style={{ padding: 16 }}>
            <MedicineList items={r.items} lines={r.lines} />
          </View>
          {r.lines ? (
            <View style={{ padding: 16 }}>
              <Total label="Total" total={r.total} />
            </View>
          ) : null}
          {facts
            .filter((x) => x.v)
            .map((x) => (
              <View key={x.k} style={{ padding: 16 }}>
                <KeyValue icon={x.icon} k={x.k} v={<T raw>{x.v}</T>} />
              </View>
            ))}
        </Group>
      </Section>

      <Section title="Messages">
        {r.messages.length ? (
          <Group>
            {r.messages.map((m) => (
              <View key={m.id} style={{ padding: 16, gap: 2 }}>
                <Row style={{ justifyContent: 'space-between' }} gap={8}>
                  <T v="strong" style={{ flex: 1 }}>
                    {m.by === 'family' ? 'Family' : 'Pharmacy'}
                  </T>
                  <T v="caption">{timeAgo(m.created_at)}</T>
                </Row>
                <T raw>{m.body}</T>
              </View>
            ))}
          </Group>
        ) : (
          <T v="small">They wrote nothing to each other.</T>
        )}
      </Section>
    </Screen>
  );
}

function Contact({ name, phone, role }: { name: string; phone: string | null; role: string }) {
  return (
    <Row gap={12} style={{ padding: 16 }}>
      <Avatar name={name || 'No name'} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" raw>
          {name || 'No name'}
        </T>
        <T v="small" selectable>
          {phone ? `${role} · ${showPhone(phone).replace(/ /g, '\u00A0')}` : role}
        </T>
      </View>
      <Button title="Call" icon="call-outline" kind="secondary" size="sm" full={false} disabled={!phone} onPress={() => Linking.openURL(`tel:${phone}`)} accessibilityLabel={phone ? `Call ${firstName(name)}` : `${firstName(name)} has no phone number`} />
    </Row>
  );
}
