// Charts & Metrics -- real trend charts against the live backend, using
// the dependency-free TrendLineChart (react-native-svg, already
// installed). Sleep and Blood Pressure deliberately have no trend line
// here -- both already have their own dedicated screens on mobile with
// real per-entry detail, which a third, flatter trend-only view of the
// same data would just duplicate.
//
// A1C Trend added 2026-12-15 (closing another parity-backlog item):
// unlike Glucose/Weight, it's NOT filtered by the Week/Month/Quarter
// selector -- A1c is a quarterly lab value, so a 7/30-day window would
// almost always show nothing. It shows the most recent logged readings
// regardless of range, same as the web app's own A1C Trend card.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet } from '../api/client';
import { Colors, Spacing, CardShadow } from '../constants/theme';
import TrendLineChart from './trend-line-chart';

interface GlucoseReading { value: number; date: string; time: string }
interface WeightLog { id: number; date: string; weight: number }
interface A1cLog { id: number; date: string; value: number }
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
  const [a1c, setA1c] = useState<A1cLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback((rangeDays: number) => {
    setIsLoading(true);
    return Promise.allSettled([
      apiGet<Envelope<GlucoseReading[]>>(`/api/blood-glucose?days=${rangeDays}`),
      apiGet<Envelope<WeightLog[]>>('/api/weight'),
      apiGet<Envelope<A1cLog[]>>('/api/a1c'),
    ])
      .then(([glucoseRes, weightRes, a1cRes]) => {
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
        if (a1cRes.status === 'fulfilled') {
          // GET /api/a1c also returns ORDER BY date DESC (confirmed from
          // a1c.service.js#listA1cLogs) -- same reverse, but NOT
          // cutoff-filtered by the day-range selector (see comment above).
          const rows = (a1cRes.value?.data ?? []).slice(0, 12).slice().reverse();
          setA1c(rows);
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const glucosePoints = glucose.map((r) => ({ label: shortDate(r.date), value: r.value }));
  const weightPoints = weight.map((w) => ({ label: shortDate(w.date), value: w.weight }));
  const a1cPoints = a1c.map((r) => ({ label: shortDate(r.date), value: r.value }));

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

              <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>A1C Trend</Text>
                {a1cPoints.length > 0 ? (
                  <TrendLineChart points={a1cPoints} color="#9c27b0" mutedColor={colors.textSecondary} unit="%" />
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No A1C logged yet.</Text>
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
  card: { ...CardShadow, borderRadius: 14, padding: Spacing.three, gap: Spacing.two },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
});
