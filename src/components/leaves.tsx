import type { ReactNode } from 'react';

/** Phones keep the still picture of the wall: the page covers most of it anyway, and the battery has better uses. */
export const useLeaves = () => false;
export function Leaves(_: { width: number; height: number }): ReactNode {
  return null;
}
