import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Banner, ErrorState, IconButton, KeyboardShell, Loading, Row, T, useKeyboardShown } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { firstName, formatDay, formatTime, type Message } from '@/lib/care';
import { must } from '@/lib/hooks';
import { errorText, supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { tr } from '@/lib/i18n';
import { colors, fonts, maxContentWidth, radius } from '@/theme';

type Other = { id: string; full_name: string; phone: string; avatar_url: string | null };

const QUICK = ['On my way', 'I have reached', 'Please call me', 'Thank you'];
const LINE = 22;
const MIN_INPUT = 44;
const MAX_INPUT = LINE * 5 + 20; // about five lines, then the field scrolls
const NEAR_BOTTOM = 80;
const WEB = Platform.OS === 'web';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { refresh: refreshUnread } = useUnread();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardShown();
  const me = profile?.id ?? '';
  const [other, setOther] = useState<Other | null>(null);
  const [active, setActive] = useState(true);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [inputHeight, setInputHeight] = useState(MIN_INPUT);
  const list = useRef<FlatList<Message>>(null);
  const sendingRef = useRef(false);
  // Follow new messages only while the reader is at (or near) the bottom.
  const atBottom = useRef(true);
  const firstLayout = useRef(true);
  const lastCount = useRef(0);

  useEffect(() => {
    if (!me) return;
    let alive = true;
    (async () => {
      try {
        setLoadError(null);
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
        if (alive) setLoadError(errorText(e));
      }
    })();

    // New messages arrive live.
    const ch = supabase
      .channel(`chat-${id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${id}` }, (payload: { new: Message }) => {
        setMsgs((cur) => (cur && !cur.some((x) => x.id === payload.new.id) ? [...cur, payload.new] : cur));
        if (payload.new.sender_id !== me) {
          if (!atBottom.current) setUnseen((n) => n + 1);
          supabase.rpc('mark_messages_read', { p_booking: id }).then(() => refreshUnread());
        }
      })
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [id, me, refreshUnread, attempt]);

  function toEnd(animated: boolean) {
    list.current?.scrollToEnd({ animated });
    atBottom.current = true;
    setUnseen(0);
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    atBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < NEAR_BOTTOM;
    if (atBottom.current && unseen) setUnseen(0);
  }

  // Scroll when the content actually grows (no timers): on first layout, and for
  // new messages while the reader is at the bottom.
  function onContentSizeChange() {
    const count = msgs?.length ?? 0;
    if (firstLayout.current && count) {
      firstLayout.current = false;
      lastCount.current = count;
      list.current?.scrollToEnd({ animated: false });
      return;
    }
    if (count > lastCount.current && atBottom.current) list.current?.scrollToEnd({ animated: true });
    lastCount.current = count;
  }

  async function send(body: string, fromComposer: boolean) {
    const clean = body.trim();
    if (!clean || sendingRef.current) return; // one send at a time, so a double tap can't post twice
    sendingRef.current = true;
    setSending(true);
    setErr(null);
    const { data, error } = await supabase.from('messages').insert({ booking_id: id, body: clean }).select('*').single();
    sendingRef.current = false;
    setSending(false);
    if (error) {
      // Keep what was typed so it can be sent again.
      setErr(`Not sent (${errorText(error).replace(/\.$/, '')}). Your message is kept, so you can try again.`);
      return;
    }
    if (fromComposer) {
      setText((cur) => (cur.trim() === clean ? '' : cur));
      setInputHeight(MIN_INPUT);
    }
    const m = data as Message;
    setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
    atBottom.current = true;
  }

  if (loadError && !msgs) {
    return (
      <ErrorState
        message={loadError}
        onRetry={() => {
          setLoadError(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!msgs) return <Loading label="Loading messages" />;
  const name = other ? firstName(other.full_name) : '';
  const canSend = !!text.trim() && !sending;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerTitle: () =>
            other ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 240 }} accessible accessibilityRole="header" accessibilityLabel={`Chat with ${other.full_name}`}>
                <Avatar name={other.full_name} url={other.avatar_url} size={32} />
                <T v="h3" lines={1} style={{ flexShrink: 1 }}>
                  {other.full_name}
                </T>
              </View>
            ) : null,
          headerRight: () => (other ? <IconButton name="call-outline" label={`Call ${other.full_name}`} onPress={() => Linking.openURL(`tel:${other.phone}`)} size={40} color={colors.primary} /> : null),
        }}
      />
      <KeyboardShell>
        <View style={{ flex: 1 }}>
          <FlatList
            ref={list}
            data={msgs}
            keyExtractor={(m) => m.id}
            onScroll={onScroll}
            scrollEventThrottle={64}
            onContentSizeChange={onContentSizeChange}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6, flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}
            ListHeaderComponent={
              <View style={{ marginBottom: 10 }}>
                <Banner tone="info" icon="shield-checkmark-outline" title="Keep chats in Lotus Link" body="Never share bank PINs or OTP codes. Report anyone who asks for money in advance." />
              </View>
            }
            ListEmptyComponent={
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 16 }}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.muted} />
                <T v="small" center style={{ maxWidth: 360 }}>
                  Say hello to {name}. Share timings, directions or anything they should bring.
                </T>
              </View>
            }
            renderItem={({ item, index }) => {
              const mine = item.sender_id === me;
              const prev = msgs[index - 1];
              const newDay = !prev || formatDay(prev.created_at) !== formatDay(item.created_at);
              const time = formatTime(item.created_at);
              return (
                <View>
                  {newDay ? (
                    <T v="caption" center style={{ marginVertical: 8 }} header>
                      {formatDay(item.created_at)}
                    </T>
                  ) : null}
                  <View
                    style={[s.bubble, mine ? s.mine : s.theirs]}
                    accessible
                    accessibilityLabel={`${mine ? 'You' : name}, ${time}: ${item.body}${mine ? (item.read_at ? '. Read' : '. Sent') : ''}`}>
                    <T raw color={mine ? colors.white : colors.ink}>{item.body}</T>
                    <Row gap={4} style={{ alignSelf: 'flex-end' }}>
                      <T v="caption" num color={mine ? '#E3ECE6' : colors.muted} style={{ fontSize: 12, lineHeight: 16 }}>
                        {time}
                      </T>
                      {mine ? <Ionicons name={item.read_at ? 'checkmark-done' : 'checkmark'} size={14} color="#E3ECE6" /> : null}
                    </Row>
                  </View>
                </View>
              );
            }}
          />
          {unseen ? (
            <View style={s.jumpWrap} pointerEvents="box-none">
              <Pressable onPress={() => toEnd(true)} accessibilityRole="button" accessibilityLabel={`${unseen} new ${unseen === 1 ? 'message' : 'messages'}. Jump to latest`} style={({ pressed }) => [s.jump, pressed && { backgroundColor: colors.primaryPressed }]}>
                <Ionicons name="arrow-down" size={16} color={colors.white} />
                <T v="smallStrong" color={colors.white}>
                  New messages
                </T>
              </Pressable>
            </View>
          ) : null}
        </View>

        {active ? (
          <View style={[s.composer, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 8) }]}>
            <View style={s.column}>
              {err ? (
                <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                  <Banner tone="danger" icon="alert-circle-outline" title={err} />
                </View>
              ) : null}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
                {QUICK.map((q) => (
                  <Pressable
                    key={q}
                    onPress={() => send(q, false)}
                    disabled={sending}
                    style={({ pressed }) => [s.quick, pressed && { backgroundColor: '#DCEADF' }, sending && { opacity: 0.6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`Send: ${q}`)}
                    hitSlop={{ top: 4, bottom: 4 }}>
                    <T v="smallStrong" color={colors.primary}>
                      {q}
                    </T>
                  </Pressable>
                ))}
              </ScrollView>
              <Row gap={8} style={{ paddingHorizontal: 12, alignItems: 'flex-end' }}>
                <TextInput
                  value={text}
                  onChangeText={(v) => {
                    setText(v);
                    if (err) setErr(null);
                  }}
                  placeholder={tr(`Message ${name}`)}
                  placeholderTextColor={colors.placeholder}
                  multiline
                  accessibilityLabel={tr(`Message ${name}`)}
                  // Native multiline fields grow by themselves between min and max height; the web needs a measured height.
                  onContentSizeChange={WEB ? (e) => setInputHeight(Math.min(MAX_INPUT, Math.max(MIN_INPUT, Math.ceil(e.nativeEvent.contentSize.height)))) : undefined}
                  style={[s.input, WEB && { height: inputHeight }]}
                  maxLength={2000}
                />
                <Pressable
                  onPress={() => send(text, true)}
                  disabled={!canSend}
                  accessibilityRole="button"
                  accessibilityLabel={sending ? 'Sending' : 'Send message'}
                  accessibilityState={{ disabled: !canSend, busy: sending }}
                  style={({ pressed }) => [s.send, { backgroundColor: canSend ? (pressed ? colors.primaryPressed : colors.primary) : colors.sunken }]}>
                  <Ionicons name="arrow-up" size={22} color={canSend ? colors.white : colors.muted} />
                </Pressable>
              </Row>
            </View>
          </View>
        ) : (
          <View style={[s.composer, { paddingBottom: Math.max(insets.bottom, 12), paddingHorizontal: 16 }]}>
            <T v="small" center>
              This booking was cancelled, so the chat is closed.
            </T>
          </View>
        )}
      </KeyboardShell>
    </View>
  );
}

const s = StyleSheet.create({
  column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 6 },
  composer: { backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10 },
  quick: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.control,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    ...fonts.regular,
    fontSize: 16,
    lineHeight: LINE,
    color: colors.ink,
    textAlignVertical: 'top',
    minHeight: MIN_INPUT,
    maxHeight: MAX_INPUT,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  jumpWrap: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  jump: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 40 },
});
