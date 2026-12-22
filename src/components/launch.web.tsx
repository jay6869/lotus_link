import { useEffect } from 'react';

/** On the web the same opening is plain HTML in public/index.html, so it shows before the app has downloaded. */
export function Launch({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (ready) (window as unknown as { lotusReady?: () => void }).lotusReady?.();
  }, [ready]);
  return null;
}
