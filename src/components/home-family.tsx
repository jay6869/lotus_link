import { router } from 'expo-router';
import { Fragment, useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { BellButton, TabHeader } from '@/components/care-cards';
import { careWaiting, CareSide, loadCare, type CareData } from '@/components/home-care';
import { DoctorSide, doctorWaiting, loadDoctors, type DoctorData } from '@/components/home-doctors';
import { LotusLoader } from '@/components/lotus';
import { Appear, STAYS, useArriveAgain } from '@/components/motion';
import { SideChoice } from '@/components/side-choice';
import { EmptyState, ErrorState, Group, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { firstName, greeting } from '@/lib/care';
import { useDoctors } from '@/lib/doctors';
import { showSide, useHomeSide } from '@/lib/home-side';
import { useData, useEvery } from '@/lib/hooks';
import { topUpPlans, useRepeatCare } from '@/lib/repeat-care';
import { useUnread } from '@/lib/unread';

/**
 * Home for a family. At the top they choose between care workers and doctors, and the rest of the page
 * belongs to that side. Both are loaded, so changing sides is instant and each half can say what waits there.
 */
export function FamilyHome() {
  const { profile } = useAuth();
  const { alerts, messages } = useUnread();
  const uid = profile?.id ?? null;
  const doctors = useDoctors();
  // The page opens once, with the side somebody left it on. From then on a side that is still loading says so in its place.
  const [opened, setOpened] = useState(false);
  const chosen = useHomeSide();
  // The choice answers the finger at once. The page below follows a moment later, without holding up the slide.
  const follows = useDeferredValue(chosen);
  const side = opened ? follows : chosen;

  const care = useData<CareData>(() => loadCare(uid!), [uid], { live: uid, wait: !uid });
  const clinic = useData<DoctorData>(loadDoctors, [uid], { live: uid, wait: !uid || !doctors });
  // An offer taken back sends no alert, and the time to leave for the doctor moves with every minute.
  useEvery(care.data?.requests.length ? 60000 : null, care.reload);
  useEvery(clinic.data?.up.length ? 60000 : null, clinic.reload);

  const repeatCare = useRepeatCare();
  useEffect(() => {
    if (repeatCare) topUpPlans();
  }, [repeatCare]);

  const shown = side === 'doctors' ? clinic : care;
  if (shown.data && !opened) setOpened(true);
  if (doctors === undefined || (!opened && !shown.error)) return <Loading />;
  if (!doctors && !care.data) return <ErrorState message={care.error!} onRetry={care.reload} />;

  let page: ReactNode;
  if (!shown.data) page = shown.error ? <NotLoaded message={shown.error} onRetry={shown.reload} /> : <Opening />;
  else page = side === 'doctors' ? <DoctorSide data={clinic.data!} /> : <CareSide data={care.data!} setData={care.setData} />;

  return (
    <Screen
      tab
      refreshing={care.refreshing || clinic.refreshing}
      onRefresh={() => {
        care.refresh();
        if (doctors) clinic.refresh();
      }}>
      <View {...STAYS}>
        <TabHeader subtitle={greeting()} title={firstName(profile?.full_name ?? '')} right={<BellButton count={alerts + messages} onPress={() => router.push('/inbox')} />} />
      </View>
      {doctors ? (
        <View {...STAYS}>
          <SideChoice value={chosen} onChange={showSide} waiting={{ care: careWaiting(care.data), doctors: doctorWaiting(clinic.data) }} />
        </View>
      ) : null}
      <Side name={shown.data ? side : `${side} opening`}>{page}</Side>
    </Screen>
  );
}

/** What belongs to a side comes in when it is chosen: in a browser its parts one after the other (motion.css), on a phone all together. */
function Side({ name, children }: { name: string; children: ReactNode }) {
  const again = useArriveAgain();
  const shown = useRef(name);
  // Before it is painted, so nothing flashes.
  useLayoutEffect(() => {
    if (shown.current === name) return;
    shown.current = name;
    again();
  }, [name, again]);
  if (Platform.OS === 'web') return <Fragment key={name}>{children}</Fragment>;
  return (
    <Appear key={name} kind="fade" style={{ gap: 24 }}>
      {children}
    </Appear>
  );
}

function Opening() {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48 }}>
      <LotusLoader />
    </View>
  );
}

function NotLoaded({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Group>
      <EmptyState icon="cloud-offline-outline" title="Couldn't load this" body={message} action="Try again" onAction={onRetry} />
    </Group>
  );
}

