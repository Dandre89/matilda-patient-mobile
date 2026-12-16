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
    // Teal-tinted card border, 2026-12-15 (Darren: "more pop... brighter
    // teal border on most of the cards"). Several cards had either no
    // border at all (account/charts -- CardShadow is shadow-only, no
    // border) or a border the same near-invisible shade as the card's
    // own background (Dashboard's old `backgroundSelected` borderColor),
    // so the card edge was effectively invisible either way.
    cardBorder: 'rgba(0, 151, 167, 0.28)',
  },
  dark: {
    text: '#eef4f7',
    // Corrected 2026-12-15 (graphics pass): background/accent were close
    // approximations, not the literal brand hex. The web app's own
    // index.css :root defaults (the base look before any Settings theme
    // override) are the real target -- confirmed exact:
    // --color-primary: #00bcd4, --color-secondary: #0097a7,
    // --color-background: #0d1b2a. Every accent-colored element across
    // the whole app inherits from this one token, so this single fix is
    // the highest-impact step toward "closely mirror the desktop."
    background: '#0d1b2a',
    backgroundElement: '#122a3d',
    backgroundSelected: '#1a3750',
    // Brightened 2026-12-16 (Darren, live, reading an Insights detail
    // card's body text + tip bullets): the old '#9fb6c7' read as too low-
    // contrast against the dark navy backgrounds it's used on everywhere
    // -- body copy, bullet lists, secondary labels across every screen,
    // since this is the one shared token every `colors.textSecondary`
    // usage inherits from. Not pushed all the way to white (per Darren's
    // explicit "not a triple-F hex") -- kept a light blue-gray tint so
    // it still reads as visually secondary to `text` ('#eef4f7'), just a
    // clearly brighter, easier-to-read one.
    textSecondary: '#c7dae4',
    accent: '#00bcd4',
    accentDim: '#0097a7',
    cardBorder: 'rgba(0, 188, 212, 0.28)',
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

/**
 * Real elevation for card-style elements, replacing React Native's
 * flat-by-default `borderWidth`-only look with something closer to the
 * web app's own `.metric-card`/`.account-card`-style depth (Dashboard.css:
 * `box-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.15)` + a soft border, on a
 * translucent/blurred background). React Native has no `backdrop-filter`
 * and iOS/Android render shadows through completely different APIs
 * (the shadow family of props, or elevation, not one `boxShadow` string), so this is the closest
 * honest equivalent rather than a literal port -- real shadow depth on
 * iOS, Android's own `elevation` (which draws its own shadow and ignores
 * the shadow* properties entirely) as the parity mechanism there.
 * Added 2026-12-15 in a graphics pass specifically asked to bring mobile
 * closer to web's visual depth -- previously every card across every
 * screen was a flat 1px border with no shadow at all.
 */
export const CardShadow = Platform.select({
  ios: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
  },
  android: { elevation: 5 },
  default: {},
}) as object;

// A stronger version for the single most prominent element on a screen
// (a "latest reading" hero card, the featured Ask Iris button) -- same
// spirit as web occasionally using a deeper shadow for one standout
// element rather than applying the same weight everywhere.
export const CardShadowStrong = Platform.select({
  ios: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 22,
  },
  android: { elevation: 9 },
  default: {},
}) as object;

// A soft teal glow, added 2026-12-16 (Darren: "is it possible we can
// also implement the glow effect with the very subtle teal glow we had
// all over the patient app" -- the Ocean theme's web app original
// styling, where several accent-colored controls carry a faint
// colored halo rather than a plain black drop shadow). Same honest
// platform split as CardShadow above: iOS gets a real colored glow
// (shadowColor set to the brand teal, shadowOffset zeroed so it
// spreads evenly on every side like a halo instead of reading as a
// directional drop shadow); Android's `elevation` draws its own
// fixed-gray shadow and ignores shadowColor entirely -- a true
// colored glow isn't achievable there without a different technique
// (a blurred background layer, not attempted here), so Android gets a
// modest elevation bump instead of a fabricated effect.
export const TealGlow = Platform.select({
  ios: {
    shadowColor: '#00bcd4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
  },
  android: { elevation: 6 },
  default: {},
}) as object;
