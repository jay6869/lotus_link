// Lotus Link design tokens. Brand: sage, lotus pink, cream (see project-files/logo/lotus-link/README.md).
import { Platform } from 'react-native';

export const colors = {
  bg: '#F7F2EA',
  surface: '#FFFFFF',
  surfaceAlt: '#FBF8F3',
  ink: '#1E2A22',
  inkSoft: '#4E5A52',
  muted: '#7D857F',
  line: '#ECE5D9',
  lineStrong: '#DCD3C4',
  primary: '#5F7155',
  primaryDark: '#46573E',
  primarySoft: '#E7EEE1',
  accent: '#B8665E',
  accentSoft: '#F9E5E1',
  pink: '#E8A39C',
  warn: '#8F5C00',
  warnSoft: '#FCEFD3',
  danger: '#B3261E',
  dangerSoft: '#FBE3E1',
  ok: '#2F6B3A',
  okSoft: '#E1F0E3',
  info: '#2F5A86',
  infoSoft: '#E3ECF6',
  white: '#FFFFFF',
};

export const fonts = {
  display: 'Marcellus_400Regular',
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
};

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const shadow = Platform.select({
  web: { boxShadow: '0 4px 16px rgba(30, 42, 34, 0.07)' } as object,
  default: {
    shadowColor: '#1E2A22',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
})!;

/** Soft colours for initials avatars, picked from the name. */
export const avatarTints = [
  ['#E7EEE1', '#46573E'],
  ['#F9E5E1', '#9A4F48'],
  ['#E3ECF6', '#2F5A86'],
  ['#FCEFD3', '#7A5200'],
  ['#EDE6F5', '#5B3F86'],
];
