// Blood Pressure -- real logging against the live backend, same AHA
// category classifier as the web app's utils/blood-pressure.ts (ported
// verbatim, same thresholds). Readings are timestamp-keyed (not one per
// day) since multiple readings a day -- morning/evening -- are normal
// for blood pressure, same as the web app's own design.
//
// Trend chart + CSV export added 2026-12-15 (parity re-audit): web has
// a 14-reading systolic/diastolic line chart (Recharts) and a CSV
// download button -- neither existed on mobile. Chart hand-rolled with
// react-native-svg (already linked for the 2FA QR code -- no new
// native module) as two polylines, same colors as web's real
// <Line stroke> values. CSV export via RN's core Share API, same
// column order as web's own exportToCSV.

// Modal keyboard-avoidance fix (2026-12-15, Darren's live report on Food
// Log's "Add to Lunch/Dinner" sheet, same bug confirmed and fixed across
// every other bottom-sheet-style modal in the app that has a text field):
// the modal was a plain View with justifyContent:'flex-end', so nothing
// ever pushed its content above the keyboard once it opened -- the save
// button/lower fields would end up hidden underneath it. Wrapped the
// modal's outer View in a KeyboardAvoidingView (iOS: 'padding', Android:
// undefined -- Android's windowSoftInputMode already resizes the screen
// by default, so 'padding' there would double-shift the content).

// Full parity audit against web's real BloodPressure.tsx, 2026-12-16
// (third page in the page-by-page series). This screen was already in
// good shape (trend chart + CSV export both built in an earlier pass),
// but four real gaps remained: (1) no edit -- only delete, web has a
// real Edit2 icon per row that reopens the form pre-filled; (2) the
// add form always stamped "now" with no way to log a reading for an
// earlier date/time, so a backfilled reading couldn't be entered at
// all; (3) the latest-reading card never showed pulse, even though
// it's logged and shown in the history; (4) notes were captured on
// entry but never displayed anywhere. All four closed below. One
// deliberate choice, not a silent gap: web's date/time fields are
// native HTML <input type="date"/"time">; there's no date/time-picker
// dependency anywhere in this app yet (confirmed by grep), so these
// use plain text fields in the same YYYY-MM-DD/HH:MM format web's own
// inputs store, rather than introducing a new native module for one
// screen -- flaggable later if Darren wants a real native picker.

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
import Svg, { Polyline, Circle, Line as SvgLine } from 'react-native-svg';
import { Plus, Trash2, X, HeartPulse, Download, Pencil } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { confirmSuccess, confirmError } from '../utils/haptics';
import AnimatedPressable from './animated-pressable';
import { Spacing, CardShadow, tealGlowFor } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';
import { Text } from './scaled-text';

const SYSTOLIC_COLOR = '#e91e63';
const DIASTOLIC_COLOR = '#00bcd4';

interface BpReading {
  id: number;
  measured_at: string;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  notes: string | null;
}
interface Envelope<T> { success: boolean; data: T }

// Same AHA thresholds as utils/blood-pressure.ts, ported verbatim. Colors
// corrected 2026-12-15 (graphics pass) to match BloodPressure.css's real
// .bp-category-good/-warning/-critical values exactly -- mobile had
// invented a different, close-but-not-matching set (#66bb6a/#ffa726/
// #ff5252) instead of web's actual #4caf50/#ff9800/#f44336.
function classify(systolic: number, diastolic: number, t: (key: string) => string) {
  if (systolic > 180 || diastolic > 120) return { label: t('bpCrisis'), color: '#f44336' };
  if (systolic >= 140 || diastolic >= 90) return { label: t('bpHighStage2'), color: '#f44336' };
  if (systolic >= 130 || diastolic >= 80) return { label: t('bpHighStage1'), color: '#ff9800' };
  if (systolic >= 120) return { label: t('bpElevated'), color: '#ff9800' };
  return { label: t('bpNormal'), color: '#4caf50' };
}

// Same date/time-input shape as web's own BloodPressure.tsx
// toDateInput/toTimeInput/emptyForm -- YYYY-MM-DD and 24h HH:MM,
// defaulting to right now for a fresh reading.
function toDateInput(iso: string): string {
  return new Date(iso).toISOString().split('T')[0];
}
function toTimeInput(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function emptyForm() {
  const now = new Date();
  return {
    date: now.toISOString().split('T')[0],
    time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    systolic: '',
    diastolic: '',
    pulse: '',
    notes: '',
  };
}

// Hand-rolled dual-line SVG trend chart -- same 14-point window, same
// systolic/diastolic colors as web's real Recharts <Line>s.
function TrendChart({
  data,
  gridColor,
  labelColor,
}: {
  data: { label: string; systolic: number; diastolic: number }[];
  gridColor: string;
  labelColor: string;
}) {
  const W = 320;
  const H = 150;
  const padTop = 10;
  const padBottom = 20;
  const padX = 8;
  const allValues = data.flatMap((d) => [d.systolic, d.diastolic]);
  const min = Math.min(...allValues) - 5;
  const max = Math.max(...allValues) + 5;
  const range = Math.max(1, max - min);
  const stepX = data.length > 1 ? (W - padX * 2) / (data.length - 1) : 0;
  const xFor = (i: number) => padX + i * stepX;
  const yFor = (v: number) => padTop + (1 - (v - min) / range) * (H - padTop - padBottom);

  const sysPoints = data.map((d, i) => `${xFor(i)},${yFor(d.systolic)}`).join(' ');
  const diaPoints = data.map((d, i) => `${xFor(i)},${yFor(d.diastolic)}`).join(' ');

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <SvgLine x1={0} y1={H - padBottom} x2={W} y2={H - padBottom} stroke={gridColor} strokeWidth={1} />
      <Polyline points={sysPoints} fill="none" stroke={SYSTOLIC_COLOR} strokeWidth={2} />
      <Polyline points={diaPoints} fill="none" stroke={DIASTOLIC_COLOR} strokeWidth={2} />
      {data.map((d, i) => (
        <Circle key={`s${i}`} cx={xFor(i)} cy={yFor(d.systolic)} r={2.5} fill={SYSTOLIC_COLOR} />
      ))}
      {data.map((d, i) => (
        <Circle key={`d${i}`} cx={xFor(i)} cy={yFor(d.diastolic)} r={2.5} fill={DIASTOLIC_COLOR} />
      ))}
    </Svg>
  );
}

export default function BloodPressureScreen() {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();

  const [readings, setReadings] = useState<BpReading[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  // Set when the form was opened to edit an existing reading rather
  // than log a new one -- submit() upserts on (user, measured_at) via
  // the same backend endpoint, then cleans up the original row if the
  // edited date/time moved it to a different key (same dedup logic as
  // web's own handleSaveLog).
  const [editingReading, setEditingReading] = useState<BpReading | null>(null);
  const [form, setForm] = useState(emptyForm());

  const load = useCallback(() => {
    return apiGet<Envelope<BpReading[]>>('/api/blood-pressure/log')
      .then((res) => setReadings((res?.data ?? []).sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const openForm = (reading?: BpReading) => {
    if (reading) {
      setEditingReading(reading);
      setForm({
        date: toDateInput(reading.measured_at),
        time: toTimeInput(reading.measured_at),
        systolic: String(reading.systolic),
        diastolic: String(reading.diastolic),
        pulse: reading.pulse != null ? String(reading.pulse) : '',
        notes: reading.notes ?? '',
      });
    } else {
      setEditingReading(null);
      setForm(emptyForm());
    }
    setFormOpen(true);
  };

  const submit = async () => {
    const systolic = Number(form.systolic);
    const diastolic = Number(form.diastolic);
    if (!systolic || !diastolic) return;
    const measuredAt = new Date(`${form.date}T${form.time}`);
    if (isNaN(measuredAt.getTime())) return;
    const wasEditing = !!editingReading;
    try {
      await apiPost('/api/blood-pressure/log', {
        measuredAt: measuredAt.toISOString(),
        systolic,
        diastolic,
        pulse: form.pulse ? Number(form.pulse) : null,
        notes: form.notes.trim() || null,
      });
      // The backend upserts on (user, measured_at) -- if editing also
      // changed the date/time, that's a different key, so the save
      // above just inserted a new row rather than replacing the
      // original. Clean up the old one so editing the timestamp
      // doesn't leave a stale duplicate reading behind. Same dedup
      // logic as web's own handleSaveLog.
      if (wasEditing && editingReading && editingReading.measured_at !== measuredAt.toISOString()) {
        await apiFetch(`/api/blood-pressure/log/${editingReading.id}`, { method: 'DELETE' }).catch(() => {});
      }
      setFormOpen(false);
      setEditingReading(null);
      setForm(emptyForm());
      load();
      confirmSuccess();
    } catch {
      // Fail soft -- modal stays open, form isn't lost.
      confirmError();
    }
  };

  const deleteReading = async (id: number) => {
    setReadings((prev) => prev.filter((r) => r.id !== id));
    try {
      await apiFetch(`/api/blood-pressure/log/${id}`, { method: 'DELETE' });
    } catch {
      load();
    }
  };

  const latest = readings[0];

  // Last 14 readings, oldest first, for the trend chart -- same window
  // and shape as web's own `trendData` memo in BloodPressure.tsx.
  const trendData = useMemo(() => {
    return [...readings]
      .sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1))
      .slice(-14)
      .map((r) => ({
        label: new Date(r.measured_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        systolic: r.systolic,
        diastolic: r.diastolic,
      }));
  }, [readings]);

  const exportCsv = async () => {
    const headers = ['Date', 'Time', 'Systolic', 'Diastolic', 'Pulse', 'Category', 'Notes'];
    const rows = readings.map((r) => {
      const d = new Date(r.measured_at);
      const cat = classify(r.systolic, r.diastolic, t).label;
      return [
        d.toLocaleDateString(),
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
        String(r.systolic),
        String(r.diastolic),
        r.pulse != null ? String(r.pulse) : '',
        cat,
        `"${(r.notes ?? '').replace(/"/g, '""')}"`,
      ];
    });
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    try {
      await Share.share({ message: csv, title: 'blood_pressure_logs.csv' });
    } catch {
      // User dismissed the share sheet.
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
          {latest ? (
            <View style={[styles.latestCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.latestHeader}>
                <HeartPulse size={22} color={colors.accent} />
                <Text style={[styles.latestLabel, { color: colors.textSecondary }]}>{t('bpMostRecentReading')}</Text>
              </View>
              <Text style={[styles.latestValue, { color: colors.text }]}>
                {latest.systolic}/{latest.diastolic} <Text style={styles.latestUnit}>mmHg</Text>
              </Text>
              <Text style={[styles.latestCategory, { color: classify(latest.systolic, latest.diastolic, t).color }]}>
                {classify(latest.systolic, latest.diastolic, t).label}
              </Text>
              <Text style={[styles.latestMeta, { color: colors.textSecondary }]}>
                {latest.pulse ? `${latest.pulse} bpm · ` : ''}
                {new Date(latest.measured_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
              </Text>
            </View>
          ) : (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('bpNoReadingsYet')}</Text>
          )}

          {trendData.length > 1 && (
            <View style={[styles.chartCard, CardShadow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('bpRecentTrend')}</Text>
                <Pressable style={styles.exportButton} onPress={exportCsv} hitSlop={8}>
                  <Download size={16} color={colors.accent} />
                  <Text style={[styles.exportButtonText, { color: colors.accent }]}>{t('bpExportCsv')}</Text>
                </Pressable>
              </View>
              <TrendChart data={trendData} gridColor={colors.backgroundSelected} labelColor={colors.textSecondary} />
              <View style={styles.chartLegend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: SYSTOLIC_COLOR }]} />
                  <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('bpSystolic')}</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: DIASTOLIC_COLOR }]} />
                  <Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('bpDiastolic')}</Text>
                </View>
              </View>
            </View>
          )}

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('bpHistory')}</Text>
            <AnimatedPressable scaleTo={0.9} style={[styles.addButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]} onPress={() => openForm()}>
              <Plus size={20} color="#06161d" strokeWidth={2.5} />
            </AnimatedPressable>
          </View>

          {readings.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('bpNoReadingsRecorded')}</Text>
          )}
          {readings.map((r) => {
            const cat = classify(r.systolic, r.diastolic, t);
            return (
              <View key={r.id} style={[styles.entryRow, { backgroundColor: colors.backgroundElement, borderLeftColor: cat.color }]}>
                <View style={styles.entryInfo}>
                  <Text style={[styles.entryValue, { color: colors.text }]}>
                    {r.systolic}/{r.diastolic} {r.pulse ? `· ${r.pulse} bpm` : ''}
                  </Text>
                  <Text style={[styles.entryDate, { color: colors.textSecondary }]}>
                    {new Date(r.measured_at).toLocaleString(localeForLanguage(language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </Text>
                  {!!r.notes && (
                    <Text style={[styles.entryNotes, { color: colors.textSecondary }]} numberOfLines={2}>{r.notes}</Text>
                  )}
                </View>
                <View style={styles.entryActions}>
                  <Pressable onPress={() => openForm(r)} hitSlop={8}>
                    <Pencil size={16} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => deleteReading(r.id)} hitSlop={8}>
                    <Trash2 size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{editingReading ? t('bpEditReading') : t('bpLogBloodPressure')}</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={22} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('slDatePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                value={form.date}
                onChangeText={(v) => setForm((f) => ({ ...f, date: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('bpTimePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                value={form.time}
                onChangeText={(v) => setForm((f) => ({ ...f, time: v }))}
              />
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('bpSystolicPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.systolic}
                onChangeText={(v) => setForm((f) => ({ ...f, systolic: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder={t('bpDiastolicPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.diastolic}
                onChangeText={(v) => setForm((f) => ({ ...f, diastolic: v }))}
              />
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('bpPulseOptional')}
              placeholderTextColor={colors.textSecondary}
              keyboardType="numeric"
              value={form.pulse}
              onChangeText={(v) => setForm((f) => ({ ...f, pulse: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('slNotesOptional')}
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />
            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, (!form.systolic || !form.diastolic) && styles.saveButtonDisabled]}
              onPress={submit}
              disabled={!form.systolic || !form.diastolic}
            >
              <Text style={styles.saveButtonText}>{editingReading ? t('slSaveChanges') : t('bpSaveReading')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  latestCard: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: 4 },
  latestHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  latestLabel: { fontSize: 12.5 },
  latestValue: { fontSize: 28, fontWeight: '700' },
  latestUnit: { fontSize: 14, fontWeight: '500' },
  latestCategory: { fontSize: 13, fontWeight: '700' },
  latestMeta: { fontSize: 12, marginTop: 2 },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  chartCard: { borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  exportButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  exportButtonText: { fontSize: 12, fontWeight: '700' },
  chartLegend: { flexDirection: 'row', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11.5 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  entryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderLeftWidth: 3, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  entryInfo: { flex: 1 },
  entryValue: { fontSize: 14.5, fontWeight: '600' },
  entryDate: { fontSize: 12.5, marginTop: 4 },
  entryNotes: { fontSize: 12, marginTop: 4, fontStyle: 'italic' },
  entryActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, gap: Spacing.two },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.one },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15 },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  inputHalf: { flex: 1 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.two },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
