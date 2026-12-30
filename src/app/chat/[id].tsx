import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Chat, type ChatMessage, type ChatRoom } from '@/components/chat';
import { Button, Row, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { firstName } from '@/lib/care';
import { must } from '@/lib/hooks';
import { usePharmacies } from '@/lib/pharmacy';
import { bookingContact } from '@/lib/repeat-care';
import { supabase } from '@/lib/supabase';
import { numberShared } from '@/lib/visits';

const KIND = { table: 'messages', column: 'booking_id', read: 'mark_messages_read', readArg: 'p_booking' } as const;

/** The chat of a booking, between the family and the carer. */
export default function BookingChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const me = profile?.id ?? '';
  // Blocking came with the same update as the pharmacies.
  const canBlock = usePharmacies();
  /** The visit is over and I am the family: the next one is a tap away. */
  const [again, setAgain] = useState(false);

  async function load(): Promise<ChatRoom> {
    const b = must(await supabase.from('bookings').select('seeker_id, provider_id, status, completed_at').eq('id', id).single()) as {
      seeker_id: string;
      provider_id: string;
      status: string;
      completed_at: string | null;
    };
    const [other, m] = await Promise.all([
      bookingContact(id, b.seeker_id === me ? b.provider_id : b.seeker_id),
      supabase.from('messages').select('*').eq('booking_id', id).order('created_at', { ascending: true }),
    ]);
    setAgain(b.status === 'completed' && b.seeker_id === me);
    return {
      title: other.full_name,
      name: firstName(other.full_name),
      avatar: other.avatar_url,
      phone: numberShared(b, Date.now()) ? other.phone : null,
      closed: ['confirmed', 'in_progress', 'completed'].includes(b.status) ? null : 'This booking was cancelled, so the chat is closed.',
      messages: (must(m) ?? []) as ChatMessage[],
    };
  }

  return (
    <Chat
      key={id}
      id={id}
      kind={KIND}
      load={load}
      quick={['On my way', 'I have reached', 'Please call me', 'Thank you']}
      hello={(name) => `Say hello to ${name}. Share timings, directions or anything they should bring.`}
      onReport={canBlock ? () => router.push(`/booking/${id}?panel=report`) : undefined}
      above={({ name }) =>
        again ? (
          <Row gap={12} style={{ paddingLeft: 16, paddingRight: 12, paddingBottom: 10 }}>
            <T v="smallStrong" style={{ flex: 1 }}>
              {`Need ${name} again?`}
            </T>
            <Button title="Book again" kind="soft" size="sm" full={false} icon="refresh" onPress={() => router.push(`/book-again/${id}`)} />
          </Row>
        ) : null
      }
    />
  );
}
