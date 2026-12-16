// A drop-in Pressable replacement that adds real tactile feedback --
// added 2026-12-16 (Darren: "it is slightly too dry... I want more
// fluid animation throughout the app... this is branding and UX 101").
// Audited every Pressable in the app before building this: not one of
// them styled the `pressed` state or used android_ripple, so literally
// every tap in the app -- every button, every card, every nav item --
// gave zero visual feedback that the tap even registered. That's the
// single highest-leverage "feels dry" fix available: a quick
// scale-down-and-back on press, everywhere it's used.
//
// FIXED 2026-12-16, same day (Darren's live screenshot: Activity Log's
// Add/Correct Total toggle rendered as a tiny teal circle overlapping
// the text instead of two even halves). Real bug: the caller's `style`
// -- which, for a flex:1 button inside a row, is what makes it fill
// its half of that row -- was applied only to the INNER Animated.View,
// while the outer Pressable had no style at all. flex:1 only works
// relative to an element's own PARENT, so with an unstyled Pressable
// sitting between the row and the styled inner View, that flex:1 had
// no real container to size against. First attempt at a fix moved the
// WHOLE style to the outer Pressable instead.
//
// FIXED AGAIN 2026-12-16, same day -- that first fix broke a different
// thing (Darren's live report: the drawer's nav items showing the icon
// on one line and the label on the line below, instead of side by
// side). Moving the whole style to ONLY the outer Pressable left the
// inner Animated.View -- the thing that actually wraps the caller's
// children (an icon + a label Text) -- with no layout properties at
// all, so RN's view default (flexDirection: 'column') took over for
// how ITS children are arranged. The outer Pressable's own
// flexDirection: 'row' only ever controlled how its ONE child (the
// Animated.View itself) sits, never how that child's own children lay
// out. (A second, uglier option -- putting the whole style on BOTH
// wrappers -- was tried and rejected: it paints the same background/
// border twice, once on each wrapper, and since only the INNER one
// animates, pressing a button would show the outer, unscaled copy's
// border sitting still behind the inner one shrinking -- a visible
// doubled/ghost outline during every press.)
//
// Real fix: split the caller's style by what each wrapper actually
// needs. Only a narrow set of SIZING properties (flex, width, min/max-
// width, flexGrow/Shrink/Basis) ever needed to reach the outer
// Pressable -- that's the one thing that broke in the very first bug,
// nothing else. Everything else in the caller's style (backgrounds,
// borders, padding, and the FLEX-CONTAINER properties that arrange the
// children -- flexDirection/alignItems/justifyContent/gap) stays on
// the inner Animated.View, exactly where it always worked before any
// of today's fixes -- restoring the original, correct behavior for
// every case except the one that was ever actually broken.
import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

interface AnimatedPressableProps extends PressableProps {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  scaleTo?: number;
}

// The only properties that ever need to reach the outer Pressable --
// how THIS element sizes against its own parent. Everything else
// (paint properties, and the flex-container properties that arrange
// this element's own children) belongs on the inner wrapper only.
const SIZING_KEYS = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'width', 'minWidth', 'maxWidth'] as const;

function extractSizing(flatStyle: ViewStyle | null | undefined): ViewStyle | undefined {
  if (!flatStyle) return undefined;
  const sizing: ViewStyle = {};
  let found = false;
  for (const key of SIZING_KEYS) {
    if (flatStyle[key] !== undefined) {
      (sizing as any)[key] = flatStyle[key];
      found = true;
    }
  }
  return found ? sizing : undefined;
}

export default function AnimatedPressable({ style, scaleTo = 0.96, onPressIn, onPressOut, children, ...rest }: AnimatedPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Pressable
      style={(state) => extractSizing(StyleSheet.flatten(typeof style === 'function' ? style(state) : style))}
      onPressIn={(e) => {
        Animated.timing(scale, { toValue: scaleTo, duration: 90, useNativeDriver: true }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 5, tension: 120 }).start();
        onPressOut?.(e);
      }}
      {...rest}
    >
      {(state) => (
        <Animated.View style={[typeof style === 'function' ? style(state) : style, { transform: [{ scale }] }]}>
          {typeof children === 'function' ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}
