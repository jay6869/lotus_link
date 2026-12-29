// The flower in a browser: the same curves as on phones (lotus.tsx), moved by CSS (lotus.css),
// so it stays smooth while the program is busy. The first opening of the site is plain HTML in public/index.html.
import './lotus.css';

import { useEffect, useState, type CSSProperties } from 'react';
import { View } from 'react-native';

import { ARC, ARC_WIDTH, BASE, BOX, CROSS, CROSS_BASE, H, LAYERS, partOf, TRACK, W, type LotusProps } from '@/components/lotus-shape';
import { HIDDEN } from '@/lib/a11y';
import { tr } from '@/lib/i18n';
import { colors } from '@/theme';

const over: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const around = (percent: number) => `50% ${percent}%`;

/** The mark between a closed bud (0) and the full logo (1). It opens or closes by itself to where it is told. */
export function Lotus({ open, size, archFrom = 0.3, track }: LotusProps) {
  // One picture as a bud, so the browser knows where the petals move from.
  const [begun, setBegun] = useState(false);
  useEffect(() => {
    const first = requestAnimationFrame(() => setBegun(true));
    return () => cancelAnimationFrame(first);
  }, []);
  const now = begun ? open : 0;
  const cross = partOf(now, 0.76, 1);
  return (
    <View style={{ width: size, height: (size * H) / W }} {...HIDDEN} pointerEvents="none">
      <svg className="lotus-part" viewBox={BOX} style={over}>
        {track ? <path d={ARC} fill="none" stroke={colors.sage} strokeOpacity={TRACK} strokeWidth={ARC_WIDTH} /> : null}
        <path d={ARC} pathLength={1} fill="none" stroke={colors.sage} strokeWidth={ARC_WIDTH} strokeDasharray="1.01 1.01" strokeDashoffset={1.01 * (1 - partOf(now, archFrom, 0.95))} />
      </svg>
      <svg className="lotus-part" viewBox={BOX} style={{ ...over, transformOrigin: around(CROSS_BASE), opacity: cross, transform: `scale(${0.5 + 0.5 * cross})` }}>
        <path d={CROSS} fill={colors.sage} />
      </svg>
      {LAYERS.map(({ d, fill, turn, from, to, grow }) => {
        const t = partOf(now, from, to);
        return (
          <svg key={d} className="lotus-part" viewBox={BOX} style={{ ...over, transformOrigin: around(BASE), opacity: turn ? Math.min(1, t * 4) : 1, transform: `rotate(${turn * (1 - t)}deg) scale(${grow + (1 - grow) * t})` }}>
            <path d={d} fill={fill} />
          </svg>
        );
      })}
    </View>
  );
}

/** Opens the flower once, then lets it breathe while the app is still working. */
export function LotusLoader({ size = 132, label }: { size?: number; label?: string }) {
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityRole="progressbar" accessibilityLabel={tr(label ?? 'Loading')}>
      <div className="lotus-loader" aria-hidden style={{ width: size, height: (size * H) / W }}>
        <svg viewBox={BOX} style={over}>
          <path className="arch" d={ARC} pathLength={1} fill="none" stroke={colors.sage} strokeWidth={ARC_WIDTH} strokeDasharray="1.01 1.01" />
        </svg>
        <svg className="cross" viewBox={BOX} style={{ ...over, transformOrigin: around(CROSS_BASE) }}>
          <path d={CROSS} fill={colors.sage} />
        </svg>
        {LAYERS.map(({ d, fill, turn, from, grow }) => (
          <svg
            key={d}
            className={turn ? 'petal' : undefined}
            viewBox={BOX}
            style={{ ...over, transformOrigin: around(BASE), '--turn': `${turn}deg`, '--grow': grow, '--from': `${160 + from * 1200}ms` } as CSSProperties}>
            <path d={d} fill={fill} />
          </svg>
        ))}
      </div>
    </View>
  );
}
