// Settings -- real preferences against the live backend's /api/settings:
// email notification toggles and the clinician-privacy opt-in. Theme/
// text-size/voice-selection are skipped for v1 -- the app already
// follows the system's light/dark setting automatically, and the web
// app removed its own voice-selection picker outright (Iris is the
// only real voice), so there's nothing to port there. The Voice Chat
// pause-length control is DELIBERATELY left out of this pass -- it has
// nothing to attach to yet. useVoiceChat.ts runs in
// continuous:false mode (the OS's own natural end-of-speech detection,
// no exposed tunable duration); making this setting mean anything needs
// switching to continuous:true plus a custom JS silence timer, a real
// follow-up change to the voice chat hook, not a Settings-screen-only
// addition. Shipping a toggle that stores a value but changes nothing
// would be worse than not having it.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Switch, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

interface Settings {
  notifyCareTeam: boolean;
  notifyAccountActivity: boolean;
  notifyDigestsReminders: boolean;
  shareCoachSummaryWithClinician: boolean;
}
// /api/settings is one of the few endpoints on this backend that does
// NOT use the {success, data} envelope -- GET and POST both return the
// settings object directly (settings.controller.js: res.json(settings)
// / res.json(updated)). Confirmed by reading the controller, not
// assumed -- this backend isn't 100% consistent about the envelope.

function Row({
  label,
  description,
  value,
  onChange,
  colors,
}: {
  label: string;
  description: string;
  value: boolean;
  onChange: (next: boolean) => void;
  colors: typeof Colors.dark | typeof Colors.light;
}) {
  return (
    <View style={[styles.row, { backgroundColor: colors.backgroundElement }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>{description}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent }} />
    </View>
  );
}

export default function SettingsScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [settings, setSettings] = useState<Settings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    apiGet<Settings>('/api/settings')
      .then((res) => setSettings(res ?? null))
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    apiPost('/api/settings', patch).catch(() => {});
  }, []);

  if (isLoading || !settings) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Notifications</Text>
          <Row
            label="Care Team Messages"
            description="Emails when your clinician sends a message"
            value={settings.notifyCareTeam}
            onChange={(v) => update({ notifyCareTeam: v })}
            colors={colors}
          />
          <Row
            label="Account Activity"
            description="Security and account-related emails"
            value={settings.notifyAccountActivity}
            onChange={(v) => update({ notifyAccountActivity: v })}
            colors={colors}
          />
          <Row
            label="Health Reminders & Digests"
            description="Weekly health summary and reminders"
            value={settings.notifyDigestsReminders}
            onChange={(v) => update({ notifyDigestsReminders: v })}
            colors={colors}
          />

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>Privacy</Text>
          <Row
            label="Share Ask Iris Summaries with My Clinician"
            description="Off by default -- your conversations with Iris stay private unless you turn this on"
            value={settings.shareCoachSummaryWithClinician}
            onChange={(v) => update({ shareCoachSummaryWithClinician: v })}
            colors={colors}
          />

        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 14.5, fontWeight: '600' },
  rowDescription: { fontSize: 12.5, marginTop: 2 },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
});
