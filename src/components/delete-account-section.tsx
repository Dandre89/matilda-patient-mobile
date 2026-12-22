// Delete Account -- real gap closed 2026-12-22 (pre-alpha account-
// workflow audit): mobile had NONE of this before, at all. Direct port
// of web's own 5-gate design (DeleteAccountSection.tsx +
// backend/src/server/account-deletion/): password re-verification, a
// one-time emailed 6-digit code, re-typing the account's own email, an
// explicit "I understand" acknowledgement, and a durable audit-log
// entry + a final tripwire email -- all enforced server-side by the
// same two real endpoints web already calls
// (POST /api/account/deletion/request {password} -> emails a code;
// POST /api/account/deletion/confirm {code, confirmEmail} -> the
// actual irreversible delete). This component is pure UI/flow; every
// real safety gate lives on the backend, same as web.
//
// Four steps, same shape as web's 'closed' | 'warning' | 'password' |
// 'confirm' state machine -- collapsed into a Modal here instead of an
// inline expanding card, since this is a full, multi-field destructive
// flow, not a quick toggle (same reasoning as the existing Reset
// Learning Progress / device-picker modals already on this screen).

import React, { useState } from 'react';
import { View, StyleSheet, Pressable, TextInput, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { Trash2, AlertTriangle } from 'lucide-react-native';
import { apiPost, ApiError } from '../api/client';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';

type Step = 'closed' | 'warning' | 'password' | 'confirm';

export default function DeleteAccountSection({ email, onDeleted }: { email?: string; onDeleted: () => void }) {
  const { colors } = useAppTheme();

  const [step, setStep] = useState<Step>('closed');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [noticeEmail, setNoticeEmail] = useState('');

  const close = () => {
    setStep('closed');
    setPassword('');
    setCode('');
    setConfirmEmail('');
    setAcknowledged(false);
    setError('');
  };

  const submitPassword = async () => {
    setError('');
    if (!password) {
      setError('Enter your current password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiPost<{ success: boolean; message?: string }>('/api/account/deletion/request', { password });
      setNoticeEmail(res?.message || `A verification code was sent to ${email || 'your email'}.`);
      setPassword('');
      setStep('confirm');
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Incorrect password.');
      } else if (err instanceof ApiError && err.status === 429) {
        setError('Too many attempts. Please wait a few minutes and try again.');
      } else {
        setError(err?.message || 'Could not send a verification code. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitConfirm = async () => {
    setError('');
    if (!code.trim()) {
      setError('Enter the 6-digit code we emailed you.');
      return;
    }
    if (confirmEmail.trim().toLowerCase() !== (email || '').trim().toLowerCase()) {
      setError('That email does not match your account email.');
      return;
    }
    if (!acknowledged) {
      setError('Please confirm you understand this is permanent.');
      return;
    }
    setSubmitting(true);
    try {
      await apiPost('/api/account/deletion/confirm', { code: code.trim(), confirmEmail: confirmEmail.trim() });
      close();
      onDeleted();
    } catch (err: any) {
      setError(err?.message || 'That code could not be confirmed. Please check it and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Permanently delete your MATILDA sign-in. This can't be undone -- your logged health data and any
        clinician\'s existing access to it are retained per MATILDA\'s data retention policy.
      </Text>
      <Pressable style={styles.deleteButton} onPress={() => setStep('warning')}>
        <Trash2 size={18} color="#f44336" />
        <Text style={styles.deleteButtonText}>Delete My Account</Text>
      </Pressable>

      <Modal visible={step !== 'closed'} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.overlay}>
          <ScrollView contentContainerStyle={styles.overlayScroll} keyboardShouldPersistTaps="handled">
            <View style={[styles.modalCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              {step === 'warning' && (
                <>
                  <View style={styles.warningHeader}>
                    <AlertTriangle size={22} color="#f44336" />
                    <Text style={[styles.title, { color: colors.text }]}>Delete your account?</Text>
                  </View>
                  <Text style={[styles.description, { color: colors.textSecondary, marginTop: 2 }]}>
                    This permanently removes your MATILDA sign-in -- you will no longer be able to log back in.
                    Your logged health data stays on record under MATILDA\'s data retention policy, and any
                    clinician you\'ve already connected with keeps the access they already had; this only removes
                    your own ability to sign in. There is no way to undo this once it's confirmed.
                  </Text>
                  <View style={styles.row}>
                    <Pressable style={styles.cancelButton} onPress={close}>
                      <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Cancel</Text>
                    </Pressable>
                    <Pressable style={[styles.actionButton, styles.flex, styles.dangerButton]} onPress={() => setStep('password')}>
                      <Text style={styles.dangerButtonText}>Continue</Text>
                    </Pressable>
                  </View>
                </>
              )}

              {step === 'password' && (
                <>
                  <Text style={[styles.title, { color: colors.text }]}>Confirm your password</Text>
                  <Text style={[styles.description, { color: colors.textSecondary }]}>
                    We'll send a one-time verification code to your email before anything is deleted.
                  </Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text }]}
                    placeholder="Password"
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                    editable={!submitting}
                    autoFocus
                    onSubmitEditing={submitPassword}
                  />
                  {!!error && <Text style={styles.error}>{error}</Text>}
                  <View style={styles.row}>
                    <Pressable style={styles.cancelButton} onPress={close} disabled={submitting}>
                      <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionButton, styles.flex, styles.dangerButton, !password && styles.disabled]}
                      onPress={submitPassword}
                      disabled={submitting || !password}
                    >
                      {submitting ? <ActivityIndicator color="#f44336" /> : <Text style={styles.dangerButtonText}>Send Code</Text>}
                    </Pressable>
                  </View>
                </>
              )}

              {step === 'confirm' && (
                <>
                  <Text style={[styles.title, { color: colors.text }]}>Enter your verification code</Text>
                  <Text style={[styles.description, { color: colors.textSecondary }]}>{noticeEmail}</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text, textAlign: 'center', letterSpacing: 4, fontSize: 18 }]}
                    placeholder="123456"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="number-pad"
                    maxLength={6}
                    value={code}
                    onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
                    editable={!submitting}
                    autoFocus
                  />
                  <Text style={[styles.label, { color: colors.textSecondary }]}>Type your email to confirm ({email})</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text }]}
                    placeholder="you@example.com"
                    placeholderTextColor={colors.textSecondary}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={confirmEmail}
                    onChangeText={setConfirmEmail}
                    editable={!submitting}
                  />
                  <Pressable style={styles.checkRow} onPress={() => setAcknowledged((v) => !v)} disabled={submitting}>
                    <View style={[styles.checkbox, { borderColor: colors.cardBorder }, acknowledged && { backgroundColor: colors.accent, borderColor: colors.accent }]} />
                    <Text style={[styles.checkLabel, { color: colors.textSecondary }]}>
                      I understand this permanently deletes my MATILDA sign-in (my logged health data and any
                      clinician\'s existing access to it are retained), and cannot be undone.
                    </Text>
                  </Pressable>
                  {!!error && <Text style={styles.error}>{error}</Text>}
                  <View style={styles.row}>
                    <Pressable style={styles.cancelButton} onPress={close} disabled={submitting}>
                      <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionButton, styles.flex, styles.dangerButton, (!code.trim() || !confirmEmail.trim() || !acknowledged) && styles.disabled]}
                      onPress={submitConfirm}
                      disabled={submitting || !code.trim() || !confirmEmail.trim() || !acknowledged}
                    >
                      {submitting ? <ActivityIndicator color="#f44336" /> : <Text style={styles.dangerButtonText}>Permanently Delete</Text>}
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  description: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12.5, marginTop: 4 },
  title: { fontSize: 16, fontWeight: '700' },
  warningHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13, backgroundColor: 'rgba(239, 90, 90, 0.12)', borderWidth: 1, borderColor: 'rgba(239, 90, 90, 0.4)' },
  deleteButtonText: { color: '#f44336', fontSize: 14, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 14.5 },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', marginTop: Spacing.two },
  flex: { flex: 1 },
  actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13 },
  dangerButton: { backgroundColor: 'rgba(239, 90, 90, 0.16)', borderWidth: 1, borderColor: 'rgba(239, 90, 90, 0.4)' },
  dangerButtonText: { color: '#f44336', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  cancelButton: { paddingHorizontal: Spacing.two, paddingVertical: 13 },
  error: { color: '#f44336', fontSize: 12.5 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center' },
  overlayScroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.four },
  modalCard: { ...CardShadow, borderRadius: 16, borderWidth: 1.5, padding: Spacing.four, gap: Spacing.two },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 4 },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, marginTop: 1 },
  checkLabel: { flex: 1, fontSize: 12.5, lineHeight: 17 },
});
