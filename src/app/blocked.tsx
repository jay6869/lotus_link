import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, EmptyState, ErrorState, Group, Loading, notify, Row, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/care';
import { useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import { myBlocks, unblockPerson, type Blocked } from '@/lib/safety';
import { errorText } from '@/lib/supabase';

/** Who can't reach me any more, and undoing that. */
export default function BlockedPeople() {
  const { profile } = useAuth();
  const { data, error, reload, refreshing, refresh } = useData<Blocked[]>(myBlocks, [], { wait: !profile });
  const [busy, setBusy] = useState<string | null>(null);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  async function unblock(b: Blocked) {
    if (busy) return;
    setBusy(b.person_id);
    try {
      await unblockPerson(b.person_id);
      await reload();
    } catch (e) {
      notify('Not changed', errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <T>Someone you block can’t find you, write to you or send you requests, and you don’t see them. They are not told.</T>
      <Group>
        {data.length ? (
          data.map((b) => (
            <Row key={b.person_id} gap={12} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
              <Avatar name={b.label} size={44} />
              <View style={{ flex: 1 }}>
                <T v="strong" raw>
                  {b.label}
                </T>
                <T v="small">{trf('Blocked {0}', tr(timeAgo(b.created_at)))}</T>
              </View>
              <Button title="Unblock" kind="secondary" size="sm" full={false} onPress={() => unblock(b)} loading={busy === b.person_id} accessibilityLabel={trf('Unblock {0}', b.label)} />
            </Row>
          ))
        ) : (
          <EmptyState icon="ban-outline" title="Nobody is blocked" body="You can block somebody at the end of a booking, a chat or a medicine request." />
        )}
      </Group>
    </Screen>
  );
}
