// Activity Log -- real logging against the live backend, same shape as
// the web app's ActivityLog.tsx: category (walk/workout/recreation),
// duration, intensity (Low/Medium/High), optional distance/calories/
// notes. Calories is a plain optional manual field, not an estimate --
// matches the standing no-estimates policy (the web app's own calorie
// auto-estimator was removed outright for the same reason).
//
// Steps live on a separate endpoint/table from activity entries on this
// backend (same split as the web app's Dashboard/Charts quick-log
// cards), so they get their own small card here too.
//
// Quick Logs presets added 2026-12-15 (parity re-audit): web has a
// "Quick Logs" box with 3 one-tap presets (Morning Walk/HIIT Session/
// Evening Yoga) -- tapping one opens a tiny inline minutes-editor
// (defaulting to the preset's typical duration) rather than the full
// modal, then logs it through the same real /api/activity/log POST as
// a manual entry. Mobile had none of this -- a real, confirmed gap,
// not a style choice. Ported the same 3 presets, same category/
// intensity/notes values, same no-calorie-estimate discipline (a
// preset logs with no calorie figure, matching web's own
// addPresetEntry, which deliberately never guesses one either).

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
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X, Footprints, Check, Dumbbell, Sparkles, Pencil, ChevronLeft, ChevronRight, Clock, Flame, HeartPulse, Info, Search, ChevronDown } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { confirmSuccess, confirmError } from '../utils/haptics';
import AnimatedPressable from './animated-pressable';
import { Spacing, CardShadow, tealGlowFor } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from './scaled-text';

type ActivityCategory = 'walk' | 'workout' | 'recreation';
type Intensity = 'Low' | 'Medium' | 'High';

interface ActivityEntry {
  id: string;
  name: string;
  category: ActivityCategory;
  duration: number;
  intensity: Intensity;
  distance?: number | null;
  calories?: number | null;
  notes?: string | null;
  logged_at?: string | null;
}
interface HeartRateSummary {
  hasReadings: boolean;
  avg: number | null;
  min: number | null;
  max: number | null;
  latest: number | null;
}
interface Envelope<T> { success: boolean; data: T }

// Parity targets, verbatim from web's real ActivityLog.tsx (DAILY_MINUTE_TARGET/
// DAILY_CALORIE_TARGET/STEP_GOAL) -- mobile never had Active Minutes or
// Calories Burned as tracked goals at all before this pass, confirmed by
// reading that file in full rather than assumed.
const STEP_GOAL = 10000;
const DAILY_MINUTE_TARGET = 45;
const DAILY_CALORIE_TARGET = 300;

const CATEGORIES: { id: ActivityCategory; labelKey: string }[] = [
  { id: 'walk', labelKey: 'alCategoryWalk' },
  { id: 'workout', labelKey: 'alCategoryWorkout' },
  { id: 'recreation', labelKey: 'alCategoryRecreation' },
];
const INTENSITIES: Intensity[] = ['Low', 'Medium', 'High'];
const INTENSITY_KEY: Record<Intensity, string> = {
  Low: 'intensityLow',
  Medium: 'intensityMedium',
  High: 'intensityHigh',
};

// Per-category color + icon, matching web's real ActivityLog.css/.tsx
// exactly (getCategoryIcon + .activity-icon.walk/.workout/.recreation)
// -- added 2026-12-15, Darren's explicit request for more color pulled
// from the desktop app's own palette rather than invented fresh.
const CATEGORY_META: Record<ActivityCategory, { color: string; Icon: typeof Footprints }> = {
  walk: { color: '#00bcd4', Icon: Footprints },
  workout: { color: '#ff9800', Icon: Dumbbell },
  recreation: { color: '#9c27b0', Icon: Sparkles },
};

// Verbatim port of web's ActivityLog.tsx PRESETS (English copy only,
// same as the rest of this session's mobile work -- see CLAUDE.md on
// why a full i18n port isn't attempted here).
// `name`/`notes` stay fixed English values -- these are what actually
// get POSTed as the logged entry's own data (same treatment as
// ACTIVITY_TYPES' `value` below), not just UI chrome. `nameKey` is the
// separate, language-aware string used only for on-screen display.
const PRESETS: { name: string; nameKey: string; category: ActivityCategory; duration: number; intensity: Intensity; distance?: number; notes: string }[] = [
  { name: 'Morning Walk', nameKey: 'alPresetMorningWalk', category: 'walk', duration: 30, intensity: 'Low', distance: 1.5, notes: 'Brisk walk around the neighborhood' },
  { name: 'HIIT Session', nameKey: 'alPresetHiit', category: 'workout', duration: 45, intensity: 'High', notes: 'Full body high intensity interval training' },
  { name: 'Evening Yoga', nameKey: 'alPresetEveningYoga', category: 'recreation', duration: 40, intensity: 'Low', notes: 'Mindfulness and flexibility practice' },
];

// ADDED 2026-12-16 parity pass: web's Log Activity modal has a real
// Activity Type selector (10 options) that ALSO drives category, with a
// separate, still-editable "Specific Name" field alongside it -- mobile
// only ever had the free-text name field plus 3 broad category chips,
// meaning there was no quick way to pick "Running" or "Cycling" without
// typing it out by hand. Verbatim port of web's ACTIVITY_TYPES list.
// `value` stays a fixed English word -- it's what fills `form.name` (the
// actual logged activity name sent to the backend), same reasoning as
// PRESETS' `name` above. `labelKey` is the separate, language-aware
// chip label shown on screen.
// Expanded 2026-12-24, matching web's ActivityLog.tsx: from 10 types to
// 43 (Darren: "way more types of workouts, easily searchable or
// sortable/filterable"), same labelKey/value/category triples as web
// (and the same translation keys -- see translations.ts).
const ACTIVITY_TYPES: { labelKey: string; value: string; category: ActivityCategory }[] = [
  { labelKey: 'alTypeWalk', value: 'Walk', category: 'walk' },
  { labelKey: 'alTypeTreadmillWalk', value: 'Treadmill Walking', category: 'walk' },
  { labelKey: 'alTypeStairClimbing', value: 'Stair Climbing', category: 'walk' },
  { labelKey: 'alTypeRunning', value: 'Running', category: 'workout' },
  { labelKey: 'alTypeTreadmillRun', value: 'Treadmill Running', category: 'workout' },
  { labelKey: 'alTypeWeightlifting', value: 'Weightlifting', category: 'workout' },
  { labelKey: 'alTypeCalisthenics', value: 'Calisthenics', category: 'workout' },
  { labelKey: 'alTypeCycling', value: 'Cycling', category: 'workout' },
  { labelKey: 'alTypeSwimming', value: 'Swimming', category: 'workout' },
  { labelKey: 'alTypeRowing', value: 'Rowing', category: 'workout' },
  { labelKey: 'alTypeElliptical', value: 'Elliptical', category: 'workout' },
  { labelKey: 'alTypeHiit', value: 'HIIT', category: 'workout' },
  { labelKey: 'alTypeCrossfit', value: 'CrossFit', category: 'workout' },
  { labelKey: 'alTypeKettlebell', value: 'Kettlebell Training', category: 'workout' },
  { labelKey: 'alTypeBoxing', value: 'Boxing', category: 'workout' },
  { labelKey: 'alTypeMartialArts', value: 'Martial Arts', category: 'workout' },
  { labelKey: 'alTypeJumpRope', value: 'Jump Rope', category: 'workout' },
  { labelKey: 'alTypeTrx', value: 'TRX Training', category: 'workout' },
  { labelKey: 'alTypeYoga', value: 'Yoga', category: 'recreation' },
  { labelKey: 'alTypePilates', value: 'Pilates', category: 'recreation' },
  { labelKey: 'alTypeBarre', value: 'Barre', category: 'recreation' },
  { labelKey: 'alTypeTaiChi', value: 'Tai Chi', category: 'recreation' },
  { labelKey: 'alTypeStretching', value: 'Stretching', category: 'recreation' },
  { labelKey: 'alTypeHiking', value: 'Hiking', category: 'recreation' },
  { labelKey: 'alTypeDance', value: 'Dance', category: 'recreation' },
  { labelKey: 'alTypeTennis', value: 'Tennis', category: 'recreation' },
  { labelKey: 'alTypeBasketball', value: 'Basketball', category: 'recreation' },
  { labelKey: 'alTypeSoccer', value: 'Soccer', category: 'recreation' },
  { labelKey: 'alTypeGolf', value: 'Golf', category: 'recreation' },
  { labelKey: 'alTypePickleball', value: 'Pickleball', category: 'recreation' },
  { labelKey: 'alTypeVolleyball', value: 'Volleyball', category: 'recreation' },
  { labelKey: 'alTypeBaseball', value: 'Baseball', category: 'recreation' },
  { labelKey: 'alTypeFootball', value: 'Football', category: 'recreation' },
  { labelKey: 'alTypeHockey', value: 'Hockey', category: 'recreation' },
  { labelKey: 'alTypeClimbing', value: 'Rock Climbing', category: 'recreation' },
  { labelKey: 'alTypeSkiing', value: 'Skiing', category: 'recreation' },
  { labelKey: 'alTypeSurfing', value: 'Surfing', category: 'recreation' },
  { labelKey: 'alTypeKayaking', value: 'Kayaking', category: 'recreation' },
  { labelKey: 'alTypeSkating', value: 'Skating', category: 'recreation' },
  { labelKey: 'alTypeHorseback', value: 'Horseback Riding', category: 'recreation' },
  { labelKey: 'alTypeGardening', value: 'Gardening', category: 'recreation' },
  { labelKey: 'alTypeOtherSport', value: 'Other Sport', category: 'recreation' },
  { labelKey: 'alTypeOther', value: 'Other', category: 'recreation' },
];

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function ActivityLogScreen() {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();
  // Date navigation, 2026-12-16 parity pass -- confirmed by reading web's
  // real ActivityLog.tsx that this whole screen (steps/heart-rate/
  // activity-log, even the Quick Logs presets which only show for
  // isToday) is scoped to a navigable `currentDate`, with prev/next-day
  // arrows (next disabled once you're viewing today). Mobile had none of
  // this at all -- every call was hardcoded to literally today, with no
  // way to see or log a past day's activity from this screen.
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const today = formatDateStr(currentDate);
  const isToday = today === formatDateStr(new Date());
  const changeDate = (deltaDays: number) => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + deltaDays);
    setCurrentDate(d);
  };

  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [heartRate, setHeartRate] = useState<HeartRateSummary | null>(null);
  const [steps, setSteps] = useState<number | null>(null);
  const [stepsInput, setStepsInput] = useState('');
  // Add/Set steps mode, 2026-12-16 (Darren: "I remember in the sleep
  // area we were able to add, the steps area, daily steps, we were able
  // to add steps or just enter in the total amount" -- confirmed by
  // reading web's real ActivityLog.tsx: it has a two-way `stepsMode`
  // toggle ('add' | 'set', default 'add') that this mobile screen never
  // had at all -- it always hardcoded mode: 'set', silently dropping
  // the ability to just add a quick batch of steps without knowing or
  // overwriting today's running total. Same default as web.
  const [stepsMode, setStepsMode] = useState<'add' | 'set'>('add');
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'walk' as ActivityCategory,
    duration: '',
    intensity: 'Medium' as Intensity,
    distance: '',
    calories: '',
    notes: '',
  });

  // 2026-12-24: ACTIVITY_TYPES grew from 10 to 43 (matching web) -- a
  // horizontal chip scroller stops being usable at that count, so the
  // type field is now a trigger + searchable/filterable modal, same
  // pattern already used for the Bluetooth device picker elsewhere in
  // this app (search box + category chips + scrollable results).
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [typeSearchQuery, setTypeSearchQuery] = useState('');
  const [typeFilterCategory, setTypeFilterCategory] = useState<'all' | ActivityCategory>('all');
  const filteredActivityTypes = useMemo(() => {
    const q = typeSearchQuery.trim().toLowerCase();
    return ACTIVITY_TYPES.filter((ty) => {
      if (typeFilterCategory !== 'all' && ty.category !== typeFilterCategory) return false;
      if (!q) return true;
      return t(ty.labelKey).toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeSearchQuery, typeFilterCategory, language]);

  const load = useCallback(() => {
    return Promise.allSettled([
      // Real response shape, confirmed from activity.controller.js:
      // { success, data: { date, entries: [...] } } -- the array is
      // nested one level deeper than Food Log's/Insights' own
      // { data: [...] } shape. Treating the whole data object as the
      // array (data ?? []) silently produced an object with no .map
      // method, crashing the render the first time this screen opened.
      apiGet<Envelope<{ date: string; entries: ActivityEntry[] }>>(`/api/activity/log?date=${today}`),
      apiGet<Envelope<{ date: string; steps: number }>>(`/api/steps?date=${today}`),
      // ADDED 2026-12-16 parity pass: web's ActivityLog.tsx also shows a
      // real Heart Rate widget sourced from devices/heart-rate.service.js
      // (synced from the watch, heart_rate_logs) -- mobile never fetched
      // or displayed this at all.
      apiGet<Envelope<HeartRateSummary>>(`/api/devices/heart-rate?date=${today}`),
    ]).then(([actRes, stepsRes, hrRes]) => {
      if (actRes.status === 'fulfilled') setEntries(actRes.value?.data?.entries ?? []);
      if (stepsRes.status === 'fulfilled') setSteps(stepsRes.value?.data?.steps ?? 0);
      if (hrRes.status === 'fulfilled') setHeartRate(hrRes.value?.data ?? null);
      else setHeartRate(null);
    });
  }, [today]);

  useEffect(() => {
    setIsLoading(true);
    load().finally(() => setIsLoading(false));
  }, [load]);

  // Real per-day totals computed from the actually-loaded entries --
  // verbatim port of web's own `totals` useMemo (minutes/calories/per-
  // category minutes), backing the Active Minutes/Calories Burned
  // widgets and the category breakdown bar below. Mobile never computed
  // any of this before this pass; entries just listed with nothing
  // rolled up.
  const totals = React.useMemo(() => {
    return {
      minutes: entries.reduce((sum, e) => sum + (e.duration || 0), 0),
      calories: entries.reduce((sum, e) => sum + (e.calories || 0), 0),
      walkMinutes: entries.filter((e) => e.category === 'walk').reduce((sum, e) => sum + (e.duration || 0), 0),
      workoutMinutes: entries.filter((e) => e.category === 'workout').reduce((sum, e) => sum + (e.duration || 0), 0),
      recreationMinutes: entries.filter((e) => e.category === 'recreation').reduce((sum, e) => sum + (e.duration || 0), 0),
    };
  }, [entries]);
  const stepsPct = steps != null ? Math.min(100, Math.round((steps / STEP_GOAL) * 100)) : 0;
  const minutesPct = Math.min(100, Math.round((totals.minutes / DAILY_MINUTE_TARGET) * 100));
  const caloriesPct = Math.min(100, Math.round((totals.calories / DAILY_CALORIE_TARGET) * 100));

  const resetForm = () =>
    setForm({ name: '', category: 'walk', duration: '', intensity: 'Medium', distance: '', calories: '', notes: '' });

  const submitEntry = async () => {
    if (!form.name.trim() || !form.duration) return;
    const body = {
      date: today,
      name: form.name.trim(),
      category: form.category,
      duration: Number(form.duration) || 0,
      intensity: form.intensity,
      distance: form.distance ? Number(form.distance) : null,
      calories: form.calories ? Number(form.calories) : null,
      notes: form.notes.trim() || null,
    };
    try {
      await apiPost<Envelope<ActivityEntry>>('/api/activity/log', body);
      setFormOpen(false);
      resetForm();
      load();
      confirmSuccess();
    } catch {
      // Fail soft -- modal stays open so the entry isn't lost, worth a
      // real error message as a follow-up polish pass.
      confirmError();
    }
  };

  const deleteEntry = async (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    try {
      await apiFetch(`/api/activity/log/${id}`, { method: 'DELETE' });
    } catch {
      load();
    }
  };

  // 2026-12-24 (Darren: "memory of typical/favorite workouts"), matching
  // web: Quick Logs now shows the patient's own real most-frequently-
  // logged activities (GET /api/activity/frequent, a real COUNT/AVG/MODE
  // over their own activity_logs rows) once there's enough history,
  // falling back to the fixed PRESETS for a new patient so the section
  // is never empty.
  type QuickLogItem = {
    key: string;
    name: string;
    category: ActivityCategory;
    duration: number;
    intensity: Intensity;
    distance?: number;
    notes?: string;
    isFavorite: boolean;
    count?: number;
  };
  const [frequentActivities, setFrequentActivities] = useState<QuickLogItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet<Envelope<any[]>>('/api/activity/frequent?days=60&limit=6');
        const rows = res?.data ?? [];
        if (!cancelled) {
          setFrequentActivities(
            rows.map((r: any): QuickLogItem => ({
              key: `fav-${r.name}`,
              name: r.name,
              category: (r.category as ActivityCategory) ?? 'workout',
              duration: r.avgDuration ?? 30,
              intensity: (r.mostCommonIntensity as Intensity) ?? 'Medium',
              distance: r.lastDistance ?? undefined,
              isFavorite: true,
              count: r.count,
            }))
          );
        }
      } catch {
        // Fail soft to the fixed presets -- this must never block logging.
        if (!cancelled) setFrequentActivities([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const quickLogItems: QuickLogItem[] = useMemo(() => {
    if (frequentActivities && frequentActivities.length >= 2) return frequentActivities;
    return PRESETS.map((p, idx): QuickLogItem => ({
      key: `preset-${idx}`,
      name: p.name,
      category: p.category,
      duration: p.duration,
      intensity: p.intensity,
      distance: p.distance,
      notes: p.notes,
      isFavorite: false,
    }));
  }, [frequentActivities]);

  const [editingPresetIdx, setEditingPresetIdx] = useState<number | null>(null);
  const [presetMinutes, setPresetMinutes] = useState('');

  const addPresetEntry = async (preset: QuickLogItem, minutesOverride?: number) => {
    const minutes = minutesOverride ?? preset.duration;
    try {
      await apiPost<Envelope<ActivityEntry>>('/api/activity/log', {
        date: today,
        name: preset.name,
        category: preset.category,
        duration: minutes,
        intensity: preset.intensity,
        distance: preset.distance ?? null,
        calories: null, // Presets don't collect a real figure -- no estimate, per the standing policy.
        notes: preset.notes,
      });
      setEditingPresetIdx(null);
      setPresetMinutes('');
      load();
    } catch {
      // Fail soft -- the inline editor stays open so the tap isn't lost.
    }
  };

  const confirmPresetEntry = (preset: QuickLogItem) => {
    const mins = parseFloat(presetMinutes);
    if (!mins || mins <= 0) return;
    addPresetEntry(preset, mins);
  };

  const saveSteps = async () => {
    const value = Number(stepsInput);
    const invalid = stepsMode === 'add' ? (!value || value <= 0) : (!stepsInput || Number.isNaN(value) || value < 0);
    if (invalid) return;
    // Optimistic total: 'add' increments the current total, 'set'
    // replaces it outright -- matches logSteps' own real backend
    // behavior (steps.controller.js), not just a client-side guess.
    const optimisticTotal = stepsMode === 'add' ? (steps ?? 0) + value : value;
    setSteps(optimisticTotal);
    setStepsInput('');
    try {
      await apiPost('/api/steps', { date: today, steps: value, mode: stepsMode });
      confirmSuccess();
    } catch {
      load();
      confirmError();
    }
  };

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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* Date navigation, 2026-12-16 parity pass -- see the state
              comment above for why this screen needed it at all. */}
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

          {/* "Daily Progress" overview card, 2026-12-16 parity pass --
              verbatim port of web's metric-overview-card: Steps/Active
              Minutes/Calories Burned widgets (each with a real progress
              bar against a daily target) plus a real synced Heart Rate
              widget (no bar -- it's not a target metric), then the
              category breakdown bar + legend below them. Mobile
              previously only ever showed the Steps number with no goal,
              no bar, and nothing else from this whole card. */}
          <View style={[styles.stepsCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('alDailyProgress')}</Text>

            <View style={styles.widget}>
              <View style={styles.widgetHeader}>
                <View style={[styles.widgetIconBox, { backgroundColor: `${colors.accent}20` }]}>
                  <Footprints size={20} color={colors.accent} />
                </View>
                <View style={styles.widgetInfo}>
                  <Text style={[styles.widgetName, { color: colors.textSecondary }]}>{t('alTodaysSteps')}</Text>
                  <Text style={[styles.widgetCount, { color: colors.text }]}>
                    {(steps ?? 0).toLocaleString()} / {STEP_GOAL.toLocaleString()} <Text style={styles.widgetUnit}>{t('alStepsUnit')}</Text>
                  </Text>
                </View>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
                <View style={[styles.progressFill, { width: `${stepsPct}%`, backgroundColor: colors.accent }]} />
              </View>
              <Text style={[styles.progressPct, { color: colors.textSecondary }]}>{t('alGoalMetPct', { pct: String(stepsPct) })}</Text>

              <View style={[styles.stepsModeToggle, { borderColor: colors.cardBorder }]}>
                <AnimatedPressable
                  scaleTo={0.96}
                  style={[styles.stepsModeBtn, stepsMode === 'add' && { backgroundColor: colors.accent }]}
                  onPress={() => setStepsMode('add')}
                >
                  <Text style={[styles.stepsModeBtnText, { color: stepsMode === 'add' ? '#06161d' : colors.textSecondary }]}>{t('alAdd')}</Text>
                </AnimatedPressable>
                <AnimatedPressable
                  scaleTo={0.96}
                  style={[styles.stepsModeBtn, stepsMode === 'set' && { backgroundColor: colors.accent }]}
                  onPress={() => setStepsMode('set')}
                >
                  <Text style={[styles.stepsModeBtnText, { color: stepsMode === 'set' ? '#06161d' : colors.textSecondary }]}>{t('alCorrectTotal')}</Text>
                </AnimatedPressable>
              </View>
              <View style={styles.stepsInputRow}>
                <TextInput
                  style={[styles.stepsInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                  placeholder={stepsMode === 'add' ? t('alStepsToAdd') : t('alDayRealTotal')}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={stepsInput}
                  onChangeText={setStepsInput}
                  onSubmitEditing={saveSteps}
                />
                <AnimatedPressable scaleTo={0.94} style={[styles.stepsSaveButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]} onPress={saveSteps}>
                  {stepsMode === 'add' ? <Plus size={16} color="#06161d" /> : <Pencil size={16} color="#06161d" />}
                  <Text style={styles.stepsSaveText}>{stepsMode === 'add' ? t('alAdd') : t('commonSave')}</Text>
                </AnimatedPressable>
              </View>
            </View>

            <View style={styles.widget}>
              <View style={styles.widgetHeader}>
                <View style={[styles.widgetIconBox, { backgroundColor: `${colors.accent}20` }]}>
                  <Clock size={20} color={colors.accent} />
                </View>
                <View style={styles.widgetInfo}>
                  <Text style={[styles.widgetName, { color: colors.textSecondary }]}>{t('alActiveTime')}</Text>
                  <Text style={[styles.widgetCount, { color: colors.text }]}>
                    {totals.minutes} / {DAILY_MINUTE_TARGET} <Text style={styles.widgetUnit}>{t('alMinsUnit')}</Text>
                  </Text>
                </View>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
                <View style={[styles.progressFill, { width: `${minutesPct}%`, backgroundColor: colors.accent }]} />
              </View>
              <Text style={[styles.progressPct, { color: colors.textSecondary }]}>{t('alGoalMetPct', { pct: String(minutesPct) })}</Text>
            </View>

            <View style={styles.widget}>
              <View style={styles.widgetHeader}>
                <View style={[styles.widgetIconBox, { backgroundColor: 'rgba(255, 152, 0, 0.16)' }]}>
                  <Flame size={20} color="#ff9800" />
                </View>
                <View style={styles.widgetInfo}>
                  <Text style={[styles.widgetName, { color: colors.textSecondary }]}>{t('alEnergyBurned')}</Text>
                  <Text style={[styles.widgetCount, { color: colors.text }]}>
                    {totals.calories} / {DAILY_CALORIE_TARGET} <Text style={styles.widgetUnit}>kcal</Text>
                  </Text>
                </View>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.backgroundSelected }]}>
                <View style={[styles.progressFill, { width: `${caloriesPct}%`, backgroundColor: '#ff9800' }]} />
              </View>
              <Text style={[styles.progressPct, { color: colors.textSecondary }]}>{t('alGoalMetPct', { pct: String(caloriesPct) })}</Text>
            </View>

            <View style={styles.widget}>
              <View style={styles.widgetHeader}>
                <View style={[styles.widgetIconBox, { backgroundColor: 'rgba(233, 30, 99, 0.16)' }]}>
                  <HeartPulse size={20} color="#e91e63" />
                </View>
                <View style={styles.widgetInfo}>
                  <Text style={[styles.widgetName, { color: colors.textSecondary }]}>{t('alHeartRate')}</Text>
                  {heartRate?.hasReadings ? (
                    <Text style={[styles.widgetCount, { color: colors.text }]}>
                      {heartRate.avg} <Text style={styles.widgetUnit}>{t('alBpmAvg')}</Text>
                    </Text>
                  ) : (
                    <Text style={[styles.widgetCount, { color: colors.textSecondary, fontStyle: 'italic' }]}>{t('alNoReadingsYet')}</Text>
                  )}
                </View>
              </View>
              {heartRate?.hasReadings ? (
                <Text style={[styles.progressPct, { color: colors.textSecondary }]}>
                  {t('alHrRangeLatest', { min: String(heartRate.min), max: String(heartRate.max), latest: String(heartRate.latest) })}
                </Text>
              ) : (
                <Text style={[styles.progressPct, { color: colors.textSecondary }]}>{t('alSyncedFromWatch')}</Text>
              )}
            </View>

            {/* Category breakdown bar, verbatim port of web's own
                visual (a single proportional bar split by category,
                plus a legend of real minutes per category). */}
            <View style={styles.breakdownSection}>
              <Text style={[styles.breakdownTitle, { color: colors.text }]}>{t('alCategoryBreakdown')}</Text>
              {totals.minutes === 0 ? (
                <Text style={[styles.emptyBreakdownText, { color: colors.textSecondary }]}>{t('alNoActivitiesLoggedDay', { day: isToday ? t('alToday') : t('alThisDay') })}</Text>
              ) : (
                <>
                  <View style={[styles.breakdownBar, { backgroundColor: colors.backgroundSelected }]}>
                    {totals.walkMinutes > 0 && (
                      <View style={{ flex: totals.walkMinutes, backgroundColor: CATEGORY_META.walk.color }} />
                    )}
                    {totals.workoutMinutes > 0 && (
                      <View style={{ flex: totals.workoutMinutes, backgroundColor: CATEGORY_META.workout.color }} />
                    )}
                    {totals.recreationMinutes > 0 && (
                      <View style={{ flex: totals.recreationMinutes, backgroundColor: CATEGORY_META.recreation.color }} />
                    )}
                  </View>
                  <View style={styles.breakdownLegend}>
                    <View style={styles.legendChip}>
                      <View style={[styles.legendDot, { backgroundColor: CATEGORY_META.walk.color }]} />
                      <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('alWalksMins', { mins: String(totals.walkMinutes) })}</Text>
                    </View>
                    <View style={styles.legendChip}>
                      <View style={[styles.legendDot, { backgroundColor: CATEGORY_META.workout.color }]} />
                      <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('alWorkoutsMins', { mins: String(totals.workoutMinutes) })}</Text>
                    </View>
                    <View style={styles.legendChip}>
                      <View style={[styles.legendDot, { backgroundColor: CATEGORY_META.recreation.color }]} />
                      <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('alRecreationMins', { mins: String(totals.recreationMinutes) })}</Text>
                    </View>
                  </View>
                </>
              )}
            </View>
          </View>

          {isToday && (
          <View style={[styles.presetsCard, CardShadow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('alQuickLogs')}</Text>
            <Text style={[styles.presetsSubtitle, { color: colors.textSecondary }]}>
              {quickLogItems[0]?.isFavorite ? t('alYourFrequentActivities') : t('alLogTypicalSession')}
            </Text>
            <View style={styles.presetGrid}>
              {quickLogItems.map((p, idx) =>
                editingPresetIdx === idx ? (
                  <View key={p.key} style={[styles.presetChip, styles.presetChipEditing, { backgroundColor: colors.background, borderColor: colors.accent, borderLeftColor: CATEGORY_META[p.category].color, borderLeftWidth: 3 }]}>
                    <View style={styles.presetNameRow}>
                      {React.createElement(CATEGORY_META[p.category].Icon, { size: 14, color: CATEGORY_META[p.category].color })}
                      <Text style={[styles.presetName, { color: colors.text }]}>{p.name}</Text>
                    </View>
                    <View style={styles.presetEditRow}>
                      <TextInput
                        style={[styles.presetMinutesInput, { backgroundColor: colors.backgroundElement, color: colors.text, borderColor: colors.backgroundSelected }]}
                        keyboardType="numeric"
                        autoFocus
                        value={presetMinutes}
                        onChangeText={setPresetMinutes}
                        onSubmitEditing={() => confirmPresetEntry(p)}
                      />
                      <Text style={[styles.presetMinutesUnit, { color: colors.textSecondary }]}>{t('alMinsUnit')}</Text>
                      <Pressable style={[styles.presetConfirmButton, { backgroundColor: colors.accent }]} onPress={() => confirmPresetEntry(p)}>
                        <Check size={16} color="#06161d" />
                      </Pressable>
                      <Pressable
                        style={styles.presetCancelButton}
                        onPress={() => {
                          setEditingPresetIdx(null);
                          setPresetMinutes('');
                        }}
                      >
                        <X size={16} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable
                    key={p.key}
                    style={[styles.presetChip, { backgroundColor: colors.background, borderLeftColor: CATEGORY_META[p.category].color, borderLeftWidth: 3 }]}
                    onPress={() => {
                      setEditingPresetIdx(idx);
                      setPresetMinutes(String(p.duration));
                    }}
                  >
                    <View style={styles.presetNameRow}>
                      {React.createElement(CATEGORY_META[p.category].Icon, { size: 14, color: CATEGORY_META[p.category].color })}
                      <Text style={[styles.presetName, { color: colors.text }]}>{p.name}</Text>
                    </View>
                    <Text style={[styles.presetDetail, { color: colors.textSecondary }]}>
                      {p.isFavorite
                        ? t('alPresetDetailCount', { duration: String(p.duration), intensity: t(INTENSITY_KEY[p.intensity]), count: String(p.count ?? 0) })
                        : t('alPresetDetail', { duration: String(p.duration), intensity: t(INTENSITY_KEY[p.intensity]) })}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>
          </View>
          )}

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{isToday ? t('alTodaysActivities') : t('alActivitiesLogged')}</Text>
            <AnimatedPressable
              scaleTo={0.9}
              style={[styles.addButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]}
              onPress={() => {
                resetForm();
                setFormOpen(true);
              }}
            >
              <Plus size={20} color="#06161d" strokeWidth={2.5} />
            </AnimatedPressable>
          </View>

          {entries.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {isToday ? t('alNoActivitiesTodayEmpty') : t('alNoActivitiesThisDayEmpty')}
            </Text>
          ) : (
            entries.map((entry) => {
              const meta = CATEGORY_META[entry.category];
              // Real logged_at timestamp, 2026-12-16 parity pass -- web
              // always shows both date and time for each entry
              // (CLAUDE.md's own "2026-10-21" note on exactly this: a
              // time-only label reads as "today" even for an entry
              // actually logged a different day). Backend already
              // returns this field (activity.service.js); mobile's own
              // type/render just never captured or showed it before.
              const loggedLabel = entry.logged_at
                ? new Date(entry.logged_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
                : '';
              return (
                <View key={entry.id} style={[styles.entryRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <View style={[styles.entryIconCircle, { backgroundColor: `${meta.color}20` }]}>
                    <meta.Icon size={18} color={meta.color} />
                  </View>
                  <View style={styles.entryInfo}>
                    <View style={styles.entryTitleRow}>
                      <Text style={[styles.entryName, { color: colors.text }]}>{entry.name}</Text>
                      <View style={[styles.categoryBadge, { backgroundColor: `${meta.color}20` }]}>
                        <Text style={[styles.categoryBadgeText, { color: meta.color }]}>{t(CATEGORIES.find((c) => c.id === entry.category)?.labelKey ?? 'alCategoryWalk')}</Text>
                      </View>
                    </View>
                    <Text style={[styles.entryMeta, { color: colors.textSecondary }]}>
                      {t('alEntryMeta', { duration: String(entry.duration), intensity: t(INTENSITY_KEY[entry.intensity]) })}
                      {entry.calories ? t('alEntryCalSuffix', { cal: String(entry.calories) }) : ''}
                      {entry.distance ? t('alEntryMiSuffix', { mi: String(entry.distance) }) : ''}
                    </Text>
                    {!!entry.notes && <Text style={[styles.entryNotes, { color: colors.textSecondary }]}>"{entry.notes}"</Text>}
                    {!!loggedLabel && <Text style={[styles.entryTimestamp, { color: colors.textSecondary }]}>{loggedLabel}</Text>}
                  </View>
                  <Pressable onPress={() => deleteEntry(entry.id)} hitSlop={8}>
                    <Trash2 size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView showsVerticalScrollIndicator={false} style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{t('alLogActivity')}</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={22} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>

            {/* Activity Type picker -- 2026-12-24, a searchable/
                filterable trigger + modal replacing the old horizontal
                chip scroller (unusable at 43 types, up from 10). Picking
                one still fills the name field AND sets the matching
                category, same as before; the name below stays fully
                editable afterward for a custom label. */}
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('alActivityType')}</Text>
            <Pressable
              style={[styles.typePickerTrigger, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}
              onPress={() => { setTypeSearchQuery(''); setTypeFilterCategory('all'); setTypePickerOpen(true); }}
            >
              <Text style={{ color: form.name ? colors.text : colors.textSecondary, fontSize: 14, flex: 1 }} numberOfLines={1}>
                {(() => {
                  const current = ACTIVITY_TYPES.find((ty) => ty.value === form.name);
                  return current ? t(current.labelKey) : t('alTypePickerPlaceholder');
                })()}
              </Text>
              <ChevronDown size={18} color={colors.textSecondary} />
            </Pressable>

            <View style={styles.chipRow}>
              {CATEGORIES.map((c) => {
                const meta = CATEGORY_META[c.id];
                const active = form.category === c.id;
                return (
                  <Pressable
                    key={c.id}
                    style={[
                      styles.categoryChip,
                      { backgroundColor: active ? `${meta.color}20` : colors.backgroundElement, borderColor: active ? meta.color : 'transparent' },
                    ]}
                    onPress={() => setForm((f) => ({ ...f, category: c.id }))}
                  >
                    <meta.Icon size={17} color={active ? meta.color : colors.textSecondary} />
                    <Text style={{ color: active ? meta.color : colors.text, fontSize: 13, fontWeight: '600' }}>{t(c.labelKey)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('alSpecificName')}</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('alEgMorningJogging')}
              placeholderTextColor={colors.textSecondary}
              value={form.name}
              onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
            />

            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('alDurationMin')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.duration}
                onChangeText={(v) => setForm((f) => ({ ...f, duration: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('alDistanceMiOptional')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.distance}
                onChangeText={(v) => setForm((f) => ({ ...f, distance: v }))}
              />
            </View>

            <View style={styles.chipRow}>
              {INTENSITIES.map((level) => (
                <Pressable
                  key={level}
                  style={[styles.chip, { backgroundColor: form.intensity === level ? colors.accent : colors.backgroundElement }]}
                  onPress={() => setForm((f) => ({ ...f, intensity: level }))}
                >
                  <Text style={{ color: form.intensity === level ? '#06161d' : colors.text, fontSize: 13, fontWeight: '600' }}>{t(INTENSITY_KEY[level])}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('alCaloriesOptional')}
              placeholderTextColor={colors.textSecondary}
              keyboardType="numeric"
              value={form.calories}
              onChangeText={(v) => setForm((f) => ({ ...f, calories: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('slNotesOptional')}
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />

            {/* Verbatim port of web's modal-info-box, 2026-12-16 parity
                pass -- ties directly to the standing no-estimates policy
                (CLAUDE.md, 2026-10-27): makes explicit that leaving
                calories blank means genuinely untracked, not silently
                filled in. */}
            <View style={[styles.infoBox, { backgroundColor: `${colors.accent}14` }]}>
              <Info size={16} color={colors.accent} />
              <Text style={[styles.infoBoxText, { color: colors.textSecondary }]}>
                {t('alCaloriesInfoBox')}
              </Text>
            </View>

            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, (!form.name.trim() || !form.duration) && styles.saveButtonDisabled]}
              onPress={submitEntry}
              disabled={!form.name.trim() || !form.duration}
            >
              <Text style={styles.saveButtonText}>{t('alLogActivity')}</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={typePickerOpen} transparent animationType="fade" onRequestClose={() => setTypePickerOpen(false)}>
        <Pressable style={styles.typePickerOverlay} onPress={() => setTypePickerOpen(false)}>
          <Pressable style={[styles.typePickerCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.typePickerSearchRow}>
              <Search size={16} color={colors.textSecondary} />
              <TextInput
                style={[styles.typePickerSearchInput, { color: colors.text }]}
                placeholder={t('alTypeSearchPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                autoFocus
                value={typeSearchQuery}
                onChangeText={setTypeSearchQuery}
              />
            </View>
            <View style={styles.typePickerChips}>
              {([
                { key: 'all' as const, labelKey: 'alTypeFilterAll' },
                { key: 'walk' as const, labelKey: 'alCategoryWalk' },
                { key: 'workout' as const, labelKey: 'alCategoryWorkout' },
                { key: 'recreation' as const, labelKey: 'alCategoryRecreation' },
              ]).map(({ key: c, labelKey }) => {
                const active = typeFilterCategory === c;
                return (
                  <Pressable
                    key={c}
                    style={[styles.typePickerChip, { backgroundColor: active ? colors.accent : colors.backgroundElement }]}
                    onPress={() => setTypeFilterCategory(c)}
                  >
                    <Text style={{ color: active ? '#06161d' : colors.text, fontSize: 12.5, fontWeight: '600' }}>{t(labelKey)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <ScrollView style={styles.typePickerList} showsVerticalScrollIndicator={false}>
              {filteredActivityTypes.length === 0 && (
                <Text style={[styles.typePickerEmpty, { color: colors.textSecondary }]}>{t('alTypeNoMatches')}</Text>
              )}
              {filteredActivityTypes.map((ty) => {
                const active = form.name === ty.value;
                return (
                  <Pressable
                    key={ty.value}
                    style={[styles.typePickerOption, active && { backgroundColor: `${colors.accent}18` }]}
                    onPress={() => {
                      setForm((f) => ({ ...f, name: ty.value, category: ty.category }));
                      setTypePickerOpen(false);
                    }}
                  >
                    <Text style={{ color: active ? colors.accent : colors.text, fontSize: 14, fontWeight: active ? '700' : '400' }}>
                      {t(ty.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  // Date nav + Daily Progress widget styles, 2026-12-16 parity pass.
  dateNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navArrow: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dateLabel: { fontSize: 15, fontWeight: '700' },
  widget: { marginTop: Spacing.two },
  widgetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  widgetIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  widgetInfo: { flex: 1 },
  widgetName: { fontSize: 12, fontWeight: '600' },
  widgetCount: { fontSize: 16, fontWeight: '700', marginTop: 2, marginBottom: 8 },
  widgetUnit: { fontSize: 12, fontWeight: '500' },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
  progressFill: { height: '100%', borderRadius: 4 },
  // Darren, live: "there's essentially no vertical spacing there"
  // between the progress bar and this label, and between this label
  // and whatever sits below it (the steps Add/Correct Total toggle on
  // the Steps widget specifically). Widened on both sides -- this
  // style backs every widget's '% of goal met' line, so the fix
  // applies everywhere, not just Steps.
  progressPct: { fontSize: 12, marginTop: 2, marginBottom: 10 },
  breakdownSection: { marginTop: Spacing.three },
  breakdownTitle: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  emptyBreakdownText: { fontSize: 12.5, fontStyle: 'italic' },
  breakdownBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' },
  breakdownLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: 8 },
  legendChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 3.5 },
  legendText: { fontSize: 11.5 },
  entryTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  categoryBadge: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  categoryBadgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  entryNotes: { fontSize: 12, fontStyle: 'italic', marginTop: 4 },
  entryTimestamp: { fontSize: 11, marginTop: 2 },
  inputLabel: { fontSize: 12.5, fontWeight: '600', marginBottom: 6 },
  // Activity-type searchable picker, 2026-12-24 (replaces the old
  // typeScroll/typeRow/typeChip horizontal-scroller styles, unusable at
  // 43 types instead of 10).
  typePickerTrigger: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12, marginBottom: Spacing.two },
  typePickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.four },
  typePickerCard: { borderRadius: 16, borderWidth: 1.5, padding: Spacing.three, maxHeight: '70%' },
  typePickerSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginBottom: Spacing.two, backgroundColor: 'rgba(255,255,255,0.05)' },
  typePickerSearchInput: { flex: 1, fontSize: 14, padding: 0 },
  typePickerChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: Spacing.two },
  typePickerChip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  typePickerList: { maxHeight: 280 },
  typePickerOption: { paddingVertical: 11, paddingHorizontal: 8, borderRadius: 8 },
  typePickerEmpty: { textAlign: 'center', paddingVertical: Spacing.four, fontSize: 13 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 10, padding: Spacing.two, marginTop: Spacing.two },
  infoBoxText: { flex: 1, fontSize: 11.5, lineHeight: 16 },
  stepsCard: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  presetsCard: { borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: 4 },
  presetsSubtitle: { fontSize: 12, marginBottom: 6 },
  presetGrid: { gap: Spacing.two },
  presetChip: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  presetChipEditing: { borderWidth: 1.5 },
  presetName: { fontSize: 14, fontWeight: '700' },
  presetDetail: { fontSize: 12, marginTop: 4 },
  presetEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  presetMinutesInput: { flex: 1, borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  presetMinutesUnit: { fontSize: 12 },
  presetConfirmButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  presetCancelButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stepsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepsValue: { fontSize: 16, fontWeight: '700' },
  stepsModeToggle: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, padding: 3, marginTop: 4, marginBottom: Spacing.two },
  stepsModeBtn: { flex: 1, borderRadius: 999, paddingVertical: 7, alignItems: 'center' },
  stepsModeBtnText: { fontSize: 12.5, fontWeight: '700' },
  stepsInputRow: { flexDirection: 'row', gap: Spacing.two },
  stepsInput: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: 10, fontSize: 14 },
  stepsSaveButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: Spacing.three, justifyContent: 'center' },
  stepsSaveText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  entryIconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  categoryChip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, paddingVertical: 9, borderWidth: 1.5 },
  presetNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entryInfo: { flex: 1 },
  entryName: { fontSize: 14.5, fontWeight: '600' },
  entryMeta: { fontSize: 12.5, marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  chipRow: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.two },
  chip: { flex: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15, marginBottom: Spacing.two },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  inputHalf: { flex: 1 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.one, marginBottom: Spacing.three },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
