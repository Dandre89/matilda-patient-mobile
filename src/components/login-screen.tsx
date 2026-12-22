// First real screen of the mobile app: plain email/password sign-in
// against the same Cognito pool the web app uses, including the
// Software-Token MFA (TOTP/device-authenticator) code step and a real
// branded forgot-password flow.
//
// Visual/feature parity pass, 2026-12-16 (Darren: "the login screen is
// not in parity with the desktop app"). Web's Login.tsx
// (front-end/src/components/Login/Login.tsx) is the reference: a
// branded card (logo + "MATILDA" wordmark + tagline), labeled inputs,
// colored error/success banners, a real forgot-password flow (request
// a code by email, then submit the code + a new password -- same direct
// Cognito ForgotPassword/ConfirmForgotPassword calls as sign-in itself,
// no backend involved), and the same MFA code step. All of that is now
// built here, matching web's 4-screen structure (sign-in / MFA /
// request-reset / confirm-reset), each with the same brand header.
//
// Deliberately NOT built, flagged rather than faked: web's Google/
// Facebook sign-in buttons (real OAuth needs expo-auth-session wired up
// with a registered mobile redirect URI on the Cognito app client -- a
// genuine new piece of infrastructure, not a styling change, so showing
// non-functional buttons would be worse than omitting them), and web's
// separate in-app "Create Account" sign-up wizard (web's own
// components/SignUp/SignUp.tsx -- this app has no equivalent screen at
// all yet, a whole separate feature, not a login-screen styling gap).

import React, { useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Image,
  Platform,
  Modal,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { requestPasswordResetCode, confirmPasswordReset } from '../api/auth';
import { apiPost } from '../api/client';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';

type ResetStep = null | 'request' | 'confirm';

export default function LoginScreen() {
  const { colors } = useAppTheme();
  const { signIn, confirmMfa } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [mfaSession, setMfaSession] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // Branded forgot-password flow -- parity with web's own two-step
  // ForgotPassword/ConfirmForgotPassword handling in Login.tsx.
  const [resetStep, setResetStep] = useState<ResetStep>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');

  // Backup-code recovery (2026-12-22, pre-alpha audit fix -- the single
  // biggest finding: 2FA had no recovery path at all. See
  // backend/src/server/patient-mfa-recovery/ in healthcare-ai-main).
  // Reachable only from the MFA-challenge step, since that's the one
  // place someone is genuinely stuck with no working second factor.
  // Deliberately public/unauthenticated call (apiPost works fine with
  // no cached token present) -- the whole point is the caller isn't
  // signed in yet. On success, MFA is now off server-side; per the
  // task's own explicit instruction, this does NOT auto-retry sign-in
  // -- it shows a clear message and a button the user taps themselves,
  // so turning off their own 2FA is something they consciously notice.
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoverySuccess, setRecoverySuccess] = useState(false);

  const handleRecoverWithBackupCode = async () => {
    setRecoveryError('');
    if (!recoveryCode.trim()) {
      setRecoveryError('Enter one of your backup codes.');
      return;
    }
    setRecoveryLoading(true);
    try {
      const res = await apiPost<{ success: boolean; message?: string }>('/api/auth/mfa/recover', {
        email: email.trim(),
        backupCode: recoveryCode.trim(),
      });
      if (!res?.success) {
        setRecoveryError(res?.message || 'That backup code was not accepted.');
        return;
      }
      setRecoverySuccess(true);
    } catch (err: any) {
      setRecoveryError(err?.message || 'That backup code was not accepted.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const closeRecovery = () => {
    setShowRecovery(false);
    setRecoveryCode('');
    setRecoveryError('');
    setRecoverySuccess(false);
  };

  const handleRetrySignInAfterRecovery = () => {
    closeRecovery();
    setMfaSession(null);
    setMfaCode('');
    // Not an auto-retry -- the user tapped this themselves, right after
    // reading that 2FA is now off on their account. Their email/password
    // are already in state from the attempt that got them here.
    handleSignIn();
  };

  const handleSignIn = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setIsLoading(true);
    const result = await signIn(email.trim(), password);
    setIsLoading(false);
    if (result.status === 'mfa_required' && result.mfaSession) {
      setMfaSession(result.mfaSession);
      return;
    }
    if (result.status !== 'success') {
      setError(result.message || 'Could not sign in. Please try again.');
    }
  };

  const handleConfirmMfa = async () => {
    if (!mfaSession || mfaCode.length !== 6) return;
    setError('');
    setIsLoading(true);
    const result = await confirmMfa(email.trim(), mfaSession, mfaCode);
    setIsLoading(false);
    if (result.status !== 'success') {
      setError(result.message || "That code didn't match. Try again.");
      setMfaCode('');
    }
  };

  const openForgotPassword = () => {
    setError('');
    setResetSuccessMessage('');
    setResetError('');
    setResetEmail(email);
    setResetStep('request');
  };

  const closeForgotPassword = () => {
    setResetStep(null);
    setResetEmail('');
    setResetCode('');
    setNewPassword('');
    setConfirmNewPassword('');
    setResetError('');
  };

  const handleRequestResetCode = async () => {
    setResetError('');
    if (!resetEmail.trim()) return;
    setResetLoading(true);
    const result = await requestPasswordResetCode(resetEmail.trim());
    setResetLoading(false);
    if (result.status === 'success') {
      setResetStep('confirm');
    } else {
      setResetError(result.message || 'Could not send a reset code. Please check the email address and try again.');
    }
  };

  const handleConfirmReset = async () => {
    setResetError('');
    if (newPassword !== confirmNewPassword) {
      setResetError("Those passwords don't match.");
      return;
    }
    if (!resetCode.trim() || !newPassword) return;
    setResetLoading(true);
    const result = await confirmPasswordReset(resetEmail.trim(), resetCode.trim(), newPassword);
    setResetLoading(false);
    if (result.status === 'success') {
      setResetSuccessMessage('Your password has been reset. Please sign in below.');
      closeForgotPassword();
    } else {
      setResetError(result.message || 'Could not reset the password. Please check the code and try again.');
    }
  };

  const brand = (tagline: string) => (
    <View style={styles.brand}>
      <Image source={require('../assets/matilda-logo.png')} style={styles.brandLogo} resizeMode="contain" />
      <View style={styles.brandText}>
        <Text style={[styles.brandName, { color: colors.text }]}>MATILDA</Text>
        <Text style={[styles.brandModule, { color: colors.accent }]}>T2D</Text>
      </View>
      <Text style={[styles.brandTagline, { color: colors.textSecondary }]}>{tagline}</Text>
    </View>
  );

  const card = (content: React.ReactNode) => (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      {content}
    </View>
  );

  let body: React.ReactNode;

  if (mfaSession) {
    body = card(
      <>
        {brand('Enter the 6-digit code from your authenticator app.')}
        {!!error && (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{error}</Text>
          </View>
        )}
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Authentication code</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background, textAlign: 'center', letterSpacing: 6, fontSize: 22 }]}
            placeholder="000000"
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            maxLength={6}
            value={mfaCode}
            onChangeText={(v) => setMfaCode(v.replace(/\D/g, ''))}
            editable={!isLoading}
            onSubmitEditing={handleConfirmMfa}
            autoFocus
          />
        </View>
        <Pressable
          style={[styles.submitButton, { backgroundColor: colors.accent }, (isLoading || mfaCode.length !== 6) && styles.buttonDisabled]}
          onPress={handleConfirmMfa}
          disabled={isLoading || mfaCode.length !== 6}
        >
          {isLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.submitButtonText}>Verify &amp; Sign In</Text>}
        </Pressable>
        <Pressable onPress={() => { setMfaSession(null); setMfaCode(''); setError(''); }} disabled={isLoading} style={styles.footnoteWrap}>
          <Text style={[styles.footnoteLink, { color: colors.accent }]}>Back</Text>
        </Pressable>
        <Pressable onPress={() => setShowRecovery(true)} disabled={isLoading} style={styles.footnoteWrap}>
          <Text style={[styles.footnoteLink, { color: colors.textSecondary }]}>Lost your device? Use a backup code</Text>
        </Pressable>
      </>,
    );
  } else if (resetStep === 'request') {
    body = card(
      <>
        {brand('Reset your password')}
        {!!resetError && (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{resetError}</Text>
          </View>
        )}
        <Text style={[styles.sectionIntro, { color: colors.textSecondary }]}>
          Enter your email and we&apos;ll send you a verification code.
        </Text>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Email</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="you@example.com"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={resetEmail}
            onChangeText={setResetEmail}
            editable={!resetLoading}
            autoFocus
          />
        </View>
        <Pressable
          style={[styles.submitButton, { backgroundColor: colors.accent }, (resetLoading || !resetEmail.trim()) && styles.buttonDisabled]}
          onPress={handleRequestResetCode}
          disabled={resetLoading || !resetEmail.trim()}
        >
          {resetLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.submitButtonText}>Send Reset Code</Text>}
        </Pressable>
        <Pressable onPress={closeForgotPassword} disabled={resetLoading} style={styles.footnoteWrap}>
          <Text style={[styles.footnoteLink, { color: colors.accent }]}>Back to Sign In</Text>
        </Pressable>
      </>,
    );
  } else if (resetStep === 'confirm') {
    body = card(
      <>
        {brand('Reset your password')}
        {!!resetError && (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{resetError}</Text>
          </View>
        )}
        <Text style={[styles.sectionIntro, { color: colors.textSecondary }]}>
          We&apos;ve sent a verification code to {resetEmail}. Enter it below along with your new password.
        </Text>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Verification code</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="123456"
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            value={resetCode}
            onChangeText={(v) => setResetCode(v.replace(/\D/g, ''))}
            editable={!resetLoading}
            autoFocus
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>New password</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="Password"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            editable={!resetLoading}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Confirm new password</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="Password"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={confirmNewPassword}
            onChangeText={setConfirmNewPassword}
            editable={!resetLoading}
            onSubmitEditing={handleConfirmReset}
          />
        </View>
        <Pressable
          style={[styles.submitButton, { backgroundColor: colors.accent }, (resetLoading || !resetCode.trim() || !newPassword || !confirmNewPassword) && styles.buttonDisabled]}
          onPress={handleConfirmReset}
          disabled={resetLoading || !resetCode.trim() || !newPassword || !confirmNewPassword}
        >
          {resetLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.submitButtonText}>Reset Password</Text>}
        </Pressable>
        <Pressable onPress={closeForgotPassword} disabled={resetLoading} style={styles.footnoteWrap}>
          <Text style={[styles.footnoteLink, { color: colors.accent }]}>Back to Sign In</Text>
        </Pressable>
      </>,
    );
  } else {
    body = card(
      <>
        {brand('Sign in to continue managing your health.')}
        {!!resetSuccessMessage && (
          <View style={[styles.banner, styles.bannerSuccess, { borderColor: `${colors.accent}4d` }]}>
            <Text style={[styles.bannerSuccessText, { color: colors.accent }]}>{resetSuccessMessage}</Text>
          </View>
        )}
        {!!error && (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{error}</Text>
          </View>
        )}
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Email</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="you@example.com"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            editable={!isLoading}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
            placeholder="Password"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoComplete="password"
            value={password}
            onChangeText={setPassword}
            editable={!isLoading}
            onSubmitEditing={handleSignIn}
          />
        </View>
        <Pressable
          style={[styles.submitButton, { backgroundColor: colors.accent }, isLoading && styles.buttonDisabled]}
          onPress={handleSignIn}
          disabled={isLoading}
        >
          {isLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.submitButtonText}>Sign In</Text>}
        </Pressable>
        <Pressable onPress={openForgotPassword} disabled={isLoading} style={styles.footnoteWrap}>
          <Text style={[styles.footnoteLink, { color: colors.accent }]}>Forgot your password?</Text>
        </Pressable>
      </>,
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {body}
      </ScrollView>

      <Modal visible={showRecovery} transparent animationType="fade" onRequestClose={closeRecovery}>
        <View style={styles.recoveryOverlay}>
          <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder, paddingHorizontal: Spacing.four }]}>
            {recoverySuccess ? (
              <>
                <Text style={[styles.sectionIntro, { color: colors.text, fontWeight: '700', fontSize: 15 }]}>
                  Two-factor authentication is now off
                </Text>
                <Text style={[styles.sectionIntro, { color: colors.textSecondary }]}>
                  Your backup code was accepted. Two-factor authentication has been turned off for this account so
                  you can sign in with just your password. Set it back up again right away once you're in.
                </Text>
                <Pressable
                  style={[styles.submitButton, { backgroundColor: colors.accent }]}
                  onPress={handleRetrySignInAfterRecovery}
                >
                  <Text style={styles.submitButtonText}>Sign In Again</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.sectionIntro, { color: colors.text, fontWeight: '700', fontSize: 15 }]}>
                  Use a backup code
                </Text>
                <Text style={[styles.sectionIntro, { color: colors.textSecondary }]}>
                  Using a backup code turns two-factor authentication off for your account entirely -- you'll sign
                  in with just your password afterward, then should set 2FA back up right away.
                </Text>
                {!!recoveryError && (
                  <View style={[styles.banner, styles.bannerError]}>
                    <Text style={styles.bannerErrorText}>{recoveryError}</Text>
                  </View>
                )}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>Backup code</Text>
                  <TextInput
                    style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.background }]}
                    placeholder="XXXX-XXXX"
                    placeholderTextColor={colors.textSecondary}
                    autoCapitalize="none"
                    value={recoveryCode}
                    onChangeText={setRecoveryCode}
                    editable={!recoveryLoading}
                    autoFocus
                    onSubmitEditing={handleRecoverWithBackupCode}
                  />
                </View>
                <Pressable
                  style={[styles.submitButton, { backgroundColor: colors.accent }, (recoveryLoading || !recoveryCode.trim()) && styles.buttonDisabled]}
                  onPress={handleRecoverWithBackupCode}
                  disabled={recoveryLoading || !recoveryCode.trim()}
                >
                  {recoveryLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.submitButtonText}>Recover Account</Text>}
                </Pressable>
                <Pressable onPress={closeRecovery} disabled={recoveryLoading} style={styles.footnoteWrap}>
                  <Text style={[styles.footnoteLink, { color: colors.accent }]}>Cancel</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // 2026-12-16, Darren's live report: "the previous screen looked
  // better... maybe because it's truncating the username... widen the
  // boxes." Real cause: the card added its OWN paddingHorizontal on top
  // of scrollContent's, stacking two padding layers (Spacing.four +
  // Spacing.five = 56px per side, 112px total) before the input's own
  // internal padding even started -- far more than the rest of this
  // app's single-layer convention (every other screen's own
  // `scrollContent` is just `padding: Spacing.three`, no second card
  // layer on top, confirmed by checking account-screen.tsx's identical
  // pattern). Fixed by dropping back to that same single-layer
  // convention for the horizontal dimension -- scrollContent matches
  // the rest of the app (Spacing.three) and the card's own horizontal
  // padding is now minimal (Spacing.two) rather than a second full
  // layer, so the input boxes get real width back. Vertical padding
  // (Spacing.five on the card) is untouched -- that part wasn't the
  // complaint, and keeps the card from feeling cramped top-to-bottom.
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.five,
  },
  card: {
    ...CardShadow,
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.five,
    gap: Spacing.three,
  },
  brand: {
    alignItems: 'center',
    gap: 4,
    marginBottom: Spacing.two,
  },
  // Bumped from 56 (2026-12-21, Darren: biggest icon in any UI it's
  // in -- clears the Ask Iris floating button, 58px).
  brandLogo: { width: 64, height: 64, marginBottom: 2 },
  // Wraps just the name + module tag (not the tagline below), so the
  // module can right-align flush against the wordmark's own width
  // without the tagline pulling it wide. As a child of .brand
  // (alignItems: 'center'), this wrapper shrink-wraps to its own
  // content on its own, same as every other brand-text wrapper in
  // this app.
  brandText: { flexDirection: 'column' },
  brandName: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 1,
  },
  // Module tag under the wordmark -- "T2D" for Type 2 Diabetes, this
  // app's first module. 2026-12-21, Darren: standard format going
  // forward for future ailment-specific modules. Right-aligned flush
  // with "MATILDA"'s right edge -- brandText has no alignItems
  // override, so both lines already share the wider one's width.
  // Small negative margin keeps it tucked close under the wordmark.
  brandModule: {
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.3,
    marginTop: -2,
  },
  brandTagline: {
    fontSize: 13,
    textAlign: 'center',
  },
  field: { gap: 6 },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 15,
  },
  sectionIntro: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: -Spacing.one,
  },
  banner: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  bannerError: { backgroundColor: 'rgba(244, 67, 54, 0.1)', borderColor: 'rgba(244, 67, 54, 0.3)' },
  bannerErrorText: { color: '#ef5350', fontSize: 13, fontWeight: '500', textAlign: 'center' },
  bannerSuccess: { backgroundColor: 'rgba(0, 188, 212, 0.1)' },
  bannerSuccessText: { fontSize: 13, fontWeight: '500', textAlign: 'center' },
  submitButton: {
    flexDirection: 'row',
    borderRadius: 10,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.one,
  },
  buttonDisabled: { opacity: 0.6 },
  submitButtonText: {
    color: '#06161d',
    fontSize: 15,
    fontWeight: '700',
  },
  recoveryOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: Spacing.three },
  footnoteWrap: { alignItems: 'center', marginTop: Spacing.one },
  footnoteLink: {
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
