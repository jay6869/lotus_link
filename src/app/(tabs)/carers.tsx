import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import { CarerRow, TabHeader } from '@/components/care-cards';
import { DistrictList } from '@/components/location-picker';
import { Appear, Press } from '@/components/motion';
import { Banner, Button, Chips, EmptyState, ErrorState, Group, Loading, notify, Ring, Row, ScreenList, Sheet, T, TextLink, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { GENDERS, LANGUAGES, PROVIDER_TYPES, SERVICES, labelOf, plural, type ProviderType, type SearchProvider } from '@/lib/care';
import { setSaved } from '@/lib/favourites';
import { must, useData } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { colors, fonts, radius } from '@/theme';

type Filters = { district: string | null; gender: string | null; language: string | null; minRating: number; availableOnly: boolean };
const noFilters: Filters = { district: null, gender: null, language: null, minRating: 0, availableOnly: false };

function summary(f: Filters) {
  return [
    f.district,
    f.gender ? labelOf(GENDERS, f.gender) : null,
    f.language ? `Speaks ${labelOf(LANGUAGES, f.language)}` : null,
    f.minRating ? `${f.minRating}+ stars` : null,
    f.availableOnly ? 'Available now' : null,
  ].filter(Boolean) as string[];
}

/**
 * What to ask the server for. It knows services by short English names ("medication"), so
 * "Medicine reminders", or the same words in Sinhala or Tamil, are looked up here first.
 */
function searchesFor(typed: string): (string | null)[] {
  const q = typed.toLowerCase();
  if (!q) return [null];
  const byLabel =
    q.length < 3
      ? []
      : Object.values(SERVICES)
          .flat()
          .filter((s) => !s.value.replace(/_/g, ' ').includes(q) && (s.label.toLowerCase().includes(q) || tr(s.label).toLowerCase().includes(q)))
          .map((s) => s.value.replace(/_/g, ' '));
  return [typed, ...byLabel.slice(0, 4)];
}

export default function Carers() {
  const { profile } = useAuth();
  const [type, setType] = useState<ProviderType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [open, setOpen] = useState(false);
  const active = summary(filters);

  // Results follow the typing. Nobody has to know that Enter searches.
  useEffect(() => {
    const t = setTimeout(() => setSubmitted(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data, setData, error, refreshing, refresh, reload } = useData<SearchProvider[]>(
    async () => {
      const found = await Promise.all(
        searchesFor(submitted).map((q) =>
          supabase.rpc('search_providers', {
            p_type: type === 'all' ? null : type,
            p_query: q,
            p_district: filters.district,
            p_gender: filters.gender,
            p_language: filters.language,
            p_min_rating: filters.minRating,
          })
        )
      );
      const seen = new Set([profile?.id]);
      return found.flatMap((r) => must(r) as SearchProvider[]).filter((c) => !seen.has(c.id) && !!seen.add(c.id));
    },
    [type, submitted, filters, profile?.id]
  );

  async function toggleSave(c: SearchProvider) {
    const save = !c.is_saved;
    setData((list) => list?.map((x) => (x.id === c.id ? { ...x, is_saved: save } : x)));
    const problem = await setSaved(profile!.id, c.id, save);
    if (problem) {
      // Undo the heart. A second tap while saving is simply ignored.
      setData((list) => list?.map((x) => (x.id === c.id ? { ...x, is_saved: !save } : x)));
      if (problem !== 'busy') notify(save ? 'Not saved' : 'Not removed', problem);
    }
  }

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;

  const list = (data ?? []).filter((c) => !filters.availableOnly || c.available_now);
  const clearAll = () => {
    setFilters(noFilters);
    setSubmitted('');
    setQuery('');
    setType('all');
  };

  const header = (
    <>
      <TabHeader title="Find a carer" subtitle={data ? `${plural(list.length, 'approved carer')}${active.length ? (list.length === 1 ? ' matches your filters' : ' match your filters') : ''}` : 'Loading carers…'} />
      <Row gap={8}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.control, paddingLeft: 14, paddingRight: 6, minHeight: 48 }}>
          <Ring on={focused} radius={radius.pill} />
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => setSubmitted(query.trim())}
            returnKeyType="search"
            placeholder={tr('Search carers')}
            placeholderTextColor={colors.placeholder}
            accessibilityLabel={tr('Search carers by name, town or service')}
            style={[fonts.regular, { flex: 1, paddingVertical: 12, fontSize: 16, color: colors.ink, minWidth: 0 }, Platform.OS === 'web' && { outlineStyle: 'solid' as const, outlineWidth: 0 }]}
          />
          {query ? (
            <Press
              feel="round"
              onPress={() => {
                setQuery('');
                setSubmitted('');
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={{ padding: 8, borderRadius: 18 }}>
              <Appear kind="pop">
                <Ionicons name="close-circle" size={20} color={colors.muted} />
              </Appear>
            </Press>
          ) : null}
        </View>
        <Button
          title={active.length ? `Filters (${active.length})` : 'Filters'}
          icon="options-outline"
          kind={active.length ? 'soft' : 'secondary'}
          size="md"
          full={false}
          onPress={() => setOpen(true)}
          accessibilityLabel={active.length ? `Filters, ${active.length} on` : 'Filters'}
        />
      </Row>
      <Chips
        scroll
        options={[{ value: 'all' as const, label: 'All types' }, ...PROVIDER_TYPES.map((t) => ({ value: t.value, label: t.plural }))]}
        value={type}
        onChange={setType}
      />
      {active.length ? (
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
          <T v="small" style={{ flex: 1 }}>
            {active.join(' · ')}
          </T>
          <TextLink title="Clear" accessibilityLabel="Clear filters" onPress={() => setFilters(noFilters)} />
        </Row>
      ) : null}
      {error ? <Banner tone="danger" icon="cloud-offline-outline" title="This list may be old" body={error} /> : null}
    </>
  );

  return (
    <>
      {!data ? (
        <View style={{ flex: 1 }}>
          <Loading label="Loading carers" />
        </View>
      ) : (
        <ScreenList
          tab
          data={list}
          keyExtractor={(c) => c.id}
          inset={80}
          refreshing={refreshing}
          onRefresh={refresh}
          header={header}
          renderItem={(c) => <CarerRow c={c} onToggleSave={() => toggleSave(c)} />}
          empty={
            <Group>
              {type === 'all' && !submitted && !active.length ? (
                // Nothing to clear: there are simply no approved carers yet.
                <EmptyState
                  icon="people-outline"
                  title="No carers listed yet"
                  body="Carers appear here once our team has checked their ID and references. Post a request and we will alert carers near you as they join."
                  action="Post a care request"
                  onAction={() => router.push('/request/new')}
                />
              ) : (
                <EmptyState
                  icon="search"
                  title="No carers match"
                  body="Try another type or fewer filters. You can also post a request and let carers nearby come to you."
                  action="Clear search and filters"
                  onAction={clearAll}
                />
              )}
            </Group>
          }
          footer={
            list.length ? (
              <T v="caption" center>
                Only approved carers are listed. Surnames are shortened for privacy.
              </T>
            ) : null
          }
        />
      )}
      <FilterSheet
        visible={open}
        value={filters}
        onClose={() => setOpen(false)}
        onApply={(f) => {
          setFilters(f);
          setOpen(false);
        }}
      />
    </>
  );
}

function FilterSheet({ visible, value, onClose, onApply }: { visible: boolean; value: Filters; onClose: () => void; onApply: (f: Filters) => void }) {
  const [draft, setDraft] = useState<Filters>(value);
  // It always starts from the applied filters.
  const [was, setWas] = useState(visible);
  if (visible !== was) {
    setWas(visible);
    if (visible) setDraft(value);
  }
  const set = (patch: Partial<Filters>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filters"
      headerAction={<TextLink title="Reset" accessibilityLabel="Reset filters" onPress={() => setDraft(noFilters)} />}
      footer={<Button title="Show carers" onPress={() => onApply(draft)} />}>
      <View style={{ gap: 10 }}>
        <T v="label">District</T>
        <DistrictList value={draft.district} onChange={(district) => set({ district })} anyLabel="Anywhere" />
      </View>
      <Chips label="Carer's gender" options={[{ value: '', label: 'Any' }, ...GENDERS]} value={draft.gender ?? ''} onChange={(v) => set({ gender: v || null })} />
      <Chips label="Speaks" options={[{ value: '', label: 'Any' }, ...LANGUAGES]} value={draft.language ?? ''} onChange={(v) => set({ language: v || null })} />
      <Chips
        label="Rating"
        options={[
          { value: 0, label: 'Any' },
          { value: 4, label: '4+ stars' },
          { value: 4.5, label: '4.5+ stars' },
        ]}
        value={draft.minRating}
        onChange={(v) => set({ minRating: v })}
      />
      <Group>
        <Row style={{ padding: 16 }} gap={12}>
          <View style={{ flex: 1 }}>
            <T v="body">Available now only</T>
            <T v="small">Hide carers who are busy at the moment.</T>
          </View>
          <Toggle value={draft.availableOnly} onChange={(v) => set({ availableOnly: v })} label="Available now only" />
        </Row>
      </Group>
    </Sheet>
  );
}
