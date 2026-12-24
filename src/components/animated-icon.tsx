import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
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
//
// Fourth pass, same day, live feedback: "the glow... does not seem to
// be even around the circle... too dim around 7-8 o'clock... doesn't
// pop enough... the heart in the center [should get] brighter too...
// you can directly reference the one we use for inspiration on the
// website." Measured the old `logo-glow.png` texture directly (sampled
// alpha at 15-degree steps around 4 radii) rather than guessing from
// the complaint alone -- confirmed real, consistent directional
// unevenness, dimmest right around 120 degrees in image-angle terms,
// which maps to almost exactly 7 o'clock on a clock face. That's baked
// into the stock Expo bloom texture itself (never a true radial
// gradient to begin with), not something the earlier teal recolor
// (RGB swap only, alpha untouched) could have fixed.
//
// Rather than hand-tune a flawed texture, inspected the actual website
// element live (its real computed styles, not a screenshot guess):
// `.matilda-signal-core` (the heart icon image itself) and a sibling
// `.matilda-signal-core-breathe` span don't use an image-based glow at
// all -- they run a continuous `filter: saturate() brightness()
// drop-shadow() drop-shadow()` CSS animation
// (`matilda-meet-heart-centered-glow`, 3.8s ease-in-out, infinite)
// directly on the icon. A CSS/RN `filter: drop-shadow()` traces the
// filtered element's own alpha shape and blurs it isotropically --
// perfectly even around a circular badge BY CONSTRUCTION, which is
// exactly why the website's version never had this problem, and
// `saturate`/`brightness` are what makes the heart icon ITSELF visibly
// brighten, not just a halo around it. This RN version (0.88, New
// Architecture via Expo SDK 58) supports the same `filter`/`dropShadow`
// style properties natively (confirmed in RN's own type defs, no
// platform restriction noted, unlike the legacy iOS-only shadow* props).
// Ported the real keyframe numbers read straight off the live page
// (0%/50% stops: saturate 1.16->1.24, brightness 1.14->1.3, a tight
// inner drop-shadow 9px->17px blur at increasing alpha, a wider outer
// one 24px->44px blur, alpha 0.42->0.78) rather than inventing values,
// and replaced the old separate glow Image/texture with this filter
// applied to a plain View wrapping the logo (not applied to the
// `expo-image` Image component directly -- that's a separate native
// component whose own style typing may not forward an unrecognized CSS
// property the same way a core RN View definitely does, so the filter
// sits on a plain wrapping View instead, which produces the identical
// visual result since CSS/RN filter composites the whole filtered
// subtree as one layer regardless of what's inside it). `logo-glow.png`
// is left on disk, still used only by the dead-code `AnimatedIcon`
// export below -- not deleted, just no longer referenced from the real
// splash sequence.
//
// Fifth pass, same day, live feedback (screenshot): the filter approach
// above was a real failure, not just subtle -- "there is no glow
// whatsoever... like it's a JPEG," with a visible opaque white square
// around the logo where the background should stay transparent. This RN
// version's `filter` style, when applied to a View, forces that View
// onto an opaque compositing layer instead of a transparent one -- the
// drop-shadow itself may or may not have even been rendering, but the
// opaque backing alone made the whole approach a non-starter regardless.
// Not something to keep chasing blind without native-level access to
// actually debug it.
//
// Reverted to an Image-based glow (the same general shape as before the
// fourth pass), but this time the texture itself is NOT the old,
// unevenly-baked Expo asset or any hand-painted bitmap -- it's generated
// from a pure distance-from-center formula (numpy, not eyeballed),
// verified numerically to be even to within 1 unit of alpha at every
// angle sampled, at four different radii (the exact same check that
// caught the original 7-8 o'clock dimness). `assets/images/
// logo-glow-radial.png` replaces `logo-glow.png` for this component only
// -- the dead-code `AnimatedIcon` export below still points at the old
// file, untouched.
//
// Also tightened per the same message: "the progress ring needs to be
// much closer to the circumference of the circle of the logo." RING_SIZE
// dropped from 300 to 216 (ring path radius ~105.5px vs. the logo's own
// 90px radius -- roughly 15px of clearance total, down from ~75px
// before), with a reintroduced GLOW_SIZE (200) sized to sit snugly
// between the logo and the now-tighter ring rather than the old wide gap.
//
// Sixth pass, same day, live feedback: "there's no glow whatsoever...
// we need a very bright glow," plus visible pixelation on the logo
// during the zoom. Two separate real causes, not the same bug:
// - The glow's own math was tuned for a nice-looking FULL gradient
//   across the whole canvas, but the only part of this image anyone can
//   ever actually see is the thin ring that peeks out past the opaque
//   logo's own edge -- and at that specific radius the old curve had
//   already faded to alpha ~6/255, i.e. functionally invisible,
//   regardless of how bright the (completely hidden) center was.
//   Rebuilt the falloff to stay at full/near-full alpha through that
//   entire visible band and only taper in the final slice before the
//   true edge, and bumped GLOW_SIZE 200->206 / its own opacity ceiling
//   0.95->1 with a higher resting floor (0.6->0.85) so it reads as
//   genuinely bright rather than merely present. Re-verified evenness
//   the same way each time -- this isn't a one-off fix, it's a
//   parameterized generator (`logo-glow-radial.png`'s own build script,
//   not committed, kept inline in the session's own history) any future
//   session can re-run if GLOW_SIZE/LOGO_SIZE ever change again.
// - The pixelation is separate: the zoom phase scales the whole group
//   up to 7x, and `matilda-logo.png`'s own source was only 256x256 --
//   nowhere near enough real pixel data to hold up at that scale, no
//   matter how good the runtime's own scaling filter is. Upscaled the
//   source to 1024x1024 via Lanczos resampling (doesn't invent new
//   detail that wasn't there, just gives native image scaling a much
//   larger base to resample from instead of stretching a tiny source)
//   and re-synced the same file to `assets/images/splash-icon.png`,
//   same as every prior logo-asset fix in this file's history. Re-
//   verified the earlier centering correction survived the upscale
//   (it did, to within 0.2% at the new resolution -- same precision as
//   before, just scaled up).
//
// Seventh pass, same day, live feedback: "there isn't really much of an
// animation for the glow itself... it's like 2 frames... There's
// supposed to be a growing, radiant glow that happens over maybe a
// couple of seconds. So it has to start at the logo, and then the glow
// has to work its way out from the center... This is how it was done on
// the website." Went back to the live site specifically to check for a
// ONE-TIME entrance/reveal animation, distinct from the infinite
// breathing loop already ported in the fourth pass -- and found one,
// read directly from the page (not guessed): `.matilda-signal-core`
// itself has a real one-shot `matilda-core-awaken` keyframe (0% opacity
// 0/scale 0.72 -> 62% opacity 1/scale 1.08 (overshoot) -> 100% scale
// 1.0), and a SEPARATE pseudo-element (`.matilda-signal-core::before`)
// runs `matildaRingPulse` continuously -- a plain ring that scales
// 0.85->1.35 while fading 0.9->0 opacity, repeating every 4s. That
// second one is the literal "glow working its way out from the center"
// motion Darren described; the fourth pass's filter-based breathing
// glow (now itself reverted to a static texture after the fifth pass's
// white-box bug) was never going to read as "growing outward" on its
// own, since it only ever changed brightness/blur in place, never
// radius.
//
// Ported both, scaled from the site's real ~1.05s timings up to the
// explicit "couple of seconds" ask:
// - Logo entrance (`logoScale`/`logoOpacity`) now follows the real
//   awaken curve instead of a generic elastic pop -- rises past 100% to
//   a 1.08 overshoot by 62% of LOGO_AWAKEN_DURATION, then settles to
//   1.0, using `Easing.bezier(0.2, 0.8, 0.2, 1)` (the exact curve the
//   site itself uses, not an approximation).
// - New `rippleProgress` drives a genuinely separate element -- a plain
//   solid-stroke circle (not the static halo texture, not the progress
//   ring used in the 'ring' phase) that scales 0.55->1.6 while fading
//   0.85->0, playing once over `RIPPLE_DURATION` (~2s, matching the
//   ambient halo's own total rise+settle so everything finishes
//   together). This is what actually delivers "grows outward from the
//   center" -- a real radius change over real time, not a brightness
//   fade on a fixed-size image.
// - The ambient halo itself (the fourth/fifth-pass static radial PNG)
//   keeps its job as the steady backdrop glow; its own rise+settle
//   duration was stretched from 900ms to 2000ms (GLOW_RISE_DURATION +
//   GLOW_SETTLE_DURATION) to match, rather than finishing early and
//   leaving the ripple to run on alone for another second.
//
// Eighth pass, same day, live feedback (screenshot + a screenshot of the
// actual reference site): the screenshot was taken "just as the
// progress bar is starting to load" -- i.e. the intro (including the
// seventh pass's ripple) had already finished and faded by then, so
// what Darren was really describing was the RESTING look, not the
// ripple motion itself: "the glow is really just a saturated ring
// around the heart... it just looks like a faded line," plus, from the
// reference image, "everything inside the circle with the heart...
// is also glowing. It's almost washed out to the point where you can't
// see it." Confirmed directly against his own screenshot of the real
// site: the reference is a large, soft, full-coverage bloom that washes
// brightness across the WHOLE orb including the heart glyph itself --
// nothing like a thin ring hugging an outer edge.
//
// Root cause of both complaints was the same design mistake, not a bug:
// every prior pass's glow was built to be EDGE-ONLY-visible (alpha ~0 at
// the center, rising only in the narrow band just outside the opaque
// logo's own silhouette, since that band was the only part anyone could
// ever see when the glow sat BEHIND the logo). That's structurally
// incapable of ever washing over the heart itself (anything behind an
// opaque logo is invisible regardless of brightness), and compressing a
// real gradient into a narrow visible band is exactly what reads as a
// hard "ring"/"line" rather than a soft cloud.
//
// Rebuilt from scratch, correctly this time:
// - The glow Image moved to render AFTER (in front of) the logo instead
//   of behind it -- the only way an overlay can actually blend into and
//   wash over the opaque heart pixels underneath via normal alpha
//   compositing.
// - The PNG itself is now a genuine FULL-COVERAGE soft bloom (bright
//   near-white-cyan at its own center, smoothly fading via a gentle
//   power-law curve all the way to transparent at its edge -- no hidden
//   "dead zone," no edge-band compression) at a substantially larger
//   GLOW_SIZE (206 -> 380) matching the reference's real proportions,
//   not just big enough to clear the logo's own silhouette.
// - Per Darren's own explicit permission this round ("if we have to go
//   asymmetric for the glow, or... less than perfect in circumference...
//   I'll go back on what I said before") -- the glow is no longer kept
//   smaller than the ring; GLOW_SIZE now exceeds RING_SIZE, so the wrap/
//   centering math was generalized to a `WRAP_SIZE = Math.max(RING_SIZE,
//   GLOW_SIZE)` instead of assuming the ring is always the biggest
//   element.
// - The separate thin-stroke ripple-ring element from the seventh pass
//   was removed outright rather than kept alongside this -- with the
//   glow now covering the full disc, animating its own SCALE (0.4 at
//   start -> 1.08 at peak -> 0.92 settled, a real >2x range) delivers
//   the same "grows outward from the center" motion on its own, more
//   simply, as one coherent element doing both jobs (growth AND wash)
//   instead of three separate overlapping pieces.
//
// Ninth pass, same day, live feedback: "the whole glow animation seems
// to be a little bit too quick and abrupt... the center of the logo
// seems to retain the brightness from the glow... let's go from the
// logo's actual normal state to a building, radiating, full glow, then
// back down to where it was, while the progress bar is simultaneously
// loading... by the time the progress bar gets back around to 12
// o'clock... almost radioactive." Two real, separate problems, not one:
//
// 1. The glow's entire up/down cycle (the eighth pass's own
//    GLOW_RISE_DURATION+GLOW_SETTLE_DURATION) ran during the INTRO
//    phase and had to fully finish BEFORE `advancePastIntro` would ever
//    fire -- meaning by the time the ring even started sweeping, the
//    glow had already finished its whole cycle and settled. That's
//    backwards from what Darren wants: the glow is supposed to run
//    ALONGSIDE the ring's own sweep, finishing in sync with it, not
//    sequentially before it. Restructured: the intro phase now only
//    ever waits on the logo's own entrance animation (much shorter);
//    the glow's build-up-and-fade-down cycle moved into the SAME
//    effect that starts the ring sweep, with its own two durations
//    (`GLOW_CYCLE_RISE_DURATION`/`GLOW_CYCLE_FALL_DURATION`) derived
//    directly from `RING_DURATION` (40%/60% split) so the two can never
//    drift out of sync with each other if RING_DURATION is retuned
//    again later.
// 2. "Retains brightness... back down to where it was" -- the eighth
//    pass's REST stop was a nonzero floor (opacity 0.6, scale 0.92), a
//    real design choice at the time (matching the website's own
//    breathing-idle look) that doesn't fit a true up-then-fully-down
//    cycle. Replaced the three-stop interpolation
//    (`[0, GLOW_REST, GLOW_PEAK]`) with a plain two-stop one
//    (`[0, 1]`) -- since `glowPulse` itself now travels 0 -> 1 -> 0 (not
//    0 -> 1 -> 0.35), the exact same interpolation call naturally
//    produces off -> peak -> fully off, no third stop needed and no way
//    for a floor value to persist by accident.
//
// Also pushed brightness further per "almost radioactive": the glow
// PNG's own peak alpha raised to a fully opaque 255 (was 235) with a
// near-pure-white core (was a slightly cooler near-white-cyan), and the
// animated peak opacity/scale multipliers raised too (opacity ceiling
// 0.9->1, peak scale 1.08->1.2) for a much more dramatic swing between
// the "off" and "peak" states.

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600; // only the dead-code AnimatedIcon below still uses this
const LOGO_SIZE = 180;
// A real, wide, full-coverage soft bloom (see the eighth-pass comment
// below) -- not a thin halo hugging the logo's edge, so it's sized
// substantially larger than the logo itself, matching the actual
// proportions on the reference site.
const GLOW_SIZE = 380;
const RING_SIZE = 216;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
// The glow is now the largest element (wider than the ring), so the
// wrap/centering math keys off whichever is actually biggest instead of
// assuming it's always the ring.
const WRAP_SIZE = Math.max(RING_SIZE, GLOW_SIZE);
// Logo entrance duration -- ported from the website's own real one-time
// reveal keyframe, `matilda-core-awaken` (read live, not guessed): 0% ->
// 62% -> 100%, scale 0.72 -> 1.08 (overshoot) -> 1.0, opacity 0 -> 1 by
// 62% and held.
const LOGO_AWAKEN_DURATION = 1150;
const RING_DURATION = 2600; // 2026-12-22, Darren: "too fast... build a sense of anticipation" -- more than doubled
const RING_HOLD_DURATION = 350; // a deliberate beat once the ring completes, before the zoom starts
const ZOOM_DURATION = 1100; // doubled -- was a near-instant blink before
const SIMPLE_FADE_DURATION = 600;
// Tenth pass: the glow no longer runs any timing of its own at all --
// `logoGlowStyle` interpolates straight off `ringProgress`, the same
// value already driving the ring's own sweep (see `logoGlowStyle` and
// the 'ring'-phase effect below), so the glow's climb to its peak is
// mathematically locked to the ring's climb to 100%, and holds at that
// peak for the rest of the sequence since nothing resets ringProgress
// back down afterward.
const NORMAL_GLOW_SCALE = 0.45;
const PEAK_GLOW_SCALE = 1.2;
const PEAK_GLOW_OPACITY = 1;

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

  const logoOpacity = useSharedValue(0);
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

    // Tenth pass, same day, live feedback: "the very first part...
    // seems to be kind of a jump in, like the logo is bouncing before
    // it starts to glow... I don't want to use that. I would rather
    // the logo fade in from the background canvas, then continue
    // forward with the glow animation / progress bar." Dropped the
    // ported `matilda-core-awaken` bounce/overshoot (scale 0.72->1.08
    // ->1.0) entirely -- the logo no longer animates its scale at all,
    // just a plain opacity fade-in from fully transparent to visible.
    logoOpacity.value = withTiming(1, { duration: LOGO_AWAKEN_DURATION, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) {
        scheduleOnRN(advancePastIntro);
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
      // Tenth pass, same day, live feedback: "what if the glow
      // intensified from its non-glowing state with the progress bar, so
      // that as the progress bar comes around, the glow reaches 100%
      // linearly with the progress bar hitting 100% when it's back at
      // 12 o'clock... the glow remains throughout the whole zoom in
      // phase." Explicitly "just a timing thing," no graphics touched --
      // the glow no longer runs its own separate rise-then-fall
      // `withTiming` cycle at all. `logoGlowStyle` below now interpolates
      // straight off `ringProgress` itself instead of a second value --
      // the exact same number already driving the ring's own sweep, so
      // the two are mathematically locked rather than merely
      // similarly-timed: glow intensity and ring sweep hit 0 and 1 at
      // the identical instants, every frame in between, by construction
      // (no separate duration/easing pair that could ever drift against
      // the ring's). And since nothing ever resets `ringProgress` back
      // down once the ring phase finishes, the glow now naturally stays
      // at its peak through the whole zoom phase for free -- there was
      // never a separate "hold" to add, just a fade-back-to-0 to remove.
    } else if (phase === 'zoom') {
      // Scale and opacity used to share the SAME easing (`Easing.in`,
      // slow-start-then-accelerate) -- fine for a "zoom in" feel on
      // scale, but applied to opacity it meant the logo stayed mostly
      // visible right up until the very end. That mattered when the
      // logo asset had a real resolution ceiling (see this file's own
      // history, and this pass's chat answer to Darren); now that a
      // genuine high-resolution source is in place, opacity doesn't
      // need to rush to hide softness anymore -- eased back from
      // `Easing.out(Easing.exp)` (very aggressive, dropped almost
      // immediately -- Darren's own report after that change: "the fade
      // happens so quickly, you barely get to see it zoom") to
      // `Easing.out(Easing.cubic)`, matching the same family as scale's
      // own easing but still front-loaded enough to finish fading
      // before the very last, largest instant. Total duration unchanged.
      zoomScale.value = withTiming(7, { duration: ZOOM_DURATION, easing: Easing.in(Easing.cubic) });
      groupOpacity.value = withTiming(0, { duration: ZOOM_DURATION, easing: Easing.out(Easing.cubic) }, (finished) => {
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
  const logoStyle = useAnimatedStyle(() => ({ opacity: logoOpacity.value }));
  // Drives the glow Image's opacity/scale -- a plain opacity+transform
  // animated style, the one kind of style this RN build is proven to
  // composite correctly with a transparent background (unlike `filter`,
  // see the fifth-pass comment above). Reads `ringProgress` directly
  // (tenth pass) rather than a separate pulse value: the glow's 0->1
  // climb is now the SAME number driving the ring's own sweep, so they
  // reach their peak at the identical instant by construction, and the
  // glow holds at that peak for the rest of the sequence since nothing
  // ever resets ringProgress back down once the ring phase ends.
  const logoGlowStyle = useAnimatedStyle(() => {
    const p = ringProgress.value;
    return {
      opacity: interpolate(p, [0, 1], [0, PEAK_GLOW_OPACITY]),
      transform: [{ scale: interpolate(p, [0, 1], [NORMAL_GLOW_SCALE, PEAK_GLOW_SCALE]) }],
    };
  });
  const ringContainerStyle = useAnimatedStyle(() => ({ opacity: ringOpacity.value }));
  const ringAnimatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_CIRCUMFERENCE * (1 - ringProgress.value),
  }));

  return (
    <View onLayout={onFirstLayout} style={styles.splashOverlay}>
      <Animated.View style={[styles.splashLogoWrap, groupStyle]}>
        <Animated.View style={logoStyle}>
          <Image style={styles.splashImage} source={require('../assets/matilda-logo.png')} />
        </Animated.View>
        {/* Drawn AFTER (in front of) the logo, not behind it -- this is
            what actually lets the glow wash over the heart glyph itself
            instead of just hugging its outer silhouette. An image
            behind an opaque logo can never show through it, no matter
            how bright; one drawn on top blends into it via normal alpha
            compositing. */}
        <Animated.View style={[styles.splashGlow, logoGlowStyle]}>
          <Image style={styles.splashGlowImage} source={require('@/assets/images/logo-glow-radial.png')} />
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
    width: WRAP_SIZE,
    height: WRAP_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashRing: {
    position: 'absolute',
    top: (WRAP_SIZE - RING_SIZE) / 2,
    left: (WRAP_SIZE - RING_SIZE) / 2,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  splashGlow: {
    position: 'absolute',
    top: (WRAP_SIZE - GLOW_SIZE) / 2,
    left: (WRAP_SIZE - GLOW_SIZE) / 2,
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
