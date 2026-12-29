// The Lotus Link mark, as separate layers so it can open and close.
// Same curves as the logo files (viewBox 0 0 512 456); every petal turns around the base of the flower.
import { colors } from '@/theme';

export const W = 512;
export const H = 456;
export const BOX = `0 0 ${W} ${H}`;
/** The points the petals and the cross turn and grow around, in percent of the height. */
export const BASE = (355.2 / H) * 100;
export const CROSS_BASE = (105.7 / H) * 100;
export const ARC = 'M91.87 439.64A239.67 245.01 0 1 1 420.13 439.64';
export const ARC_LENGTH = 1180;
export const ARC_WIDTH = 6.19;
export const CROSS = 'M246.57 74.51h18.86v21.75h21.75v18.86h-21.75v21.75h-18.86v-21.75h-21.75v-18.86h21.75Z';

/** `turn` and `grow`: how far a closed petal is turned, and how small it is. `from` and `to`: the part of the opening in which it moves. */
export type Layer = { d: string; fill: string; turn: number; from: number; to: number; grow: number };
export const LAYERS: Layer[] = [
  // Leaves unroll last, from behind the flower.
  { d: 'M60.11 343.1C74.21 332.23 91.7 332.34 101.42 333.56C130.21 337.17 148.59 353.6 169.31 370.11C190.37 386.88 216.95 395.61 242.48 379.1C231.84 402.87 206.94 413.58 183.54 413.05C154.69 412.41 132.62 400.92 110.25 376.51C97.65 362.76 80.61 343.47 60.11 343.1Z', fill: colors.sage, turn: 24, from: 0.42, to: 0.86, grow: 0.3 },
  { d: 'M451.89 343.1C437.79 332.23 420.3 332.34 410.58 333.56C381.79 337.17 363.41 353.6 342.69 370.11C321.63 386.88 295.05 395.61 269.52 379.1C280.16 402.87 305.06 413.58 328.46 413.05C357.31 412.41 379.38 400.92 401.75 376.51C414.35 362.76 431.39 343.47 451.89 343.1Z', fill: colors.sage, turn: -24, from: 0.42, to: 0.86, grow: 0.3 },
  { d: 'M86.68 261.24C127.96 251.09 150.9 272.8 168.04 298.97C180.81 318.47 203.23 345.65 240.46 356.65C199.34 372.3 156 352.88 137.19 335.2C115.21 314.55 104.65 288.45 86.68 261.24Z', fill: colors.petal, turn: 52, from: 0.2, to: 0.78, grow: 0.7 },
  { d: 'M425.32 261.24C384.04 251.09 361.1 272.8 343.96 298.97C331.19 318.47 308.77 345.65 271.54 356.65C312.66 372.3 356 352.88 374.81 335.2C396.79 314.55 407.35 288.45 425.32 261.24Z', fill: colors.petal, turn: -52, from: 0.2, to: 0.78, grow: 0.7 },
  { d: 'M151.91 193.53C170.65 195.95 194.02 204.79 208.14 221.58C190.39 259.21 194.28 308.27 223.48 340.38C182.39 319.36 175.01 284.89 149.72 264.24C145.01 244.86 145.32 214.32 151.91 193.53Z', fill: colors.petal, turn: 26, from: 0.04, to: 0.6, grow: 0.82 },
  { d: 'M360.09 193.53C341.35 195.95 317.98 204.79 303.86 221.58C321.61 259.21 317.72 308.27 288.52 340.38C329.61 319.36 336.99 284.89 362.28 264.24C366.99 244.86 366.68 214.32 360.09 193.53Z', fill: colors.petal, turn: -26, from: 0.04, to: 0.6, grow: 0.82 },
  { d: 'M256 169.64C231.47 189.76 205.87 229.37 205.87 271.07C205.87 310.07 226.75 341.48 256 355.2C285.25 341.48 306.13 310.07 306.13 271.07C306.13 229.37 280.53 189.76 256 169.64Z', fill: colors.petal, turn: 0, from: 0, to: 0.01, grow: 1 },
];

/** How far one thing has come (0 to 1) when the whole flower is at `open`. */
export function partOf(open: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (open - from) / (to - from)));
}

/** How strong the arch behind the arch is. */
export const TRACK = 0.2;

export type LotusProps = { open: number; size: number; /** When the arch starts to draw itself. */ archFrom?: number; /** The whole arch faintly behind it, so a half-drawn one reads as how far it is. */ track?: boolean };
