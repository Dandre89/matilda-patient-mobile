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
//
// Edge-snap + bounce, 2026-12-15 (Darren's explicit request, referencing
// Expo Dev Client's own floating bubble as the model to match): on
// release, X always magnetizes to whichever screen edge the button's
// center is closer to (Y stays put, just screen-clamped) via a
// low-friction/high-tension Animated.spring, which overshoots and
// settles rather than easing straight in.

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
            // Magnetize to whichever edge the button's center is closer
            // to, 2026-12-15 (Darren: "common practice for it to
            // magnetize towards the far left or right edge, whichever it
            // leans more towards from the center line when it's
            // released... I noticed the native settings cog inside the
            // development app has that functionality to it" -- i.e. the
            // same edge-snap behavior as Expo Dev Client's own floating
            // dev-menu bubble). Only X snaps; Y stays wherever it was
            // released (clamped to the screen), same as that reference.
            const clampedYRaw = clamp(currentY, 0, screenHeight - FAB_SIZE);
            const centerX = currentX + FAB_SIZE / 2;
            const snappedX = centerX < screenWidth / 2 ? MARGIN : screenWidth - FAB_SIZE - MARGIN;
            Animated.spring(pan, {
              toValue: { x: snappedX, y: clampedYRaw },
              useNativeDriver: false,
              // Bouncier than a plain settle: lower friction + higher
              // tension overshoots past the resting edge and springs
              // back, instead of easing straight in -- the "little bit
              // of a bounce" Darren asked for.
              friction: 5,
              tension: 60,
            }).start();
            SecureStore.setItemAsync(POSITION_KEY, JSON.stringify({ x: snappedX, y: clampedYRaw })).catch(() => {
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
    // Teal glow, 2026-12-16 (Darren: "implement the glow effect with
    // the very subtle teal glow we had all over the patient app"). Kept
    // the directional offset (not a flat zero-offset halo like
    // theme.ts's TealGlow) so this still reads as floating above the
    // page, which matters for a draggable button -- just recolored from
    // plain black to the brand teal and widened slightly so the glow is
    // actually visible against the dark background. Android's
    // `elevation` can't take a color (a platform limitation, not an
    // oversight -- see TealGlow's own comment in theme.ts), so it keeps
    // its default shadow there.
    shadowColor: '#00bcd4',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.55,
    shadowRadius: 12,
    elevation: 8,
  },
  icon: { width: '100%', height: '100%' },
});
