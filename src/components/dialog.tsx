import { useEffect, useId, useRef, type ComponentRef } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { Glass } from '@/components/glass';
import { Button, T, useReducedMotion } from '@/components/ui';
import { useDialogs, type Dialog } from '@/lib/dialogs';
import { QUICK_MS } from '@/lib/double-press';
import { shadow } from '@/theme';

/** Draws confirm() and notify() in a browser. Phones show their own system alert instead. */
export function DialogHost() {
  const [first] = useDialogs();
  if (Platform.OS !== 'web' || !first) return null;
  return <Panel key={first.id} dialog={first} />;
}

function Panel({ dialog }: { dialog: Dialog }) {
  const reduced = useReducedMotion();
  const id = useId();
  const box = useRef<ComponentRef<typeof View>>(null);
  // The second press of a double click must not answer a question that has only just opened.
  const openedAt = useRef(0);
  const answer = (yes: boolean) => {
    if (Date.now() - openedAt.current > QUICK_MS) dialog.answer(yes);
  };
  const no = () => answer(false);

  // Enter answers a notice or a harmless question; for anything that can't be undone it lands on "Not now".
  useEffect(() => {
    openedAt.current = Date.now();
    const el = box.current as unknown as HTMLElement | null;
    const buttons = el?.querySelectorAll<HTMLElement>('[role="button"]');
    buttons?.[dialog.danger || !dialog.cancel ? 0 : buttons.length - 1]?.focus();
  }, [dialog]);

  return (
    <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => dialog.answer(false)}>
      <View style={s.page}>
        <View style={[StyleSheet.absoluteFill, s.shade]} onStartShouldSetResponder={() => true} onResponderRelease={dialog.cancel ? no : undefined} />
        <View ref={box} role="alertdialog" aria-modal aria-labelledby={`${id}t`} aria-describedby={dialog.message ? `${id}m` : undefined} style={s.wrap}>
          <Glass radius={28} float={false} dense style={s.panel}>
            <View style={{ gap: 6 }}>
              <View id={`${id}t`}>
                <T v="h2" header raw>
                  {dialog.title}
                </T>
              </View>
              {dialog.message ? (
                <View id={`${id}m`}>
                  <T raw>{dialog.message}</T>
                </View>
              ) : null}
            </View>
            <View style={s.buttons}>
              {dialog.cancel ? (
                <View style={s.button}>
                  <Button title={dialog.cancel} kind="secondary" size="md" onPress={no} />
                </View>
              ) : null}
              <View style={s.button}>
                <Button title={dialog.ok} kind={dialog.danger ? 'dangerSolid' : 'primary'} size="md" onPress={() => answer(true)} />
              </View>
            </View>
          </Glass>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  shade: { backgroundColor: 'rgba(35,34,26,0.34)' },
  wrap: { width: '100%', maxWidth: 420, borderRadius: 28, boxShadow: shadow.sheet },
  panel: { padding: 22, gap: 20 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  // As wide as their words, side by side; words too long for that get a line each.
  button: { flexGrow: 1, flexBasis: 'auto', minWidth: 130 },
});
