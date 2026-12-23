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
