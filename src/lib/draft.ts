// What someone has typed into a long form, kept until it is sent. Going back by accident,
// or refreshing the page, must not throw five minutes of typing away.
//
// The request form holds health details, so a draft never goes into lasting storage: it stays
// in memory, and in a browser also in this tab's own storage, which is emptied when the tab
// closes. It is deleted when the form is sent and when the person signs out.
import { Platform } from 'react-native';

const PREFIX = 'lotus.draft.';
const memory = new Map<string, string>();
const tab = () => (Platform.OS === 'web' && typeof sessionStorage !== 'undefined' ? sessionStorage : null);

export function saveDraft(key: string, value: unknown) {
  const text = JSON.stringify(value);
  memory.set(key, text);
  try {
    tab()?.setItem(PREFIX + key, text);
  } catch {
    // Storage is full or turned off: the copy in memory still helps.
  }
}

export function readDraft<T>(key: string): T | null {
  try {
    const text = memory.get(key) ?? tab()?.getItem(PREFIX + key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function clearDraft(key: string) {
  memory.delete(key);
  try {
    tab()?.removeItem(PREFIX + key);
  } catch {
    // Nothing to clear.
  }
}

export function clearDrafts() {
  for (const key of [...memory.keys()]) clearDraft(key);
  try {
    const s = tab();
    if (s) for (const k of Object.keys(s)) if (k.startsWith(PREFIX)) s.removeItem(k);
  } catch {
    // Nothing to clear.
  }
}
