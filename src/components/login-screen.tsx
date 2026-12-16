// First real screen of the mobile app: plain email/password sign-in
// against the same Cognito pool the web app uses, now including the
// Software-Token MFA (TOTP/device-authenticator) code step -- added
// 2026-12-15 alongside the new 2FA enrollment screen, since enabling
// 2FA from Account would otherwise have locked anyone out of signing
// back in on mobile (there was previously nowhere to enter the code).
// Forgot-password is still out of v1 scope.

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useColorScheme,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { Colors, Spacing } from '../constants/theme';

export default function LoginScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const { signIn, confirmMfa } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [mfaSession, setMfaSession] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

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

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <Text style={[styles.brand, { color: colors.accent }]}>MATILDA</Text>

        {mfaSession ? (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Verification code</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Enter the 6-digit code from your authenticator app.
            </Text>
            <TextInput
              style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.backgroundElement, textAlign: 'center', letterSpacing: 6, fontSize: 22 }]}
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

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable
              style={[styles.button, { backgroundColor: colors.accent }, (isLoading || mfaCode.length !== 6) && styles.buttonDisabled]}
              onPress={handleConfirmMfa}
              disabled={isLoading || mfaCode.length !== 6}
            >
              {isLoading ? <ActivityIndicator color="#06161d" /> : <Text style={styles.buttonText}>Verify</Text>}
            </Pressable>
            <Pressable onPress={() => { setMfaSession(null); setMfaCode(''); setError(''); }} disabled={isLoading}>
              <Text style={[styles.backLink, { color: colors.textSecondary }]}>Back to sign in</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Sign in</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Use the same email and password as the MATILDA web app.
            </Text>

            <TextInput
              style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.backgroundElement }]}
              placeholder="Email"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              editable={!isLoading}
            />
            <TextInput
              style={[styles.input, { borderColor: colors.backgroundSelected, color: colors.text, backgroundColor: colors.backgroundElement }]}
              placeholder="Password"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
              autoComplete="password"
              value={password}
              onChangeText={setPassword}
              editable={!isLoading}
              onSubmitEditing={handleSignIn}
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable
              style={[styles.button, { backgroundColor: colors.accent }, isLoading && styles.buttonDisabled]}
              onPress={handleSignIn}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#06161d" />
              ) : (
                <Text style={styles.buttonText}>Sign In</Text>
              )}
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  brand: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: Spacing.two,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: Spacing.four,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 16,
  },
  error: {
    color: '#f44336',
    fontSize: 13,
    textAlign: 'center',
  },
  button: {
    borderRadius: 10,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.two,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: {
    color: '#06161d',
    fontSize: 16,
    fontWeight: '700',
  },
  backLink: {
    fontSize: 13,
    textAlign: 'center',
    textDecorationLine: 'underline',
    marginTop: Spacing.two,
  },
});
