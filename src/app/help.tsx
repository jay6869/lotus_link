import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Card, Group, Row, Screen, Section, T } from '@/components/ui';
import { HELPLINES } from '@/lib/care';
import { colors } from '@/theme';

const FAQ = [
  {
    q: 'How are carers checked?',
    a: 'Every carer sends their NIC (front and back), a selfie, a Grama Niladhari character certificate and, for care workers, a care or nursing qualification. Our team checks each document and calls two references before approving them. Police clearance is optional and shows as a badge.',
  },
  {
    q: 'How do I pay?',
    a: 'For now you pay the carer directly in cash or by bank transfer, at the rate shown in the booking. Never pay before the visit starts. Lotus Link does not take payments in the app.',
  },
  {
    q: 'What does a care worker cost?',
    a: 'In Colombo, a care worker is usually Rs. 3,500 to 5,000 a day, a registered nurse Rs. 6,000 to 9,000 a day, a patient attendant Rs. 3,000 to 4,000 a night, and a helper Rs. 350 to 500 an hour. You can set your own budget when you post.',
  },
  {
    q: 'What if the carer does not come?',
    a: 'Call them from the booking. If you cannot reach them, cancel the booking and post again: carers nearby get a new alert. Report the no-show from the booking so our team can follow up.',
  },
  {
    q: 'Can I see where the carer is?',
    a: 'During a booked visit the carer can share their location from the booking, while Lotus Link is open on their phone. You see roughly how far away they are and can open it in Google Maps. Sharing stops when the visit ends or when they turn it off.',
  },
  {
    q: 'Why should I confirm a finished visit?',
    a: 'When the carer marks a visit finished, open the booking and tap "Yes, it finished", then rate them. Your rating helps other families. If something was wrong, tap "Something was wrong" to tell our team.',
  },
  {
    q: 'Can I change a request after posting it?',
    a: 'Yes, while it is still open. Open the request and tap "Edit request". Carers who already offered to help get an alert so they can check the changes.',
  },
  {
    q: 'Who sees my address and phone number?',
    a: 'Only the carer you choose, and only after you choose them. Carers who offer to help see the area, age, mobility and condition, never the name, address or phone number.',
  },
  {
    q: 'Can carers give medicines or injections?',
    a: 'Caregivers can remind and help with tablets. Injections, drips and wound dressing need a registered nurse. Choose "Registered nurse" as the minimum qualification when you post.',
  },
  {
    q: 'Why was my carer profile paused?',
    a: 'To keep families safe, a carer profile is paused while our team checks after any safety report, or after 3 ratings of 2 stars or less. You stay paused until the team has looked into it. We will contact you, and you can email support@lotuslink.lk.',
  },
];

const TIPS = [
  'Meet the carer and introduce them to the patient on the first day.',
  'Keep valuables and cash locked away.',
  'Agree on the hours, meals and the rate before the visit starts.',
  'Read the care notes after each visit and call if something looks wrong.',
  'Never share bank PINs, OTP codes or card numbers in chat.',
];

export default function Help() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Screen>
      <Section title="Emergency numbers">
        <Group inset={68}>
          {HELPLINES.map((h, i) => (
            <Pressable
              key={h.number}
              onPress={() => Linking.openURL(`tel:${h.number}`)}
              accessibilityRole="button"
              accessibilityLabel={`Call ${h.label}, ${h.number.split('').join(' ')}`}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 60 }, pressed && { backgroundColor: colors.pressed }]}>
              <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 0 ? colors.danger : colors.dangerSoft }}>
                <Ionicons name="call" size={18} color={i === 0 ? colors.white : colors.danger} />
              </View>
              <T v="body" style={{ flex: 1 }}>
                {h.label}
              </T>
              <T v="h2" num color={colors.danger}>
                {h.number}
              </T>
            </Pressable>
          ))}
        </Group>
      </Section>

      <Section title="Staying safe">
        <Group>
          <View style={{ padding: 16, gap: 12 }}>
            {TIPS.map((t) => (
              <Row key={t} gap={10} style={{ alignItems: 'flex-start' }}>
                <Ionicons name="checkmark-circle-outline" size={20} color={colors.primary} style={{ marginTop: 1 }} />
                <T style={{ flex: 1 }}>{t}</T>
              </Row>
            ))}
          </View>
        </Group>
      </Section>

      <Section title="Questions">
        <Group>
          {FAQ.map((f, i) => {
            const isOpen = open === i;
            return (
              <View key={f.q}>
                <Pressable
                  onPress={() => setOpen(isOpen ? null : i)}
                  accessibilityLabel={f.q}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 52 }, pressed && { backgroundColor: colors.pressed }]}>
                  <T v="h3" style={{ flex: 1 }}>
                    {f.q}
                  </T>
                  <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                </Pressable>
                {isOpen ? (
                  <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                    <T color={colors.inkSoft}>{f.a}</T>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Group>
      </Section>

      <Card tone="sage">
        <T v="h3" header>
          Still need help?
        </T>
        <T v="small">Report a problem from any booking, or email support@lotuslink.lk. We reply within one working day.</T>
      </Card>
    </Screen>
  );
}
