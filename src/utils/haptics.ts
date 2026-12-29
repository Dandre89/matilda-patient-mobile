// Haptic feedback, used sparingly and only where it's carrying real
// information -- not decoration. 2026-12-28, Darren: wants haptics
// considered for places that genuinely improve UX (an instant tap
// acknowledgment, a confirmed save, a distinct pattern for a critical
// alert), explicitly NOT "everything buzzes" -- overusing it is the
// thing that would undermine the one case (critical alerts) where a
// distinct, rare haptic is actually load-bearing.
//
// Every function here is fire-and-forget and never throws: haptics are
// a nice-to-have, and a failure on a device/simulator without haptic
// hardware (iOS Simulator, some Android emulators) must never affect
// real app functionality -- same discipline as this file's sibling,
// chime.ts, which uses the identical try/catch-and-swallow pattern for
// the same reason.

import * as Haptics from 'expo-haptics';

function safe(fn: () => Promise<unknown>): void {
  // TEMP (2026-12-29): logging both paths while debugging why no haptic
  // fires on Darren's device at all -- remove once resolved. Distinguishes
  // "the native call threw" from "it resolved fine but nothing was felt"
  // (the latter would point at the device/case, not the code).
  fn()
    .then(() => console.log('[haptics] call resolved with no error'))
    .catch((err) => {
      // No haptic hardware, or the OS declined it -- never let this
      // affect real functionality.
      console.warn('[haptics] call failed:', err);
    });
}

/**
 * Instant acknowledgment that a tap registered -- used where there's a
 * real gap between the tap and the thing it causes actually happening
 * (Voice Chat's mic button: tap -> native audio-engine startup -> the
 * audiostart-gated chime, a gap that's ~200-400ms of otherwise-silent
 * waiting, confirmed in this app's own Voice Chat latency work). This
 * is deliberately a separate, lighter feel from `confirmSuccess` below
 * -- it means "I heard you, something is starting," not "that
 * finished."
 */
export const tapAcknowledged = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

/**
 * A save/log genuinely completed -- blood glucose, a meal, weight, BP,
 * or a medication marked taken. Fired at the same moment the on-screen
 * confirmation (checkmark/toast) appears, so the feedback doesn't
 * depend on the user actually looking at the screen right then (mid-
 * meal, one-handed, etc.) -- the whole reason this is worth having
 * over just the visual state.
 */
export const confirmSuccess = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

/**
 * A save/log failed validation or the request errored. Paired with
 * whatever error text already shows, not a replacement for it.
 */
export const confirmError = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));

/**
 * Reserved for a genuinely critical glucose alert (dangerously high or
 * low) arriving while the app is foregrounded -- deliberately a
 * distinct, sharper, repeating pattern so it reads as different from
 * every other haptic in the app, including `confirmSuccess` above.
 * This only works as a signal if it stays rare: do not reuse this
 * pattern for a routine insight or a non-critical notification.
 */
export const criticalAlert = () => safe(async () => {
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
});
