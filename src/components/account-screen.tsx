// Account -- real profile view/edit + Emergency Contacts + Security
// (2FA) + Clinician Access, against the live backend.
//
// "My Devices" (Bluetooth watch pairing + sync, 2026-12-17): a direct
// port of web's Moyoung BLE protocol (watchBluetooth.ts -> the same
// file here, re-targeted at react-native-ble-plx instead of the Web
// Bluetooth API -- see that file's own top comment). Mirrors web's
// in-browser "Pair & Sync (Chrome Bluetooth)" flow, not the separate
// Python/Task-Scheduler auto-sync path -- there's no equivalent of a
// background script on a phone, so this runs the same way web's own
// browser-tab sync does: foreground only, same real limitation web's
// own CLAUDE.md already documents for its version. FLAGGED HONESTLY:
// this has never run against real hardware -- see useWatchSync.ts and
// watchBluetooth.ts's own comments. Treat the first live attempt as a
// debugging session, the same way web's version needed several rounds
// before the byte offsets and command IDs were right.
//
// Existing Conditions + Medications, Matilda's Learning Progress, and
// Messages from Clinician added 2026-12-15 (parity re-audit): all
// three existed on web and had zero mobile equivalent -- confirmed by
// grepping this file for each section's real heading text before
// starting. All three are read-only GETs against endpoints that
// already exist and need no new native module.
//
// "Reset Learning Progress" (2026-12-16, closing the gap flagged
// above): same password-reverification web's own
// handleResetLearningProgress uses -- a real Cognito InitiateAuth
// check (new `verifyPassword` in api/auth.ts, no session/token
// side-effects) before the actual backend reset call, so a wrong or
// empty password genuinely can't restart the learning clock. Same
// real endpoint as web (`POST /api/insights/learning-progress/reset`).
//
// Full parity audit against web's real AccountManagement.tsx,
// 2026-12-16 (ninth page in the page-by-page series). One real gap:
// Date of Birth had no way to ever be edited on mobile -- the edit
// form only had firstName/lastName/phone/address fields, and
// saveProfile always sent `user.dateOfBirth` straight back unchanged.
// Web's own DOB field IS genuinely editable (a calendar-picker
// `<input readOnly>` whose VALUE is set by clicking dates in a popup
// calendar, not typed -- the `readOnly` only blocks typing, not
// editing). Added a plain YYYY-MM-DD text field to mobile's edit form
// instead of porting a full calendar-picker UI -- same established
// pattern as Blood Pressure/Sleep Tracking's own date fields, since
// no date-picker native dependency exists anywhere in this app yet.
// Emergency contacts share the SAME save action as the rest of the
// profile -- the backend's updateProfile is this app's one catch-all
// "save everything" endpoint (POST /api/user/profile, required fields
// firstName/lastName/email/dateOfBirth/address on every call), so
// emergencyContacts rides along in the same payload rather than a
// separate endpoint, matching the web app's own AccountManagement.tsx.

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, StyleSheet, Pressable, ScrollView, TextInput, ActivityIndicator, Alert, Modal } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, RotateCcw, Bluetooth, ChevronDown, ChevronUp, CheckCircle2 } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { verifyPassword } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { useWatchSync } from '../context/WatchSyncContext';
import { Spacing, CardShadow, type ThemePalette } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';
import { Text } from './scaled-text';
import TwoFactorSection from './two-factor-section';
import ChangePasswordSection from './change-password-section';
import DeleteAccountSection from './delete-account-section';

interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
  email?: string;
  address?: string;
}
interface ActiveUser {
  firstName?: string;
  lastName?: string;
  email?: string;
  dateOfBirth?: string;
  phone?: string;
  address?: string;
  emergencyContacts?: EmergencyContact[] | EmergencyContact;
}
interface ClinicianLink {
  invite_code: string;
  practice_name: string;
  clinician_label?: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
}
interface PatientMedication {
  id: number;
  name: string;
  dosage: string | null;
  frequency: string | null;
  status: string;
  prescriber: string | null;
}
interface PatientClinicianMessage {
  id: number;
  message: string;
  severity: 'info' | 'warning' | 'alert';
  created_at: string;
  clinician_display_name: string | null;
  clinician_practice_name: string | null;
}
interface LearningProgress {
  daysLogged: number;
  daysRequired: number;
  pct: number;
  complete: boolean;
}
interface Envelope<T> { success: boolean; data: T }

const MESSAGE_SEVERITY_COLOR: Record<PatientClinicianMessage['severity'], string> = {
  info: '#00bcd4',
  warning: '#ffb74d',
  alert: '#f44336',
};
// Real per-status colors, exact values from AccountManagement.css's own
// .clinician-link-status--* rules -- fixed 2026-12-15, Darren's "looks a
// little bit too plain" report. The status text was previously always
// rendered in plain muted gray regardless of status; web actually colors
// it (pending amber, accepted cyan, declined/revoked gray).
const LINK_STATUS_COLOR: Record<ClinicianLink['status'], string> = {
  pending: '#ffb74d',
  accepted: '#00bcd4',
  declined: '#8b9cb6',
  revoked: '#8b9cb6',
};

export default function AccountScreen() {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();
  const { signOut } = useAuth();

  const [user, setUser] = useState<ActiveUser | null>(null);
  const [links, setLinks] = useState<ClinicianLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', address: '', dateOfBirth: '' });
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [medications, setMedications] = useState<PatientMedication[]>([]);
  const [medicationsLoading, setMedicationsLoading] = useState(true);
  const [clinicianMessages, setClinicianMessages] = useState<PatientClinicianMessage[]>([]);
  const [clinicianMessagesLoading, setClinicianMessagesLoading] = useState(true);
  const [learningProgress, setLearningProgress] = useState<LearningProgress | null>(null);
  // "Reset Learning Progress" -- password-reverified destructive action,
  // same shape as web's own showResetConfirm/resetPassword/resetError/
  // resetSubmitting.
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  // "My Devices" (Bluetooth watch pairing + sync, 2026-12-17) -- the
  // actual BLE/protocol/sync state lives in useWatchSync.ts; this screen
  // only owns the picker-modal-open and log-expanded UI flags.
  const watchSync = useWatchSync();
  const [showDevicePicker, setShowDevicePicker] = useState(false);
  // 2026-12-24, Darren: "there's actually no reason we need to be
  // presenting any device other than the device approved for
  // Bluetooth... it either sees the device it's supposed to see... and
  // pairs to it, with the system allowing the user to manually tap it as
  // a manual fallback." The raw scanned-device list (everything nearby,
  // AirTags/earbuds/smart-home gear included) is now hidden by default
  // -- false, until the person explicitly asks to see it as a fallback.
  const [showAllDevices, setShowAllDevices] = useState(false);
  const [showSyncLog, setShowSyncLog] = useState(false);
  // Soft "sync going stale" nudge (2026-12-21, Darren: worried about real
  // watch-data loss if MATILDA isn't opened for a few days -- see
  // WatchSyncContext.tsx's own comment for why there's no true background
  // sync on iOS, so this is the only lever that actually exists). 48
  // hours is the real, documented ceiling worth warning before, not an
  // arbitrary number: our own sync code only ever requests up to ~2-3
  // days of steps/sleep history, and the watch's passive heart-rate
  // command has a hard firmware cap of exactly 48 hours of history --
  // past that point data genuinely starts becoming unrecoverable, not
  // just "a bit stale."
  const STALE_SYNC_WARNING_MS = 48 * 60 * 60 * 1000;
  const msSinceLastSync = watchSync.status?.lastImportedAt
    ? Date.now() - new Date(watchSync.status.lastImportedAt).getTime()
    : null;
  const syncIsStale = msSinceLastSync !== null && msSinceLastSync > STALE_SYNC_WARNING_MS;
  const [pickerViewHeight, setPickerViewHeight] = useState(0);
  const [pickerContentHeight, setPickerContentHeight] = useState(0);
  const [pickerScrollY, setPickerScrollY] = useState(0);
  // 2026-12-24, Darren: "when the watch pairs, maybe right after the
  // prompt, I want the My Devices card to be scrolled into view so the
  // user can see the progress of the pairing." A plain ref (not state)
  // for the card's measured Y -- it only needs to be read once, at the
  // moment pairing starts, never drive a re-render of its own.
  const scrollRef = useRef<any>(null);
  const myDevicesSectionY = useRef(0);

  const normalizeContacts = (raw?: EmergencyContact[] | EmergencyContact): EmergencyContact[] => {
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [raw];
  };

  const load = useCallback(() => {
    return Promise.allSettled([
      apiGet<ActiveUser>('/api/user/active'),
      apiGet<Envelope<ClinicianLink[]>>('/api/clinician-link/mine'),
      apiGet<Envelope<PatientMedication[]>>('/api/patient/medications'),
      apiGet<Envelope<PatientClinicianMessage[]>>('/api/patient/clinician-messages'),
      apiGet<Envelope<LearningProgress>>('/api/insights/learning-progress'),
    ]).then(([userRes, linksRes, medsRes, messagesRes, progressRes]) => {
      if (userRes.status === 'fulfilled') {
        setUser(userRes.value);
        setForm({
          firstName: userRes.value.firstName || '',
          lastName: userRes.value.lastName || '',
          phone: userRes.value.phone || '',
          address: userRes.value.address || '',
          dateOfBirth: userRes.value.dateOfBirth || '',
        });
        setContacts(normalizeContacts(userRes.value.emergencyContacts));
      }
      if (linksRes.status === 'fulfilled') setLinks(linksRes.value?.data ?? []);
      if (medsRes.status === 'fulfilled') setMedications(medsRes.value?.data ?? []);
      setMedicationsLoading(false);
      if (messagesRes.status === 'fulfilled') setClinicianMessages(messagesRes.value?.data ?? []);
      setClinicianMessagesLoading(false);
      if (progressRes.status === 'fulfilled') setLearningProgress(progressRes.value?.data ?? null);
    });
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  // Confirms the typed password against real Cognito (so this isn't
  // just a UI checkbox), then calls the backend reset. Nothing here
  // deletes any logged health data -- same as web, only the learning-
  // progress clock moves. Left on screen and fails loudly (inline error
  // inside the modal, not a toast) so a wrong password is obvious right
  // where it was just typed.
  const handleResetLearningProgress = async () => {
    setResetError('');
    if (!resetPassword) {
      setResetError(t('acctEnterPasswordConfirm'));
      return;
    }
    setResetSubmitting(true);
    try {
      const email = user?.email || '';
      const ok = await verifyPassword(email, resetPassword);
      if (!ok) {
        setResetError(t('acctIncorrectPassword'));
        return;
      }
      const res = await apiPost<Envelope<LearningProgress>>('/api/insights/learning-progress/reset', {});
      setLearningProgress(res?.data ?? null);
      setShowResetConfirm(false);
      setResetPassword('');
    } catch (e: any) {
      setResetError(e?.message || t('acctCouldNotVerifyPassword'));
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleOpenDevicePicker = () => {
    setShowAllDevices(false);
    setShowDevicePicker(true);
    watchSync.startScan();
  };

  // 2026-12-24, Darren: "Pair Now button [should be] the equivalent of
  // going to the account page and within My Devices tapping Pair and
  // Sync... one button press... just like... the Pair and Sync button."
  // The global banner (mounted outside this screen entirely) can only
  // navigate here with a param -- it can't call a function on a screen
  // instance that may not even be mounted yet. Consuming that param here
  // and firing the EXACT same handler the real button calls is what
  // makes the two actually equivalent, not just two taps that land on
  // the same screen.
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  useEffect(() => {
    if (route.params?.autoOpenPicker) {
      navigation.setParams({ autoOpenPicker: undefined });
      handleOpenDevicePicker();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.autoOpenPicker]);

  const handlePickDevice = (deviceId: string) => {
    watchSync.stopScan();
    setShowDevicePicker(false);
    watchSync.connectAndSync(deviceId);
    // 2026-12-24, Darren: "right after the prompt, I want the My Devices
    // card to be scrolled into view so the user can see the progress of
    // the pairing." The Modal's own close animation needs a beat to clear
    // the screen first, or the two animations visibly fight each other.
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, myDevicesSectionY.current - 16), animated: true });
    }, 300);
  };

  const handleForgetDevice = () => {
    Alert.alert(
      t('acctForgetWatchTitle'),
      t('acctForgetWatchBody'),
      [
        { text: t('commonCancel'), style: 'cancel' },
        { text: t('commonForget'), style: 'destructive', onPress: () => watchSync.forgetDevice() },
      ],
    );
  };

  const saveProfile = async () => {
    if (!user) return;
    setIsSaving(true);
    try {
      // Strip any fully-blank contact row (e.g. one just added and not
      // yet filled in) before saving -- the backend stores whatever's
      // posted verbatim, so an empty card would otherwise show up as a
      // real (blank) contact the next time this loads.
      const cleanContacts = contacts.filter((c) => c.name.trim() || c.phone.trim() || c.relationship.trim());
      await apiPost('/api/user/profile', {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: user.email,
        dateOfBirth: form.dateOfBirth.trim() || user.dateOfBirth,
        phone: form.phone.trim(),
        address: form.address.trim(),
        emergencyContacts: cleanContacts,
      });
      setIsEditing(false);
      load();
    } catch {
      // Fail soft -- stays in edit mode so nothing's lost.
    } finally {
      setIsSaving(false);
    }
  };

  const updateContact = (index: number, field: keyof EmergencyContact, value: string) => {
    setContacts((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  };

  const addContact = () => {
    setContacts((prev) => [...prev, { name: '', relationship: '', phone: '', email: '', address: '' }]);
  };

  const removeContact = (index: number) => {
    setContacts((prev) => prev.filter((_, i) => i !== index));
  };

  const respondToInvite = async (code: string, accept: boolean) => {
    setLinks((prev) => prev.map((l) => (l.invite_code === code ? { ...l, status: accept ? 'accepted' : 'declined' } : l)));
    try {
      await apiPost(`/api/clinician-link/${code}/respond`, { accept });
    } catch {
      load();
    }
  };

  const revokeLink = async (code: string) => {
    setLinks((prev) => prev.map((l) => (l.invite_code === code ? { ...l, status: 'revoked' } : l)));
    try {
      await apiPost(`/api/clinician-link/${code}/revoke`, {});
    } catch {
      load();
    }
  };

  // Confirm before disconnecting, 2026-12-16 parity pass -- web's own
  // AccountManagement.tsx treats this as deliberately NOT a one-tap
  // action ("Disconnecting a clinician link is a big deal (your doctor
  // loses visibility...)", its own code comment) and always opens a
  // confirmation first. Mobile called revokeLink directly on tap with
  // no confirmation at all -- a real safety gap, not just a visual one,
  // found while redesigning this card's layout.
  const confirmRevokeLink = (link: ClinicianLink) => {
    Alert.alert(
      t('acctDisconnectClinicianTitle'),
      t('acctDisconnectClinicianBody', { practice: link.practice_name || t('acctDisconnectClinicianFallback') }),
      [
        { text: t('commonCancel'), style: 'cancel' },
        { text: t('acctDisconnect'), style: 'destructive', onPress: () => revokeLink(link.invite_code) },
      ],
    );
  };

  if (isLoading || !user) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const visibleLinks = links.filter((l) => l.status !== 'declined' && l.status !== 'revoked');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('acctProfile')}</Text>
            <Pressable onPress={() => (isEditing ? saveProfile() : setIsEditing(true))}>
              <Text style={{ color: colors.accent, fontSize: 13.5, fontWeight: '700' }}>
{isEditing ? (isSaving ? t('acctSavingEllipsis') : t('commonSave')) : t('acctEdit')}
              </Text>
            </Pressable>
          </View>

          {isEditing ? (
            <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.formRow}>
                <TextInput
                  style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                  placeholder={t('acctFirstName')}
                  placeholderTextColor={colors.textSecondary}
                  value={form.firstName}
                  onChangeText={(v) => setForm((f) => ({ ...f, firstName: v }))}
                />
                <TextInput
                  style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                  placeholder={t('acctLastName')}
                  placeholderTextColor={colors.textSecondary}
                  value={form.lastName}
                  onChangeText={(v) => setForm((f) => ({ ...f, lastName: v }))}
                />
              </View>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                placeholder={t('acctDobEditPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                value={form.dateOfBirth}
                onChangeText={(v) => setForm((f) => ({ ...f, dateOfBirth: v }))}
              />
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                placeholder={t('acctPhone')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="phone-pad"
                value={form.phone}
                onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))}
              />
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                placeholder={t('acctAddress')}
                placeholderTextColor={colors.textSecondary}
                value={form.address}
                onChangeText={(v) => setForm((f) => ({ ...f, address: v }))}
              />
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <InfoRow label={t('acctName')} value={`${user.firstName || ''} ${user.lastName || ''}`.trim() || '-'} colors={colors} />
              <InfoRow label={t('acctEmail')} value={user.email || '-'} colors={colors} />
              <InfoRow label={t('acctDob')} value={user.dateOfBirth || '-'} colors={colors} />
              <InfoRow label={t('acctPhone')} value={user.phone || '-'} colors={colors} />
              <InfoRow label={t('acctAddress')} value={user.address || '-'} colors={colors} />
            </View>
          )}

          {/* Existing Conditions -- same fixed, non-dynamic list web shows
              (AccountManagement.tsx) -- not real per-patient data, just
              standing informational text. */}
          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctExistingConditions')}</Text>
          <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <Text style={[styles.listItem, { color: colors.text }]}>• {t('acctCondHypertension')}</Text>
            <Text style={[styles.listItem, { color: colors.text }]}>• {t('acctCondCholesterol')}</Text>
            <Text style={[styles.listItem, { color: colors.text }]}>• {t('acctCondDiabetes')}</Text>

            <Text style={[styles.subheading, { color: colors.text }]}>{t('acctMedications')}</Text>
            {medicationsLoading ? (
              <Text style={[styles.listItem, { color: colors.textSecondary }]}>{t('acctCheckingMeds')}</Text>
            ) : medications.filter((m) => m.status === 'active').length === 0 ? (
              <Text style={[styles.listItem, { color: colors.textSecondary }]}>{t('acctNoActiveMeds')}</Text>
            ) : (
              medications
                .filter((m) => m.status === 'active')
                .map((m) => (
                  <View key={m.id} style={styles.medicationRow}>
                    <Text style={[styles.listItem, { color: colors.text }]}>
                      • {m.name}
                      {(m.dosage || m.frequency) ? ` — ${[m.dosage, m.frequency].filter(Boolean).join(', ')}` : ''}
                    </Text>
                    {!!m.prescriber && (
                      <Text style={[styles.medicationPrescriber, { color: colors.textSecondary }]}>{t('acctPrescribedBy', { name: m.prescriber })}</Text>
                    )}
                  </View>
                ))
            )}
          </View>

          {/* Matilda's Learning Progress -- real 30-day-logging progress
              bar, plus the password-reverified Reset action (2026-12-16). */}
          {learningProgress && (
            <>
              <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctLearningProgress')}</Text>
              <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                <Text style={[styles.listItem, { color: colors.textSecondary }]}>
                  {/* 2026-12-17, Darren: "Matilda needs to be treated as an
                      it, not a gender." Real, separate bug found while
                      fixing this -- this copy had drifted from web's own
                      AccountManagement.tsx (amLearningCompleteDesc/
                      amLearningProgressDesc), which has never used a
                      pronoun for Matilda at all. Matched back to web's
                      exact wording rather than inventing new copy, so
                      this fixes the gender issue AND a real cross-platform
                      text inconsistency in one pass. */}
                  {learningProgress.complete
                    ? t('acctLearningCompleteDesc')
                    : t('acctLearningProgressDesc', { days: String(learningProgress.daysRequired) })}
                </Text>
                <View style={[styles.progressTrack, { backgroundColor: 'rgba(0, 188, 212, 0.12)' }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${learningProgress.pct}%`, backgroundColor: learningProgress.complete ? '#2e7d32' : colors.accent },
                    ]}
                  />
                </View>
                <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>
                  {t('acctDaysOfDays', { logged: String(learningProgress.daysLogged), required: String(learningProgress.daysRequired) })}
                </Text>
                <Pressable
                  style={styles.resetLearningButton}
                  onPress={() => { setShowResetConfirm(true); setResetError(''); setResetPassword(''); }}
                >
                  <RotateCcw size={13} color={colors.textSecondary} />
                  <Text style={[styles.resetLearningButtonText, { color: colors.textSecondary }]}>{t('acctResetLearningProgress')}</Text>
                </Pressable>
              </View>
            </>
          )}

          <Modal visible={showResetConfirm} transparent animationType="fade" onRequestClose={() => setShowResetConfirm(false)}>
            <View style={styles.resetModalOverlay}>
              <View style={[styles.resetModalCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('acctResetLearningProgressQ')}</Text>
                <Text style={[styles.listItem, { color: colors.textSecondary, marginTop: 4 }]}>
                  {t('acctResetLearningBody')}
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text, marginTop: Spacing.two }]}
                  placeholder={t('acctPasswordTitle')}
                  placeholderTextColor={colors.textSecondary}
                  secureTextEntry
                  value={resetPassword}
                  onChangeText={setResetPassword}
                  editable={!resetSubmitting}
                  autoFocus
                />
                {!!resetError && <Text style={[styles.errorText, { marginTop: 6 }]}>{resetError}</Text>}
                <View style={styles.resetModalRow}>
                  <Pressable
                    style={styles.resetModalCancel}
                    onPress={() => setShowResetConfirm(false)}
                    disabled={resetSubmitting}
                  >
                    <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>{t('commonCancel')}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.resetModalConfirm, !resetPassword && styles.disabledButton]}
                    onPress={handleResetLearningProgress}
                    disabled={resetSubmitting || !resetPassword}
                  >
                    {resetSubmitting ? <ActivityIndicator color="#f44336" /> : (
                      <>
                        <RotateCcw size={14} color="#f44336" />
                        <Text style={styles.resetModalConfirmText}>{t('acctYesReset')}</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctEmergencyContacts')}</Text>
            {isEditing && (
              <Pressable onPress={addContact} hitSlop={8}>
                <Plus size={20} color={colors.accent} />
              </Pressable>
            )}
          </View>

          {isEditing ? (
            contacts.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoContactsEdit')}</Text>
            ) : (
              contacts.map((contact, index) => (
                <View key={index} style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <View style={styles.contactCardHeader}>
                    <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>{t('acctContactN', { n: String(index + 1) })}</Text>
                    <Pressable onPress={() => removeContact(index)} hitSlop={8}>
                      <Trash2 size={16} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                  <View style={styles.formRow}>
                    <TextInput
                      style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                      placeholder={t('acctName')}
                      placeholderTextColor={colors.textSecondary}
                      value={contact.name}
                      onChangeText={(v) => updateContact(index, 'name', v)}
                    />
                    <TextInput
                      style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                      placeholder={t('acctRelationship')}
                      placeholderTextColor={colors.textSecondary}
                      value={contact.relationship}
                      onChangeText={(v) => updateContact(index, 'relationship', v)}
                    />
                  </View>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                    placeholder={t('acctPhone')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="phone-pad"
                    value={contact.phone}
                    onChangeText={(v) => updateContact(index, 'phone', v)}
                  />
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                    placeholder={t('acctEmailOptional')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={contact.email || ''}
                    onChangeText={(v) => updateContact(index, 'email', v)}
                  />
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                    placeholder={t('acctAddressOptional')}
                    placeholderTextColor={colors.textSecondary}
                    value={contact.address || ''}
                    onChangeText={(v) => updateContact(index, 'address', v)}
                  />
                </View>
              ))
            )
          ) : contacts.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoContactsView')}</Text>
          ) : (
            contacts.map((contact, index) => (
              <View key={index} style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                <InfoRow label={t('acctName')} value={contact.name || '-'} colors={colors} />
                <InfoRow label={t('acctRelationship')} value={contact.relationship || '-'} colors={colors} />
                <InfoRow label={t('acctPhone')} value={contact.phone || '-'} colors={colors} />
                {!!contact.email && <InfoRow label={t('acctEmail')} value={contact.email} colors={colors} />}
                {!!contact.address && <InfoRow label={t('acctAddress')} value={contact.address} colors={colors} />}
              </View>
            ))
          )}

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctClinicianAccess')}</Text>
          {visibleLinks.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoClinicianConnections')}</Text>
          ) : (
            // Keyed on invite_code + index together, not invite_code alone,
            // 2026-12-15 (found via the expanded LogBox stack trace Darren
            // sent -- "Check the render method of ScrollView. It was
            // passed a child from AccountScreen" pointing right at this
            // map). Real, confirmed cause: the backend has a known,
            // documented data-quality issue where a patient can end up
            // with duplicate clinician_links rows (see
            // healthcare-ai-main's own CLAUDE.md, "Cleanup needed on
            // Darren's data... two duplicate accepted clinician_links
            // rows for his own account") -- and depending on how a given
            // row was created, invite_code itself can come back empty/
            // null rather than a real generated code. Either way, two
            // visibleLinks entries can share the same key value under
            // invite_code alone. Appending the array index guarantees a
            // unique key regardless of what the backend returns, without
            // needing a backend data cleanup first.
            // Restructured 2026-12-16 (Darren: "the fact that it says
            // accepted low and left in the card...is bothering me").
            // Previously the status badge was the LAST line of a stacked
            // left-hand text column (practice name, clinician label,
            // status), reading as buried at the bottom-left under
            // everything else with no clear relationship to the
            // Disconnect/Accept-Decline action. Now a real two-row card:
            // REBUILT 2026-12-16 (Darren's live report: "the text
            // doesn't line up near disconnected... I almost feel like
            // we need to redesign the inside of that card"). Went back
            // to web's real AccountManagement.tsx for this one rather
            // than guess at a third layout -- it uses a genuinely
            // different, simpler shape than either of mobile's first
            // two attempts: a two-column row, info stacked on the left
            // (practice name, clinician label, a full descriptive
            // status SENTENCE, not a bare status word), actions
            // vertically centered on the right -- never a separate
            // badge pulled out to its own corner. Also ported two real
            // things found only by reading that file: a practice-name
            // fallback ("A clinician practice") for when it's blank
            // (web: `link.practiceName || 'A clinician practice'` --
            // explains the literally-blank space in Darren's
            // screenshot, not a mobile-only bug), and real descriptive
            // status copy per state instead of the bare enum value.
            visibleLinks.map((link, index) => (
              <View key={`${link.invite_code || 'link'}-${index}`} style={[styles.linkRow, { backgroundColor: colors.backgroundElement }]}>
                <View style={styles.linkInfo}>
                  <Text style={[styles.linkPractice, { color: colors.text }]} numberOfLines={1}>
                    {link.practice_name || t('acctClinicianPracticeFallback')}
                  </Text>
                  {!!link.clinician_label && (
                    <Text style={[styles.linkClinicianLabel, { color: colors.textSecondary }]}>{link.clinician_label}</Text>
                  )}
                  <Text style={[styles.linkStatus, { color: LINK_STATUS_COLOR[link.status] }]}>
                    {link.status === 'pending' && t('acctStatusPending')}
                    {link.status === 'accepted' && t('acctStatusAccepted')}
                    {link.status === 'declined' && t('acctStatusDeclined')}
                    {link.status === 'revoked' && t('acctStatusRevoked')}
                  </Text>
                </View>
                {link.status === 'pending' ? (
                  <View style={styles.linkActions}>
                    <Pressable style={[styles.linkButton, { backgroundColor: colors.accent }]} onPress={() => respondToInvite(link.invite_code, true)}>
                      <Text style={styles.linkButtonText}>{t('acctAccept')}</Text>
                    </Pressable>
                    <Pressable style={styles.linkButtonGhost} onPress={() => respondToInvite(link.invite_code, false)}>
                      <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>{t('acctDecline')}</Text>
                    </Pressable>
                  </View>
                ) : link.status === 'accepted' ? (
                  <View style={styles.linkActions}>
                    <Pressable onPress={() => confirmRevokeLink(link)}>
                      <Text style={{ color: '#f44336', fontSize: 12.5, fontWeight: '600' }}>{t('acctDisconnect')}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))
          )}

          <Text style={[styles.subheading, { color: colors.text, marginTop: Spacing.two }]}>{t('acctMessagesFromClinician')}</Text>
          {clinicianMessagesLoading ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctCheckingMessages')}</Text>
          ) : clinicianMessages.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoMessagesYet')}</Text>
          ) : (
            clinicianMessages.map((m) => (
              <View
                key={m.id}
                style={[styles.messageRow, { backgroundColor: colors.backgroundElement, borderLeftColor: MESSAGE_SEVERITY_COLOR[m.severity] }]}
              >
                <View style={styles.messageMeta}>
                  <Text style={[styles.messageFrom, { color: colors.textSecondary }]}>
                    {m.clinician_display_name || t('acctYourClinicianFallback')}
                    {m.clinician_practice_name ? ` · ${m.clinician_practice_name}` : ''}
                  </Text>
                  <Text style={[styles.messageTime, { color: colors.textSecondary }]}>
                    {new Date(m.created_at).toLocaleString(localeForLanguage(language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </Text>
                </View>
                <Text style={[styles.messageText, { color: colors.text }]}>{m.message}</Text>
              </View>
            ))
          )}

          <Text
            onLayout={(e) => { myDevicesSectionY.current = e.nativeEvent.layout.y; }}
            style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}
          >
            {t('acctMyDevices')}
          </Text>
          <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            {watchSync.syncing ? (
              // 2026-12-17 fix (Darren: "nothing happened for 5-10 seconds
              // until it paired... need some type of spinner"). Checked
              // FIRST, ahead of the paired/unpaired branches below --
              // pairedDeviceId doesn't get set until a sync actually
              // succeeds, so without this the entire first pair-and-sync
              // round trip (connect, discover services, several protocol
              // round trips) had nothing on screen at all. Shows the
              // live-streamed log's own latest line so this reads as real
              // progress, not just a generic spinner.
              <View style={styles.deviceRow}>
                <ActivityIndicator color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.infoValue, { color: colors.text }]}>
                    {watchSync.pairedDeviceId ? t('acctSyncingEllipsis') : t('acctConnectingEllipsis')}
                  </Text>
                  <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12 }]} numberOfLines={2}>
                    {watchSync.syncLog[watchSync.syncLog.length - 1] || t('acctTalkingToWatch')}
                  </Text>
                </View>
              </View>
            ) : watchSync.pairedDeviceId ? (
              <>
                <View style={styles.deviceRow}>
                  <Bluetooth size={18} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.infoValue, { color: colors.text }]}>{watchSync.pairedDeviceName || t('acctPairedWatchFallback')}</Text>
                    {!!watchSync.status?.lastImportedAt && (
                      <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12 }]}>
                        {t('acctLastSynced', { when: new Date(watchSync.status.lastImportedAt).toLocaleString(localeForLanguage(language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}
                        {watchSync.status.lastImportSource === 'mobile-bluetooth' ? t('acctSourceThisApp') : watchSync.status.lastImportSource === 'browser-bluetooth' ? t('acctSourceDesktopBrowser') : watchSync.status.lastImportSource === 'auto' ? t('acctSourceAutomatic') : ''}
                      </Text>
                    )}
                  </View>
                </View>
                {syncIsStale && (
                  <Text style={[styles.listItem, { color: '#ffb74d', fontSize: 12.5, marginTop: 4, fontWeight: '600' }]}>
                    {t('acctSyncGapWarning')}
                  </Text>
                )}
                {/* 2026-12-17: clarifies the real behavior -- syncing is
                    automatic (every 5 minutes while the app is open, plus
                    on reopening/foregrounding the app -- see
                    WatchSyncContext.tsx), Sync Now is a manual override to
                    do it early, not the only way it ever happens. */}
                <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12, marginTop: 2 }]}>
                  {t('acctAutoSyncDesc')}
                </Text>
                <View style={styles.deviceActions}>
                  <Pressable
                    style={[styles.syncNowButton, { backgroundColor: colors.accent }]}
                    onPress={watchSync.syncPairedDevice}
                  >
                    <Text style={styles.syncNowButtonText}>{t('acctSyncNow')}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.forgetDeviceButton, { borderColor: colors.cardBorder }]}
                    onPress={handleForgetDevice}
                  >
                    <Text style={[styles.forgetDeviceButtonText, { color: colors.textSecondary }]}>{t('acctForgetDevice')}</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={[styles.listItem, { color: colors.textSecondary }]}>
                  {t('acctPairDeviceDesc')}
                </Text>
                <Pressable
                  style={[styles.pairSyncButton, { backgroundColor: colors.accent }]}
                  onPress={handleOpenDevicePicker}
                >
                  <Bluetooth size={18} color="#06161d" />
                  <Text style={styles.pairSyncButtonText}>{t('acctPairAndSync')}</Text>
                </Pressable>
              </>
            )}

            {!!watchSync.syncError && <Text style={[styles.errorText, { marginTop: 6 }]}>{watchSync.syncError}</Text>}

            {watchSync.syncLog.length > 0 && (
              <>
                <Pressable style={styles.syncLogToggle} onPress={() => setShowSyncLog((v) => !v)}>
                  {showSyncLog ? <ChevronUp size={14} color={colors.textSecondary} /> : <ChevronDown size={14} color={colors.textSecondary} />}
                  <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12.5 }]}>
                    {showSyncLog ? t('acctHideSyncDetails') : t('acctShowSyncDetails')}
                  </Text>
                </Pressable>
                {showSyncLog && (
                  <View style={styles.syncLogBox}>
                    {watchSync.syncLog.map((line, i) => (
                      <Text key={i} style={styles.syncLogLine}>{line}</Text>
                    ))}
                  </View>
                )}
              </>
            )}
          </View>

          <Modal
            visible={showDevicePicker}
            transparent
            animationType="slide"
            onRequestClose={() => { watchSync.stopScan(); setShowDevicePicker(false); }}
          >
            <View style={styles.resetModalOverlay}>
              <View style={[styles.resetModalCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder, maxHeight: '70%' }]}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('acctConnectYourWatch')}</Text>
                {/* 2026-12-24, Darren: "there's no reason we need to be
                    presenting any device other than the device approved
                    for Bluetooth... it either sees the device it's
                    supposed to see... and pairs to it, with the system
                    allowing the user to manually tap it as a manual
                    fallback." Default view is now just "searching" (no
                    raw list) until either a real match is confirmed, or
                    the person explicitly asks to see everything nearby
                    as a fallback -- not a wall of 70 unrelated devices
                    by default. */}
                {!watchSync.autoDetectedDeviceId && !showAllDevices && (
                  <>
                    <Text style={[styles.listItem, { color: colors.textSecondary, marginTop: 4 }]}>
                      {watchSync.scanning ? t('acctWatchSearchingHint') : t('acctWatchNotFoundAutoHint')}
                    </Text>
                    <View style={{ alignItems: 'center', paddingVertical: Spacing.four }}>
                      {watchSync.scanning ? (
                        <ActivityIndicator color={colors.accent} size="large" />
                      ) : (
                        <Bluetooth size={32} color={colors.textSecondary} />
                      )}
                    </View>
                    {/* 2026-12-24, Darren: confirmed the real cause is the
                        watch already showing "Connected" in iOS's own
                        Bluetooth menu -- a connection we tried releasing
                        ourselves (see WatchSyncContext's startScan) but
                        couldn't, which is real confirmation it's genuinely
                        held outside what this app can touch, not something
                        worth retrying. Surfaced here, once the scan has
                        actually finished empty-handed, rather than only
                        after a failed manual search too. */}
                    {!watchSync.scanning && (
                      <>
                        <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12.5, opacity: 0.85, marginTop: -4, marginBottom: Spacing.two }]}>
                          {t('acctWatchNotFoundSettingsHint')}
                        </Text>
                        {/* 2026-12-24, Darren: "if they go and forget the
                            device natively and they come back to Matilda,
                            the screen they are already on has a Try Again
                            button" -- a real retry right here, since
                            forgetting the bond doesn't make the watch
                            resume advertising instantly; it's worth a
                            second attempt without backing out via Cancel
                            and reopening the whole picker. */}
                        <Pressable
                          style={[styles.pairSyncButton, { backgroundColor: colors.accent, marginTop: 0 }]}
                          onPress={() => watchSync.startScan()}
                        >
                          <RotateCcw size={18} color="#06161d" />
                          <Text style={styles.pairSyncButtonText}>{t('acctTryAgainButton')}</Text>
                        </Pressable>
                      </>
                    )}
                    <Pressable
                      onPress={() => {
                        setShowAllDevices(true);
                        // If the first automatic scan already timed out
                        // before this was tapped, start a fresh one so the
                        // revealed list is live/current, not a stale
                        // snapshot of whatever happened to be found before.
                        if (!watchSync.scanning) watchSync.startScan();
                      }}
                      style={{ marginTop: Spacing.two }}
                    >
                      <Text style={[styles.listItem, { color: colors.accent, textAlign: 'center', fontWeight: '600' }]}>
                        {t('acctShowAllDevicesLink')}
                      </Text>
                    </Pressable>
                  </>
                )}
                {/* 2026-12-23, Darren: "I want the system to pair to the
                    watch automatically." A phone can't silently connect
                    with zero confirmation (no way to know which of many
                    nearby BLE devices is actually the person's), but once
                    a candidate's Bluetooth service signature CONFIRMS a
                    real match -- not a name guess -- this skips straight
                    to a one-tap confirm instead of making them find and
                    recognize it in a list. */}
                {watchSync.autoDetectedDeviceId && (
                  <View style={[styles.watchFoundCard, { backgroundColor: `${colors.accent}18`, borderColor: colors.accent }]}>
                    <CheckCircle2 size={22} color={colors.accent} />
                    <Text style={[styles.sectionTitle, { color: colors.text, fontSize: 15, marginTop: 6 }]}>{t('acctWatchFoundTitle')}</Text>
                    {/* 2026-12-24, Darren: "Pair it should probably be on
                        the right, since the iOS pop-up for pairing
                        Bluetooth is a right-sided button when cancel is on
                        the left... the user's thumb is still in the same
                        place" -- matching that convention here (dismiss
                        left, confirm right) instead of fighting the muscle
                        memory iOS's own pairing prompt already trained. */}
                    <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two }}>
                      <Pressable
                        style={[styles.devicePickerCancel, { flex: 1, marginTop: 0, borderColor: colors.cardBorder }]}
                        onPress={() => watchSync.dismissAutoDetected()}
                      >
                        <Text style={[styles.devicePickerCancelText, { color: colors.textSecondary }]} numberOfLines={1}>{t('acctWatchFoundNotMine')}</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.pairSyncButton, { flex: 1, backgroundColor: colors.accent, marginTop: 0 }]}
                        onPress={() => handlePickDevice(watchSync.autoDetectedDeviceId!)}
                      >
                        <Text style={styles.pairSyncButtonText} numberOfLines={1}>{t('acctWatchFoundConfirm')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                {/* Manual fallback -- only rendered once explicitly asked
                    for, same raw list as before. */}
                {showAllDevices && !watchSync.autoDetectedDeviceId && (
                  <>
                    <Text style={[styles.listItem, { color: colors.textSecondary, marginTop: 4 }]}>
                      {t('acctWatchPickHint')}
                    </Text>
                    {watchSync.scanning && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: Spacing.two }}>
                        <ActivityIndicator color={colors.accent} />
                        <Text style={[styles.listItem, { color: colors.textSecondary }]}>{t('acctScanningEllipsis')}</Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', marginTop: Spacing.two }}>
                      <ScrollView
                        style={{ flex: 1, maxHeight: 280 }}
                        showsVerticalScrollIndicator={false}
                        onLayout={(e) => setPickerViewHeight(e.nativeEvent.layout.height)}
                        onContentSizeChange={(_w, h) => setPickerContentHeight(h)}
                        onScroll={(e) => setPickerScrollY(e.nativeEvent.contentOffset.y)}
                        scrollEventThrottle={32}
                      >
                        {watchSync.foundDevices.length === 0 && !watchSync.scanning && (
                          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoDevicesFound')}</Text>
                        )}
                        {/* 2026-12-17, Darren: "there are still plenty of unknown
                            devices all over the place in a huge Bluetooth list."
                            Named/confirmed devices (a resolved real name, or the
                            "Smartwatch (your watch)" confirmation) are grouped
                            ahead of every still-unresolved "Unknown device" --
                            a device can only ever move from one group to the
                            other ONCE, when its name actually resolves, so this
                            never causes the live-reordering problem the RSSI
                            sort used to (that changed every tick; this changes
                            at most once per device, ever). */}
                        {[...watchSync.foundDevices]
                          .sort((a, b) => {
                            const aUnknown = a.name === 'Unknown device' ? 1 : 0;
                            const bUnknown = b.name === 'Unknown device' ? 1 : 0;
                            return aUnknown - bUnknown;
                          })
                          .map((d) => (
                            <Pressable key={d.id} style={styles.devicePickerRow} onPress={() => handlePickDevice(d.id)}>
                              <Bluetooth size={16} color={colors.accent} />
                              <View style={{ flex: 1 }}>
                                <Text style={[styles.infoValue, { color: colors.text }]}>{d.name}</Text>
                                {d.rssi != null && (
                                  <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 11 }]}>{t('acctSignalDbm', { rssi: String(d.rssi) })}</Text>
                                )}
                              </View>
                            </Pressable>
                          ))}
                      </ScrollView>
                      {/* Hand-drawn, always-visible track + thumb -- iOS's
                          native scroll indicator has no "stay visible, never
                          fade" mode, and repeatedly flashing it (the previous
                          approach) was exactly what read as annoying flicker.
                          This one just sits there: thumb height shrinks as
                          more devices are found (a taller content height), no
                          flashing or fading logic at all. */}
                      {pickerContentHeight > pickerViewHeight && pickerViewHeight > 0 && (
                        <View style={{ width: 4, marginLeft: 6, height: pickerViewHeight, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)' }}>
                          <View
                            style={{
                              position: 'absolute',
                              width: 4,
                              borderRadius: 2,
                              backgroundColor: colors.textSecondary,
                              height: Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24),
                              top: Math.min(
                                Math.max((pickerScrollY / (pickerContentHeight - pickerViewHeight)) * (pickerViewHeight - Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24)), 0),
                                pickerViewHeight - Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24),
                              ),
                            }}
                          />
                        </View>
                      )}
                    </View>
                  </>
                )}
                <Pressable
                  style={[styles.devicePickerCancel, { borderColor: colors.cardBorder }]}
                  onPress={() => { watchSync.stopScan(); setShowDevicePicker(false); }}
                >
                  <Text style={[styles.devicePickerCancelText, { color: colors.text }]}>{t('commonCancel')}</Text>
                </Pressable>
              </View>
            </View>
          </Modal>

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctSecurity')}</Text>
          <TwoFactorSection />

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctPasswordTitle')}</Text>
          <ChangePasswordSection />

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>{t('acctDeleteAccountTitle')}</Text>
          <DeleteAccountSection
            email={user.email}
            onDeleted={() => {
              Alert.alert(t('acctDeletedTitle'), t('acctDeletedBody'), [
                { text: 'OK', onPress: () => signOut() },
              ]);
            }}
          />

          <Pressable style={styles.signOut} onPress={signOut}>
            <Text style={[styles.signOutText, { color: colors.textSecondary }]}>{t('dashSignOut')}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function InfoRow({ label, value, colors }: { label: string; value: string; colors: ThemePalette }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two, marginBottom: Spacing.two },
  contactCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13.5, fontWeight: '600' },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 11, fontSize: 14.5 },
  inputHalf: { flex: 1 },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  listItem: { fontSize: 13.5, lineHeight: 20 },
  subheading: { fontSize: 13.5, fontWeight: '700', marginTop: Spacing.two, marginBottom: 2 },
  medicationRow: { marginBottom: 2 },
  medicationPrescriber: { fontSize: 11.5, marginLeft: 10 },
  progressTrack: { height: 10, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 6 },
  progressLabel: { fontSize: 12, fontWeight: '600' },
  resetLearningButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 6, paddingVertical: 6 },
  resetLearningButtonText: { fontSize: 12.5, fontWeight: '600' },
  resetModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.four },
  resetModalCard: { ...CardShadow, borderRadius: 16, borderWidth: 1.5, padding: Spacing.four, gap: 2 },
  resetModalRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', marginTop: Spacing.three },
  resetModalCancel: { paddingHorizontal: Spacing.two, paddingVertical: 12 },
  resetModalConfirm: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 12, backgroundColor: 'rgba(239, 90, 90, 0.12)', borderWidth: 1, borderColor: 'rgba(239, 90, 90, 0.4)' },
  resetModalConfirmText: { color: '#f44336', fontSize: 14, fontWeight: '700' },
  disabledButton: { opacity: 0.5 },
  errorText: { color: '#f44336', fontSize: 12.5 },
  messageRow: { borderRadius: 8, borderLeftWidth: 3, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 4 },
  messageMeta: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  messageFrom: { fontSize: 11.5, fontWeight: '600' },
  messageTime: { fontSize: 11 },
  messageText: { fontSize: 13.5, lineHeight: 19 },
  // Restructured 2026-12-16 -- linkRow is now a column (practice+status
  // top row, optional label, then actions), not a single row with a
  // vertically-centered text stack on the left -- see the render-side
  // comment above for why.
  // REBUILT 2026-12-16 to match web's real two-column
  // .clinician-link-row layout (info left, actions right) instead of
  // the stacked badge-on-top design from the prior pass -- that one
  // still read as misaligned to Darren live.
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three },
  linkInfo: { flex: 1, gap: 3 },
  linkPractice: { fontSize: 14.5, fontWeight: '700' },
  linkClinicianLabel: { fontSize: 12 },
  linkStatus: { fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  linkActions: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', flexShrink: 0 },
  linkButton: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  linkButtonText: { color: '#06161d', fontSize: 12.5, fontWeight: '700' },
  linkButtonGhost: { paddingHorizontal: 4 },
  signOut: { marginTop: Spacing.four, alignItems: 'center', padding: Spacing.two },
  signOutText: { fontSize: 14, textDecorationLine: 'underline' },
  // "My Devices" -- Bluetooth watch pairing + sync (2026-12-17).
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  deviceActions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  // 2026-12-17, Darren: "the Sync Now button and Forget Device next to
  // it do not look graphically good... the same issue of uniformity to
  // the other buttons" (screenshot: Sync Now was a small left-aligned
  // pill, Forget Device was bare unstyled text next to it). Matches
  // two-factor-section.tsx's actionButton radius/padding/weight exactly,
  // same fix as the earlier Pair & Sync button -- just missed this,
  // already-paired view of the same card the first time.
  syncNowButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 13 },
  syncNowButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
  forgetDeviceButton: { flex: 1, borderRadius: 10, borderWidth: 1.5, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  forgetDeviceButtonText: { fontSize: 14, fontWeight: '700' },
  syncLogToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.two },
  syncLogBox: { marginTop: 6, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.25)', padding: Spacing.two, gap: 2 },
  syncLogLine: { fontSize: 10.5, color: '#9fb6c7', fontFamily: 'Courier' },
  devicePickerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  watchFoundCard: { borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, alignItems: 'center', marginTop: Spacing.two },
  // 2026-12-17, Darren: "the cancel button at the bottom of Bluetooth
  // needs to be a little bit more pronounced. It's not completely
  // obvious." The shared resetModalCancel style (plain text, no border/
  // fill) works fine in the Reset Learning Progress modal where it sits
  // right next to a bold red confirm button, but here it's the ONLY
  // control at the bottom -- needs to actually look like a button on
  // its own.
  devicePickerCancel: { marginTop: Spacing.two, borderRadius: 10, borderWidth: 1.5, paddingVertical: 12, alignItems: 'center' },
  devicePickerCancelText: { fontSize: 14, fontWeight: '700' },
  // Matches two-factor-section.tsx's actionButton/actionButtonText
  // exactly (2026-12-17, Darren: "too much border radius and is not as
  // bright as the setup two-factor authentication button... I want to
  // make sure we have uniformity here") -- same radius, same full-width
  // stretch, same padding/icon/text sizing, rather than the small pill-
  // shaped linkButton style used for the Clinician Access row actions.
  pairSyncButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13, marginTop: 6 },
  pairSyncButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
});
