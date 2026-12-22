// What screen readers and keyboards need, on phones and in browsers.
// react-native-web passes on only the aria-* names, so accessibilityState and the
// "hide this from screen readers" props do nothing there on their own.
import { Platform } from 'react-native';

type State = { checked?: boolean; selected?: boolean; disabled?: boolean; busy?: boolean; expanded?: boolean };

const WEB = Platform.OS === 'web';

/** Chosen, off, busy or open, said in the way each platform understands. */
export function stateProps(st: State): object {
  if (!WEB) return { accessibilityState: st };
  return {
    'aria-checked': st.checked,
    // A radio button or a box is "checked", never "selected".
    'aria-selected': st.checked === undefined ? st.selected : undefined,
    'aria-disabled': st.disabled || undefined,
    'aria-busy': st.busy || undefined,
    'aria-expanded': st.expanded,
  };
}

/** For pictures and initials that repeat what the text next to them says. */
export const HIDDEN: object = WEB ? { 'aria-hidden': true } : { importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true };

/** In a browser, Space presses buttons only; radio buttons, boxes, tabs and switches need it too. */
export function spaceKey(press: () => void): object | null {
  if (!WEB) return null;
  return {
    onKeyDown: (e: { key: string; repeat?: boolean; preventDefault: () => void }) => {
      if (e.key !== ' ') return;
      e.preventDefault(); // Space would scroll the page
      if (!e.repeat) press();
    },
  };
}
