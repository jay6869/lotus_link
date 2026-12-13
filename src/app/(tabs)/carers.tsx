import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { CarerCard, TabHeader } from '@/components/care-cards';
import { Button, Card, Chips, EmptyState, IconButton, Loading, Row, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { DISTRICTS, GENDERS, LANGUAGES, PROVIDER_TYPES, type ProviderType, type SearchProvider } from '@/lib/care';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, shadow } from '@/theme';

type Filters = { district: string | null; gender: string | null; language: string | null; minRating: number; availableOnly: boolean };
const noFilters: Filters = { district: null, gender: null, language: null, minRating: 0, availableOnly: false };

export default function Carers() {
  const { profile } = useAuth();
  const [type, setType] = useState<ProviderType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [open, setOpen] = useState(false);
  const active = [filters.district, filters.gender, filters.language, filters.minRating > 0, filters.availableOnly].filter(Boolean).length;

  const { data, setData, refreshing, refresh } = useData<SearchProvider[]>(
    async () =>
      must(
        await supabase.rpc('search_providers', {
          p_type: type === 'all' ? null : type,
          p_query: submitted || null,
          p_district: filters.district,
          p_gender: filters.gender,
          p_language: filters.language,
          p_min_rating: filters.minRating,
        })
      ) as SearchProvider[],
    [type, submitted, filters, profile?.id]
  );

  async function toggleSave(c: SearchProvider) {
    setData((list) => list?.map((x) => (x.id === c.id ? { ...x, is_saved: !x.is_saved } : x)));
    if (c.is_saved) await supabase.from('favourites').delete().eq('user_id', profile!.id).eq('provider_id', c.id);
    else await supabase.from('favourites').insert({ provider_id: c.id });
  }

  const list = (data ?? []).filter((c) => !filters.availableOnly || c.available_now);

  return (
    <Screen edges={['top']} refreshing={refreshing} onRefresh={refresh}>
      <TabHeader title="Find a carer" subtitle={`${data?.length ?? '…'} verified carers`} />

      <Row gap={10}>
        <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 16 }, shadow]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => setSubmitted(query.trim())}
            returnKeyType="search"
            placeholder="Name, town or service (e.g. dementia)"
            placeholderTextColor="#A8A39A"
            accessibilityLabel="Search carers"
            style={{ flex: 1, paddingVertical: 13, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, minWidth: 0 }}
          />
          {query ? (
            <Pressable
              onPress={() => {
                setQuery('');
                setSubmitted('');
              }}
              hitSlop={8}
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <IconButton name="options-outline" label="Filters" badge={active} onPress={() => setOpen(!open)} bg={open ? colors.primary : colors.surface} color={open ? colors.white : colors.ink} size={48} />
      </Row>

      <Chips
        scroll
        options={[{ value: 'all' as const, label: 'All', icon: 'apps' as const }, ...PROVIDER_TYPES.map((t) => ({ value: t.value, label: t.plural, icon: t.icon }))]}
        value={type}
        onChange={setType}
      />

      {open ? (
        <Card style={{ gap: 14 }}>
          <Chips
            label="District"
            scroll
            options={[{ value: '', label: 'Anywhere' }, ...DISTRICTS.map((d) => ({ value: d.name, label: d.name }))]}
            value={filters.district ?? ''}
            onChange={(v) => setFilters({ ...filters, district: v || null })}
          />
          <Chips
            label="Gender"
            options={[{ value: '', label: 'Any' }, ...GENDERS]}
            value={filters.gender ?? ''}
            onChange={(v) => setFilters({ ...filters, gender: v || null })}
          />
          <Chips
            label="Speaks"
            options={[{ value: '', label: 'Any' }, ...LANGUAGES]}
            value={filters.language ?? ''}
            onChange={(v) => setFilters({ ...filters, language: v || null })}
          />
          <Chips
            label="Rating"
            options={[
              { value: 0, label: 'Any' },
              { value: 4, label: '4+ stars' },
              { value: 4.5, label: '4.5+ stars' },
            ]}
            value={filters.minRating}
            onChange={(v) => setFilters({ ...filters, minRating: v })}
          />
          <Chips
            options={[{ value: 'on', label: 'Available now only', icon: 'ellipse' as const }]}
            value={filters.availableOnly ? ['on'] : []}
            onChange={() => setFilters({ ...filters, availableOnly: !filters.availableOnly })}
          />
          <Row>
            <View style={{ flex: 1 }}>
              <Button title="Clear" kind="secondary" size="md" onPress={() => setFilters(noFilters)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={`Show ${list.length}`} size="md" onPress={() => setOpen(false)} />
            </View>
          </Row>
        </Card>
      ) : null}

      {!data ? (
        <Loading />
      ) : list.length ? (
        list.map((c) => <CarerCard key={c.id} c={c} onToggleSave={() => toggleSave(c)} />)
      ) : (
        <Card>
          <EmptyState
            icon="search"
            title="No carers match"
            body="Try another type or fewer filters. You can also post a request and let carers nearby come to you."
            action="Clear filters"
            onAction={() => {
              setFilters(noFilters);
              setSubmitted('');
              setQuery('');
              setType('all');
            }}
          />
        </Card>
      )}
      {data?.length ? (
        <T v="caption" center>
          Showing verified carers only. Names are shortened until you book.
        </T>
      ) : null}
    </Screen>
  );
}
