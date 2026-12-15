// First real authenticated screen -- proves the full loop works end to
// end: sign in, call the live backend with the stored token, show real
// patient data back. Not a finished Dashboard, just the real connection
// working, which is the actual milestone right now.

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Pressable, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { Colors, Spacing, BottomTabInset, MaxContentWidth } from '@/constants/theme';

interface ActiveUser {
  firstName?: string;
  fullName?: string;
  email?: string;
}

export default function HomeScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const { signOut } = useAuth();

  const [user, setUser] = useState<ActiveUser | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiGet<ActiveUser>('/api/user/active')
      .then((data) => { if (!cancelled) setUser(data); })
      .catch((err) => { if (!cancelled) setError(err?.message || 'Could not load your profile.'); })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.safeArea}>
        <Text style={[styles.brand, { color: colors.accent }]}>MATILDA</Text>

        {isLoading && <ActivityIndicator color={colors.accent} style={{ marginTop: Spacing.four }} />}

        {!isLoading && error && (
          <Text style={[styles.error]}>{error}</Text>
        )}

        {!isLoading && user && (
          <>
            <Text style={[styles.greeting, { color: colors.text }]}>
              Hi{user.firstName ? `, ${user.firstName}` : ''}.
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              You're signed in and talking to the real MATILDA backend.
            </Text>
            <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>Signed in as</Text>
              <Text style={[styles.cardValue, { color: colors.text }]}>{user.email || 'unknown'}</Text>
            </View>
          </>
        )}

        <Pressable style={styles.signOut} onPress={signOut}>
          <Text style={[styles.signOutText, { color: colors.textSecondary }]}>Sign out</Text>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  brand: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: Spacing.two,
  },
  greeting: {
    fontSize: 26,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: Spacing.three,
  },
  error: {
    color: '#ef5a5a',
    fontSize: 14,
    textAlign: 'center',
  },
  card: {
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    alignSelf: 'stretch',
  },
  cardLabel: { fontSize: 12, marginBottom: 4 },
  cardValue: { fontSize: 15, fontWeight: '600' },
  signOut: {
    marginTop: Spacing.five,
    padding: Spacing.two,
  },
  signOutText: { fontSize: 14, textDecorationLine: 'underline' },
});
