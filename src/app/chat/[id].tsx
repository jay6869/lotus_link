import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, Banner, IconButton, Loading, Row, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDay, formatTime, type Message } from '@/lib/care';
import { must } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors, fonts, radius } from '@/theme';

type Other = { id: string; full_name: string; phone: string; avatar_url: string | null };

const QUICK = ['On my way', 'I have reached', 'Please call me', 'Thank you'];

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { refresh: refreshUnread } = useUnread();
  const me = profile?.id ?? '';
  const [other, setOther] = useState<Other | null>(null);
  const [active, setActive] = useState(true);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (!me) return;
    let alive = true;
    (async () => {
      try {
        const b = must(await supabase.from('bookings').select('seeker_id, provider_id, status').eq('id', id).single()) as {
          seeker_id: string;
          provider_id: string;
          status: string;
        };
        const otherId = b.seeker_id === me ? b.provider_id : b.seeker_id;
        const [o, m] = await Promise.all([
          supabase.from('profiles').select('id, full_name, phone, avatar_url').eq('id', otherId).single(),
          supabase.from('messages').select('*').eq('booking_id', id).order('created_at', { ascending: true }),
        ]);
        if (!alive) return;
        setOther(must(o) as Other);
        setActive(['confirmed', 'in_progress', 'completed'].includes(b.status));
        setMsgs((must(m) ?? []) as Message[]);
        await supabase.rpc('mark_messages_read', { p_booking: id });
        refreshUnread();
      } catch (e) {
        setErr(errorText(e));
        setMsgs([]);
      }
    })();

    // New messages arrive live.
    const ch = supabase
      .channel(`chat-${id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${id}` }, (payload: { new: Message }) => {
        setMsgs((cur) => (cur && !cur.some((x) => x.id === payload.new.id) ? [...cur, payload.new] : cur));
        if (payload.new.sender_id !== me) {
          supabase.rpc('mark_messages_read', { p_booking: id }).then(() => refreshUnread());
        }
      })
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [id, me, refreshUnread]);

  useEffect(() => {
    if (msgs?.length) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
  }, [msgs?.length]);

  async function send(body = text) {
    const clean = body.trim();
    if (!clean) return;
    setSending(true);
    setErr(null);
    const { data, error } = await supabase.from('messages').insert({ booking_id: id, body: clean }).select('*').single();
    setSending(false);
    if (error) return setErr(errorText(error));
    setText('');
    const m = data as Message;
    setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
  }

  if (!msgs) return <Loading />;

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerTitle: () =>
            other ? (
              <Pressable onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar name={other.full_name} url={other.avatar_url} size={34} />
                <T v="h3">{other.full_name}</T>
              </Pressable>
            ) : null,
          headerRight: () =>
            other ? <IconButton name="call" label={`Call ${other.full_name}`} onPress={() => Linking.openURL(`tel:${other.phone}`)} size={38} bg={colors.primarySoft} color={colors.primaryDark} /> : null,
        }}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90} style={{ flex: 1 }}>
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 6, flexGrow: 1 }}
          ListHeaderComponent={
            <View style={{ marginBottom: 10 }}>
              <Banner tone="info" icon="shield-checkmark" title="Keep chats in Lotus Link" body="Never share bank PINs or OTP codes. Report anyone who asks for money in advance." />
            </View>
          }
          ListEmptyComponent={
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 40 }}>
              <Ionicons name="chatbubbles-outline" size={40} color={colors.lineStrong} />
              <T v="small" center>
                Say hello to {other?.full_name.split(' ')[0]}. Share timings, directions or anything they should bring.
              </T>
            </View>
          }
          renderItem={({ item, index }) => {
            const mine = item.sender_id === me;
            const prev = msgs[index - 1];
            const newDay = !prev || formatDay(prev.created_at) !== formatDay(item.created_at);
            return (
              <View>
                {newDay ? (
                  <T v="caption" center style={{ marginVertical: 8 }}>
                    {formatDay(item.created_at)}
                  </T>
                ) : null}
                <View style={[s.bubble, mine ? s.mine : s.theirs]}>
                  <T color={mine ? colors.white : colors.ink}>{item.body}</T>
                  <Row gap={4} style={{ alignSelf: 'flex-end' }}>
                    <T v="caption" color={mine ? '#DCE6D5' : colors.muted} style={{ fontSize: 11 }}>
                      {formatTime(item.created_at)}
                    </T>
                    {mine ? <Ionicons name={item.read_at ? 'checkmark-done' : 'checkmark'} size={13} color={item.read_at ? '#BFE3C3' : '#DCE6D5'} /> : null}
                  </Row>
                </View>
              </View>
            );
          }}
        />
        {err ? (
          <View style={{ paddingHorizontal: 16 }}>
            <Banner tone="danger" icon="alert-circle" title={err} />
          </View>
        ) : null}
        {active ? (
          <View style={s.composer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
              {QUICK.map((q) => (
                <Pressable key={q} onPress={() => send(q)} style={s.quick} accessibilityRole="button">
                  <T v="caption" color={colors.primaryDark}>
                    {q}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
            <Row gap={8}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Message"
                placeholderTextColor="#A8A39A"
                multiline
                accessibilityLabel="Message"
                style={s.input}
                onSubmitEditing={() => send()}
                blurOnSubmit={false}
              />
              <Pressable
                onPress={() => send()}
                disabled={sending || !text.trim()}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={[s.send, (!text.trim() || sending) && { opacity: 0.5 }]}>
                <Ionicons name="send" size={18} color={colors.white} />
              </Pressable>
            </Row>
          </View>
        ) : (
          <View style={s.composer}>
            <T v="small" center>
              This booking was cancelled, so the chat is closed.
            </T>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 6 },
  composer: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line, padding: 10 },
  quick: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
