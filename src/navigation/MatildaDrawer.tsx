// Mobile port of the real web app's left Sidebar (front-end/src/
// components/Sidebar.tsx) -- same icon set (lucide), same item order,
// same featured "Ask Iris" treatment, same logout placement. A
// persistent left column doesn't fit a phone screen, so it becomes a
// slide-out drawer instead -- the one real "relocation" Darren said was
// expected; everything else (icons, labels, order, colors) is ported as
// closely as React Native allows.
//
// Only Dashboard is a real screen right now -- every other item routes
// to the shared ComingSoonScreen rather than dead-ending silently, so
// the nav itself feels complete even before every page behind it is
// built.

import React, { useEffect, useState, useRef } from 'react';
import { View, Pressable, StyleSheet, ScrollView, Image, Animated, Platform, Keyboard } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer, DarkTheme, createNavigationContainerRef, DrawerActions, useNavigation } from '@react-navigation/native';
import { createDrawerNavigator } from '@react-navigation/drawer';
import {
  LayoutDashboard,
  FileText,
  TrendingUp,
  BellRing,
  LineChart,
  UserCog,
  Settings,
  Moon,
  Activity,
  Lightbulb,
  LogOut,
  HeartPulse,
  Menu,
} from 'lucide-react-native';
import AskIrisFab from '../components/ask-iris-fab';
import AnimatedPressable from '../components/animated-pressable';
import CoachChatPanel from '../components/coach-chat-panel';
import DashboardScreen from '../app/index';
import AskIrisScreen from '../components/ask-iris-screen';
import InsightsScreen from '../components/insights-screen';
import FoodLogScreen from '../components/food-log-screen';
import ActivityLogScreen from '../components/activity-log-screen';
import BloodPressureScreen from '../components/blood-pressure-screen';
import DailyProgressScreen from '../components/daily-progress-screen';
import SettingsScreen from '../components/settings-screen';
import SleepScreen from '../components/sleep-screen';
import AccountScreen from '../components/account-screen';
import ChartsScreen from '../components/charts-screen';
import DocumentsScreen from '../components/documents-screen';
import ComingSoonScreen from '../components/coming-soon-screen';
import { useAuth } from '../context/AuthContext';
import { Spacing, CardShadowStrong, tealGlowFor } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useWatchSync } from '../context/WatchSyncContext';
import { useInsightsUnread } from '../context/InsightsUnreadContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from '../components/scaled-text';

const Drawer = createDrawerNavigator();

const MENU_ITEMS = [
  { name: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard, component: DashboardScreen },
  { name: 'Insights', label: 'Insights', icon: Lightbulb, component: InsightsScreen, showBadge: true },
  { name: 'Documents', label: 'My Documents', icon: FileText, component: DocumentsScreen },
  { name: 'Account', label: 'Account', icon: UserCog, component: AccountScreen },
  { name: 'Progress', label: 'Daily Progress', icon: TrendingUp, component: DailyProgressScreen },
  { name: 'ActivityLog', label: 'Activity Log', icon: Activity, component: ActivityLogScreen },
  { name: 'Sleep', label: 'Sleep Tracking', icon: Moon, component: SleepScreen },
  { name: 'BloodPressure', label: 'Blood Pressure', icon: HeartPulse, component: BloodPressureScreen },
  { name: 'FoodLog', label: 'Food Log', icon: BellRing, component: FoodLogScreen },
  { name: 'Charts', label: 'Charts & Metrics', icon: LineChart, component: ChartsScreen },
  { name: 'Settings', label: 'Settings', icon: Settings, component: SettingsScreen },
];

// Translation key per nav item's name -- MENU_ITEMS itself stays a
// plain module-level array (icons/components/showBadge never change
// with language), looked up at render time for both the drawer row
// label and the screen's own header title.
const NAV_KEYS: Record<string, string> = {
  Dashboard: 'navDashboard',
  Insights: 'navInsights',
  Documents: 'navDocuments',
  Account: 'navAccount',
  Progress: 'navProgress',
  ActivityLog: 'navActivityLog',
  Sleep: 'navSleep',
  BloodPressure: 'navBloodPressure',
  FoodLog: 'navFoodLog',
  Charts: 'navCharts',
  Settings: 'navSettings',
};

// Custom hamburger/menu button, added 2026-12-16 (Darren: "the icon for
// the drawer menu at the top left, I think looks a little small...
// collectively make any of the buttons in the app a little bit larger
// and give them a little bit more pop"). This app never customized
// React Navigation's Drawer header at all -- every screen was using the
// library's own DEFAULT hamburger button, which is deliberately
// minimal/unstyled since it's meant to be themed by the app. Same
// treatment as every other button fixed this pass: a real circular tap
// target (38px, bigger than the 34px close buttons since this is a
// permanent, always-visible primary nav control, not a dismiss action),
// a tinted background, and -- per Darren's explicit ask to bring back
// "the very subtle teal glow we had all over the patient app" -- a real
// TealGlow shadow (see theme.ts) rather than CardShadow's plain black
// one, since this is a persistent brand-colored control, not a card.
function HeaderMenuButton() {
  const navigation = useNavigation();
  const { colors } = useAppTheme();
  return (
    <AnimatedPressable
      onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())}
      scaleTo={0.9}
      hitSlop={6}
      style={[
        styles.headerMenuButton,
        tealGlowFor(colors.accent),
        // Darren, live: "the bottom portion of the drawer menu icon is
        // resting right up against the bottom of the header... seems to
        // touch things when scrolling." Two real causes, both fixed
        // here: (1) the header's default vertical centering left no
        // headroom below the button for TealGlow's own shadow (radius
        // 10, zero offset -- it bleeds evenly in every direction) to
        // clear the header's bottom edge before scrolled content
        // starts, so the glow visually overlapped the page underneath;
        // (2) nothing was nudging the button up at all. marginBottom >
        // marginTop within the header's centered flex row shifts the
        // whole button upward, giving the glow real clearance.
        // Darren, live: "the horizontal slats for the drawer menu
        // icon seem like they're a little too dark... should be
        // brighter, maybe like the Matilda logo or the Iris icon."
        // The icon color was already the theme's full-brightness
        // accent cyan (colors.accent, #00bcd4) -- the real gap was
        // visual WEIGHT, not hue: a thin 2.4-stroke outline icon at
        // 22-24px inside a barely-tinted 12%-opacity badge reads as
        // muted next to the logo/Iris icons, which are solid, densely
        // saturated raster badges. Bumped the badge's background tint
        // from 12% to 30% opacity (a real, visibly brighter circle,
        // not just a hint of color) and the stroke from 2.4 to 3 for
        // more visual mass -- same hue, meaningfully more presence.
        { backgroundColor: `${colors.accent}4d`, marginLeft: Spacing.two, marginTop: 2, marginBottom: 8 },
      ]}
    >
      {/* Darren, live, second pass: "try making the slats completely
          white instead of the teal color. I just need it to be a
          little bit more there." Brightening the badge tint alone
          (12% -> 30%) kept the lines themselves teal -- switching
          the icon color itself to white against that teal-tinted
          circle is the real contrast jump he's after. */}
      <Menu size={24} color="#ffffff" strokeWidth={3} />
    </AnimatedPressable>
  );
}

function CustomDrawerContent({ navigation, state }: any) {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const { signOut } = useAuth();
  // 2026-12-29, Darren's live report: this badge never updated until a
  // full logout/login. Root cause: this was its own private useState,
  // fetched once on this component's one-time mount and never refetched
  // or told about insights-screen.tsx marking cards read elsewhere -- see
  // InsightsUnreadContext.tsx's header comment for the full writeup. Now
  // a single shared value, refreshed/decremented from both places.
  const { unreadCount } = useInsightsUnread();
  const activeRouteName = state.routeNames[state.index];
  // 2026-12-27, Darren's screenshot: a "giant gap" at the top of the
  // open drawer panel specifically while a sync was in progress (the
  // "Syncing R50Pro..." banner showing). Same root cause as the header's
  // own anyWatchBannerShowing fix above, just never applied here: this
  // panel's SafeAreaView unconditionally reserves the full top safe-area
  // inset on every open, with no idea that WatchSyncBanner (a sibling
  // rendered ABOVE the whole MatildaDrawer tree in _layout.tsx) already
  // clears the notch for the entire app whenever it's showing. With the
  // banner up, that's the exact same inset reserved twice in a row --
  // the banner's own padding, then this SafeAreaView's -- stacking into
  // the large blank strip Darren saw. Fixed the same way the header
  // fixed it: skip the 'top' edge here too whenever a banner is already
  // doing that job, via the same shared useWatchSync() flag.
  const { showSyncBanner, pairedDeviceId } = useWatchSync();
  const anyWatchBannerShowing = showSyncBanner || !pairedDeviceId;

  return (
    <View style={[styles.drawer, { backgroundColor: colors.background }]}>
      <SafeAreaView
        style={{ flex: 1 }}
        edges={anyWatchBannerShowing ? ['right', 'bottom', 'left'] : ['top', 'right', 'bottom', 'left']}
      >
        <View style={[styles.brandRow, { borderBottomColor: colors.backgroundSelected }]}>
          <Image source={require('../assets/matilda-logo.png')} style={styles.brandLogo} resizeMode="contain" />
          <View style={styles.brandText}>
            <Text style={[styles.brandName, { color: colors.text }]}>MATILDA</Text>
            <Text style={[styles.brandModule, { color: colors.accent }]}>{t('navBrandTagline')}</Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.featuredButton,
            {
              backgroundColor: activeRouteName === 'AskIris' ? colors.accent : 'rgba(34, 199, 220, 0.14)',
              borderColor: activeRouteName === 'AskIris' ? 'transparent' : 'rgba(34, 199, 220, 0.4)',
            },
          ]}
          onPress={() => navigation.navigate('AskIris')}
        >
          <Image
            source={require('../assets/iris-icon.png')}
            style={[styles.featuredIcon, { borderColor: activeRouteName === 'AskIris' ? '#06161d' : colors.accent }]}
            resizeMode="cover"
          />
          <Text style={[styles.featuredLabel, { color: activeRouteName === 'AskIris' ? '#06161d' : colors.text }]}>
            {t('navAskIris')}
          </Text>
        </Pressable>

        <ScrollView showsVerticalScrollIndicator={false} style={styles.navList} contentContainerStyle={{ paddingBottom: Spacing.two }}>
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRouteName === item.name;
            return (
              <AnimatedPressable
                key={item.name}
                scaleTo={0.97}
                style={[styles.navItem, isActive && { backgroundColor: colors.accent }]}
                onPress={() => navigation.navigate(item.name)}
              >
                <Icon size={20} color={isActive ? '#06161d' : colors.textSecondary} />
                <Text style={[styles.navLabel, { color: isActive ? '#06161d' : colors.text }]}>{t(NAV_KEYS[item.name])}</Text>
                {item.showBadge && unreadCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unreadCount}</Text>
                  </View>
                )}
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.backgroundSelected }]}>
          <Pressable style={styles.navItem} onPress={signOut}>
            <LogOut size={20} color={colors.textSecondary} />
            <Text style={[styles.navLabel, { color: colors.text }]}>{t('navLogOut')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

// Recolors the entire React Navigation tree (header bar, title text,
// drawer background/border) to MATILDA's own theme instead of React
// Navigation's default blue -- it has no idea about this app's brand
// otherwise, which is what showed up as a plain blue header.
function useMatildaNavTheme() {
  const { colors } = useAppTheme();
  return {
    ...DarkTheme,
    dark: true,
    colors: {
      ...DarkTheme.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.backgroundSelected,
      notification: colors.accent,
    },
  };
}

// Module-scope ref, per React Navigation's own documented pattern for
// navigating from outside any screen component ("navigation without
// the navigation prop") -- this is what lets the floating Ask Iris
// button (rendered as a sibling of the Navigator, not one of its
// screens) call .navigate() and read the current route name.
// Exported so components mounted OUTSIDE this navigator (WatchSyncBanner,
// rendered as a sibling above MatildaDrawer in _layout.tsx) can still
// navigate -- useNavigation() only works for components actually inside
// a NavigationContainer.
export const navigationRef = createNavigationContainerRef<any>();

export default function MatildaDrawer() {
  const navTheme = useMatildaNavTheme();
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // 2026-12-16, Darren's live follow-up (after the earlier marginTop/
  // marginBottom nudge on HeaderMenuButton itself): still too close to
  // the divider below the header. Real limit of that earlier fix:
  // React Navigation's default header is a FIXED-height box (44pt
  // content height on iOS, 56dp on Android, plus the safe-area inset on
  // top) -- headerLeft/headerRight are vertically centered and clipped
  // within that box, so a margin only repositions the icon inside the
  // same fixed space, it can't add real additional room around it.
  // Explicitly taller headerStyle.height is the only way to add real
  // breathing room (both above and below the icon, since it's still
  // centered within the new, bigger box) rather than just shifting it
  // around inside the same cramped one.
  //
  // 2026-12-23: WatchSyncBanner (Darren's "show a global not-synced
  // message") renders as a sibling ABOVE this whole navigator, with its
  // own top-safe-area padding -- so whenever it's showing, the notch is
  // already cleared before this header ever renders, and adding
  // insets.top here too would double that gap (banner's own notch
  // padding, then this header reserving another full insets.top-sized
  // blank strip on top of its own content, for no reason). showSyncBanner
  // is the one shared computation both components read, so they can
  // never disagree about whether that's the case.
  // 2026-12-24: WatchSyncBanner also renders a (fainter) "no watch
  // paired" reminder whenever pairedDeviceId is null, in addition to the
  // original stale/syncing case showSyncBanner already covers -- either
  // one means something is already sitting above this header clearing
  // the notch, so the header still shouldn't double that gap.
  const { showSyncBanner, pairedDeviceId } = useWatchSync();
  const anyWatchBannerShowing = showSyncBanner || !pairedDeviceId;
  const headerHeight = (anyWatchBannerShowing ? 0 : insets.top) + (Platform.OS === 'ios' ? 44 : 56) + 16;
  const [currentRouteName, setCurrentRouteName] = useState<string | undefined>(undefined);
  // Tapping the FAB now opens a compact floating chat popup right here,
  // matching web's own AskIrisFab.tsx -- not a navigation, so it works
  // from any screen without losing your place. Added 2026-12-15,
  // closing the scope cut flagged when the FAB first shipped tonight.
  const [popupOpen, setPopupOpen] = useState(false);
  // Softens the popup's entrance -- previously a hard conditional mount
  // with zero animation, which Darren flagged as appearing "aggressively"
  // right after Voice Chat finishes authenticating/listening. Fades in +
  // slides up from 24px below over 240ms whenever popupOpen flips true.
  // Exit stays instant (no fade-out) -- the existing hard-unmount on
  // navigation is what actually tears down an in-flight Voice Chat
  // session (see the effect below), and animating that away risks a
  // half-torn-down state if someone navigates mid-fade.
  const popupAnim = useRef(new Animated.Value(0)).current;

  // CORRECTED 2026-12-28 (Darren: the keyboard was "covering the text
  // entry field when expanded again" -- this card's own text input was
  // disappearing under the keyboard once more, after already being fixed
  // once on 2026-12-21). Real cause: `KeyboardAvoidingView`'s automatic
  // "padding" behavior measures its own view's position via
  // `measureInWindow` to work out how much padding to add -- and this
  // card sits inside an `Animated.View` immediately below it (popupCard)
  // that is ALSO independently animating its own `transform:
  // [{translateY}]` for the entrance slide-in. That's exactly the kind of
  // setup `KeyboardAvoidingView` measures unreliably: a transform-
  // animated child under a position:absolute parent with no stable
  // top/height of its own. This is the same root cause (and the same
  // real fix) this app's own Food Log modal needed on web/mobile parity
  // work before -- stop relying on KeyboardAvoidingView's automatic
  // measurement entirely, and drive the lift directly off real
  // `Keyboard` events instead.
  //
  // `keyboardLift` is a second, independent Animated.Value applied as a
  // `transform: translateY` on the OUTER wrapper (replacing
  // KeyboardAvoidingView), separate from `popupAnim`'s own transform on
  // the INNER card -- two nested Animated.Views can each carry their own
  // transform with no conflict, so the entrance slide-in and the
  // keyboard-avoidance lift stay fully independent. Uses the real
  // keyboard event's own reported height/duration (not a guessed
  // constant), same discipline as the Food Log modal fix.
  const keyboardLift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined; // Android already resizes via windowSoftInputMode, same as every other screen in this app
    const show = Keyboard.addListener('keyboardWillShow', (e) => {
      Animated.timing(keyboardLift, {
        toValue: -(e.endCoordinates?.height ?? 0),
        duration: e.duration || 250,
        useNativeDriver: true,
      }).start();
    });
    const hide = Keyboard.addListener('keyboardWillHide', (e) => {
      Animated.timing(keyboardLift, {
        toValue: 0,
        duration: e.duration || 250,
        useNativeDriver: true,
      }).start();
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboardLift]);

  const trackRoute = () => setCurrentRouteName(navigationRef.getCurrentRoute()?.name);

  // Hard-kill the popup on ANY navigation, same as web's own
  // AskIrisFab.tsx unmount-on-navigate effect -- unmounting
  // CoachChatPanel is what actually stops an in-flight Voice Chat
  // conversation (its own hook tears itself down on unmount).
  useEffect(() => {
    setPopupOpen(false);
  }, [currentRouteName]);

  useEffect(() => {
    if (popupOpen) {
      popupAnim.setValue(0);
      Animated.timing(popupAnim, { toValue: 1, duration: 240, useNativeDriver: true }).start();
    }
  }, [popupOpen, popupAnim]);

  return (
    <View style={{ flex: 1 }}>
      <NavigationContainer ref={navigationRef} theme={navTheme} onReady={trackRoute} onStateChange={trackRoute}>
        <Drawer.Navigator
          drawerContent={(props) => <CustomDrawerContent {...props} />}
          screenOptions={{
            headerShown: true,
            headerStyle: { backgroundColor: colors.background, height: headerHeight },
            // 2026-12-24, Darren's screenshot: the hamburger icon overlapped
            // the content below it whenever the banner was showing. Real
            // cause -- React Navigation's header reserves its OWN internal
            // top-safe-area padding (headerStatusBarHeight) independently of
            // headerStyle.height, and it defaults to the real insets.top
            // regardless of what we pass there. headerHeight above correctly
            // zeroes out ITS OWN reservation when a banner already cleared
            // the notch, but without also overriding this, the header still
            // tried to push headerLeft down by the full real insets.top
            // inside a box we'd deliberately shortened to not need it --
            // the icon had nowhere to go but spill past the header's own
            // (too-short-for-that-padding) bottom edge, into the screen
            // content underneath. Mirroring the same anyWatchBannerShowing
            // condition here is what keeps the two in agreement.
            headerStatusBarHeight: anyWatchBannerShowing ? 0 : insets.top,
            headerTintColor: colors.text,
            headerTitleStyle: { color: colors.text },
            drawerStyle: { backgroundColor: colors.background },
            headerLeft: () => <HeaderMenuButton />,
          }}
        >
          {MENU_ITEMS.map((item) => (
            <Drawer.Screen key={item.name} name={item.name} component={item.component} options={{ title: t(NAV_KEYS[item.name]) }} />
          ))}
          <Drawer.Screen name="AskIris" component={AskIrisScreen} options={{ title: t('navAskIris') }} />
        </Drawer.Navigator>
      </NavigationContainer>

      {popupOpen && (
        // Anchored to the bottom of the screen rather than to wherever
        // the (now-draggable) FAB currently sits -- tracking the FAB's
        // live dragged position would mean reading its Animated value
        // continuously just to place this card, real added complexity
        // for little benefit; a fixed bottom sheet is also a more
        // familiar mobile pattern than a small bubble anchored to a
        // button that might be anywhere on screen.
        // CORRECTED 2026-12-28 -- was wrapped in KeyboardAvoidingView
        // (2026-12-21 fix), but its automatic measurement proved
        // unreliable on this card specifically (see keyboardLift's own
        // comment above, where this card is built). Now a plain
        // Animated.View driven by that real-keyboard-event-backed value
        // instead -- same intent (lift the whole card above the keyboard,
        // not squeeze its fixed-height/overflow:hidden internals), just a
        // deterministic mechanism instead of RN's own layout guesswork.
        <Animated.View
          style={[styles.popupWrap, { bottom: 24, transform: [{ translateY: keyboardLift }] }]}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[
              styles.popupCard,
              { backgroundColor: colors.background, borderColor: colors.cardBorder },
              {
                opacity: popupAnim,
                transform: [{ translateY: popupAnim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
              },
            ]}
          >
            <CoachChatPanel compact navigation={navigationRef} onClose={() => setPopupOpen(false)} />
          </Animated.View>
        </Animated.View>
      )}

      <AskIrisFab
        visible={currentRouteName !== undefined && currentRouteName !== 'AskIris'}
        onPress={() => setPopupOpen((v) => !v)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  headerMenuButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  popupWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  popupCard: {
    width: '100%',
    maxWidth: 420,
    height: 440,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 12,
  },
  drawer: { flex: 1 },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
  },
  // Bumped from 40 (2026-12-21, Darren: biggest icon in any UI it's
  // in -- clears the Ask Iris floating button, 58px).
  brandLogo: { width: 64, height: 64 },
  brandText: { flexDirection: 'column' },
  brandName: { fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
  // Module tag under the wordmark -- "T2D" for Type 2 Diabetes, this
  // app's first module. 2026-12-21, Darren: standard format going
  // forward for future ailment-specific modules. Right-aligned flush
  // with "MATILDA"'s right edge -- brandText has no alignItems
  // override, so both lines already share the wider one's width.
  brandModule: { textAlign: 'right', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  featuredButton: {
    ...CardShadowStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: Spacing.two,
    marginTop: Spacing.two,
    marginBottom: 4,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: 12,
    borderWidth: 1,
  },
  featuredLabel: { fontSize: 15, fontWeight: '700' },
  featuredIcon: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5 },
  navList: { flex: 1, paddingHorizontal: Spacing.two, paddingTop: Spacing.two },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 11,
    borderRadius: 8,
    marginVertical: 1,
  },
  navLabel: { fontSize: 14, fontWeight: '500', flex: 1 },
  badge: {
    backgroundColor: '#ff4444',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 20,
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  footer: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderTopWidth: 1,
  },
});
