// Sleep Tracking -- real logging against the live backend's
// /api/sleep/log, same per-stage minutes (deep/light/rem/awake) +
// quality rating as the web app's SleepTracking.tsx. Each night shows a
// simple proportional composition bar (plain Views, not a charting
// library) rather than a fake chart -- matches the web app's own fix
// away from a hardcoded/fake sleep visualization toward the real
// logged per-stage minutes.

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
import { Plus, Trash2, X, Moon } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { Colors, Spacing, CardShadow } from '../constants/theme';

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
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [logs, setLogs] = useState<SleepLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ deep: '', light: '', rem: '', awake: '', quality: 'Good' as Quality, notes: '' });

  const load = useCallback(() => {
    return apiGet<Envelope<SleepLog[]>>('/api/sleep/log')
      .then((res) => setLogs((res?.data ?? []).sort((a, b) => (a.date < b.date ? 1 : -1))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const submit = async () => {
    const deep = Number(form.deep) || 0;
    const light = Number(form.light) || 0;
    const rem = Number(form.rem) || 0;
    const awake = Number(form.awake) || 0;
    if (deep + light + rem + awake === 0) return;
    try {
      await apiPost('/api/sleep/log', {
        date: todayDateString(),
        deep,
        light,
        rem,
        awake,
        quality: form.quality,
        notes: form.notes.trim() || null,
      });
      setFormOpen(false);
      setForm({ deep: '', light: '', rem: '', awake: '', quality: 'Good', notes: '' });
      load();
    } catch {
      // Fail soft -- modal stays open.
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
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Nightly Logs</Text>
            <Pressable
              style={[styles.addButton, { backgroundColor: colors.accent }]}
              onPress={() => {
                setForm({ deep: '', light: '', rem: '', awake: '', quality: 'Good', notes: '' });
                setFormOpen(true);
              }}
            >
              <Plus size={16} color="#06161d" />
            </Pressable>
          </View>

          {logs.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No sleep logs yet.</Text>
          ) : (
            logs.map((log) => {
              const total = log.deep + log.light + log.rem + log.awake;
              return (
                <View key={log.id} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderLeft}>
                      <Moon size={16} color={colors.accent} />
                      <Text style={[styles.cardDate, { color: colors.text }]}>{log.date}</Text>
                    </View>
                    <Pressable onPress={() => deleteLog(log.id)} hitSlop={8}>
                      <Trash2 size={16} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                  <Text style={[styles.cardTotal, { color: colors.text }]}>
                    {formatMinutes(total)} total {log.quality ? `· ${log.quality}` : ''}
                  </Text>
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
                          {stage} {formatMinutes(log[stage])}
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
        <View style={styles.modalOverlay}>
          <ScrollView style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.backgroundSelected }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log Last Night</Text>
              <Pressable onPress={() => setFormOpen(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Deep (min)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.deep}
                onChangeText={(v) => setForm((f) => ({ ...f, deep: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Light (min)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.light}
                onChangeText={(v) => setForm((f) => ({ ...f, light: v }))}
              />
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="REM (min)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.rem}
                onChangeText={(v) => setForm((f) => ({ ...f, rem: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Awake (min)"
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
                  <Text style={{ color: form.quality === q ? '#06161d' : colors.text, fontSize: 12.5, fontWeight: '600' }}>{q}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Notes (optional)"
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />

            <Pressable style={[styles.saveButton, { backgroundColor: colors.accent }]} onPress={submit}>
              <Text style={styles.saveButtonText}>Save</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  card: { ...CardShadow, borderRadius: 12, padding: Spacing.three, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardDate: { fontSize: 14, fontWeight: '700' },
  cardTotal: { fontSize: 15, fontWeight: '600' },
  compositionBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, textTransform: 'capitalize' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: Spacing.four, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  formRow: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.two },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15, marginBottom: Spacing.two },
  inputHalf: { flex: 1, marginBottom: 0 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.two, flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginBottom: Spacing.three },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
