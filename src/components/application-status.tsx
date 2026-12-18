import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { APPLICATION_STATUS_TEXT, formatWhen, type Provider } from '@/lib/care';
import { colors } from '@/theme';
import { Banner, Button, Group, Pill, Row, T, type IconName, type Tone } from './ui';

type Copy = { title: string; body: string; action: string; kind: 'primary' | 'secondary'; tone: Tone; icon: IconName };

function copyFor(p: Provider | null): Copy {
  if (!p) {
    return {
      title: 'Start working with Lotus Link',
      body: 'Apply as a care worker, patient attendant or helper. Have your NIC and certificates ready; it takes about 10 minutes.',
      action: 'Start application',
      kind: 'primary',
      tone: 'grey',
      icon: 'document-text-outline',
    };
  }
  switch (p.status) {
    case 'draft':
      return { title: 'Your application is not sent yet', body: 'Finish the remaining steps and send it for review. Your answers are saved.', action: 'Continue application', kind: 'primary', tone: 'grey', icon: 'create-outline' };
    case 'under_review':
      // An approved carer can be paused after a safety report or low ratings.
      if (p.approved_at) {
        return {
          title: 'Paused while we check',
          body: 'A reviewer is looking at a recent report or ratings and will call you. You do not get new jobs until then. Your confirmed bookings stay as they are.',
          action: 'Get help',
          kind: 'secondary',
          tone: 'warn',
          icon: 'pause-circle-outline',
        };
      }
    // falls through
    case 'submitted':
      return {
        title: APPLICATION_STATUS_TEXT[p.status],
        body: `${p.submitted_at ? `Sent ${formatWhen(p.submitted_at)}. ` : ''}We check your documents and call your references, usually within 2 working days. It is locked while we review.`,
        action: 'View application',
        kind: 'secondary',
        tone: 'info',
        icon: 'time-outline',
      };
    case 'changes_requested':
      return { title: 'Changes needed', body: 'The reviewer asked for a change. Fix it and send your application again.', action: 'Fix and resend', kind: 'primary', tone: 'warn', icon: 'alert-circle-outline' };
    case 'rejected':
      return { title: 'Not approved', body: 'Your application was not approved. If you think this is a mistake, contact support from Help.', action: 'Get help', kind: 'secondary', tone: 'danger', icon: 'close-circle-outline' };
    case 'suspended':
      return { title: 'Suspended', body: 'You cannot take jobs while your profile is suspended. Contact support from Help.', action: 'Get help', kind: 'secondary', tone: 'danger', icon: 'pause-circle-outline' };
    default:
      return { title: APPLICATION_STATUS_TEXT[p.status], body: '', action: 'Open application', kind: 'secondary', tone: 'grey', icon: 'document-text-outline' };
  }
}

/** What a carer sees before approval: the real status, any reviewer note, and one next step. */
export function ApplicationStatusPanel({ p }: { p: Provider | null }) {
  const c = copyFor(p);
  const paused = p?.status === 'under_review' && !!p.approved_at;
  const help = p?.status === 'rejected' || p?.status === 'suspended' || paused;
  const steps = [
    { done: !!p, label: 'Profile and type of work' },
    { done: !!p && p.status !== 'draft', label: 'NIC, selfie, Grama Niladhari certificate and qualifications' },
    { done: !!p && ['submitted', 'under_review', 'approved'].includes(p.status), label: 'Sent for review' },
    { done: false, label: 'Approved, then you see jobs near you' },
  ];
  return (
    <View style={{ gap: 16 }}>
      <Group>
        <View style={{ padding: 16, gap: 10 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
            <T v="h2" style={{ flex: 1 }}>
              {c.title}
            </T>
            {p ? <Pill text={APPLICATION_STATUS_TEXT[p.status]} tone={c.tone} icon={c.icon} /> : null}
          </Row>
          <T v="small">{c.body}</T>
        </View>
        {!help ? (
          <View style={{ padding: 16, gap: 10 }}>
            {steps.map((s, i) => (
              <Row key={s.label} gap={10} style={{ alignItems: 'flex-start' }}>
                <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={s.done ? colors.primary : colors.control} accessibilityLabel={s.done ? 'Done' : 'To do'} />
                <T v="small" color={s.done ? colors.ink : colors.inkSoft} style={{ flex: 1 }}>
                  {`${i + 1}. ${s.label}`}
                </T>
              </Row>
            ))}
          </View>
        ) : null}
      </Group>
      {p?.review_note ? <Banner tone={p.status === 'changes_requested' ? 'warn' : 'grey'} icon="chatbox-ellipses-outline" title="Note from the reviewer" body={p.review_note} /> : null}
      <Button title={c.action} kind={c.kind} icon={help ? 'help-buoy-outline' : undefined} onPress={() => router.push(help ? '/help' : '/provider/apply')} />
    </View>
  );
}
