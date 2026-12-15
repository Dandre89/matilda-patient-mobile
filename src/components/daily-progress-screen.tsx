// Daily Progress -- real checklist + sub-goals against the live
// backend, same fixed item catalog as the web app's DailyProgress.tsx.
// Two checklist items (eat_breakfast, track_carbs) are derived from the
// real Food Log for today rather than manually toggled, same reasoning
// as the web app: no point ticking a box AND logging the meal
// separately when the data already exists.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

interface CatalogItem { key: string; label: string }
interface ProgressRow { item_key: string; item_type: 'checklist' | 'subgoal'; completed: boolean }
interface Envelope<T> { success: boolean; data: T }
interface Meals { breakfast: unknown[]; lunch: unknown[]; dinner: unknown[]; snacks: unknown[] }

const CHECKLIST_CATALOG: CatalogItem[] = [
  { key: 'take_insulin', label: 'Take Insulin' },
  { key: 'eat_breakfast', label: 'Eat Breakfast' },
  { key: 'exercise_30min', label: '30 Minutes of Exercise' },
  { key: 'drink_water', label: 'Drink 8 Glasses of Water' },
  { key: 'check_glucose', label: 'Check Blood Glucose' },
  { key: 'track_carbs', label: 'Track Carbohydrate Intake' },
  { key: 'log_weight', label: 'Log Weight' },
];
const FOOD_LOG_DERIVED_KEYS = new Set(['eat_breakfast', 'track_carbs']);

const SUBGOAL_CATALOG: CatalogItem[] = [
  { key: 'subgoal_water', label: 'Drink 8 cups of water' },
  { key: 'subgoal_steps', label: 'Walk an extra 1,000 steps' },
  { key: 'subgoal_wind_down', label: 'Wind down 30 minutes earlier' },
];

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function DailyProgressScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const today = todayDateString();

  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>({});
  const [foodDerived, setFoodDerived] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      apiGet<Envelope<ProgressRow[]>>(`/api/daily-progress?date=${today}`),
      apiGet<Envelope<{ date: string; meals: Meals } | null>>(`/api/food/log?date=${today}`),
    ])
      .then(([progressRes, foodRes]) => {
        if (progressRes.status === 'fulfilled') {
          const map: Record<string, boolean> = {};
          (progressRes.value?.data ?? []).forEach((row) => {
            map[row.item_key] = row.completed;
          });
          setCompletedMap(map);
        }
        if (foodRes.status === 'fulfilled') {
          const meals = foodRes.value?.data?.meals;
          setFoodDerived({
            eat_breakfast: (meals?.breakfast?.length ?? 0) > 0,
            track_carbs: Object.values(meals ?? {}).some((arr) => (arr as unknown[]).length > 0),
          });
        }
      })
      .finally(() => setIsLoading(false));
  }, [today]);

  const toggleItem = useCallback(
    (item: CatalogItem, itemType: 'checklist' | 'subgoal') => {
      if (FOOD_LOG_DERIVED_KEYS.has(item.key)) return; // derived, not manually toggleable
      const next = !completedMap[item.key];
      setCompletedMap((prev) => ({ ...prev, [item.key]: next }));
      apiPost('/api/daily-progress/toggle', { date: today, itemKey: item.key, itemType, completed: next }).catch(() => {
        setCompletedMap((prev) => ({ ...prev, [item.key]: !next }));
      });
    },
    [completedMap, today],
  );

  const isChecked = (item: CatalogItem) =>
    FOOD_LOG_DERIVED_KEYS.has(item.key) ? !!foodDerived[item.key] : !!completedMap[item.key];

  const completedChecklist = CHECKLIST_CATALOG.filter((item) => isChecked(item)).length;
  const completedSubgoals = SUBGOAL_CATALOG.filter((item) => completedMap[item.key]).length;

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Today's Checklist ({completedChecklist} of {CHECKLIST_CATALOG.length})
          </Text>
          {CHECKLIST_CATALOG.map((item) => {
            const derived = FOOD_LOG_DERIVED_KEYS.has(item.key);
            const checked = isChecked(item);
            return (
              <Pressable
                key={item.key}
                style={[styles.itemRow, { backgroundColor: colors.backgroundElement }]}
                onPress={() => toggleItem(item, 'checklist')}
                disabled={derived}
              >
                <View style={[styles.checkbox, checked && { backgroundColor: colors.accent, borderColor: colors.accent }, !checked && { borderColor: colors.backgroundSelected }]}>
                  {checked && <Check size={14} color="#06161d" />}
                </View>
                <Text style={[styles.itemLabel, { color: colors.text }, checked && styles.itemLabelDone]}>{item.label}</Text>
                {derived && <Text style={[styles.derivedTag, { color: colors.textSecondary }]}>from Food Log</Text>}
              </Pressable>
            );
          })}

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>
            Sub-Goals ({completedSubgoals} of {SUBGOAL_CATALOG.length})
          </Text>
          {SUBGOAL_CATALOG.map((item) => {
            const checked = !!completedMap[item.key];
            return (
              <Pressable
                key={item.key}
                style={[styles.itemRow, { backgroundColor: colors.backgroundElement }]}
                onPress={() => toggleItem(item, 'subgoal')}
              >
                <View style={[styles.checkbox, checked && { backgroundColor: colors.accent, borderColor: colors.accent }, !checked && { borderColor: colors.backgroundSelected }]}>
                  {checked && <Check size={14} color="#06161d" />}
                </View>
                <Text style={[styles.itemLabel, { color: colors.text }, checked && styles.itemLabelDone]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { flex: 1, fontSize: 14.5 },
  itemLabelDone: { textDecorationLine: 'line-through', opacity: 0.6 },
  derivedTag: { fontSize: 10.5, fontStyle: 'italic' },
});
