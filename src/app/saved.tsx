import { router } from 'expo-router';

import { CarerCard } from '@/components/care-cards';
import { Card, EmptyState, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { type SearchProvider } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

export default function Saved() {
  const { profile } = useAuth();
  const { data, setData, refreshing, refresh } = useData<SearchProvider[]>(
    async () => must(await supabase.rpc('search_providers', { p_only_saved: true })) as SearchProvider[],
    [profile?.id]
  );
  if (!data) return <Loading />;

  async function unsave(c: SearchProvider) {
    setData(data!.filter((x) => x.id !== c.id));
    await supabase.from('favourites').delete().eq('user_id', profile!.id).eq('provider_id', c.id);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {data.length ? (
        data.map((c) => <CarerCard key={c.id} c={c} onToggleSave={() => unsave(c)} />)
      ) : (
        <Card>
          <EmptyState
            icon="heart-outline"
            title="No saved carers"
            body="Tap the heart on a carer you liked, so you can ask them again next time."
            action="Find carers"
            onAction={() => router.push('/carers')}
          />
        </Card>
      )}
    </Screen>
  );
}
