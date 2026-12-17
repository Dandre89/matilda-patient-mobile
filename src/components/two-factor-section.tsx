// Two-Factor Authentication setup -- mobile port of the web app's
// TwoFactorSettings.tsx (native Cognito TOTP, see src/api/cognitoMfa.ts
// for why no backend changes are needed). Added 2026-12-15 alongside
// the login screen's new MFA code-entry step -- the two ship together
// on purpose: enabling 2FA here without a way to enter the code at
// login would lock the next sign-in out of the app entirely.
//
// Real QR code added 2026-12-15 (same session, closing the gap flagged
// when this was first built): uses the exact same `qrcode` npm package
// web's TwoFactorSettings.tsx already uses, via a small dependency-light
// SVG renderer (qr-code.tsx) -- no RN-specific QR library, no native
// module, just an `npm install` to pick up. The secret is still also
// shown as plain, selectable text below the QR for manual entry, same
// as web does alongside its own QR image.
//
// Same session-local "don't know enrollment status until we ask"
// honesty as web's own version -- Cognito's MFA preference isn't
// exposed on the stored ID-token claims, so this starts seeded false
// rather than guessing.

import React, { useState } from 'react';
import { View, StyleSheet, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { ShieldCheck, ShieldOff } from 'lucide-react-native';
import { associateSoftwareToken, verifySoftwareToken, setTotpMfaPreference, buildOtpAuthUri } from '../api/cognitoMfa';
import { getAccessToken } from '../api/auth';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';
import QrCodeView from './qr-code';
import { useAuth } from '../context/AuthContext';

export default function TwoFactorSection() {
  const { colors } = useAppTheme();
  const { claims } = useAuth();

  const [enabled, setEnabled] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const startEnrollment = async () => {
    setError('');
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in.');
      const newSecret = await associateSoftwareToken(token);
      setSecret(newSecret);
      setEnrolling(true);
    } catch (err: any) {
      setError(err.message || 'Could not start setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmEnrollment = async () => {
    if (code.length !== 6) return;
    setError('');
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in.');
      const status = await verifySoftwareToken(token, code);
      if (status !== 'SUCCESS') {
        setError("That code didn't match. Try again.");
        return;
      }
      await setTotpMfaPreference(token, true);
      setEnabled(true);
      setEnrolling(false);
      setSecret(null);
      setCode('');
    } catch (err: any) {
      setError(err.message || 'Could not confirm setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const disable = async () => {
    setError('');
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in.');
      await setTotpMfaPreference(token, false);
      setEnabled(false);
    } catch (err: any) {
      setError(err.message || 'Could not disable.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      {!enabled && !enrolling && (
        <>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Add an extra layer of security -- sign in with your password plus a code from an authenticator app.
          </Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable style={[styles.actionButton, { backgroundColor: colors.accent }]} onPress={startEnrollment} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#06161d" /> : (
              <>
                <ShieldCheck size={18} color="#06161d" />
                <Text style={styles.actionButtonText}>Set Up Two-Factor Authentication</Text>
              </>
            )}
          </Pressable>
        </>
      )}

      {enrolling && (
        <>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Scan this with your authenticator app (Google Authenticator, Authy, 1Password, etc.), or enter the code below manually:
          </Text>
          {!!secret && (
            <View style={styles.qrWrap}>
              <View style={styles.qrCard}>
                <QrCodeView value={buildOtpAuthUri(secret, claims?.email || 'you@matildawellness.com')} size={180} />
              </View>
            </View>
          )}
          {!!secret && (
            <View style={[styles.secretBox, { backgroundColor: colors.background }]}>
              <Text selectable style={[styles.secretText, { color: colors.text }]}>{secret}</Text>
            </View>
          )}
          <Text style={[styles.label, { color: colors.textSecondary }]}>Enter the 6-digit code it generates</Text>
          <TextInput
            style={[styles.codeInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
            placeholder="000000"
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
          />
          {!!error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.row}>
            <Pressable
              style={[styles.actionButton, styles.flex, { backgroundColor: colors.accent }, code.length !== 6 && styles.disabled]}
              onPress={confirmEnrollment}
              disabled={submitting || code.length !== 6}
            >
              {submitting ? <ActivityIndicator color="#06161d" /> : <Text style={styles.actionButtonText}>Confirm & Enable</Text>}
            </Pressable>
            <Pressable
              style={styles.cancelButton}
              onPress={() => { setEnrolling(false); setSecret(null); setCode(''); setError(''); }}
              disabled={submitting}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Cancel</Text>
            </Pressable>
          </View>
        </>
      )}

      {enabled && !enrolling && (
        <>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Two-factor authentication is enabled. You'll need a code from your authenticator app the next time you sign in.
          </Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable style={[styles.actionButton, styles.disableButton]} onPress={disable} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#f44336" /> : (
              <>
                <ShieldOff size={18} color="#f44336" />
                <Text style={styles.disableButtonText}>Disable Two-Factor Authentication</Text>
              </>
            )}
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  description: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12.5, marginTop: 4 },
  qrWrap: { alignItems: 'center', marginVertical: 4 },
  qrCard: { backgroundColor: '#ffffff', padding: 12, borderRadius: 12 },
  secretBox: { borderRadius: 8, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  secretText: { fontSize: 14, fontFamily: 'monospace', letterSpacing: 1 },
  codeInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 20, textAlign: 'center', letterSpacing: 6 },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  flex: { flex: 1 },
  actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13 },
  actionButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  cancelButton: { paddingHorizontal: Spacing.two, paddingVertical: 13 },
  disableButton: { backgroundColor: 'rgba(239, 90, 90, 0.12)', borderWidth: 1, borderColor: 'rgba(239, 90, 90, 0.4)' },
  disableButtonText: { color: '#f44336', fontSize: 14, fontWeight: '700' },
  error: { color: '#f44336', fontSize: 12.5 },
});
