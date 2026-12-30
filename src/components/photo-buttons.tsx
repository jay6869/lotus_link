import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorText, Row, T } from '@/components/ui';
import { errorText } from '@/lib/supabase';
import { canTakePhoto, pickPhoto, type PickedFile } from '@/lib/upload';

/**
 * Takes a photo or picks one, and says so while `onPicked` sends it. `ready` can stop the photo
 * window from opening while something else is still missing.
 */
export function PhotoButtons({ onPicked, front, ready, onSending }: { onPicked: (f: PickedFile) => Promise<void> | void; front?: boolean; ready?: () => boolean; onSending?: (on: boolean) => void }) {
  const [busy, setBusy] = useState<'camera' | 'library' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function go(source: 'camera' | 'library') {
    if (busy || (ready && !ready())) return;
    setErr(null);
    try {
      const f = await pickPhoto(source, front);
      if (!f) return;
      setBusy(source);
      onSending?.(true);
      try {
        await onPicked(f);
      } finally {
        onSending?.(false);
      }
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  // A selfie is taken on the spot, unless this is a computer.
  const gallery = !front || !canTakePhoto;
  return (
    <View style={{ gap: 6 }}>
      <Row gap={12}>
        {canTakePhoto ? (
          <View style={{ flex: 1 }}>
            <Button title="Take photo" icon="camera-outline" kind="soft" size="md" onPress={() => go('camera')} loading={busy === 'camera'} disabled={busy === 'library'} />
          </View>
        ) : null}
        {gallery ? (
          <View style={{ flex: 1 }}>
            <Button title={canTakePhoto ? 'Gallery' : 'Choose a photo'} icon="images-outline" kind="soft" size="md" onPress={() => go('library')} loading={busy === 'library'} disabled={busy === 'camera'} />
          </View>
        ) : null}
      </Row>
      {busy ? <T v="caption">Sending the photo. This can take a moment.</T> : null}
      <ErrorText text={err} />
    </View>
  );
}
