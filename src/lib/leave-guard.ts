import { usePreventRemove } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { confirm } from '@/components/ui';

let unsavedNow = 0;
// While a page handles Back itself, a browser also asks "Leave site? Changes may not be saved" when it
// is closed or refreshed. Let it ask only when something would really be lost.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => unsavedNow || e.stopImmediatePropagation(), true);
}

/** Says that closing or refreshing the page now would lose something. */
export function useUnsaved(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    unsavedNow++;
    return () => {
      unsavedNow--;
    };
  }, [unsaved]);
}

/**
 * Asks before unsaved changes on a page are lost, whichever way someone leaves it (the header,
 * the phone's Back, a swipe, the browser). Returns a function to call right before leaving on purpose.
 */
export function useLeaveGuard(unsaved: boolean, title = 'Leave without saving?', message = 'Your changes on this page are not saved yet.') {
  useUnsaved(unsaved);
  return usePreventRemove(unsaved, ({ repeat }) => {
    confirm(title, message, 'Leave', true).then((yes) => {
      if (yes) repeat();
    });
  });
}
