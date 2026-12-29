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
// button/lower fields would end up hidden underneath it. Originally
// wrapped the modal's outer View in a KeyboardAvoidingView.
//
// REPLACED 2026-12-16 (Darren, two live rounds in a row, same screen):
// first report was a visible "squeeze then expand" animation glitch
// every time this modal opened; a fix that moved the search field's
// autoFocus to the Modal's own onShow callback (avoiding a race with
// the keyboard's own entrance animation) did NOT fully resolve it, and
// a second report added a real functional bug on top: "the close
// button in the upper right does not work when it's slid up [the
// keyboard being shown], meaning you can't exit the expanded food log
// entry card unless you press Enter on the keyboard." Both symptoms
// point at the same real cause: KeyboardAvoidingView's 'padding'
// behavior doesn't just shift the view -- it triggers its OWN internal
// layout reflow (padding insertion) each time the keyboard's frame
// changes, running on a SEPARATE timer/measurement pass from the
// Modal's native slide-in and the keyboard's own native animation. Three
// independent animations racing for the same screen region is exactly
// what reads as "squeeze then expand," and the brief window where RN
// is still recomputing that reflow is a known source of stale touch
// targets -- a tap landing in that window can be swallowed entirely,
// which is consistent with the X button only ever working once the
// keyboard (and the reflow it triggers) has fully settled.
//
// Fixed by removing KeyboardAvoidingView from this modal entirely and
// tracking the keyboard's real height directly via Keyboard.addListener
// (keyboardWillShow/Hide on iOS -- pre-emptive, fires before the
// keyboard animation starts, so the content shift can run in sync with
// it rather than reacting after the fact; keyboardDidShow/Hide on
// Android, since the iOS-only "will" events never fire there). That
// height becomes a single, directly-controlled paddingBottom on the
// overlay -- one deliberate state update per keyboard transition,
// instead of KeyboardAvoidingView's own internal heuristics repeatedly
// recomputing layout as the keyboard's frame reports intermediate
// values during its animation.

// Full parity audit against web's real FoodLog.tsx, 2026-12-16 (same
// page-by-page series as Activity Log). Real gaps found and closed:
// (1) no date navigation at all -- web scopes the whole page to a
// navigable currentDate with prev/next-day arrows, same pattern as
// Activity Log's own fix in this series; (2) meal cards couldn't
// collapse/expand (web's expandedMeals, tap header to toggle); (3) no
// way to edit an already-logged entry -- web has a real pencil-icon
// edit flow (startEditEntry), mobile only had delete; (4) no real
// per-entry loggedAt timestamp (web stamps and displays one, same
// "no estimates, ever" discipline as Activity Log's logged_at: shown
// only when present, never backfilled for older entries); (5) no
// category chips in the food search (web: Proteins/Grains/etc.);
// (6) no macro-pie breakdown (web's SVG donut + legend, same buildArc
// math ported here with react-native-svg, already a dependency); (7) a
// failed save degraded completely silently -- web shows a dismissable
// error banner; mobile's persist() just swallowed the error. One
// deliberate simplification, noted rather than silently cut: web's
// edit flow re-selects the original FOOD_DATABASE item so servings can
// be re-scaled from its real per-serving values; mobile's FoodItem
// never tracked which database item (or servings multiplier) an entry
// came from, only its final computed macros -- so edit here opens the
// same custom-food form pre-filled with the entry's current values
// directly, which still lets every real field be corrected, just
// without a servings-multiplier re-scale step for a database-sourced
// entry. Toasts (web's react-toastify) were not ported -- there is no
// toast primitive anywhere else in this app yet, and adding one is a
// cross-cutting change bigger than this one screen; the new error
// banner covers the one case (a failed save) that actually needs
// visible feedback.

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  Platform,
  Keyboard,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Text as SvgText } from 'react-native-svg';
import { Plus, Trash2, X, Search, Star, ChevronLeft, ChevronRight, Pencil, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { confirmSuccess } from '../utils/haptics';
import AnimatedPressable from './animated-pressable';
import { Spacing, CardShadow, tealGlowFor, type ThemePalette } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from './scaled-text';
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
  // Real per-entry logged time, same discipline as Activity Log's
  // logged_at: set once when an entry is created, preserved (never
  // re-stamped) on edit, and simply absent (never backfilled) for an
  // entry logged before this shipped.
  loggedAt?: string;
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

const MEALS: { id: MealType; labelKey: string; emoji: string }[] = [
  { id: 'breakfast', labelKey: 'mealBreakfast', emoji: '🍳' },
  { id: 'lunch', labelKey: 'mealLunch', emoji: '🥗' },
  { id: 'dinner', labelKey: 'mealDinner', emoji: '🍽️' },
  { id: 'snacks', labelKey: 'mealSnacks', emoji: '🍎' },
];

const DAILY_TARGETS = { calories: 2000, carbs: 250, protein: 150, fat: 65, fiber: 30 };

const EMPTY_MEALS: Meals = { breakfast: [], lunch: [], dinner: [], snacks: [] };

type PickerView = 'search' | 'serving' | 'custom';
type ServingSource = { kind: 'db'; item: DbFoodItem } | { kind: 'custom'; item: CustomFood };

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function nextId(): string {
  return `f${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

// Same arc-building math as web's FoodLog.tsx buildArc -- a simple pie
// wedge from one cumulative-percent point to the next, around a 100x100
// viewBox circle of radius 40.
function buildArc(start: number, end: number): string {
  const toRad = (p: number) => p * 2 * Math.PI - Math.PI / 2;
  const r = 40;
  const cx = 50;
  const cy = 50;
  const x1 = cx + r * Math.cos(toRad(start));
  const y1 = cy + r * Math.sin(toRad(start));
  const x2 = cx + r * Math.cos(toRad(end));
  const y2 = cy + r * Math.sin(toRad(end));
  const large = end - start > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
}

export default function FoodLogScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const [currentDate, setCurrentDate] = useState(() => new Date());
  const today = formatDateStr(currentDate);
  const isToday = today === formatDateStr(new Date());
  const changeDate = (deltaDays: number) => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + deltaDays);
    setCurrentDate(d);
  };

  const [meals, setMeals] = useState<Meals>(EMPTY_MEALS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [expandedMeals, setExpandedMeals] = useState<Record<MealType, boolean>>({
    breakfast: true, lunch: true, dinner: true, snacks: true,
  });

  // Picker modal state
  const [activeMeal, setActiveMeal] = useState<MealType | null>(null);
  const [pickerView, setPickerView] = useState<PickerView>('search');
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [customFoods, setCustomFoods] = useState<CustomFood[]>([]);
  const [servingSource, setServingSource] = useState<ServingSource | null>(null);
  const [servings, setServings] = useState('1');
  const [form, setForm] = useState({ name: '', calories: '', carbs: '', protein: '', fat: '', fiber: '' });
  const [saveToMyFoods, setSaveToMyFoods] = useState(true);
  // Set when the modal was opened to edit an existing entry rather than
  // add a new one -- submitCustomForm replaces this entry in place
  // (same id, loggedAt preserved) instead of appending.
  const [editingEntry, setEditingEntry] = useState<{ meal: MealType; id?: string; index: number } | null>(null);
  // Darren, live: "the buttons are squeezed... seem to expand to
  // normal size during scrolling, something's going on with the
  // animation." Real cause: the search field's `autoFocus` fired the
  // instant this modal mounted, racing the Modal's own
  // animationType="slide" transition -- the keyboard's own slide-up
  // animation and KeyboardAvoidingView's padding recalculation ran
  // concurrently with the sheet still sliding into place, which is
  // exactly the kind of transient layout squeeze-then-settle Darren
  // described (and why it looked "normal" again after anything forced
  // a relayout, like scrolling). Fixed by moving the focus to the
  // Modal's own onShow callback (fires once the native presentation
  // animation has actually finished) instead of autoFocus (fires on
  // mount, before any animation has settled).
  const searchInputRef = useRef<any>(null);

  // Real keyboard-height tracking, replacing KeyboardAvoidingView for
  // this modal -- see the top-of-file comment for why. 2026-12-16,
  // Darren's live follow-up ("still squeezing... specifically on the
  // second movement after clicking plus when the keyboard pops up"):
  // the first attempt (paddingBottom on the flex:1 overlay) fixed the
  // open-animation race but introduced a NEW squeeze of its own --
  // see the comment above modalCardTranslateY for the real cause and
  // fix. keyboardHeight itself is kept only as a plain number for the
  // non-animated bits (none currently), the actual shift lives in the
  // Animated.Value below.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const modalCardTranslateY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      Animated.timing(modalCardTranslateY, {
        toValue: -e.endCoordinates.height,
        duration: e.duration || 250,
        useNativeDriver: true,
      }).start();
    });
    const hideSub = Keyboard.addListener(hideEvent, (e) => {
      setKeyboardHeight(0);
      Animated.timing(modalCardTranslateY, {
        toValue: 0,
        duration: e?.duration || 250,
        useNativeDriver: true,
      }).start();
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    apiGet<Envelope<{ date: string; meals: Meals } | null>>(`/api/food/log?date=${today}`)
      .then((res) => { if (!cancelled) setMeals(res?.data?.meals ?? EMPTY_MEALS); })
      .catch(() => { if (!cancelled) setMeals(EMPTY_MEALS); })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [today]);

  const loadCustomFoods = useCallback(() => {
    apiGet<Envelope<CustomFood[]>>('/api/custom-foods')
      .then((res) => setCustomFoods(res?.data ?? []))
      .catch(() => {});
  }, []);

  const persist = useCallback(
    async (nextMeals: Meals) => {
      const previous = meals;
      setIsSaving(true);
      try {
        await apiPost('/api/food/log', { date: today, meals: nextMeals });
        setSaveError(null);
      } catch {
        // Real failed-save feedback, matching web's own saveError banner
        // -- previously silent here, so a failed save left the UI
        // showing an entry that was never actually persisted.
        setMeals(previous);
        setSaveError(t('flCouldNotSave'));
      } finally {
        setIsSaving(false);
      }
    },
    [today, meals],
  );

  const openPicker = (meal: MealType) => {
    setActiveMeal(meal);
    setPickerView('search');
    setQuery('');
    setActiveCategory('All');
    setEditingEntry(null);
    loadCustomFoods();
  };

  const closePicker = () => {
    setActiveMeal(null);
    setServingSource(null);
    setEditingEntry(null);
  };

  const addItemToMeal = (item: FoodItem) => {
    if (!activeMeal) return;
    const nextMeals = { ...meals, [activeMeal]: [...meals[activeMeal], item] };
    setMeals(nextMeals);
    closePicker();
    persist(nextMeals);
    confirmSuccess();
  };

  const replaceItemInMeal = (meal: MealType, index: number, item: FoodItem) => {
    const nextList = meals[meal].map((e, i) => (i === index ? item : e));
    const nextMeals = { ...meals, [meal]: nextList };
    setMeals(nextMeals);
    closePicker();
    persist(nextMeals);
    confirmSuccess();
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
      loggedAt: new Date().toISOString(),
    });
  };

  const openCustomForm = () => {
    setForm({ name: '', calories: '', carbs: '', protein: '', fat: '', fiber: '' });
    setSaveToMyFoods(true);
    setEditingEntry(null);
    setPickerView('custom');
  };

  // Opens the same custom-food form pre-filled with an existing entry's
  // current values so it can be corrected in place, instead of the only
  // prior option (delete, then re-add from scratch). See the top-of-file
  // comment for why this always goes through the custom-form path
  // rather than re-selecting a database item.
  const startEdit = (meal: MealType, item: FoodItem, index: number) => {
    setActiveMeal(meal);
    setEditingEntry({ meal, id: item.id, index });
    setForm({
      name: item.name,
      calories: `${item.calories}`,
      carbs: `${item.carbs}`,
      protein: `${item.protein}`,
      fat: `${item.fat}`,
      fiber: `${item.fiber ?? ''}`,
    });
    setSaveToMyFoods(false);
    setPickerView('custom');
  };

  const submitCustomForm = async () => {
    if (!form.name.trim()) return;
    const existing = editingEntry ? meals[editingEntry.meal][editingEntry.index] : undefined;
    const item: FoodItem = {
      id: existing?.id ?? nextId(),
      name: form.name.trim(),
      calories: Number(form.calories) || 0,
      carbs: Number(form.carbs) || 0,
      protein: Number(form.protein) || 0,
      fat: Number(form.fat) || 0,
      fiber: Number(form.fiber) || 0,
      loggedAt: existing?.loggedAt ?? new Date().toISOString(),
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
    if (editingEntry) {
      replaceItemInMeal(editingEntry.meal, editingEntry.index, item);
    } else {
      addItemToMeal(item);
    }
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

  const dbResults = useMemo(() => {
    const results = searchFoods(query);
    const filtered = activeCategory === 'All' ? results : results.filter((f) => f.category === activeCategory);
    return filtered.slice(0, 25);
  }, [query, activeCategory]);
  const myFoodsResults = useMemo(() => {
    if (!query.trim()) return customFoods;
    const q = query.toLowerCase();
    return customFoods.filter((f) => f.name.toLowerCase().includes(q));
  }, [customFoods, query]);
  const categories = useMemo(() => ['All', ...Array.from(new Set(FOOD_DATABASE.map((f) => f.category)))], []);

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
  const mealTotals = (meal: MealType) => {
    const entries = meals[meal];
    return {
      calories: Math.round(entries.reduce((s, e) => s + (e.calories || 0), 0)),
      protein: Math.round(entries.reduce((s, e) => s + (e.protein || 0), 0)),
    };
  };

  // Macro pie breakdown -- same protein-4/carbs-4/fat-9 kcal weighting
  // as web's own FoodLog.tsx, so the two apps agree on the split.
  const macroTotal = totals.protein * 4 + totals.carbs * 4 + totals.fat * 9;
  const pPct = macroTotal > 0 ? (totals.protein * 4) / macroTotal : 0;
  const cPct = macroTotal > 0 ? (totals.carbs * 4) / macroTotal : 0;
  const fPct = macroTotal > 0 ? (totals.fat * 9) / macroTotal : 0;

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const mealLabel = activeMeal ? t(MEALS.find((m) => m.id === activeMeal)?.labelKey ?? 'mealBreakfast') : '';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* Date navigation, 2026-12-16 parity pass -- same pattern as
              Activity Log's own fix in this series. */}
          <View style={styles.dateNav}>
            <AnimatedPressable scaleTo={0.9} onPress={() => changeDate(-1)} hitSlop={8} style={styles.navArrow}>
              <ChevronLeft size={22} color={colors.text} />
            </AnimatedPressable>
            <Text style={[styles.dateLabel, { color: colors.text }]}>
              {isToday ? t('alTodayPrefix') : ''}
              {currentDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
            </Text>
            <AnimatedPressable scaleTo={0.9} onPress={() => changeDate(1)} hitSlop={8} disabled={isToday} style={[styles.navArrow, isToday && { opacity: 0.3 }]}>
              <ChevronRight size={22} color={colors.text} />
            </AnimatedPressable>
          </View>

          {saveError && (
            <View style={[styles.errorBanner, { backgroundColor: 'rgba(244,67,54,0.12)', borderColor: 'rgba(244,67,54,0.35)' }]}>
              <AlertCircle size={16} color="#f44336" />
              <Text style={[styles.errorBannerText, { color: '#f44336' }]}>{saveError}</Text>
              <Pressable onPress={() => setSaveError(null)} hitSlop={8}>
                <X size={14} color="#f44336" />
              </Pressable>
            </View>
          )}

          <View style={[styles.totalsCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.calorieRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('flDailySummary')}</Text>
              <Text style={[styles.calorieBadge, { color: colors.accent, backgroundColor: `${colors.accent}1a` }]}>
                {t('flKcalBadge', { used: String(Math.round(totals.calories)), target: String(DAILY_TARGETS.calories) })}
              </Text>
            </View>
            <MacroBar label={t('macroProtein')} color="#60a5fa" value={totals.protein} target={DAILY_TARGETS.protein} colors={colors} />
            <MacroBar label={t('macroCarbs')} color="#34d399" value={totals.carbs} target={DAILY_TARGETS.carbs} colors={colors} />
            <MacroBar label={t('macroFat')} color="#fbbf24" value={totals.fat} target={DAILY_TARGETS.fat} colors={colors} />
            <MacroBar label={t('macroFiber')} color="#a78bfa" value={totals.fiber} target={DAILY_TARGETS.fiber} colors={colors} />

            {/* Macro pie, ported from web's own SVG donut -- same
                buildArc math, same protein/carbs/fat split. */}
            <View style={styles.pieRow}>
              <Svg width={84} height={84} viewBox="0 0 100 100">
                {macroTotal === 0 ? (
                  <Circle cx="50" cy="50" r="40" fill={colors.backgroundSelected} />
                ) : (
                  <>
                    <Path d={buildArc(0, pPct)} fill="#60a5fa" />
                    <Path d={buildArc(pPct, pPct + cPct)} fill="#34d399" />
                    <Path d={buildArc(pPct + cPct, pPct + cPct + fPct)} fill="#fbbf24" />
                    <Circle cx="50" cy="50" r="24" fill={colors.backgroundElement} />
                  </>
                )}
                <SvgText x="50" y="51" textAnchor="middle" fill={colors.text} fontSize="9" fontWeight="600">
                  {macroTotal > 0 ? `${Math.round(macroTotal)} cal` : t('flNoData')}
                </SvgText>
              </Svg>
              <View style={styles.pieLegend}>
                <LegendRow color="#60a5fa" label={t('flPctLabel', { label: t('macroProtein'), pct: String(Math.round(pPct * 100)) })} colors={colors} />
                <LegendRow color="#34d399" label={t('flPctLabel', { label: t('macroCarbs'), pct: String(Math.round(cPct * 100)) })} colors={colors} />
                <LegendRow color="#fbbf24" label={t('flPctLabel', { label: t('macroFat'), pct: String(Math.round(fPct * 100)) })} colors={colors} />
              </View>
            </View>
          </View>

          {MEALS.map((meal) => {
            const isExpanded = expandedMeals[meal.id];
            const mt = mealTotals(meal.id);
            return (
              <View key={meal.id} style={styles.mealSection}>
                <Pressable
                  style={styles.mealHeader}
                  onPress={() => setExpandedMeals((prev) => ({ ...prev, [meal.id]: !prev[meal.id] }))}
                >
                  <View style={styles.mealTitleGroup}>
                    <Text style={[styles.mealTitle, { color: colors.text }]}>
                      {meal.emoji} {t(meal.labelKey)}
                    </Text>
                    <Text style={[styles.mealBadge, { color: colors.textSecondary }]}>
                      {t('flMealBadge', { cal: String(mt.calories), protein: String(mt.protein) })}
                    </Text>
                  </View>
                  <View style={styles.mealActions}>
                    <AnimatedPressable scaleTo={0.9} style={[styles.addButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]} onPress={() => openPicker(meal.id)}>
                      <Plus size={20} color="#06161d" strokeWidth={2.5} />
                    </AnimatedPressable>
                    {isExpanded ? <ChevronUp size={18} color={colors.textSecondary} /> : <ChevronDown size={18} color={colors.textSecondary} />}
                  </View>
                </Pressable>

                {isExpanded && (
                  meals[meal.id].length === 0 ? (
                    <Text style={[styles.emptyMealText, { color: colors.textSecondary }]}>{t('flNothingLoggedYet')}</Text>
                  ) : (
                    meals[meal.id].map((item, index) => (
                      <View key={item.id ?? index} style={[styles.foodRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                        <View style={styles.foodInfo}>
                          <View style={styles.foodNameRow}>
                            <Text style={[styles.foodName, { color: colors.text }]}>{item.name}</Text>
                            {!!item.loggedAt && (
                              <Text style={[styles.foodLoggedAt, { color: colors.textSecondary }]}>
                                {new Date(item.loggedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                              </Text>
                            )}
                          </View>
                          <Text style={[styles.foodMacros, { color: colors.textSecondary }]}>
                            {t('flCalMacros', { cal: String(item.calories), carbs: String(item.carbs), protein: String(item.protein), fat: String(item.fat) })}
                          </Text>
                        </View>
                        <View style={styles.foodRowActions}>
                          <Pressable onPress={() => startEdit(meal.id, item, index)} hitSlop={8}>
                            <Pencil size={16} color={colors.textSecondary} />
                          </Pressable>
                          <Pressable onPress={() => deleteItem(meal.id, item.id, index)} hitSlop={8}>
                            <Trash2 size={18} color={colors.textSecondary} />
                          </Pressable>
                        </View>
                      </View>
                    ))
                  )
                )}
              </View>
            );
          })}
        </ScrollView>

        {isSaving && (
          <View style={styles.savingBanner}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        )}
      </SafeAreaView>

      <Modal visible={activeMeal !== null} transparent animationType="slide" onRequestClose={closePicker} onShow={() => { if (pickerView === 'search') searchInputRef.current?.focus(); }}>
        <View style={styles.modalOverlay}>
          <Animated.View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder, transform: [{ translateY: modalCardTranslateY }] }]}>
            {/* ---- Search / pick step ---- */}
            {pickerView === 'search' && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>{t('flAddTo', { meal: mealLabel })}</Text>
                  <AnimatedPressable onPress={closePicker} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                    <X size={22} color={colors.text} strokeWidth={2.5} />
                  </AnimatedPressable>
                </View>
                <View style={[styles.searchBox, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <Search size={17} color={colors.textSecondary} />
                  <TextInput
                    ref={searchInputRef}
                    style={[styles.searchInput, { color: colors.text }]}
                    placeholder={t('flSearchFoods')}
                    placeholderTextColor={colors.textSecondary}
                    value={query}
                    onChangeText={setQuery}
                  />
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categoryRow}>
                  {categories.map((cat) => (
                    <AnimatedPressable
                      key={cat}
                      scaleTo={0.94}
                      style={[
                        styles.categoryChip,
                        { borderColor: colors.cardBorder },
                        activeCategory === cat && { backgroundColor: colors.accent, borderColor: colors.accent },
                      ]}
                      onPress={() => setActiveCategory(cat)}
                    >
                      <Text style={[styles.categoryChipText, { color: activeCategory === cat ? '#06161d' : colors.textSecondary }]}>{cat}</Text>
                    </AnimatedPressable>
                  ))}
                </ScrollView>

                <Pressable style={[styles.customFoodRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]} onPress={openCustomForm}>
                  <Plus size={17} color={colors.accent} />
                  <Text style={[styles.customFoodRowText, { color: colors.accent }]}>{t('flCustomFood')}</Text>
                </Pressable>

                <ScrollView showsVerticalScrollIndicator={false} style={styles.pickerResults} keyboardShouldPersistTaps="handled">
                  {myFoodsResults.length > 0 && (
                    <>
                      <Text style={[styles.resultsGroupLabel, { color: colors.textSecondary }]}>{t('flMyFoods')}</Text>
                      {myFoodsResults.map((f) => (
                        <View key={`cf-${f.id}`} style={[styles.resultRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                          <Pressable style={styles.resultRowMain} onPress={() => openServingConfirm({ kind: 'custom', item: f })}>
                            <Star size={16} color={colors.accent} />
                            <View style={styles.resultInfo}>
                              <Text style={[styles.resultName, { color: colors.text }]}>{f.name}</Text>
                              <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>
                                {t('flResultMeta', { cal: String(f.calories), protein: String(f.protein), carbs: String(f.carbs), fat: String(f.fat) })}
                              </Text>
                            </View>
                          </Pressable>
                          <Pressable onPress={() => deleteCustomFood(f.id)} hitSlop={8}>
                            <Trash2 size={16} color={colors.textSecondary} />
                          </Pressable>
                        </View>
                      ))}
                    </>
                  )}
                  <Text style={[styles.resultsGroupLabel, { color: colors.textSecondary }]}>{t('flFoodDatabase')}</Text>
                  {dbResults.map((f) => (
                    <Pressable key={f.id} style={[styles.resultRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]} onPress={() => openServingConfirm({ kind: 'db', item: f })}>
                      <View style={styles.resultRowMain}>
                        <View style={styles.resultInfo}>
                          <Text style={[styles.resultName, { color: colors.text }]}>{f.name}</Text>
                          <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>
                            {t('flResultMetaServing', { cal: String(f.calories), size: String(f.servingSize), unit: f.servingUnit, protein: String(f.protein), carbs: String(f.carbs), fat: String(f.fat) })}
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                  {dbResults.length === 0 && myFoodsResults.length === 0 && (
                    <Text style={[styles.emptyMealText, { color: colors.textSecondary, marginTop: Spacing.two }]}>{t('flNoMatches')}</Text>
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
                  placeholder={t('flServingsPlaceholder')}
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
                    {t('flPreviewMacros', {
                      carbs: String(Math.round(servingSource.item.carbs * (Number(servings) || 0) * 10) / 10),
                      protein: String(Math.round(servingSource.item.protein * (Number(servings) || 0) * 10) / 10),
                      fat: String(Math.round(servingSource.item.fat * (Number(servings) || 0) * 10) / 10),
                    })}
                  </Text>
                </View>
                <Pressable
                  style={[styles.saveButton, { backgroundColor: colors.accent }, !Number(servings) && styles.saveButtonDisabled]}
                  onPress={confirmServing}
                  disabled={!Number(servings)}
                >
                  <Text style={styles.saveButtonText}>{t('alAdd')}</Text>
                </Pressable>
              </>
            )}

            {/* ---- Custom food form step (also the edit-entry form) ---- */}
            {pickerView === 'custom' && (
              <>
                <View style={styles.modalHeader}>
                  <Pressable onPress={() => (editingEntry ? closePicker() : setPickerView('search'))} hitSlop={8} style={styles.backRow}>
                    <ChevronLeft size={20} color={colors.textSecondary} />
                    <Text style={[styles.modalTitle, { color: colors.text }]}>{editingEntry ? t('flEditFood') : t('flCustomFood')}</Text>
                  </Pressable>
                  <AnimatedPressable onPress={closePicker} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                    <X size={22} color={colors.text} strokeWidth={2.5} />
                  </AnimatedPressable>
                </View>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                  placeholder={t('flFoodName')}
                  placeholderTextColor={colors.textSecondary}
                  value={form.name}
                  onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
                />
                <View style={styles.formRow}>
                  <TextInput
                    style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                    placeholder={t('flCaloriesPlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={form.calories}
                    onChangeText={(v) => setForm((f) => ({ ...f, calories: v }))}
                  />
                  <TextInput
                    style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                    placeholder={t('flCarbsG')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={form.carbs}
                    onChangeText={(v) => setForm((f) => ({ ...f, carbs: v }))}
                  />
                </View>
                <View style={styles.formRow}>
                  <TextInput
                    style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                    placeholder={t('flProteinG')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={form.protein}
                    onChangeText={(v) => setForm((f) => ({ ...f, protein: v }))}
                  />
                  <TextInput
                    style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                    placeholder={t('flFatG')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={form.fat}
                    onChangeText={(v) => setForm((f) => ({ ...f, fat: v }))}
                  />
                </View>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                  placeholder={t('flFiberGOptional')}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={form.fiber}
                  onChangeText={(v) => setForm((f) => ({ ...f, fiber: v }))}
                />

                <Pressable style={styles.checkboxRow} onPress={() => setSaveToMyFoods((v) => !v)}>
                  <View style={[styles.checkbox, { borderColor: colors.accent }, saveToMyFoods && { backgroundColor: colors.accent }]} />
                  <Text style={[styles.checkboxLabel, { color: colors.textSecondary }]}>{t('flSaveToMyFoods')}</Text>
                </Pressable>

                <Pressable
                  style={[styles.saveButton, { backgroundColor: colors.accent }, !form.name.trim() && styles.saveButtonDisabled]}
                  onPress={submitCustomForm}
                  disabled={!form.name.trim()}
                >
                  <Text style={styles.saveButtonText}>{editingEntry ? t('slSaveChanges') : t('alAdd')}</Text>
                </Pressable>
              </>
            )}
          </Animated.View>
        </View>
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
  colors: ThemePalette;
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

function LegendRow({ color, label, colors }: { color: string; label: string; colors: ThemePalette }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={[styles.legendText, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  dateNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navArrow: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dateLabel: { fontSize: 15, fontWeight: '700' },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  errorBannerText: { flex: 1, fontSize: 12.5, fontWeight: '600' },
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
  pieRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginTop: 4 },
  pieLegend: { flex: 1, gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12 },
  mealSection: { gap: Spacing.two },
  mealHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mealTitleGroup: { flex: 1, gap: 2 },
  mealTitle: { fontSize: 16, fontWeight: '700' },
  mealBadge: { fontSize: 11.5 },
  mealActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyMealText: { fontSize: 13, fontStyle: 'italic' },
  foodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  foodInfo: { flex: 1 },
  foodNameRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  foodName: { fontSize: 14.5, fontWeight: '600' },
  foodLoggedAt: { fontSize: 11 },
  foodMacros: { fontSize: 12, marginTop: 4 },
  foodRowActions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginLeft: Spacing.two },
  savingBanner: { position: 'absolute', top: 8, alignSelf: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  // Darren, live: "the buttons are squished at the top" (Add to
  // Dinner's title/close row). Gave the sheet real top breathing room
  // -- paddingTop bumped past the uniform Spacing.four the other
  // sides still use -- and widened modalHeader's own bottom margin so
  // the title doesn't read as crammed against the rounded top edge.
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, paddingTop: Spacing.five, paddingHorizontal: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.two, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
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
  categoryScroll: { marginTop: 6, marginBottom: 2 },
  categoryRow: { gap: 6, paddingVertical: 2 },
  categoryChip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  categoryChipText: { fontSize: 12, fontWeight: '600' },
  customFoodRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: 12 },
  customFoodRowText: { fontSize: 14, fontWeight: '600' },
  pickerResults: { maxHeight: 300 },
  resultsGroupLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: Spacing.two, marginBottom: 6 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: 10, marginBottom: 6 },
  resultRowMain: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 14, fontWeight: '600' },
  resultMeta: { fontSize: 11.5, marginTop: 1 },
  previewCard: { borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
  previewText: { fontSize: 18, fontWeight: '700' },
  previewMacros: { fontSize: 12.5 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 2 },
  checkboxLabel: { fontSize: 13 },
});
