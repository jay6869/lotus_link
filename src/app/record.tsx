import { useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { Button, EmptyState, ErrorState, Figures, Group, Loading, notify, Row, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { MONTHS, estimateTotal, formatLkr, plural, type Booking, type CareRequest } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';

type Visit = Pick<Booking, 'id' | 'seeker_id' | 'agreed_rate' | 'agreed_unit' | 'completed_at'> & { request: Pick<CareRequest, 'days' | 'hours_per_day'> | null };
type Month = { key: string; label: string; visits: number; earned: number };

/** A carer's own record of finished visits. It grows only from visits booked in Lotus Link. */
export default function Record() {
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const [busy, setBusy] = useState(false);
  const { data, error, reload, refreshing, refresh } = useData<Visit[]>(
    async () =>
      must(
        await supabase
          .from('bookings')
          .select('id, seeker_id, agreed_rate, agreed_unit, completed_at, request:care_requests!bookings_request_id_fkey(days, hours_per_day)')
          .eq('provider_id', uid)
          .eq('status', 'completed')
          .order('completed_at', { ascending: false })
      ) as unknown as Visit[],
    [uid],
    { live: uid, wait: !uid }
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading your record" />;
  if (!data.length) {
    return (
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Group>
          <EmptyState icon="document-text-outline" title="No finished visits yet" body="Every visit you finish in Lotus Link is added here, with what you earned. Families also see how many visits you have done." />
        </Group>
      </Screen>
    );
  }

  const months = new Map<string, Month>();
  const families = new Map<string, number>();
  let earned = 0;
  for (const v of data) {
    const amount = estimateTotal(v.agreed_rate, v.agreed_unit, { hours_per_day: v.request?.hours_per_day ?? null, days: v.request?.days ?? 1 }) ?? 0;
    const d = new Date(v.completed_at ?? 0);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const m = months.get(key) ?? { key, label: `${tr(MONTHS[d.getMonth()])} ${d.getFullYear()}`, visits: 0, earned: 0 };
    m.visits += 1;
    m.earned += amount;
    months.set(key, m);
    families.set(v.seeker_id, (families.get(v.seeker_id) ?? 0) + 1);
    earned += amount;
  }
  const list = [...months.values()];
  const cameBack = [...families.values()].filter((n) => n > 1).length;

  async function share() {
    if (busy) return;
    const lines = [
      `${tr('Work record')}: ${profile!.full_name}`,
      `${tr('Finished visits')}: ${data!.length}`,
      `${tr('Families')}: ${families.size}`,
      `${tr('Total')}: ${formatLkr(earned) || 'Rs. 0'}`,
      '',
      ...list.map((m) => `${m.label}: ${m.visits} · ${formatLkr(m.earned) || 'Rs. 0'}`),
      '',
      tr('From visits booked and finished in Lotus Link, at the rates agreed in the app. Families pay carers directly.'),
    ];
    const text = lines.join('\n');
    setBusy(true);
    // Many desktop browsers have no share sheet.
    if (Platform.OS === 'web' && !navigator.share) {
      try {
        await navigator.clipboard.writeText(text);
        notify('Copied', 'Your record is copied. Paste it into an email or a message.');
      } catch {
        notify('Not copied', 'Your browser did not allow it. Take a screenshot of this page instead.');
      }
      // Closing the share sheet without sending is not a problem to report.
    } else await Share.share({ message: text }).catch(() => {});
    setBusy(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} footer={<Button title="Share my record" icon="share-outline" onPress={share} loading={busy} />}>
      <View style={{ gap: 4 }}>
        <T v="title" header num>
          {formatLkr(earned) || 'Rs. 0'}
        </T>
        <T v="small">{trf('Earned from {0}', tr(plural(data.length, 'finished visit')))}</T>
      </View>

      <Group style={{ padding: 16 }}>
        <Figures
          items={[
            { value: String(data.length), label: data.length === 1 ? 'Visit done' : 'Visits done' },
            { value: String(families.size), label: families.size === 1 ? 'Family' : 'Families' },
            { value: String(cameBack), label: 'Came back' },
          ]}
        />
      </Group>

      <Section title="By month">
        <Group>
          {list.map((m) => (
            <Row key={m.key} gap={12} style={{ paddingHorizontal: 16, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <T v="body">{m.label}</T>
                <T v="small">{plural(m.visits, 'visit')}</T>
              </View>
              <T v="strong" num color={colors.primary}>
                {formatLkr(m.earned) || 'Rs. 0'}
              </T>
            </Row>
          ))}
        </Group>
        <T v="caption">From visits booked and finished in Lotus Link, at the rates agreed in the app. Families pay you directly, so Lotus Link does not check the payments.</T>
      </Section>
    </Screen>
  );
}
