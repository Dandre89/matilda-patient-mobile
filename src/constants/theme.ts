/**
 * MATILDA's brand palette -- same dark navy/teal tokens used across the
 * patient web app (Ocean theme), clinician console, and admin console.
 * Kept in the same light/dark shape the Expo starter already used so
 * ThemeProvider/useColorScheme keep working unchanged.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0f2733',
    background: '#f3f7f9',
    backgroundElement: '#eaf2f5',
    backgroundSelected: '#d9e8ec',
    textSecondary: '#4f6b78',
    accent: '#0097a7',
    accentDim: '#0097a7',
  },
  dark: {
    text: '#eef4f7',
    background: '#0a1826',
    backgroundElement: '#122a3d',
    backgroundSelected: '#1a3750',
    textSecondary: '#9fb6c7',
    accent: '#22c7dc',
    accentDim: '#1a8fa0',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
