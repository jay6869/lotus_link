import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeFade, edgeMask, Glass, Wall } from '@/components/glass';
import { Appear, Glide, Press } from '@/components/motion';
import { Avatar, Banner, bottomEdge, Button, ErrorState, fades, HeaderButton, KeyboardShell, Loading, Ring, Row, T, topEdge, useKeyboardShown } from '@/components/ui';
import { stateProps } from '@/lib/a11y';
import { useAuth } from '@/lib/auth';
import { firstName, formatDay, formatTime, type Message } from '@/lib/care';
import { readDraft, saveDraft } from '@/lib/draft';
import { must, useReturn } from '@/lib/hooks';
import { showPhone } from '@/lib/phone';
import { bookingContact, type Contact } from '@/lib/repeat-care';
import { errorText, supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { tr } from '@/lib/i18n';
import { numberShared } from '@/lib/visits';
import { colors, filled, fonts, maxContentWidth, radius } from '@/theme';

const QUICK = ['On my way', 'I have reached', 'Please call me', 'Thank you'];
const LINE = 22;
const MIN_INPUT = 42;
const MAX_INPUT = LINE * 5 + 20; // about five lines, then the field scrolls
const NEAR_BOTTOM = 80;
const WEB = Platform.OS === 'web';
/** A mouse and a keyboard: Enter sends there. On a phone Enter starts a new line, and the arrow sends. */
const COMPUTER = WEB && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
/** Messages that arrive while the browser tab is in the background have not been read yet. */
const inView = () => !WEB || document.visibilityState === 'visible';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  const { refresh: refreshUnread } = useUnread();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardShown();
  const header = useHeaderHeight();
  /** The message box floats over the list, so the list leaves this much room at its end. */
  const [composer, setComposer] = useState(140);
  const me = profile?.id ?? '';
  const [other, setOther] = useState<Contact | null>(null);
  /** The visit is over and I am the family: the next one is a tap away. */
  const [again, setAgain] = useState(false);
  const [active, setActive] = useState(true);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Half a message is still there after a look at the booking.
  const draftKey = `chat.${id}`;
  const [text, setText] = useState(() => readDraft<string>(draftKey) ?? '');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [inputHeight, setInputHeight] = useState(MIN_INPUT);
  const [writing, setWriting] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const sendingRef = useRef(false);
  // Follow new messages only while the reader is at (or near) the bottom.
  const atBottom = useRef(true);
  const firstLayout = useRef(true);
  const lastCount = useRef(0);

  /** The newest message there was when the page opened. Later ones come in with a small movement. */
  const [upTo, setUpTo] = useState<string | null>(null);

  const markRead = useCallback(() => {
    if (inView()) supabase.rpc('mark_messages_read', { p_booking: id }).then(() => refreshUnread());
  }, [id, refreshUnread]);

  const newest = useRef(0);
  const load = useCallback(async () => {
    if (!me) return;
    const mine = ++newest.current;
    try {
      const b = must(await supabase.from('bookings').select('seeker_id, provider_id, status, completed_at').eq('id', id).single()) as {
        seeker_id: string;
        provider_id: string;
        status: string;
        completed_at: string | null;
      };
      const otherId = b.seeker_id === me ? b.provider_id : b.seeker_id;
      const [o, m] = await Promise.all([
        bookingContact(id, otherId),
        supabase.from('messages').select('*').eq('booking_id', id).order('created_at', { ascending: true }),
      ]);
      const all = (must(m) ?? []) as Message[];
      if (mine !== newest.current) return;
      setLoadError(null);
      setOther({ ...o, phone: numberShared(b, Date.now()) ? o.phone : null });
      setAgain(b.status === 'completed' && b.seeker_id === me);
      setActive(['confirmed', 'in_progress', 'completed'].includes(b.status));
      setMsgs(all);
      setUpTo((cur) => cur ?? all.at(-1)?.created_at ?? '');
      markRead();
    } catch (e) {
      if (mine === newest.current) setLoadError(errorText(e));
    }
  }, [id, me, markRead]);

  // Messages sent while the phone slept or had no connection never arrive live.
  useReturn(load);
  useEffect(() => {
    if (!WEB) return;
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [markRead]);

  useEffect(() => {
    load();

    // New messages arrive live.
    const ch = supabase
      .channel(`chat-${id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${id}` }, (payload: { new: Message }) => {
        setMsgs((cur) => (cur && !cur.some((x) => x.id === payload.new.id) ? [...cur, payload.new] : cur));
        if (payload.new.sender_id !== me) {
          if (!atBottom.current) setUnseen((n) => n + 1);
          markRead();
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, me, load, markRead]);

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
      saveDraft(draftKey, '');
    }
    const m = data as Message;
    setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
    atBottom.current = true;
  }

  if (loadError && !msgs) {
    return <ErrorState message={loadError} onRetry={load} />;
  }
  if (!msgs) return <Loading label="Loading messages" />;
  const name = other ? firstName(other.full_name) : '';
  const canSend = !!text.trim() && !sending;

  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <Stack.Screen
        options={{
          headerTitle: () =>
            other ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: Math.min(360, width - 128) }} accessible accessibilityRole="header" accessibilityLabel={`Chat with ${other.full_name}`}>
                <Avatar name={other.full_name} url={other.avatar_url} size={32} />
                <View style={{ flexShrink: 1 }}>
                  <T v="h3" lines={1}>
                    {other.full_name}
                  </T>
                  {/* A computer can't call, so the number itself is what helps. */}
                  {COMPUTER && active && other.phone ? (
                    <T v="caption" num>
                      {showPhone(other.phone)}
                    </T>
                  ) : null}
                </View>
              </View>
            ) : null,
          headerRight: () => (other?.phone && active && !COMPUTER ? <HeaderButton name="call-outline" label={`Call ${other.full_name}`} onPress={() => Linking.openURL(`tel:${other.phone}`)} /> : null),
        }}
      />
      <KeyboardShell>
        <View style={{ flex: 1 }}>
          <FlatList
            ref={list}
            style={[{ flex: 1 }, edgeMask(topEdge(header), bottomEdge(0, composer))]}
            data={msgs}
            keyExtractor={(m) => m.id}
            onScroll={onScroll}
            scrollEventThrottle={64}
            onContentSizeChange={onContentSizeChange}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: header + 8, paddingBottom: composer + 16, gap: 6, flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}
            ListHeaderComponent={
              <View style={{ marginBottom: 10 }}>
                <Banner tone="info" icon="shield-checkmark-outline" title="Keep chats in Lotus Link" body="Never share bank PINs or OTP codes. Report anyone who asks for money in advance." />
              </View>
            }
            ListEmptyComponent={
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 16 }}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.muted} />
                <T v="small" center style={{ maxWidth: 360 }}>
                  {active ? `Say hello to ${name}. Share timings, directions or anything they should bring.` : 'No messages were sent.'}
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
                  <Appear
                    still={upTo === null || item.created_at <= upTo || index < msgs.length - 3}
                    style={[s.bubble, mine ? s.mine : s.theirs]}
                    accessible
                    accessibilityLabel={`${mine ? 'You' : name}, ${time}: ${item.body}${mine ? (item.read_at ? '. Read' : '. Sent') : ''}`}>
                    <T raw color={mine ? colors.white : colors.ink}>{item.body}</T>
                    <Row gap={4} style={{ alignSelf: 'flex-end' }}>
                      <T v="caption" num color={mine ? colors.onPrimarySoft : colors.muted} style={{ fontSize: 12, lineHeight: 16 }}>
                        {time}
                      </T>
                      {mine ? <Ionicons name={item.read_at ? 'checkmark-done' : 'checkmark'} size={14} color={colors.onPrimarySoft} /> : null}
                    </Row>
                  </Appear>
                </View>
              );
            }}
          />
          <EdgeFade edge={topEdge(header)} />
          <EdgeFade side="bottom" edge={bottomEdge(0, composer)} />
          {unseen ? (
            <Appear style={[s.jumpWrap, { bottom: composer + 12 }]} pointerEvents="box-none">
              <Press feel="solid" to={0.95} onPress={() => toEnd(true)} accessibilityRole="button" accessibilityLabel={`${unseen} new ${unseen === 1 ? 'message' : 'messages'}. Jump to latest`} style={s.jump}>
                <Ionicons name="arrow-down" size={16} color={colors.white} />
                <T v="smallStrong" color={colors.white}>
                  New messages
                </T>
              </Press>
            </Appear>
          ) : null}
        </View>

        {active ? (
          <View style={[s.composer, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 12) }]} onLayout={(e) => setComposer(e.nativeEvent.layout.height)} pointerEvents="box-none">
            <Glass radius={30} style={[s.box, { paddingTop: 10, paddingBottom: 8 }]}>
              {err ? (
                <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                  <Banner tone="danger" icon="alert-circle-outline" title={err} />
                </View>
              ) : null}
              {again ? (
                <Row gap={12} style={{ paddingLeft: 16, paddingRight: 12, paddingBottom: 10 }}>
                  <T v="smallStrong" style={{ flex: 1 }}>
                    {`Need ${name} again?`}
                  </T>
                  <Button title="Book again" kind="soft" size="sm" full={false} icon="refresh" onPress={() => router.push(`/book-again/${id}`)} />
                </Row>
              ) : null}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: 10, marginBottom: 8, borderRadius: radius.pill }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                {QUICK.map((q) => (
                  <Press
                    key={q}
                    feel="chip"
                    onPress={() => send(q, false)}
                    disabled={sending}
                    style={[s.quick, sending && { opacity: 0.6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`Send: ${q}`)}
                    hitSlop={{ top: 4, bottom: 4 }}>
                    <T v="smallStrong" color={colors.primary}>
                      {q}
                    </T>
                  </Press>
                ))}
              </ScrollView>
              <Row gap={8} style={{ paddingHorizontal: 12, alignItems: 'flex-end' }}>
                <View style={s.write}>
                  <Ring on={writing} radius={22} />
                  <TextInput
                    value={text}
                    onChangeText={(v) => {
                      setText(v);
                      saveDraft(draftKey, v);
                      if (err) setErr(null);
                    }}
                    onFocus={() => setWriting(true)}
                    onBlur={() => setWriting(false)}
                    autoFocus={COMPUTER}
                    onKeyPress={(e) => {
                      const key = e.nativeEvent as typeof e.nativeEvent & { shiftKey?: boolean; isComposing?: boolean };
                      if (!COMPUTER || key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
                      e.preventDefault();
                      send(text, true);
                    }}
                    placeholder={tr(`Message ${name}`)}
                    placeholderTextColor={colors.placeholder}
                    multiline
                    accessibilityLabel={tr(`Message ${name}`)}
                    // Native multiline fields grow by themselves between min and max height; the web needs a measured height.
                    onContentSizeChange={WEB ? (e) => setInputHeight(Math.min(MAX_INPUT, Math.max(MIN_INPUT, Math.ceil(e.nativeEvent.contentSize.height)))) : undefined}
                    // The box around it shows that it is being written in, not the browser's own black outline.
                    style={[s.input, WEB && { height: inputHeight, outlineStyle: 'solid', outlineWidth: 0 }]}
                    maxLength={2000}
                  />
                </View>
                <Press
                  feel="solid"
                  to={0.9}
                  onPress={() => send(text, true)}
                  disabled={!canSend}
                  accessibilityRole="button"
                  accessibilityLabel={sending ? 'Sending' : 'Send message'}
                  {...stateProps({ disabled: !canSend, busy: sending })}
                  style={s.send}>
                  {/* It fills up once there is something to send. */}
                  <Glide springy scale={canSend ? 1 : 0.5} opacity={canSend ? 1 : 0} style={s.ready} />
                  <Ionicons name="arrow-up" size={22} color={canSend ? colors.white : colors.muted} style={fades} />
                </Press>
              </Row>
            </Glass>
          </View>
        ) : (
          <View style={[s.composer, { paddingBottom: Math.max(insets.bottom, 12) }]} onLayout={(e) => setComposer(e.nativeEvent.layout.height)}>
            <Glass radius={26} style={[s.box, { padding: 16 }]}>
              <T v="small" center>
                This booking was cancelled, so the chat is closed.
              </T>
            </Glass>
          </View>
        )}
      </KeyboardShell>
    </View>
  );
}

const s = StyleSheet.create({
  /** The message box, as wide as the messages above it. */
  box: { width: '100%', maxWidth: maxContentWidth - 32, alignSelf: 'center' },
  bubble: { maxWidth: '82%', borderRadius: 20, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 9, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.78)', borderWidth: 1, borderColor: colors.rim, borderBottomLeftRadius: 6 },
  composer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  quick: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  write: { flex: 1, minWidth: 0, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 22, borderWidth: 1, borderColor: colors.control },
  input: {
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
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken },
  ready: { ...filled.primary, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 22 },
  jumpWrap: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  jump: { ...filled.primary, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 40 },
});
