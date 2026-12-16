// Settings -- real preferences against the live backend's /api/settings:
// email notification toggles, the clinician-privacy opt-in, a language
// preference, and the daily chat-usage indicator. Theme/text-size/
// voice-selection are skipped for v1 -- the app already follows the
// system's light/dark setting automatically, and the web app removed
// its own voice-selection picker outright (Iris is the only real
// voice), so there's nothing to port there. The Voice Chat pause-length
// control is DELIBERATELY left out of this pass -- it has nothing to
// attach to yet. useVoiceChat.ts runs in continuous:false mode (the
// OS's own natural end-of-speech detection, no exposed tunable
// duration); making this setting mean anything needs switching to
// continuous:true plus a custom JS silence timer, a real follow-up
// change to the voice chat hook, not a Settings-screen-only addition.
// Shipping a toggle that stores a value but changes nothing would be
// worse than not having it.
//
// Language picker added 2026-12-15: mobile's own UI chrome stays
// English-only for now (a full i18n port is its own real pass, not
// attempted here -- see CLAUDE.md), but the backend ALREADY generates
// Iris's chat replies, insight text, and alert emails in Spanish when
// this setting is 'es' (settings.service.js's language field, read
// server-side by coach-context/insights/alert-messages -- all real,
// already shipped on web). Wiring this one field through lets a
// Spanish-speaking patient get real translated content from Iris and
// Insights today, even before the mobile screens themselves are
// translated -- a genuinely useful partial step, not a cosmetic one.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Switch, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing, CardShadow } from '../constants/theme';

interface Settings {
  notifyCareTeam: boolean;
  notifyAccountActivity: boolean;
  notifyDigestsReminders: boolean;
  shareCoachSummaryWithClinician: boolean;
  language: 'en' | 'es';
}
interface UsageResponse { used: number; cap: number }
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
  const [usage, setUsage] = useState<UsageResponse | null>(null);

  useEffect(() => {
    apiGet<Settings>('/api/settings')
      .then((res) => setSettings(res ?? null))
      .catch(() => {})
      .finally(() => setIsLoading(false));
    apiGet<UsageResponse>('/api/chatbot/usage-today').then(setUsage).catch(() => {});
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

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>General</Text>
          <View style={[styles.languageRow, { backgroundColor: colors.backgroundElement }]}>
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Language</Text>
              <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>
                Changes the language Iris, Insights, and emails use -- the app's own screens stay in English for now
              </Text>
            </View>
            <View style={styles.languagePicker}>
              {(['en', 'es'] as const).map((code) => {
                const active = settings.language === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => update({ language: code })}
                    style={[
                      styles.languageChip,
                      {
                        backgroundColor: active ? colors.accent : 'transparent',
                        borderColor: active ? colors.accent : colors.backgroundSelected,
                      },
                    ]}
                  >
                    <Text style={[styles.languageChipText, { color: active ? '#071019' : colors.text }]}>
                      {code === 'en' ? 'English' : 'Español'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {usage ? (
            <View style={[styles.usageCard, CardShadow, { backgroundColor: colors.backgroundElement, marginTop: Spacing.three }]}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Today's Chats with Iris</Text>
              <Text style={[styles.rowDescription, { color: colors.textSecondary, marginBottom: Spacing.two }]}>
                {usage.used} of {usage.cap} messages used today
              </Text>
              <View style={[styles.usageBarTrack, { backgroundColor: colors.backgroundSelected }]}>
                <View
                  style={[
                    styles.usageBarFill,
                    {
                      backgroundColor: usage.used >= usage.cap ? '#f44336' : colors.accent,
                      width: `${Math.min(100, (usage.used / Math.max(1, usage.cap)) * 100)}%`,
                    },
                  ]}
                />
              </View>
            </View>
          ) : null}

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
  rowDescription: { fontSize: 12.5, marginTop: 5, lineHeight: 17 },
  languageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  languagePicker: { flexDirection: 'row', gap: 6 },
  languageChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5 },
  languageChipText: { fontSize: 12.5, fontWeight: '700' },
  usageCard: { borderRadius: 12, padding: Spacing.three },
  usageBarTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  usageBarFill: { height: '100%', borderRadius: 4 },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
});
