// Food Log -- real logging against the live backend's /api/food/log,
// same meal structure (breakfast/lunch/dinner/snacks) as the web app's
// FoodLog.tsx. The backend's save endpoint replaces a whole day's meals
// object in one POST (not a per-item add), so every add/delete here
// fetches the current day, edits the one meal array in memory, and POSTs
// the full updated meals object back -- matching how the web app's own
// saveLog works.
//
// Full picker flow added 2026-12-15 (closing the gap flagged in
// CLAUDE.md's parity backlog): tapping "+" opens a search over the same
// 47-item reference database the web app ships (src/data/foodDatabase.ts,
// ported verbatim -- static data, no new native dependency), plus a real
// "My Foods" list backed by /api/custom-foods -- the same backend
// endpoint the web app's saved-foods picker already uses, previously
// unused by mobile. Picking a result opens a one-field "servings"
// confirm step that scales all five macros live before adding. "+ Custom
// Food" still falls through to a plain typed-macro form, now with an
// optional "Save to My Foods" checkbox so a frequently-eaten food
// doesn't need re-entering macros next time.

// Modal keyboard-avoidance fix (2026-12-15, Darren's live report on Food
// Log's "Add to Lunch/Dinner" sheet, same bug confirmed and fixed across
// every other bottom-sheet-style modal in the app that has a text field):
// the modal was a plain View with justifyContent:'flex-end', so nothing
// ever pushed its content above the keyboard once it opened -- the save
// button/lower fields would end up hidden underneath it. Wrapped the
// modal's outer View in a KeyboardAvoidingView (iOS: 'padding', Android:
// undefined -- Android's windowSoftInputMode already resizes the screen
// by default, so 'padding' there would double-shift the content).

import React, { useEffect, useState, useCallback, useMemo } from 'react';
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
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X, Search, Star, ChevronLeft } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { Colors, Spacing, CardShadow, TealGlow } from '../constants/theme';
import { FOOD_DATABASE, searchFoods, FoodItem as DbFoodItem } from '../data/foodDatabase';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

interface FoodItem {
  id?: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
}
type Meals = Record<MealType, FoodItem[]>;
interface Envelope<T> { success: boolean; data: T }

interface CustomFood {
  id: number;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
}

const MEALS: { id: MealType; label: string; emoji: string }[] = [
  { id: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { id: 'lunch', label: 'Lunch', emoji: '🥗' },
  { id: 'dinner', label: 'Dinner', emoji: '🍽️' },
  { id: 'snacks', label: 'Snacks', emoji: '🍎' },
];

const DAILY_TARGETS = { calories: 2000, carbs: 250, protein: 150, fat: 65, fiber: 30 };

const EMPTY_MEALS: Meals = { breakfast: [], lunch: [], dinner: [], snacks: [] };

type PickerView = 'search' | 'serving' | 'custom';
type ServingSource = { kind: 'db'; item: DbFoodItem } | { kind: 'custom'; item: CustomFood };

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

  // Picker modal state
  const [activeMeal, setActiveMeal] = useState<MealType | null>(null);
  const [pickerView, setPickerView] = useState<PickerView>('search');
  const [query, setQuery] = useState('');
  const [customFoods, setCustomFoods] = useState<CustomFood[]>([]);
  const [servingSource, setServingSource] = useState<ServingSource | null>(null);
  const [servings, setServings] = useState('1');
  const [form, setForm] = useState({ name: '', calories: '', carbs: '', protein: '', fat: '', fiber: '' });
  const [saveToMyFoods, setSaveToMyFoods] = useState(true);

  useEffect(() => {
    apiGet<Envelope<{ date: string; meals: Meals } | null>>(`/api/food/log?date=${today}`)
      .then((res) => setMeals(res?.data?.meals ?? EMPTY_MEALS))
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [today]);

  const loadCustomFoods = useCallback(() => {
    apiGet<Envelope<CustomFood[]>>('/api/custom-foods')
      .then((res) => setCustomFoods(res?.data ?? []))
      .catch(() => {});
  }, []);

  const persist = useCallback(
    async (nextMeals: Meals) => {
      setIsSaving(true);
      try {
        await apiPost('/api/food/log', { date: today, meals: nextMeals });
      } catch {
        // Fail soft -- UI already reflects the optimistic update.
      } finally {
        setIsSaving(false);
      }
    },
    [today],
  );

  const openPicker = (meal: MealType) => {
    setActiveMeal(meal);
    setPickerView('search');
    setQuery('');
    loadCustomFoods();
  };

  const closePicker = () => {
    setActiveMeal(null);
    setServingSource(null);
  };

  const addItemToMeal = (item: FoodItem) => {
    if (!activeMeal) return;
    const nextMeals = { ...meals, [activeMeal]: [...meals[activeMeal], item] };
    setMeals(nextMeals);
    closePicker();
    persist(nextMeals);
  };

  const openServingConfirm = (source: ServingSource) => {
    setServingSource(source);
    setServings('1');
    setPickerView('serving');
  };

  const confirmServing = () => {
    if (!servingSource) return;
    const mult = Number(servings) || 0;
    const base = servingSource.item;
    addItemToMeal({
      id: nextId(),
      name: base.name,
      calories: Math.round(base.calories * mult),
      carbs: Math.round(base.carbs * mult * 10) / 10,
      protein: Math.round(base.protein * mult * 10) / 10,
      fat: Math.round(base.fat * mult * 10) / 10,
      fiber: Math.round((base.fiber ?? 0) * mult * 10) / 10,
    });
  };

  const openCustomForm = () => {
    setForm({ name: '', calories: '', carbs: '', protein: '', fat: '', fiber: '' });
    setSaveToMyFoods(true);
    setPickerView('custom');
  };

  const submitCustomForm = async () => {
    if (!form.name.trim()) return;
    const item: FoodItem = {
      id: nextId(),
      name: form.name.trim(),
      calories: Number(form.calories) || 0,
      carbs: Number(form.carbs) || 0,
      protein: Number(form.protein) || 0,
      fat: Number(form.fat) || 0,
      fiber: Number(form.fiber) || 0,
    };
    if (saveToMyFoods) {
      apiPost('/api/custom-foods', {
        name: item.name,
        calories: item.calories,
        protein: item.protein,
        carbs: item.carbs,
        fat: item.fat,
        fiber: item.fiber,
      }).catch(() => {});
    }
    addItemToMeal(item);
  };

  const deleteCustomFood = (id: number) => {
    setCustomFoods((prev) => prev.filter((f) => f.id !== id));
    apiFetch(`/api/custom-foods/${id}`, { method: 'DELETE' }).catch(() => loadCustomFoods());
  };

  const deleteItem = (meal: MealType, id: string | undefined, index: number) => {
    const nextList = meals[meal].filter((item, i) => (id ? item.id !== id : i !== index));
    const nextMeals = { ...meals, [meal]: nextList };
    setMeals(nextMeals);
    persist(nextMeals);
  };

  const dbResults = useMemo(() => searchFoods(query).slice(0, 25), [query]);
  const myFoodsResults = useMemo(() => {
    if (!query.trim()) return customFoods;
    const q = query.toLowerCase();
    return customFoods.filter((f) => f.name.toLowerCase().includes(q));
  }, [customFoods, query]);

  const totals = (Object.keys(meals) as MealType[]).reduce(
    (acc, meal) => {
      meals[meal].forEach((item) => {
        acc.calories += item.calories || 0;
        acc.carbs += item.carbs || 0;
        acc.protein += item.protein || 0;
        acc.fat += item.fat || 0;
        acc.fiber += item.fiber || 0;
      });
      return acc;
    },
    { calories: 0, carbs: 0, protein: 0, fat: 0, fiber: 0 },
  );

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const mealLabel = activeMeal ? MEALS.find((m) => m.id === activeMeal)?.label : '';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={[styles.totalsCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.calorieRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Daily Summary</Text>
              <Text style={[styles.calorieBadge, { color: colors.accent, backgroundColor: `${colors.accent}1a` }]}>
                {Math.round(totals.calories)} / {DAILY_TARGETS.calories} kcal
              </Text>
            </View>
            {/* Real per-macro colors ported from web's own FoodLog.tsx macro
                bars (#60a5fa/#34d399/#fbbf24/#a78bfa) -- 2026-12-15, Darren's
                explicit "use a little more color... inspiration from the
                desktop app" request. Fiber is a real 4th tracked macro web
                has that mobile never tracked at all before this -- the data
                already existed in foodDatabase.ts, it just wasn't wired
                through the add/save/totals path. */}
            <MacroBar label="Protein" color="#60a5fa" value={totals.protein} target={DAILY_TARGETS.protein} colors={colors} />
            <MacroBar label="Carbs" color="#34d399" value={totals.carbs} target={DAILY_TARGETS.carbs} colors={colors} />
            <MacroBar label="Fat" color="#fbbf24" value={totals.fat} target={DAILY_TARGETS.fat} colors={colors} />
            <MacroBar label="Fiber" color="#a78bfa" value={totals.fiber} target={DAILY_TARGETS.fiber} colors={colors} />
          </View>

          {MEALS.map((meal) => (
            <View key={meal.id} style={styles.mealSection}>
              <View style={styles.mealHeader}>
                <Text style={[styles.mealTitle, { color: colors.text }]}>
                  {meal.emoji} {meal.label}
                </Text>
                <AnimatedPressable scaleTo={0.9} style={[styles.addButton, TealGlow, { backgroundColor: colors.accent }]} onPress={() => openPicker(meal.id)}>
                  <Plus size={20} color="#06161d" strokeWidth={2.5} />
                </AnimatedPressable>
              </View>

              {meals[meal.id].length === 0 ? (
                <Text style={[styles.emptyMealText, { color: colors.textSecondary }]}>Nothing logged yet</Text>
              ) : (
                meals[meal.id].map((item, index) => (
                  <View key={item.id ?? index} style={[styles.foodRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                    <View style={styles.foodInfo}>
                      <Text style={[styles.foodName, { color: colors.text }]}>{item.name}</Text>
                      <Text style={[styles.foodMacros, { color: colors.textSecondary }]}>
                        {item.calories} cal · {item.carbs}g carbs
                      </Text>
                    </View>
                    <Pressable onPress={() => deleteItem(meal.id, item.id, index)} hitSlop={8}>
                      <Trash2 size={18} color={colors.textSecondary} />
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

      <Modal visible={activeMeal !== null} transparent animationType="slide" onRequestClose={closePicker}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            {/* ---- Search / pick step ---- */}
            {pickerView === 'search' && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Add to {mealLabel}</Text>
                  <AnimatedPressable onPress={closePicker} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                    <X size={22} color={colors.text} strokeWidth={2.5} />
                  </AnimatedPressable>
                </View>
                <View style={[styles.searchBox, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <Search size={17} color={colors.textSecondary} />
                  <TextInput
                    style={[styles.searchInput, { color: colors.text }]}
                    placeholder="Search foods..."
                    placeholderTextColor={colors.textSecondary}
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                  />
                </View>
                <Pressable style={[styles.customFoodRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]} onPress={openCustomForm}>
                  <Plus size={17} color={colors.accent} />
                  <Text style={[styles.customFoodRowText, { color: colors.accent }]}>Custom Food</Text>
                </Pressable>

                <ScrollView showsVerticalScrollIndicator={false} style={styles.pickerResults} keyboardShouldPersistTaps="handled">
                  {myFoodsResults.length > 0 && (
                    <>
                      <Text style={[styles.resultsGroupLabel, { color: colors.textSecondary }]}>MY FOODS</Text>
                      {myFoodsResults.map((f) => (
                        <View key={`cf-${f.id}`} style={[styles.resultRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                          <Pressable style={styles.resultRowMain} onPress={() => openServingConfirm({ kind: 'custom', item: f })}>
                            <Star size={16} color={colors.accent} />
                            <View style={styles.resultInfo}>
                              <Text style={[styles.resultName, { color: colors.text }]}>{f.name}</Text>
                              <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>{f.calories} cal</Text>
                            </View>
                          </Pressable>
                          <Pressable onPress={() => deleteCustomFood(f.id)} hitSlop={8}>
                            <Trash2 size={16} color={colors.textSecondary} />
                          </Pressable>
                        </View>
                      ))}
                    </>
                  )}
                  <Text style={[styles.resultsGroupLabel, { color: colors.textSecondary }]}>FOOD DATABASE</Text>
                  {dbResults.map((f) => (
                    <Pressable key={f.id} style={[styles.resultRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]} onPress={() => openServingConfirm({ kind: 'db', item: f })}>
                      <View style={styles.resultRowMain}>
                        <View style={styles.resultInfo}>
                          <Text style={[styles.resultName, { color: colors.text }]}>{f.name}</Text>
                          <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>
                            {f.calories} cal · {f.servingSize}{f.servingUnit}
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                  {dbResults.length === 0 && myFoodsResults.length === 0 && (
                    <Text style={[styles.emptyMealText, { color: colors.textSecondary, marginTop: Spacing.two }]}>No matches -- try "Custom Food" above.</Text>
                  )}
                </ScrollView>
              </>
            )}

            {/* ---- Serving confirm step ---- */}
            {pickerView === 'serving' && servingSource && (
              <>
                <View style={styles.modalHeader}>
                  <Pressable onPress={() => setPickerView('search')} hitSlop={8} style={styles.backRow}>
                    <ChevronLeft size={20} color={colors.textSecondary} />
                    <Text style={[styles.modalTitle, { color: colors.text }]}>{servingSource.item.name}</Text>
                  </Pressable>
                  <AnimatedPressable onPress={closePicker} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                    <X size={22} color={colors.text} strokeWidth={2.5} />
                  </AnimatedPressable>
                </View>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                  placeholder="Servings"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={servings}
                  onChangeText={setServings}
                  autoFocus
                />
                <View style={[styles.previewCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <Text style={[styles.previewText, { color: colors.text }]}>
                    {Math.round(servingSource.item.calories * (Number(servings) || 0))} cal
                  </Text>
                  <Text style={[styles.previewMacros, { color: colors.textSecondary }]}>
                    {Math.round(servingSource.item.carbs * (Number(servings) || 0) * 10) / 10}g carbs ·{' '}
                    {Math.round(servingSource.item.protein * (Number(servings) || 0) * 10) / 10}g protein ·{' '}
                    {Math.round(servingSource.item.fat * (Number(servings) || 0) * 10) / 10}g fat
                  </Text>
                </View>
                <Pressable
                  style={[styles.saveButton, { backgroundColor: colors.accent }, !Number(servings) && styles.saveButtonDisabled]}
                  onPress={confirmServing}
                  disabled={!Number(servings)}
                >
                  <Text style={styles.saveButtonText}>Add</Text>
                </Pressable>
              </>
            )}

            {/* ---- Custom food form step ---- */}
            {pickerView === 'custom' && (
              <>
                <View style={styles.modalHeader}>
                  <Pressable onPress={() => setPickerView('search')} hitSlop={8} style={styles.backRow}>
                    <ChevronLeft size={20} color={colors.textSecondary} />
                    <Text style={[styles.modalTitle, { color: colors.text }]}>Custom Food</Text>
                  </Pressable>
                  <AnimatedPressable onPress={closePicker} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                    <X size={22} color={colors.text} strokeWidth={2.5} />
                  </AnimatedPressable>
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
                <TextInput
                  style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                  placeholder="Fiber (g, optional)"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={form.fiber}
                  onChangeText={(v) => setForm((f) => ({ ...f, fiber: v }))}
                />

                <Pressable style={styles.checkboxRow} onPress={() => setSaveToMyFoods((v) => !v)}>
                  <View style={[styles.checkbox, { borderColor: colors.accent }, saveToMyFoods && { backgroundColor: colors.accent }]} />
                  <Text style={[styles.checkboxLabel, { color: colors.textSecondary }]}>Save to My Foods for next time</Text>
                </Pressable>

                <Pressable
                  style={[styles.saveButton, { backgroundColor: colors.accent }, !form.name.trim() && styles.saveButtonDisabled]}
                  onPress={submitCustomForm}
                  disabled={!form.name.trim()}
                >
                  <Text style={styles.saveButtonText}>Add</Text>
                </Pressable>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function MacroBar({
  label,
  color,
  value,
  target,
  colors,
}: {
  label: string;
  color: string;
  value: number;
  target: number;
  colors: typeof Colors.dark | typeof Colors.light;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <View style={styles.macroRow}>
      <View style={styles.macroMeta}>
        <Text style={[styles.macroLabel, { color }]}>{label}</Text>
        <Text style={[styles.macroValue, { color: colors.textSecondary }]}>
          {Math.round(value)}g / {target}g
        </Text>
      </View>
      <View style={[styles.macroBarTrack, { backgroundColor: colors.backgroundSelected }]}>
        <View style={[styles.macroBarFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  totalsCard: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  calorieRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  calorieBadge: { fontSize: 12.5, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  macroRow: { gap: 4 },
  macroMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  macroLabel: { fontSize: 12.5, fontWeight: '700' },
  macroValue: { fontSize: 11.5 },
  macroBarTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  macroBarFill: { height: '100%', borderRadius: 3 },
  mealSection: { gap: Spacing.two },
  mealHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mealTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyMealText: { fontSize: 13, fontStyle: 'italic' },
  foodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  foodInfo: { flex: 1 },
  foodName: { fontSize: 14.5, fontWeight: '600' },
  foodMacros: { fontSize: 12.5, marginTop: 4 },
  savingBanner: { position: 'absolute', top: 8, alignSelf: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, gap: Spacing.two, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.one },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15 },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  inputHalf: { flex: 1 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.two },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: 10 },
  searchInput: { flex: 1, fontSize: 15 },
  customFoodRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: 12 },
  customFoodRowText: { fontSize: 14, fontWeight: '600' },
  pickerResults: { maxHeight: 340 },
  resultsGroupLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: Spacing.two, marginBottom: 6 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: 10, marginBottom: 6 },
  resultRowMain: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 14, fontWeight: '600' },
  resultMeta: { fontSize: 12, marginTop: 1 },
  previewCard: { borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
  previewText: { fontSize: 18, fontWeight: '700' },
  previewMacros: { fontSize: 12.5 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 2 },
  checkboxLabel: { fontSize: 13 },
});
