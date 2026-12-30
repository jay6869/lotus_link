import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { EmergencyRow } from '@/components/home-care';
import { Lotus } from '@/components/lotus';
import { Press } from '@/components/motion';
import { AskThePharmacist, ContactCard, kmText, MedicineList, RoundIcon, Total, wayTo } from '@/components/pharmacy-cards';
import { QuietRow, Safety } from '@/components/safety';
import { Banner, Button, Card, confirm, ErrorState, ErrorText, Group, KeyValue, Loading, Row, Screen, Section, Sign, T, useReveal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { placeText, whenInside } from '@/lib/care';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import {
  bestFirst,
  choosePharmacy,
  haveText,
  holdText,
  isGoingOn,
  medicinePhase,
  medicineRequest,
  needText,
  openNow,
  PHARMACY_REPORTS,
  tidyPrescriptions,
  updateMedicine,
  type MedicineAnswer,
  type MedicineRequest,
} from '@/lib/pharmacy';
import { blockMedicine, reportMedicine } from '@/lib/safety';
import { errorText, isDemo } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';
import { colors } from '@/theme';

/** What the page says first, and how far the flower is open. */
function headOf(r: MedicineRequest, now: number): { title: string; detail: string; open: number | null } {
  const who = r.pharmacy_name ?? '';
  const until = r.hold_until ? whenInside(r.hold_until) : '';
  switch (medicinePhase(r, now)) {
    case 'waiting': {
      if (r.asked === 1) {
        return { title: tr('Waiting for the answer'), detail: tr(r.seen ? 'The pharmacy has seen your request.' : 'We tell you as soon as the pharmacy answers.'), open: r.seen ? 0.3 : 0.12 };
      }
      const looked = r.seen === 0 ? tr('Nobody has looked at it yet.') : r.seen === 1 ? tr('One has looked at it.') : trf('{0} have looked at it.', r.seen);
      return { title: tr('Waiting for answers'), detail: `${trf('We asked {0} pharmacies near you.', r.asked)} ${looked}`, open: 0.12 + 0.3 * (r.seen / Math.max(1, r.asked)) };
    }
    case 'answered':
      return { title: r.answered === 1 ? tr('1 pharmacy answered') : trf('{0} pharmacies answered', r.answered), detail: tr('Choose who keeps the medicines for you. You pay there when you collect them.'), open: 0.6 };
    case 'none':
      return r.only_one
        ? { title: tr('They don’t have it'), detail: tr('You can ask the other pharmacies near you.'), open: null }
        : { title: tr('Nobody nearby has it'), detail: tr('Everyone we asked said no. Try another area or a hospital pharmacy.'), open: null };
    case 'closed':
      return { title: tr('This request has closed'), detail: tr(r.answered ? 'No pharmacy was chosen in time. Ask again to get new answers.' : 'Nobody answered in time. Ask again, or call a pharmacy near you.'), open: null };
    case 'reserved':
      return { title: tr('Being put aside for you'), detail: trf('{0} keeps them until {1}. We tell you when they are ready.', who, until), open: 0.78 };
    case 'ready':
      return { title: tr('Ready to collect'), detail: trf('{0} keeps them until {1}.', who, until), open: 1 };
    case 'late':
      return { title: tr('The time to collect them has passed'), detail: trf('Call {0} and ask if they still have them.', who), open: null };
    case 'collected':
      return {
        title: tr('You have your medicines'),
        detail: tr(r.has_rx ? 'Compare them with the prescription before you use them.' : 'Check the name, the strength and the date on the box before you use them.'),
        open: null,
      };
    default:
      return r.cancelled_by === 'pharmacy'
        ? { title: tr('The medicines went back'), detail: tr('The time to collect them has passed. You can ask again.'), open: null }
        : { title: tr('You cancelled this request'), detail: tr('Nobody keeps these medicines for you.'), open: null };
  }
}

/** One request for medicines, for the family: who has them, who keeps them, and until when. */
export default function MedicinePage() {
  const { id, panel } = useLocalSearchParams<{ id: string; panel?: string }>();
  const { profile } = useAuth();
  const { scrollRef, at, reveal } = useReveal<'safety'>();
  const { data, error, reload, refreshing, refresh } = useData<{ r: MedicineRequest; now: number }>(
    async () => {
      const r = await medicineRequest(id);
      const now = Date.now();
      tidyPrescriptions([r], now);
      return { r, now };
    },
    [id],
    { live: profile?.id ?? null }
  );
  // Answers come with an alert. Who has looked at it, and what the clock changes, doesn't.
  useEvery(data && isGoingOn(data.r, data.now) ? 30000 : null, reload);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ at: string; text: string } | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading your request" />;
  const { r, now } = data;
  const phase = medicinePhase(r, now);
  const head = headOf(r, now);
  const going = isGoingOn(r, now);
  const p = r.pharmacy;
  /** Somebody keeps them. */
  const kept = phase === 'reserved' || phase === 'ready' || phase === 'late';
  const wrong = (spot: string) => (problem?.at === spot ? <ErrorText text={problem.text} /> : null);

  async function run(spot: string, action: () => Promise<unknown>, done?: () => void) {
    if (busy) return;
    setProblem(null);
    setBusy(spot);
    try {
      await action();
      if (done) done();
      else {
        await reload();
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
    } catch (e) {
      setProblem({ at: spot, text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  async function choose(a: MedicineAnswer) {
    const yes = await confirm(
      trf('Choose {0}?', a.pharmacy.name),
      [
        trf('They keep the medicines for you for {0}.', tr(holdText(a.hold_hours))),
        tr(r.rx_photo ? 'They get your first name, your phone number and the photo of the prescription.' : 'They get your first name and your phone number.'),
        tr('You pay at the pharmacy.'),
      ].join(' '),
      'Choose'
    );
    if (yes) run(a.id, () => choosePharmacy(a.id));
  }

  async function cancel() {
    const yes = await confirm('Cancel this request?', kept ? 'The pharmacy is told and puts the medicines back.' : r.asked === 1 ? 'The pharmacy is told that you don’t need them any more.' : 'The pharmacies are told that you don’t need them any more.', 'Cancel request', true);
    if (yes) run('end', () => updateMedicine(id, 'cancel'));
  }

  async function forget() {
    const yes = await confirm('Remove this request?', 'The list of medicines and the chat are deleted for good.', 'Remove', true);
    if (yes) run('end', () => updateMedicine(id, 'remove'), () => router.replace('/bookings'));
  }

  const again = () => router.push(`/medicine/new?like=${id}`);
  const quiet = going ? (
    <QuietRow icon="close-circle-outline" title="Cancel this request" danger onPress={cancel} />
  ) : (
    <QuietRow icon="trash-outline" title="Remove this request" danger onPress={forget} />
  );

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        phase === 'ready' || phase === 'late' ? (
          <>
            {wrong('have')}
            <Button title="I have the medicines" icon="checkmark-done-outline" kind={phase === 'late' ? 'secondary' : 'primary'} onPress={() => run('have', () => updateMedicine(id, 'collected'))} loading={busy === 'have'} />
          </>
        ) : undefined
      }>
      <View style={{ gap: 10, alignItems: 'center' }} accessibilityLiveRegion="polite">
        {head.open != null ? <Lotus open={head.open} size={150} archFrom={0} track /> : null}
        <T v="title" header center num raw>
          {head.title}
        </T>
        <T center num raw style={{ maxWidth: 420 }}>
          {head.detail}
        </T>
      </View>

      {phase === 'waiting' || phase === 'reserved' ? (
        <>
          {isDemo && phase === 'waiting' ? (
            <T v="caption" center>
              In this sample, the pharmacies answer after a few seconds.
            </T>
          ) : null}
          <AlertsPrompt text="We tell you when a pharmacy answers and when your medicines are ready to collect." />
        </>
      ) : null}

      {phase === 'answered' ? (
        <Section title="Who has them">
          {bestFirst(r.answers)
            .filter((a) => a.state === 'answered')
            .map((a) => (
              <Answer key={a.id} a={a} r={r} now={now} busy={busy === a.id} disabled={!!busy && busy !== a.id} onChoose={() => choose(a)} problem={problem?.at === a.id ? problem.text : null} />
            ))}
          <T v="caption">Who has the most of your list comes first, then the nearest. No pharmacy can pay to be higher.</T>
        </Section>
      ) : null}

      {phase === 'none' || phase === 'closed' || phase === 'cancelled' || phase === 'late' ? (
        <Button title={r.only_one ? 'Ask other pharmacies' : 'Ask again'} icon="refresh" kind={phase === 'late' ? 'secondary' : 'primary'} onPress={again} />
      ) : null}

      {p && !going ? null : p ? (
        <ContactCard
          icon="storefront-outline"
          name={p.name}
          lines={[placeText([p.address], p.district), [kmText(p.km), openNow(p.hours, now).text].filter(Boolean).join(' · ')]}
          phone={p.phone}
          chat={r.chat ? `/medicine/chat/${r.id}` : null}
          unread={r.unread}
          way={() => wayTo(p)}
          onOpen={() => router.push(`/pharmacies/${p.id}`)}
        />
      ) : null}

      {r.lines ? (
        <Section title={phase === 'collected' ? 'What you collected' : 'What they keep for you'}>
          <Group>
            <View style={{ padding: 16 }}>
              <MedicineList items={r.items} lines={r.lines} />
            </View>
            <View style={{ padding: 16, gap: 8 }}>
              <Total label={phase === 'collected' ? 'Total' : 'To pay at the pharmacy'} total={r.total} />
              {r.answer_note ? <T raw color={colors.inkSoft}>{`“${r.answer_note}”`}</T> : null}
            </View>
            {phase === 'collected' && p && r.chat ? (
              <QuietRow icon="chatbubble-ellipses-outline" title={r.unread ? `Chat (${r.unread})` : 'Ask the pharmacy something'} onPress={() => router.push(`/medicine/chat/${r.id}`)} />
            ) : null}
          </Group>
        </Section>
      ) : null}

      {kept ? (
        <>
          {r.has_rx ? <Banner tone="info" icon="document-text-outline" title="Take the prescription with you" body="The pharmacy has to see the paper before it gives you the medicines." /> : null}
          {phase !== 'late' ? (
            <Card tone="sage">
              <T v="h3" header>
                Can’t go yourself?
              </T>
              <T v="small">A checked helper collects them and brings them to you.</T>
              <Button title="Find someone to collect them" icon="people-outline" kind="secondary" size="md" onPress={() => router.push('/request/new?type=helper&service=pharmacy_runs')} />
            </Card>
          ) : null}
        </>
      ) : null}

      {phase === 'collected' ? <Button title="Ask for the same again" kind="soft" size="md" icon="repeat-outline" onPress={again} /> : null}

      {r.lines ? null : <Asked r={r} now={now} />}
      {r.rx_photo && going ? <MyPhoto path={r.rx_photo} /> : null}

      <Group>
        <AskThePharmacist />
        {going ? <EmergencyRow /> : null}
      </Group>

      <View onLayout={at('safety')} style={{ gap: 12 }}>
        {wrong('end')}
        {p ? (
          <Safety
            reasons={PHARMACY_REPORTS}
            send={(reason) => reportMedicine(id, reason)}
            title="Report this pharmacy"
            before={quiet}
            open={panel === 'report'}
            onOpen={() => reveal('safety')}
            block={{
              title: trf('Block {0}?', p.name),
              message: kept ? 'They no longer get your requests, and this one ends. They are not told why.' : 'They no longer get your requests or messages. They are not told.',
              run: () => blockMedicine(id),
              done: reload,
            }}
          />
        ) : (
          <Group>{quiet}</Group>
        )}
      </View>
    </Screen>
  );
}

/** What one pharmacy has, what it costs and how long it keeps it. */
function Answer({ a, r, now, busy, disabled, onChoose, problem }: { a: MedicineAnswer; r: MedicineRequest; now: number; busy: boolean; disabled: boolean; onChoose: () => void; problem: string | null }) {
  const p = a.pharmacy;
  const facts = [kmText(a.km), openNow(p.hours, now).text].filter(Boolean).join(' · ');
  return (
    <Group>
      <Press feel="row" onPress={() => router.push(`/pharmacies/${p.id}`)} accessibilityRole="button" accessibilityLabel={[p.name, haveText(a.lines), facts].join(', ')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <RoundIcon name="storefront-outline" size={44} />
        <View style={{ flex: 1, gap: 1 }}>
          <T v="h3" raw>
            {p.name}
          </T>
          <T v="smallStrong" color={colors.primary} raw num>
            {haveText(a.lines)}
          </T>
          <T v="small" raw num>
            {facts}
          </T>
        </View>
        <Sign name="chevron-forward" size={18} color={colors.muted} />
      </Press>
      <View style={{ padding: 16 }}>
        <MedicineList items={r.items} lines={a.lines} />
      </View>
      <View style={{ padding: 16, gap: 10 }}>
        <Total label="Total" total={a.total} />
        {a.note ? <T raw color={colors.inkSoft}>{`“${a.note}”`}</T> : null}
        <Row gap={12} wrap style={{ justifyContent: 'space-between' }}>
          <T v="small" style={{ flexGrow: 1, flexBasis: 150 }}>
            {trf('Kept for {0} once you choose them.', tr(holdText(a.hold_hours)))}
          </T>
          {a.takes_orders ? (
            <View style={{ flexGrow: 1, flexBasis: 150 }}>
              <Button title="Choose" size="md" icon="checkmark" onPress={onChoose} loading={busy} disabled={disabled} accessibilityLabel={trf('Choose {0}', p.name)} />
            </View>
          ) : (
            <T v="small">This pharmacy can’t keep medicines right now.</T>
          )}
        </Row>
        <ErrorText text={problem} />
      </View>
    </Group>
  );
}

/** What the request said. */
function Asked({ r, now }: { r: MedicineRequest; now: number }) {
  return (
    <Section title="What you asked for">
      <Group>
        <View style={{ padding: 16 }}>
          <MedicineList items={r.items} />
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          <KeyValue icon="time-outline" k="When" v={needText(r.need)} />
          <KeyValue icon="document-text-outline" k="Prescription" v={r.has_rx ? 'Yes' : 'No'} />
          {r.only_one ? null : <KeyValue icon="location-outline" k="Near" v={r.district} />}
          <KeyValue icon="chatbox-ellipses-outline" k="Note" v={r.note ? <T raw>{r.note}</T> : null} />
        </View>
      </Group>
      {isGoingOn(r, now) ? (
        <T v="caption" num>
          {trf('Pharmacies can answer until {0}.', whenInside(r.closes_at))}
        </T>
      ) : null}
    </Section>
  );
}

/** The family's own photo, for as long as it is kept. */
function MyPhoto({ path }: { path: string }) {
  const { data: url } = useData(() => signedUrl(path, 'prescriptions'), [path]);
  if (!url) return null;
  return (
    <Section title="Photo of your prescription">
      <Image source={{ uri: url }} style={{ width: '100%', height: 240, borderRadius: 18, backgroundColor: colors.sunken }} contentFit="contain" accessibilityLabel={tr('Your photo of the prescription')} />
      <T v="caption">Only the pharmacy you choose can open it. We delete it once you have the medicines.</T>
    </Section>
  );
}
