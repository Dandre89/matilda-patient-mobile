// "My Devices" (Bluetooth watch pairing + sync) -- relocated here out of
// account-screen.tsx on 2026-12-28, per Darren's explicit direction: "we
// probably don't need the device settings in the account tab, and it
// would be more appropriate possibly higher up in the settings area."
// Extracted verbatim (state, handlers, effect, and every real fix layered
// in since 2026-12-17 -- the pairing-progress spinner, the stale-sync
// warning, the auto-detected-device confirm card, the hand-drawn
// scrollbar, the Pair-Now-from-global-banner deep link) -- only the
// screen that renders it changed, not its behavior.
//
// Rendered as a Fragment (no wrapping View) so its children land as
// direct children of whichever ScrollView the caller passes in via
// `scrollRef` -- same reason the section-title onLayout's measured Y
// still lines up for `scrollRef.current?.scrollTo(...)` as it did when
// this lived inline in account-screen.tsx: onLayout's `y` is relative to
// the immediate parent, which needs to be the ScrollView's own content
// area, not an extra wrapping View this component would otherwise add.
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert, Modal } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { Bluetooth, ChevronDown, ChevronUp, CheckCircle2, RotateCcw } from 'lucide-react-native';
import { useWatchSync } from '../context/WatchSyncContext';
import { Spacing, CardShadow } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';
import { Text } from './scaled-text';

export default function DeviceSyncSection({ scrollRef }: { scrollRef: React.RefObject<any> }) {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();

  // "My Devices" (Bluetooth watch pairing + sync, 2026-12-17) -- the
  // actual BLE/protocol/sync state lives in useWatchSync.ts; this screen
  // only owns the picker-modal-open and log-expanded UI flags.
  const watchSync = useWatchSync();
  const [showDevicePicker, setShowDevicePicker] = useState(false);
  // 2026-12-24, Darren: "there's actually no reason we need to be
  // presenting any device other than the device approved for
  // Bluetooth... it either sees the device it's supposed to see... and
  // pairs to it, with the system allowing the user to manually tap it as
  // a manual fallback." The raw scanned-device list (everything nearby,
  // AirTags/earbuds/smart-home gear included) is now hidden by default
  // -- false, until the person explicitly asks to see it as a fallback.
  const [showAllDevices, setShowAllDevices] = useState(false);
  const [showSyncLog, setShowSyncLog] = useState(false);
  // Soft "sync going stale" nudge (2026-12-21, Darren: worried about real
  // watch-data loss if MATILDA isn't opened for a few days -- see
  // WatchSyncContext.tsx's own comment for why there's no true background
  // sync on iOS, so this is the only lever that actually exists). 48
  // hours is the real, documented ceiling worth warning before, not an
  // arbitrary number: our own sync code only ever requests up to ~2-3
  // days of steps/sleep history, and the watch's passive heart-rate
  // command has a hard firmware cap of exactly 48 hours of history --
  // past that point data genuinely starts becoming unrecoverable, not
  // just "a bit stale."
  const STALE_SYNC_WARNING_MS = 48 * 60 * 60 * 1000;
  const msSinceLastSync = watchSync.status?.lastImportedAt
    ? Date.now() - new Date(watchSync.status.lastImportedAt).getTime()
    : null;
  const syncIsStale = msSinceLastSync !== null && msSinceLastSync > STALE_SYNC_WARNING_MS;
  const [pickerViewHeight, setPickerViewHeight] = useState(0);
  const [pickerContentHeight, setPickerContentHeight] = useState(0);
  const [pickerScrollY, setPickerScrollY] = useState(0);
  // 2026-12-24, Darren: "when the watch pairs, maybe right after the
  // prompt, I want the My Devices card to be scrolled into view so the
  // user can see the progress of the pairing." A plain ref (not state)
  // for the card's measured Y -- it only needs to be read once, at the
  // moment pairing starts, never drive a re-render of its own.
  const myDevicesSectionY = useRef(0);

  const handleOpenDevicePicker = () => {
    setShowAllDevices(false);
    setShowDevicePicker(true);
    watchSync.startScan();
  };

  // 2026-12-24, Darren: "Pair Now button [should be] the equivalent of
  // going to the account page and within My Devices tapping Pair and
  // Sync... one button press... just like... the Pair and Sync button."
  // The global banner (mounted outside this screen entirely) can only
  // navigate here with a param -- it can't call a function on a screen
  // instance that may not even be mounted yet. Consuming that param here
  // and firing the EXACT same handler the real button calls is what
  // makes the two actually equivalent, not just two taps that land on
  // the same screen. Moved along with the rest of this section
  // 2026-12-28 -- watch-sync-banner.tsx's own navigate target was
  // updated from 'Account' to 'Settings' in the same pass, so this
  // still fires correctly; useRoute()/useNavigation() here resolve to
  // whichever screen actually renders this component (Settings), not
  // where it used to live.
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  useEffect(() => {
    if (route.params?.autoOpenPicker) {
      navigation.setParams({ autoOpenPicker: undefined });
      handleOpenDevicePicker();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.autoOpenPicker]);

  const handlePickDevice = (deviceId: string) => {
    watchSync.stopScan();
    setShowDevicePicker(false);
    watchSync.connectAndSync(deviceId);
    // 2026-12-24, Darren: "right after the prompt, I want the My Devices
    // card to be scrolled into view so the user can see the progress of
    // the pairing." The Modal's own close animation needs a beat to clear
    // the screen first, or the two animations visibly fight each other.
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, myDevicesSectionY.current - 16), animated: true });
    }, 300);
  };

  const handleForgetDevice = () => {
    Alert.alert(
      t('acctForgetWatchTitle'),
      t('acctForgetWatchBody'),
      [
        { text: t('commonCancel'), style: 'cancel' },
        { text: t('commonForget'), style: 'destructive', onPress: () => watchSync.forgetDevice() },
      ],
    );
  };

  return (
    <>
      <Text
        onLayout={(e) => { myDevicesSectionY.current = e.nativeEvent.layout.y; }}
        style={[styles.sectionTitle, { color: colors.text }]}
      >
        {t('acctMyDevices')}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
        {watchSync.syncing ? (
          // 2026-12-17 fix (Darren: "nothing happened for 5-10 seconds
          // until it paired... need some type of spinner"). Checked
          // FIRST, ahead of the paired/unpaired branches below --
          // pairedDeviceId doesn't get set until a sync actually
          // succeeds, so without this the entire first pair-and-sync
          // round trip (connect, discover services, several protocol
          // round trips) had nothing on screen at all. Shows the
          // live-streamed log's own latest line so this reads as real
          // progress, not just a generic spinner.
          <View style={styles.deviceRow}>
            <ActivityIndicator color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {watchSync.pairedDeviceId ? t('acctSyncingEllipsis') : t('acctConnectingEllipsis')}
              </Text>
              <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12 }]} numberOfLines={2}>
                {watchSync.syncLog[watchSync.syncLog.length - 1] || t('acctTalkingToWatch')}
              </Text>
            </View>
          </View>
        ) : watchSync.pairedDeviceId ? (
          <>
            <View style={styles.deviceRow}>
              <Bluetooth size={18} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.infoValue, { color: colors.text }]}>{watchSync.pairedDeviceName || t('acctPairedWatchFallback')}</Text>
                {!!watchSync.status?.lastImportedAt && (
                  <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12 }]}>
                    {t('acctLastSynced', { when: new Date(watchSync.status.lastImportedAt).toLocaleString(localeForLanguage(language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}
                    {watchSync.status.lastImportSource === 'mobile-bluetooth' ? t('acctSourceThisApp') : watchSync.status.lastImportSource === 'browser-bluetooth' ? t('acctSourceDesktopBrowser') : watchSync.status.lastImportSource === 'auto' ? t('acctSourceAutomatic') : ''}
                  </Text>
                )}
              </View>
            </View>
            {syncIsStale && (
              <Text style={[styles.listItem, { color: '#ffb74d', fontSize: 12.5, marginTop: 4, fontWeight: '600' }]}>
                {t('acctSyncGapWarning')}
              </Text>
            )}
            {/* 2026-12-17: clarifies the real behavior -- syncing is
                automatic (every 5 minutes while the app is open, plus
                on reopening/foregrounding the app -- see
                WatchSyncContext.tsx), Sync Now is a manual override to
                do it early, not the only way it ever happens. */}
            <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12, marginTop: 2 }]}>
              {t('acctAutoSyncDesc')}
            </Text>
            <View style={styles.deviceActions}>
              <Pressable
                style={[styles.syncNowButton, { backgroundColor: colors.accent }]}
                onPress={watchSync.syncPairedDevice}
              >
                <Text style={styles.syncNowButtonText}>{t('acctSyncNow')}</Text>
              </Pressable>
              <Pressable
                style={[styles.forgetDeviceButton, { borderColor: colors.cardBorder }]}
                onPress={handleForgetDevice}
              >
                <Text style={[styles.forgetDeviceButtonText, { color: colors.textSecondary }]}>{t('acctForgetDevice')}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.listItem, { color: colors.textSecondary }]}>
              {t('acctPairDeviceDesc')}
            </Text>
            <Pressable
              style={[styles.pairSyncButton, { backgroundColor: colors.accent }]}
              onPress={handleOpenDevicePicker}
            >
              <Bluetooth size={18} color="#06161d" />
              <Text style={styles.pairSyncButtonText}>{t('acctPairAndSync')}</Text>
            </Pressable>
          </>
        )}

        {!!watchSync.syncError && <Text style={[styles.errorText, { marginTop: 6 }]}>{watchSync.syncError}</Text>}

        {watchSync.syncLog.length > 0 && (
          <>
            <Pressable style={styles.syncLogToggle} onPress={() => setShowSyncLog((v) => !v)}>
              {showSyncLog ? <ChevronUp size={14} color={colors.textSecondary} /> : <ChevronDown size={14} color={colors.textSecondary} />}
              <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12.5 }]}>
                {showSyncLog ? t('acctHideSyncDetails') : t('acctShowSyncDetails')}
              </Text>
            </Pressable>
            {showSyncLog && (
              <View style={styles.syncLogBox}>
                {watchSync.syncLog.map((line, i) => (
                  <Text key={i} style={styles.syncLogLine}>{line}</Text>
                ))}
              </View>
            )}
          </>
        )}
      </View>

      <Modal
        visible={showDevicePicker}
        transparent
        animationType="slide"
        onRequestClose={() => { watchSync.stopScan(); setShowDevicePicker(false); }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder, maxHeight: '70%' }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('acctConnectYourWatch')}</Text>
            {/* 2026-12-24, Darren: "there's no reason we need to be
                presenting any device other than the device approved
                for Bluetooth... it either sees the device it's
                supposed to see... and pairs to it, with the system
                allowing the user to manually tap it as a manual
                fallback." Default view is now just "searching" (no
                raw list) until either a real match is confirmed, or
                the person explicitly asks to see everything nearby
                as a fallback -- not a wall of 70 unrelated devices
                by default. */}
            {!watchSync.autoDetectedDeviceId && !showAllDevices && (
              <>
                <Text style={[styles.listItem, { color: colors.textSecondary, marginTop: 4 }]}>
                  {watchSync.scanning ? t('acctWatchSearchingHint') : t('acctWatchNotFoundAutoHint')}
                </Text>
                <View style={{ alignItems: 'center', paddingVertical: Spacing.four }}>
                  {watchSync.scanning ? (
                    <ActivityIndicator color={colors.accent} size="large" />
                  ) : (
                    <Bluetooth size={32} color={colors.textSecondary} />
                  )}
                </View>
                {/* 2026-12-24, Darren: confirmed the real cause is the
                    watch already showing "Connected" in iOS's own
                    Bluetooth menu -- a connection we tried releasing
                    ourselves (see WatchSyncContext's startScan) but
                    couldn't, which is real confirmation it's genuinely
                    held outside what this app can touch, not something
                    worth retrying. Surfaced here, once the scan has
                    actually finished empty-handed, rather than only
                    after a failed manual search too. */}
                {!watchSync.scanning && (
                  <>
                    <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 12.5, opacity: 0.85, marginTop: -4, marginBottom: Spacing.two }]}>
                      {t('acctWatchNotFoundSettingsHint')}
                    </Text>
                    {/* 2026-12-24, Darren: "if they go and forget the
                        device natively and they come back to Matilda,
                        the screen they are already on has a Try Again
                        button" -- a real retry right here, since
                        forgetting the bond doesn't make the watch
                        resume advertising instantly; it's worth a
                        second attempt without backing out via Cancel
                        and reopening the whole picker. */}
                    <Pressable
                      style={[styles.pairSyncButton, { backgroundColor: colors.accent, marginTop: 0 }]}
                      onPress={() => watchSync.startScan()}
                    >
                      <RotateCcw size={18} color="#06161d" />
                      <Text style={styles.pairSyncButtonText}>{t('acctTryAgainButton')}</Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  onPress={() => {
                    setShowAllDevices(true);
                    // If the first automatic scan already timed out
                    // before this was tapped, start a fresh one so the
                    // revealed list is live/current, not a stale
                    // snapshot of whatever happened to be found before.
                    if (!watchSync.scanning) watchSync.startScan();
                  }}
                  style={{ marginTop: Spacing.two }}
                >
                  <Text style={[styles.listItem, { color: colors.accent, textAlign: 'center', fontWeight: '600' }]}>
                    {t('acctShowAllDevicesLink')}
                  </Text>
                </Pressable>
              </>
            )}
            {/* 2026-12-23, Darren: "I want the system to pair to the
                watch automatically." A phone can't silently connect
                with zero confirmation (no way to know which of many
                nearby BLE devices is actually the person's), but once
                a candidate's Bluetooth service signature CONFIRMS a
                real match -- not a name guess -- this skips straight
                to a one-tap confirm instead of making them find and
                recognize it in a list. */}
            {watchSync.autoDetectedDeviceId && (
              <View style={[styles.watchFoundCard, { backgroundColor: `${colors.accent}18`, borderColor: colors.accent }]}>
                <CheckCircle2 size={22} color={colors.accent} />
                <Text style={[styles.pickerTitle, { color: colors.text, fontSize: 15, marginTop: 6 }]}>{t('acctWatchFoundTitle')}</Text>
                {/* 2026-12-24, Darren: "Pair it should probably be on
                    the right, since the iOS pop-up for pairing
                    Bluetooth is a right-sided button when cancel is on
                    the left... the user's thumb is still in the same
                    place" -- matching that convention here (dismiss
                    left, confirm right) instead of fighting the muscle
                    memory iOS's own pairing prompt already trained. */}
                <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two }}>
                  <Pressable
                    style={[styles.devicePickerCancel, { flex: 1, marginTop: 0, borderColor: colors.cardBorder }]}
                    onPress={() => watchSync.dismissAutoDetected()}
                  >
                    <Text style={[styles.devicePickerCancelText, { color: colors.textSecondary }]} numberOfLines={1}>{t('acctWatchFoundNotMine')}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.pairSyncButton, { flex: 1, backgroundColor: colors.accent, marginTop: 0 }]}
                    onPress={() => handlePickDevice(watchSync.autoDetectedDeviceId!)}
                  >
                    <Text style={styles.pairSyncButtonText} numberOfLines={1}>{t('acctWatchFoundConfirm')}</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {/* Manual fallback -- only rendered once explicitly asked
                for, same raw list as before. */}
            {showAllDevices && !watchSync.autoDetectedDeviceId && (
              <>
                <Text style={[styles.listItem, { color: colors.textSecondary, marginTop: 4 }]}>
                  {t('acctWatchPickHint')}
                </Text>
                {watchSync.scanning && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: Spacing.two }}>
                    <ActivityIndicator color={colors.accent} />
                    <Text style={[styles.listItem, { color: colors.textSecondary }]}>{t('acctScanningEllipsis')}</Text>
                  </View>
                )}
                <View style={{ flexDirection: 'row', marginTop: Spacing.two }}>
                  <ScrollView
                    style={{ flex: 1, maxHeight: 280 }}
                    showsVerticalScrollIndicator={false}
                    onLayout={(e) => setPickerViewHeight(e.nativeEvent.layout.height)}
                    onContentSizeChange={(_w, h) => setPickerContentHeight(h)}
                    onScroll={(e) => setPickerScrollY(e.nativeEvent.contentOffset.y)}
                    scrollEventThrottle={32}
                  >
                    {watchSync.foundDevices.length === 0 && !watchSync.scanning && (
                      <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('acctNoDevicesFound')}</Text>
                    )}
                    {/* 2026-12-17, Darren: "there are still plenty of unknown
                        devices all over the place in a huge Bluetooth list."
                        Named/confirmed devices (a resolved real name, or the
                        "Smartwatch (your watch)" confirmation) are grouped
                        ahead of every still-unresolved "Unknown device" --
                        a device can only ever move from one group to the
                        other ONCE, when its name actually resolves, so this
                        never causes the live-reordering problem the RSSI
                        sort used to (that changed every tick; this changes
                        at most once per device, ever). */}
                    {[...watchSync.foundDevices]
                      .sort((a, b) => {
                        const aUnknown = a.name === 'Unknown device' ? 1 : 0;
                        const bUnknown = b.name === 'Unknown device' ? 1 : 0;
                        return aUnknown - bUnknown;
                      })
                      .map((d) => (
                        <Pressable key={d.id} style={styles.devicePickerRow} onPress={() => handlePickDevice(d.id)}>
                          <Bluetooth size={16} color={colors.accent} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.infoValue, { color: colors.text }]}>{d.name}</Text>
                            {d.rssi != null && (
                              <Text style={[styles.listItem, { color: colors.textSecondary, fontSize: 11 }]}>{t('acctSignalDbm', { rssi: String(d.rssi) })}</Text>
                            )}
                          </View>
                        </Pressable>
                      ))}
                  </ScrollView>
                  {/* Hand-drawn, always-visible track + thumb -- iOS's
                      native scroll indicator has no "stay visible, never
                      fade" mode, and repeatedly flashing it (the previous
                      approach) was exactly what read as annoying flicker.
                      This one just sits there: thumb height shrinks as
                      more devices are found (a taller content height), no
                      flashing or fading logic at all. */}
                  {pickerContentHeight > pickerViewHeight && pickerViewHeight > 0 && (
                    <View style={{ width: 4, marginLeft: 6, height: pickerViewHeight, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)' }}>
                      <View
                        style={{
                          position: 'absolute',
                          width: 4,
                          borderRadius: 2,
                          backgroundColor: colors.textSecondary,
                          height: Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24),
                          top: Math.min(
                            Math.max((pickerScrollY / (pickerContentHeight - pickerViewHeight)) * (pickerViewHeight - Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24)), 0),
                            pickerViewHeight - Math.max((pickerViewHeight / pickerContentHeight) * pickerViewHeight, 24),
                          ),
                        }}
                      />
                    </View>
                  )}
                </View>
              </>
            )}
            <Pressable
              style={[styles.devicePickerCancel, { borderColor: colors.cardBorder }]}
              onPress={() => { watchSync.stopScan(); setShowDevicePicker(false); }}
            >
              <Text style={[styles.devicePickerCancelText, { color: colors.text }]}>{t('commonCancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Matches settings-screen.tsx's own sectionTitle (15px) rather than
  // account-screen.tsx's (16px) -- this section now sits among Settings'
  // other section headings, not Account's, and should read consistently
  // with its new neighbors.
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  card: { ...CardShadow, borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two, marginBottom: Spacing.two },
  listItem: { fontSize: 13.5, lineHeight: 20 },
  infoValue: { fontSize: 13.5, fontWeight: '600' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  errorText: { color: '#f44336', fontSize: 12.5 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.four },
  modalCard: { ...CardShadow, borderRadius: 16, borderWidth: 1.5, padding: Spacing.four, gap: 2 },
  pickerTitle: { fontSize: 16, fontWeight: '700' },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  deviceActions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  // 2026-12-17, Darren: "the Sync Now button and Forget Device next to
  // it do not look graphically good... the same issue of uniformity to
  // the other buttons." Matches two-factor-section.tsx's actionButton
  // radius/padding/weight exactly.
  syncNowButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 13 },
  syncNowButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
  forgetDeviceButton: { flex: 1, borderRadius: 10, borderWidth: 1.5, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  forgetDeviceButtonText: { fontSize: 14, fontWeight: '700' },
  syncLogToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.two },
  syncLogBox: { marginTop: 6, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.25)', padding: Spacing.two, gap: 2 },
  syncLogLine: { fontSize: 10.5, color: '#9fb6c7', fontFamily: 'Courier' },
  devicePickerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  watchFoundCard: { borderRadius: 12, borderWidth: 1.5, padding: Spacing.three, alignItems: 'center', marginTop: Spacing.two },
  // 2026-12-17, Darren: "the cancel button at the bottom of Bluetooth
  // needs to be a little bit more pronounced." This is the ONLY control
  // at the bottom of the fallback list -- needs to actually look like a
  // button on its own, not plain text.
  devicePickerCancel: { marginTop: Spacing.two, borderRadius: 10, borderWidth: 1.5, paddingVertical: 12, alignItems: 'center' },
  devicePickerCancelText: { fontSize: 14, fontWeight: '700' },
  // Matches two-factor-section.tsx's actionButton/actionButtonText
  // exactly (2026-12-17) -- same radius, same full-width stretch, same
  // padding/icon/text sizing.
  pairSyncButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingVertical: 13, marginTop: 6 },
  pairSyncButtonText: { color: '#06161d', fontSize: 14, fontWeight: '700' },
});
