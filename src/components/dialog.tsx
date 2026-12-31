import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Glass } from '@/components/glass';
import { Appear } from '@/components/motion';
import { Button, T, useReducedMotion } from '@/components/ui';
import { useDialogs, type Dialog } from '@/lib/dialogs';
import { QUICK_MS } from '@/lib/double-press';
import { shadow } from '@/theme';

const WEB = Platform.OS === 'web';
/** With the largest letters a long question doesn't fit on a small phone, and has to scroll above its buttons. */
const Words = WEB ? View : ScrollView;

/** Draws confirm() and notify(). An iPhone shows its own alert instead. */
export function DialogHost() {
  const [first] = useDialogs();
  // Kept a moment longer than its answer, so that it can fade out.
  const [shown, setShown] = useState<Dialog | null>(null);
  if (first && first !== shown) setShown(first);
  if (Platform.OS === 'ios' || !shown) return null;
  return <Panel key={shown.id} dialog={shown} open={shown === first} onGone={() => setShown(null)} />;
}

function Panel({ dialog, open, onGone }: { dialog: Dialog; open: boolean; onGone: () => void }) {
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
    if (!WEB) return;
    const el = box.current as unknown as HTMLElement | null;
    const buttons = el?.querySelectorAll<HTMLElement>('[role="button"]');
    buttons?.[dialog.danger || !dialog.cancel ? 0 : buttons.length - 1]?.focus();
  }, [dialog]);

  return (
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => dialog.answer(false)} onDismiss={onGone} statusBarTranslucent navigationBarTranslucent>
      <View style={s.page}>
        <View style={[StyleSheet.absoluteFill, s.shade]} onStartShouldSetResponder={() => true} onResponderRelease={dialog.cancel ? no : undefined} />
        <View ref={box} role="alertdialog" aria-modal aria-labelledby={`${id}t`} aria-describedby={dialog.message ? `${id}m` : undefined} style={s.wrap}>
          <Appear kind="dialog" leaving={!open} style={s.lift}>
            <Glass radius={28} float={false} dense style={s.panel}>
              <Words style={WEB ? { gap: 6 } : s.words} {...(WEB ? null : { contentContainerStyle: { gap: 6 } })}>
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
              </Words>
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
          </Appear>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  shade: { backgroundColor: 'rgba(35,34,26,0.34)' },
  wrap: { width: '100%', maxWidth: 420, maxHeight: '100%' },
  lift: { borderRadius: 28, boxShadow: shadow.sheet, flexShrink: 1 },
  panel: { padding: 22, gap: 20, flexShrink: 1 },
  words: { flexGrow: 0, flexShrink: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  // As wide as their words, side by side; words too long for that get a line each.
  button: { flexGrow: 1, flexBasis: 'auto', minWidth: 130 },
});
