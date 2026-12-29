// Sleep Tracking -- real logging against the live backend's
// /api/sleep/log, same per-stage minutes (deep/light/rem/awake) +
// quality rating as the web app's SleepTracking.tsx. Each night shows a
// simple proportional composition bar (plain Views, not a charting
// library) rather than a fake chart -- matches the web app's own fix
// away from a hardcoded/fake sleep visualization toward the real
// logged per-stage minutes.

// Modal keyboard-avoidance fix (2026-12-15, Darren's live report on Food
// Log's "Add to Lunch/Dinner" sheet, same bug confirmed and fixed across
// every other bottom-sheet-style modal in the app that has a text field):
// the modal was a plain View with justifyContent:'flex-end', so nothing
// ever pushed its content above the keyboard once it opened -- the save
// button/lower fields would end up hidden underneath it. Wrapped the
// modal's outer View in a KeyboardAvoidingView (iOS: 'padding', Android:
// undefined -- Android's windowSoftInputMode already resizes the screen
// by default, so 'padding' there would double-shift the content).

// Full parity audit against web's real SleepTracking.tsx, 2026-12-16
// (fourth page in the page-by-page series). Real gaps closed: (1) no
// edit, only delete -- web has a pencil-icon edit per row that
// reopens the modal pre-filled; (2) the add form always stamped
// today's date, with no way to log (or correct) an earlier night --
// added a date field; (3) web shows a real "X% of 8h goal" line next
// to each night's total duration (removed from this app's "Sleep
// Score" concept back on 2026-10-27 per the no-estimates policy, but
// the goal-percentage itself is a plain, honest ratio of two real
// numbers, not an estimate -- it survived that cleanup on web and
// belongs here too); (4) notes were captured on entry but never shown
// anywhere. One thing deliberately NOT changed: mobile's per-night
// card list (every logged night shown at once) vs. web's single
// selected-night view with a dropdown picker -- this is an
// intentional, already-established mobile-appropriate divergence
// (same category as Food Log's My Foods picker being inline instead
// of a separate step), not a gap. `sleep_logs` upserts on (user,
// date) server-side (confirmed in sleep.service.js) -- editing a
// log's date here follows the exact same behavior web itself has: it
// upserts into the new date's row and leaves the old date's row as
// whatever it was before, no special dedup. Not a bug to fix beyond
// what web already does.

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
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X, Moon, Download, Pencil } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { confirmSuccess, confirmError } from '../utils/haptics';
import AnimatedPressable from './animated-pressable';
import { Spacing, CardShadow, tealGlowFor } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from './scaled-text';

type Quality = 'Excellent' | 'Good' | 'Fair' | 'Poor';
interface SleepLog {
  id: number;
  date: string;
  deep: number;
  light: number;
  rem: number;
  awake: number;
  quality: Quality | null;
  notes: string | null;
}
interface Envelope<T> { success: boolean; data: T }

const QUALITIES: Quality[] = ['Excellent', 'Good', 'Fair', 'Poor'];
// Exact match to the web app's own SleepTracking.tsx Recharts <Bar> fills
// -- found and fixed 2026-12-15 (graphics pass): mobile had invented its
// own different color set for these four stages instead of mirroring
// web's real ones.
const STAGE_COLORS: Record<'deep' | 'light' | 'rem' | 'awake', string> = {
  deep: '#3b82f6',
  rem: '#8b5cf6',
  light: '#00bcd4',
  awake: '#fbbf24',
};
const STAGE_KEY: Record<'deep' | 'light' | 'rem' | 'awake', string> = {
  deep: 'stageDeep',
  light: 'stageLight',
  rem: 'stageRem',
  awake: 'stageAwake',
};
const QUALITY_KEY: Record<Quality, string> = {
  Excellent: 'qualityExcellent',
  Good: 'qualityGood',
  Fair: 'qualityFair',
  Poor: 'qualityPoor',
};

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${m}m`;
}

export default function SleepScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const [logs, setLogs] = useState<SleepLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  // Set when the form was opened to edit an existing night rather than
  // log a new one -- submit() posts with this log's real id-bearing
  // date so the backend's (user, date) upsert replaces it in place.
  const [editingLog, setEditingLog] = useState<SleepLog | null>(null);
  const [form, setForm] = useState({ date: todayDateString(), deep: '', light: '', rem: '', awake: '', quality: 'Good' as Quality, notes: '' });

  const load = useCallback(() => {
    return apiGet<Envelope<SleepLog[]>>('/api/sleep/log')
      .then((res) => setLogs((res?.data ?? []).sort((a, b) => (a.date < b.date ? 1 : -1))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const openForm = (log?: SleepLog) => {
    if (log) {
      setEditingLog(log);
      setForm({
        date: log.date,
        deep: String(log.deep),
        light: String(log.light),
        rem: String(log.rem),
        awake: String(log.awake),
        quality: (log.quality ?? 'Good') as Quality,
        notes: log.notes ?? '',
      });
    } else {
      setEditingLog(null);
      setForm({ date: todayDateString(), deep: '', light: '', rem: '', awake: '', quality: 'Good', notes: '' });
    }
    setFormOpen(true);
  };

  const submit = async () => {
    const deep = Number(form.deep) || 0;
    const light = Number(form.light) || 0;
    const rem = Number(form.rem) || 0;
    const awake = Number(form.awake) || 0;
    if (deep + light + rem + awake === 0) return;
    try {
      await apiPost('/api/sleep/log', {
        date: form.date,
        deep,
        light,
        rem,
        awake,
        quality: form.quality,
        notes: form.notes.trim() || null,
      });
      setFormOpen(false);
      setEditingLog(null);
      setForm({ date: todayDateString(), deep: '', light: '', rem: '', awake: '', quality: 'Good', notes: '' });
      load();
      confirmSuccess();
    } catch {
      // Fail soft -- modal stays open.
      confirmError();
    }
  };

  const deleteLog = async (id: number) => {
    setLogs((prev) => prev.filter((l) => l.id !== id));
    try {
      await apiFetch(`/api/sleep/log/${id}`, { method: 'DELETE' });
    } catch {
      load();
    }
  };

  // Last 7 logged nights, oldest first, mirroring web's own
  // `weeklySleepData` memo in SleepTracking.tsx (minutes converted to
  // hours, a short weekday label) -- backs the stacked bar chart below.
  const weeklySleepData = useMemo(() => {
    return [...logs]
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-7)
      .map((log) => ({
        // FIXED 2026-12-16 (Darren's live report: "Invalid Date" under
        // the chart). log.date already comes back as a full ISO
        // timestamp from the API (e.g. "2026-12-15T00:00:00.000Z"), not
        // a bare "YYYY-MM-DD" -- appending another 'T00:00:00' onto an
        // already-complete ISO string produced an unparseable one
        // ("...000ZT00:00:00"), which is exactly what rendered as the
        // literal text "Invalid Date". It's already a valid date on its
        // own; just parse it directly.
        day: new Date(log.date).toLocaleDateString(undefined, { weekday: 'short' }),
        deep: log.deep / 60,
        light: log.light / 60,
        rem: log.rem / 60,
        awake: log.awake / 60,
      }));
  }, [logs]);
  const weeklyMaxHours = Math.max(1, ...weeklySleepData.map((d) => d.deep + d.light + d.rem + d.awake));

  // Mobile equivalent of web's "download CSV" button -- there's no
  // filesystem download concept on a phone the way a browser has one,
  // so this hands the same CSV text (identical columns/order to web's
  // own exportToCSV) to the native share sheet instead, letting the
  // patient save it to Files, mail it, AirDrop it, etc. RN's core
  // `Share` API, no new native module.
  const exportCsv = async () => {
    const headers = ['Date', 'Deep (m)', 'Light (m)', 'REM (m)', 'Awake (m)', 'Quality', 'Notes'];
    const rows = logs.map((l) => [
      l.date,
      String(l.deep),
      String(l.light),
      String(l.rem),
      String(l.awake),
      l.quality ?? '',
      `"${(l.notes ?? '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    try {
      await Share.share({ message: csv, title: 'sleep_logs.csv' });
    } catch {
      // User dismissed the share sheet -- nothing to do.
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
          {weeklySleepData.length > 0 && (
            <View style={[styles.weeklyCard, CardShadow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('slWeeklyStages')}</Text>
                <Pressable style={styles.exportButton} onPress={exportCsv} hitSlop={8}>
                  <Download size={16} color={colors.accent} />
                  <Text style={[styles.exportButtonText, { color: colors.accent }]}>{t('slExportCsv')}</Text>
                </Pressable>
              </View>
              <View style={styles.weeklyChart}>
                {weeklySleepData.map((d, i) => {
                  const total = d.deep + d.light + d.rem + d.awake;
                  const barHeight = (total / weeklyMaxHours) * 120;
                  return (
                    <View key={i} style={styles.weeklyBarColumn}>
                      <View style={[styles.weeklyBarStack, { height: Math.max(barHeight, 2) }]}>
                        {/* Matches web's stacked <Bar> order (deep at bottom, awake at top) --
                            column-reverse lays its first child at the bottom of the stack. */}
                        {(['deep', 'rem', 'light', 'awake'] as const).map((stage) =>
                          d[stage] > 0 ? (
                            <View key={stage} style={{ flex: d[stage], backgroundColor: STAGE_COLORS[stage], width: '100%' }} />
                          ) : null,
                        )}
                      </View>
                      <Text style={[styles.weeklyBarLabel, { color: colors.textSecondary }]}>{d.day}</Text>
                    </View>
                  );
                })}
              </View>
              <View style={styles.legendRow}>
                {(['deep', 'light', 'rem', 'awake'] as const).map((stage) => (
                  <View key={stage} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: STAGE_COLORS[stage] }]} />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t(STAGE_KEY[stage])}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('slNightlyLogs')}</Text>
            <AnimatedPressable
              scaleTo={0.9}
              style={[styles.addButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]}
              onPress={() => openForm()}
            >
              <Plus size={20} color="#06161d" strokeWidth={2.5} />
            </AnimatedPressable>
          </View>

          {logs.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('slNoLogsYet')}</Text>
          ) : (
            logs.map((log) => {
              const total = log.deep + log.light + log.rem + log.awake;
              return (
                <View key={log.id} style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderLeft}>
                      <Moon size={18} color={colors.accent} />
                      <Text style={[styles.cardDate, { color: colors.text }]}>
                        {/* FIXED 2026-12-16 (Darren: "that timestamp is huge
                            and needs to go") -- this was dumping the raw ISO
                            string straight to screen instead of formatting
                            it, same root data shape as the chart bug above. */}
                        {new Date(log.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                      </Text>
                    </View>
                    <View style={styles.cardHeaderActions}>
                      <Pressable onPress={() => openForm(log)} hitSlop={8}>
                        <Pencil size={16} color={colors.textSecondary} />
                      </Pressable>
                      <Pressable onPress={() => deleteLog(log.id)} hitSlop={8}>
                        <Trash2 size={18} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                  </View>
                  <Text style={[styles.cardTotal, { color: colors.text }]}>
                    {t('slTotalPrefix', { total: formatMinutes(total) })}
                    {log.quality ? t('slQualitySuffix', { quality: t(QUALITY_KEY[log.quality]) }) : ''}
                    {total > 0 ? t('slGoalSuffix', { pct: String(Math.round((total / 480) * 100)) }) : ''}
                  </Text>
                  {!!log.notes && (
                    <Text style={[styles.cardNotes, { color: colors.textSecondary }]} numberOfLines={2}>{log.notes}</Text>
                  )}
                  {total > 0 && (
                    <View style={styles.compositionBar}>
                      {(['deep', 'light', 'rem', 'awake'] as const).map((stage) =>
                        log[stage] > 0 ? (
                          <View key={stage} style={{ flex: log[stage], backgroundColor: STAGE_COLORS[stage] }} />
                        ) : null,
                      )}
                    </View>
                  )}
                  <View style={styles.legendRow}>
                    {(['deep', 'light', 'rem', 'awake'] as const).map((stage) => (
                      <View key={stage} style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: STAGE_COLORS[stage] }]} />
                        <Text style={[styles.legendText, { color: colors.textSecondary }]}>
                          {t(STAGE_KEY[stage])} {formatMinutes(log[stage])}
                        </Text>
                      </View>
                    ))}
                  </View>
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
              <Text style={[styles.modalTitle, { color: colors.text }]}>{editingLog ? t('slEditNight') : t('slLogANight')}</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={22} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('slDatePlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={form.date}
              onChangeText={(v) => setForm((f) => ({ ...f, date: v }))}
            />

            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('slDeepMin')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.deep}
                onChangeText={(v) => setForm((f) => ({ ...f, deep: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('slLightMin')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.light}
                onChangeText={(v) => setForm((f) => ({ ...f, light: v }))}
              />
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('slRemMin')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.rem}
                onChangeText={(v) => setForm((f) => ({ ...f, rem: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('slAwakeMin')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.awake}
                onChangeText={(v) => setForm((f) => ({ ...f, awake: v }))}
              />
            </View>

            <View style={styles.chipRow}>
              {QUALITIES.map((q) => (
                <Pressable
                  key={q}
                  style={[styles.chip, { backgroundColor: form.quality === q ? colors.accent : colors.backgroundElement }]}
                  onPress={() => setForm((f) => ({ ...f, quality: q }))}
                >
                  <Text style={{ color: form.quality === q ? '#06161d' : colors.text, fontSize: 12.5, fontWeight: '600' }}>{t(QUALITY_KEY[q])}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('slNotesOptional')}
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />

            <Pressable style={[styles.saveButton, { backgroundColor: colors.accent }]} onPress={submit}>
              <Text style={styles.saveButtonText}>{editingLog ? t('slSaveChanges') : t('commonSave')}</Text>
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
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  weeklyCard: { borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  exportButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  exportButtonText: { fontSize: 12, fontWeight: '700' },
  weeklyChart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 140, paddingTop: 20 },
  weeklyBarColumn: { flex: 1, alignItems: 'center', gap: 6 },
  weeklyBarStack: { width: 16, borderRadius: 4, overflow: 'hidden', flexDirection: 'column-reverse' },
  weeklyBarLabel: { fontSize: 10, fontWeight: '600' },
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardDate: { fontSize: 14, fontWeight: '700' },
  cardTotal: { fontSize: 15, fontWeight: '600' },
  cardNotes: { fontSize: 12, fontStyle: 'italic' },
  compositionBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, textTransform: 'capitalize' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  formRow: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.two },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15, marginBottom: Spacing.two },
  inputHalf: { flex: 1, marginBottom: 0 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.two, flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginBottom: Spacing.three },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
