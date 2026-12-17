// Lotus Link design tokens: a quiet, near-white canvas with forest-sage actions.
// Brand moments (wordmark, lotus mark) keep Marcellus and a trace of petal pink.
// Contrast was checked for every text/background pair used here (WCAG AA).
import { Platform, type TextStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces
  bg: '#F7F8F6',
  surface: '#FFFFFF',
  sunken: '#EEF1EE', // segmented track, pressed rows, quiet placeholders
  pressed: '#F0F3F0',

  // Text
  ink: '#18211C',
  inkSoft: '#53605A',
  muted: '#626D66',
  placeholder: '#6B746E',

  // Lines
  line: '#E1E6E1', // decorative hairlines
  control: '#818B84', // essential field and switch boundaries (3:1)

  // Actions
  primary: '#315C46',
  primaryPressed: '#234C39',
  primarySoft: '#E9F2EB',

  // Status
  ok: '#315C46',
  okSoft: '#E9F2EB',
  danger: '#A72F30',
  dangerSoft: '#FDECEA',
  warn: '#925019',
  warnSoft: '#FFF2DB',
  info: '#2E5677',
  infoSoft: '#E8EFF5',

  // Brand moments only
  petal: '#E8A39C',
  rose: '#9E4A43',
  roseSoft: '#FBEDEA',

  star: '#B7791F',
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
  /** Lotus Link wordmark only. */
  wordmark: { fontFamily: 'Marcellus_400Regular', fontWeight: '400' } as TextStyle,
};

/** Tabular figures for times, money and counts. */
export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

export const radius = { sm: 10, md: 14, lg: 18, pill: 999 };

/** 4-unit rhythm. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 28 };

/** Readable column on tablets and wide web. */
export const maxContentWidth = 680;

/** Elevation is reserved for overlays (sheets, menus). */
export const overlayShadow = Platform.select({
  web: { boxShadow: '0 -8px 32px rgba(24, 33, 28, 0.14)' } as object,
  default: { shadowColor: '#18211C', shadowOpacity: 0.14, shadowRadius: 24, shadowOffset: { width: 0, height: -8 }, elevation: 12 },
})!;

/** Quiet initials avatars, picked from the name. */
export const avatarTints: [string, string][] = [
  ['#E9F2EB', '#315C46'],
  ['#FBEDEA', '#9E4A43'],
  ['#E8EFF5', '#2E5677'],
  ['#FFF2DB', '#7A4413'],
  ['#EEF1EE', '#3F4B44'],
];
