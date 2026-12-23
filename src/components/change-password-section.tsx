// Change Password (while signed in) -- real gap closed 2026-12-22
// (pre-alpha account-workflow audit): this app previously had no way
// at all to change a known password while signed in, only forgot-
// password for a logged-out user (login-screen.tsx's own branded
// reset flow). Mirrors web's own ChangePasswordSection.tsx: a direct,
// self-service Cognito ChangePassword call (src/api/auth.ts#changePassword)
// requiring the current password, no backend endpoint involved at all --
// same approach as this screen's existing "Reset Learning Progress"
// password re-check and Two-Factor Authentication's own direct-Cognito
// calls, just reusing a plain access token instead of a fresh
// InitiateAuth round trip, since this really is changing the current
// session's credential, not merely re-verifying it.
//
// Collapsed/expanded like TwoFactorSection -- a plain "Change Password"
// button that opens a small inline form, not a separate screen/modal.

import React, { useState } from 'react';
import { View, StyleSheet, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { KeyRound } from 'lucide-react-native';
import { changePassword, getAccessToken } from '../api/auth';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from './scaled-text';

export default function ChangePasswordSection() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const reset = () => {
    setOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setError('');
  };

  const submit = async () => {
    setError('');
    if (newPassword.length < 8) {
      setError(t('cpMinLength'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(t('cpPasswordsDontMatch'));
      return;
    }
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('cpNotSignedIn'));
      const result = await changePassword(token, currentPassword, newPassword);
      if (!result.ok) {
        setError(result.error || t('cpSomethingWentWrong'));
        return;
      }
      setSuccess(true);
      reset();
    } catch (err: any) {
      setError(err?.message || t('cpSomethingWentWrong'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      {!open ? (
        <>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            {success ? t('cpPasswordUpdated') : t('cpChangeDescription')}
          </Text>
          <Pressable
            style={[styles.actionButton, { backgroundColor: colors.accent }]}
            onPress={() => { setSuccess(false); setOpen(true); }}
          >
            <KeyRound size={18} color="#06161d" />
            <Text style={styles.actionButtonText}>{t('cpChangePassword')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <TextInput
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text }]}
            placeholder={t('cpCurrentPassword')}
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            editable={!submitting}
            autoFocus
          />
          <TextInput
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text }]}
            placeholder={t('cpNewPassword')}
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            editable={!submitting}
          />
          <TextInput
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.backgroundSelected, color: colors.text }]}
            placeholder={t('cpConfirmNewPassword')}
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={confirmNewPassword}
            onChangeText={setConfirmNewPassword}
            editable={!submitting}
            onSubmitEditing={submit}
          />
          {!!error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.row}>
            <Pressable
              style={[
                styles.actionButton,
                styles.flex,
                { backgroundColor: colors.accent },
                (!currentPassword || !newPassword || !confirmNewPassword) && styles.disabled,
              ]}
              onPress={submit}
              disabled={submitting || !currentPassword || !newPassword || !confirmNewPassword}
            >
              {submitting ? <ActivityIndicator color="#06161d" /> : <Text style={styles.actionButtonText}>{t('cpUpdatePassword')}</Text>}
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={reset} disabled={submitting}>
              <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>{t('commonCancel')}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  description: { fontSize: 13, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 14.5 },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  flex: { flex: 1 },
  actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13 },
  actionButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  cancelButton: { paddingHorizontal: Spacing.two, paddingVertical: 13 },
  error: { color: '#f44336', fontSize: 12.5 },
});
