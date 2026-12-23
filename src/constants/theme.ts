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
    // Brightened AGAIN 2026-12-22 (Darren, live: "the white-ish text
    // globally in mobile should be brighter... other apps seem easier to
    // read with the same brightness setting"). The 2026-12-16 bump below
    // (to '#c7dae4') was a real improvement over the original '#9fb6c7'
    // but still read as dim against the dark navy background compared to
    // other apps -- this is the token virtually every description/
    // subtitle/secondary-label string in the app renders in, so it's the
    // single highest-impact value to move. Pushed meaningfully closer to
    // white while keeping a faint cool tint (not a literal '#ffffff') so
    // it still reads as visually secondary to the near-white `text`
    // token -- first pass, worth Darren confirming live since "brighter"
    // is ultimately a visual judgment call, not something computed from
    // a formula.
    //
    // Brightened 2026-12-16 (Darren, live, reading an Insights detail
    // card's body text + tip bullets): the old '#9fb6c7' read as too low-
    // contrast against the dark navy backgrounds it's used on everywhere
    // -- body copy, bullet lists, secondary labels across every screen,
    // since this is the one shared token every `colors.textSecondary`
    // usage inherits from. Not pushed all the way to white (per Darren's
    // explicit "not a triple-F hex") -- kept a light blue-gray tint so
    // it still reads as visually secondary to `text` ('#eef4f7'), just a
    // clearly brighter, easier-to-read one.
    textSecondary: '#e4f1f7',
    accent: '#00bcd4',
    accentDim: '#0097a7',
    cardBorder: 'rgba(0, 188, 212, 0.28)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

// 2026-12-16 -- full port of web's 6 named theme palettes
// (utils/theme.ts#THEMES), per Darren's explicit direction ("full
// 6-palette port... that's actually what web has," over a simpler
// System/Light/Dark reinterpretation). Web has NO light theme at all --
// every one of these is a dark palette with a different primary/
// secondary accent and background, picked explicitly in Settings, not
// tied to the device's system light/dark setting. `id`/`primary`/
// `secondary`/`background`/`text` are web's own literal hex values,
// copied verbatim from its `THEMES` table.
export interface NamedTheme {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  background: string;
  text: string;
}

export const THEMES: Record<string, NamedTheme> = {
  ocean: { id: 'ocean', name: 'Ocean', primary: '#00bcd4', secondary: '#0097a7', background: '#0d1b2a', text: '#ffffff' },
  midnight: { id: 'midnight', name: 'Midnight', primary: '#6366f1', secondary: '#4f46e5', background: '#0f172a', text: '#f1f5f9' },
  forest: { id: 'forest', name: 'Forest', primary: '#10b981', secondary: '#059669', background: '#0f2818', text: '#f0fdf4' },
  sunset: { id: 'sunset', name: 'Sunset', primary: '#f97316', secondary: '#ea580c', background: '#1f1109', text: '#fef3c7' },
  nord: { id: 'nord', name: 'Nord', primary: '#88c0d0', secondary: '#81a1c1', background: '#2e3440', text: '#eceff4' },
  dracula: { id: 'dracula', name: 'Dracula', primary: '#bd93f9', secondary: '#ff79c6', background: '#282a36', text: '#f8f8f2' },
};

export const DEFAULT_THEME_ID = 'ocean';

// web's index.css never varies --color-text-secondary or --color-border
// per theme -- applyTheme() only ever touches 4 custom properties
// (primary/secondary/background/text); text-secondary and card borders
// stay fixed across every one of the 6 palettes there too. Mirrored
// here: `textSecondary` is the one just-brightened global value (see
// Colors.dark's own comment), the same for all 6 themes, exactly
// matching web's real (if slightly surprising) behavior rather than
// inventing a nicer per-theme-coordinated value web doesn't actually
// have.
const GLOBAL_TEXT_SECONDARY = Colors.dark.textSecondary;

// Mixes `hex` toward white by `amount` (0-1) -- used only to derive
// backgroundElement/backgroundSelected for the 5 NEW palettes below.
// Ocean itself is NOT run through this -- it keeps today's exact,
// already-approved hand-tuned hex values verbatim, so switching this
// system on can never shift the one theme that's already been through
// many rounds of live visual tuning this session.
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

// `rgba(primary, 0.28)` -- Ocean's own current cardBorder
// ('rgba(0, 188, 212, 0.28)') IS exactly this formula applied to its
// own primary, confirmed by checking the literal bytes -- so this is a
// real, not approximate, derivation for every theme including Ocean.
function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface ThemePalette {
  text: string;
  background: string;
  backgroundElement: string;
  backgroundSelected: string;
  textSecondary: string;
  accent: string;
  accentDim: string;
  cardBorder: string;
}

export function resolveThemePalette(themeId: string): ThemePalette {
  const theme = THEMES[themeId] ?? THEMES[DEFAULT_THEME_ID];
  if (theme.id === 'ocean') {
    // Exact match, byte for byte, with today's already-approved look --
    // see Colors.dark above.
    return { ...Colors.dark };
  }
  return {
    text: theme.text,
    background: theme.background,
    backgroundElement: lighten(theme.background, 0.06),
    backgroundSelected: lighten(theme.background, 0.12),
    textSecondary: GLOBAL_TEXT_SECONDARY,
    accent: theme.primary,
    accentDim: theme.secondary,
    cardBorder: hexToRgba(theme.primary, 0.28),
  };
}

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

// Theme-aware version of the glow above, 2026-12-16 -- the hardcoded
// '#00bcd4' above is Ocean's own accent specifically, so once a
// non-Ocean palette is selected, a glowing control (the drawer's
// hamburger button, the featured Ask Iris button) should glow in THAT
// theme's own accent, not stay teal regardless. Pass the active
// `colors.accent` in; falls back to the same Ocean hex if omitted.
export function tealGlowFor(color: string = '#00bcd4'): object {
  return Platform.select({
    ios: {
      shadowColor: color,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.45,
      shadowRadius: 10,
    },
    android: { elevation: 6 },
    default: {},
  }) as object;
}
