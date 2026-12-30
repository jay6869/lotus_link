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
                accessibilityLabel={tr(text)}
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
type Kind = 'home' | 'hospital' | 'carer' | 'clinic' | 'pharmacy' | 'near';

const HELP: Record<Kind, { ask: string; gps: string; rough?: (d: string) => string; outside?: string }> = {
  home: {
    ask: 'Pick your district, or share your location for closer matches.',
    gps: 'Carers see only the distance, never the exact spot.',
  },
  hospital: {
    ask: 'Pick the district the hospital is in, or share your location if you are there now.',
    gps: 'Carers see only the distance, never the exact spot.',
  },
  carer: {
    ask: 'Pick your district, or share your location for closer matches.',
    gps: 'Families see your district and how far away you are, never the exact spot.',
  },
  clinic: {
    ask: 'Pick the district, or share your location if you are at the clinic now.',
    gps: 'Families get directions to this spot.',
  },
  pharmacy: {
    ask: 'Stand at the pharmacy and share your location.',
    gps: 'Families get directions to this spot.',
    rough: () => 'We need the exact spot. Stand at the pharmacy and share your location.',
    outside: 'You seem to be outside Sri Lanka. Do this at the pharmacy.',
  },
  near: {
    ask: 'Share your location to ask the pharmacies closest to you, or pick a district.',
    gps: 'Pharmacies see only about how far away you are, never the exact spot.',
    outside: 'You seem to be outside Sri Lanka. Pick the district where the medicines are needed instead.',
  },
};

/** What a place with a pin says around its map (browsers only for now). */
const PIN: Partial<Record<Kind, { icon: 'home-outline' | 'business-outline'; ask: string; done: string; pinned: (d: string) => string; rough: (d: string) => string; refused: string; lost: string; outside: string; map: string; move: string; tap: string }>> = {
  home: {
    icon: 'home-outline',
    ask: 'Share your location, tap your home on the map, or pick a district.',
    done: 'Carers see only the distance. The carer you choose sees the pin, to find your home.',
    pinned: (d) => `Home pinned in ${d}`,
    rough: (d) => `Using the centre of ${d} district. Tap your home on the map so the carer you choose can find it.`,
    refused: 'Location permission was not given. Tap your home on the map, or pick your district.',
    lost: 'We could not find your location. Try again, or tap your home on the map.',
    outside: 'That spot is outside Sri Lanka. Tap the home on the map.',
    map: 'Map for pinning the home',
    move: 'Drag the pin, or tap the map, to put it on your front gate.',
    tap: 'Tap your home on the map. Zoom in with the + button or two fingers.',
  },
  clinic: {
    icon: 'business-outline',
    ask: 'Share your location if you are at the clinic now, tap the clinic on the map, or pick a district.',
    done: 'Families get directions to this spot.',
    pinned: (d) => `Clinic pinned in ${d}`,
    rough: (d) => `Using the centre of ${d} district. Tap the clinic on the map so people can find it.`,
    refused: 'Location permission was not given. Tap the clinic on the map, or pick the district.',
    lost: 'We could not find your location. Try again, or tap the clinic on the map.',
    outside: 'That spot is outside Sri Lanka. Tap the clinic on the map.',
    map: 'Map for pinning the clinic',
    move: 'Drag the pin, or tap the map, to put it on the entrance.',
    tap: 'Tap the clinic on the map. Zoom in with the + button or two fingers.',
  },
  pharmacy: {
    icon: 'business-outline',
    ask: 'Share your location if you are at the pharmacy now, or pick the district and tap the pharmacy on the map.',
    done: 'Families get directions to this spot.',
    pinned: (d) => `Pharmacy pinned in ${d}`,
    rough: (d) => `The map shows ${d} district. Now tap the pharmacy on the map.`,
    refused: 'Location permission was not given. Tap the pharmacy on the map.',
    lost: 'We could not find your location. Try again, or tap the pharmacy on the map.',
    outside: 'That spot is outside Sri Lanka. Tap the pharmacy on the map.',
    map: 'Map for pinning the pharmacy',
    move: 'Drag the pin, or tap the map, to put it on the entrance.',
    tap: 'Tap the pharmacy on the map. Zoom in with the + button or two fingers.',
  },
};

/**
 * Share GPS, or pick a district to use its main town. For a home or a clinic (web only for now)
 * a pin can also be put on the map, so the carer they choose, or the patients, get directions to it.
 */
export function LocationPicker({ value, onChange, label, error, kind }: { value: Place; onChange: (p: Place) => void; /** Left out where the title of the page already asks. */ label?: string; error?: string | null; kind: Kind }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const map = MAP_AVAILABLE ? PIN[kind] : undefined;
  const help = HELP[kind];
  const exact = !!(value.fromGps || value.pinned) && value.lat != null && value.lng != null;

  async function useGps() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setErr(map?.refused ?? 'Location permission was not given. Pick your district instead.');
      const fix = await currentPosition(15000);
      if (!fix) return setErr(map?.lost ?? 'We could not find your location. Try again, or pick your district.');
      const { latitude: lat, longitude: lng } = fix;
      if (!inSriLanka(lat, lng)) return setErr(help.outside ?? 'You seem to be outside Sri Lanka. Pick the district where care is needed instead.');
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
      {label ? <T v="label">{label}</T> : null}
      {exact && map ? (
        <Banner tone="ok" icon={map.icon} title={value.pinned ? map.pinned(value.district) : `Using your location in ${value.district}`} body={map.done} />
      ) : exact ? (
        <Banner tone="ok" icon="navigate-outline" title={`Using your location in ${value.district}`} body={help.gps} />
      ) : value.district ? (
        <T v="small">{map ? map.rough(value.district) : (help.rough?.(value.district) ?? `Using the centre of ${value.district} district to work out distances.`)}</T>
      ) : (
        <T v="small">{map ? map.ask : help.ask}</T>
      )}
      <Button title={value.fromGps ? 'Refresh my location' : 'Use my current location'} icon="navigate-outline" kind="secondary" size="md" onPress={useGps} loading={busy} />
      <ErrorText text={err} />
      {map ? (
        <View style={{ gap: 6 }}>
          <PinMap
            label={map.map}
            center={district ?? SRI_LANKA}
            zoom={district ? 11 : 7}
            pin={exact ? { lat: value.lat!, lng: value.lng! } : null}
            onPinChange={(p) => {
              if (!inSriLanka(p.lat, p.lng)) return setErr(map.outside);
              onChange({ district: districtFor(p.lat, p.lng, value.district), lat: p.lat, lng: p.lng, pinned: true });
              setErr(null);
            }}
            height={280}
          />
          <T v="caption">{exact ? map.move : map.tap}</T>
        </View>
      ) : null}
      {map ? <T v="label">{kind === 'home' ? 'Or pick your district' : 'Or pick the district'}</T> : null}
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
