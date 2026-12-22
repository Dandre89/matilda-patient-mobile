import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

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
// 2026-12-22, Darren: the logo here was still tiny (76px, matched to
// app.json's native splash imageWidth so the handoff didn't visibly
// jump) and he asked for a bigger logo plus "a single glow pulse,
// similarly to... matildawellness.com" on this screen specifically --
// not the native one, which is a static image and can't animate at
// all (that's the whole reason this JS overlay exists in the first
// place, per the comment above). He pointed at a specific element on
// that site (the heart-pulse badge just below the fold, in the "Health
// Signals" section) rather than the hero logo at the very top -- opened
// it live to check: it's a TIGHT, bright cyan halo hugging the badge's
// own circular edge, not a big diffuse cloud, so GLOW_SIZE here is
// sized close to the logo (not a huge multiple of it) to match that.
// Bumped the logo to LOGO_SIZE and added a one-shot radial glow
// (glowPulseKeyframe) behind it, both playing exactly once via
// Reanimated's `entering` -- a splash should never loop, unlike the
// website's own always-on glow (which has no animation at all; the
// "single pulse" is this screen's own translation of a static web
// effect into a transient splash moment, not a literal copy of a web
// keyframe -- the real site doesn't have one to copy). The glow reuses
// logo-glow.png, which turned out to still be the stock Expo-template
// asset in Expo's own default blue, never recolored for MATILDA --
// recolored to the brand teal (#00bcd4, alpha channel/falloff shape
// kept identical, only the RGB swapped) before using it here. app.json's
// own native splash imageWidth was bumped to match LOGO_SIZE in the
// same pass, so the static native splash and this animated one hand
// off at the same size with no visible jump -- see that file's own
// plugin config.

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600;
const LOGO_SIZE = 180;
const GLOW_SIZE = 250;
const PULSE_DURATION = 900;

const glowPulseKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 0.6 }],
    opacity: 0,
  },
  50: {
    transform: [{ scale: 1.1 }],
    opacity: 0.95,
    easing: Easing.out(Easing.quad),
  },
  100: {
    transform: [{ scale: 1 }],
    opacity: 0.65,
    easing: Easing.out(Easing.quad),
  },
});

const logoPopKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 0.8 }],
    opacity: 0,
  },
  100: {
    transform: [{ scale: 1 }],
    opacity: 1,
    easing: Easing.elastic(0.7),
  },
});

export function AnimatedSplashOverlay() {
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const splashKeyframe = new Keyframe({
    0: {
      transform: [{ scale: 1 }],
      opacity: 1,
    },
    20: {
      opacity: 1,
    },
    70: {
      opacity: 0,
      easing: Easing.elastic(0.7),
    },
    100: {
      opacity: 0,
      transform: [{ scale: 1 }],
      easing: Easing.elastic(0.7),
    },
  });

  // Glow behind, logo on top, both centered in a fixed-size wrap so the
  // glow (the larger of the two) can be absolutely positioned without
  // throwing off the logo's own flex-centered position.
  const content = (
    <View style={styles.splashLogoWrap}>
      <Animated.View entering={glowPulseKeyframe.duration(PULSE_DURATION)} style={styles.splashGlow}>
        <Image style={styles.splashGlowImage} source={require('../assets/images/logo-glow.png')} />
      </Animated.View>
      <Animated.View entering={logoPopKeyframe.duration(PULSE_DURATION)}>
        <Image style={styles.splashImage} source={require('../assets/matilda-logo.png')} />
      </Animated.View>
    </View>
  );

  return animate ? (
    <Animated.View
      entering={splashKeyframe.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={styles.splashOverlay}>
      {content}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={styles.splashOverlay}>
      {content}
    </View>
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
  // Fixed to the larger of the two (the glow) so it can be centered via
  // plain flex alignment, with the glow laid absolutely inside it --
  // sidesteps RN's lack of a one-line "center two differently-sized
  // siblings on top of each other" primitive.
  splashLogoWrap: {
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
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
