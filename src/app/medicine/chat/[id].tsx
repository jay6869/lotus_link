import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Chat, type ChatMessage, type ChatRoom } from '@/components/chat';
import { GONE } from '@/lib/errors';
import { must } from '@/lib/hooks';
import { trf } from '@/lib/i18n';
import { medicineChat } from '@/lib/pharmacy';
import { supabase } from '@/lib/supabase';

const KIND = { table: 'medicine_messages', column: 'request_id', read: 'mark_medicine_read', readArg: 'p_request' } as const;
const FAMILY = ['On my way', 'Is it ready?', 'Another brand is fine', 'Thank you'];
const PHARMACY = ['It is ready', 'Please bring the prescription', 'Please call me', 'Thank you'];

/** Between a family and the pharmacy it chose. Whichever side opens it sees the other one. */
export default function MedicineChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [side, setSide] = useState<'family' | 'pharmacy'>('family');
  // If the family had to choose another pharmacy, the messages with the first one are not part of this chat.
  const pharmacy = useRef<string | null>(null);

  async function load(): Promise<ChatRoom> {
    const c = await medicineChat(id);
    if (!c) throw new Error(GONE);
    pharmacy.current = c.pharmacy_id;
    const m = must(await supabase.from('medicine_messages').select('*').eq('request_id', id).eq('pharmacy_id', c.pharmacy_id).order('created_at', { ascending: true }));
    setSide(c.side);
    return {
      title: c.name,
      name: c.name,
      icon: c.side === 'family' ? 'storefront-outline' : undefined,
      phone: c.phone,
      closed: c.open && !c.blocked ? null : c.blocked ? trf('You blocked {0}, so the chat is closed.', c.name) : 'This chat is closed.',
      messages: (m ?? []) as ChatMessage[],
    };
  }

  return (
    <Chat
      key={id}
      id={id}
      kind={KIND}
      load={load}
      quick={side === 'family' ? FAMILY : PHARMACY}
      hello={(name) => (side === 'family' ? `Ask ${name} about your medicines, for example when they are ready.` : `Tell ${name} when the medicines are ready, or ask if another brand is fine.`)}
      mine={(m) => m.pharmacy_id === pharmacy.current}
      onReport={() => router.push(side === 'family' ? `/medicine/${id}?panel=report` : `/counter/${id}?panel=report`)}
    />
  );
}
