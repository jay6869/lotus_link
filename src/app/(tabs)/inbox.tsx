import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TabHeader } from '@/components/care-cards';
import { Avatar, Button, Card, EmptyState, IconCircle, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { NOTIFICATION_ICONS, timeAgo, typeInfo, type AppNotification, type MyBooking } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors, radius } from '@/theme';

export default function Inbox() {
  const { profile } = useAuth();
  const { alerts, messages, refresh: refreshUnread } = useUnread();
  const uid = profile?.id ?? null;
  const [tab, setTab] = useState<'alerts' | 'messages'>('alerts');

  const { data, setData, refreshing, refresh } = useData<{ items: AppNotification[]; threads: MyBooking[] }>(
    async () => {
      const [n, b] = await Promise.all([
        supabase.from('notifications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(100),
        supabase.rpc('my_bookings'),
      ]);
      const threads = (must(b) as MyBooking[])
        .filter((x) => x.last_message || ['confirmed', 'in_progress'].includes(x.status))
        .sort((x, y) => ((x.last_message_at ?? x.created_at) < (y.last_message_at ?? y.created_at) ? 1 : -1));
      return { items: ((must(n) ?? []) as AppNotification[]).filter((x) => x.kind !== 'message'), threads };
    },
    [uid],
    { live: uid }
  );

  if (!data) return <Loading />;

  async function open(n: AppNotification) {
    if (!n.read_at) {
      setData({ ...data!, items: data!.items.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) });
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
      refreshUnread();
    }
    if (n.link) router.push(n.link as Href);
  }

  async function readAll() {
    const now = new Date().toISOString();
    setData({ ...data!, items: data!.items.map((x) => ({ ...x, read_at: x.read_at ?? now })) });
    await supabase.from('notifications').update({ read_at: now }).eq('user_id', uid).is('read_at', null);
    refreshUnread();
  }

  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      <TabHeader title="Inbox" />
      <Segmented
        options={[
          { value: 'alerts', label: 'Alerts', count: alerts },
          { value: 'messages', label: 'Messages', count: messages },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'alerts' ? (
        data.items.length ? (
          <>
            {alerts ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Button title="Mark all as read" kind="ghost" size="sm" full={false} icon="checkmark-done" onPress={readAll} />
              </View>
            ) : null}
            <Card pad={6} style={{ gap: 0 }}>
              {data.items.map((n, i) => (
                <Pressable
                  key={n.id}
                  onPress={() => open(n)}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i > 0 && s.divider, !n.read_at && { backgroundColor: '#FBF6F0' }, pressed && { opacity: 0.8 }]}>
                  <IconCircle
                    name={NOTIFICATION_ICONS[n.kind] ?? 'notifications'}
                    size={40}
                    bg={n.kind === 'request' ? colors.accentSoft : n.kind === 'application' ? colors.infoSoft : colors.primarySoft}
                    color={n.kind === 'request' ? colors.accent : n.kind === 'application' ? colors.info : colors.primary}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="strong" style={{ flex: 1 }} lines={1}>
                        {n.title}
                      </T>
                      <T v="caption">{timeAgo(n.created_at)}</T>
                    </Row>
                    {n.body ? (
                      <T v="small" lines={2}>
                        {n.body}
                      </T>
                    ) : null}
                  </View>
                  {!n.read_at ? <View style={s.dot} /> : null}
                </Pressable>
              ))}
            </Card>
          </>
        ) : (
          <Card>
            <EmptyState icon="notifications-outline" title="No alerts yet" body="You will see carer offers, booking updates and care notes here." />
          </Card>
        )
      ) : data.threads.length ? (
        <Card pad={6} style={{ gap: 0 }}>
          {data.threads.map((b, i) => (
            <Pressable
              key={b.id}
              onPress={() => router.push(`/chat/${b.id}`)}
              accessibilityRole="button"
              style={({ pressed }) => [s.row, i > 0 && s.divider, pressed && { opacity: 0.8 }]}>
              <Avatar name={b.other_name} url={b.other_avatar} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="strong" lines={1} style={{ flex: 1 }}>
                    {b.other_name}
                  </T>
                  <T v="caption">{b.last_message_at ? timeAgo(b.last_message_at) : ''}</T>
                </Row>
                <Row>
                  <T v="small" lines={1} style={{ flex: 1 }} color={b.unread ? colors.ink : colors.inkSoft}>
                    {b.last_message ?? `${typeInfo(b.provider_type).title} booking. Say hello.`}
                  </T>
                  {b.unread ? (
                    <View style={s.badge}>
                      <T v="caption" color={colors.white}>
                        {b.unread}
                      </T>
                    </View>
                  ) : null}
                </Row>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : (
        <Card>
          <EmptyState icon="chatbubbles-outline" title="No messages" body="You can chat with a carer or family once a booking is confirmed." />
        </Card>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.line, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
});
