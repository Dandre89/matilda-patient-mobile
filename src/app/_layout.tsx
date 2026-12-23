import { DarkTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { View, ActivityIndicator } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import MatildaDrawer from '@/navigation/MatildaDrawer';
import LoginScreen from '@/components/login-screen';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { WatchSyncProvider } from '@/context/WatchSyncContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider as MatildaThemeProvider, useAppTheme } from '@/context/ThemeContext';

SplashScreen.preventAutoHideAsync();

function Gate() {
  const { isAuthenticated, isLoading } = useAuth();
  const { colors } = useAppTheme();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return isAuthenticated ? <MatildaDrawer /> : <LoginScreen />;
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
  // AuthProvider sits OUTSIDE MatildaThemeProvider on purpose: changing
  // the text-size preference forces a full remount of everything
  // MatildaThemeProvider wraps (see that file's own comment for why) --
  // keeping AuthProvider above it means that remount never tears down
  // or re-checks the actual signed-in session, only the themed UI below
  // it.
  //
  // WatchSyncProvider (2026-12-17) sits in the same outer tier, for the
  // same reason -- its periodic auto-resync timer and BLE manager must
  // survive a text-size remount untouched, and it needs to read
  // AuthContext's isAuthenticated (so it never tries to auto-sync before
  // anyone's signed in), which means it has to be INSIDE AuthProvider,
  // not above it.
  return (
    <NavigationThemeProvider value={DarkTheme}>
      <AuthProvider>
        <WatchSyncProvider>
          <LanguageProvider>
            <MatildaThemeProvider>
              <AnimatedSplashOverlay />
              <Gate />
            </MatildaThemeProvider>
          </LanguageProvider>
        </WatchSyncProvider>
      </AuthProvider>
    </NavigationThemeProvider>
  );
}
