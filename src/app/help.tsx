import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Fold, Glide, Press } from '@/components/motion';
import { Button, Card, Group, Row, Screen, Section, T } from '@/components/ui';
import { stateProps } from '@/lib/a11y';
import { HELPLINES } from '@/lib/care';
import { tr, trf } from '@/lib/i18n';
import { usePharmacies } from '@/lib/pharmacy';
import { useRepeatCare } from '@/lib/repeat-care';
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
    a: 'Call them from the booking. If you cannot reach them 20 minutes after the start time, the booking shows "Find another carer": other carers near you get an urgent alert with the same details. We can’t promise that someone is free. Report the no-show from the booking so our team can follow up.',
  },
  {
    q: 'What if my carer cancels?',
    a: 'You get an alert. Open the booking and tap "Ask other carers", and the same request goes to other checked carers near you. You choose from their offers as before.',
  },
  {
    q: 'Can the same carer come again?',
    a: 'Yes. Open the finished booking, or "Carers you know" on Home, and tap "Book again". The details are kept, so you only pick the day.',
  },
  {
    q: 'Can I book visits for every week?',
    a: 'Yes. When you post a request or book a carer again, choose "Every week" and the days. Visits are added two weeks ahead. You can skip a single visit, and you or the carer can stop them any time from the booking.',
    needs: 'repeat' as const,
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
    q: 'Why can’t I write a phone number in an offer or request?',
    a: 'Numbers, emails and chat apps are left out until a visit is booked, so nobody contacts you before you choose them. Once it is booked you can call and chat in the booking.',
  },
  {
    q: 'How long can the other person see my number?',
    a: 'Until a day after the visit. The chat stays open after that, and the number is shared again when you book again.',
    needs: 'repeat' as const,
  },
  {
    q: 'How do I find medicines?',
    a: 'Choose "Pharmacies" on Home and add your medicines, with a photo of the prescription if you have one. Checked pharmacies near you say what they have and what it costs. You choose one, it puts them aside, and you collect and pay there. Lotus Link sells no medicines.',
    needs: 'pharmacy' as const,
  },
  {
    q: 'Who sees my prescription?',
    a: 'Only the pharmacy you choose, until you have collected the medicines. The others see the list, but not your name or the photo. The pharmacist still has to see the paper, so take it with you.',
    needs: 'pharmacy' as const,
  },
  {
    q: 'What is not possible with medicines?',
    a: 'Strictly controlled medicines, such as strong painkillers, can’t be asked for here. Take that prescription to a hospital or a pharmacy yourself. Never change or stop a medicine because of what somebody writes in a chat: ask your doctor.',
    needs: 'pharmacy' as const,
  },
  {
    q: 'How do I block someone?',
    a: 'Open a booking or a medicine request with them and tap "Block". You no longer find or reach each other, and they are not told. You can undo it in Profile, under "Blocked people".',
    needs: 'pharmacy' as const,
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
  'Lotus Link is not a doctor. Ask a doctor or a pharmacist before you decide anything about your health.',
];

export default function Help() {
  const [open, setOpen] = useState<number | null>(0);
  const repeatCare = useRepeatCare();
  const there = { repeat: repeatCare, pharmacy: usePharmacies() };
  const questions = FAQ.filter((f) => !('needs' in f) || there[f.needs!]);
  return (
    <Screen>
      <Section title="Emergency numbers">
        <Group inset={68}>
          {HELPLINES.map((h, i) => (
            <Press
              key={h.number}
              feel="row"
              onPress={() => Linking.openURL(`tel:${h.number}`)}
              accessibilityRole="button"
              accessibilityLabel={trf('Call {0}, {1}', tr(h.label), h.number.split('').join(' '))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 60 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 0 ? colors.danger : colors.dangerSoft }}>
                <Ionicons name="call" size={18} color={i === 0 ? colors.white : colors.danger} />
              </View>
              <T v="body" style={{ flex: 1 }}>
                {h.label}
              </T>
              <T v="h2" num color={colors.danger}>
                {h.number}
              </T>
            </Press>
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
          {questions.map((f, i) => {
            const isOpen = open === i;
            return (
              <View key={f.q}>
                <Press
                  feel="row"
                  onPress={() => setOpen(isOpen ? null : i)}
                  accessibilityLabel={tr(f.q)}
                  accessibilityRole="button"
                  {...stateProps({ expanded: isOpen })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 52 }}>
                  <T v="h3" style={{ flex: 1 }}>
                    {f.q}
                  </T>
                  <Glide turn={isOpen ? 180 : 0}>
                    <Ionicons name="chevron-down" size={18} color={colors.muted} />
                  </Glide>
                </Press>
                <Fold open={isOpen}>
                  <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                    <T color={colors.inkSoft}>{f.a}</T>
                  </View>
                </Fold>
              </View>
            );
          })}
        </Group>
      </Section>

      <Card tone="sage">
        <T v="h3" header>
          Still need help?
        </T>
        <T v="small" selectable>
          Report a problem from any booking, or email support@lotuslink.lk.
        </T>
        <Button title="Write an email" icon="mail-outline" kind="secondary" size="md" full={false} onPress={() => Linking.openURL('mailto:support@lotuslink.lk')} />
      </Card>
    </Screen>
  );
}
