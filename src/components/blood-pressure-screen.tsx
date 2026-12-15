// Blood Pressure -- real logging against the live backend, same AHA
// category classifier as the web app's utils/blood-pressure.ts (ported
// verbatim, same thresholds). Readings are timestamp-keyed (not one per
// day) since multiple readings a day -- morning/evening -- are normal
// for blood pressure, same as the web app's own design.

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
import { Plus, Trash2, X, HeartPulse } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import { Colors, Spacing, CardShadow } from '../constants/theme';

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
function classify(systolic: number, diastolic: number) {
  if (systolic > 180 || diastolic > 120) return { label: 'Hypertensive Crisis', color: '#f44336' };
  if (systolic >= 140 || diastolic >= 90) return { label: 'High (Stage 2)', color: '#f44336' };
  if (systolic >= 130 || diastolic >= 80) return { label: 'High (Stage 1)', color: '#ff9800' };
  if (systolic >= 120) return { label: 'Elevated', color: '#ff9800' };
  return { label: 'Normal', color: '#4caf50' };
}

export default function BloodPressureScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [readings, setReadings] = useState<BpReading[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ systolic: '', diastolic: '', pulse: '', notes: '' });

  const load = useCallback(() => {
    return apiGet<Envelope<BpReading[]>>('/api/blood-pressure/log')
      .then((res) => setReadings((res?.data ?? []).sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const submit = async () => {
    const systolic = Number(form.systolic);
    const diastolic = Number(form.diastolic);
    if (!systolic || !diastolic) return;
    try {
      await apiPost('/api/blood-pressure/log', {
        measuredAt: new Date().toISOString(),
        systolic,
        diastolic,
        pulse: form.pulse ? Number(form.pulse) : null,
        notes: form.notes.trim() || null,
      });
      setFormOpen(false);
      setForm({ systolic: '', diastolic: '', pulse: '', notes: '' });
      load();
    } catch {
      // Fail soft -- modal stays open, form isn't lost.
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
          {latest ? (
            <View style={[styles.latestCard, { backgroundColor: colors.backgroundElement }]}>
              <View style={styles.latestHeader}>
                <HeartPulse size={20} color={colors.accent} />
                <Text style={[styles.latestLabel, { color: colors.textSecondary }]}>Most recent reading</Text>
              </View>
              <Text style={[styles.latestValue, { color: colors.text }]}>
                {latest.systolic}/{latest.diastolic} <Text style={styles.latestUnit}>mmHg</Text>
              </Text>
              <Text style={[styles.latestCategory, { color: classify(latest.systolic, latest.diastolic).color }]}>
                {classify(latest.systolic, latest.diastolic).label}
              </Text>
            </View>
          ) : (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No readings logged yet.</Text>
          )}

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>History</Text>
            <Pressable style={[styles.addButton, { backgroundColor: colors.accent }]} onPress={() => setFormOpen(true)}>
              <Plus size={16} color="#06161d" />
            </Pressable>
          </View>

          {readings.map((r) => {
            const cat = classify(r.systolic, r.diastolic);
            return (
              <View key={r.id} style={[styles.entryRow, { backgroundColor: colors.backgroundElement, borderLeftColor: cat.color }]}>
                <View style={styles.entryInfo}>
                  <Text style={[styles.entryValue, { color: colors.text }]}>
                    {r.systolic}/{r.diastolic} {r.pulse ? `· ${r.pulse} bpm` : ''}
                  </Text>
                  <Text style={[styles.entryDate, { color: colors.textSecondary }]}>
                    {new Date(r.measured_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </Text>
                </View>
                <Pressable onPress={() => deleteReading(r.id)} hitSlop={8}>
                  <Trash2 size={16} color={colors.textSecondary} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.backgroundSelected }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log Blood Pressure</Text>
              <Pressable onPress={() => setFormOpen(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Systolic"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.systolic}
                onChangeText={(v) => setForm((f) => ({ ...f, systolic: v }))}
              />
              <TextInput
                style={[styles.input, styles.inputHalf, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                placeholder="Diastolic"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={form.diastolic}
                onChangeText={(v) => setForm((f) => ({ ...f, diastolic: v }))}
              />
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Pulse (optional)"
              placeholderTextColor={colors.textSecondary}
              keyboardType="numeric"
              value={form.pulse}
              onChangeText={(v) => setForm((f) => ({ ...f, pulse: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Notes (optional)"
              placeholderTextColor={colors.textSecondary}
              value={form.notes}
              onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))}
            />
            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, (!form.systolic || !form.diastolic) && styles.saveButtonDisabled]}
              onPress={submit}
              disabled={!form.systolic || !form.diastolic}
            >
              <Text style={styles.saveButtonText}>Save Reading</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  latestCard: { ...CardShadow, borderRadius: 14, padding: Spacing.three, gap: 4 },
  latestHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  latestLabel: { fontSize: 12.5 },
  latestValue: { fontSize: 28, fontWeight: '700' },
  latestUnit: { fontSize: 14, fontWeight: '500' },
  latestCategory: { fontSize: 13, fontWeight: '700' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  addButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  entryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderLeftWidth: 3, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  entryInfo: { flex: 1 },
  entryValue: { fontSize: 14.5, fontWeight: '600' },
  entryDate: { fontSize: 12.5, marginTop: 2 },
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
