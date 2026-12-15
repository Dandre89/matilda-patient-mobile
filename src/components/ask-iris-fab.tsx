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
//
// Draggable, 2026-12-15 (Darren's explicit request): built with React
// Native's built-in PanResponder + Animated, not a new gesture library
// -- react-native-gesture-handler would be the more modern choice but
// is itself a native module, meaning another EAS dev-client build just
// for drag behavior; PanResponder ships in core RN and needs nothing
// new installed or rebuilt. Position is persisted via the same
// SecureStore module already linked for auth tokens (not sensitive
// data, just reused rather than adding a storage dependency for one
// {x,y} pair), read once on mount and written once per drag release
// -- not on every frame, which would hammer the keychain/keystore for
// no benefit since nothing reads it until the next app launch anyway.

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, PanResponder, StyleSheet, Dimensions } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/theme';
import { useColorScheme } from 'react-native';

const FAB_SIZE = 58;
const MARGIN = 20;
const DRAG_THRESHOLD = 4; // px of movement before a touch counts as a drag, not a tap
const POSITION_KEY = 'matilda_iris_fab_position';

interface Props {
  visible: boolean;
  onPress: () => void;
}

export default function AskIrisFab({ visible, onPress }: Props) {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
  const defaultX = screenWidth - FAB_SIZE - MARGIN;
  const defaultY = screenHeight - FAB_SIZE - insets.bottom - MARGIN;

  const pan = useRef(new Animated.ValueXY({ x: defaultX, y: defaultY })).current;
  const draggedRef = useRef(false);
  const [loaded, setLoaded] = useState(false);

  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

  useEffect(() => {
    SecureStore.getItemAsync(POSITION_KEY)
      .then((stored) => {
        if (!stored) return;
        const parsed = JSON.parse(stored);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          pan.setValue({
            x: clamp(parsed.x, 0, screenWidth - FAB_SIZE),
            y: clamp(parsed.y, 0, screenHeight - FAB_SIZE),
          });
        }
      })
      .catch(() => {
        // No saved position, or storage unavailable -- the default
        // bottom-right spot stands, same as a fresh install.
      })
      .finally(() => setLoaded(true));
    // Only ever runs once -- re-reading on every prop change would
    // overwrite an in-progress drag with the last-saved position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        draggedRef.current = false;
        pan.extractOffset();
      },
      onPanResponderMove: (event, gesture) => {
        if (Math.abs(gesture.dx) > DRAG_THRESHOLD || Math.abs(gesture.dy) > DRAG_THRESHOLD) {
          draggedRef.current = true;
        }
        Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false })(event, gesture);
      },
      onPanResponderRelease: () => {
        pan.flattenOffset();
        if (!draggedRef.current) {
          onPress();
          return;
        }
        // Read the settled value via the public stopAnimation callback
        // (not the private _value field) so the clamp-and-persist step
        // below works with real coordinates, not an Animated node.
        pan.x.stopAnimation((currentX) => {
          pan.y.stopAnimation((currentY) => {
            const clampedX = clamp(currentX, 0, screenWidth - FAB_SIZE);
            const clampedY = clamp(currentY, 0, screenHeight - FAB_SIZE);
            Animated.spring(pan, { toValue: { x: clampedX, y: clampedY }, useNativeDriver: false, friction: 7 }).start();
            SecureStore.setItemAsync(POSITION_KEY, JSON.stringify({ x: clampedX, y: clampedY })).catch(() => {
              // Best-effort -- a failed save just means it resets to the
              // default spot next launch, not a reason to block the drag.
            });
          });
        });
      },
    }),
  ).current;

  if (!visible || !loaded) return null;

  return (
    <Animated.View
      style={[styles.fab, { backgroundColor: colors.accent, transform: pan.getTranslateTransform() }]}
      {...panResponder.panHandlers}
    >
      <Image source={require('../assets/iris-icon.png')} style={styles.icon} resizeMode="cover" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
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
