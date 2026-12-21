import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DISTRICTS, nearestDistrict } from '@/lib/care';
import { currentPosition } from '@/lib/here';
import { tr } from '@/lib/i18n';
import { colors, fonts } from '@/theme';
import { MAP_AVAILABLE, PinMap } from './map';
import { Banner, Button, ErrorText, Field, Group, Row, T, TextLink } from './ui';

/** `fromGps` and `pinned` mark an exact spot; otherwise lat/lng is the district's main town. */
export type Place = { district: string; lat: number | null; lng: number | null; fromGps?: boolean; pinned?: boolean };

const SRI_LANKA = { lat: 7.87, lng: 80.77 };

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

/**
 * Share GPS, or pick a district to use its main town. With `map` (web only for
 * now), the family can also tap or drag a pin to their home, so the carer they
 * choose gets directions to the gate.
 */
export function LocationPicker({ value, onChange, label, error, map = false }: { value: Place; onChange: (p: Place) => void; label: string; error?: string | null; map?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const withMap = map && MAP_AVAILABLE;
  const exact = !!(value.fromGps || value.pinned) && value.lat != null && value.lng != null;

  async function useGps() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error(withMap ? 'Location permission was not given. Tap your home on the map, or pick your district.' : 'Location permission was not given. Pick your district instead.');
      const fix = await currentPosition(15000);
      if (!fix) throw new Error(withMap ? 'We could not find your location. Try again, or tap your home on the map.' : 'We could not find your location. Try again, or pick your district.');
      const { latitude: lat, longitude: lng } = fix;
      // Nearest district capital, so the district is filled in for the user.
      onChange({ district: nearestDistrict(lat, lng).name, lat, lng, fromGps: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const district = DISTRICTS.find((d) => d.name === value.district);
  return (
    <View style={{ gap: 10 }}>
      <T v="label">{label}</T>
      {exact && withMap ? (
        <Banner
          tone="ok"
          icon="home-outline"
          title={value.pinned ? `Home pinned in ${value.district}` : `Using your location in ${value.district}`}
          body="Carers see only the distance. The carer you choose sees the pin, to find your home."
        />
      ) : value.fromGps ? (
        <Banner tone="ok" icon="navigate-outline" title={`Using your location in ${value.district}`} body="Carers see only the distance, never the exact spot." />
      ) : value.district ? (
        <T v="small">{withMap ? `Using the centre of ${value.district} district. Tap your home on the map so the carer you choose can find it.` : `Using the centre of ${value.district} district. Carers see only the distance to it.`}</T>
      ) : (
        <T v="small">{withMap ? 'Share your location, tap your home on the map, or pick a district.' : 'Pick a district, or share your location for closer matches. This is optional.'}</T>
      )}
      <Button title={value.fromGps ? 'Refresh my location' : 'Use my current location'} icon="navigate-outline" kind="secondary" size="md" onPress={useGps} loading={busy} />
      <ErrorText text={err} />
      {withMap ? (
        <View style={{ gap: 6 }}>
          <PinMap
            label="Map for pinning the home"
            center={district ?? SRI_LANKA}
            zoom={district ? 11 : 7}
            pin={exact ? { lat: value.lat!, lng: value.lng! } : null}
            onPinChange={(p) => {
              onChange({ district: value.district || nearestDistrict(p.lat, p.lng).name, lat: p.lat, lng: p.lng, pinned: true });
              setErr(null);
            }}
            height={280}
          />
          <T v="caption">{exact ? 'Drag the pin, or tap the map, to put it on your front gate.' : 'Tap your home on the map. Zoom in with the + button or two fingers.'}</T>
        </View>
      ) : null}
      {withMap ? <T v="label">Or pick your district</T> : null}
      <DistrictList
        value={exact ? null : value.district || null}
        onChange={(name) => {
          const d = DISTRICTS.find((x) => x.name === name);
          if (d) onChange({ district: d.name, lat: d.lat, lng: d.lng, fromGps: false, pinned: false });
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
