// App-wide language state, mirroring web's LanguageContext.tsx pattern
// (localStorage there, SecureStore here) -- built 2026-12-22, closing
// part of the gap settings-screen.tsx's own header comment has flagged
// since 2026-12-15: "mobile's own UI chrome stays English-only for now
// ... a full i18n port is its own real pass, not attempted here."
//
// IMPORTANT: this does NOT duplicate or compete with the existing
// `language` field already on the real `/api/settings` record
// (settings-screen.tsx's own Settings interface, already read/written
// there via apiGet/apiPost before this file existed, and already read
// server-side by Iris/Insights/email generation). This context is that
// same one field, just also driving the app's own on-screen text now --
// one source of truth, two consumers. Settings-screen.tsx's own local
// `settings.language` state still exists for completeness of its local
// `Settings` type, but its language *picker* UI now calls this
// context's `setLanguage` (which persists to the backend itself) rather
// than the screen's own `update()` helper, so every other screen in the
// app re-renders in the new language immediately, not just after a
// reload.
//
// Persistence story, same dual-source pattern web's own
// LanguageContext/SettingsContext pairing uses: a SecureStore-cached
// value loads instantly on launch (no visible flash of English while
// the network call is in flight), then the real backend value from
// GET /api/settings overwrites it once that call resolves -- the
// backend is always the authoritative source once it has answered.

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import * as SecureStore from 'expo-secure-store';
import { apiGet, apiPost } from '../api/client';
import { getTranslation } from '../config/translations';

const LANGUAGE_CACHE_KEY = 'matilda_language';

export type Language = 'en' | 'es';
const VALID_LANGUAGES: Language[] = ['en', 'es'];

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  isLoading: boolean;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');
  const [isLoading, setIsLoading] = useState(true);
  // Guards against a slow, stale GET /api/settings response landing
  // AFTER the user has already picked a different language by hand --
  // same stale-closure-style race every other "load once, then let the
  // user override" piece of state in this app has to account for.
  const userPickedRef = useRef(false);

  useEffect(() => {
    SecureStore.getItemAsync(LANGUAGE_CACHE_KEY)
      .then((stored) => {
        if (stored && VALID_LANGUAGES.includes(stored as Language) && !userPickedRef.current) {
          setLanguageState(stored as Language);
        }
      })
      .catch(() => {
        // No cached preference yet, or storage unavailable -- the
        // English default stands until the real backend fetch below
        // (or the user's own pick) says otherwise.
      });

    apiGet<{ language?: string }>('/api/settings')
      .then((res) => {
        const real = res?.language;
        if (real && VALID_LANGUAGES.includes(real as Language) && !userPickedRef.current) {
          setLanguageState(real as Language);
          SecureStore.setItemAsync(LANGUAGE_CACHE_KEY, real).catch(() => {});
        }
      })
      .catch(() => {
        // Not signed in yet, or the network call failed -- the cached/
        // default value from above stands; settings-screen.tsx's own
        // fetch will get another chance to surface a real value.
      })
      .finally(() => setIsLoading(false));
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    userPickedRef.current = true;
    setLanguageState(lang);
    SecureStore.setItemAsync(LANGUAGE_CACHE_KEY, lang).catch(() => {});
    apiPost('/api/settings', { language: lang }).catch(() => {
      // Best-effort, same discipline as every other settings write in
      // this app (settings-screen.tsx's own `update()`) -- a failed
      // save just means the choice won't survive this one app restart
      // against the backend's own record, not a reason to revert the
      // on-screen language the user just picked.
    });
  }, []);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, isLoading }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

// Convenience wrapper most screens actually want: a `t(key, params?)`
// function already bound to the current language, same call shape as
// web's own per-file `const t = (key) => getTranslation(language,
// key)` convention, just centralized here instead of re-declared in
// every screen.
// Mirrors web's own utils/date.ts#localeForLanguage -- maps the
// in-app language code to the BCP-47 locale toLocaleDateString/
// toLocaleTimeString actually need (plain undefined would defer to
// the DEVICE's own OS locale instead of this app's own language
// setting, which is exactly the bug web's own CLAUDE.md documents
// having to fix across several screens -- avoid repeating it here).
export function localeForLanguage(language: Language): string {
  return language === 'es' ? 'es-ES' : 'en-US';
}

export function useTranslation(): { t: (key: string, params?: Record<string, string>) => string; language: Language } {
  const { language } = useLanguage();
  const t = useMemo(
    () => (key: string, params?: Record<string, string>) => getTranslation(language, key, params),
    [language]
  );
  return { t, language };
}
