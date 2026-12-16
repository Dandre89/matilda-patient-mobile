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
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X, Footprints, Check, Dumbbell, Sparkles, Pencil } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { Colors, Spacing, CardShadow, TealGlow } from '../constants/theme';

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
}
interface Envelope<T> { success: boolean; data: T }

const CATEGORIES: { id: ActivityCategory; label: string }[] = [
  { id: 'walk', label: 'Walk' },
  { id: 'workout', label: 'Workout' },
  { id: 'recreation', label: 'Recreation' },
];
const INTENSITIES: Intensity[] = ['Low', 'Medium', 'High'];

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
const PRESETS: { name: string; category: ActivityCategory; duration: number; intensity: Intensity; distance?: number; notes: string }[] = [
  { name: 'Morning Walk', category: 'walk', duration: 30, intensity: 'Low', distance: 1.5, notes: 'Brisk walk around the neighborhood' },
  { name: 'HIIT Session', category: 'workout', duration: 45, intensity: 'High', notes: 'Full body high intensity interval training' },
  { name: 'Evening Yoga', category: 'recreation', duration: 40, intensity: 'Low', notes: 'Mindfulness and flexibility practice' },
];

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function ActivityLogScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const today = todayDateString();

  const [entries, setEntries] = useState<ActivityEntry[]>([]);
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
    ]).then(([actRes, stepsRes]) => {
      if (actRes.status === 'fulfilled') setEntries(actRes.value?.data?.entries ?? []);
      if (stepsRes.status === 'fulfilled') setSteps(stepsRes.value?.data?.steps ?? 0);
    });
  }, [today]);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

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
    } catch {
      // Fail soft -- modal stays open so the entry isn't lost, worth a
      // real error message as a follow-up polish pass.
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

  const [editingPresetIdx, setEditingPresetIdx] = useState<number | null>(null);
  const [presetMinutes, setPresetMinutes] = useState('');

  const addPresetEntry = async (preset: (typeof PRESETS)[number], minutesOverride?: number) => {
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

  const confirmPresetEntry = (preset: (typeof PRESETS)[number]) => {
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
    } catch {
      load();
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
          <View style={[styles.stepsCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.stepsRow}>
              <Footprints size={20} color={colors.accent} />
              <Text style={[styles.stepsValue, { color: colors.text }]}>{(steps ?? 0).toLocaleString()} steps today</Text>
            </View>
            <View style={[styles.stepsModeToggle, { borderColor: colors.cardBorder }]}>
              <AnimatedPressable
                scaleTo={0.96}
                style={[styles.stepsModeBtn, stepsMode === 'add' && { backgroundColor: colors.accent }]}
                onPress={() => setStepsMode('add')}
              >
                <Text style={[styles.stepsModeBtnText, { color: stepsMode === 'add' ? '#06161d' : colors.textSecondary }]}>Add</Text>
              </AnimatedPressable>
              <AnimatedPressable
                scaleTo={0.96}
                style={[styles.stepsModeBtn, stepsMode === 'set' && { backgroundColor: colors.accent }]}
                onPress={() => setStepsMode('set')}
              >
                <Text style={[styles.stepsModeBtnText, { color: stepsMode === 'set' ? '#06161d' : colors.textSecondary }]}>Correct Total</Text>
              </AnimatedPressable>
            </View>
            <View style={styles.stepsInputRow}>
              <TextInput
                style={[styles.stepsInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                placeholder={stepsMode === 'add' ? 'Steps to add' : "Today's real total"}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={stepsInput}
                onChangeText={setStepsInput}
                onSubmitEditing={saveSteps}
              />
              <AnimatedPressable scaleTo={0.94} style={[styles.stepsSaveButton, TealGlow, { backgroundColor: colors.accent }]} onPress={saveSteps}>
                {stepsMode === 'add' ? <Plus size={14} color="#06161d" /> : <Pencil size={14} color="#06161d" />}
                <Text style={styles.stepsSaveText}>{stepsMode === 'add' ? 'Add' : 'Save'}</Text>
              </AnimatedPressable>
            </View>
          </View>

          <View style={[styles.presetsCard, CardShadow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick Logs</Text>
            <Text style={[styles.presetsSubtitle, { color: colors.textSecondary }]}>Log a typical session with one tap</Text>
            <View style={styles.presetGrid}>
              {PRESETS.map((p, idx) =>
                editingPresetIdx === idx ? (
                  <View key={idx} style={[styles.presetChip, styles.presetChipEditing, { backgroundColor: colors.background, borderColor: colors.accent, borderLeftColor: CATEGORY_META[p.category].color, borderLeftWidth: 3 }]}>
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
                      <Text style={[styles.presetMinutesUnit, { color: colors.textSecondary }]}>min</Text>
                      <Pressable style={[styles.presetConfirmButton, { backgroundColor: colors.accent }]} onPress={() => confirmPresetEntry(p)}>
                        <Check size={14} color="#06161d" />
                      </Pressable>
                      <Pressable
                        style={styles.presetCancelButton}
                        onPress={() => {
                          setEditingPresetIdx(null);
                          setPresetMinutes('');
                        }}
                      >
                        <X size={14} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable
                    key={idx}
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
                      {p.duration} min · {p.intensity}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Today's Activities</Text>
            <AnimatedPressable
              scaleTo={0.9}
              style={[styles.addButton, TealGlow, { backgroundColor: colors.accent }]}
              onPress={() => {
                resetForm();
                setFormOpen(true);
              }}
            >
              <Plus size={18} color="#06161d" strokeWidth={2.5} />
            </AnimatedPressable>
          </View>

          {entries.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No activities logged yet today.</Text>
          ) : (
            entries.map((entry) => {
              const meta = CATEGORY_META[entry.category];
              return (
                <View key={entry.id} style={[styles.entryRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <View style={[styles.entryIconCircle, { backgroundColor: `${meta.color}20` }]}>
                    <meta.Icon size={16} color={meta.color} />
                  </View>
                  <View style={styles.entryInfo}>
                    <Text style={[styles.entryName, { color: colors.text }]}>{entry.name}</Text>
                    <Text style={[styles.entryMeta, { color: colors.textSecondary }]}>
                      {entry.duration} min · {entry.intensity} intensity
                      {entry.calories ? ` · ${entry.calories} cal` : ''}
                    </Text>
                  </View>
                  <Pressable onPress={() => deleteEntry(entry.id)} hitSlop={8}>
                    <Trash2 size={16} color={colors.textSecondary} />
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
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log Activity</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={20} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>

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
                    <meta.Icon size={15} color={active ? meta.color : colors.textSecondary} />
                    <Text style={{ color: active ? meta.color : colors.text, fontSize: 13, fontWeight: '600' }}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Activity name (e.g. Morning Walk)"
              placeholderTextColor={colors.textSecondary}
              value={form.name}
              onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
            />

            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Duration (min)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.duration}
                onChangeText={(v) => setForm((f) => ({ ...f, duration: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Distance (mi, optional)"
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
                  <Text style={{ color: form.intensity === level ? '#06161d' : colors.text, fontSize: 13, fontWeight: '600' }}>{level}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Calories (optional)"
              placeholderTextColor={colors.textSecondary}
              keyboardType="numeric"
              value={form.calories}
              onChangeText={(v) => setForm((f) => ({ ...f, calories: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Notes (optional)"
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />

            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, (!form.name.trim() || !form.duration) && styles.saveButtonDisabled]}
              onPress={submitEntry}
              disabled={!form.name.trim() || !form.duration}
            >
              <Text style={styles.saveButtonText}>Log Activity</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  stepsCard: { ...CardShadow, borderRadius: 14, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  presetsCard: { borderRadius: 14, borderWidth: 1, padding: Spacing.three, gap: 4 },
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
  stepsModeToggle: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, padding: 3, marginBottom: Spacing.two },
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
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, justifyContent: 'space-between', borderRadius: 10, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  entryIconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  categoryChip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, paddingVertical: 9, borderWidth: 1.5 },
  presetNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entryInfo: { flex: 1 },
  entryName: { fontSize: 14.5, fontWeight: '600' },
  entryMeta: { fontSize: 12.5, marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: Spacing.four, maxHeight: '85%' },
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
