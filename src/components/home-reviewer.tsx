import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts';
import { BellButton, TabHeader } from '@/components/care-cards';
import { Press } from '@/components/motion';
import { Avatar, Button, Chips, confirm, EmptyState, ErrorState, Figures, Group, ListRow, Loading, notify, Pill, Row, Screen, Section, Sign, T, type IconName } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { APPLICATION_STATUS_TEXT, durationText, effectiveStatus, greeting, plural, timeAgo, timeLeft, typeInfo, typeTitle, whenText, type AdminStats, type ApplicationStatus, type CareRequest, type Provider } from '@/lib/care';
import { specialtyLabel, useDoctors, type DoctorStatus, type DoctorToCheck } from '@/lib/doctors';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { useUnread, waitingReviews } from '@/lib/unread';
import { offersOf } from '@/lib/visits';
import { colors } from '@/theme';

type Application = Pick<Provider, 'id' | 'status' | 'types' | 'district' | 'submitted_at' | 'approved_at'> & { profile: { full_name: string } | null };
type Report = { id: string; reason: string; created_at: string; booking_id: string | null; reported: { full_name: string } | null };
type OpenRequest = Pick<CareRequest, 'id' | 'status' | 'provider_type' | 'district' | 'setting' | 'start_at' | 'pattern' | 'hours_per_day' | 'days' | 'urgency' | 'created_at' | 'expires_at' | 'target_provider_id'> & {
  responses: { status: string }[];
};
type Data = {
  stats: AdminStats;
  applications: Application[];
  /** Approved carers who added a certificate or photo that nobody has looked at yet. */
  added: Application[];
  reports: Report[];
  requests: OpenRequest[];
  /** Doctors who asked to be listed, or all of them. */
  doctors: DoctorToCheck[];
};

const APPLICATION = 'id, status, types, district, submitted_at, approved_at, profile:profiles!providers_id_fkey(full_name)';

const FILTERS: { value: string; label: string; title: string; empty: string; statuses: ApplicationStatus[] }[] = [
  { value: 'todo', label: 'To review', title: 'Carers waiting for review', empty: 'No carer is waiting. New applications show up here.', statuses: ['submitted', 'under_review'] },
  { value: 'changes', label: 'Waiting on carer', title: 'Asked for changes', empty: 'No carer has changes to make.', statuses: ['changes_requested'] },
  { value: 'approved', label: 'Approved', title: 'Approved carers', empty: 'No carer is approved yet.', statuses: ['approved'] },
  { value: 'closed', label: 'Rejected / suspended', title: 'Rejected or suspended', empty: 'No one is rejected or suspended.', statuses: ['rejected', 'suspended'] },
];

const DOCTOR_STATUS: Record<DoctorStatus, string> = { submitted: 'To review', approved: 'Approved', changes_requested: 'Waiting for changes', rejected: 'Rejected', suspended: 'Suspended' };

/** Rows before "Show all", so that open reports stay in reach when many carers wait. */
const FIRST = 5;

/**
 * What a reviewer works on: carers waiting for a decision, open reports and the
 * families' open requests. It is the first tab on the review side, and /admin for links.
 */
export function ReviewerHome({ tab }: { tab?: boolean }) {
  const { profile } = useAuth();
  const { alerts, setReviews } = useUnread();
  const uid = profile?.id ?? null;
  const [filter, setFilter] = useState('todo');
  const [all, setAll] = useState(false);
  const withDoctors = useDoctors();
  const [allDoctors, setAllDoctors] = useState(false);
  const shown = FILTERS.find((f) => f.value === filter)!;

  const { data, refreshing, refresh, reload, error } = useData<Data>(
    async () => {
      const [s, p, d, r, q, m] = await Promise.all([
        supabase.rpc('admin_stats'),
        // Only what the list shows: the NIC number, birth date and home stay on the application page.
        supabase
          .from('providers')
          .select(APPLICATION)
          .in('status', shown.statuses)
          // Who has waited longest comes first; in the other lists, who was sent in last.
          .order('submitted_at', { ascending: filter === 'todo' })
          .limit(100),
        supabase.from('provider_documents').select(`provider_id, provider:providers(${APPLICATION})`).eq('status', 'pending').order('created_at', { ascending: true }).limit(200),
        supabase
          .from('reports')
          .select('id, reason, created_at, booking_id, reported:profiles!reports_reported_id_fkey(full_name)')
          .eq('resolved', false)
          .order('created_at', { ascending: false })
          .limit(50),
        // Never the patient's name or address.
        supabase
          .from('care_requests')
          .select('id, status, provider_type, district, setting, start_at, pattern, hours_per_day, days, urgency, created_at, expires_at, target_provider_id, responses:request_responses(status)')
          .eq('status', 'open')
          .order('start_at', { ascending: true })
          .limit(100),
        withDoctors ? supabase.rpc('admin_doctors', { p_all: allDoctors }) : null,
      ]);
      const stats = must(s) as AdminStats;
      const seen = new Set<string>();
      const added = (must(d) as unknown as { provider: Application | null }[]).flatMap((x) => (x.provider?.status === 'approved' && !seen.has(x.provider.id) && seen.add(x.provider.id) ? [x.provider] : []));
      setReviews(waitingReviews(stats, added.length));
      return {
        stats,
        added,
        applications: must(p) as unknown as Application[],
        reports: must(r) as unknown as Report[],
        requests: (must(q) as unknown as OpenRequest[]).filter((x) => effectiveStatus(x) === 'open'),
        doctors: m ? (must(m) as DoctorToCheck[]) : [],
      };
    },
    [filter, withDoctors, allDoctors],
    { live: uid }
  );

  // New work shows up by itself while the page is open, also without an alert.
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(reload, 30000);
      return () => clearInterval(t);
    }, [reload])
  );

  if (!data && error) return <ErrorState title="Could not load the review page" message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading the review page" />;
  const { stats, reports, requests, added, doctors } = data;
  const applications = filter === 'todo' ? [...data.applications, ...added] : data.applications;
  const rows = all ? applications : applications.slice(0, FIRST);

  function choose(value: string) {
    setFilter(value);
    setAll(false);
  }

  async function resolve(id: string) {
    if (!(await confirm('Mark this report resolved?', 'It leaves the open list. Do this only after you have followed up with both sides.', 'Mark resolved'))) return;
    const { error: e } = await supabase.from('reports').update({ resolved: true }).eq('id', id);
    if (e) notify('Not saved', errorText(e));
    reload();
  }

  return (
    <Screen tab={tab} refreshing={refreshing} onRefresh={refresh}>
      {tab ? <TabHeader subtitle={greeting()} title="Review" right={<BellButton count={alerts} onPress={() => router.push('/inbox')} />} /> : null}

      <Section
        title={applications.length ? `${tr(shown.title)} (${applications.length})` : shown.title}
        action={rows.length < applications.length ? 'Show all' : undefined}
        onAction={() => setAll(true)}>
        <Chips scroll options={FILTERS} value={filter} onChange={choose} />
        <Group inset={applications.length ? 72 : undefined}>
          {applications.length ? rows.map((p) => <ApplicationRow key={p.id} p={p} added={filter === 'todo' && added.includes(p)} />) : <EmptyState icon="checkmark-done-circle-outline" title="Nothing here" body={shown.empty} />}
        </Group>
      </Section>

      {withDoctors ? (
        <Section
          title={doctors.length ? trf(allDoctors ? 'Doctors ({0})' : 'Doctors to check ({0})', doctors.length) : 'Doctors to check'}
          action={allDoctors ? 'Only those to check' : 'Show all'}
          actionLabel={allDoctors ? 'Show only the doctors to check' : 'Show all doctors'}
          onAction={() => setAllDoctors(!allDoctors)}>
          {doctors.length ? (
            <Group inset={52}>
              {doctors.map((d) => (
                <ListRow
                  key={d.id}
                  icon="medkit-outline"
                  title={d.full_name}
                  subtitle={[tr(specialtyLabel(d.specialty)), `SLMC ${d.slmc_no}`, allDoctors ? tr(DOCTOR_STATUS[d.status]) : trf('Sent {0}', tr(timeAgo(d.sent_at)))].join(' · ')}
                  onPress={() => router.push(`/admin/doctor/${d.id}`)}
                />
              ))}
            </Group>
          ) : (
            <T v="small">No doctor is waiting. New ones show up here.</T>
          )}
        </Section>
      ) : null}

      {reports.length ? (
        <Section title={`Open reports (${reports.length})`}>
          <Group>
            {reports.map((r) => (
              <View key={r.id} style={{ padding: 16, gap: 8 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={8}>
                  <T v="h3" style={{ flex: 1 }}>
                    About {r.reported?.full_name ?? 'someone'}
                  </T>
                  <T v="caption">{timeAgo(r.created_at)}</T>
                </Row>
                <T raw>{r.reason}</T>
                <Row gap={8} wrap>
                  {r.booking_id ? <Button title="Open booking" kind="secondary" size="sm" full={false} onPress={() => router.push(`/admin/booking/${r.booking_id}`)} /> : null}
                  <Button title="Mark resolved" kind="soft" size="sm" full={false} icon="checkmark" onPress={() => resolve(r.id)} />
                </Row>
              </View>
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title={requests.length ? `Family requests without a carer (${requests.length})` : 'Family requests without a carer'}>
        {requests.length ? (
          <Group inset={52}>
            {requests.map((r) => (
              <OpenRequestRow key={r.id} r={r} />
            ))}
          </Group>
        ) : (
          <T v="small">No open requests right now.</T>
        )}
      </Section>

      <AlertsPrompt text="We will tell you when a carer applies or someone reports a problem." />

      <Section title="Numbers">
        <Group>
          <View style={{ padding: 16 }}>
            <Figures
              items={[
                { value: String(stats.approved), label: stats.approved === 1 ? 'Approved carer' : 'Approved carers' },
                { value: String(stats.active_bookings), label: stats.active_bookings === 1 ? 'Active booking' : 'Active bookings' },
                { value: String(stats.completed_bookings), label: 'Completed' },
              ]}
            />
          </View>
        </Group>
      </Section>
    </Screen>
  );
}

function ApplicationRow({ p, added }: { p: Application; added: boolean }) {
  // A carer who was approved before is back because of a report, low ratings or a new type of work.
  const back = !!p.approved_at && (p.status === 'under_review' || p.status === 'submitted');
  const status = added ? 'Documents to check' : back ? (p.status === 'under_review' ? 'Paused, please check' : 'Changed type of work') : p.status === 'submitted' ? 'New application' : APPLICATION_STATUS_TEXT[p.status];
  const name = p.profile?.full_name || 'No name';
  const types = p.types.map((x) => tr(typeTitle(x))).join(', ');
  const sent = p.submitted_at ? trf('Sent {0}', tr(timeAgo(p.submitted_at))) : null;
  return (
    <Press
      feel="row"
      onPress={() => router.push(`/admin/${p.id}`)}
      accessibilityRole="button"
      accessibilityLabel={[name, tr(status), types, tr(p.district), sent].filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
      <Avatar name={name} size={44} />
      <View style={{ flex: 1, gap: 4 }}>
        <T v="h3" raw={!!p.profile?.full_name}>
          {name}
        </T>
        <T v="small">{[types, p.district].filter(Boolean).join(' · ')}</T>
        <Row gap={8} wrap>
          <Pill text={status} tone={added ? 'warn' : p.status === 'approved' ? 'ok' : p.status === 'submitted' || back ? 'warn' : p.status === 'rejected' || p.status === 'suspended' ? 'danger' : 'grey'} />
          {sent ? <T v="caption">{sent}</T> : null}
        </Row>
      </View>
      <Sign name="chevron-forward" size={18} color={colors.muted} />
    </Press>
  );
}

/** So the team can see who still needs a carer. Anonymous, like the carers' job list. */
function OpenRequestRow({ r }: { r: OpenRequest }) {
  const t = typeInfo(r.provider_type);
  const offers = offersOf(r);
  return (
    <View style={{ flexDirection: 'row', gap: 12, padding: 16 }} accessible accessibilityLabel={[t.title, r.district, offers ? plural(offers, 'offer') : 'No offers yet', whenText(r.start_at), durationText(r), timeLeft(r.expires_at)].map((x) => tr(x)).join(', ')}>
      <Ionicons name={`${t.icon}-outline` as IconName} size={24} color={colors.primary} />
      <View style={{ flex: 1, gap: 4 }}>
        <T v="h3">
          {tr(t.title)}, {tr(r.district)}
        </T>
        <T v="small">
          {whenText(r.start_at)} · {durationText(r)}
        </T>
        <Row gap={8} wrap>
          <Pill text={offers ? `${plural(offers, 'offer')} to choose from` : r.target_provider_id ? 'Waiting for one carer' : 'No offers yet'} tone={offers ? 'ok' : r.urgency === 'asap' ? 'danger' : 'warn'} />
          <T v="caption">
            Posted {timeAgo(r.created_at)} · {timeLeft(r.expires_at)}
          </T>
        </Row>
      </View>
    </View>
  );
}
