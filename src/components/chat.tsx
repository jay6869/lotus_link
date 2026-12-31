import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FlatList, Linking, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { EdgeFade, edgeMask, Glass, Wall } from '@/components/glass';
import { Appear, Glide, Press } from '@/components/motion';
import { RoundIcon } from '@/components/pharmacy-cards';
import { Avatar, Banner, bottomEdge, caret, ErrorState, fades, HeaderButton, KeyboardShell, Loading, Ring, Row, T, TextLink, topEdge, useBelow, useKeyboardShown, type IconName } from '@/components/ui';
import { stateProps } from '@/lib/a11y';
import { useAuth } from '@/lib/auth';
import { formatDay, formatTime } from '@/lib/care';
import { readDraft, saveDraft } from '@/lib/draft';
import { useReturn } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { showPhone } from '@/lib/phone';
import { errorText, supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { colors, filled, fonts, maxContentWidth, radius } from '@/theme';

const LINE = 22;
const MIN_INPUT = 42;
const MAX_INPUT = LINE * 5 + 20; // about five lines, then the field scrolls
const NEAR_BOTTOM = 80;
const WEB = Platform.OS === 'web';
/** A mouse and a keyboard: Enter sends there. On a phone Enter starts a new line, and the arrow sends. */
const COMPUTER = WEB && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
/** Messages that arrive while the browser tab is in the background have not been read yet. */
const inView = () => !WEB || document.visibilityState === 'visible';

export type ChatMessage = { id: string; sender_id: string; body: string; read_at: string | null; created_at: string; pharmacy_id?: string | null };
export type ChatRoom = {
  /** Who is on the other side: on top of the page, and in its sentences. */
  title: string;
  name: string;
  avatar?: string | null;
  /** A sign instead of a face, for a pharmacy. */
  icon?: IconName;
  phone: string | null;
  /** Why nobody can write any more, or null while they can. */
  closed: string | null;
  messages: ChatMessage[];
};
/** Where the messages of a chat are kept. */
export type ChatKind = {
  table: 'messages' | 'medicine_messages';
  column: 'booking_id' | 'request_id';
  /** Marks what is there as read, for the person who has the chat open. */
  read: string;
  readArg: string;
};

/**
 * A chat about a booking, or with the pharmacy that keeps somebody's medicines. The pages say who is on the
 * other side and what can be done from here; everything else is the same.
 */
export function Chat({
  id,
  kind,
  load: open,
  quick,
  hello,
  above,
  mine: belongs,
  onReport,
}: {
  id: string;
  kind: ChatKind;
  load: () => Promise<ChatRoom>;
  quick: string[];
  /** While nothing was written yet. */
  hello: (name: string) => string;
  /** Between the messages and the box to write in, such as "Need Nimal again?". */
  above?: (room: ChatRoom) => ReactNode;
  /** Whether a message that comes in belongs to this chat. */
  mine?: (m: ChatMessage) => boolean;
  onReport?: () => void;
}) {
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  const { refresh: refreshUnread } = useUnread();
  const below = useBelow(12);
  const keyboard = useKeyboardShown();
  const header = useHeaderHeight();
  /** The message box floats over the list, so the list leaves this much room at its end. It starts with the height of a box with one line. */
  const [composer, setComposer] = useState(106 + below);
  const me = profile?.id ?? '';
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Half a message is still there after a look at the booking.
  const draftKey = `chat.${id}`;
  const [text, setText] = useState(() => readDraft<string>(draftKey) ?? '');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [inputHeight, setInputHeight] = useState(MIN_INPUT);
  const [writing, setWriting] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);
  const sendingRef = useRef(false);
  // The list follows its end only while the reader is at (or near) it.
  const atBottom = useRef(true);
  const lastCount = useRef(0);
  /** How tall all messages are, how much of that fits on the page, and how far down the reader is. */
  const tall = useRef(0);
  const fits = useRef(0);
  const down = useRef(0);
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(again.current), []);
  // The page's own functions are new on every render; what starts here goes on with the first ones for this chat.
  const fns = useRef({ open, belongs });
  useEffect(() => {
    fns.current = { open, belongs };
  });

  /** The newest message there was when the page opened. Later ones come in with a small movement. */
  const [upTo, setUpTo] = useState<string | null>(null);

  const { table, column, read, readArg } = kind;
  const markRead = useCallback(() => {
    if (inView()) supabase.rpc(read, { [readArg]: id }).then(() => refreshUnread());
  }, [id, read, readArg, refreshUnread]);

  const newest = useRef(0);
  const load = useCallback(async () => {
    if (!me) return;
    const mine = ++newest.current;
    try {
      const next = await fns.current.open();
      if (mine !== newest.current) return;
      setLoadError(null);
      setRoom(next);
      setMsgs(next.messages);
      setUpTo((cur) => cur ?? next.messages.at(-1)?.created_at ?? '');
      markRead();
    } catch (e) {
      if (mine === newest.current) setLoadError(errorText(e));
    }
  }, [me, markRead]);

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
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `${column}=eq.${id}` }, (payload: { new: ChatMessage }) => {
        if (fns.current.belongs && !fns.current.belongs(payload.new)) return;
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
  }, [id, me, table, column, load, markRead]);

  // Not with scrollToEnd: that stops at the last message, which is then behind the message box. And while a chat opens
  // on a phone, it doesn't know yet how tall the messages are and stays at the first one.
  function follow(animated: boolean, tries = 6) {
    clearTimeout(again.current);
    if (!msgs?.length || !atBottom.current || !tall.current || !fits.current) return;
    const end = Math.max(0, tall.current - fits.current);
    list.current?.scrollToOffset({ offset: end, animated });
    // Android jumps before it has laid out what grew, and stops at the old end. So it looks whether it got there.
    if (Platform.OS === 'android' && tries) {
      again.current = setTimeout(() => Math.abs(down.current - end) > 1 && follow(false, tries - 1), animated ? 400 : 60);
    }
  }

  function toEnd() {
    atBottom.current = true;
    setUnseen(0);
    follow(true);
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const up = contentOffset.y < down.current;
    down.current = contentOffset.y;
    // On the way down to a new message the reader counts as being there. Only scrolling up leaves the end.
    if (contentSize.height - (contentOffset.y + layoutMeasurement.height) < NEAR_BOTTOM) atBottom.current = true;
    else if (up) atBottom.current = false;
    if (atBottom.current && unseen) setUnseen(0);
  }

  // The list moves when what is in it grows (on opening, for a new message, for a taller message box) and when it
  // gets shorter itself, because the keyboard opens.
  function onContentSizeChange(_: number, height: number) {
    const count = msgs?.length ?? 0;
    const more = lastCount.current > 0 && count > lastCount.current;
    lastCount.current = count;
    tall.current = height;
    follow(more);
  }

  function onListLayout(e: LayoutChangeEvent) {
    fits.current = e.nativeEvent.layout.height;
    follow(false);
  }

  async function send(body: string, fromComposer: boolean) {
    const clean = body.trim();
    if (!clean || sendingRef.current) return; // one send at a time, so a double tap can't post twice
    sendingRef.current = true;
    setSending(true);
    setErr(null);
    const { data, error } = await supabase.from(table).insert({ [column]: id, body: clean }).select('*').single();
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
    const m = data as ChatMessage;
    setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
    atBottom.current = true;
  }

  if (loadError && !msgs) {
    return <ErrorState message={loadError} onRetry={load} />;
  }
  if (!msgs || !room) return <Loading label="Loading messages" />;
  const { title, name, avatar, icon, phone, closed } = room;
  const active = !closed;
  const canSend = !!text.trim() && !sending;
  // A long name (many pharmacies have one) gets smaller letters and a second line, so all of it can be read.
  const longTitle = title.length * 9.5 > Math.min(360, width - 128) - 42;

  return (
    <View style={{ flex: 1 }}>
      <Wall />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: Math.min(360, width - 128) }} accessible accessibilityRole="header" accessibilityLabel={tr(`Chat with ${title}`)}>
              {icon ? <RoundIcon name={icon} size={32} /> : <Avatar name={title} url={avatar} size={32} />}
              <View style={{ flexShrink: 1 }}>
                <T v={longTitle ? 'smallStrong' : 'h3'} lines={longTitle && !(COMPUTER && active && phone) ? 2 : 1} raw>
                  {title}
                </T>
                {/* A computer can't call, so the number itself is what helps. */}
                {COMPUTER && active && phone ? (
                  <T v="caption" num>
                    {showPhone(phone)}
                  </T>
                ) : null}
              </View>
            </View>
          ),
          headerRight: () => (phone && active && !COMPUTER ? <HeaderButton name="call-outline" label={`Call ${title}`} onPress={() => Linking.openURL(`tel:${phone}`)} /> : null),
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
            onLayout={onListLayout}
            // So a chat of usual length is complete when it opens, and doesn't build up in front of the reader.
            initialNumToRender={30}
            maxToRenderPerBatch={30}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: header + 8, gap: 6, flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}
            ListHeaderComponent={
              <View style={{ marginBottom: 10, gap: 10 }}>
                <Banner tone="info" icon="shield-checkmark-outline" title="Keep chats in Lotus Link" body="Never share bank PINs or OTP codes. Report anyone who asks for money in advance." />
                {onReport ? (
                  <View style={{ alignItems: 'center' }}>
                    <TextLink title="Report or block" onPress={onReport} />
                  </View>
                ) : null}
              </View>
            }
            // Not padding: a browser doesn't tell the list when only that grows.
            ListFooterComponent={<View style={{ height: composer + 10 }} />}
            ListEmptyComponent={
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 16 }}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.muted} />
                <T v="small" center style={{ maxWidth: 360 }}>
                  {active ? hello(name) : 'No messages were sent.'}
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
                    accessibilityLabel={[`${mine ? tr('You') : name}, ${time}: ${item.body}`, mine ? tr(item.read_at ? 'Read' : 'Sent') : null].filter(Boolean).join('. ')}>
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
              <Press feel="solid" to={0.95} onPress={toEnd} accessibilityRole="button" accessibilityLabel={unseen === 1 ? tr('1 new message. Go to the newest') : trf('{0} new messages. Go to the newest', unseen)} style={s.jump}>
                <Ionicons name="arrow-down" size={16} color={colors.white} />
                <T v="smallStrong" color={colors.white}>
                  New messages
                </T>
              </Press>
            </Appear>
          ) : null}
        </View>

        {active ? (
          <View style={[s.composer, { paddingBottom: keyboard ? 8 : below }]} onLayout={(e) => setComposer(e.nativeEvent.layout.height)} pointerEvents="box-none">
            <Glass radius={30} style={[s.box, { paddingTop: 10, paddingBottom: 8 }]}>
              {err ? (
                <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                  <Banner tone="danger" icon="alert-circle-outline" title={err} />
                </View>
              ) : null}
              {above?.(room)}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: 10, marginBottom: 8, borderRadius: radius.pill }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                {quick.map((q) => (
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
                    {...caret}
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
                    // One line. The name of a pharmacy would be cut in two.
                    placeholder={icon ? tr('Write a message') : tr(`Message ${name}`)}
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
                  accessibilityLabel={tr(sending ? 'Sending' : 'Send message')}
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
          <View style={[s.composer, { paddingBottom: below }]} onLayout={(e) => setComposer(e.nativeEvent.layout.height)}>
            <Glass radius={26} style={[s.box, { padding: 16 }]}>
              <T v="small" center>
                {closed}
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
