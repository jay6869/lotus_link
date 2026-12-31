// The questions and notices the app shows over a page ("Cancel this booking?").
// An iPhone uses its own alert. A browser's built-in pop-up can't name its buttons and says
// "lotuslink… says" on top, and Android's has nothing of the app's look, so there the app
// draws its own (src/components/dialog.tsx), from the list kept here.
import { useSyncExternalStore } from 'react';

export type Dialog = {
  id: number;
  title: string;
  message: string;
  ok: string;
  /** No second button means a notice, not a question. */
  cancel: string | null;
  danger: boolean;
  answer: (yes: boolean) => void;
};

let waiting: Dialog[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => waiting;

export const useDialogs = () => useSyncExternalStore(subscribe, snapshot, snapshot);

/** Shows a dialog after any that are already open, and resolves with the answer. */
export function ask(d: Omit<Dialog, 'id' | 'answer'>): Promise<boolean> {
  return new Promise((resolve) => {
    const id = next++;
    const answer = (yes: boolean) => {
      if (!waiting.some((x) => x.id === id)) return;
      waiting = waiting.filter((x) => x.id !== id);
      emit();
      resolve(yes);
    };
    waiting = [...waiting, { ...d, id, answer }];
    emit();
  });
}
