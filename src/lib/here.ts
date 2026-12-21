import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type Fix = { latitude: number; longitude: number; accuracy: number | null };

/**
 * A fresh position, or null if none comes within `timeoutMs`. Ask for permission
 * first. On the web, expo-location accepts a cached position of any age (it could
 * be hours old), so the browser is asked directly for one at most a few seconds old.
 */
export async function currentPosition(timeoutMs = 10000): Promise<Fix | null> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
    return new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy ?? null }),
        () => resolve(null),
        { enableHighAccuracy: true, maximumAge: 5000, timeout: timeoutMs }
      )
    );
  }
  try {
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return pos ? { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null } : null;
  } catch {
    return null;
  }
}
