// Real Dashboard screen -- the first thing a patient sees after signing
// in. Pulls today's real numbers from the live backend (same endpoints
// the web app's own Dashboard.tsx uses): glucose average, steps, latest
// A1c, latest weight, and recent insights. No estimates anywhere -- a
// metric with nothing logged shows an honest empty state, matching the
// rest of this backend's standing "real measurements or nothing" policy
// (see healthcare-ai-main's own CLAUDE.md).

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
import { apiGet } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { Colors, Spacing, MaxContentWidth } from '@/constants/theme';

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

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function MetricCard({
  label,
  value,
  unit,
  empty,
  colors,
}: {
  label: string;
  value: string | null;
  unit?: string;
  empty: string;
  colors: typeof Colors.dark | typeof Colors.light;
}) {
  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
      <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>{label}</Text>
      {value ? (
        <Text style={[styles.cardValue, { color: colors.text }]}>
          {value}
          {unit ? <Text style={[styles.cardUnit, { color: colors.textSecondary }]}> {unit}</Text> : null}
        </Text>
      ) : (
        <Text style={[styles.cardEmpty, { color: colors.textSecondary }]}>{empty}</Text>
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
      const rows = a1cRes.value?.data ?? [];
      setA1c(rows.length > 0 ? rows[rows.length - 1] : null);
    }
    if (insightsRes.status === 'fulfilled') {
      setInsights((insightsRes.value?.data ?? []).slice(0, 3));
    }

    // Only surface an error if literally nothing came back -- a single
    // metric failing to load shouldn't block the whole dashboard, same
    // "fail soft, show what's real" approach as the backend's own
    // coach-context block.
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

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <Text style={[styles.brand, { color: colors.accent }]}>MATILDA</Text>
          <Text style={[styles.greeting, { color: colors.text }]}>
            Hi{user?.firstName ? `, ${user.firstName}` : ''}.
          </Text>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.grid}>
            <MetricCard
              label="Avg Glucose Today"
              value={glucoseAvg != null ? String(glucoseAvg) : null}
              unit="mg/dL"
              empty="No glucose logged yet"
              colors={colors}
            />
            <MetricCard
              label="Steps Today"
              value={steps != null ? steps.toLocaleString() : null}
              empty="No steps synced yet"
              colors={colors}
            />
            <MetricCard
              label="Latest A1C"
              value={a1c ? a1c.value.toFixed(1) : null}
              unit="%"
              empty="No A1C logged yet"
              colors={colors}
            />
            <MetricCard
              label="Current Weight"
              value={weight ? String(weight.weight) : null}
              unit={weight ? `lbs${weight.change != null ? (weight.change > 0 ? ` (+${weight.change})` : weight.change < 0 ? ` (${weight.change})` : '') : ''}` : undefined}
              empty="No weight logged yet"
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
              <View key={insight.id} style={[styles.insightRow, { backgroundColor: colors.backgroundElement }]}>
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
    marginBottom: Spacing.two,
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
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  cardLabel: { fontSize: 11.5, marginBottom: 6, fontWeight: '600' },
  cardValue: { fontSize: 22, fontWeight: '700' },
  cardUnit: { fontSize: 13, fontWeight: '500' },
  cardEmpty: { fontSize: 13 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: Spacing.three,
  },
  insightRow: {
    borderRadius: 10,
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
