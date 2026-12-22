import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Keyframe,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle } from 'react-native-svg';

import { useAuth } from '@/context/AuthContext';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Found 2026-12-15 (graphics pass): this is leftover from the original
// Expo tab-template scaffold, carrying the generic Expo "E" logo and
// its default blue (#208AEF/#3C9FFE/#0274DF) -- and it was NOT dead
// code like the rest of that template's files (explore.tsx, etc.).
// _layout.tsx mounts AnimatedSplashOverlay unconditionally, so this
// was rendering a plain blue Expo-branded splash over the ENTIRE
// screen on every single cold start, before any real MATILDA UI
// (or even the login screen) ever appears -- about as high-visibility
// a branding miss as this app has. Fixed to use the real logo and
// MATILDA's navy background, matching app.json's native splash config
// (also corrected the same pass, see that file's own splash.image /
// backgroundColor) so there's no color flash between the native splash
// handing off to this JS-driven one.
//
// 2026-12-22, Darren, first pass: the logo here was still tiny (76px,
// matched to app.json's native splash imageWidth so the handoff didn't
// visibly jump) and he asked for a bigger logo plus "a single glow
// pulse, similarly to... matildawellness.com" on this screen
// specifically -- not the native one, which is a static image and
// can't animate at all (that's the whole reason this JS overlay exists
// in the first place, per the comment above). He pointed at a specific
// element on that site (the heart-pulse badge just below the fold, in
// the "Health Signals" section) rather than the hero logo at the very
// top -- opened it live to check: it's a TIGHT, bright cyan halo
// hugging the badge's own circular edge, not a big diffuse cloud, so
// GLOW_SIZE here is sized close to the logo (not a huge multiple of
// it) to match that. The glow reuses logo-glow.png, which turned out
// to still be the stock Expo-template asset in Expo's own default
// blue, never recolored for MATILDA -- recolored to the brand teal
// (#00bcd4, alpha channel/falloff shape kept identical, only the RGB
// swapped) before using it here. app.json's own native splash
// imageWidth was bumped to match LOGO_SIZE in the same pass, so the
// static native splash and this animated one hand off at the same
// size with no visible jump -- see that file's own plugin config.
//
// Second pass, same day, live feedback: the whole thing only ever
// played ONCE per app process (this component's own `visible` state
// permanently flips to false after its first run and never resets),
// and even that one run was cut off almost immediately -- the exit
// animation started the instant `onLayout` + `hideAsync()` resolved,
// which happens within milliseconds, well before the entrance pulse
// had any real time to play. Darren asked for something much more
// deliberate: the glow pulse, then a 360-degree teal ring sweeping
// clockwise from 12 o'clock back to 12 o'clock around the logo, then
// a "fly through the logo" zoom+fade into the real app -- AND for the
// whole sequence to replay every time someone actually logs in, not
// just once at cold start (he noticed logging out and back in skipped
// straight to a bare spinner).
//
// Rebuilt as two parts:
// - `AnimatedSplashOverlay` just watches AuthContext and decides WHEN
//   to (re)play the sequence: once immediately on mount (cold start),
//   and again every time `isAuthenticated` transitions false -> true
//   after that (a real login following a logout). `key={sequenceId}`
//   forces a full remount of `SplashSequence` on each replay, which is
//   what resets every shared value/phase back to its starting state --
//   far simpler than trying to manually rewind an in-flight animation.
// - `SplashSequence` is the actual four-phase choreography (intro ->
//   ring -> zoom, or intro -> fade if we're only heading to the Login
//   screen, not into the app -- no reason to run the full ceremony for
//   that). Driven by plain `useSharedValue`/`withTiming` rather than
//   the `entering`-prop Keyframe approach the first pass used, since
//   that approach has no clean way to chain a multi-phase sequence
//   whose later phases depend on a value (whether we're headed into
//   the app) that isn't known yet when the component first mounts.
//   Every phase transition is driven by an actual animation-completion
//   callback (`withTiming`'s own `finished` callback), never a fixed
//   setTimeout guessing at duration, so it can't drift out of sync.
// One real race handled deliberately: the auth check (a SecureStore
// read) and the intro animation's own fixed duration can finish in
// either order. `readyRef`/`introDoneRef` track both outcomes so the
// sequence advances correctly whichever one lands first, instead of
// assuming the auth check is always faster (or always slower).
//
// Third pass, same day, live feedback: "everything is happening too
// quickly... the zoom isn't completely dead centered... slow down the
// animations... build a little bit of a sense of anticipation." Ring
// and zoom durations were roughly doubled (RING_DURATION 1200->2600,
// ZOOM_DURATION 550->1100), plus a new RING_HOLD_DURATION pause once the
// ring closes and before the zoom begins -- a deliberate beat, not just
// slower motion, is what actually reads as anticipation. The off-center
// zoom was real, not a transform-math bug: `matilda-logo.png`'s visible
// badge sat ~4-5px right of its own 256x256 canvas's true center
// (measured via an alpha-threshold bounding box, filtering out faint
// antialiasing fringe that made a naive getbbox() reading noisy/
// unstable across resaves) -- the zoom's scale transform correctly
// origins at the GROUP's geometric center (shared by the glow/ring/logo,
// all independently centered within it), so a logo whose own visible
// content wasn't centered within ITS OWN canvas would zoom around a
// point visibly offset from the badge -- exactly "zooming slightly to
// the left of center." Fixed at the asset, not the animation: recropped
// and recentered the logo's visible content to within +/-0.5px of its
// canvas's true center, then re-synced the same corrected file to
// `assets/images/splash-icon.png` (the native splash asset), which had
// been a literal copy of the old, off-center version.

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600; // only the dead-code AnimatedIcon below still uses this
const LOGO_SIZE = 180;
const GLOW_SIZE = 250;
const RING_SIZE = 300;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const INTRO_DURATION = 900;
const RING_DURATION = 2600; // 2026-12-22, Darren: "too fast... build a sense of anticipation" -- more than doubled
const RING_HOLD_DURATION = 350; // a deliberate beat once the ring completes, before the zoom starts
const ZOOM_DURATION = 1100; // doubled -- was a near-instant blink before
const SIMPLE_FADE_DURATION = 600;

type SplashPhase = 'intro' | 'ring' | 'zoom' | 'fade';

function SplashSequence({
  ready,
  headingIntoApp,
  onFirstLayout,
  onDone,
}: {
  ready: boolean;
  headingIntoApp: boolean;
  onFirstLayout: () => void;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<SplashPhase>('intro');
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const headingRef = useRef(headingIntoApp);
  headingRef.current = headingIntoApp;
  const introDoneRef = useRef(false);

  const logoScale = useSharedValue(0.8);
  const logoOpacity = useSharedValue(0);
  const glowScale = useSharedValue(0.6);
  const glowOpacity = useSharedValue(0);
  const ringOpacity = useSharedValue(0);
  const ringProgress = useSharedValue(0);
  const zoomScale = useSharedValue(1);
  const groupOpacity = useSharedValue(1);

  // Runs exactly once per mount (and this component remounts fresh on
  // every replay via the parent's `key` prop, so "once per mount" is
  // exactly "once per play-through"). `advancePastIntro` only ever
  // reads the refs above, never the props directly, so it stays
  // correct however stale the closure itself is -- the usual fix for
  // an effect with an empty dependency array needing a value that can
  // change after mount.
  useEffect(() => {
    const advancePastIntro = () => {
      if (readyRef.current) {
        setPhase(headingRef.current ? 'ring' : 'fade');
      } else {
        introDoneRef.current = true;
      }
    };

    logoOpacity.value = withTiming(1, { duration: INTRO_DURATION, easing: Easing.out(Easing.quad) });
    logoScale.value = withTiming(1, { duration: INTRO_DURATION, easing: Easing.elastic(0.7) });
    glowScale.value = withTiming(1.1, { duration: INTRO_DURATION * 0.55, easing: Easing.out(Easing.quad) });
    glowOpacity.value = withTiming(0.95, { duration: INTRO_DURATION * 0.55, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) {
        glowScale.value = withTiming(1, { duration: INTRO_DURATION * 0.45, easing: Easing.out(Easing.quad) });
        glowOpacity.value = withTiming(0.6, { duration: INTRO_DURATION * 0.45, easing: Easing.out(Easing.quad) }, (settled) => {
          if (settled) {
            scheduleOnRN(advancePastIntro);
          }
        });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the auth check (ready) resolves AFTER the intro's own fixed
  // duration already finished (introDoneRef), pick the sequence back
  // up the moment it does -- this is the "auth is slower" half of the
  // race described above; the "auth is faster" half is already handled
  // inside advancePastIntro itself.
  useEffect(() => {
    if (phase === 'intro' && ready && introDoneRef.current) {
      introDoneRef.current = false;
      setPhase(headingIntoApp ? 'ring' : 'fade');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    // A plain, pre-existing JS-thread function reference, not an inline
    // closure created at the call site -- scheduleOnRN requires the
    // former (the exact same reason `advancePastIntro` above is defined
    // this way rather than inlined). A fresh `() => {...}` passed
    // directly into scheduleOnRN throws "Locally defined function passed
    // to scheduleOnRN" at runtime.
    const advanceToZoomAfterHold = () => {
      setTimeout(() => setPhase('zoom'), RING_HOLD_DURATION);
    };

    if (phase === 'ring') {
      ringOpacity.value = withTiming(1, { duration: 150 });
      ringProgress.value = withTiming(1, { duration: RING_DURATION, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) {
          // A deliberate pause with the ring fully closed before the zoom
          // starts -- the "anticipation" beat Darren asked for, rather
          // than cutting straight into the zoom the instant the ring
          // finishes.
          scheduleOnRN(advanceToZoomAfterHold);
        }
      });
    } else if (phase === 'zoom') {
      zoomScale.value = withTiming(7, { duration: ZOOM_DURATION, easing: Easing.in(Easing.cubic) });
      groupOpacity.value = withTiming(0, { duration: ZOOM_DURATION, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) {
          scheduleOnRN(onDone);
        }
      });
    } else if (phase === 'fade') {
      groupOpacity.value = withTiming(0, { duration: SIMPLE_FADE_DURATION, easing: Easing.out(Easing.quad) }, (finished) => {
        if (finished) {
          scheduleOnRN(onDone);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const groupStyle = useAnimatedStyle(() => ({
    opacity: groupOpacity.value,
    transform: [{ scale: zoomScale.value }],
  }));
  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
    transform: [{ scale: glowScale.value }],
  }));
  const ringContainerStyle = useAnimatedStyle(() => ({ opacity: ringOpacity.value }));
  const ringAnimatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_CIRCUMFERENCE * (1 - ringProgress.value),
  }));

  return (
    <View onLayout={onFirstLayout} style={styles.splashOverlay}>
      <Animated.View style={[styles.splashLogoWrap, groupStyle]}>
        <Animated.View style={[styles.splashGlow, glowStyle]}>
          <Image style={styles.splashGlowImage} source={require('@/assets/images/logo-glow.png')} />
        </Animated.View>
        {/* rotation={-90} moves the stroke's start point from SVG's
            default 3 o'clock to 12 o'clock; strokeDashoffset counting
            down from the full circumference to 0 then sweeps it
            clockwise from there. */}
        <Animated.View style={[styles.splashRing, ringContainerStyle]}>
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <AnimatedCircle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke="#00bcd4"
              strokeWidth={RING_STROKE}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              animatedProps={ringAnimatedProps}
              rotation={-90}
              originX={RING_SIZE / 2}
              originY={RING_SIZE / 2}
            />
          </Svg>
        </Animated.View>
        <Animated.View style={logoStyle}>
          <Image style={styles.splashImage} source={require('../assets/matilda-logo.png')} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export function AnimatedSplashOverlay() {
  const { isAuthenticated, isLoading } = useAuth();
  const [visible, setVisible] = useState(true);
  const [sequenceId, setSequenceId] = useState(0);
  const prevAuthRef = useRef<boolean | null>(null);
  const nativeSplashHiddenRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    const prev = prevAuthRef.current;
    prevAuthRef.current = isAuthenticated;
    if (prev === null) return; // first resolution -- the sequence already mounted and running handles this on its own
    if (!prev && isAuthenticated) {
      // A fresh login after being logged out: bring the overlay back
      // and bump the key so SplashSequence remounts clean and replays
      // the whole thing, same as a cold start into the app.
      setVisible(true);
      setSequenceId((n) => n + 1);
    }
  }, [isAuthenticated, isLoading]);

  if (!visible) return null;

  return (
    <SplashSequence
      key={sequenceId}
      ready={!isLoading}
      headingIntoApp={isAuthenticated}
      onFirstLayout={() => {
        if (!nativeSplashHiddenRef.current) {
          nativeSplashHiddenRef.current = true;
          SplashScreen.hideAsync();
        }
      }}
      onDone={() => setVisible(false)}
    />
  );
}

const keyframe = new Keyframe({
  0: {
    transform: [{ scale: INITIAL_SCALE_FACTOR }],
  },
  100: {
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const logoKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
  },
  40: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
    easing: Easing.elastic(0.7),
  },
  100: {
    opacity: 1,
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const glowKeyframe = new Keyframe({
  0: {
    transform: [{ rotateZ: '0deg' }],
  },
  100: {
    transform: [{ rotateZ: '7200deg' }],
  },
});

export function AnimatedIcon() {
  return (
    <View style={styles.iconContainer}>
      <Animated.View entering={glowKeyframe.duration(60 * 1000 * 4)} style={styles.glow}>
        <Image style={styles.glow} source={require('@/assets/images/logo-glow.png')} />
      </Animated.View>

      <Animated.View entering={keyframe.duration(DURATION)} style={styles.background} />
      <Animated.View style={styles.imageContainer} entering={logoKeyframe.duration(DURATION)}>
        <Image style={styles.image} source={require('../assets/matilda-logo.png')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Fixed to the largest of the three (the ring) so all of them can be
  // centered via plain flex alignment / explicit offsets, with the ring
  // and glow laid absolutely inside it -- sidesteps RN's lack of a
  // one-line "center several differently-sized siblings on top of each
  // other" primitive.
  splashLogoWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  splashGlow: {
    position: 'absolute',
    top: (RING_SIZE - GLOW_SIZE) / 2,
    left: (RING_SIZE - GLOW_SIZE) / 2,
    width: GLOW_SIZE,
    height: GLOW_SIZE,
  },
  splashGlowImage: {
    width: GLOW_SIZE,
    height: GLOW_SIZE,
  },
  splashImage: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  imageContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  glow: {
    width: 201,
    height: 201,
    position: 'absolute',
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 128,
    height: 128,
    zIndex: 100,
  },
  // matilda-logo.png is square (256x256) -- the old expo-logo.png this
  // replaced was 228x213, hence the previous non-square 76x71 sizing.
  image: {
    width: 76,
    height: 76,
  },
  background: {
    borderRadius: 40,
    experimental_backgroundImage: `linear-gradient(180deg, #00bcd4, #0097a7)`,
    width: 128,
    height: 128,
    position: 'absolute',
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0d1b2a',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
