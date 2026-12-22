import { router } from 'expo-router';
import { View } from 'react-native';

import { Group, ListRow, Screen, T } from '@/components/ui';
import { colors } from '@/theme';

const POINTS: { title: string; body: string }[] = [
  {
    title: 'What Lotus Link does',
    body: 'Lotus Link helps families find care workers, patient attendants and helpers, and helps carers find work. Carers work for themselves, not for Lotus Link. The agreement for each visit is between the family and the carer.',
  },
  {
    title: 'Your account',
    body: 'Use your real name and your own phone number, and keep your password to yourself. You need to be 18 or older to work as a carer.',
  },
  {
    title: 'Checks on carers',
    body: 'Before a carer is approved, our team looks at their NIC, selfie, Grama Niladhari certificate and qualifications, and calls their references. A check is not a guarantee, so meet the carer first and follow the safety tips in Help.',
  },
  {
    title: 'Paying',
    body: 'The rate is agreed in the booking. The family pays the carer directly, in cash or by bank transfer. Lotus Link does not take or hold payments.',
  },
  {
    title: 'Cancelling',
    body: 'Either side can cancel a booking. Do it as early as you can, so the other person can make other plans.',
  },
  {
    title: 'Fair use',
    body: 'Be respectful and honest. Do not ask for money before a visit, share someone else’s details or try to get around the checks. Report a problem from the booking. We can pause an account while we look into a report.',
  },
  {
    title: 'Not a medical or emergency service',
    body: 'In an emergency call 1990. Injections, drips and wound dressing need a registered nurse.',
  },
];

export default function Terms() {
  return (
    <Screen>
      <T color={colors.inkSoft}>The rules for using Lotus Link, in plain words. You agree to them when you create an account.</T>
      <Group>
        {POINTS.map((p) => (
          <View key={p.title} style={{ padding: 16, gap: 6 }}>
            <T v="h3" header>
              {p.title}
            </T>
            <T color={colors.inkSoft}>{p.body}</T>
          </View>
        ))}
      </Group>
      <Group inset={52}>
        <ListRow role="link" icon="lock-closed-outline" title="Privacy and your data" onPress={() => router.push('/privacy')} />
      </Group>
      <T v="caption">This is a summary for the trial. The full terms will be published before launch.</T>
    </Screen>
  );
}
