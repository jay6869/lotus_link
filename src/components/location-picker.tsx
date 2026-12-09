import * as Location from 'expo-location';
import { useState } from 'react';
import { View } from 'react-native';

import { DISTRICTS } from '@/lib/care';
import { Button, Choice, ErrorText, P } from './ui';

export type Place = { district: string; lat: number | null; lng: number | null; fromGps?: boolean };

/** Share GPS for an exact match, or pick a district to use its main town. */
export function LocationPicker({ value, onChange, label }: { value: Place; onChange: (p: Place) => void; label: string }) {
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
      const nearest = DISTRICTS.reduce((best, d) =>
        Math.hypot(d.lat - lat, d.lng - lng) < Math.hypot(best.lat - lat, best.lng - lng) ? d : best
      );
      onChange({ district: nearest.name, lat, lng, fromGps: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Button title={value.fromGps ? 'Location shared ✓ (tap to refresh)' : 'Use my current location'} kind="secondary" onPress={useGps} loading={busy} />
      <ErrorText text={err} />
      <Choice
        label={label}
        options={DISTRICTS.map((d) => ({ value: d.name, label: d.name }))}
        value={value.district}
        onChange={(name) => {
          const d = DISTRICTS.find((x) => x.name === name)!;
          onChange({ district: d.name, lat: d.lat, lng: d.lng, fromGps: false });
        }}
      />
      {value.district && !value.fromGps ? (
        <P muted>Using the centre of {value.district}. Share your location for closer matches.</P>
      ) : null}
    </View>
  );
}
