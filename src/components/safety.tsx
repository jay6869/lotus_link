import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Press } from '@/components/motion';
import { BackNext, Button, Chips, confirm, ErrorText, Field, Group, notify, Sign, T, type IconName } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

/** One of the quiet last lines of a page: cancel, report, block. */
export function QuietRow({ icon, title, danger, onPress }: { icon: IconName; title: string; danger?: boolean; onPress: () => void }) {
  return (
    <Press feel="row" onPress={onPress} accessibilityRole="button" accessibilityLabel={tr(title)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.inkSoft} />
      <T v="body" color={danger ? colors.danger : undefined} style={{ flex: 1 }}>
        {title}
      </T>
      {danger ? null : <Sign name="chevron-forward" size={18} color={colors.muted} />}
    </Press>
  );
}

export type BlockWhom = { title: string; message: string; run: () => Promise<unknown>; done: () => void };

/** Asks first, then blocks. Says what went wrong, if anything did. */
export async function blockNow({ title, message, run, done }: BlockWhom) {
  if (!(await confirm(title, message, 'Block', true))) return;
  try {
    await run();
  } catch (e) {
    return notify('Not blocked', errorText(e));
  }
  notify('Blocked', 'You can undo it in Profile, under Blocked people.');
  done();
}

/**
 * The last lines of a page: what is `before` (cancel, for example), report, and block. The form for a report
 * opens in their place. `onOpen` brings it into view, `open` starts with it (a link from a chat).
 */
export function Safety({
  reasons,
  send,
  title = 'Report a problem',
  block,
  before,
  open = false,
  onOpen,
}: {
  reasons: string[];
  send: (reason: string) => Promise<unknown>;
  title?: string;
  block?: BlockWhom | null;
  before?: ReactNode;
  open?: boolean;
  onOpen?: () => void;
}) {
  const [writing, setWriting] = useState(open);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const opening = useRef(open);

  function start() {
    opening.current = true;
    setReason('');
    setDetails('');
    setErr(null);
    setWriting(true);
  }

  async function report() {
    if (busy) return;
    if (!reason) return setErr('Choose what happened.');
    if (reason === 'Something else' && !details.trim()) return setErr('Write a few words about what happened.');
    setErr(null);
    setBusy(true);
    try {
      await send([reason, details.trim()].filter(Boolean).join(': '));
      setWriting(false);
      notify('Report sent', 'The Lotus Link team reads it and contacts you about it. In an emergency call 119.');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!writing) {
    return (
      <Group>
        {before}
        <QuietRow icon="flag-outline" title={title} onPress={start} />
        {block ? <QuietRow icon="ban-outline" title="Block" onPress={() => blockNow(block)} /> : null}
      </Group>
    );
  }
  return (
    <View
      onLayout={() => {
        if (!opening.current) return;
        opening.current = false;
        // The page around it takes a moment to know where this is.
        setTimeout(() => onOpen?.(), 60);
      }}>
      <Group>
        <View style={{ padding: 16, gap: 14 }}>
          <T v="h3" header>
            What happened?
          </T>
          <Chips
            options={reasons.map((r) => ({ value: r, label: r }))}
            value={reason}
            onChange={(v) => {
              setReason(v);
              setErr(null);
            }}
          />
          <Field
            label="Tell us what happened"
            value={details}
            onChangeText={(v) => {
              setDetails(v);
              setErr(null);
            }}
            multiline
            maxLength={600}
          />
          <T v="caption">Only the Lotus Link team sees reports. If you are in danger, call 119 now.</T>
          <ErrorText text={err} />
          <BackNext back={<Button title="Back" kind="secondary" size="md" onPress={() => setWriting(false)} />}>
            <Button title="Send report" kind="dangerSolid" size="md" onPress={report} loading={busy} />
          </BackNext>
        </View>
      </Group>
    </View>
  );
}
