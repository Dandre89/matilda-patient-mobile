// Floating "Ask Iris" button -- mobile port of the web app's
// AskIrisFab.tsx, mounted once at the app root (in MatildaDrawer.tsx)
// so it stays on screen on every page, matching Darren's explicit
// 2026-11-06 direction on web ("a floating action button at the
// bottom right of every page ... to keep it on screen").
//
// Scoped for v1: tapping it navigates to the full Ask Iris screen,
// rather than web's compact floating chat popup (CoachChatPanel
// rendered inline over the current page). A true compact overlay
// would mean factoring ask-iris-screen.tsx's chat logic into a shared
// component usable both full-screen and in a small floating card --
// real work worth doing deliberately, not as a side effect of "give
// the FAB an icon." Flagged in CLAUDE.md's parity backlog. Hidden
// while already on the Ask Iris screen itself, same as web -- a
// button that navigates to the page you're already looking at has
// nothing useful to do there.

import React from 'react';
import { Pressable, Image, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/theme';
import { useColorScheme } from 'react-native';

interface Props {
  visible: boolean;
  onPress: () => void;
}

export default function AskIrisFab({ visible, onPress }: Props) {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  if (!visible) return null;

  return (
    <Pressable
      style={[styles.fab, { bottom: insets.bottom + 20, backgroundColor: colors.accent }]}
      onPress={onPress}
      hitSlop={10}
    >
      <Image source={require('../assets/iris-icon.png')} style={styles.icon} resizeMode="cover" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  icon: { width: '100%', height: '100%' },
});
