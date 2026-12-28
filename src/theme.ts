// Lotus Link design tokens, taken from the logo artwork: a sunlit plaster wall, sage leaves and a pink lotus.
// Surfaces are frosted glass laid over the wall (src/components/glass.tsx); actions are deep sage.
// Contrast was checked for every text/background pair used here (WCAG AA), over the darkest part of the wall.
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces. Surfaces are see-through, so the wall tints them like glass.
  bg: '#F6F0E8', // the wall's average colour, also used while its picture loads
  surface: 'rgba(255,255,255,0.64)',
  solid: '#FCFAF6', // for people who turn transparency off, and for Android sheets
  sunken: 'rgba(92,100,72,0.11)', // segmented track, quiet placeholders
  pressed: 'rgba(92,100,72,0.09)',
  rim: 'rgba(255,255,255,0.92)', // the bright edge of a pane of glass

  // Text
  ink: '#23271F',
  inkSoft: '#474E40',
  muted: '#505848',
  placeholder: '#5D6455',

  // Lines
  line: 'rgba(74,90,66,0.16)', // decorative hairlines
  control: '#7F8775', // essential field and switch boundaries (3:1)
  quietBorder: 'rgba(74,90,66,0.26)',

  // Actions
  primary: '#4A5A42',
  primarySoft: 'rgba(124,136,101,0.20)',
  sageGlass: 'rgba(234,240,226,0.80)', // a sage-tinted pane
  onPrimarySoft: '#E6EADF', // quiet text on a primary surface

  // Status
  ok: '#3F5A3B',
  okSoft: 'rgba(124,150,104,0.22)',
  danger: '#9E2F2C',
  dangerSoft: 'rgba(252,226,221,0.88)',
  warn: '#844712',
  warnSoft: 'rgba(255,238,208,0.88)',
  info: '#2F5268',
  infoSoft: 'rgba(224,235,240,0.82)',

  // Logo colours
  sage: '#7C8065',
  petal: '#E3AAA1',
  rose: '#96463F',
  roseSoft: 'rgba(250,227,222,0.88)',

  star: '#A86C14',
  white: '#FFFFFF',
};

/** The platform's own sans (Roboto on Android, SF Pro on iOS); a system stack on web. */
const system = Platform.select<TextStyle>({
  web: { fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
  default: {},
})!;

export const fonts = {
  regular: { ...system, fontWeight: '400' } as TextStyle,
  medium: { ...system, fontWeight: '500' } as TextStyle,
  semibold: { ...system, fontWeight: '600' } as TextStyle,
  bold: { ...system, fontWeight: '700' } as TextStyle,
  /** The logo's serif: the wordmark and page titles. */
  wordmark: { fontFamily: 'GildaDisplay_400Regular', fontWeight: '400' } as TextStyle,
};

/** Tabular figures for times, money and counts. */
export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

export const radius = { sm: 12, md: 16, lg: 24, xl: 32, pill: 999 };

/** 4-unit rhythm. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 28 };

/** Readable column on tablets and wide web. */
export const maxContentWidth = 680;

/** Soft shadows (React Native draws these itself on every platform, outside the pane only). */
export const shadow = {
  /** Cards and groups resting on the wall. */
  card: '0px 10px 30px rgba(86,70,52,0.07), 0px 1px 2px rgba(86,70,52,0.05)',
  /** Floating glass: tab bar, footers, header buttons. */
  float: '0px 12px 36px rgba(70,58,42,0.16), 0px 2px 6px rgba(70,58,42,0.07)',
  sheet: '0px -12px 48px rgba(50,42,32,0.20)',
  /** The light that catches the top edge of a filled button, and its soft shadow on the wall. */
  button: 'inset 0px 1px 1px rgba(255,255,255,0.30), 0px 1px 3px rgba(58,50,40,0.14), 0px 8px 20px rgba(58,50,40,0.17)',
};

/** Filled buttons are lit from above like everything else on the wall. White text on the lighter end has a contrast of 6.4. */
export const filled: Record<'primary' | 'danger', ViewStyle> = {
  primary: { backgroundColor: colors.primary, backgroundImage: 'linear-gradient(to bottom, #52644A, #45543D)', boxShadow: shadow.button },
  danger: { backgroundColor: colors.danger, backgroundImage: 'linear-gradient(to bottom, #A83733, #942B28)', boxShadow: shadow.button },
};

/** Movement: one spring for things that are let go, one for things that slide. motion.css has both written out for browsers. */
export const spring = {
  press: { mass: 0.5, damping: 10.5, stiffness: 150 },
  slide: { mass: 0.8, damping: 20, stiffness: 240 },
};

/** Quiet initials avatars, picked from the name. */
export const avatarTints: [string, string][] = [
  ['#DFE5D6', '#42523B'],
  ['#F8DDD7', '#8E4039'],
  ['#DCE6EA', '#2F5268'],
  ['#F6E6CB', '#764010'],
  ['#E6E2D8', '#4B4A3C'],
];
