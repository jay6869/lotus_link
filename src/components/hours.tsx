import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorText, Group, IconButton, ListRow, Row, Segmented, Sheet, T } from '@/components/ui';
import { clockText } from '@/lib/care';
import { tr } from '@/lib/i18n';
import { ALL_DAY, HOUR_ROWS, spanText, type Hours, type Span } from '@/lib/pharmacy';
import { colors } from '@/theme';

/** What a pharmacy that opens on a day starts with. */
const USUAL: [number, number] = [8 * 60, 21 * 60];
const STEP = 30;
type Kind = 'open' | 'always' | 'closed';
const kindOf = (s: Span): Kind => (!s ? 'closed' : s[0] === 0 && s[1] === 1440 ? 'always' : 'open');

/** Three lines, one for each kind of day. A tap opens the times of that one. */
export function HoursEditor({ value, onChange, error }: { value: Hours; onChange: (h: Hours) => void; error?: string | null }) {
  const [open, setOpen] = useState<keyof Hours | null>(null);
  // The sheet keeps its words while it slides away.
  const [last, setLast] = useState<keyof Hours>('week');
  if (open && open !== last) setLast(open);
  const row = HOUR_ROWS.find((r) => r.key === last)!;
  const span = value[last];
  const kind = kindOf(span);
  const set = (s: Span) => onChange({ ...value, [last]: s });
  return (
    <View style={{ gap: 8 }}>
      <T v="label">Opening hours</T>
      <Group>
        {HOUR_ROWS.map((r) => (
          <ListRow key={r.key} icon="time-outline" title={r.label} subtitle={spanText(value[r.key])} accessibilityLabel={`${tr(r.label)}, ${spanText(value[r.key])}. ${tr('Change')}`} onPress={() => setOpen(r.key)} />
        ))}
      </Group>
      <ErrorText text={error ?? null} />
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={row.label} footer={<Button title="Done" onPress={() => setOpen(null)} />}>
        <Segmented
          options={[
            { value: 'open', label: 'Open' },
            { value: 'always', label: '24 hours' },
            { value: 'closed', label: 'Closed' },
          ]}
          value={kind}
          onChange={(k: Kind) => k !== kind && set(k === 'closed' ? null : k === 'always' ? ALL_DAY : USUAL)}
        />
        {kind === 'open' && span ? (
          <Group>
            <TimeRow label="Opens" value={span[0]} from={0} to={span[1] - STEP} onChange={(v) => set([v, span[1]])} />
            <TimeRow label="Closes" value={span[1]} from={span[0] + STEP} to={1440} onChange={(v) => set([span[0], v])} />
          </Group>
        ) : null}
      </Sheet>
    </View>
  );
}

/** Half an hour earlier or later with each tap; holding the button goes on. */
function TimeRow({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange: (v: number) => void }) {
  return (
    <Row gap={8} style={{ paddingLeft: 16, paddingRight: 10, minHeight: 64 }}>
      <View style={{ flex: 1 }} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${tr(label)} ${clockText(value)}`}>
        <T v="small">{label}</T>
        <T v="h3" num raw>
          {clockText(value)}
        </T>
      </View>
      <IconButton name="remove" label={`${label} half an hour earlier`} repeats size={44} bg={colors.surface} disabled={value - STEP < from} onPress={() => onChange(Math.max(from, value - STEP))} />
      <IconButton name="add" label={`${label} half an hour later`} repeats size={44} bg={colors.surface} disabled={value + STEP > to} onPress={() => onChange(Math.min(to, value + STEP))} />
    </Row>
  );
}
