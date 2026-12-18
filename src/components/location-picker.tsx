import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DISTRICTS } from '@/lib/care';
import { tr } from '@/lib/i18n';
import { colors, fonts } from '@/theme';
import { Banner, Button, ErrorText, Field, Group, Row, T, TextLink } from './ui';

export type Place = { district: string; lat: number | null; lng: number | null; fromGps?: boolean };

const POPULAR = ['Colombo', 'Gampaha', 'Kalutara', 'Kandy', 'Galle', 'Kurunegala'];

/**
 * A searchable list of the 25 districts. Shows the chosen one and the most used
 * ones first; "Show all districts" or typing reveals the rest.
 */
export function DistrictList({
  value,
  onChange,
  anyLabel,
  label = 'District',
}: {
  value: string | null;
  onChange: (district: string | null) => void;
  /** Adds a first row that clears the choice ("Anywhere"). */
  anyLabel?: string;
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const names = DISTRICTS.map((d) => d.name);
  const shown = q ? names.filter((n) => n.toLowerCase().includes(q)) : all ? names : [...new Set([...(value ? [value] : []), ...POPULAR])];
  const rows: (string | null)[] = [...(anyLabel && !q ? [null] : []), ...shown];

  return (
    <View style={{ gap: 10 }}>
      <Field value={query} onChangeText={setQuery} placeholder="Search 25 districts" icon="search" accessibilityLabel={`Search ${label.toLowerCase()}s`} returnKeyType="search" />
      {rows.length ? (
        <Group>
          {rows.map((name) => {
            const on = (value ?? null) === name;
            const text = name ?? anyLabel!;
            return (
              <Pressable
                key={name ?? 'any'}
                onPress={() => onChange(name)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, selected: on }}
                accessibilityLabel={text}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, gap: 12 }, pressed && { backgroundColor: colors.pressed }]}>
                <T v={on ? 'strong' : 'body'} color={on ? colors.primary : colors.ink} style={{ flex: 1 }}>
                  {text}
                </T>
                {on ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </Group>
      ) : (
        <T v="small">No district matches “{query.trim()}”. Check the spelling, or clear the search.</T>
      )}
      {!q && !all ? (
        <View style={{ alignItems: 'flex-start' }}>
          <TextLink title="Show all 25 districts" onPress={() => setAll(true)} />
        </View>
      ) : null}
    </View>
  );
}

/** Share GPS for an exact match (optional), or pick a district to use its main town. */
export function LocationPicker({ value, onChange, label, error }: { value: Place; onChange: (p: Place) => void; label: string; error?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function useGps() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Location permission was not given. Pick your district instead.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude: lat, longitude: lng } = pos.coords;
      // Nearest district capital, so the district is filled in for the user.
      const nearest = DISTRICTS.reduce((best, d) => (Math.hypot(d.lat - lat, d.lng - lng) < Math.hypot(best.lat - lat, best.lng - lng) ? d : best));
      onChange({ district: nearest.name, lat, lng, fromGps: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <T v="label">{label}</T>
      {value.fromGps ? (
        <Banner tone="ok" icon="navigate-outline" title={`Using your location in ${value.district}`} body="Carers see only the distance, never the exact spot." />
      ) : value.district ? (
        <T v="small">Using the centre of {value.district} district. Carers see only the distance to it.</T>
      ) : (
        <T v="small">Pick a district, or share your location for closer matches. This is optional.</T>
      )}
      <Button title={value.fromGps ? 'Refresh my location' : 'Use my current location'} icon="navigate-outline" kind="secondary" size="md" onPress={useGps} loading={busy} />
      <ErrorText text={err} />
      <DistrictList
        value={value.fromGps ? null : value.district || null}
        onChange={(name) => {
          const d = DISTRICTS.find((x) => x.name === name);
          if (d) onChange({ district: d.name, lat: d.lat, lng: d.lng, fromGps: false });
        }}
      />
      {error ? (
        <Row gap={6} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} style={{ marginTop: 2 }} />
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[fonts.regular, { fontSize: 14, lineHeight: 20, color: colors.danger, flex: 1 }]}>
            {tr(error)}
          </Text>
        </Row>
      ) : null}
    </View>
  );
}
