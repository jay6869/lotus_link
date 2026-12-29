import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { TabHeader } from '@/components/care-cards';
import { DoctorRow } from '@/components/doctor-cards';
import { DoctorsSoon } from '@/components/doctors-soon';
import { DistrictList } from '@/components/location-picker';
import { SearchBox } from '@/components/search-box';
import { Banner, Button, Chips, EmptyState, ErrorState, Group, Loading, Row, ScreenList, Sheet, T } from '@/components/ui';
import { searchDoctors, SPECIALTIES, useDoctors, useDoctorsSoon, type Doctor, type Specialty } from '@/lib/doctors';
import { showSide } from '@/lib/home-side';
import { useData } from '@/lib/hooks';
import { isDemo } from '@/lib/supabase';

/** Doctors with their own clinics who give out numbers here. The doctors' side of the second tab. */
export default function Doctors() {
  const ready = useDoctors();
  const soon = useDoctorsSoon();
  // The kind of doctor is part of the address, so Home can open this list on one of them.
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const picked: Specialty | 'all' = SPECIALTIES.find((x) => x.value === kind)?.value ?? 'all';
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [district, setDistrict] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  // Opened from a link: the tab bar and Home follow.
  useFocusEffect(
    useCallback(() => {
      if (ready) showSide('doctors');
    }, [ready])
  );

  useEffect(() => {
    const t = setTimeout(() => setSubmitted(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data, error, refreshing, refresh, reload } = useData<Doctor[]>(
    () => searchDoctors({ p_query: submitted || null, p_specialty: picked === 'all' ? null : picked, p_district: district }),
    [submitted, picked, district],
    { wait: !ready }
  );

  // The database has no doctors yet (migration 10), or nobody could ask.
  if (soon) return <DoctorsSoon />;
  if (ready === false) return <Redirect href="/" />;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctors" />;

  const filtered = !!submitted || picked !== 'all' || !!district;
  const pick = (v: Specialty | 'all') => router.setParams({ kind: v === 'all' ? undefined : v });

  return (
    <>
      <ScreenList
        tab
        data={data}
        keyExtractor={(d) => d.id}
        inset={80}
        refreshing={refreshing}
        onRefresh={refresh}
        renderItem={(d) => <DoctorRow d={d} />}
        header={
          <>
            <TabHeader title="Find a doctor" subtitle="Take a number and wait at home" />
            <Row gap={8}>
              <SearchBox
                value={query}
                onChange={setQuery}
                onClear={() => {
                  setQuery('');
                  setSubmitted('');
                }}
                onSubmit={() => setSubmitted(query.trim())}
                placeholder="Doctor or clinic"
                label="Search doctors"
              />
              <Button
                title={district ?? 'District'}
                icon="location-outline"
                kind={district ? 'soft' : 'secondary'}
                size="md"
                full={false}
                onPress={() => setOpen(true)}
                accessibilityLabel={district ? `District: ${district}` : 'Choose a district'}
              />
            </Row>
            <Chips scroll options={[{ value: 'all' as const, label: 'All doctors' }, ...SPECIALTIES]} value={picked} onChange={pick} />
            {isDemo ? <Banner tone="info" icon="flask-outline" title="Sample doctors" body="These doctors and clinics are made up, to show how it works." /> : null}
            {error ? <Banner tone="danger" icon="cloud-offline-outline" title="This list may be old" body={error} /> : null}
          </>
        }
        empty={
          <Group>
            {filtered ? (
              <EmptyState
                icon="search"
                title="No doctor matches"
                body="Try another kind of doctor or another district."
                action="Clear search and filters"
                onAction={() => {
                  setQuery('');
                  setSubmitted('');
                  setDistrict(null);
                  pick('all');
                }}
              />
            ) : (
              <EmptyState icon="medkit-outline" title="No doctors here yet" body="Doctors are added after we check them. You can still add a number from any hospital." />
            )}
          </Group>
        }
        footer={
          <View style={{ gap: 14 }}>
            <Button title="I already have a number" kind="soft" icon="add" onPress={() => router.push('/doctors/outside')} />
            {data.length ? (
              <T v="caption" center>
                Soonest first. We don’t rate doctors, and no doctor can pay to be higher in this list.
              </T>
            ) : null}
          </View>
        }
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title="District">
        <DistrictList
          value={district}
          anyLabel="Any district"
          onChange={(d) => {
            setDistrict(d);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}
