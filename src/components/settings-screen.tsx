// Settings -- real preferences against the live backend's /api/settings:
// email notification toggles, the Ask-Iris section (daily chat-usage
// indicator + the clinician-summary-sharing opt-in), and General
// (language). Section layout audited against the real web Settings.tsx
// 2026-12-15 (Darren: "make sure everything in the settings menu is
// supposed to be there") -- found and fixed one real structural
// mismatch: this screen previously had its own invented "Privacy"
// section holding just the clinician-sharing toggle. Web has no
// separate Privacy section at all -- that toggle actually lives inside
// web's own "Ask Iris" section (the same section, renamed from "Voice
// Selection," that also holds the daily usage indicator and a Voice
// Chat silence-length slider). Restructured to match: usage indicator
// + clinician-sharing toggle are now both under one real "Ask Iris"
// heading, General now holds only language.
//
// Theme (Appearance) + Text size (Display Settings) built 2026-12-16,
// closing the two gaps flagged below for over a day -- Darren confirmed
// the full 6-palette port (not a simplified System/Light/Dark
// reinterpretation). See ThemeContext.tsx for the full architecture
// (every screen's useColorScheme()+Colors[scheme] replaced with
// useAppTheme(); every screen's `Text` import swapped for
// components/scaled-text.tsx's scaled drop-in replacement).
//
// Deliberately still not ported, for its own real reason, not
// overlooked:
// - Voice Chat silence-length slider -- has nothing to attach to yet.
//   useVoiceChat.ts runs in continuous:false mode (the OS's own natural
//   end-of-speech detection, no exposed tunable duration); making this
//   setting mean anything needs switching to continuous:true plus a
//   custom JS silence timer, a real change to the voice chat hook
//   itself, not a Settings-screen-only addition. Shipping a toggle that
//   stores a value but changes nothing would be worse than not having it.
// - autoSave (General) -- web's own toggle with no clear mobile
//   equivalent (there's no "unsaved changes" state on any mobile screen
//   the way a web form page can have); skipped rather than ship a
//   setting that wouldn't actually do anything here.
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
import { View, StyleSheet, Pressable, ScrollView, Switch, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet, apiPost } from '../api/client';
import { Spacing, CardShadow, THEMES, type ThemePalette } from '../constants/theme';
import { useAppTheme, type TextSize } from '../context/ThemeContext';
import { Text } from './scaled-text';
import * as SecureStore from 'expo-secure-store';
import { registerForPushNotifications } from '../utils/push-notifications';

const PUSH_ENABLED_KEY = 'matilda_push_notifications_enabled';

interface Settings {
  notifyCareTeam: boolean;
  notifyAccountActivity: boolean;
  notifyDigestsReminders: boolean;
  shareCoachSummaryWithClinician: boolean;
  language: 'en' | 'es';
  voiceChatSilenceMs?: number;
}

// Same real range as web's own Settings slider (Settings.tsx's
// VOICE_CHAT_SILENCE_MIN_MS/MAX_MS/STEP_MS), enforced again by the
// shared backend (settings.validator.js: Joi.number().min(1000).max(3000)).
const VOICE_CHAT_SILENCE_MIN_MS = 1000;
const VOICE_CHAT_SILENCE_MAX_MS = 3000;
const VOICE_CHAT_SILENCE_STEP_MS = 500;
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
  colors: ThemePalette;
}) {
  return (
    <View style={[styles.row, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>{description}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent }} />
    </View>
  );
}

// Granular per-category notification preferences (2026-12-21, Darren's
// explicit direction, mirrors the exact same build on web's Settings.tsx
// -- see that file's own comment for the full rationale/category
// registry source of truth, notification-preferences.service.js). Unlike
// web, mobile DOES have a real push channel, so this list shows both
// Push and Email switches per category where the category supports
// both -- the one place mobile's notification settings are genuinely
// richer than web's, not just a port.
interface NotifPrefEntry { mandatory?: boolean; push?: boolean; email?: boolean }
type NotifPrefs = Record<string, NotifPrefEntry>;

const NOTIFICATION_CATEGORIES: {
  id: string;
  label: string;
  description: string;
  showPush: boolean;
  showEmail: boolean;
}[] = [
  { id: 'criticalHealthAlerts', label: 'Critical Health Alerts', description: 'Dangerously low/high glucose readings, sustained trends. Push is always on; email is optional.', showPush: false, showEmail: true },
  { id: 'accountSecurity', label: 'Account Security', description: 'Password changes, 2FA enabled/disabled, new device sign-in', showPush: false, showEmail: false },
  { id: 'accountActivity', label: 'Account Activity', description: 'Device paired, emergency contact updated', showPush: false, showEmail: true },
  { id: 'careTeamConnections', label: 'Care Team', description: 'Clinician invites, connections, and access changes', showPush: false, showEmail: true },
  { id: 'careTeamMessages', label: 'Care Team Messages', description: 'A message from your clinician', showPush: true, showEmail: true },
  { id: 'syncReminders', label: 'Watch Sync Reminders', description: "Nudges to open the app before unsynced watch data is lost", showPush: true, showEmail: true },
  { id: 'missedLogging', label: 'Missed Logging Reminders', description: "Haven't logged glucose, food, or hit your step goal today", showPush: true, showEmail: true },
  { id: 'weeklyDigest', label: 'Weekly Health Digest', description: 'Your trailing 7-day glucose/steps/meals/sleep summary', showPush: true, showEmail: true },
  { id: 'a1cReminder', label: 'A1C Reminder', description: "It's been 90+ days since your last logged A1C", showPush: true, showEmail: true },
  { id: 'dailyInsights', label: 'Daily Insights', description: "Iris's daily pattern commentary on your logged activity/sleep/food", showPush: true, showEmail: true },
  { id: 'activityMilestones', label: 'Step & Activity Milestones', description: 'Hitting a step goal, a streak badge', showPush: true, showEmail: true },
];

function CategoryRow({
  id,
  label,
  description,
  showPush,
  showEmail,
  pref,
  onToggle,
  colors,
}: {
  id: string;
  label: string;
  description: string;
  showPush: boolean;
  showEmail: boolean;
  pref: NotifPrefEntry | undefined;
  onToggle: (category: string, channel: 'push' | 'email', value: boolean) => void;
  colors: ThemePalette;
}) {
  const isMandatory = pref?.mandatory;
  return (
    <View style={[styles.row, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>{description}</Text>
      </View>
      {isMandatory ? (
        <Text style={[styles.rowDescription, { color: colors.textSecondary, fontStyle: 'italic' }]}>Always on</Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'center' }}>
          {showPush && (
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.rowDescription, { color: colors.textSecondary, fontSize: 10.5, marginBottom: 2 }]}>Push</Text>
              <Switch
                value={!!pref?.push}
                onValueChange={(v) => onToggle(id, 'push', v)}
                trackColor={{ true: colors.accent }}
              />
            </View>
          )}
          {showEmail && (
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.rowDescription, { color: colors.textSecondary, fontSize: 10.5, marginBottom: 2 }]}>Email</Text>
              <Switch
                value={!!pref?.email}
                onValueChange={(v) => onToggle(id, 'email', v)}
                trackColor={{ true: colors.accent }}
              />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

export default function SettingsScreen() {
  const { colors, themeId, setThemeId, textSize, setTextSize } = useAppTheme();

  const [settings, setSettings] = useState<Settings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  // Push notifications -- device-local state (whether THIS phone has
  // registered), not a backend `settings` field like the three email
  // toggles below it. Mobile-only, plumbing-only (2026-12-16): turning
  // this on requests permission and saves a real Expo push token
  // against the account, but nothing server-side sends a push through
  // it yet -- see push-notifications.ts's own header comment.
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs | null>(null);

  useEffect(() => {
    apiGet<Settings>('/api/settings')
      .then((res) => setSettings(res ?? null))
      .catch(() => {})
      .finally(() => setIsLoading(false));
    apiGet<UsageResponse>('/api/chatbot/usage-today').then(setUsage).catch(() => {});
    SecureStore.getItemAsync(PUSH_ENABLED_KEY)
      .then((stored) => setPushEnabled(stored === 'true'))
      .catch(() => {});
    apiGet<{ success: boolean; data: NotifPrefs }>('/api/notification-preferences')
      .then((res) => setNotifPrefs((res as any)?.data ?? null))
      .catch(() => {});
  }, []);

  const handleNotifToggle = useCallback((category: string, channel: 'push' | 'email', value: boolean) => {
    setNotifPrefs((prev) => (prev ? { ...prev, [category]: { ...prev[category], [channel]: value } } : prev));
    apiPost('/api/notification-preferences', { category, channel, enabled: value }).catch(() => {
      // Best-effort, same fail-soft pattern as the `update` helper below --
      // a failed save here just means this one toggle didn't stick; it'll
      // show its real state again next time this screen loads.
    });
  }, []);

  const togglePush = useCallback(async (next: boolean) => {
    setPushError('');
    if (!next) {
      // Turning off is local-only -- there's no "unregister" call on the
      // backend, just stop treating this device as registered. The
      // stored token is harmless to leave in place (nothing sends a
      // push through it yet anyway).
      setPushEnabled(false);
      SecureStore.setItemAsync(PUSH_ENABLED_KEY, 'false').catch(() => {});
      return;
    }
    setPushBusy(true);
    const result = await registerForPushNotifications();
    setPushBusy(false);
    if (result.status === 'registered') {
      setPushEnabled(true);
      SecureStore.setItemAsync(PUSH_ENABLED_KEY, 'true').catch(() => {});
    } else {
      setPushError(result.message || 'Could not enable push notifications.');
    }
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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Appearance</Text>
          <Text style={[styles.rowDescription, { color: colors.textSecondary, marginBottom: Spacing.two }]}>
            Choose a color theme
          </Text>
          <View style={styles.themeGrid}>
            {Object.values(THEMES).map((theme) => {
              const active = themeId === theme.id;
              return (
                <Pressable
                  key={theme.id}
                  onPress={() => setThemeId(theme.id)}
                  style={[
                    styles.themeCard,
                    { backgroundColor: colors.backgroundElement, borderColor: active ? theme.primary : colors.cardBorder, borderWidth: active ? 2 : 1.5 },
                  ]}
                >
                  <View style={[styles.themePreview, { backgroundColor: theme.background, borderColor: theme.primary }]}>
                    <View style={[styles.themeAccentDot, { backgroundColor: theme.primary }]} />
                  </View>
                  <Text style={[styles.themeName, { color: colors.text, fontWeight: active ? '700' : '500' }]}>{theme.name}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>Display Settings</Text>
          <View style={[styles.textSizeRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Text Size</Text>
              <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>Choose how large text appears throughout the app</Text>
            </View>
            <View style={styles.textSizeGroup}>
              {(['small', 'medium', 'large'] as TextSize[]).map((size) => {
                const active = textSize === size;
                return (
                  <Pressable
                    key={size}
                    onPress={() => setTextSize(size)}
                    style={[
                      styles.textSizeButton,
                      { backgroundColor: active ? colors.accent : 'transparent', borderColor: active ? colors.accent : colors.backgroundSelected },
                    ]}
                  >
                    <Text style={[styles.textSizeButtonText, { color: active ? '#071019' : colors.text }]}>
                      {size === 'small' ? 'Small' : size === 'medium' ? 'Medium' : 'Large'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>Notifications</Text>
          <View style={[styles.row, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Push Notifications (This Device)</Text>
              <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>
                {/* Softened 2026-12-22 (pre-alpha account-workflow audit,
                    task #5): registering this device is real and does
                    nothing deceptive on its own, but no notification on
                    this backend actually sends a push through it yet
                    (confirmed by reading push-notifications.ts's own
                    header comment + grepping for any real send call --
                    there isn't one). The old copy ("Lets this phone
                    receive push alerts") read as if turning this on
                    would start push alerts arriving, which isn't true
                    yet -- this wording makes clear it's preparing the
                    device for when that's built, not promising it now. */}
                Registers this phone to receive push alerts once Matilda starts sending them -- turning this on
                doesn't change what you get today, it just gets this device ready ahead of time. Email notifications
                below are the real, working channel right now.
              </Text>
              {!!pushError && <Text style={[styles.rowDescription, { color: '#f44336', marginTop: 4 }]}>{pushError}</Text>}
            </View>
            {pushBusy ? <ActivityIndicator color={colors.accent} /> : (
              <Switch value={pushEnabled} onValueChange={togglePush} trackColor={{ true: colors.accent }} />
            )}
          </View>
          {notifPrefs && NOTIFICATION_CATEGORIES.map((cat) => (
            <CategoryRow
              key={cat.id}
              id={cat.id}
              label={cat.label}
              description={cat.description}
              showPush={cat.showPush}
              showEmail={cat.showEmail}
              pref={notifPrefs[cat.id]}
              onToggle={handleNotifToggle}
              colors={colors}
            />
          ))}

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>Ask Iris</Text>
          {usage ? (
            <View style={[styles.usageCard, CardShadow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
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
          <Row
            label="Share Ask Iris Summaries with My Clinician"
            description="Off by default -- your conversations with Iris stay private unless you turn this on"
            value={settings.shareCoachSummaryWithClinician}
            onChange={(v) => update({ shareCoachSummaryWithClinician: v })}
            colors={colors}
          />

          {/* Voice Chat silence-length -- real, backend-persisted
              `voiceChatSilenceMs` (same field web's own Settings slider
              writes), built here as a stepper rather than a drag
              slider -- no slider dependency installed, and +/- buttons
              in the same 500ms steps web's own slider uses give the
              same real range and precision. */}
          <View style={[styles.silenceRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Voice Chat Pause Length</Text>
              <Text style={[styles.rowDescription, { color: colors.textSecondary }]}>
                How long Iris waits after you stop talking before she replies
              </Text>
            </View>
            <View style={styles.silenceStepper}>
              <Pressable
                onPress={() => update({ voiceChatSilenceMs: Math.max(VOICE_CHAT_SILENCE_MIN_MS, (settings.voiceChatSilenceMs ?? 2000) - VOICE_CHAT_SILENCE_STEP_MS) })}
                disabled={(settings.voiceChatSilenceMs ?? 2000) <= VOICE_CHAT_SILENCE_MIN_MS}
                style={[styles.silenceStepButton, { borderColor: colors.backgroundSelected }, (settings.voiceChatSilenceMs ?? 2000) <= VOICE_CHAT_SILENCE_MIN_MS && styles.silenceStepButtonDisabled]}
              >
                <Text style={[styles.silenceStepButtonText, { color: colors.text }]}>-</Text>
              </Pressable>
              <Text style={[styles.silenceValue, { color: colors.accent }]}>
                {((settings.voiceChatSilenceMs ?? 2000) / 1000).toFixed(1)}s
              </Text>
              <Pressable
                onPress={() => update({ voiceChatSilenceMs: Math.min(VOICE_CHAT_SILENCE_MAX_MS, (settings.voiceChatSilenceMs ?? 2000) + VOICE_CHAT_SILENCE_STEP_MS) })}
                disabled={(settings.voiceChatSilenceMs ?? 2000) >= VOICE_CHAT_SILENCE_MAX_MS}
                style={[styles.silenceStepButton, { borderColor: colors.backgroundSelected }, (settings.voiceChatSilenceMs ?? 2000) >= VOICE_CHAT_SILENCE_MAX_MS && styles.silenceStepButtonDisabled]}
              >
                <Text style={[styles.silenceStepButtonText, { color: colors.text }]}>+</Text>
              </Pressable>
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>General</Text>
          <View style={[styles.languageRow, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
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

        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  themeCard: { width: 96, borderRadius: 12, padding: Spacing.two, alignItems: 'center', gap: 6 },
  themePreview: { width: 64, height: 40, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  themeAccentDot: { width: 16, height: 16, borderRadius: 8 },
  themeName: { fontSize: 12 },
  textSizeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  textSizeGroup: { flexDirection: 'row', gap: 6 },
  textSizeButton: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5 },
  textSizeButtonText: { fontSize: 12.5, fontWeight: '700' },
  silenceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  silenceStepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  silenceStepButton: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  silenceStepButtonDisabled: { opacity: 0.4 },
  silenceStepButtonText: { fontSize: 17, fontWeight: '700' },
  silenceValue: { fontSize: 14, fontWeight: '700', minWidth: 34, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 14.5, fontWeight: '600' },
  rowDescription: { fontSize: 12.5, marginTop: 5, lineHeight: 17 },
  languageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  languagePicker: { flexDirection: 'row', gap: 6 },
  languageChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5 },
  languageChipText: { fontSize: 12.5, fontWeight: '700' },
  usageCard: { borderRadius: 12, borderWidth: 1.5, padding: Spacing.three },
  usageBarTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  usageBarFill: { height: '100%', borderRadius: 4 },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
});
