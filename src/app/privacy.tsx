import { router } from 'expo-router';
import { View } from 'react-native';

import { Group, ListRow, Screen, T } from '@/components/ui';
import { colors } from '@/theme';

const POINTS: { title: string; body: string }[] = [
  {
    title: 'What we collect',
    body: 'Your name, mobile number and email. For care requests: the person’s first name or nickname, age, mobility, condition and the address. For carers: NIC, date of birth, selfie, Grama Niladhari certificate, qualifications and references.',
  },
  {
    title: 'Who can see it',
    body: 'Carers who match a request see the area, age, mobility and condition only. The name, address and phone number are shared only with the carer you choose. NIC numbers and documents are seen only by the Lotus Link review team.',
  },
  {
    title: 'Health details',
    body: 'Health details are sensitive under the Personal Data Protection Act No. 9 of 2022. We ask for your consent before sharing them with carers and use them only to match care.',
  },
  {
    title: 'Doctor visits',
    body: 'The clinic you choose sees the name, age and what the visit is about. A carer who goes along sees the name, the number and your questions, until a day after the visit. What the doctor said is written down only if the patient agrees, and only the family and that carer can read it. Other patients see only how many people are before them.',
  },
  {
    title: 'Location during a visit',
    body: 'A carer can choose to share where they are during a booked visit, while Lotus Link is open on their phone. Only the family on that booking can see it. We keep only the latest position and delete it when the visit ends. Nobody is tracked in the background.',
  },
  {
    title: 'Alerts and sign-in codes',
    body: 'Alerts on your lock screen say what changed, such as a new offer or a booking update. Chat messages, care notes and reports are never shown in the alert itself. If you sign in with your mobile number, we send a one-time code by SMS.',
  },
  {
    title: 'How long we keep it',
    body: 'Requests and bookings are kept for 2 years for safety reviews. Carer ID documents are kept while the carer is active and deleted 6 months after they leave.',
  },
  {
    title: 'Your rights',
    body: 'You can see, correct or delete your data. Delete your account from Profile and everything linked to it is removed. For questions, email privacy@lotuslink.lk.',
  },
];

export default function Privacy() {
  return (
    <Screen>
      <T color={colors.inkSoft}>Lotus Link only asks for what is needed to match care safely. Here is what happens to your information.</T>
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
        <ListRow role="link" icon="document-text-outline" title="Terms of use" onPress={() => router.push('/terms')} />
      </Group>
      <T v="caption">This is a summary. The full privacy policy will be published before launch.</T>
    </Screen>
  );
}
