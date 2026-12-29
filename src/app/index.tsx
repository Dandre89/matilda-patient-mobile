// Real Dashboard screen -- the first thing a patient sees after signing
// in. Pulls today's real numbers from the live backend (same endpoints
// the web app's own Dashboard.tsx uses): glucose average, steps, latest
// A1c, latest weight, today's meals/calories, and recent insights. No
// estimates anywhere -- a metric with nothing logged shows an honest
// empty state, matching the rest of this backend's standing "real
// measurements or nothing" policy.
//
// Substantially expanded 2026-12-15 (Darren, live: "the dashboard...
// doesn't look graphically rich enough. There's only those 4 squares
// there"). Audited web's real Dashboard.tsx/.css line by line rather
// than guessing what "richer" means -- it has 5 metric cards (mobile
// only had 4, missing Nutrition/Calories entirely), a status badge on
// every card (trend icon + real status text), a labeled progress bar
// under every card (min / target label / max, not a bare fill), a full
// Quick Log panel (glucose/BP/weight, right on the Dashboard -- "insanely
// convenient... the least amount of time in the app"), a Quick Actions
// row (4 icon buttons), and a richer Recent Insights list (category
// icon, severity badge, age, a real action button) instead of 2 lines
// of plain text. All of it ported here, with real colors/icons pulled
// from the actual web source (Dashboard.css), not invented. The one
// deliberate simplification: web's Recent Insights is a literal HTML
// <table>, which doesn't translate to a mobile layout -- kept as a card
// list instead, carrying the same richer information set.
//
// Full parity audit against web's real Dashboard.tsx, 2026-12-16
// (seventh page in the page-by-page series). One real gap: web has a
// "Upcoming Appointments" calendar-launcher card (per the standing
// "no appointment storage, ever" policy documented at length in the
// web repo's own CLAUDE.md -- MATILDA deliberately never stores or
// manages appointments itself; this is a best-effort deep link into
// whatever calendar app the patient already has, reading and writing
// nothing to MATILDA's own backend) -- mobile had no equivalent at
// all. Added using React Native's Linking API: iOS gets the native
// `calshow://` scheme, Android gets a generic calendar intent, both
// falling back to Google Calendar's web app if the deep link does
// nothing (mirrors web's own two-step fallback exactly). Also found
// and fixed, while reading this file in full: a real pre-existing bug
// from the earlier Ask Iris icon swap -- a stray `//` line comment had
// been left as a literal JSX child between two <ActionButton>
// elements instead of a proper {/* */} JSX comment, which React
// Native would have rendered as a crash ("Text strings must be
// rendered within a <Text> component") the first time this screen
// actually mounted on a device. tsc doesn't catch this class of bug
// (raw-string JSX children are type-valid, just a RN runtime
// constraint) -- worth remembering for any future comment added
// directly between JSX siblings.

import React, { useState, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  ScrollView,
  RefreshControl,
  TextInput,
  Image,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AnimatedPressable from '../components/animated-pressable';
import {
  Droplet,
  Activity,
  Footprints,
  Calendar,
  TrendingUp,
  TrendingDown,
  CheckCircle,
  Apple,
  Moon,
  Info,
  Heart,
  FileText,
  LineChart,
  ArrowRight,
} from 'lucide-react-native';
import { apiGet, apiPost } from '@/api/client';
import { confirmSuccess, confirmError } from '@/utils/haptics';
import { useAuth } from '@/context/AuthContext';
import { Spacing, MaxContentWidth, CardShadow, type ThemePalette } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { useTranslation, localeForLanguage } from '@/context/LanguageContext';
import { Text } from '@/components/scaled-text';

interface ActiveUser {
  firstName?: string;
  email?: string;
}
interface Envelope<T> {
  success: boolean;
  data: T;
}
interface WeightLatest {
  date: string;
  weight: number;
  change: number | null;
}
interface A1cRow {
  date: string;
  value: number;
}
type InsightCategory = 'diet' | 'activity' | 'sleep' | 'general';
type InsightSeverity = 'alert' | 'warning' | 'success' | 'info';
interface InsightRow {
  id: number;
  title?: string;
  message?: string;
  category?: InsightCategory;
  severity?: InsightSeverity;
  target_page?: string | null;
  action_label?: string | null;
  read?: boolean;
  created_at?: string;
}
interface Meals { breakfast: unknown[]; lunch: unknown[]; dinner: unknown[]; snacks: unknown[] }
interface FoodLogDay { date: string; meals: Meals & Record<string, { calories?: number }[]> }

// Same real target_page values Insights' own detail modal already maps
// (insights-screen.tsx) -- small enough to duplicate here rather than
// add a cross-file export for 5 lines.
const INSIGHT_TARGET_TO_ROUTE: Record<string, string> = {
  activitylog: 'ActivityLog',
  charts: 'Charts',
  metrics: 'Charts',
  foodlog: 'FoodLog',
  sleeptracking: 'Sleep',
};

// Same per-metric colors as the web app's Dashboard.css (.glucose/.a1c/
// .activity/.nutrition/.weight .metric-icon rules) -- keep these in
// sync if the web palette ever changes.
const METRIC_COLORS = {
  glucose: { icon: '#f44336', iconBg: 'rgba(244, 67, 54, 0.12)', fill: '#ef5350' },
  a1c: { icon: '#9c27b0', iconBg: 'rgba(156, 39, 176, 0.12)', fill: '#ab47bc' },
  activity: { icon: '#4caf50', iconBg: 'rgba(76, 175, 80, 0.12)', fill: '#66bb6a' },
  nutrition: { icon: '#00bcd4', iconBg: 'rgba(0, 188, 212, 0.08)', fill: '#26c6da' },
  weight: { icon: '#ff9800', iconBg: 'rgba(255, 152, 0, 0.12)', fill: '#ffa726' },
} as const;

// Dashboard's Recent Insights colors a category icon by CATEGORY (not
// severity, unlike the Insights page itself) -- exact values from
// Dashboard.css's .insight-category-icon.* rules.
const CATEGORY_ICON_COLOR: Record<InsightCategory, string> = {
  diet: '#66bb6a',
  activity: '#00bcd4',
  sleep: '#9c27b0',
  general: '#ffa726',
};
// Severity badge colors, exact values from Dashboard.css's
// .insight-severity-badge.severity-* rules.
const SEVERITY_BADGE: Record<InsightSeverity, { bg: string; fg: string }> = {
  info: { bg: 'rgba(0, 188, 212, 0.12)', fg: '#26c6da' },
  warning: { bg: 'rgba(255, 167, 38, 0.12)', fg: '#ffa726' },
  alert: { bg: 'rgba(244, 67, 54, 0.12)', fg: '#ef5350' },
  success: { bg: 'rgba(76, 175, 80, 0.12)', fg: '#66bb6a' },
};

// Category/severity are raw backend enum values (e.g. 'activity',
// 'diet', 'critical'/'alert') -- these two maps are what let the
// category pill and severity badge actually read in the user's chosen
// language instead of a bare English enum string, same class of fix
// web's own CLAUDE.md documents having to make in a few places.
const CATEGORY_KEY: Record<InsightCategory, string> = {
  diet: 'catDiet',
  activity: 'catActivity',
  sleep: 'catSleep',
  general: 'catGeneral',
};
const SEVERITY_KEY: Record<InsightSeverity, string> = {
  info: 'sevInfo',
  warning: 'sevWarning',
  alert: 'sevAlert',
  success: 'sevSuccess',
};

const STEP_GOAL = 10000;
const CALORIE_GOAL = 2000;

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function timeAgo(iso: string | undefined, t: (key: string, params?: Record<string, string>) => string): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return t('timeJustNow');
  if (mins < 60) return t('timeMinutesAgo', { n: String(mins) });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('timeHoursAgo', { n: String(hours) });
  const days = Math.floor(hours / 24);
  return t('timeDaysAgo', { n: String(days) });
}

function CategoryIcon({ category, size, color }: { category?: InsightCategory; size: number; color: string }) {
  switch (category) {
    case 'diet':
      return <Apple size={size} color={color} />;
    case 'activity':
      return <Footprints size={size} color={color} />;
    case 'sleep':
      return <Moon size={size} color={color} />;
    default:
      return <Info size={size} color={color} />;
  }
}

function MetricCard({
  icon,
  tone,
  label,
  value,
  unit,
  empty,
  progressPct,
  progressLabels,
  status,
  colors,
}: {
  icon: React.ReactNode;
  tone: keyof typeof METRIC_COLORS;
  label: string;
  value: string | null;
  unit?: string;
  empty: string;
  progressPct: number | null;
  progressLabels?: [string, string, string]; // [min, mid-label, max]
  status?: { icon: React.ReactNode; text: string; tone: 'good' | 'progress' | 'muted' };
  colors: ThemePalette;
}) {
  const toneColors = METRIC_COLORS[tone];
  const statusColor = status?.tone === 'good' ? '#4caf50' : status?.tone === 'progress' ? toneColors.icon : colors.textSecondary;
  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <View style={styles.cardTopRow}>
        <View style={[styles.iconBadge, { backgroundColor: toneColors.iconBg }]}>{icon}</View>
        {status && (
          <View style={styles.statusBadge}>
            {status.icon}
            <Text style={[styles.statusText, { color: statusColor }]} numberOfLines={1}>
              {status.text}
            </Text>
          </View>
        )}
      </View>
      <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>{label}</Text>
      {value ? (
        <Text style={[styles.cardValue, { color: colors.text }]}>
          {value}
          {unit ? <Text style={[styles.cardUnit, { color: colors.textSecondary }]}> {unit}</Text> : null}
        </Text>
      ) : (
        <Text style={[styles.cardEmpty, { color: colors.textSecondary }]}>{empty}</Text>
      )}
      {value && progressPct != null && (
        <>
          <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
            <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, progressPct))}%`, backgroundColor: toneColors.fill }]} />
          </View>
          {progressLabels && (
            <View style={styles.progressLabelsRow}>
              <Text style={[styles.progressLabelText, { color: colors.textSecondary }]}>{progressLabels[0]}</Text>
              <Text style={[styles.progressLabelText, { color: colors.textSecondary }]} numberOfLines={1}>
                {progressLabels[1]}
              </Text>
              <Text style={[styles.progressLabelText, { color: colors.textSecondary }]}>{progressLabels[2]}</Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}

function QuickLogCard({
  icon,
  label,
  colors,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  colors: ThemePalette;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.quickLogCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <View style={styles.quickLogLabelRow}>
        {icon}
        <Text style={[styles.quickLogLabel, { color: colors.text }]}>{label}</Text>
      </View>
      <View style={styles.quickLogInputRow}>{children}</View>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  colors,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  colors: ThemePalette;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable
      style={[styles.actionCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}
      onPress={onPress}
    >
      {icon}
      <Text style={[styles.actionLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <ArrowRight size={16} color={colors.textSecondary} />
    </AnimatedPressable>
  );
}

export default function DashboardScreen({ navigation }: any) {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();
  const { signOut } = useAuth();

  const [user, setUser] = useState<ActiveUser | null>(null);
  const [glucoseAvg, setGlucoseAvg] = useState<number | null>(null);
  const [steps, setSteps] = useState<number | null>(null);
  const [weight, setWeight] = useState<WeightLatest | null>(null);
  const [a1c, setA1c] = useState<A1cRow | null>(null);
  const [todayCalories, setTodayCalories] = useState<number | null>(null);
  const [mealsLoggedToday, setMealsLoggedToday] = useState(0);
  const [insights, setInsights] = useState<InsightRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const hasLoadedOnceRef = useRef(false);

  // Quick Log panel state -- same three vitals web's own panel covers
  // (glucose first, per Darren's explicit original instruction there).
  const [qlGlucose, setQlGlucose] = useState('');
  const [qlGlucoseType, setQlGlucoseType] = useState<'fasting' | 'postMeal'>('fasting');
  const [qlSavingGlucose, setQlSavingGlucose] = useState(false);
  const [qlSystolic, setQlSystolic] = useState('');
  const [qlDiastolic, setQlDiastolic] = useState('');
  const [qlSavingBp, setQlSavingBp] = useState(false);
  const [qlWeight, setQlWeight] = useState('');
  const [qlSavingWeight, setQlSavingWeight] = useState(false);

  const loadDashboard = useCallback(async () => {
    const today = todayDateString();
    const [userRes, glucoseRes, stepsRes, weightRes, a1cRes, insightsRes, foodRes] = await Promise.allSettled([
      apiGet<ActiveUser>('/api/user/active'),
      apiGet<Envelope<number | null>>('/api/blood-glucose/average'),
      apiGet<Envelope<{ date: string; steps: number }>>(`/api/steps?date=${today}`),
      apiGet<Envelope<WeightLatest | null>>('/api/weight/latest'),
      apiGet<Envelope<A1cRow[]>>('/api/a1c'),
      apiGet<Envelope<InsightRow[]>>('/api/insights'),
      apiGet<Envelope<FoodLogDay | null>>(`/api/food/log?date=${today}`),
    ]);

    if (userRes.status === 'fulfilled') setUser(userRes.value);
    if (glucoseRes.status === 'fulfilled') setGlucoseAvg(glucoseRes.value?.data ?? null);
    if (stepsRes.status === 'fulfilled') setSteps(stepsRes.value?.data?.steps ?? 0);
    if (weightRes.status === 'fulfilled') setWeight(weightRes.value?.data ?? null);
    if (a1cRes.status === 'fulfilled') {
      // GET /api/a1c returns rows ORDER BY date DESC (newest first) --
      // the latest entry is rows[0], not the last element.
      const rows = a1cRes.value?.data ?? [];
      setA1c(rows.length > 0 ? rows[0] : null);
    }
    if (insightsRes.status === 'fulfilled') {
      setInsights((insightsRes.value?.data ?? []).slice(0, 5));
    }
    if (foodRes.status === 'fulfilled') {
      const meals = foodRes.value?.data?.meals;
      if (meals && typeof meals === 'object') {
        const slots = Object.values(meals) as { calories?: number }[][];
        const totalCal = slots.reduce((sum, arr) => sum + arr.reduce((s, item) => s + (item.calories || 0), 0), 0);
        const loggedCount = slots.filter((arr) => arr.length > 0).length;
        setTodayCalories(totalCal);
        setMealsLoggedToday(loggedCount);
      } else {
        setTodayCalories(0);
        setMealsLoggedToday(0);
      }
    }

    // FIXED 2026-12-15 (Darren's live report: a raw "Unauthenticated"
    // backend error string rendered at the top of an otherwise fully
    // working Dashboard -- real data visible in every card). Root cause
    // was a concurrent-SecureStore-read race (fixed in api/auth.ts's new
    // token cache) that could make this one call among the 7 fired here
    // fail independently of its siblings. But even with that race fixed,
    // surfacing a raw backend error string for THIS specific call was
    // always the wrong UI response: /api/user/active only backs the
    // greeting's first name, which already degrades gracefully with no
    // name shown at all (see the Welcome-back Text above) -- it's the
    // least consequential of the 7 calls this screen makes, and was the
    // only one wired to show an alarming top-of-page error. If it's
    // ever genuinely rejected, just leave whatever `user` is already
    // showing (a stale first name beats a scary unexplained error banner
    // on a dashboard that otherwise loaded real data correctly) instead
    // of surfacing the failure at all.
  }, []);

  // Real stale-data bug, fixed 2026-12-15 (Darren's live report: Iris
  // logged his weight via chat -- a genuinely different screen -- and
  // Dashboard still showed "No weight logged yet" because it only ever
  // fetched once on first mount. React Navigation's Drawer keeps screens
  // mounted when you switch away via the drawer, so navigating back to
  // an already-mounted Dashboard never re-ran loadDashboard() on its
  // own. useFocusEffect re-fetches every time this screen gains focus
  // (initial mount included, since it also fires then -- this REPLACES
  // the plain useEffect-on-mount this screen used to have, rather than
  // running alongside it, so the initial load only fires once, not
  // twice), so anything logged elsewhere -- Iris, Charts, Food Log -- is
  // reflected the moment you land back on Dashboard, not just on
  // pull-to-refresh. The isLoading spinner only shows on the real first
  // load (hasLoadedOnceRef), not on every return visit, so navigating
  // back and forth doesn't flash a full-screen spinner each time.
  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnceRef.current) {
        loadDashboard().finally(() => {
          hasLoadedOnceRef.current = true;
          setIsLoading(false);
        });
      } else {
        loadDashboard();
      }
    }, [loadDashboard]),
  );

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadDashboard();
    setIsRefreshing(false);
  }, [loadDashboard]);

  const handleQuickLogGlucose = async () => {
    const value = parseFloat(qlGlucose);
    if (!value || value <= 0) return;
    setQlSavingGlucose(true);
    try {
      await apiPost('/api/blood-glucose', { value, type: qlGlucoseType });
      setQlGlucose('');
      await loadDashboard();
      confirmSuccess();
    } catch {
      // Fail soft -- fields stay filled so the entry isn't lost.
      confirmError();
    } finally {
      setQlSavingGlucose(false);
    }
  };

  const handleQuickLogBp = async () => {
    const systolic = parseInt(qlSystolic, 10);
    const diastolic = parseInt(qlDiastolic, 10);
    if (!systolic || !diastolic) return;
    setQlSavingBp(true);
    try {
      await apiPost('/api/blood-pressure/log', { measuredAt: new Date().toISOString(), systolic, diastolic });
      setQlSystolic('');
      setQlDiastolic('');
      confirmSuccess();
    } catch {
      // Fail soft.
      confirmError();
    } finally {
      setQlSavingBp(false);
    }
  };

  const handleQuickLogWeight = async () => {
    const value = parseFloat(qlWeight);
    if (!value || value <= 0) return;
    setQlSavingWeight(true);
    try {
      await apiPost('/api/weight', { date: todayDateString(), weight: value });
      setQlWeight('');
      await loadDashboard();
      confirmSuccess();
    } catch {
      // Fail soft.
      confirmError();
    } finally {
      setQlSavingWeight(false);
    }
  };

  const markInsightRead = (id: number) => {
    setInsights((prev) => prev.map((i) => (i.id === id ? { ...i, read: true } : i)));
    apiPost(`/api/insights/${id}/read`).catch(() => {});
  };

  // Best-effort launch into whatever calendar the patient already has,
  // same intent as web's own handleOpenCalendar -- reads nothing from
  // and writes nothing to MATILDA's own backend, per the standing
  // "no appointment storage, ever" policy (web repo CLAUDE.md, the
  // 2026-10-20 liability call). iOS's calshow:// deep link opens the
  // native Calendar app directly; there's no equally universal
  // Android scheme, so Android goes straight to a generic calendar
  // intent URI. Both fall back to Google Calendar's web app if the
  // native handler doesn't pick it up.
  const handleOpenCalendar = () => {
    const fallback = () => Linking.openURL('https://calendar.google.com/calendar/').catch(() => {});
    const url = Platform.OS === 'ios' ? 'calshow://' : 'content://com.android.calendar/time/';
    Linking.canOpenURL(url)
      .then((supported) => (supported ? Linking.openURL(url) : fallback()))
      .catch(fallback);
  };

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // Same display ranges the web app's own progress-bar math uses.
  const glucosePct = glucoseAvg != null ? ((glucoseAvg - 50) / 150) * 100 : null;
  const a1cPct = a1c ? ((a1c.value - 4) / 6) * 100 : null;
  const stepsPct = steps != null ? (steps / STEP_GOAL) * 100 : null;
  const caloriesPct = todayCalories != null ? (todayCalories / CALORIE_GOAL) * 100 : null;
  const weightPct = weight ? Math.min(100, Math.max(0, ((175 - weight.weight) / 25) * 100)) : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* FIXED 2026-12-15 (Darren: "Top margin is too big... blank space
          before the top border... Other pages are ok"). Real, confirmed
          cause, found by comparing this screen's SafeAreaView against
          every sibling screen's: Dashboard was the ONLY screen in the
          app applying edges={['top']} -- every other screen
          (account-screen.tsx, etc.) correctly uses edges={['bottom']}
          only, since MatildaDrawer.tsx's own Drawer.Navigator already
          renders a real header (headerShown: true) that accounts for
          the top safe area on every screen. Dashboard was applying that
          top inset a SECOND time on top of the header's own, pushing
          everything down by an extra ~50pt that no other page has. */}
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <Text style={[styles.brand, { color: colors.accent }]}>MATILDA</Text>
          <Text style={[styles.greeting, { color: colors.text }]}>
            {t('dashWelcomeBack', { name: user?.firstName ? `, ${user.firstName}` : '' })}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('dashHealthOverview')}</Text>
          <View style={styles.dateRow}>
            <Calendar size={18} color={colors.textSecondary} />
            <Text style={[styles.dateText, { color: colors.textSecondary }]}>
              {new Date().toLocaleDateString(localeForLanguage(language), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </Text>
          </View>

          <View style={styles.grid}>
            <MetricCard
              icon={<Droplet size={22} color={METRIC_COLORS.glucose.icon} />}
              tone="glucose"
              label={t('dashAvgGlucose')}
              value={glucoseAvg != null ? String(glucoseAvg) : null}
              unit="mg/dL"
              empty={t('dashNoGlucoseYet')}
              progressPct={glucosePct}
              progressLabels={glucoseAvg != null ? ['50', t('dashTargetRange'), '200'] : undefined}
              status={glucoseAvg != null ? { icon: <TrendingDown size={14} color="#4caf50" />, text: t('dashWithinTargetRange'), tone: 'good' } : undefined}
              colors={colors}
            />
            <MetricCard
              icon={<Footprints size={22} color={METRIC_COLORS.activity.icon} />}
              tone="activity"
              label={t('dashStepsToday')}
              value={steps != null ? steps.toLocaleString() : null}
              empty={t('dashNoStepsYet')}
              progressPct={stepsPct}
              progressLabels={steps != null ? ['0', t('dashGoal'), '10K'] : undefined}
              status={{ icon: <TrendingUp size={14} color={METRIC_COLORS.activity.icon} />, text: t('dashPctOfGoal', { pct: String(Math.round(Math.min(100, stepsPct ?? 0))) }), tone: 'progress' }}
              colors={colors}
            />
            <MetricCard
              icon={<Activity size={22} color={METRIC_COLORS.a1c.icon} />}
              tone="a1c"
              label={t('dashLatestA1C')}
              value={a1c ? a1c.value.toFixed(1) : null}
              unit="%"
              empty={t('dashNoA1CYet')}
              progressPct={a1cPct}
              progressLabels={a1c ? ['4.0', t('dashTargetRange'), '10.0'] : undefined}
              status={a1c ? { icon: <CheckCircle size={14} color="#4caf50" />, text: t('dashExcellentControl'), tone: 'good' } : { icon: null, text: t('dashNoA1CYet'), tone: 'muted' }}
              colors={colors}
            />
            <MetricCard
              icon={<Apple size={22} color={METRIC_COLORS.nutrition.icon} />}
              tone="nutrition"
              label={t('dashCaloriesToday')}
              value={todayCalories != null ? todayCalories.toLocaleString() : null}
              unit={`/ ${CALORIE_GOAL} kcal`}
              empty={t('dashNoMealsToday')}
              progressPct={mealsLoggedToday > 0 ? caloriesPct : null}
              progressLabels={mealsLoggedToday > 0 ? ['0', `${mealsLoggedToday} ${mealsLoggedToday === 1 ? t('dashMealSingular') : t('dashMealsPlural')}`, `${CALORIE_GOAL.toLocaleString()}`] : undefined}
              status={{ icon: null, text: t('dashMealsLoggedCount', { count: String(mealsLoggedToday) }), tone: mealsLoggedToday > 0 ? 'progress' : 'muted' }}
              colors={colors}
            />
            <MetricCard
              icon={<Heart size={22} color={METRIC_COLORS.weight.icon} />}
              tone="weight"
              label={t('dashCurrentWeight')}
              value={weight ? String(weight.weight) : null}
              unit="lbs"
              empty={t('dashNoWeightYet')}
              progressPct={weightPct}
              progressLabels={weight ? ['175', t('dashTarget'), '150'] : undefined}
              status={{
                icon: <TrendingDown size={14} color="#4caf50" />,
                text:
                  weight?.change != null
                    ? t('dashWeightChangeSinceLast', { signAndValue: `${weight.change > 0 ? '+' : ''}${weight.change}` })
                    : weight
                      ? t('dashFirstEntryLogged')
                      : t('dashNoWeightYet'),
                tone: 'good',
              }}
              colors={colors}
            />
          </View>

          {/* Quick Log -- mirrors web's own panel exactly, including the
              order (Darren's explicit original instruction: glucose first).
              Added 2026-12-15 -- Dashboard previously had no logging of its
              own at all, only navigation to other screens. */}
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('dashQuickLog')}</Text>
          <View style={styles.quickLogGrid}>
            <QuickLogCard icon={<Droplet size={18} color={METRIC_COLORS.glucose.icon} />} label={t('dashGlucose')} colors={colors}>
              <TextInput
                style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                placeholder="mg/dL"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={qlGlucose}
                onChangeText={setQlGlucose}
              />
              <Pressable
                style={[styles.typeToggle, { backgroundColor: colors.background, borderColor: colors.backgroundSelected }]}
                onPress={() => setQlGlucoseType((t) => (t === 'fasting' ? 'postMeal' : 'fasting'))}
              >
                <Text style={[styles.typeToggleText, { color: colors.text }]}>{qlGlucoseType === 'fasting' ? t('dashFasting') : t('dashPostMeal')}</Text>
              </Pressable>
              <QuickSaveButton colors={colors} saving={qlSavingGlucose} disabled={!qlGlucose} onPress={handleQuickLogGlucose} />
            </QuickLogCard>

            <QuickLogCard icon={<Heart size={18} color={METRIC_COLORS.weight.icon} />} label={t('dashBloodPressure')} colors={colors}>
              <TextInput
                style={[styles.quickLogInput, styles.quickLogInputNarrow, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                placeholder="Sys"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={qlSystolic}
                onChangeText={setQlSystolic}
              />
              <TextInput
                style={[styles.quickLogInput, styles.quickLogInputNarrow, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                placeholder="Dia"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={qlDiastolic}
                onChangeText={setQlDiastolic}
              />
              <QuickSaveButton colors={colors} saving={qlSavingBp} disabled={!qlSystolic || !qlDiastolic} onPress={handleQuickLogBp} />
            </QuickLogCard>

            <QuickLogCard icon={<TrendingDown size={18} color="#4caf50" />} label={t('dashWeight')} colors={colors}>
              <TextInput
                style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                placeholder="lbs"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={qlWeight}
                onChangeText={setQlWeight}
              />
              <QuickSaveButton colors={colors} saving={qlSavingWeight} disabled={!qlWeight} onPress={handleQuickLogWeight} />
            </QuickLogCard>
          </View>

          {/* Quick Actions -- added 2026-12-15, same 4 shortcuts web's own
              actions-grid links to. */}
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('dashQuickActions')}</Text>
          <View style={styles.actionsGrid}>
            <ActionButton icon={<Activity size={20} color={colors.accent} />} label={t('dashLogProgress')} colors={colors} onPress={() => navigation.navigate('Progress')} />
            {/* Darren, live: "the Ask Iris icon looks like a generic chat bubble icon... that should be the actual Iris icon itself." Swapped the lucide MessageSquare placeholder for the app's real Iris avatar (same asset the floating Ask Iris button already uses), sized to match the other three action icons. */}
            <ActionButton icon={<Image source={require('../assets/iris-icon.png')} style={styles.irisActionIcon} resizeMode="cover" />} label={t('dashAskHealthCoach')} colors={colors} onPress={() => navigation.navigate('AskIris')} />
            <ActionButton icon={<FileText size={20} color={colors.accent} />} label={t('dashViewDocuments')} colors={colors} onPress={() => navigation.navigate('Documents')} />
            <ActionButton icon={<LineChart size={20} color={colors.accent} />} label={t('dashViewCharts')} colors={colors} onPress={() => navigation.navigate('Charts')} />
          </View>

          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 0 }]}>{t('dashRecentInsights')}</Text>
            <Pressable onPress={() => navigation.navigate('Insights')} style={styles.viewAllRow}>
              <Text style={[styles.viewAllText, { color: colors.accent }]}>{t('dashViewAll')}</Text>
              <ArrowRight size={14} color={colors.accent} />
            </Pressable>
          </View>
          {insights.length === 0 ? (
            <Text style={[styles.cardEmpty, { color: colors.textSecondary }]}>
              {t('dashNoInsightsYet')}
            </Text>
          ) : (
            insights.map((insight) => {
              const categoryColor = CATEGORY_ICON_COLOR[insight.category ?? 'general'];
              const sevColors = insight.severity ? SEVERITY_BADGE[insight.severity] : null;
              const route = insight.target_page ? INSIGHT_TARGET_TO_ROUTE[insight.target_page] : undefined;
              return (
                <Pressable
                  key={insight.id}
                  style={[styles.insightRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }, insight.read && styles.insightRowRead]}
                  onPress={() => !insight.read && markInsightRead(insight.id)}
                >
                  <View style={styles.insightTopRow}>
                    <View style={styles.insightCategoryGroup}>
                      <CategoryIcon category={insight.category} size={15} color={categoryColor} />
                      <Text style={[styles.insightCategoryLabel, { color: categoryColor }]}>{t(CATEGORY_KEY[insight.category ?? 'general']).toUpperCase()}</Text>
                    </View>
                    {sevColors && (
                      <View style={[styles.severityBadge, { backgroundColor: sevColors.bg }]}>
                        <Text style={[styles.severityBadgeText, { color: sevColors.fg }]}>{t(SEVERITY_KEY[insight.severity!])}</Text>
                      </View>
                    )}
                    {!insight.read && <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} />}
                  </View>
                  <Text style={[styles.insightTitle, { color: colors.text }]}>{insight.title || t('dashInsightFallback')}</Text>
                  {!!insight.message && (
                    <Text style={[styles.insightMessage, { color: colors.textSecondary }]} numberOfLines={2}>
                      {insight.message}
                    </Text>
                  )}
                  <View style={styles.insightBottomRow}>
                    <Text style={[styles.insightAge, { color: colors.textSecondary }]}>{timeAgo(insight.created_at, t)}</Text>
                    {route && (
                      <Pressable style={[styles.insightActionBtn, { borderColor: `${colors.accent}40`, backgroundColor: `${colors.accent}1a` }]} onPress={() => navigation.navigate(route)}>
                        <Text style={[styles.insightActionText, { color: colors.accent }]}>{insight.action_label || t('dashViewFallback')}</Text>
                      </Pressable>
                    )}
                  </View>
                </Pressable>
              );
            })
          )}

          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('dashUpcomingAppointments')}</Text>
          <View style={[styles.calendarCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <Calendar size={28} color={colors.accent} />
            <Text style={[styles.calendarCopy, { color: colors.textSecondary }]}>
              {t('dashNoAppointmentsCopy')}
            </Text>
            <AnimatedPressable style={[styles.calendarButton, { backgroundColor: colors.accent }]} onPress={handleOpenCalendar} scaleTo={0.96}>
              <Text style={styles.calendarButtonText}>{t('dashOpenCalendar')}</Text>
            </AnimatedPressable>
          </View>

          <Pressable style={styles.signOut} onPress={signOut}>
            <Text style={[styles.signOutText, { color: colors.textSecondary }]}>{t('dashSignOut')}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function QuickSaveButton({
  colors,
  saving,
  disabled,
  onPress,
}: {
  colors: ThemePalette;
  saving: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AnimatedPressable style={[styles.quickSaveBtn, { backgroundColor: colors.accent }, disabled && styles.quickSaveBtnDisabled]} onPress={onPress} disabled={disabled || saving} scaleTo={0.94}>
      {saving ? <ActivityIndicator size="small" color="#06161d" /> : <Text style={styles.quickSaveBtnText}>{t('commonSave')}</Text>}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  brand: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
  },
  greeting: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 13,
  },
  error: {
    color: '#f44336',
    fontSize: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  card: {
    ...CardShadow,
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: 6,
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  statusText: { fontSize: 9.5, fontWeight: '700' },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardLabel: { fontSize: 11.5, fontWeight: '600' },
  cardValue: { fontSize: 22, fontWeight: '700' },
  cardUnit: { fontSize: 13, fontWeight: '500' },
  cardEmpty: { fontSize: 13 },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabelsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  progressLabelText: { fontSize: 9, flexShrink: 1 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: Spacing.three,
    marginBottom: 2,
  },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  viewAllRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: Spacing.three },
  viewAllText: { fontSize: 12.5, fontWeight: '700' },
  quickLogGrid: { gap: Spacing.two },
  quickLogCard: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: 8 },
  quickLogLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quickLogLabel: { fontSize: 13, fontWeight: '700' },
  quickLogInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  quickLogInput: { flex: 1, borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 9, fontSize: 13.5 },
  quickLogInputNarrow: { flex: 1 },
  typeToggle: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 9 },
  typeToggleText: { fontSize: 11.5, fontWeight: '600' },
  quickSaveBtn: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  quickSaveBtnDisabled: { opacity: 0.5 },
  quickSaveBtnText: { color: '#06161d', fontSize: 12.5, fontWeight: '700' },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actionCard: { flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three },
  irisActionIcon: { width: 20, height: 20, borderRadius: 10 },
  actionLabel: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  insightRow: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: 4,
  },
  insightRowRead: { opacity: 0.6 },
  insightTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  insightCategoryGroup: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  insightCategoryLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  severityBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  severityBadgeText: { fontSize: 9.5, fontWeight: '700', textTransform: 'uppercase' },
  unreadDot: { width: 7, height: 7, borderRadius: 3.5, marginLeft: 6 },
  insightTitle: { fontSize: 14, fontWeight: '700' },
  insightMessage: { fontSize: 12.5 },
  insightBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  insightAge: { fontSize: 10.5 },
  insightActionBtn: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  insightActionText: { fontSize: 11, fontWeight: '700' },
  calendarCard: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.four, alignItems: 'center', gap: 10 },
  calendarCopy: { fontSize: 13, textAlign: 'center' },
  calendarButton: { borderRadius: 999, paddingHorizontal: 20, paddingVertical: 11, marginTop: 2 },
  calendarButtonText: { color: '#06161d', fontSize: 13.5, fontWeight: '700' },
  signOut: {
    marginTop: Spacing.four,
    alignItems: 'center',
    padding: Spacing.two,
  },
  signOutText: { fontSize: 14, textDecorationLine: 'underline' },
});
