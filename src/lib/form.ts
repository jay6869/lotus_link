import { useState } from 'react';

/** What is wrong with each box of a form. Typing in a box takes its message away. */
export function useProblems<K extends string>() {
  const [bad, setBad] = useState<Partial<Record<K, string>>>({});
  const typing =
    (set: (v: string) => void, ...keys: K[]) =>
    (v: string) => {
      set(v);
      if (!keys.some((k) => bad[k])) return;
      const left = { ...bad };
      for (const k of keys) delete left[k];
      setBad(left);
    };
  return { bad, setBad, typing };
}
