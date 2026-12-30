import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { PharmaciesSoon } from '@/components/pharmacies-soon';
import { CounterRow } from '@/components/pharmacy-cards';
import { Banner, Button, Card, EmptyState, ErrorState, ErrorText, Group, ListRow, Loading, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dateText, placeText } from '@/lib/care';
import { openSampleCounter } from '@/lib/demo-pharmacy';
import { useData, useEvery } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { counterList, daysLeft, isOver, myPharmacy, openNow, spanText, updateMyPharmacy, usePharmacies, usePharmaciesSoon, type CounterItem, type MyPharmacy } from '@/lib/pharmacy';
import { errorText, isDemo } from '@/lib/supabase';

/** How many finished requests are shown before "Show all". */
const FIRST = 5;

/** "For pharmacies": apply once, then answer families nearby and keep their medicines ready from here. */
export default function MyCounter() {
  const { profile } = useAuth();
  const known = usePharmacies() !== undefined;
  const soon = usePharmaciesSoon();
  const { data, error, reload, refreshing, refresh } = useData<{ p: MyPharmacy | null; list: CounterItem[]; now: number }>(
    async () => {
      const [p, list] = await Promise.all([myPharmacy(), counterList()]);
      return { p, list, now: Date.now() };
    },
    [],
    { live: profile?.id ?? null, wait: !profile || !known || soon }
  );
  useEvery(data?.p?.status === 'approved' ? 60000 : null, reload);

  if (soon) return <PharmaciesSoon counter />;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (!data.p) return <Welcome onSample={reload} />;
  return <Counter p={data.p} list={data.list} now={data.now} reload={reload} refreshing={refreshing} refresh={refresh} />;
}

function Counter({ p, list, now, reload, refreshing, refresh }: { p: MyPharmacy; list: CounterItem[]; now: number; reload: () => Promise<void>; refreshing: boolean; refresh: () => void }) {
  const [all, setAll] = useState(false);
  const listed = p.status === 'approved';
  const of = (state: CounterItem['state']) => list.filter((x) => x.state === state);
  const over = list.filter(isOver);
  const parts = [
    { title: 'To answer', items: of('new') },
    { title: 'Put aside for a family', items: of('reserved') },
    { title: 'Waiting to be collected', items: of('ready') },
    { title: 'You answered', items: of('answered') },
  ].filter((x) => x.items.length);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 4 }}>
        <T v="title" header raw>
          {p.name}
        </T>
        <T v="small" raw num>
          {[placeText([p.address], p.district), openNow(p.hours, now).text].join(' · ')}
        </T>
      </View>

      <Status p={p} now={now} />
      {listed ? <Taking key={String(p.paused)} p={p} reload={reload} /> : null}

      {parts.map((x) => (
        <Section key={x.title} title={x.title}>
          <Group>
            {x.items.map((r) => (
              <CounterRow key={r.id} x={r} />
            ))}
          </Group>
        </Section>
      ))}

      {listed && !parts.length ? (
        <Group>
          <EmptyState icon="bandage-outline" title="No requests right now" body="You get an alert when a family near you looks for medicines." />
        </Group>
      ) : null}
      {listed ? <AlertsPrompt text="We tell you when a family nearby looks for medicines and when somebody chooses you." /> : null}

      {over.length ? (
        <Section title="Finished">
          <Group>
            {(all ? over : over.slice(0, FIRST)).map((r) => (
              <CounterRow key={r.id} x={r} />
            ))}
          </Group>
          {!all && over.length > FIRST ? <Button title="Show all" kind="soft" size="md" onPress={() => setAll(true)} /> : null}
        </Section>
      ) : null}

      <Section title="My pharmacy">
        <Group>
          <ListRow icon="time-outline" title="Phone and opening hours" subtitle={trf('Monday to Friday: {0}', spanText(p.hours.week))} onPress={() => router.push('/counter/hours')} />
          {p.status === 'rejected' || p.status === 'suspended' ? null : (
            <ListRow icon="shield-checkmark-outline" title="Licence and address" subtitle={trf('Licence {0}, until {1}', p.licence_no, dateText(p.licence_until))} onPress={() => router.push('/counter/join')} />
          )}
          {listed ? <ListRow icon="eye-outline" title="How families see it" onPress={() => router.push(`/pharmacies/${p.id}`)} /> : null}
        </Group>
      </Section>
    </Screen>
  );
}

/** What our team says about the pharmacy, and the licence before it runs out. */
function Status({ p, now }: { p: MyPharmacy; now: number }) {
  const change = (title: string) => <Button title={title} kind="secondary" size="md" onPress={() => router.push('/counter/join')} />;
  if (p.status === 'submitted') return <Banner tone="info" icon="time-outline" title="We are checking your licence" body="You get an alert when it is done. Families can’t see your pharmacy until then." />;
  if (p.status !== 'approved') {
    return (
      <Card tone="warn">
        <T v="h3">{p.status === 'changes_requested' ? 'Please change something' : p.status === 'suspended' ? 'Our team paused your pharmacy' : 'Your pharmacy is not listed'}</T>
        {p.review_note ? <T raw>{p.review_note}</T> : null}
        {p.status === 'changes_requested' ? change('Change my details') : <Button title="Write to us" kind="secondary" size="md" onPress={() => router.push('/help')} />}
      </Card>
    );
  }
  if (p.changes) return <Banner tone="info" icon="time-outline" title="We are checking your new details" body="Families see the old ones until then." />;
  const left = daysLeft(p.licence_until, now);
  if (left < 0) {
    return (
      <Card tone="danger">
        <T v="h3">Your licence has run out</T>
        <T>Families can’t ask you until we have checked the new one.</T>
        {change('Send the new licence')}
      </Card>
    );
  }
  return (
    <>
      {p.review_note ? (
        <Card tone="warn">
          <T v="h3">Your new details were not taken over</T>
          <T raw>{p.review_note}</T>
          {change('Change my details')}
        </Card>
      ) : null}
      {left <= 30 ? (
        <Card tone="warn">
          <T v="h3" num>
            {trf('Your licence runs out on {0}', dateText(p.licence_until))}
          </T>
          <T>Send the new one before that day, so families can go on asking you.</T>
          {change('Send the new licence')}
        </Card>
      ) : null}
    </>
  );
}

/** A break: nobody can ask, what is already promised goes on. */
function Taking({ p, reload }: { p: MyPharmacy; reload: () => Promise<void> }) {
  const [on, setOn] = useState(!p.paused);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function change(next: boolean) {
    if (busy) return;
    setOn(next);
    setErr(null);
    setBusy(true);
    try {
      await updateMyPharmacy(p.phone, p.hours, !next);
      await reload();
    } catch (e) {
      setOn(!next);
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Group>
        <Row gap={12} style={{ padding: 16 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="strong">Take new requests</T>
            <T v="small">{on ? 'Families near you can ask what you have.' : 'Nobody can ask you now. What you promised still counts.'}</T>
          </View>
          <Toggle value={on} onChange={change} label="Take new requests" disabled={busy} />
        </Row>
      </Group>
      <ErrorText text={err} />
    </View>
  );
}

function Welcome({ onSample }: { onSample: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  async function sample() {
    setBusy(true);
    openSampleCounter();
    await onSample();
    setBusy(false);
  }
  return (
    <Screen
      footer={
        <>
          <Button title="List my pharmacy" icon="add" onPress={() => router.push('/counter/join')} />
          {isDemo ? <Button title="Open a sample pharmacy" kind="secondary" loading={busy} onPress={sample} /> : null}
        </>
      }>
      <T v="title" header>
        Families nearby ask, you answer
      </T>
      <T>They write down what they need. You say what you have. Who chooses you comes to your counter and pays there.</T>
      <Group>
        <ListRow icon="bandage-outline" title="One list instead of many calls" subtitle="Every medicine with its strength and number, and if there is a prescription." />
        <ListRow icon="eye-off-outline" title="No public prices" subtitle="Only the family that asked sees your answer. Nothing is advertised and nothing is sold here." />
        <ListRow icon="shield-checkmark-outline" title="Checked pharmacies only" subtitle="We compare your licence with the list of the National Medicines Regulatory Authority. There are no ratings and no paid places." />
      </Group>
      <T v="caption">{tr('Have the licence of the pharmacy and the registration number of the pharmacist ready.')}</T>
    </Screen>
  );
}
