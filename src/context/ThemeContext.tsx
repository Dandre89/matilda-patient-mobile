// App-wide theme + text-size state -- full port of web's 6 named
// palette system AND its text-size control (Settings -> Appearance /
// Display Settings, same as web's own Settings page), per Darren's
// explicit direction (2026-12-16): "full 6-palette port... that's
// actually what web has." Replaces every real screen's own
// `useColorScheme() + Colors[scheme]` pair -- web has no light theme
// and no device-driven light/dark concept at all, so once a named
// theme is picked here, it's picked regardless of the phone's own
// system appearance setting, matching web's real behavior exactly.
//
// `fontScale` mirrors web's TEXT_ZOOM percentages exactly (small 90%,
// medium 100%, large 115%) -- see `components/scaled-text.tsx` for how
// it actually reaches every screen's text with no per-screen rewrite.
//
// 2026-12-23 fix: this used to wrap `children` in a `<View key={textSize}>`
// to force a full remount of everything below this provider on every
// text-size change, on the theory that this was "the only reliable way"
// to get an already-mounted Text to pick up a new scale. That reasoning
// turned out to be wrong, and the remount was actively harmful: `Gate`
// (and the whole MatildaDrawer navigator inside it) sits below this
// provider in _layout.tsx, so remounting on every text-size change reset
// the navigator back to its default route -- exactly Darren's live
// report ("moving the text size switcher immediately goes to the
// dashboard"). The remount was never actually needed:
// `scaled-text.tsx`'s own `Text` component already calls `useAppTheme()`
// directly and reads `fontScale` on every render, so it's a normal React
// context consumer -- the Provider's value object is recreated on every
// render (see the JSX below), which already makes every mounted `Text`
// instance re-render and re-scale the instant `fontScale` changes, with
// no remount of anything required. Removed the `key`/wrapping `View`
// entirely; `children` renders directly now.
//
// Both preferences persisted via SecureStore (same module already
// linked for auth tokens and the Keep Listening preference) rather than
// a new storage dependency.

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_THEME_ID, THEMES, resolveThemePalette, tealGlowFor, type ThemePalette } from '../constants/theme';

const THEME_ID_KEY = 'matilda_theme_id';
const TEXT_SIZE_KEY = 'matilda_text_size';

export type TextSize = 'small' | 'medium' | 'large';
const TEXT_SCALE: Record<TextSize, number> = { small: 0.9, medium: 1, large: 1.15 };

interface ThemeContextValue {
  themeId: string;
  setThemeId: (id: string) => void;
  colors: ThemePalette;
  tealGlow: object;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
  fontScale: number;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState(DEFAULT_THEME_ID);
  const [textSize, setTextSizeState] = useState<TextSize>('medium');

  useEffect(() => {
    SecureStore.getItemAsync(THEME_ID_KEY)
      .then((stored) => {
        if (stored && THEMES[stored]) setThemeIdState(stored);
      })
      .catch(() => {
        // No saved preference yet, or storage unavailable -- the
        // Ocean default stands, same as a fresh install.
      });
    SecureStore.getItemAsync(TEXT_SIZE_KEY)
      .then((stored) => {
        if (stored === 'small' || stored === 'medium' || stored === 'large') setTextSizeState(stored);
      })
      .catch(() => {
        // No saved preference yet -- the medium default stands.
      });
  }, []);

  const setThemeId = useCallback((id: string) => {
    if (!THEMES[id]) return;
    setThemeIdState(id);
    SecureStore.setItemAsync(THEME_ID_KEY, id).catch(() => {
      // Best-effort -- a failed save just means the choice won't
      // survive this one app restart, not a reason to block the pick.
    });
  }, []);

  const setTextSize = useCallback((size: TextSize) => {
    setTextSizeState(size);
    SecureStore.setItemAsync(TEXT_SIZE_KEY, size).catch(() => {
      // Best-effort, same reasoning as setThemeId above.
    });
  }, []);

  const colors = useMemo(() => resolveThemePalette(themeId), [themeId]);
  const tealGlow = useMemo(() => tealGlowFor(colors.accent), [colors.accent]);
  const fontScale = TEXT_SCALE[textSize];

  return (
    <ThemeContext.Provider value={{ themeId, setThemeId, colors, tealGlow, textSize, setTextSize, fontScale }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useAppTheme must be used within ThemeProvider');
  return ctx;
}
