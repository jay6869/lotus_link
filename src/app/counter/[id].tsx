import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { ContactCard, kmText, MedicineList, Total } from '@/components/pharmacy-cards';
import { QuietRow, Safety } from '@/components/safety';
import { Banner, Button, Card, Chips, confirm, ErrorState, ErrorText, Field, Group, Loading, Pill, Row, Screen, Section, T, TextLink, useReveal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatLkr, plural, timeAgo, whenInside } from '@/lib/care';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { useLeaveGuard } from '@/lib/leave-guard';
import {
  amountText,
  answerMedicine,
  COUNTER_ICON,
  COUNTER_TEXT,
  COUNTER_TONE,
  counterAction,
  counterItem,
  HOLDS,
  holdText,
  medicineName,
  needText,
  REQUEST_REPORTS,
  type CounterAction,
  type CounterItem,
  type Line,
  type Medicine,
} from '@/lib/pharmacy';
import { blockMedicine, reportMedicine } from '@/lib/safety';
import { errorText } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';
import { colors } from '@/theme';

/** What the pharmacy reads first. */
function headOf(x: CounterItem, now: number): { title: string; detail: string } {
  const names = tr(plural(x.count, 'medicine'));
  const who = x.family ?? '';
  const until = x.hold_until ? whenInside(x.hold_until) : '';
  const late = !!x.hold_until && Date.parse(x.hold_until) <= now;
  switch (x.state) {
    case 'new':
    case 'answered':
    case 'cant':
      return {
        title: names,
        detail: [x.only_one ? tr('Asked only you') : trf('{0} from you', kmText(x.km) ?? ''), trf('Answers can come until {0}', whenInside(x.closes_at))].join(' · '),
      };
    case 'reserved':
      return { title: trf('Put aside for {0}', who), detail: late ? trf('You wanted to keep them until {0}.', until) : trf('You keep them until {0}. Tell the family when they are ready.', until) };
    case 'ready':
      return { title: late ? tr('Nobody came yet') : trf('Ready for {0}', who), detail: late ? trf('You kept them until {0}.', until) : trf('You keep them until {0}.', until) };
    case 'collected':
      return { title: trf('{0} has the medicines', who), detail: tr('Nothing more to do.') };
    case 'cancelled':
      return x.cancelled_by === 'pharmacy' ? { title: tr('Nobody collected them'), detail: tr('You put them back.') } : { title: tr('The family cancelled'), detail: tr('Put back what you kept for them.') };
    case 'lost':
      return { title: tr('The family chose another pharmacy'), detail: tr('Thank you for answering.') };
    default:
      return { title: tr('This request has closed'), detail: tr('The family can’t see new answers any more.') };
  }
}

/** One request at the counter: say what is there, keep it, and hand it over. */
export default function CounterRequest() {
  const { id, panel } = useLocalSearchParams<{ id: string; panel?: string }>();
  const { profile } = useAuth();
  const { scrollRef, at, reveal } = useReveal<'safety'>();
  const { data, error, reload, refreshing, refresh } = useData<{ x: CounterItem; now: number }>(
    async () => {
      const x = await counterItem(id);
      // The family sees how many have looked at its request.
      if (x.state === 'new') counterAction(id, 'seen').catch(() => {});
      return { x, now: Date.now() };
    },
    [id],
    { live: profile?.id ?? null }
  );
  useEvery(data && ['answered', 'cant', 'reserved', 'ready'].includes(data.x.state) ? 60000 : null, reload);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ at: string; text: string } | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading the request" />;
  const { x, now } = data;
  const top = () => scrollRef.current?.scrollTo({ y: 0, animated: false });
  const wrong = (spot: string) => (problem?.at === spot ? <ErrorText text={problem.text} /> : null);

  async function act(spot: string, action: CounterAction) {
    if (busy) return;
    setProblem(null);
    setBusy(action);
    try {
      await counterAction(id, action);
      await reload();
      setAgain(false);
      top();
    } catch (e) {
      setProblem({ at: spot, text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  // Marking the medicines is a form of its own, with its own button at the end.
  if (x.items && (x.state === 'new' || (again && (x.state === 'answered' || x.state === 'cant')))) {
    return (
      <AnswerForm
        key={`${x.id}${x.answered_at ?? ''}`}
        x={x}
        now={now}
        items={x.items}
        refreshing={refreshing}
        onRefresh={refresh}
        onBack={again ? () => setAgain(false) : undefined}
        onDone={async () => {
          await reload();
          setAgain(false);
        }}
      />
    );
  }

  const kept = x.state === 'reserved' || x.state === 'ready';
  const late = kept && !!x.hold_until && Date.parse(x.hold_until) <= now;

  async function giveBack() {
    const yes = await confirm('You can’t keep them?', 'The family is told and chooses another pharmacy.', 'Tell the family', true);
    if (yes) act('end', 'withdraw');
  }

  let footer: ReactNode;
  if (x.state === 'reserved') footer = <Button title="Ready to collect" icon="bag-check-outline" onPress={() => act('top', 'ready')} loading={busy === 'ready'} />;
  else if (x.state === 'ready') {
    footer = (
      <>
        <Button title="They have the medicines" icon="checkmark-done-outline" onPress={() => act('top', 'collected')} loading={busy === 'collected'} />
        {late ? <Button title="Nobody came" kind="secondary" icon="return-up-back-outline" onPress={() => act('top', 'not_collected')} loading={busy === 'not_collected'} /> : null}
      </>
    );
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        footer ? (
          <>
            {wrong('top')}
            {footer}
          </>
        ) : undefined
      }>
      <Head x={x} now={now} />

      {kept && x.family ? <ContactCard icon="person-outline" name={x.family} lines={[x.phone ? null : tr('No phone number yet. Use the chat.')]} phone={x.phone} chat={x.chat ? `/medicine/chat/${x.id}` : null} unread={x.unread} /> : null}
      {x.state === 'collected' && x.chat ? <ContactCard icon="person-outline" name={x.family ?? ''} lines={[tr('You can still write to each other for a week.')]} phone={null} chat={`/medicine/chat/${x.id}`} unread={x.unread} /> : null}

      {kept ? <Prescription x={x} /> : null}

      {x.items && x.lines ? (
        <Section title={x.state === 'answered' ? 'Your answer' : 'The medicines'}>
          <Group>
            <View style={{ padding: 16 }}>
              <MedicineList items={x.items} lines={x.lines} />
            </View>
            <View style={{ padding: 16, gap: 8 }}>
              {x.total != null ? <Total label="Total" total={x.total} /> : <T v="small">Some prices are missing.</T>}
              {x.answer_note ? <T raw color={colors.inkSoft}>{`“${x.answer_note}”`}</T> : null}
              {x.state === 'answered' && x.hold_hours ? <T v="small">{trf('You keep them for {0} once you are chosen.', tr(holdText(x.hold_hours)))}</T> : null}
            </View>
          </Group>
        </Section>
      ) : x.items ? (
        <Section title="What they need">
          <Card>
            <MedicineList items={x.items} />
          </Card>
        </Section>
      ) : null}
      {x.note ? (
        <Section title="Note from the family">
          <Card>
            <T raw>{x.note}</T>
          </Card>
        </Section>
      ) : null}

      {x.state === 'answered' || x.state === 'cant' ? (
        <View style={{ gap: 12 }}>
          <Button title={x.state === 'answered' ? 'Change the answer' : 'We have it after all'} kind="secondary" icon="create-outline" onPress={() => setAgain(true)} />
          {x.state === 'answered' ? (
            <View style={{ alignItems: 'center' }}>
              <TextLink title="We don’t have it any more" onPress={() => act('answer', 'cant')} />
            </View>
          ) : null}
          {wrong('answer')}
        </View>
      ) : null}

      <View onLayout={at('safety')} style={{ gap: 12 }}>
        {wrong('end')}
        <Safety
          reasons={REQUEST_REPORTS}
          send={(reason) => reportMedicine(id, reason)}
          title="Report this request"
          before={kept ? <QuietRow icon="return-up-back-outline" title="We can’t keep them" onPress={giveBack} /> : undefined}
          open={panel === 'report'}
          onOpen={() => reveal('safety')}
          block={
            x.family
              ? {
                  title: trf('Block {0}?', x.family),
                  message: kept ? 'You no longer get their requests, and this one ends. They are not told why.' : 'You no longer get their requests or messages. They are not told.',
                  run: () => blockMedicine(id),
                  done: reload,
                }
              : null
          }
        />
      </View>
    </Screen>
  );
}

function Head({ x, now }: { x: CounterItem; now: number }) {
  const head = headOf(x, now);
  return (
    <View style={{ gap: 6 }}>
      <Row gap={8} wrap>
        <Pill text={COUNTER_TEXT[x.state]} tone={COUNTER_TONE[x.state]} icon={COUNTER_ICON[x.state]} />
        <T v="caption">{timeAgo(x.created_at)}</T>
      </Row>
      <T v="title" header num raw>
        {head.title}
      </T>
      <T v="small" num raw>
        {head.detail}
      </T>
    </View>
  );
}

/** What the pharmacist has to look at before anything is handed over. */
function Prescription({ x }: { x: CounterItem }) {
  const { data: url } = useData(async () => (x.rx_photo ? await signedUrl(x.rx_photo, 'prescriptions') : null), [x.rx_photo]);
  if (!x.has_rx) return <Banner tone="warn" icon="alert-circle-outline" title="No prescription" body="Give out only what may be sold without one." />;
  return (
    <>
      <Banner tone="info" icon="document-text-outline" title="Ask for the prescription" body="Compare the paper with this list before you give anything out." />
      {url ? (
        <Section title="Photo of the prescription">
          <Image source={{ uri: url }} style={{ width: '100%', height: 320, borderRadius: 18, backgroundColor: colors.sunken }} contentFit="contain" accessibilityLabel={tr('Photo of the prescription')} />
          <T v="caption">Only for preparing these medicines. It is deleted once they are collected.</T>
        </Section>
      ) : null}
    </>
  );
}

/** While it is typed: nothing said yet, and the price still text. */
type Said = { have: boolean | null; price: string; brand: string };

/** Medicine by medicine: there or not there, what it costs, and for how long it can wait. */
function AnswerForm({ x, now, items, refreshing, onRefresh, onBack, onDone }: { x: CounterItem; now: number; items: Medicine[]; refreshing: boolean; onRefresh: () => void; onBack?: () => void; onDone: () => Promise<void> }) {
  const [first] = useState(() => ({
    said: items.map((_, i): Said => {
      const l = x.lines?.[i];
      return { have: l ? l.have : null, price: l?.price != null ? String(l.price) : '', brand: l?.brand ?? '' };
    }),
    note: x.lines ? x.answer_note : '',
    hold: x.hold_hours ?? (x.need === 'today' ? 6 : 24),
  }));
  const [said, setSaid] = useState(first.said);
  const [note, setNote] = useState(first.note);
  const [hold, setHold] = useState(first.hold);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { scrollRef, at, reveal } = useReveal<string>();
  const letGo = useLeaveGuard(JSON.stringify({ said, note, hold }) !== JSON.stringify(first) && !busy, 'Leave without answering?', 'The family doesn’t see your answer yet.');

  const set = (i: number, patch: Partial<Said>) => {
    setErr(null);
    setSaid((list) => list.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  };
  /** Everything was marked as not there: then there is nothing to keep and nothing to price. */
  const nothing = said.every((s) => s.have === false);
  const some = said.some((s) => s.have);
  const priced = said.every((s) => !s.have || s.price);
  const total = said.reduce((sum, s) => sum + (s.have ? Number(s.price) : 0), 0);

  async function send() {
    if (busy) return;
    const open = said.findIndex((s) => s.have === null);
    setMissing(open >= 0);
    if (open >= 0) return reveal(`m${open}`);
    setErr(null);
    setBusy(true);
    try {
      if (nothing) await counterAction(x.id, 'cant');
      else await answerMedicine(x.id, said.map((s): Line => (s.have ? { have: true, price: s.price ? Number(s.price) : null, brand: s.brand.trim() } : { have: false, price: null, brand: '' })), note.trim(), hold);
      letGo();
      await onDone();
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={
        <>
          <ErrorText text={err} />
          <Button title={nothing ? 'Say that you don’t have it' : 'Send the answer'} icon="paper-plane-outline" onPress={send} loading={busy} />
        </>
      }>
      <Head x={x} now={now} />
      <Group>
        <View style={{ padding: 16, gap: 10 }}>
          <Row gap={8} wrap>
            <Pill text={needText(x.need)} tone="info" icon="time-outline" />
            <Pill text={x.has_rx ? 'Has a prescription' : 'No prescription'} tone={x.has_rx ? 'ok' : 'warn'} icon="document-text-outline" />
          </Row>
          {x.note ? <T raw>{`“${x.note}”`}</T> : null}
          {x.has_rx ? null : <T v="small">Offer only what may be sold without one.</T>}
        </View>
      </Group>

      {items.length > 1 && !some ? (
        <Row gap={12} wrap>
          <Button title="We have everything" kind="soft" size="sm" full={false} onPress={() => setSaid((list) => list.map((s) => ({ ...s, have: true })))} />
          <Button title="We have none of it" kind="soft" size="sm" full={false} onPress={() => setSaid((list) => list.map((s) => ({ ...s, have: false })))} />
        </Row>
      ) : null}

      {items.map((m, i) => {
        const s = said[i];
        return (
          <View key={i} onLayout={at(`m${i}`)}>
            <Card>
              <View style={{ gap: 2 }}>
                <T v="h3" raw>
                  {medicineName(m)}
                </T>
                <T v="small" num raw>
                  {amountText(m)}
                </T>
              </View>
              <Chips
                options={[
                  { value: 'yes', label: 'We have it' },
                  { value: 'no', label: 'Not there' },
                ]}
                value={s.have === null ? null : s.have ? 'yes' : 'no'}
                onChange={(v) => {
                  setMissing(false);
                  set(i, { have: v === 'yes' });
                }}
                error={missing && s.have === null ? 'Say if you have this one.' : undefined}
              />
              {s.have ? (
                <Row gap={12} wrap style={{ alignItems: 'flex-start' }}>
                  <View style={{ flexGrow: 1, flexBasis: 150 }}>
                    <Field label={trf('Price for {0}', amountText(m))} prefix="Rs." value={s.price} onChangeText={(t) => set(i, { price: t.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={6} />
                  </View>
                  <View style={{ flexGrow: 1, flexBasis: 150 }}>
                    <Field label="Brand (optional)" value={s.brand} onChangeText={(brand) => set(i, { brand })} maxLength={60} autoCorrect={false} autoCapitalize="words" />
                  </View>
                </Row>
              ) : null}
            </Card>
          </View>
        );
      })}

      {some ? (
        <>
          <T v="small" num>
            {priced ? trf('Total {0}. The family pays at your counter.', formatLkr(total)) : 'Families like to know the price before they come. You can also leave it out.'}
          </T>
          <Chips label="How long can you keep them?" options={HOLDS} value={hold} onChange={setHold} />
          <Field label="Note for the family (optional)" value={note} onChangeText={setNote} multiline maxLength={300} placeholder="For example: the same medicine from another maker" />
        </>
      ) : null}
      {onBack ? (
        <View style={{ alignItems: 'center' }}>
          <TextLink title="Keep the answer as it is" onPress={onBack} />
        </View>
      ) : (
        <Safety reasons={REQUEST_REPORTS} send={(reason) => reportMedicine(x.id, reason)} title="Report this request" />
      )}
    </Screen>
  );
}
