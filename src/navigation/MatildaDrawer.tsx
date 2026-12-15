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

import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useColorScheme, ScrollView, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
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
  Sparkles,
} from 'lucide-react-native';
import DashboardScreen from '../app/index';
import AskIrisScreen from '../components/ask-iris-screen';
import ComingSoonScreen from '../components/coming-soon-screen';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

const Drawer = createDrawerNavigator();

const InsightsScreen = () => <ComingSoonScreen title="Insights" />;
const DocumentsScreen = () => <ComingSoonScreen title="My Documents" />;
const AccountScreen = () => <ComingSoonScreen title="Account Management" />;
const ProgressScreen = () => <ComingSoonScreen title="Daily Progress" />;
const ActivityLogScreen = () => <ComingSoonScreen title="Activity Log" />;
const SleepScreen = () => <ComingSoonScreen title="Sleep Tracking" />;
const BloodPressureScreen = () => <ComingSoonScreen title="Blood Pressure" />;
const FoodLogScreen = () => <ComingSoonScreen title="Food Log" />;
const ChartsScreen = () => <ComingSoonScreen title="Charts & Metrics" />;
const SettingsScreen = () => <ComingSoonScreen title="Settings" />;

const MENU_ITEMS = [
  { name: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard, component: DashboardScreen },
  { name: 'Insights', label: 'Insights', icon: Lightbulb, component: InsightsScreen, showBadge: true },
  { name: 'Documents', label: 'My Documents', icon: FileText, component: DocumentsScreen },
  { name: 'Account', label: 'Account', icon: UserCog, component: AccountScreen },
  { name: 'Progress', label: 'Daily Progress', icon: TrendingUp, component: ProgressScreen },
  { name: 'ActivityLog', label: 'Activity Log', icon: Activity, component: ActivityLogScreen },
  { name: 'Sleep', label: 'Sleep Tracking', icon: Moon, component: SleepScreen },
  { name: 'BloodPressure', label: 'Blood Pressure', icon: HeartPulse, component: BloodPressureScreen },
  { name: 'FoodLog', label: 'Food Log', icon: BellRing, component: FoodLogScreen },
  { name: 'Charts', label: 'Charts & Metrics', icon: LineChart, component: ChartsScreen },
  { name: 'Settings', label: 'Settings', icon: Settings, component: SettingsScreen },
];

interface InsightsUnread { success: boolean; data: number }

function CustomDrawerContent({ navigation, state }: any) {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const { signOut } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const activeRouteName = state.routeNames[state.index];

  useEffect(() => {
    apiGet<InsightsUnread>('/api/insights/unread-count')
      .then((res) => setUnreadCount(res?.data ?? 0))
      .catch(() => {});
  }, []);

  return (
    <View style={[styles.drawer, { backgroundColor: colors.background }]}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={[styles.brandRow, { borderBottomColor: colors.backgroundSelected }]}>
          <Image source={require('../assets/matilda-logo.png')} style={styles.brandLogo} resizeMode="contain" />
          <Text style={[styles.brandName, { color: colors.text }]}>MATILDA</Text>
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
          <Sparkles size={22} color={activeRouteName === 'AskIris' ? '#06161d' : colors.accent} />
          <Text style={[styles.featuredLabel, { color: activeRouteName === 'AskIris' ? '#06161d' : colors.text }]}>
            Ask Iris
          </Text>
        </Pressable>

        <ScrollView style={styles.navList} contentContainerStyle={{ paddingBottom: Spacing.two }}>
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRouteName === item.name;
            return (
              <Pressable
                key={item.name}
                style={[styles.navItem, isActive && { backgroundColor: colors.accent }]}
                onPress={() => navigation.navigate(item.name)}
              >
                <Icon size={18} color={isActive ? '#06161d' : colors.textSecondary} />
                <Text style={[styles.navLabel, { color: isActive ? '#06161d' : colors.text }]}>{item.label}</Text>
                {item.showBadge && unreadCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unreadCount}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.backgroundSelected }]}>
          <Pressable style={styles.navItem} onPress={signOut}>
            <LogOut size={18} color={colors.textSecondary} />
            <Text style={[styles.navLabel, { color: colors.text }]}>Log Out</Text>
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
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: scheme === 'dark',
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.backgroundSelected,
      notification: colors.accent,
    },
  };
}

export default function MatildaDrawer() {
  const navTheme = useMatildaNavTheme();
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  return (
    <NavigationContainer theme={navTheme}>
      <Drawer.Navigator
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.text },
          drawerStyle: { backgroundColor: colors.background },
        }}
      >
        {MENU_ITEMS.map((item) => (
          <Drawer.Screen key={item.name} name={item.name} component={item.component} options={{ title: item.label }} />
        ))}
        <Drawer.Screen name="AskIris" component={AskIrisScreen} options={{ title: 'Ask Iris' }} />
      </Drawer.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  drawer: { flex: 1 },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
  },
  brandLogo: { width: 40, height: 40 },
  brandName: { fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
  featuredButton: {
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
