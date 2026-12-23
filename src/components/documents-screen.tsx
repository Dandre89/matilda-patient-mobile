// My Documents -- real logging against the live /api/health-records
// backend (same table the web app's MyDocuments.tsx, the clinician
// console's Documents tab, and Iris's own coach context all read from).
//
// Real file UPLOAD added 2026-12-16, closing the gap flagged below --
// `expo-document-picker` (a new native module, part of this session's
// batched native-module EAS build) picks a file from the phone's own
// Files app; its bytes are read as base64 via expo-file-system's
// `File` class (already used elsewhere in this file for downloads) and
// POSTed as `fileData`/`fileMimeType` on the same real
// `POST /api/health-records` endpoint web's own file-upload path
// already uses (see healthcare-ai-main's "Real file-byte storage +
// download" CLAUDE.md entry) -- no backend change needed, that storage
// already exists and already accepts base64 on create.
//
// Full parity audit against web's real MyDocuments.tsx, 2026-12-16
// (eighth page in the page-by-page series). Real gap found and closed:
// web's ONLY manual-entry path isn't a free-text summary form at all --
// it's a structured biomarker picker (AVAILABLE_MARKERS: glucose, A1c,
// cholesterol panel, blood pressure, weight, BMI, sleep), and entering
// glucose or A1c through it ALSO creates a real glucose/A1c log entry
// (handleManualSave calls addReading/addA1cReading), not just document
// metadata -- a materially different behavior from what mobile's
// plain free-text summary field could ever produce. Added the marker
// picker + the same glucose/A1c cross-logging side effect, layered
// onto mobile's existing form rather than replacing it outright:
// mobile's title/summary fields stay freely editable (a real, useful
// divergence from web, which hardcodes the title to "Manual Lab
// Entry" with no way to customize it) -- but when one or more markers
// are selected, the summary is auto-built from them on save
// (buildMarkerSummary, ported verbatim, same "literal restatement,
// never an estimate" discipline), same as web's own always-overwrite
// behavior for this path. PDF/file-upload extraction (pdfjs-dist,
// browser-only) remains out of scope, same reason as above.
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
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Share,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { Plus, Trash2, X, FileText, Activity, HeartPulse, Pill, ClipboardList, Download, Pencil, FolderInput, Upload } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import { apiGet, apiPost, apiFetch } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { API_BASE_URL } from '../api/config';
import { getAccessToken } from '../api/auth';
import { Spacing, tealGlowFor } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';

interface HealthRecord {
  id: number;
  title: string;
  recordType: 'bloodwork' | 'referral' | 'prescription' | 'report';
  recordDate: string;
  provider: string | null;
  summary: string | null;
  fileName: string | null;
  hasFile?: boolean;
  // Bidirectional Documents (2026-12-22): set only when a clinician
  // shared this record, undefined for the patient's own -- what the
  // badge and the edit/delete locks below both key off.
  uploadedByClinicianId?: number;
  uploadedByClinicianName?: string;
}
interface Envelope<T> { success: boolean; data: T }

const CATEGORIES: { id: HealthRecord['recordType'] | 'all'; labelKey: string; icon: any }[] = [
  { id: 'all', labelKey: 'docsAllRecords', icon: FileText },
  { id: 'bloodwork', labelKey: 'docsBloodwork', icon: Activity },
  { id: 'referral', labelKey: 'docsReferrals', icon: HeartPulse },
  { id: 'prescription', labelKey: 'docsPrescriptions', icon: Pill },
  { id: 'report', labelKey: 'docsReports', icon: ClipboardList },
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

// Ported verbatim from web's own AVAILABLE_MARKERS / buildMarkerSummary
// -- same ids/labels/units, backing the "Log Biomarkers" section below.
const AVAILABLE_MARKERS: { id: string; label: string; labelKey: string; unit: string }[] = [
  { id: 'glucose', label: 'Fasting Glucose', labelKey: 'markerGlucose', unit: 'mg/dL' },
  { id: 'a1c', label: 'HbA1c', labelKey: 'markerA1c', unit: '%' },
  { id: 'totalCholesterol', label: 'Total Cholesterol', labelKey: 'markerTotalChol', unit: 'mg/dL' },
  { id: 'ldl', label: 'LDL Cholesterol', labelKey: 'markerLdl', unit: 'mg/dL' },
  { id: 'hdl', label: 'HDL Cholesterol', labelKey: 'markerHdl', unit: 'mg/dL' },
  { id: 'triglycerides', label: 'Triglycerides', labelKey: 'markerTriglycerides', unit: 'mg/dL' },
  { id: 'bloodPressure', label: 'Blood Pressure', labelKey: 'markerBp', unit: 'mmHg' },
  { id: 'weight', label: 'Weight', labelKey: 'markerWeight', unit: '' },
  { id: 'bmi', label: 'BMI', labelKey: 'markerBmi', unit: '' },
  { id: 'sleep', label: 'Sleep Duration', labelKey: 'markerSleep', unit: 'hours' },
];

function buildMarkerSummary(healthcareData: Record<string, any>): string | undefined {
  const parts: string[] = [];
  AVAILABLE_MARKERS.forEach(({ id, label, unit }) => {
    const val = healthcareData[id];
    if (val === undefined || val === null || val === '') return;
    const unitSuffix = id === 'weight' || !unit ? '' : ` ${unit}`;
    parts.push(`${label}: ${val}${unitSuffix}`);
  });
  return parts.length > 0 ? parts.join(', ') : undefined;
}

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function DocumentsScreen() {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();
  const locale = localeForLanguage(language);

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
  // Structured biomarker entry, mirroring web's own Manual Target
  // Addition section -- see top-of-file comment. Glucose/A1c markers
  // here also create a real log entry, not just document metadata.
  const [selectedMarkerIds, setSelectedMarkerIds] = useState<string[]>([]);
  const [markerValues, setMarkerValues] = useState<Record<string, string>>({});
  const [weightUnit, setWeightUnit] = useState<'lbs' | 'kg' | 'stone'>('lbs');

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
      // Fixed 2026-12-16, found while adding file upload below: this was
      // `new Date().toISOString().slice(0, 10)` -- the exact same
      // UTC-conversion timezone bug the web app's own CLAUDE.md has
      // already documented and fixed app-wide (an evening entry rolls
      // onto tomorrow's date once toISOString converts to UTC first).
      // formatDateStr below reads the Date's own local fields instead.
      recordDate: formatDateStr(new Date()),
      provider: '',
      summary: '',
    });
    setSelectedMarkerIds([]);
    setMarkerValues({});
    setWeightUnit('lbs');
    setFormOpen(true);
  };

  // Real file upload -- opens the phone's own file picker, reads the
  // chosen file's bytes as base64, and creates a record carrying it.
  // Title defaults to the file's own name (editable later via the
  // normal edit form, same as any other record); category defaults to
  // whichever tab is currently active, same convention "move to
  // category" already established elsewhere in this file.
  const [isUploading, setIsUploading] = useState(false);
  const uploadFile = async () => {
    let result: DocumentPicker.DocumentPickerResult;
    try {
      result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    } catch {
      return;
    }
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setIsUploading(true);
    try {
      const file = new File(asset.uri);
      const base64 = await file.base64();
      const body = {
        title: asset.name || 'Uploaded Document',
        recordType: selectedCategory === 'all' ? 'report' : (selectedCategory as HealthRecord['recordType']),
        recordDate: formatDateStr(new Date()),
        provider: null,
        summary: null,
        fileData: base64,
        // FIXED 2026-12-21 (Darren, live-tested after the clinician-side
        // download fix: real downloads worked but every file came back
        // named "document"/"document-5" instead of its real name) --
        // this call never sent `fileName` at all, only `title` (web's
        // own MyDocuments.tsx upload always sends both). The backend
        // stores file_name separately from title specifically for the
        // Content-Disposition header on download, so without this the
        // column was always NULL for a mobile upload regardless of what
        // the title showed in the list.
        fileName: asset.name || undefined,
        fileMimeType: asset.mimeType || 'application/octet-stream',
      };
      await apiPost('/api/health-records', body);
      load();
    } catch {
      Alert.alert(t('docsUploadFailedTitle'), t('docsUploadFailedBody'));
    } finally {
      setIsUploading(false);
    }
  };

  const openEdit = (r: HealthRecord) => {
    // Bidirectional Documents (2026-12-22): defense in depth -- the
    // Pencil button itself is already hidden for a clinician-shared
    // record (see the card render below), but guard the function
    // too in case anything else ever calls it. Real enforcement is
    // server-side (health-records.service.js's own
    // uploaded_by_clinician_id IS NULL check).
    if (r.uploadedByClinicianId) {
      Alert.alert(t('docsSharedRecordLockedTitle'), t('docsCantEditShared'));
      return;
    }
    setEditingId(r.id);
    setForm({
      title: r.title,
      recordType: r.recordType,
      recordDate: r.recordDate.slice(0, 10),
      provider: r.provider || '',
      summary: r.summary || '',
    });
    setSelectedMarkerIds([]);
    setMarkerValues({});
    setWeightUnit('lbs');
    setFormOpen(true);
  };

  const submit = async () => {
    if (!form.title.trim() || !form.recordDate) return;

    // Biomarker side effects -- same as web's handleManualSave: logging
    // glucose or A1c through this form also writes a real reading,
    // not just document metadata.
    if (selectedMarkerIds.includes('glucose') && markerValues.glucose) {
      apiPost('/api/blood-glucose', { value: parseFloat(markerValues.glucose), type: 'fasting' }).catch(() => {});
    }
    if (selectedMarkerIds.includes('a1c') && markerValues.a1c) {
      apiPost('/api/a1c', { date: form.recordDate, value: parseFloat(markerValues.a1c) }).catch(() => {});
    }

    let summary = form.summary.trim() || null;
    if (selectedMarkerIds.length > 0) {
      const healthcareData: Record<string, any> = {};
      selectedMarkerIds.forEach((id) => {
        const val = markerValues[id];
        if (val === undefined || val === '') return;
        healthcareData[id] = id === 'weight' ? `${val} ${weightUnit}` : (isNaN(parseFloat(val)) ? val : parseFloat(val));
      });
      // Same always-overwrite behavior as web's own manual-entry path
      // when markers are present -- a literal restatement of exactly
      // what was entered, never an estimate.
      summary = buildMarkerSummary(healthcareData) ?? summary;
    }

    const body = {
      title: form.title.trim(),
      recordType: form.recordType,
      recordDate: form.recordDate,
      provider: form.provider.trim() || null,
      summary,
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
    // Same defense-in-depth as openEdit above -- the Trash2 button is
    // already hidden for a clinician-shared record.
    const target = records.find((r) => r.id === id);
    if (target?.uploadedByClinicianId) {
      Alert.alert(t('docsSharedRecordLockedTitle'), t('docsCantDeleteShared'));
      return;
    }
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
      Alert.alert(t('docsDownloadFailedTitle'), t('docsDownloadFailedBody'));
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
                <Text style={[styles.categoryLabel, { color: active ? '#06161d' : colors.text }]}>{t(cat.labelKey)}</Text>
                <Text style={[styles.categoryCount, { color: active ? '#06161d' : colors.textSecondary }]}>{count}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {filtered.length === 1
                ? t('docsRecordSingular', { count: String(filtered.length) })
                : t('docsRecordsPlural', { count: String(filtered.length) })}
            </Text>
            <View style={styles.headerButtonRow}>
              <AnimatedPressable
                scaleTo={0.9}
                style={[styles.uploadButton, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}
                onPress={uploadFile}
                disabled={isUploading}
              >
                {isUploading ? <ActivityIndicator size="small" color={colors.accent} /> : <Upload size={18} color={colors.accent} />}
              </AnimatedPressable>
              <AnimatedPressable scaleTo={0.9} style={[styles.addButton, tealGlowFor(colors.accent), { backgroundColor: colors.accent }]} onPress={openNew}>
                <Plus size={20} color="#06161d" strokeWidth={2.5} />
              </AnimatedPressable>
            </View>
          </View>

          {filtered.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('docsNoRecordsYet')}</Text>
          )}

          {filtered.map((r) => (
            <View key={r.id} style={[styles.entryCard, { backgroundColor: colors.backgroundElement, borderLeftColor: TYPE_COLORS[r.recordType] }]}>
              <View style={styles.entryTop}>
                <View style={styles.entryInfo}>
                  <Text style={[styles.entryTitle, { color: colors.text }]}>{r.title}</Text>
                  <Text style={[styles.entryMeta, { color: colors.textSecondary }]}>
                    {new Date(r.recordDate).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}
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
                  {/* Bidirectional Documents (2026-12-22): Edit/Delete
                      simply don't render for a clinician-shared record --
                      View/Download/move-category stay available either
                      way, see the top-of-file comment for the full
                      reasoning. */}
                  {!r.uploadedByClinicianId && (
                    <Pressable onPress={() => openEdit(r)} hitSlop={8}>
                      <Pencil size={18} color={colors.textSecondary} />
                    </Pressable>
                  )}
                  {!r.uploadedByClinicianId && (
                    <Pressable onPress={() => deleteRecord(r.id)} hitSlop={8}>
                      <Trash2 size={18} color={colors.textSecondary} />
                    </Pressable>
                  )}
                </View>
              </View>
              {r.uploadedByClinicianId && (
                <Text style={[styles.sharedByText, { color: colors.accent }]}>
                  {r.uploadedByClinicianName
                    ? t('docsSharedByClinician', { name: r.uploadedByClinicianName })
                    : t('docsSharedByYourClinician')}
                </Text>
              )}
              {r.summary ? <Text style={[styles.entrySummary, { color: colors.textSecondary }]}>{r.summary}</Text> : null}
              {movingId === r.id && (
                <View style={styles.moveRow}>
                  <Text style={[styles.moveLabel, { color: colors.textSecondary }]}>{t('docsMoveTo')}</Text>
                  {CATEGORIES.filter((c) => c.id !== 'all' && c.id !== r.recordType).map((c) => (
                    <Pressable
                      key={c.id}
                      style={[styles.moveChip, { backgroundColor: colors.backgroundSelected }]}
                      onPress={() => moveCategory(r.id, c.id as HealthRecord['recordType'])}
                    >
                      <Text style={[styles.moveChipText, { color: colors.text }]}>{t(c.labelKey)}</Text>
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
          <ScrollView showsVerticalScrollIndicator={false} style={[styles.modalCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{editingId ? t('docsEditRecord') : t('docsNewRecord')}</Text>
              <AnimatedPressable onPress={() => setFormOpen(false)} hitSlop={4} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                <X size={22} color={colors.text} strokeWidth={2.5} />
              </AnimatedPressable>
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('docsTitlePlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={form.title}
              onChangeText={(v) => setForm((f) => ({ ...f, title: v }))}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow} style={styles.typeRowScroll}>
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
                    <Text style={[styles.typeChipLabel, { color: active ? '#06161d' : colors.text }]}>{t(cat.labelKey)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('docsDatePlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={form.recordDate}
              onChangeText={(v) => setForm((f) => ({ ...f, recordDate: v }))}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('docsProviderPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={form.provider}
              onChangeText={(v) => setForm((f) => ({ ...f, provider: v }))}
            />
            <TextInput
              style={[styles.input, styles.inputMultiline, { backgroundColor: colors.backgroundElement, color: colors.text }]}
              placeholder={t('docsSummaryPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={form.summary}
              onChangeText={(v) => setForm((f) => ({ ...f, summary: v }))}
              multiline
            />

            {/* Log Biomarkers -- ported from web's "Add Target Markers"
                section. Picking Glucose or A1c here also writes a real
                reading, not just document metadata -- see submit(). */}
            <View style={[styles.markerSection, { borderColor: colors.cardBorder }]}>
              <Text style={[styles.markerSectionLabel, { color: colors.accent }]}>{t('docsLogBiomarkers')}</Text>
              {AVAILABLE_MARKERS.filter((m) => !selectedMarkerIds.includes(m.id)).length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.markerAddRow}>
                  {AVAILABLE_MARKERS.filter((m) => !selectedMarkerIds.includes(m.id)).map((m) => (
                    <Pressable
                      key={m.id}
                      style={[styles.markerAddChip, { borderColor: colors.backgroundSelected, backgroundColor: colors.backgroundElement }]}
                      onPress={() => setSelectedMarkerIds((prev) => [...prev, m.id])}
                    >
                      <Plus size={13} color={colors.accent} />
                      <Text style={[styles.markerAddChipText, { color: colors.text }]}>{t(m.labelKey)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {selectedMarkerIds.map((id) => {
                const markerDef = AVAILABLE_MARKERS.find((m) => m.id === id)!;
                return (
                  <View key={id} style={styles.markerValueRow}>
                    <Text style={[styles.markerValueLabel, { color: colors.textSecondary }]}>
                      {t(markerDef.labelKey)}{id !== 'weight' && markerDef.unit ? ` (${markerDef.unit})` : ''}
                    </Text>
                    <View style={styles.markerValueInputRow}>
                      <TextInput
                        style={[styles.input, styles.markerValueInput, { backgroundColor: colors.backgroundElement, color: colors.text }]}
                        placeholder={id === 'bloodPressure' ? '120/80' : '0'}
                        placeholderTextColor={colors.textSecondary}
                        keyboardType={id === 'bloodPressure' ? 'default' : 'decimal-pad'}
                        value={markerValues[id] ?? ''}
                        onChangeText={(v) => setMarkerValues((prev) => ({ ...prev, [id]: v }))}
                      />
                      {id === 'weight' && (
                        <Pressable
                          style={[styles.weightUnitChip, { backgroundColor: colors.backgroundSelected }]}
                          onPress={() => setWeightUnit((u) => (u === 'lbs' ? 'kg' : u === 'kg' ? 'stone' : 'lbs'))}
                        >
                          <Text style={[styles.weightUnitChipText, { color: colors.text }]}>{weightUnit}</Text>
                        </Pressable>
                      )}
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          setSelectedMarkerIds((prev) => prev.filter((mId) => mId !== id));
                          setMarkerValues((prev) => {
                            const next = { ...prev };
                            delete next[id];
                            return next;
                          });
                        }}
                      >
                        <X size={18} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>

            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.accent }, !form.title.trim() && styles.saveButtonDisabled]}
              onPress={submit}
              disabled={!form.title.trim()}
            >
              <Text style={styles.saveButtonText}>{editingId ? t('slSaveChanges') : t('docsAddRecord')}</Text>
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
  categoryScroll: { flexGrow: 0 },
  categoryRow: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, gap: Spacing.two },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  categoryLabel: { fontSize: 12.5, fontWeight: '600' },
  categoryCount: { fontSize: 11, fontWeight: '600' },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headerButtonRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  uploadButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 13, fontStyle: 'italic', marginTop: Spacing.two },
  entryCard: { borderRadius: 10, borderLeftWidth: 3, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 4 },
  entryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  entryInfo: { flex: 1, paddingRight: Spacing.two },
  entryTitle: { fontSize: 14.5, fontWeight: '600' },
  entryMeta: { fontSize: 12.5, marginTop: 4 },
  entryActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  entrySummary: { fontSize: 12.5, lineHeight: 17 },
  sharedByText: { fontSize: 11.5, fontWeight: '600', marginTop: 2 },
  moveRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  moveLabel: { fontSize: 11.5, fontWeight: '600', marginRight: 2 },
  moveChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  moveChipText: { fontSize: 11.5, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1.5, padding: Spacing.four, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 15, marginBottom: Spacing.two },
  inputMultiline: { minHeight: 70, textAlignVertical: 'top' },
  typeRow: { gap: Spacing.two, paddingVertical: 2 },
  typeRowScroll: { marginBottom: Spacing.two },
  typeChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  typeChipLabel: { fontSize: 12.5, fontWeight: '600' },
  markerSection: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, padding: Spacing.three, marginBottom: Spacing.two, gap: Spacing.two },
  markerSectionLabel: { fontSize: 13, fontWeight: '700' },
  markerAddRow: { gap: 6, paddingVertical: 2 },
  markerAddChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  markerAddChipText: { fontSize: 11.5, fontWeight: '600' },
  markerValueRow: { gap: 4 },
  markerValueLabel: { fontSize: 11.5, fontWeight: '600' },
  markerValueInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  markerValueInput: { flex: 1, marginBottom: 0 },
  weightUnitChip: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 11 },
  weightUnitChipText: { fontSize: 12.5, fontWeight: '600' },
  saveButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.two },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { color: '#06161d', fontSize: 15, fontWeight: '700' },
});
