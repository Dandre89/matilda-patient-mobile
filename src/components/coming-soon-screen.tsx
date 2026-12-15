// Shared placeholder for every nav item that isn't a real screen yet.
// Keeps the drawer feeling complete and navigable rather than dead-ending
// silently on items the web app has that mobile doesn't yet -- each one
// is named honestly as not-yet-built instead of missing or broken.

import React from 'react';
import { View, Text, StyleSheet, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Spacing } from '../constants/theme';

export default function ComingSoonScreen({ title }: { title: string }) {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.safeArea}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Not built in the mobile app yet -- coming soon.
        </Text>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingHorizontal: Spacing.four },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 14, textAlign: 'center' },
});
