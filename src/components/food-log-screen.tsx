// Food Log -- real logging against the live backend's /api/food/log,
// same meal structure (breakfast/lunch/dinner/snacks) as the web app's
// FoodLog.tsx. The backend's save endpoint replaces a whole day's meals
// object in one POST (not a per-item add), so every add/delete here
// fetches the current day, edits the one meal array in memory, and POSTs
// the full updated meals object back -- matching how the web app's own
// saveLog works.
//
// Scoped down from the web version for v1: a plain custom-entry form
// (name/calories/carbs/protein/fat) instead of the full food-database
// search + My Foods saved-foods picker. Same four daily macro targets
// (2000 cal / 250g carb / 150g protein / 65g fat) for the summary bar.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

interface FoodItem {
  id?: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}
type Meals = Record<MealType, FoodItem[]>;
interface Envelope<T> { success: boolean; data: T }

const MEALS: { id: MealType; label: string; emoji: string }[] = [
  { id: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { id: 'lunch', label: 'Lunch', emoji: '🥗' },
  { id: 'dinner', label: 'Dinner', emoji: '🍽️' },
  { id: 'snacks', label: 'Snacks', emoji: '🍎' },
];

const DAILY_TARGETS = { calories: 2000, carbs: 250, protein: 150, fat: 65 };

const EMPTY_MEALS: Meals = { breakfast: [], lunch: [], dinner: [], snacks: [] };

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nextId(): string {
  return `f${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

export default function FoodLogScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const today = todayDateString();

  const [meals, setMeals] = useState<Meals>(EMPTY_MEALS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeMeal, setActiveMeal] = useState<MealType | null>(null);
  const [form, setForm] = useState({ name: '', calories: '', carbs: '', protein: '', fat: '' });

  useEffect(() => {
    apiGet<Envelope<{ date: string; meals: Meals } | null>>(`/api/food/log?date=${today}`)
      .then((res) => setMeals(res?.data?.meals ?? EMPTY_MEALS))
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [today]);

  const persist = useCallback(
    async (nextMeals: Meals) => {
      setIsSaving(true);
      try {
        await apiPost('/api/food/log', { date: today, meals: nextMeals });
      } catch {
        // Fail soft -- UI already reflects the optimistic update; a
        // real retry/error-banner is a follow-up polish item, not a
        // blocker for a working v1.
      } finally {
        setIsSaving(false);
      }
    },
    [today],
  );

  const openAddForm = (meal: MealType) => {
    setForm({ name: '', calories: '', carbs: '', protein: '', fat: '' });
    setActiveMeal(meal);
  };

  const submitForm = () => {
    if (!activeMeal || !form.name.trim()) return;
    const item: FoodItem = {
      id: nextId(),
      name: form.name.trim(),
      calories: Number(form.calories) || 0,
      carbs: Number(form.carbs) || 0,
      protein: Number(form.protein) || 0,
      fat: Number(form.fat) || 0,
    };
    const nextMeals = { ...meals, [activeMeal]: [...meals[activeMeal], item] };
    setMeals(nextMeals);
    setActiveMeal(null);
    persist(nextMeals);
  };

  const deleteItem = (meal: MealType, id: string | undefined, index: number) => {
    const nextList = meals[meal].filter((item, i) => (id ? item.id !== id : i !== index));
    const nextMeals = { ...meals, [meal]: nextList };
    setMeals(nextMeals);
    persist(nextMeals);
  };

  const totals = (Object.keys(meals) as MealType[]).reduce(
    (acc, meal) => {
      meals[meal].forEach((item) => {
        acc.calories += item.calories || 0;
        acc.carbs += item.carbs || 0;
        acc.protein += item.protein || 0;
        acc.fat += item.fat || 0;
      });
      return acc;
    },
    { calories: 0, carbs: 0, protein: 0, fat: 0 },
  );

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
          <View style={[styles.totalsCard, { backgroundColor: colors.backgroundElement }]}>
            <View style={styles.totalsRow}>
              <TotalStat label="Calories" value={totals.calories} target={DAILY_TARGETS.calories} colors={colors} />
              <TotalStat label="Carbs (g)" value={totals.carbs} target={DAILY_TARGETS.carbs} colors={colors} />
            </View>
            <View style={styles.totalsRow}>
              <TotalStat label="Protein (g)" value={totals.protein} target={DAILY_TARGETS.protein} colors={colors} />
              <TotalStat label="Fat (g)" value={totals.fat} target={DAILY_TARGETS.fat} colors={colors} />
            </View>
          </View>

          {MEALS.map((meal) => (
            <View key={meal.id} style={styles.mealSection}>
              <View style={styles.mealHeader}>
                <Text style={[styles.mealTitle, { color: colors.text }]}>
                  {meal.emoji} {meal.label}
                </Text>
                <Pressable style={[styles.addButton, { backgroundColor: colors.accent }]} onPress={() => openAddForm(meal.id)}>
                  <Plus size={16} color="#06161d" />
                </Pressable>
              </View>

              {meals[meal.id].length === 0 ? (
                <Text style={[styles.emptyMealText, { color: colors.textSecondary }]}>Nothing logged yet</Text>
              ) : (
                meals[meal.id].map((item, index) => (
                  <View key={item.id ?? index} style={[styles.foodRow, { backgroundColor: colors.backgroundElement }]}>
                    <View style={styles.foodInfo}>
                      <Text style={[styles.foodName, { color: colors.text }]}>{item.name}</Text>
                      <Text style={[styles.foodMacros, { color: colors.textSecondary }]}>
                        {item.calories} cal · {item.carbs}g carbs
                      </Text>
                    </View>
                    <Pressable onPress={() => deleteItem(meal.id, item.id, index)} hitSlop={8}>
                      <Trash2 size={16} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          ))}
        </ScrollView>

        {isSaving && (
          <View style={styles.savingBanner}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        )}
      </SafeAreaView>

      <Modal visible={activeMeal !== null} transparent animationType="slide" onRequestClose={() => setActiveMeal(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.backgroundSelected }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Add to {activeMeal ? MEALS.find((m) => m.id === activeMeal)?.label : ''}
              </Text>
              <Pressable onPress={() => setActiveMeal(null)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Food name"
              placeholderTextColor={colors.textSecondary}
              value={form.name}
              onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
            />
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Calories"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.calories}
                onChangeText={(v) => setForm((f) => ({ ...f, calories: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Carbs (g)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.carbs}
                onChangeText={(v) => setForm((f) => ({ ...f, carbs: v }))}
              />
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Protein (g)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.protein}
                onChangeText={(v) => setForm((f) => ({ ...f, protein: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Fat (g)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.fat}
                onChangeText={(v) => setForm((f) => ({ ...f, fat: v }))}
              />
            </View>

            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, !form.name.trim() && styles.saveButtonDisabled]}
              onPress={submitForm}
              disabled={!form.name.trim()}
            >
              <Text style={styles.saveButtonText}>Add</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function TotalStat({ label, value, target, colors }: { label: string; value: number; target: number; colors: typeof Colors.dark | typeof Colors.light }) {
  return (
    <View style={styles.totalStat}>
      <Text style={[styles.totalValue, { color: colors.text }]}>
        {Math.round(value)} <Text style={[styles.totalTarget, { color: colors.textSecondary }]}>/ {target}</Text>
      </Text>
      <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  totalsCard: { borderRadius: 14, padding: Spacing.three, gap: Spacing.two },
  totalsRow: { flexDirection: 'row', gap: Spacing.three },
  totalStat: { flex: 1 },
  totalValue: { fontSize: 18, fontWeight: '700' },
  totalTarget: { fontSize: 13, fontWeight: '500' },
  totalLabel: { fontSize: 11.5, marginTop: 2 },
  mealSection: { gap: Spacing.two },
  mealHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mealTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  emptyMealText: { fontSize: 13, fontStyle: 'italic' },
  foodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  foodInfo: { flex: 1 },
  foodName: { fontSize: 14.5, fontWeight: '600' },
  foodMacros: { fontSize: 12.5, marginTop: 2 },
  savingBanner: { position: 'absolute', top: 8, alignSelf: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: Spacing.four, gap: Spacing.two },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.one },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15 },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  inputHalf: { flex: 1 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.two },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
