import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { spaceKey, stateProps } from '@/lib/a11y';
import { districtFor, DISTRICTS, inSriLanka, nearestDistrict } from '@/lib/care';
import { currentPosition } from '@/lib/here';
import { tr } from '@/lib/i18n';
import { colors, fonts } from '@/theme';
import { MAP_AVAILABLE, PinMap } from './map';
import { Press } from '@/components/motion';
import { Banner, Button, ErrorText, Field, Group, Row, Swap, T, TextLink } from './ui';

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
  const shown = q ? names.filter((n) => n.toLowerCase().includes(q) || tr(n).toLowerCase().includes(q)) : all ? names : [...new Set([...(value ? [value] : []), ...POPULAR])];
  const rows: (string | null)[] = [...(anyLabel && !q ? [null] : []), ...shown];

  return (
    <View style={{ gap: 10 }}>
      <Field value={query} onChangeText={setQuery} placeholder="Search 25 districts" icon="search" accessibilityLabel={`Search ${label.toLowerCase()}s`} returnKeyType="search" />
      {rows.length ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={tr(label)}>
        <Group>
          {rows.map((name) => {
            const on = (value ?? null) === name;
            const text = name ?? anyLabel!;
            return (
              <Press
                key={name ?? 'any'}
                feel="row"
                onPress={() => onChange(name)}
                accessibilityRole="radio"
                {...stateProps({ checked: on, selected: on })}
                {...spaceKey(() => onChange(name))}
                accessibilityLabel={text}
                style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, gap: 12 }}>
                <T v={on ? 'strong' : 'body'} color={on ? colors.primary : colors.ink} style={{ flex: 1 }}>
                  {text}
                </T>
                <Swap on={on} off={<View style={{ width: 20, height: 20 }} />}>
                  <Ionicons name="checkmark" size={20} color={colors.primary} />
                </Swap>
              </Press>
            );
          })}
        </Group>
        </View>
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

/** Whose place it is: that decides what we say about who sees it, and whether a pin helps. */
type Kind = 'home' | 'hospital' | 'carer';

const HELP: Record<Kind, { ask: string; askMap: string; gps: string; pin: string }> = {
  home: {
    ask: 'Pick your district, or share your location for closer matches.',
    askMap: 'Share your location, tap your home on the map, or pick a district.',
    gps: 'Carers see only the distance, never the exact spot.',
    pin: 'Carers see only the distance. The carer you choose sees the pin, to find your home.',
  },
  hospital: {
    ask: 'Pick the district the hospital is in, or share your location if you are there now.',
    askMap: '',
    gps: 'Carers see only the distance, never the exact spot.',
    pin: '',
  },
  carer: {
    ask: 'Pick your district, or share your location for closer matches.',
    askMap: '',
    gps: 'Families see your district and how far away you are, never the exact spot.',
    pin: '',
  },
};

/**
 * Share GPS, or pick a district to use its main town. For a home (web only for now),
 * the family can also tap or drag a pin to their gate, so the carer they choose gets
 * directions to it.
 */
export function LocationPicker({ value, onChange, label, error, kind }: { value: Place; onChange: (p: Place) => void; label: string; error?: string | null; kind: Kind }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const withMap = kind === 'home' && MAP_AVAILABLE;
  const help = HELP[kind];
  const exact = !!(value.fromGps || value.pinned) && value.lat != null && value.lng != null;

  async function useGps() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setErr(withMap ? 'Location permission was not given. Tap your home on the map, or pick your district.' : 'Location permission was not given. Pick your district instead.');
      const fix = await currentPosition(15000);
      if (!fix) return setErr(withMap ? 'We could not find your location. Try again, or tap your home on the map.' : 'We could not find your location. Try again, or pick your district.');
      const { latitude: lat, longitude: lng } = fix;
      if (!inSriLanka(lat, lng)) return setErr('You seem to be outside Sri Lanka. Pick the district where care is needed instead.');
      // Nearest district capital, so the district is filled in for the user.
      onChange({ district: nearestDistrict(lat, lng).name, lat, lng, fromGps: true });
    } catch {
      setErr('We could not find your location. Try again, or pick your district.');
    } finally {
      setBusy(false);
    }
  }

  const district = DISTRICTS.find((d) => d.name === value.district);
  return (
    <View style={{ gap: 10 }}>
      <T v="label">{label}</T>
      {exact && withMap ? (
        <Banner tone="ok" icon="home-outline" title={value.pinned ? `Home pinned in ${value.district}` : `Using your location in ${value.district}`} body={help.pin} />
      ) : exact ? (
        <Banner tone="ok" icon="navigate-outline" title={`Using your location in ${value.district}`} body={help.gps} />
      ) : value.district ? (
        <T v="small">{withMap ? `Using the centre of ${value.district} district. Tap your home on the map so the carer you choose can find it.` : `Using the centre of ${value.district} district to work out distances.`}</T>
      ) : (
        <T v="small">{withMap ? help.askMap : help.ask}</T>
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
              if (!inSriLanka(p.lat, p.lng)) return setErr('That spot is outside Sri Lanka. Tap the home on the map.');
              onChange({ district: districtFor(p.lat, p.lng, value.district), lat: p.lat, lng: p.lng, pinned: true });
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
          setErr(null);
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
