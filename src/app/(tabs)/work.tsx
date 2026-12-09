import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch } from 'react-native';

import { Badge, Button, C, Card, Empty, H2, P, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  APPLICATION_STATUS_TEXT,
  BUDGET_UNITS,
  PATTERNS,
  formatLkr,
  formatWhen,
  labelOf,
  serviceLabel,
  typeTitle,
  type NearbyRequest,
  type Provider,
} from '@/lib/care';
import { supabase } from '@/lib/supabase';

export default function Work() {
  const { profile } = useAuth();
  const [provider, setProvider] = useState<Provider | null | undefined>(undefined);
  const [jobs, setJobs] = useState<NearbyRequest[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    const { data } = await supabase.from('providers').select('*').eq('id', profile.id).maybeSingle();
    setProvider(data);
    if (data?.status === 'approved') {
      const { data: rows } = await supabase.rpc('nearby_requests');
      setJobs((rows as NearbyRequest[]) ?? []);
    }
    setRefreshing(false);
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function setAvailable(v: boolean) {
    setProvider((p) => (p ? { ...p, available_now: v } : p));
    await supabase.from('providers').update({ available_now: v }).eq('id', profile!.id);
    load();
  }

  if (provider === undefined) return <Screen>{null}</Screen>;

  if (provider === null) {
    return (
      <Screen>
        <H2>Offer care with Lotus Link</H2>
        <P>
          Care workers, patient attendants and helpers can sign up, add their qualifications and get verified. Once approved,
          you will see care requests near you and choose the ones you want.
        </P>
        <Card>
          <P>You will need:</P>
          <P muted>• Your NIC (front and back) and a selfie</P>
          <P muted>• A Grama Niladhari character certificate</P>
          <P muted>• Certificates such as NVQ Caregiver, Diploma in Nursing, BSc Nursing or Nursing Council registration (care workers)</P>
          <P muted>• Two references (care workers and patient attendants)</P>
        </Card>
        <Button title="Start application" onPress={() => router.push('/provider/apply')} />
      </Screen>
    );
  }

  if (provider.status !== 'approved') {
    const tone = provider.status === 'changes_requested' ? 'warn' : provider.status === 'rejected' || provider.status === 'suspended' ? 'danger' : 'sage';
    const canEdit = provider.status === 'draft' || provider.status === 'changes_requested';
    return (
      <Screen refreshing={refreshing} onRefresh={load}>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Your application</H2>
            <Badge text={APPLICATION_STATUS_TEXT[provider.status]} tone={tone} />
          </Row>
          <P muted>{provider.types.map(typeTitle).join(', ') || 'No type chosen yet'}</P>
          {provider.review_note ? <P>Reviewer note: {provider.review_note}</P> : null}
          {provider.status === 'submitted' || provider.status === 'under_review' ? (
            <P muted>We check documents and call references, usually within 3 working days.</P>
          ) : null}
        </Card>
        <Button title={canEdit ? 'Continue application' : 'View application'} onPress={() => router.push('/provider/apply')} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Available for work</H2>
          <Switch value={provider.available_now} onValueChange={setAvailable} trackColor={{ true: C.sage }} />
        </Row>
        <P muted>
          {provider.types.map(typeTitle).join(', ')} · within {provider.radius_km} km of {provider.town || provider.district}
        </P>
        <Button title="Edit my profile" kind="secondary" onPress={() => router.push('/provider/apply')} />
      </Card>

      <H2>Requests near you</H2>
      {!provider.available_now ? (
        <Empty title="You are not available" body="Turn on availability to see new requests." />
      ) : jobs.length === 0 ? (
        <Empty title="Nothing nearby right now" body="Pull down to refresh. Requests that match your work types and area show up here." />
      ) : (
        jobs.map((j) => (
          <Card key={j.id} onPress={() => router.push(`/provider/job/${j.id}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ fontWeight: '700' }}>{typeTitle(j.provider_type)}</P>
              <Row>
                {j.urgency === 'asap' ? <Badge text="Urgent" tone="danger" /> : null}
                {j.my_response === 'interested' ? <Badge text="You responded" /> : null}
              </Row>
            </Row>
            <P>{j.services.map(serviceLabel).join(', ')}</P>
            <P muted>
              {j.distance_km} km · {j.setting === 'hospital' ? j.hospital_name : j.district} · {formatWhen(j.start_at)}
            </P>
            <P muted>
              {labelOf(PATTERNS, j.pattern)}, {j.days} day(s)
              {j.budget_amount ? ` · ${formatLkr(j.budget_amount)} ${labelOf(BUDGET_UNITS, j.budget_unit)}` : ''}
            </P>
          </Card>
        ))
      )}
    </Screen>
  );
}
