// Daily Progress -- real checklist + sub-goals against the live
// backend, same fixed item catalog as the web app's DailyProgress.tsx.
// Two checklist items (eat_breakfast, track_carbs) are derived from the
// real Food Log for whichever date is selected, rather than manually
// toggled, same reasoning as the web app: no point ticking a box AND
// logging the meal separately when the data already exists.
//
// Date navigation added 2026-12-15 (parity re-audit): web lets the
// patient page back through a rolling 7-day strip (and a single
// prev/next-day arrow pair) to review or fill in a past day; mobile
// previously only ever showed today, with no way to see or edit an
// earlier day's checklist at all -- a real, confirmed gap, not a
// cosmetic one. Also closed in the same pass: the SUBGOAL_CATALOG was
// missing web's 4th sub-goal ("Swap one processed meal for a whole
// food option") -- mobile only had 3 of 4.
//
// Full parity audit against web's real DailyProgress.tsx, 2026-12-16
// (sixth page in the page-by-page series). This screen was already
// close -- same catalog, date nav, food-log-derived items all already
// matched. One real gap: web shows a labeled percentage progress bar
// ("Progress Toward Goals") under the checklist, filled to
// completedChecklistCount/CHECKLIST_CATALOG.length -- mobile only
// ever showed the raw "(X of Y)" count in the section title, no
// visual bar at all. Added.

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronLeft, ChevronRight, UtensilsCrossed } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';
import { Text } from './scaled-text';

interface CatalogItem { key: string; labelKey: string }
interface ProgressRow { item_key: string; item_type: 'checklist' | 'subgoal'; completed: boolean }
interface Envelope<T> { success: boolean; data: T }
interface Meals { breakfast: unknown[]; lunch: unknown[]; dinner: unknown[]; snacks: unknown[] }

const CHECKLIST_CATALOG: CatalogItem[] = [
  { key: 'take_insulin', labelKey: 'checklistTakeInsulin' },
  { key: 'eat_breakfast', labelKey: 'checklistEatBreakfast' },
  { key: 'exercise_30min', labelKey: 'checklistExercise30' },
  { key: 'drink_water', labelKey: 'checklistDrinkWater' },
  { key: 'check_glucose', labelKey: 'checklistCheckGlucose' },
  { key: 'track_carbs', labelKey: 'checklistTrackCarbs' },
  { key: 'log_weight', labelKey: 'checklistLogWeight' },
];
const FOOD_LOG_DERIVED_KEYS = new Set(['eat_breakfast', 'track_carbs']);

// subgoal_water removed 2026-12-23 (Darren, live feedback): a near-verbatim
// duplicate of the checklist's own drink_water item ("Drink 8 Glasses of
// Water" vs. "Drink 8 cups of water") -- replaced with a stress-management
// nudge, matching the same fix on web's DailyProgress.tsx. item_key has no
// backend migration/constraint, so any already-completed subgoal_water
// rows just go inert, harmlessly.
const SUBGOAL_CATALOG: CatalogItem[] = [
  { key: 'subgoal_destress', labelKey: 'subgoalDestress' },
  { key: 'subgoal_steps', labelKey: 'subgoalSteps' },
  { key: 'subgoal_wind_down', labelKey: 'subgoalWindDown' },
  { key: 'subgoal_swap_meal', labelKey: 'subgoalSwapMeal' },
];

function dateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}
function dateLabel(d: Date, t: (key: string) => string, locale: string): { top: string; num: string } {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const top = sameDay(d, today) ? t('dpToday') : sameDay(d, yesterday) ? t('dpYesterday') : d.toLocaleDateString(locale, { weekday: 'short' });
  return { top, num: String(d.getDate()) };
}

export default function DailyProgressScreen() {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>({});
  const [foodDerived, setFoodDerived] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);

  const dateKey = dateString(selectedDate);
  const today = new Date();
  // Fixed 2026-12-16 (Darren: tapping a date "automatically moves to the
  // very far right"). Root cause: dateRange used to be rebuilt from
  // SELECTED date on every tap -- always "6 days before selectedDate
  // through selectedDate", meaning whichever chip you just tapped
  // instantly became the new rightmost entry of a freshly-regenerated
  // strip. The window is now anchored to its own separate state
  // (rangeAnchor), which a chip tap never touches -- so tapping any date
  // already visible in the strip just highlights it in place, strip
  // unchanged. The anchor only moves when goPrevDay/goNextDay (the
  // arrows) step the selected date OUTSIDE the currently visible window,
  // which slides the window back just enough to keep the new selection
  // in view, rather than re-centering/re-ending on it every time.
  const [rangeAnchor, setRangeAnchor] = useState(() => new Date());
  const rangeAnchorKey = dateString(rangeAnchor);
  const dateRange = useMemo(() => {
    const dates: Date[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(rangeAnchor);
      d.setDate(d.getDate() - i);
      dates.push(d);
    }
    return dates;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeAnchorKey]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    Promise.allSettled([
      apiGet<Envelope<ProgressRow[]>>(`/api/daily-progress?date=${dateKey}`),
      apiGet<Envelope<{ date: string; meals: Meals } | null>>(`/api/food/log?date=${dateKey}`),
    ])
      .then(([progressRes, foodRes]) => {
        if (cancelled) return;
        if (progressRes.status === 'fulfilled') {
          const map: Record<string, boolean> = {};
          (progressRes.value?.data ?? []).forEach((row) => {
            map[row.item_key] = row.completed;
          });
          setCompletedMap(map);
        } else {
          setCompletedMap({});
        }
        if (foodRes.status === 'fulfilled') {
          const meals = foodRes.value?.data?.meals;
          setFoodDerived({
            eat_breakfast: (meals?.breakfast?.length ?? 0) > 0,
            track_carbs: Object.values(meals ?? {}).some((arr) => (arr as unknown[]).length > 0),
          });
        } else {
          setFoodDerived({});
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dateKey]);

  const toggleItem = useCallback(
    (item: CatalogItem, itemType: 'checklist' | 'subgoal') => {
      if (FOOD_LOG_DERIVED_KEYS.has(item.key)) return; // derived, not manually toggleable
      const next = !completedMap[item.key];
      setCompletedMap((prev) => ({ ...prev, [item.key]: next }));
      apiPost('/api/daily-progress/toggle', { date: dateKey, itemKey: item.key, itemType, completed: next }).catch(() => {
        setCompletedMap((prev) => ({ ...prev, [item.key]: !next }));
      });
    },
    [completedMap, dateKey],
  );

  const isChecked = (item: CatalogItem) =>
    FOOD_LOG_DERIVED_KEYS.has(item.key) ? !!foodDerived[item.key] : !!completedMap[item.key];

  const completedChecklist = CHECKLIST_CATALOG.filter((item) => isChecked(item)).length;
  const completedSubgoals = SUBGOAL_CATALOG.filter((item) => completedMap[item.key]).length;
  const checklistProgressPct = Math.round((completedChecklist / CHECKLIST_CATALOG.length) * 100);
  const isViewingToday = sameDay(selectedDate, today);

  const goPrevDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 1);
    setSelectedDate(d);
    // Keep the strip's window following along only when stepping past
    // its visible edge, not on every step.
    if (dateString(d) < dateString(dateRange[0])) {
      const newAnchor = new Date(rangeAnchor);
      newAnchor.setDate(newAnchor.getDate() - 1);
      setRangeAnchor(newAnchor);
    }
  };
  const goNextDay = () => {
    if (isViewingToday) return;
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    setSelectedDate(d);
    if (dateString(d) > dateString(dateRange[dateRange.length - 1])) {
      const newAnchor = new Date(rangeAnchor);
      newAnchor.setDate(newAnchor.getDate() + 1);
      setRangeAnchor(newAnchor);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <View style={styles.dateNav}>
          <Pressable onPress={goPrevDay} hitSlop={8} style={styles.navArrow}>
            <ChevronLeft size={22} color={colors.text} />
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateStrip}>
            {dateRange.map((d, i) => {
              const active = sameDay(d, selectedDate);
              const { top, num } = dateLabel(d, t, localeForLanguage(language));
              return (
                <AnimatedPressable
                  key={i}
                  scaleTo={0.92}
                  onPress={() => setSelectedDate(d)}
                  style={[
                    styles.dateChip,
                    {
                      backgroundColor: active ? colors.accent : colors.backgroundElement,
                      borderColor: sameDay(d, today) && !active ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[styles.dateChipTop, { color: active ? '#06161d' : colors.textSecondary }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {top}
                  </Text>
                  <Text style={[styles.dateChipNum, { color: active ? '#06161d' : colors.text }]}>{num}</Text>
                </AnimatedPressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={goNextDay} hitSlop={8} disabled={isViewingToday} style={[styles.navArrow, isViewingToday && { opacity: 0.3 }]}>
            <ChevronRight size={22} color={colors.text} />
          </Pressable>
        </View>

        {isLoading ? (
          <View style={[styles.flex, { alignItems: 'center', justifyContent: 'center' }]}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Darren, live: "the progress bar looks cheap, and I feel
                like it should be at the top of the page, not halfway
                down." Moved from after the checklist to right here,
                and rebuilt as a real card (shadow + border, matching
                every other primary card in the app) instead of a bare
                label-over-a-bar -- taller track, bigger bold
                percentage, a real heading, not just a thin strip. */}
            <View style={[styles.progressCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.progressCardHeader}>
                <Text style={[styles.progressLabel, { color: colors.text }]}>{t('dpProgressToward')}</Text>
                <Text style={[styles.progressPctBig, { color: colors.accent }]}>{checklistProgressPct}%</Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
                <View style={[styles.progressFill, { width: `${checklistProgressPct}%`, backgroundColor: colors.accent }]} />
              </View>
            </View>

            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {isViewingToday
                ? t('dpTodaysChecklist', { done: String(completedChecklist), total: String(CHECKLIST_CATALOG.length) })
                : t('dpDateChecklist', { date: dateKey, done: String(completedChecklist), total: String(CHECKLIST_CATALOG.length) })}
            </Text>
            {CHECKLIST_CATALOG.map((item) => {
              const derived = FOOD_LOG_DERIVED_KEYS.has(item.key);
              const checked = isChecked(item);
              return (
                <AnimatedPressable
                  key={item.key}
                  scaleTo={0.98}
                  style={[
                    styles.itemRow,
                    { backgroundColor: colors.backgroundElement, borderWidth: 1, borderColor: colors.cardBorder },
                    // Visually distinct, not just non-interactive -- a
                    // derived item previously looked identical to a
                    // normal tappable one except for a tiny italic tag,
                    // which read as "the checkbox is broken" rather than
                    // "this reflects your real Food Log data." Fixed
                    // 2026-12-15, Darren's live report.
                    derived && { borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: 'transparent' },
                  ]}
                  onPress={() => toggleItem(item, 'checklist')}
                  disabled={derived}
                >
                  <View style={[styles.checkbox, checked && { backgroundColor: colors.accent, borderColor: colors.accent }, !checked && { borderColor: colors.accentDim, borderWidth: 2 }]}>
                    {checked && <Check size={16} color="#06161d" />}
                  </View>
                  <Text style={[styles.itemLabel, { color: colors.text }, checked && styles.itemLabelDone]}>{t(item.labelKey)}</Text>
                  {derived && (
                    <View style={styles.derivedTagRow}>
                      <UtensilsCrossed size={13} color={colors.textSecondary} />
                      <Text style={[styles.derivedTag, { color: colors.textSecondary }]}>{t('dpAutoFromFoodLog')}</Text>
                    </View>
                  )}
                </AnimatedPressable>
              );
            })}

            <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>
              {t('dpSubGoals', { done: String(completedSubgoals), total: String(SUBGOAL_CATALOG.length) })}
            </Text>
            {SUBGOAL_CATALOG.map((item) => {
              const checked = !!completedMap[item.key];
              return (
                <AnimatedPressable
                  key={item.key}
                  scaleTo={0.98}
                  style={[styles.itemRow, { backgroundColor: colors.backgroundElement, borderWidth: 1, borderColor: colors.cardBorder }]}
                  onPress={() => toggleItem(item, 'subgoal')}
                >
                  <View style={[styles.checkbox, checked && { backgroundColor: colors.accent, borderColor: colors.accent }, !checked && { borderColor: colors.accentDim, borderWidth: 2 }]}>
                    {checked && <Check size={16} color="#06161d" />}
                  </View>
                  <Text style={[styles.itemLabel, { color: colors.text }, checked && styles.itemLabelDone]}>{t(item.labelKey)}</Text>
                </AnimatedPressable>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  dateNav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two, paddingTop: Spacing.two },
  navArrow: { padding: 6 },
  dateStrip: { flexDirection: 'row', gap: 8, paddingHorizontal: 6 },
  dateChip: { width: 54, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', paddingVertical: 9, gap: 4 },
  dateChipTop: { fontSize: 10, fontWeight: '600', textAlign: 'center' },
  dateChipNum: { fontSize: 16, fontWeight: '700' },
  // FIXED 2026-12-16 (Darren: "some of the daily progress tasks with
  // the checkboxes are stacked a little bit too close together...
  // thinking maybe they should have a little bit more vertical
  // spacing"). gap was Spacing.two (8px) between every row AND every
  // section title -- bumped to Spacing.three (16px) for real breathing
  // room between rows, matching his "more pop/more fluid" direction
  // for this pass generally, not just a one-off number.
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  progressCard: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: 10 },
  progressCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { fontSize: 14.5, fontWeight: '700' },
  progressPctBig: { fontSize: 22, fontWeight: '700' },
  progressTrack: { height: 12, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { flex: 1, fontSize: 14.5 },
  itemLabelDone: { textDecorationLine: 'line-through', opacity: 0.6 },
  derivedTagRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  derivedTag: { fontSize: 10.5, fontStyle: 'italic' },
});
