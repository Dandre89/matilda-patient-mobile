// Global "watch not synced" banner -- Darren, 2026-12-23 (live testing,
// same session as the auto-resync stale-handle fix): "display a small
// message at the top of the app globally that says the watch is not
// synced, and that message goes away when it finds and syncs to the
// watch." Mounted once at the app root (_layout.tsx's Gate(), above
// MatildaDrawer) so it's visible on every screen, not just Account.
//
// Deliberately says nothing at all if no watch has ever been paired --
// nagging someone who's never set one up would be noise, not a useful
// status. Only shows for someone who HAS a paired watch, when it's
// either actively syncing (a reassuring "in progress" state) or hasn't
// synced recently enough to trust the data as current.
import React from 'react';
import { Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Watch } from 'lucide-react-native';
import { Text } from './scaled-text';
import { useAppTheme } from '../context/ThemeContext';
import { Spacing } from '../constants/theme';
import { useWatchSync } from '../context/WatchSyncContext';
import { useTranslation } from '../context/LanguageContext';

export default function WatchSyncBanner() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const { pairedDeviceName, syncing, syncPairedDevice, showSyncBanner } = useWatchSync();

  // showSyncBanner (computed once in WatchSyncContext, STALE_THRESHOLD_MS
  // = 15 min, ~3x the 5-min auto-resync interval so a normal gap between
  // automatic syncs never flashes this) is also what MatildaDrawer reads
  // to drop its own redundant top-safe-area padding -- the two must never
  // disagree about whether this is showing, which is why this reads the
  // shared field rather than recomputing staleness itself.
  if (!showSyncBanner) return null;

  // This sits above MatildaDrawer entirely (mounted as a sibling in
  // _layout.tsx's Gate(), not inside any one screen), so nothing else
  // accounts for the status bar/notch here the way a screen's own
  // SafeAreaView(edges:['bottom']) + the drawer's own header normally
  // split that responsibility -- edges={['top']} is this component's own
  // job to get right, not inherited from anything below it.
  const bg = syncing ? `${colors.accent}22` : `${colors.textSecondary}22`;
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
          <Watch size={14} color={colors.textSecondary} />
        )}
        <Text style={{ fontSize: 12, color: syncing ? colors.accent : colors.textSecondary, flex: 1 }}>
          {syncing
            ? t('watchSyncingNow', { name: pairedDeviceName || t('watchGenericName') })
            : t('watchNotSynced', { name: pairedDeviceName || t('watchGenericName') })}
        </Text>
        {!syncing && (
          <Text style={{ fontSize: 12, color: colors.accent, fontWeight: '600' }}>{t('watchSyncNowLink')}</Text>
        )}
      </Pressable>
    </SafeAreaView>
  );
}
