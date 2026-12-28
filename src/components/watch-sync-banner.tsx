// Global watch-status banner -- Darren, 2026-12-23/24 (live testing):
// "display a small message at the top of the app globally that says the
// watch is not synced, and that message goes away when it finds and
// syncs to the watch" + "we need a smaller version of this to stay at
// top of page in the app at all times if the watch is not paired.
// Maybe something slightly more faded so it's not as much of an
// eyesore." Mounted once at the app root (_layout.tsx's Gate(), above
// MatildaDrawer) so it's visible on every screen, not just Account.
//
// Two distinct states, deliberately different in tone:
// - No watch paired at all: a faint, low-key reminder (the "slightly
//   more faded" ask) -- tap to go pair one. Never urgent-looking, since
//   plenty of patients may simply not have a compatible watch.
// - A watch IS paired, but hasn't synced recently (or is actively
//   syncing right now): the original, slightly more present banner.
import React from 'react';
import { Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Watch } from 'lucide-react-native';
import { Text } from './scaled-text';
import { useAppTheme } from '../context/ThemeContext';
import { Spacing } from '../constants/theme';
import { useWatchSync } from '../context/WatchSyncContext';
import { useTranslation } from '../context/LanguageContext';
import { navigationRef } from '../navigation/MatildaDrawer';

export default function WatchSyncBanner() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const { pairedDeviceId, pairedDeviceName, syncing, syncPairedDevice, showSyncBanner } = useWatchSync();

  // This sits above MatildaDrawer entirely (mounted as a sibling in
  // _layout.tsx's Gate(), not inside any one screen), so nothing else
  // accounts for the status bar/notch here the way a screen's own
  // SafeAreaView(edges:['bottom']) + the drawer's own header normally
  // split that responsibility -- edges={['top']} is this component's own
  // job to get right, not inherited from anything below it.

  if (!pairedDeviceId) {
    // 2026-12-24, Darren: "Pair Now button [should be] the equivalent
    // of going to the account page and within My Devices tapping Pair
    // and Sync... one button press." Passing this param is what lets
    // device-sync-section.tsx fire the EXACT same handler as that real
    // button, not just land on the screen and leave the person to tap
    // it themselves. Target screen changed from 'Account' to 'Settings'
    // 2026-12-28 -- My Devices moved there, per Darren's explicit
    // direction (device/sync preference, not account-identity).
    const goToAccount = () => { if (navigationRef.isReady()) navigationRef.navigate('Settings', { autoOpenPicker: true }); };
    return (
      // 2026-12-24, Darren's screenshot: the earlier super-low-alpha tint
      // (textSecondary at ~6% opacity) read as plain black against the
      // dark background -- not faded-teal, just invisible. Using the
      // real MATILDA accent teal at a still-subdued-but-clearly-visible
      // alpha instead, matching the theme rather than disappearing into it.
      <SafeAreaView edges={['top']} style={{ backgroundColor: `${colors.accent}18` }}>
        <Pressable
          onPress={goToAccount}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: Spacing.two,
            paddingVertical: 6,
            paddingHorizontal: Spacing.three,
            borderBottomWidth: 1,
            borderBottomColor: colors.cardBorder,
          }}
        >
          <Watch size={13} color={colors.accent} />
          <Text style={{ fontSize: 12, color: colors.text, opacity: 0.85, flex: 1 }}>
            {t('watchNotPaired')}
          </Text>
          {/* A real button, not plain text -- Darren: "the pair now
              verbiage... is not functional. That should probably be a
              button." Its own Pressable (not just relying on the row's
              tap) so it's an unambiguous, discoverable tap target. */}
          <Pressable
            onPress={goToAccount}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: colors.accent,
              paddingVertical: 3,
              paddingHorizontal: 10,
            }}
          >
            <Text style={{ fontSize: 11, color: colors.accent, fontWeight: '700' }}>
              {t('watchPairLink')}
            </Text>
          </Pressable>
        </Pressable>
      </SafeAreaView>
    );
  }

  // showSyncBanner (computed once in WatchSyncContext, STALE_THRESHOLD_MS
  // = 15 min, ~3x the 5-min auto-resync interval so a normal gap between
  // automatic syncs never flashes this) is also what MatildaDrawer reads
  // to drop its own redundant top-safe-area padding -- the two must never
  // disagree about whether this is showing, which is why this reads the
  // shared field rather than recomputing staleness itself.
  if (!showSyncBanner) return null;

  // 2026-12-24, Darren: "all of this needs to be consistent with the
  // Matilda theme" -- both banner states now use the real accent teal,
  // not a gray/textSecondary tint, just at different strengths (syncing
  // is the more present state, so it's a touch stronger).
  const bg = syncing ? `${colors.accent}22` : `${colors.accent}18`;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: bg }}>
      <Pressable
        onPress={() => { if (!syncing) syncPairedDevice(); }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: Spacing.two,
          paddingVertical: Spacing.one,
          paddingHorizontal: Spacing.three,
          borderBottomWidth: 1,
          borderBottomColor: colors.cardBorder,
        }}
      >
        {syncing ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : (
          <Watch size={14} color={colors.accent} />
        )}
        <Text style={{ fontSize: 12, color: colors.text, opacity: 0.85, flex: 1 }}>
          {syncing
            ? t('watchSyncingNow', { name: pairedDeviceName || t('watchGenericName') })
            : t('watchNotSynced', { name: pairedDeviceName || t('watchGenericName') })}
        </Text>
        {/* A real button, same treatment as "Pair now" below -- not
            just accent-colored text relying on the whole row's tap. */}
        {!syncing && (
          <Pressable
            onPress={syncPairedDevice}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: colors.accent,
              paddingVertical: 3,
              paddingHorizontal: 10,
            }}
          >
            <Text style={{ fontSize: 11, color: colors.accent, fontWeight: '700' }}>{t('watchSyncNowLink')}</Text>
          </Pressable>
        )}
      </Pressable>
    </SafeAreaView>
  );
}
