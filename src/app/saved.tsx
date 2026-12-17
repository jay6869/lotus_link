import { router } from 'expo-router';

import { CarerRow } from '@/components/care-cards';
import { EmptyState, ErrorState, Group, Loading, notify, ScreenList, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { type SearchProvider } from '@/lib/care';
import { setSaved } from '@/lib/favourites';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

export default function Saved() {
  const { profile } = useAuth();
  const { data, setData, error, refreshing, refresh, reload } = useData<SearchProvider[]>(
    async () => must(await supabase.rpc('search_providers', { p_only_saved: true })) as SearchProvider[],
    [profile?.id]
  );
  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading label="Loading saved carers" />;

  async function unsave(c: SearchProvider) {
    const index = data!.findIndex((x) => x.id === c.id);
    setData((list) => list?.filter((x) => x.id !== c.id));
    const problem = await setSaved(profile!.id, c.id, false);
    if (problem && problem !== 'busy') {
      // Put the carer back where they were.
      setData((list) => {
        if (!list || list.some((x) => x.id === c.id)) return list;
        const next = [...list];
        next.splice(Math.min(index, next.length), 0, c);
        return next;
      });
      notify('Not removed', problem);
    }
  }

  return (
    <ScreenList
      data={data}
      keyExtractor={(c) => c.id}
      inset={80}
      refreshing={refreshing}
      onRefresh={refresh}
      header={data.length ? <T v="small">Carers you saved, so you can ask them again. Tap the heart to remove one.</T> : null}
      renderItem={(c) => <CarerRow c={c} onToggleSave={() => unsave(c)} />}
      empty={
        <Group>
          <EmptyState
            icon="heart-outline"
            title="No saved carers"
            body="Tap the heart on a carer you liked, so you can ask them again next time."
            action="Find carers"
            onAction={() => router.push('/carers')}
          />
        </Group>
      }
    />
  );
}
