import * as Location from 'expo-location';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { TabHeader } from '@/components/care-cards';
import { DistrictList } from '@/components/location-picker';
import { PharmaciesSoon } from '@/components/pharmacies-soon';
import { PharmacyRow } from '@/components/pharmacy-cards';
import { SearchBox } from '@/components/search-box';
import { Banner, Button, Chips, EmptyState, ErrorState, ErrorText, Group, Loading, Row, ScreenList, Sheet, T } from '@/components/ui';
import { currentPosition } from '@/lib/here';
import { showSide } from '@/lib/home-side';
import { useData } from '@/lib/hooks';
import { openNow, searchPharmacies, usePharmacies, usePharmaciesSoon, type Pharmacy } from '@/lib/pharmacy';
import { isDemo } from '@/lib/supabase';

/** A place to about a kilometre: enough to put the nearest pharmacy first. */
type Spot = { lat: number; lng: number };

/** Pharmacies whose licence was checked. The pharmacies' side of the second tab. */
export default function Pharmacies() {
  const ready = usePharmacies();
  const soon = usePharmaciesSoon();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [district, setDistrict] = useState<string | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [open, setOpen] = useState(false);

  // Opened from a link: the tab bar and Home follow.
  useFocusEffect(
    useCallback(() => {
      if (ready) showSide('pharmacy');
    }, [ready])
  );

  useEffect(() => {
    const t = setTimeout(() => setSubmitted(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data, error, refreshing, refresh, reload } = useData<{ list: Pharmacy[]; now: number }>(
    async () => ({ list: await searchPharmacies({ p_query: submitted || null, p_district: district, p_lat: spot?.lat ?? null, p_lng: spot?.lng ?? null }), now: Date.now() }),
    [submitted, district, spot],
    { wait: !ready }
  );

  // The database has no pharmacies yet (migration 12), or nobody could ask.
  if (soon) return <PharmaciesSoon />;
  if (ready === false) return <Redirect href="/" />;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading pharmacies" />;

  const { now } = data;
  const list = openOnly ? data.list.filter((p) => openNow(p.hours, now).open) : data.list;
  const filtered = !!submitted || !!district || openOnly;
  const where = spot ? 'Near me' : (district ?? 'District');

  return (
    <>
      <ScreenList
        tab
        data={list}
        keyExtractor={(p) => p.id}
        inset={80}
        refreshing={refreshing}
        onRefresh={refresh}
        renderItem={(p) => <PharmacyRow p={p} now={now} />}
        header={
          <>
            <TabHeader title="Find a pharmacy" subtitle="Ask who has your medicines" />
            {data.list.length ? <Button title="Ask for medicines" icon="add" onPress={() => router.push('/medicine/new')} /> : null}
            <Row gap={8}>
              <SearchBox
                value={query}
                onChange={setQuery}
                onClear={() => {
                  setQuery('');
                  setSubmitted('');
                }}
                onSubmit={() => setSubmitted(query.trim())}
                placeholder="Name or town"
                label="Search pharmacies"
              />
              <Button
                title={where}
                icon={spot ? 'navigate-outline' : 'location-outline'}
                kind={spot || district ? 'soft' : 'secondary'}
                size="md"
                full={false}
                onPress={() => setOpen(true)}
                accessibilityLabel={spot ? 'Nearest to me first. Change' : district ? `District: ${district}` : 'Choose a district'}
              />
            </Row>
            <Chips
              scroll
              options={[
                { value: 'all', label: 'All pharmacies' },
                { value: 'open', label: 'Open now' },
              ]}
              value={openOnly ? 'open' : 'all'}
              onChange={(v) => setOpenOnly(v === 'open')}
            />
            {isDemo ? <Banner tone="info" icon="flask-outline" title="Sample pharmacies" body="These pharmacies are made up, to show how it works." /> : null}
            {error ? <Banner tone="danger" icon="cloud-offline-outline" title="This list may be old" body={error} /> : null}
          </>
        }
        empty={
          <Group>
            {filtered ? (
              <EmptyState
                icon="search"
                title="No pharmacy matches"
                body="Try another name or another district."
                action="Clear search and filters"
                onAction={() => {
                  setQuery('');
                  setSubmitted('');
                  setDistrict(null);
                  setOpenOnly(false);
                }}
              />
            ) : (
              <EmptyState icon="storefront-outline" title="No pharmacies here yet" body="Pharmacies are added after we check their licence. Until then, call or visit a pharmacy near you." />
            )}
          </Group>
        }
        footer={
          list.length ? (
            <T v="caption" center>
              We don’t rate pharmacies, and no pharmacy can pay to be higher in this list.
            </T>
          ) : undefined
        }
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Where?">
        <NearMe
          on={!!spot}
          onFound={(at) => {
            setSpot(at);
            setDistrict(null);
            setOpen(false);
          }}
        />
        <DistrictList
          value={spot ? null : district}
          anyLabel="Any district"
          onChange={(d) => {
            setDistrict(d);
            setSpot(null);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/** Asks the phone where it is, once, to put the nearest pharmacies first. It is not kept. */
function NearMe({ on, onFound }: { on: boolean; onFound: (at: Spot) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function find() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setErr('Location permission was not given. Pick your district instead.');
      const fix = await currentPosition(15000);
      if (!fix) return setErr('We could not find your location. Try again, or pick your district.');
      onFound({ lat: Math.round(fix.latitude * 100) / 100, lng: Math.round(fix.longitude * 100) / 100 });
    } catch {
      setErr('We could not find your location. Try again, or pick your district.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 10 }}>
      <Button title={on ? 'Refresh my location' : 'Nearest to me first'} icon="navigate-outline" kind="secondary" size="md" onPress={find} loading={busy} />
      <ErrorText text={err} />
    </View>
  );
}
