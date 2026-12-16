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
// Deliberately NOT a silent find/replace of every Pressable in the app
// in one pass -- that's 100+ call sites across every screen, each with
// its own style array/children shape, too large and too risky to sweep
// blindly in one go. Applied to the highest-traffic surfaces first
// (MatildaDrawer's nav items, Dashboard's Quick Log/Quick Actions,
// Daily Progress's checklist rows) as the first wave; swap in more call
// sites screen by screen in future passes the same way.
//
// FIXED 2026-12-16, same day (Darren's live screenshot: Activity Log's
// Add/Correct Total toggle rendered as a tiny teal circle overlapping
// the "Correct Total" text instead of two even halves -- "massive
// graphic miss"). Real, structural bug, not a one-off styling mistake:
// the caller's `style` (which, for a flex:1 button inside a row, is
// what makes it actually fill its half of that row) was previously
// applied ONLY to the inner Animated.View, while the outer Pressable
// itself got no style at all. flex:1 only works relative to an
// element's own PARENT -- with an unstyled (shrink-to-fit) Pressable
// sitting between the row and the styled Animated.View, that flex:1
// had no real flex container to size against, so the button collapsed
// to its own content size (a tiny circle) instead of filling its half
// of the row. This affected every AnimatedPressable call site built
// with a flex/width-filling style, not just this one -- the toggle
// buttons, the category/intensity chips -- not just a cosmetic miss on
// one screen, a structural bug in the shared component itself. Fixed
// by applying the caller's style to the outer Pressable (the one that
// actually sits inside the parent flex row) and keeping the animated
// scale transform as a separate, layout-neutral inner wrapper that
// never carries a user-supplied style.
import React, { useRef } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

interface AnimatedPressableProps extends PressableProps {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  scaleTo?: number;
}

export default function AnimatedPressable({ style, scaleTo = 0.96, onPressIn, onPressOut, children, ...rest }: AnimatedPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Pressable
      style={style}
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
        <Animated.View style={{ transform: [{ scale }] }}>
          {typeof children === 'function' ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}
