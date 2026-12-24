import { useCallback, useEffect, useRef } from 'react';
import { DarkTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as ScreenCapture from 'expo-screen-capture';
import { View, ActivityIndicator, AppState, AppStateStatus } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import MatildaDrawer from '@/navigation/MatildaDrawer';
import LoginScreen from '@/components/login-screen';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { WatchSyncProvider } from '@/context/WatchSyncContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider as MatildaThemeProvider, useAppTheme } from '@/context/ThemeContext';

SplashScreen.preventAutoHideAsync();

// HIPAA re-audit, 2026-12-23: mobile had no session idle-timeout at all
// -- a signed-in session stayed valid indefinitely regardless of how
// long the app sat untouched. 15 minutes is a standard, commonly-cited
// healthcare-app idle window; tune here if Darren wants it different.
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
// A foreground poll catches "app open and visible but untouched" (the
// case AppState's own 'active'/'background' transitions never fire
// for). 30s is frequent enough that a timeout never overshoots by more
// than that, without being wasteful.
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;

function Gate() {
  const { isAuthenticated, isLoading, signOut } = useAuth();
  const { colors } = useAppTheme();
  const lastActivityRef = useRef(Date.now());

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    // Starts the clock fresh the moment a real session begins (covers
    // both a just-completed sign-in and this component's own first
    // mount against an already-valid session from a prior launch).
    markActivity();

    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        signOut();
      }
    };

    const interval = setInterval(checkIdle, IDLE_CHECK_INTERVAL_MS);
    // JS timers are not reliable while the app is backgrounded (same
    // reasoning WatchSyncContext's own comments document for its
    // 5-minute auto-resync) -- this is the real, trustworthy check for
    // "how long was the app actually in the background," since the
    // interval above can't be counted on to have kept firing the whole
    // time. Checking on 'active' (not resetting on 'background') is the
    // whole point: time spent away counts toward the timeout, it
    // doesn't get forgiven just by backgrounding the app.
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') checkIdle();
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [isAuthenticated, signOut, markActivity]);

  // HIPAA re-audit, 2026-12-23: closes the remaining real gap the
  // existing native App-Switcher privacy screen (plugins/
  // withPrivacyScreen.js) doesn't cover -- that one only blanks the
  // content when the scene resigns active (backgrounding, screen
  // mirroring); it never fires for an in-foreground screenshot-button
  // press, since taking a screenshot doesn't resign the scene at all.
  // preventScreenCaptureAsync() is the real, separate mechanism for
  // that: blocks the literal screenshot button on iOS 13+ and both
  // screenshots and recording on Android (via FLAG_SECURE, which also
  // blanks the Android app-switcher thumbnail as a side effect -- a
  // smaller overlap with the iOS-only native plugin above, not a
  // conflict). Gated on isAuthenticated/mirrors the idle-timeout effect
  // above -- re-allowed the instant the session ends, never blocking
  // capture of the login screen itself.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    return () => {
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    };
  }, [isAuthenticated]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  // onTouchStart is a bubbling handler (not a responder-capture one), so
  // it observes every touch anywhere in the subtree without intercepting
  // or interfering with normal button/scroll/gesture handling beneath it
  // -- the standard lightweight "any activity at all" detector for React
  // Native, no new native dependency needed.
  return (
    <View style={{ flex: 1 }} onTouchStart={markActivity}>
      <MatildaDrawer />
    </View>
  );
}

export default function TabLayout() {
  // 2026-12-16: the app's own color theme no longer follows the
  // device's system light/dark setting -- it's one of 6 named dark
  // palettes the person picks explicitly in Settings (MatildaThemeProvider
  // below), matching web exactly (web has no light theme at all). The
  // navigation library's own chrome theme (NavigationThemeProvider, a
  // separate concept from our own app content colors) is pinned to
  // DarkTheme for the same reason -- there's no "light" app state to
  // switch it to anymore.
  //
  // 2026-12-23 update: MatildaThemeProvider no longer forces a remount of
  // its subtree on a text-size change at all (see ThemeContext.tsx's own
  // comment -- that remount was unnecessary and was the real cause of a
  // text-size change resetting the drawer navigator back to Dashboard).
  // AuthProvider/WatchSyncProvider/AnimatedSplashOverlay are left in this
  // same outer tier regardless, below -- there's no correctness reason to
  // move them back inside MatildaThemeProvider now that the remount is
  // gone, and keeping them here is still the simpler, safer structure
  // (none of them need to re-render on a theme/text-size change anyway).
  return (
    <NavigationThemeProvider value={DarkTheme}>
      <AuthProvider>
        <AnimatedSplashOverlay />
        <WatchSyncProvider>
          <LanguageProvider>
            <MatildaThemeProvider>
              <Gate />
            </MatildaThemeProvider>
          </LanguageProvider>
        </WatchSyncProvider>
      </AuthProvider>
    </NavigationThemeProvider>
  );
}
