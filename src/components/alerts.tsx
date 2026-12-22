import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, Card, Group, ListRow, notify, Row, T, TextLink, Toggle } from '@/components/ui';
import type { Mode } from '@/lib/auth';
import { openPhoneSettings, pushAvailable, pushLater, turnOffPush, turnOnPush, usePush } from '@/lib/push';
import { colors } from '@/theme';

async function turnOn() {
  const problem = await turnOnPush();
  if (problem === 'blocked') {
    notify('Alerts are blocked on this phone', 'Open your phone settings and allow notifications for Lotus Link.');
    openPhoneSettings();
  } else if (problem) notify('Could not turn on alerts', problem);
}

/**
 * A one-time card on Home that offers alerts when the app is closed. It shows
 * only while alerts are off and the person has not said "Not now".
 */
export function AlertsPrompt({ text }: { text: string }) {
  const push = usePush();
  if (push.status !== 'off' || push.later) return null;
  return (
    <Card tone="sage">
      <Row gap={10}>
        <Ionicons name="notifications-outline" size={22} color={colors.primary} />
        <T v="h3" style={{ flex: 1 }}>
          Get alerts when the app is closed
        </T>
      </Row>
      <T v="small">{text}</T>
      <Row gap={16} wrap>
        <Button title="Turn on alerts" size="sm" full={false} loading={push.busy} onPress={turnOn} />
        <TextLink title="Not now" onPress={pushLater} />
      </Row>
    </Card>
  );
}

/** The switch in Profile. */
export function AlertsRow({ mode }: { mode: Mode }) {
  const push = usePush();
  if (!pushAvailable) return null;
  const on = push.status === 'on';

  async function toggle() {
    if (push.busy || push.status === 'checking') return;
    if (push.status === 'blocked') return openPhoneSettings();
    if (on) await turnOffPush();
    else await turnOn();
  }

  const subtitle =
    push.status === 'blocked'
      ? 'Blocked in your phone settings. Tap to open them.'
      : on
        ? 'On for this phone'
        : mode === 'reviewer'
          ? 'New applications and safety reports, even when the app is closed'
          : mode === 'carer'
            ? 'New jobs, bookings and messages, even when the app is closed'
            : 'Offers, visit updates and messages, even when the app is closed';

  return (
    <Group>
      <ListRow
        icon="notifications-outline"
        title="Alerts on this phone"
        subtitle={subtitle}
        onPress={toggle}
        accessibilityLabel={`Alerts on this phone. ${on ? 'On' : 'Off'}. ${subtitle}`}
        right={
          push.status === 'blocked' ? undefined : (
            <View>
              <Toggle value={on} onChange={toggle} label="Alerts on this phone" disabled={push.busy || push.status === 'checking'} />
            </View>
          )
        }
      />
    </Group>
  );
}
