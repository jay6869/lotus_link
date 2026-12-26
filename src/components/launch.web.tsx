import { useEffect } from 'react';

/** On the web the same opening is plain HTML in public/index.html, so it shows before the app has downloaded. */
export function Launch({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (!ready) return;
    const page = window as unknown as { lotusReady?: () => void };
    if (page.lotusReady) page.lotusReady();
    // The small script that runs the opening did not arrive. Take the opening away here, or it would cover the app for good.
    else document.getElementById('lotus')?.remove();
  }, [ready]);
  return null;
}
