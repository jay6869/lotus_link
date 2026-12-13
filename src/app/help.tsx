import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Card, IconCircle, Row, Screen, Section, T } from '@/components/ui';
import { HELPLINES } from '@/lib/care';
import { colors } from '@/theme';

const FAQ = [
  {
    q: 'How are carers checked?',
    a: 'Every carer sends their NIC (front and back), a selfie, a Grama Niladhari character certificate and, for care workers, a care or nursing qualification. Our team checks each document and calls two references before approving them. Police clearance is optional and shows as a badge.',
  },
  {
    q: 'How do I pay?',
    a: 'For now you pay the carer directly in cash or by bank transfer, at the rate shown in the booking. Never pay before the visit starts. In-app payment is coming.',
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
    q: 'Who sees my address and phone number?',
    a: 'Only the carer you choose, and only after you choose them. Carers who offer to help see the area, age, mobility and condition, never the name, address or phone number.',
  },
  {
    q: 'Can carers give medicines or injections?',
    a: 'Caregivers can remind and help with tablets. Injections, drips and wound dressing need a registered nurse. Choose "Registered nurse" as the minimum qualification when you post.',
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
        <Card pad={8} style={{ gap: 0 }}>
          {HELPLINES.map((h, i) => (
            <Pressable
              key={h.number}
              onPress={() => Linking.openURL(`tel:${h.number}`)}
              accessibilityRole="button"
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }, pressed && { opacity: 0.7 }]}>
              <IconCircle name="call" size={38} bg={i === 0 ? colors.danger : colors.dangerSoft} color={i === 0 ? colors.white : colors.danger} />
              <T v="strong" style={{ flex: 1 }}>
                {h.label}
              </T>
              <T v="h2" color={colors.danger}>
                {h.number}
              </T>
            </Pressable>
          ))}
        </Card>
      </Section>

      <Section title="Staying safe">
        <Card style={{ gap: 10 }}>
          {TIPS.map((t) => (
            <Row key={t} gap={10} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="checkmark-circle" size={18} color={colors.primary} style={{ marginTop: 2 }} />
              <T style={{ flex: 1 }}>{t}</T>
            </Row>
          ))}
        </Card>
      </Section>

      <Section title="Questions">
        {FAQ.map((f, i) => (
          <Card key={f.q} onPress={() => setOpen(open === i ? null : i)}>
            <Row>
              <T v="h3" style={{ flex: 1 }}>
                {f.q}
              </T>
              <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
            </Row>
            {open === i ? <T color={colors.inkSoft}>{f.a}</T> : null}
          </Card>
        ))}
      </Section>

      <Card tone="sage">
        <T v="h3">Still need help?</T>
        <T v="small">Report a problem from any booking, or email support@lotuslink.lk. We reply within one working day.</T>
      </Card>
      <View style={{ height: 8 }} />
    </Screen>
  );
}
