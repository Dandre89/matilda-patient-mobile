// My Documents -- real logging against the live /api/health-records
// backend (same table the web app's MyDocuments.tsx, the clinician
// console's Documents tab, and Iris's own coach context all read from).
//
// Scoped for this pass: manual entry (title/type/date/provider/summary)
// and real file DOWNLOAD for a record that already has one -- not file
// UPLOAD from the phone. Picking a file on-device needs
// expo-document-picker, a native module that isn't in the current dev
// build, so adding it now would mean another full EAS build-and-install
// cycle before anything else in this pass could even be tested. Flagged
// in CLAUDE.md as the next real gap to close, not silently dropped.
//
// Download works with what's already installed: expo-file-system (a
// dependency since the very first scaffold, already compiled into the
// dev client) can fetch the authenticated endpoint with a Bearer header
// and save the bytes locally, then React Native's own core Share API
// hands the saved file to the OS's native share sheet (Save to Files,
// Mail, AirDrop, etc.) -- no new native module needed.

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
  Share,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { Plus, Trash2, X, FileText, Activity, HeartPulse, Pill, ClipboardList, Download, Pencil, FolderInput } from 'lucide-react-native';
import { apiGet, apiPost, apiFetch } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { API_BASE_URL } from '../api/config';
import { getAccessToken } from '../api/auth';
import { Colors, Spacing, TealGlow } from '../constants/theme';

interface HealthRecord {
  id: number;
  title: string;
  recordType: 'bloodwork' | 'referral' | 'prescription' | 'report';
  recordDate: string;
  provider: string | null;
  summary: string | null;
  fileName: string | null;
  hasFile?: boolean;
}
interface Envelope<T> { success: boolean; data: T }

const CATEGORIES: { id: HealthRecord['recordType'] | 'all'; label: string; icon: any }[] = [
  { id: 'all', label: 'All Records', icon: FileText },
  { id: 'bloodwork', label: 'Bloodwork', icon: Activity },
  { id: 'referral', label: 'Referrals', icon: HeartPulse },
  { id: 'prescription', label: 'Prescriptions', icon: Pill },
  { id: 'report', label: 'Reports', icon: ClipboardList },
];

// Exact match to web's MyDocuments.css .doc-type-icon.<type> rules --
// corrected 2026-12-15 (graphics pass): "report" was mistakenly using
// the base/default icon color (#00bcd4, cyan) instead of its own real
// dedicated color (#ff9800, orange).
const TYPE_COLORS: Record<HealthRecord['recordType'], string> = {
  bloodwork: '#f44336',
  referral: '#9c27b0',
  prescription: '#4caf50',
  report: '#ff9800',
};

export default function DocumentsScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  // One-tap "move to a different category" quick action -- added
  // 2026-12-15 (parity re-audit): web lets a document be moved to a
  // different category without opening the full edit form (a
  // per-document <select>, PATCH /api/health-records/:id/category).
  // Mobile only ever changed category via the full edit modal's type
  // chips -- functionally similar but not the same one-tap interaction.
  // Built here as a small inline chip strip that toggles open under the
  // card (no native picker/dropdown needed, so no new dependency).
  const [movingId, setMovingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: '',
    recordType: 'bloodwork' as HealthRecord['recordType'],
    recordDate: new Date().toISOString().slice(0, 10),
    provider: '',
    summary: '',
  });

  const load = useCallback(() => {
    return apiGet<Envelope<HealthRecord[]>>('/api/health-records')
      .then((res) => setRecords((res?.data ?? []).sort((a, b) => (a.recordDate < b.recordDate ? 1 : -1))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const openNew = () => {
    setEditingId(null);
    setForm({
      title: '',
      recordType: selectedCategory === 'all' ? 'bloodwork' : (selectedCategory as HealthRecord['recordType']),
      recordDate: new Date().toISOString().slice(0, 10),
      provider: '',
      summary: '',
    });
    setFormOpen(true);
  };

  const openEdit = (r: HealthRecord) => {
    setEditingId(r.id);
    setForm({
      title: r.title,
      recordType: r.recordType,
      recordDate: r.recordDate.slice(0, 10),
      provider: r.provider || '',
      summary: r.summary || '',
    });
    setFormOpen(true);
  };

  const submit = async () => {
    if (!form.title.trim() || !form.recordDate) return;
    const body = {
      title: form.title.trim(),
      recordType: form.recordType,
      recordDate: form.recordDate,
      provider: form.provider.trim() || null,
      summary: form.summary.trim() || null,
    };
    try {
      if (editingId) {
        await apiFetch(`/api/health-records/${editingId}`, { method: 'PUT', body: JSON.stringify(body) });
      } else {
        await apiPost('/api/health-records', body);
      }
      setFormOpen(false);
      load();
    } catch {
      // Fail soft -- modal stays open, nothing is lost.
    }
  };

  const deleteRecord = async (id: number) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
    try {
      await apiFetch(`/api/health-records/${id}`, { method: 'DELETE' });
    } catch {
      load();
    }
  };

  const moveCategory = async (id: number, newType: HealthRecord['recordType']) => {
    const previous = records;
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, recordType: newType } : r)));
    setMovingId(null);
    try {
      await apiFetch(`/api/health-records/${id}/category`, {
        method: 'PATCH',
        body: JSON.stringify({ recordType: newType }),
      });
    } catch {
      setRecords(previous);
    }
  };

  const downloadFile = async (r: HealthRecord) => {
    setDownloadingId(r.id);
    try {
      const token = await getAccessToken();
      const destination = new File(Paths.cache, r.fileName || `record-${r.id}`);
      if (destination.exists) destination.delete();
      const file = await File.downloadFileAsync(`${API_BASE_URL}/api/health-records/${r.id}/file`, destination, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await Share.share({ url: file.uri, title: r.fileName || r.title });
    } catch {
      Alert.alert('Download failed', 'This record may have no file attached, or the download could not complete.');
    } finally {
      setDownloadingId(null);
    }
  };

  const filtered = selectedCategory === 'all' ? records : records.filter((r) => r.recordType === selectedCategory);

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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow} style={styles.categoryScroll}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const count = cat.id === 'all' ? records.length : records.filter((r) => r.recordType === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategory(cat.id)}
                style={[
                  styles.categoryChip,
                  { backgroundColor: active ? colors.accent : colors.backgroundElement, borderColor: active ? colors.accent : colors.backgroundSelected },
                ]}
              >
                <Icon size={16} color={active ? '#06161d' : colors.textSecondary} />
                <Text style={[styles.categoryLabel, { color: active ? '#06161d' : colors.text }]}>{cat.label}</Text>
                <Text style={[styles.categoryCount, { color: active ? '#06161d' : colors.textSecondary }]}>{count}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {filtered.length} record{filtered.length === 1 ? '' : 's'}
            </Text>
            <AnimatedPressable scaleTo={0.9} style={[styles.addButton, TealGlow, { backgroundColor: colors.accent }]} onPress={openNew}>
              <Plus size={20} color="#06161d" strokeWidth={2.5} />
            </AnimatedPressable>
          </View>

          {filtered.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No records in this category yet.</Text>
          )}

          {filtered.map((r) => (
            <View key={r.id} style={[styles.entryCard, { backgroundColor: colors.backgroundElement, borderLeftColor: TYPE_COLORS[r.recordType] }]}>
              <View style={styles.entryTop}>
                <View style={styles.entryInfo}>
                  <Text style={[styles.entryTitle, { color: colors.text }]}>{r.title}</Text>
                  <Text style={[styles.entryMeta, { color: colors.textSecondary }]}>
                    {new Date(r.recordDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    {r.provider ? ` · ${r.provider}` : ''}
                  </Text>
                </View>
                <View style={styles.entryActions}>
                  {r.hasFile && (
                    <Pressable onPress={() => downloadFile(r)} hitSlop={8} disabled={downloadingId === r.id}>
                      {downloadingId === r.id ? (
                        <ActivityIndicator size="small" color={colors.accent} />
                      ) : (
                        <Download size={18} color={colors.accent} />
                      )}
                    </Pressable>
                  )}
                  <Pressable onPress={() => setMovingId((prev) => (prev === r.id ? null : r.id))} hitSlop={8}>
                    <FolderInput size={18} color={movingId === r.id ? colors.accent : colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => openEdit(r)} hitSlop={8}>
                    <Pencil size={18} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => deleteRecord(r.id)} hitSlop={8}>
                    <Trash2 size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </View>
              {r.summary ? <Text style={[styles.entrySummary, { color: colors.textSecondary }]}>{r.summary}</Text> : null}
              {movingId === r.id && (
                <View style={styles.moveRow}>
                  <Text style={[styles.moveLabel, { color: colors.textSecondary }]}>Move to:</Text>
                  {CATEGORIES.filter((c) => c.id !== 'all' && c.id !== r.recordType).map((c) => (
                    <Pressable
                      key={c.id}
                      style={[styles.moveChip, { backgroundColor: colors.backgroundSelected }]}
                      onPress={() => moveCategory(r.id, c.id as HealthRecord['recordType'])}
                    >
                      <Text style={[styles.moveChipText, { color: colors.text }]}>{c.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{editingId ? 'Edit Record' : 'New Record'}</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={22} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Title"
              placeholderTextColor={colors.textSecondary}
              value={form.title}
              onChangeText={(v) => setForm((f) => ({ ...f, title: v }))}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
              {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => {
                const active = form.recordType === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setForm((f) => ({ ...f, recordType: cat.id as HealthRecord['recordType'] }))}
                    style={[
                      styles.typeChip,
                      { backgroundColor: active ? colors.accent : colors.backgroundElement, borderColor: active ? colors.accent : colors.backgroundSelected },
                    ]}
                  >
                    <Text style={[styles.typeChipLabel, { color: active ? '#06161d' : colors.text }]}>{cat.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Date (YYYY-MM-DD)"
              placeholderTextColor={colors.textSecondary}
              value={form.recordDate}
              onChangeText={(v) => setForm((f) => ({ ...f, recordDate: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Provider (optional)"
              placeholderTextColor={colors.textSecondary}
              value={form.provider}
              onChangeText={(v) => setForm((f) => ({ ...f, provider: v }))}
            />
            <TextInput
              style={[styles.input, styles.inputMultiline, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder="Summary (optional)"
              placeholderTextColor={colors.textSecondary}
              value={form.summary}
              onChangeText={(v) => setForm((f) => ({ ...f, summary: v }))}
              multiline
            />
            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, !form.title.trim() && styles.saveButtonDisabled]}
              onPress={submit}
              disabled={!form.title.trim()}
            >
              <Text style={styles.saveButtonText}>{editingId ? 'Save Changes' : 'Add Record'}</Text>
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
  categoryScroll: { flexGrow: 0 },
  categoryRow: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, gap: Spacing.two },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  categoryLabel: { fontSize: 12.5, fontWeight: '600' },
  categoryCount: { fontSize: 11, fontWeight: '600' },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 13, fontStyle: 'italic', marginTop: Spacing.two },
  entryCard: { borderRadius: 10, borderLeftWidth: 3, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 4 },
  entryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  entryInfo: { flex: 1, paddingRight: Spacing.two },
  entryTitle: { fontSize: 14.5, fontWeight: '600' },
  entryMeta: { fontSize: 12.5, marginTop: 4 },
  entryActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  entrySummary: { fontSize: 12.5, lineHeight: 17 },
  moveRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  moveLabel: { fontSize: 11.5, fontWeight: '600', marginRight: 2 },
  moveChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  moveChipText: { fontSize: 11.5, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, gap: Spacing.two },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.one },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15 },
  inputMultiline: { minHeight: 70, textAlignVertical: 'top' },
  typeRow: { gap: Spacing.two, paddingVertical: 2 },
  typeChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  typeChipLabel: { fontSize: 12.5, fontWeight: '600' },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.two },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
