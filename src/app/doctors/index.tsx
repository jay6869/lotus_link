import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { DoctorRow, VisitRow } from '@/components/doctor-cards';
import { DistrictList } from '@/components/location-picker';
import { Banner, Button, Chips, EmptyState, ErrorState, Field, Group, ListRow, Loading, Screen, Section, Sheet, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { doctorVisits, SPECIALTIES, splitVisits, type Doctor, type DoctorVisit } from '@/lib/doctors';
import { must, useData } from '@/lib/hooks';
import { isDemo, supabase } from '@/lib/supabase';

const KINDS = [{ value: 'all', label: 'All doctors' }, ...SPECIALTIES];

/** See a doctor: my numbers first, then the doctors who can be booked here. */
export default function Doctors() {
  const { profile } = useAuth();
  const uid = profile?.id ?? null;
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const [kind, setKind] = useState('all');
  const [district, setDistrict] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQuery(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const { data, error, refreshing, refresh, reload } = useData<{ doctors: Doctor[]; visits: DoctorVisit[]; now: number }>(
    async () => {
      const [d, visits] = await Promise.all([supabase.rpc('search_doctors', { p_query: query || null, p_specialty: kind === 'all' ? null : kind, p_district: district }), doctorVisits()]);
      return { doctors: must(d) as Doctor[], visits, now: Date.now() };
    },
    [query, kind, district],
    { live: uid, wait: !uid }
  );
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading label="Loading doctors" />;
  const { up, past } = splitVisits(data.visits, data.now);
  const filtered = !!query || kind !== 'all' || !!district;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <T v="title" header>
          See a doctor
        </T>
        <T v="small">Take a number, wait at home, and send someone along if you need to.</T>
      </View>

      {up.length ? (
        <Section title="Your numbers">
          <Group>
            {up.map((v) => (
              <VisitRow key={v.id} v={v} now={data.now} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Group>
        <ListRow
          icon="ticket-outline"
          title="I already have a number"
          subtitle="From any hospital, however you booked it. Get the leaving time, a carer to go along and the notes here."
          onPress={() => router.push('/doctors/outside')}
        />
      </Group>

      <Section title="Doctors with their own clinics">
        {isDemo ? <Banner tone="info" icon="flask-outline" title="Sample doctors" body="These doctors and clinics are made up, to show how it works." /> : null}
        <Field value={typed} onChangeText={setTyped} placeholder="Doctor or clinic" icon="search" accessibilityLabel="Search doctors" returnKeyType="search" />
        <Chips scroll options={KINDS} value={kind} onChange={setKind} />
        <View style={{ alignItems: 'flex-start' }}>
          <Button title={district ?? 'Any district'} icon="location-outline" kind="secondary" size="sm" full={false} onPress={() => setPicking(true)} accessibilityLabel={district ? `District: ${district}` : 'Choose a district'} />
        </View>
        <Group inset={data.doctors.length ? 80 : undefined}>
          {data.doctors.length ? (
            data.doctors.map((d) => <DoctorRow key={d.id} d={d} />)
          ) : (
            <EmptyState
              icon="medkit-outline"
              title={filtered ? 'No doctor matches' : 'No doctors here yet'}
              body={filtered ? 'Try another kind of doctor or another district.' : 'Doctors are added after we check them. You can still add a number from any hospital.'}
              action="I already have a number"
              onAction={() => router.push('/doctors/outside')}
            />
          )}
        </Group>
        <T v="small">Soonest first. We don’t rate doctors, and no doctor can pay to be higher in this list.</T>
      </Section>

      {past.length ? (
        <Section title="Past visits">
          <Group>
            {past.slice(0, 10).map((v) => (
              <VisitRow key={v.id} v={v} now={data.now} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Sheet visible={picking} onClose={() => setPicking(false)} title="District">
        <DistrictList
          value={district}
          anyLabel="Any district"
          onChange={(d) => {
            setDistrict(d);
            setPicking(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}
