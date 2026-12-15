// Real Dashboard screen -- the first thing a patient sees after signing
// in. Pulls today's real numbers from the live backend (same endpoints
// the web app's own Dashboard.tsx uses): glucose average, steps, latest
// A1c, latest weight, and recent insights. No estimates anywhere -- a
// metric with nothing logged shows an honest empty state, matching the
// rest of this backend's standing "real measurements or nothing" policy.
//
// Visual language ported from the real web Dashboard.css: same icon
// (lucide, same set the web app uses), same per-metric color (glucose
// red, A1C purple, activity green, weight orange), same big-value +
// small-unit layout, same bottom progress bar. Card background/blur and
// the progress bars' CSS gradients are approximated as solid colors --
// React Native has no backdrop-filter and gradients need a native
// dependency not worth adding yet for this.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  ScrollView,
  RefreshControl,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Droplet, Activity, Footprints, Scale, Calendar } from 'lucide-react-native';
import { apiGet } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { Colors, Spacing, MaxContentWidth, CardShadow } from '@/constants/theme';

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
interface InsightRow {
  id: number;
  title?: string;
  message?: string;
  category?: string;
  created_at?: string;
}

// Same per-metric colors as the web app's Dashboard.css (.glucose/.a1c/
// .activity/.weight .metric-icon rules) -- keep these two definitions in
// sync if the web palette ever changes.
const METRIC_COLORS = {
  glucose: { icon: '#f44336', iconBg: 'rgba(244, 67, 54, 0.12)', fill: '#ef5350' },
  a1c: { icon: '#9c27b0', iconBg: 'rgba(156, 39, 176, 0.12)', fill: '#ab47bc' },
  activity: { icon: '#4caf50', iconBg: 'rgba(76, 175, 80, 0.12)', fill: '#66bb6a' },
  weight: { icon: '#ff9800', iconBg: 'rgba(255, 152, 0, 0.12)', fill: '#ffa726' },
} as const;

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function MetricCard({
  icon,
  tone,
  label,
  value,
  unit,
  empty,
  progressPct,
  colors,
}: {
  icon: React.ReactNode;
  tone: keyof typeof METRIC_COLORS;
  label: string;
  value: string | null;
  unit?: string;
  empty: string;
  progressPct: number | null;
  colors: typeof Colors.dark | typeof Colors.light;
}) {
  const toneColors = METRIC_COLORS[tone];
  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected }]}>
      <View style={[styles.iconBadge, { backgroundColor: toneColors.iconBg }]}>{icon}</View>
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
        <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
          <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, progressPct))}%`, backgroundColor: toneColors.fill }]} />
        </View>
      )}
    </View>
  );
}

export default function DashboardScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const { signOut } = useAuth();

  const [user, setUser] = useState<ActiveUser | null>(null);
  const [glucoseAvg, setGlucoseAvg] = useState<number | null>(null);
  const [steps, setSteps] = useState<number | null>(null);
  const [weight, setWeight] = useState<WeightLatest | null>(null);
  const [a1c, setA1c] = useState<A1cRow | null>(null);
  const [insights, setInsights] = useState<InsightRow[]>([]);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    const today = todayDateString();
    const [userRes, glucoseRes, stepsRes, weightRes, a1cRes, insightsRes] = await Promise.allSettled([
      apiGet<ActiveUser>('/api/user/active'),
      apiGet<Envelope<number | null>>('/api/blood-glucose/average'),
      apiGet<Envelope<{ date: string; steps: number }>>(`/api/steps?date=${today}`),
      apiGet<Envelope<WeightLatest | null>>('/api/weight/latest'),
      apiGet<Envelope<A1cRow[]>>('/api/a1c'),
      apiGet<Envelope<InsightRow[]>>('/api/insights'),
    ]);

    if (userRes.status === 'fulfilled') setUser(userRes.value);
    if (glucoseRes.status === 'fulfilled') setGlucoseAvg(glucoseRes.value?.data ?? null);
    if (stepsRes.status === 'fulfilled') setSteps(stepsRes.value?.data?.steps ?? 0);
    if (weightRes.status === 'fulfilled') setWeight(weightRes.value?.data ?? null);
    if (a1cRes.status === 'fulfilled') {
      // GET /api/a1c returns rows ORDER BY date DESC (newest first,
      // confirmed from a1c.service.js#listA1cLogs) -- the latest entry
      // is rows[0], not the last element. Caught during an audit after
      // a similar shape-mismatch crash in Activity Log.
      const rows = a1cRes.value?.data ?? [];
      setA1c(rows.length > 0 ? rows[0] : null);
    }
    if (insightsRes.status === 'fulfilled') {
      setInsights((insightsRes.value?.data ?? []).slice(0, 3));
    }

    if (userRes.status === 'rejected') {
      setError((userRes.reason as any)?.message || 'Could not load your dashboard.');
    } else {
      setError('');
    }
  }, []);

  useEffect(() => {
    loadDashboard().finally(() => setIsLoading(false));
  }, [loadDashboard]);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadDashboard();
    setIsRefreshing(false);
  }, [loadDashboard]);

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // Same 50-200 mg/dL display range and 4-10% A1C range the web app's
  // own progress-bar math uses (Dashboard.tsx), and a 10,000-step goal
  // for the activity bar.
  const glucosePct = glucoseAvg != null ? ((glucoseAvg - 50) / 150) * 100 : null;
  const a1cPct = a1c ? ((a1c.value - 4) / 6) * 100 : null;
  const stepsPct = steps != null ? (steps / 10000) * 100 : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <Text style={[styles.brand, { color: colors.accent }]}>MATILDA</Text>
          <Text style={[styles.greeting, { color: colors.text }]}>
            Welcome back{user?.firstName ? `, ${user.firstName}` : ''}.
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Your health overview</Text>
          <View style={styles.dateRow}>
            <Calendar size={16} color={colors.textSecondary} />
            <Text style={[styles.dateText, { color: colors.textSecondary }]}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </Text>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.grid}>
            <MetricCard
              icon={<Droplet size={20} color={METRIC_COLORS.glucose.icon} />}
              tone="glucose"
              label="Avg Glucose Today"
              value={glucoseAvg != null ? String(glucoseAvg) : null}
              unit="mg/dL"
              empty="No glucose logged yet"
              progressPct={glucosePct}
              colors={colors}
            />
            <MetricCard
              icon={<Footprints size={20} color={METRIC_COLORS.activity.icon} />}
              tone="activity"
              label="Steps Today"
              value={steps != null ? steps.toLocaleString() : null}
              empty="No steps synced yet"
              progressPct={stepsPct}
              colors={colors}
            />
            <MetricCard
              icon={<Activity size={20} color={METRIC_COLORS.a1c.icon} />}
              tone="a1c"
              label="Latest A1C"
              value={a1c ? a1c.value.toFixed(1) : null}
              unit="%"
              empty="No A1C logged yet"
              progressPct={a1cPct}
              colors={colors}
            />
            <MetricCard
              icon={<Scale size={20} color={METRIC_COLORS.weight.icon} />}
              tone="weight"
              label="Current Weight"
              value={weight ? String(weight.weight) : null}
              unit={weight ? `lbs${weight.change != null ? (weight.change > 0 ? ` (+${weight.change})` : weight.change < 0 ? ` (${weight.change})` : '') : ''}` : undefined}
              empty="No weight logged yet"
              progressPct={null}
              colors={colors}
            />
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent Insights</Text>
          {insights.length === 0 ? (
            <Text style={[styles.cardEmpty, { color: colors.textSecondary }]}>
              Nothing yet -- insights show up here as you log more.
            </Text>
          ) : (
            insights.map((insight) => (
              <View key={insight.id} style={[styles.insightRow, { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected }]}>
                <Text style={[styles.insightTitle, { color: colors.text }]}>{insight.title || 'Insight'}</Text>
                {!!insight.message && (
                  <Text style={[styles.insightMessage, { color: colors.textSecondary }]} numberOfLines={2}>
                    {insight.message}
                  </Text>
                )}
              </View>
            ))
          )}

          <Pressable style={styles.signOut} onPress={signOut}>
            <Text style={[styles.signOutText, { color: colors.textSecondary }]}>Sign out</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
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
    marginBottom: Spacing.two,
  },
  dateText: {
    fontSize: 13,
  },
  error: {
    color: '#ef5a5a',
    fontSize: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  card: {
    ...CardShadow,
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: 8,
  },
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
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: Spacing.three,
  },
  insightRow: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  insightTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  insightMessage: { fontSize: 13 },
  signOut: {
    marginTop: Spacing.four,
    alignItems: 'center',
    padding: Spacing.two,
  },
  signOutText: { fontSize: 14, textDecorationLine: 'underline' },
});
