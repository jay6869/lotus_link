import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { TabHeader } from '@/components/care-cards';
import { Press } from '@/components/motion';
import { RoundIcon } from '@/components/pharmacy-cards';
import { Avatar, EmptyState, ErrorState, Group, Loading, Row, ScreenList, Segmented, T, TextLink } from '@/components/ui';
import { HIDDEN } from '@/lib/a11y';
import { useAuth } from '@/lib/auth';
import { alertBody, NOTIFICATION_ICONS, plural, timeAgo, typeInfo, type AppNotification, type MyBooking } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { spoken } from '@/lib/i18n';
import { ownLink } from '@/lib/links';
import { nextOfEachPlan } from '@/lib/order';
import { counterList, medicinesText, myMedicines, usePharmacies } from '@/lib/pharmacy';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors, fonts, tabular } from '@/theme';

/** A chat in the list: about a booking, or with a pharmacy (or, for a pharmacy, with a family). */
type Thread = { id: string; to: Href; name: string; avatar?: string | null; medicines?: 'family' | 'pharmacy'; unread: number; last: string | null; hint: string; at: string | null; since: string };
type Item = { kind: 'alert'; n: AppNotification } | { kind: 'thread'; t: Thread };

const ofBooking = (b: MyBooking): Thread => ({
  id: b.id,
  to: `/chat/${b.id}`,
  name: b.other_name,
  avatar: b.other_avatar,
  unread: b.unread,
  last: b.last_message,
  hint: `${typeInfo(b.provider_type).title} booking. Say hello.`,
  at: b.last_message_at,
  since: b.created_at,
});
/** The chats about medicines, on whichever side somebody is. Finished ones stay for as long as they are open. */
async function medicineThreads(): Promise<Thread[]> {
  const [mine, counter] = await Promise.all([myMedicines(), counterList()]);
  const thread = (x: (typeof mine)[number] | (typeof counter)[number], name: string, side: 'family' | 'pharmacy'): Thread => ({
    id: x.id,
    to: `/medicine/chat/${x.id}`,
    name,
    medicines: side,
    unread: x.unread,
    last: x.last_message,
    hint: medicinesText(x.items ?? []),
    at: x.last_message_at,
    since: x.chosen_at ?? x.created_at,
  });
  return [...mine.filter((x) => x.chat).map((x) => thread(x, x.pharmacy_name ?? '', 'family')), ...counter.filter((x) => x.chat).map((x) => thread(x, x.family ?? '', 'pharmacy'))];
}

export default function Inbox() {
  const { profile } = useAuth();
  const { alerts, messages, refresh: refreshUnread } = useUnread();
  const uid = profile?.id ?? null;
  // Chats belong to bookings, so the review side only has alerts.
  const reviewer = profile?.mode === 'reviewer';
  const [picked, setTab] = useState<'alerts' | 'messages'>('alerts');
  const pharmacies = usePharmacies();

  const { data, setData, error, refreshing, refresh, reload } = useData<{ items: AppNotification[]; threads: Thread[] }>(
    async () => {
      const [n, b, medicines] = await Promise.all([
        supabase.from('notifications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(100),
        supabase.rpc('my_bookings'),
        pharmacies && !reviewer ? medicineThreads() : [],
      ]);
      // Weekly visits are booked ahead: only the next one gets an empty chat.
      const threads = nextOfEachPlan([...(must(b) as MyBooking[])].sort((x, y) => (x.last_message ? 0 : 1) - (y.last_message ? 0 : 1) || (x.start_at < y.start_at ? -1 : 1)))
        .filter((x) => x.last_message || ['confirmed', 'in_progress'].includes(x.status))
        .map(ofBooking)
        .concat(medicines)
        .sort((x, y) => ((x.at ?? x.since) < (y.at ?? y.since) ? 1 : -1));
      return { items: ((must(n) ?? []) as AppNotification[]).filter((x) => x.kind !== 'message'), threads };
    },
    [uid, pharmacies, reviewer],
    { live: uid, wait: !uid }
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading inbox" />;
  const tab = reviewer ? 'alerts' : picked;

  async function open(n: AppNotification) {
    if (!n.read_at) {
      const now = new Date().toISOString();
      setData((d) => d && { ...d, items: d.items.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)) });
      const { error: e } = await supabase.from('notifications').update({ read_at: now }).eq('id', n.id);
      if (e) setData((d) => d && { ...d, items: d.items.map((x) => (x.id === n.id ? { ...x, read_at: null } : x)) });
      refreshUnread();
    }
    const to = ownLink(n.link);
    if (to) router.push(to as Href);
  }

  async function readAll() {
    const now = new Date().toISOString();
    const before = data!.items;
    setData((d) => d && { ...d, items: d.items.map((x) => ({ ...x, read_at: x.read_at ?? now })) });
    const { error: e } = await supabase.from('notifications').update({ read_at: now }).eq('user_id', uid).is('read_at', null);
    if (e) setData((d) => d && { ...d, items: before });
    refreshUnread();
  }

  const unreadAlerts = data.items.filter((x) => !x.read_at).length;
  const items: Item[] = tab === 'alerts' ? data.items.map((n) => ({ kind: 'alert', n })) : data.threads.map((t) => ({ kind: 'thread', t }));

  return (
    <ScreenList
      tab
      data={items}
      keyExtractor={(x) => (x.kind === 'alert' ? x.n.id : x.t.id)}
      inset={tab === 'alerts' ? 52 : 76}
      refreshing={refreshing}
      onRefresh={refresh}
      renderItem={(x) => (x.kind === 'alert' ? <AlertRow n={x.n} onPress={() => open(x.n)} /> : <ThreadRow t={x.t} />)}
      header={
        <>
          <TabHeader title="Inbox" />
          {reviewer ? null : (
            <Segmented
              label="Inbox"
              options={[
                { value: 'alerts', label: 'Alerts', count: alerts },
                { value: 'messages', label: 'Messages', count: messages },
              ]}
              value={tab}
              onChange={setTab}
            />
          )}
          {tab === 'alerts' && unreadAlerts ? (
            <Row style={{ justifyContent: 'space-between' }} gap={12} wrap>
              <T v="small" num>
                {plural(unreadAlerts, 'unread alert')}
              </T>
              <TextLink title="Mark all as read" onPress={readAll} />
            </Row>
          ) : null}
        </>
      }
      empty={
        <Group>
          {tab === 'alerts' ? (
            <EmptyState icon="notifications-outline" title="No alerts yet" body={reviewer ? 'New applications and safety reports show up here.' : 'You will see carer offers, booking updates and care notes here.'} />
          ) : (
            <EmptyState icon="chatbubbles-outline" title="No messages" body={pharmacies ? 'You can chat once a booking is confirmed or a pharmacy keeps your medicines.' : 'You can chat with a carer or family once a booking is confirmed.'} />
          )}
        </Group>
      }
    />
  );
}

function AlertRow({ n, onPress }: { n: AppNotification; onPress: () => void }) {
  const unread = !n.read_at;
  const body = alertBody(n);
  return (
    <Press
      feel="row"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken([unread ? 'Unread' : null, n.title, body, timeAgo(n.created_at)])}
      style={s.row}>
      <View style={{ width: 24, alignItems: 'center', paddingTop: 1 }}>
        <Ionicons name={NOTIFICATION_ICONS[n.kind] ?? 'notifications-outline'} size={22} color={unread ? colors.primary : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[s.head, { alignItems: 'flex-start' }]}>
          <T v={unread ? 'strong' : 'body'} style={s.name} lines={3}>
            {n.title}
          </T>
          <T v="caption" num>
            {timeAgo(n.created_at)}
          </T>
        </View>
        {body ? (
          <T v="small" lines={3} raw>
            {body}
          </T>
        ) : null}
      </View>
      <View style={{ width: 10, paddingTop: 8, alignItems: 'center' }}>{unread ? <View style={s.dot} /> : null}</View>
    </Press>
  );
}

function ThreadRow({ t }: { t: Thread }) {
  const preview = t.last ?? t.hint;
  return (
    <Press
      feel="row"
      onPress={() => router.push(t.to)}
      accessibilityRole="button"
      accessibilityLabel={[t.name, spoken([t.unread ? plural(t.unread, 'unread message') : null]), preview, t.at ? spoken([timeAgo(t.at)]) : null].filter(Boolean).join(', ')}
      style={[s.row, { alignItems: 'center' }]}>
      {t.medicines === 'family' ? <RoundIcon name="storefront-outline" size={48} /> : <Avatar name={t.name} url={t.avatar} size={48} />}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[s.head, { alignItems: 'center' }]}>
          <T v={t.unread ? 'strong' : 'body'} lines={2} style={s.name} raw>
            {t.name}
          </T>
          <T v="caption" num>
            {t.at ? timeAgo(t.at) : ''}
          </T>
        </View>
        <Row gap={8}>
          <T v="small" lines={2} style={{ flex: 1 }} color={t.unread ? colors.ink : colors.inkSoft} raw={!!t.last || !!t.medicines}>
            {preview}
          </T>
          {t.unread ? (
            <View style={s.badge} {...HIDDEN}>
              <T v="caption" color={colors.white} style={[fonts.semibold, tabular, { fontSize: 12, lineHeight: 16 }]}>
                {t.unread > 9 ? '9+' : String(t.unread)}
              </T>
            </View>
          ) : null}
        </Row>
      </View>
    </Press>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 64 },
  // On a small phone the time goes under a long name: "4 minutes ago" is twice as long in Sinhala.
  // A browser knows how wide the longest word is; a phone has to be told what a name needs.
  head: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  name: { flex: 1, minWidth: Platform.OS === 'web' ? 'auto' : 160 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
