// Charts & Metrics -- real trend charts against the live backend, using
// the dependency-free TrendLineChart (react-native-svg, already
// installed). Scoped to Glucose and Weight for v1 -- the two most
// central trends and the clearest value -- rather than trying to
// replicate every one of the web app's recharts-based panels in one
// pass; Sleep and Blood Pressure already have their own dedicated
// screens on mobile with real per-entry detail recharts' trend view
// would just duplicate.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet } from '../api/client';
import { Colors, Spacing } from '../constants/theme';
import TrendLineChart from './trend-line-chart';

interface GlucoseReading { value: number; date: string; time: string }
interface WeightLog { id: number; date: string; weight: number }
interface Envelope<T> { success: boolean; data: T }

const RANGES: { id: 7 | 30 | 90; label: string }[] = [
  { id: 7, label: 'Week' },
  { id: 30, label: 'Month' },
  { id: 90, label: 'Quarter' },
];

function shortDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function ChartsScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [glucose, setGlucose] = useState<GlucoseReading[]>([]);
  const [weight, setWeight] = useState<WeightLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback((rangeDays: number) => {
    setIsLoading(true);
    return Promise.allSettled([
      apiGet<Envelope<GlucoseReading[]>>(`/api/blood-glucose?days=${rangeDays}`),
      apiGet<Envelope<WeightLog[]>>('/api/weight'),
    ])
      .then(([glucoseRes, weightRes]) => {
        if (glucoseRes.status === 'fulfilled') setGlucose(glucoseRes.value?.data ?? []);
        if (weightRes.status === 'fulfilled') {
          // GET /api/weight returns rows ORDER BY date DESC (confirmed
          // from weight.service.js#listWeightLogs) -- reverse for a
          // left-to-right chart, and only keep the selected range.
          const cutoff = new Date();
          cutoff.setDate(cutoff.getDate() - rangeDays);
          const rows = (weightRes.value?.data ?? [])
            .filter((w) => new Date(w.date) >= cutoff)
            .slice()
            .reverse();
          setWeight(rows);
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const glucosePoints = glucose.map((r) => ({ label: shortDate(r.date), value: r.value }));
  const weightPoints = weight.map((w) => ({ label: shortDate(w.date), value: w.weight }));

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.rangeRow}>
            {RANGES.map((r) => (
              <Pressable
                key={r.id}
                style={[styles.rangeChip, { backgroundColor: days === r.id ? colors.accent : colors.backgroundElement }]}
                onPress={() => setDays(r.id)}
              >
                <Text style={{ color: days === r.id ? '#06161d' : colors.text, fontSize: 13, fontWeight: '600' }}>{r.label}</Text>
              </Pressable>
            ))}
          </View>

          {isLoading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: Spacing.four }} />
          ) : (
            <>
              <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Blood Glucose</Text>
                {glucosePoints.length > 0 ? (
                  <TrendLineChart points={glucosePoints} color="#f44336" mutedColor={colors.textSecondary} />
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No glucose readings in this range.</Text>
                )}
              </View>

              <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Weight</Text>
                {weightPoints.length > 0 ? (
                  <TrendLineChart points={weightPoints} color="#ff9800" mutedColor={colors.textSecondary} />
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No weight logged in this range.</Text>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  rangeRow: { flexDirection: 'row', gap: 8 },
  rangeChip: { flex: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  card: { borderRadius: 14, padding: Spacing.three, gap: Spacing.two },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
});
