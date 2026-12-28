// What the moving pieces take. Phones build them with Reanimated (motion.tsx), browsers with CSS (motion.web.tsx, motion.css).
import type { ReactNode } from 'react';
import type { PressableProps, StyleProp, ViewProps, ViewStyle } from 'react-native';

import { colors } from '@/theme';

/**
 * How a control answers to a finger or a mouse: how far it gives, and the shade that fades over it.
 * What the mouse alone does (rise, light, underline) is in motion.css.
 */
export const FEEL = {
  /** Filled buttons: they rise a little under the mouse and catch the light. */
  solid: { give: 0.985, shade: 'rgba(16,24,12,0.20)' },
  /** Buttons with a paler body of their own: outlined and tinted ones. */
  soft: { give: 0.985, shade: 'rgba(124,136,101,0.15)' },
  /** Buttons that are only words until they are touched. */
  plain: { give: 0.985, shade: colors.sunken },
  /** Panes of glass that open something, and big choices. */
  card: { give: 0.985, shade: 'rgba(92,100,72,0.06)' },
  /** Round buttons with a sign. */
  round: { give: 0.9, shade: colors.sunken },
  chip: { give: 0.96, shade: colors.primarySoft },
  tab: { give: 0.94, shade: 'rgba(92,100,72,0.08)' },
  /** Lines inside a pane of glass stay where they are. */
  row: { give: 1, shade: colors.pressed },
  /** Plain words. */
  link: { give: 1, shade: 'transparent' },
  /** Nothing of its own: a part inside answers instead (Nudge). */
  bare: { give: 1, shade: 'transparent' },
} as const;
export type Feel = keyof typeof FEEL;

export type PressProps = Omit<PressableProps, 'children' | 'style'> & {
  children?: ReactNode;
  feel: Feel;
  /** What is seen, and moves. */
  style?: StyleProp<ViewStyle>;
  /** Layout of the whole control (flex, alignSelf). This part takes the presses and stays where it is. */
  outer?: StyleProp<ViewStyle>;
  /** Another shade than the usual one for this feel. */
  shade?: string;
  /** Another give than the usual one for this feel. */
  to?: number;
  /** Meant to be pressed quickly many times, such as + and −. */
  repeats?: boolean;
};

/**
 * A small part that answers when the control it is in is touched: `on` and `back` for arrows, `turn` for a plus,
 * `press` for a box or a star, `widen` for the button of a switch.
 */
export type NudgeProps = ViewProps & { kind: 'on' | 'back' | 'turn' | 'press' | 'widen' };

export type GlideProps = Omit<ViewProps, 'style'> & {
  x?: number;
  y?: number;
  scale?: number;
  /** How much of its width shows, from the left: 0 to 1. */
  wide?: number;
  /** Degrees. */
  turn?: number;
  opacity?: number;
  /** Goes a little too far and comes back, for small things. */
  springy?: boolean;
  /** Milliseconds, for things that follow each other. */
  after?: number;
  style?: StyleProp<ViewStyle>;
};

export type ThumbProps = { index: number; count: number; /** How wide the whole track is; only phones need it. */ width: number; style?: StyleProp<ViewStyle>; children?: ReactNode };

export type SlotProps = { open: boolean; width: number; children: ReactNode; style?: StyleProp<ViewStyle> };

/** `before`: the button that joins on the left, such as Back. */
export type BesideProps = { before?: ReactNode; children: ReactNode };

/** `rise` for something that turns up on a page, `pop` for something tiny, `sheet` and `dialog` for panels over it. */
export type AppearProps = ViewProps & {
  kind?: 'rise' | 'pop' | 'fade' | 'sheet' | 'dialog';
  /** Not this time: it was there from the start. */
  still?: boolean;
  /** A panel on its way out. In a browser it moves a little while it fades; a phone does that part by itself. */
  leaving?: boolean;
};

/** `list`: its parts are the lines of a list, marked with part(), instead of its own children. `last`: after the rest of the page. */
export type ArriveProps = ViewProps & { list?: boolean; last?: boolean };
