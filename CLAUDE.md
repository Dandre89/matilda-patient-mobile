# Project Notes for Claude

Working notes carried across sessions for this repo. Keep this short -- it's a backlog, not documentation.

## Password-changed confirmation email wired (parity with web); iOS icon replaced (2026-12-29)

Pre-TestFlight pass -- full writeup in healthcare-ai-main's own CLAUDE.md
(same date). `src/api/auth.ts#confirmPasswordReset` now fires a best-
effort call to the backend's new `POST /api/auth/password-changed-
notification` right after Cognito's ConfirmForgotPassword succeeds, same
as web's Login.tsx. Plain `fetch`, not the shared `apiPost` helper --
`client.ts` imports `getAccessToken` from this same file, so importing
`apiPost` here would be a circular require, and this route needs no auth
header anyway. `npx tsc --noEmit` clean (same two pre-existing unrelated
errors as always). Pushed to `origin/main` (`9ca80b6`).

Also this session: iOS app icon replaced with Darren's new design
(`8a684df`, committed before this entry was written) -- a native asset,
needs the same EAS rebuild as any other native change to actually show
on his home screen.

## BACKLOG (flagged 2026-12-29, Darren, live on Ask Iris): Keep Listening / Listen Once pill reads as visually asymmetric

Darren's own words: the gap between the pill's left edge and "Keep
Listening" looks tighter than the gap between "Listen Once" and the
right edge. Explicitly deferred -- "we don't need to change them right
now," flagged for the next design pass alongside his own planned iOS
app-icon redesign (circle-in-a-square, his call, not this repo's code).

**Checked the actual code before logging this -- there is no literal
asymmetric padding value to fix.** `coach-chat-panel.tsx`'s
`listenModeSwitch` pill renders both labels with the exact same style
object (`listenModeOption`: `flex: 1`, `textAlign: 'center'`, identical
`paddingVertical`, no asymmetric horizontal padding anywhere). The
visual effect is almost certainly optical: "Keep Listening" (15
characters) sits closer to its own box's edges than "Listen Once" (11
characters) does inside an equal-width box, purely because the string
is longer -- not because either box has different padding. Worth
whoever picks this up confirming on a real device first (not just
a code read) before trying a fix, since centering unequal-length text
in equal-width flex boxes can look asymmetric even when every number in
the stylesheet matches.

## Haptics pass finished: logging confirmations + critical-alert pattern wired up (2026-12-29)

Closes out the two pieces the 2026-12-28 entry below left as BACKLOG
(Voice Chat tap-acknowledgment and the `haptics.ts` helper itself were
already done that session).

**Logging confirmations.** Real save-point files, found by grepping for
each feature's actual API call rather than assuming by filename:
Dashboard's three Quick Log widgets in `src/app/index.tsx`
(`handleQuickLogGlucose`/`handleQuickLogBp`/`handleQuickLogWeight` --
this app logs glucose and weight ONLY from these Dashboard quick-add
fields, there's no separate dedicated screen for either, which is why
grepping `src/components/` for a "glucose screen" by name turned up
nothing the first time), `blood-pressure-screen.tsx`'s full form
`submit()`, `activity-log-screen.tsx`'s `submitEntry()` and
`saveSteps()`, `sleep-screen.tsx`'s `submit()`, and
`food-log-screen.tsx`'s `addItemToMeal`/`replaceItemInMeal` (the actual
add-to-log point reached by every entry path -- quick-pick, custom
form, or editing an existing item). `confirmSuccess()` right after each
save's real success state updates; `confirmError()` in each one's
existing fail-soft `catch` block, alongside whatever was already there
(none of these needed new error handling built, just a haptic added to
the branch that already existed).

**Medication "mark as taken" does not exist on mobile at all** --
confirmed by grepping the whole repo for `medication`/`adherence`, zero
real hits. That feature (and real medication adherence tracking) only
exists on web/via Iris's own tool-use, per the task history that named
it -- nothing to wire a haptic into here. Flagging this plainly rather
than fabricating a save point that isn't real: if medication logging
ever gets built on mobile, wire `confirmSuccess()`/`confirmError()` into
it the same way as everything above.

**Critical-alert pattern -- genuinely new plumbing, not a one-line
hookup.** Checked first and confirmed there was no foreground-
notification listener ANYWHERE in this app before this -- `push-
notifications.ts`'s own header comment already said so (registration
only), and a repo-wide grep for `addNotificationReceivedListener`/
`setNotificationHandler` came back empty. Without a handler, Expo
suppresses a push's own alert/sound while the app is foregrounded, and
nothing in JS ever hears about it -- so last night's plan to "find
wherever a critical glucose alert is handled client-side" had nothing
to find. Built the missing piece instead: `_layout.tsx` now has a
module-level `Notifications.setNotificationHandler` (keeps a
foregrounded push showing/sounding exactly as before -- its only real
job is making the notification observable in JS) and a new
`useEffect` inside `Gate` with `addNotificationReceivedListener`,
gated the same way the existing idle-timeout effect already is
(`isAuthenticated`).

**Real gap found and closed on the backend side too, same session**:
the listener needs to tell a critical-glucose push apart from any other
push, but `blood-glucose/controller.js#notifyPatientCriticalAlert`
(healthcare-ai-main) only ever set `targetPage: 'charts'` in its data
payload -- and `targetPage` is a routing hint reused by other,
non-critical pushes too (reused across sync-reminder/insights
pushes for the same purpose), never meant as a type discriminator.
Matching on `targetPage` alone would have fired the reserved
`criticalAlert()` haptic for an unrelated push that happens to also
route to Charts. Added a new `type: 'criticalGlucoseAlert'` field to
that one call's data payload specifically -- every other `sendExpoPush`
call site in that backend is untouched. The mobile listener keys off
`notification.request.content.data?.type === 'criticalGlucoseAlert'`.

Verified: `npm install` + `npx tsc --noEmit` clean except this repo's
own two pre-existing, already-documented-elsewhere errors
(`animated-icon.web.tsx`'s CSS-module import, `theme.ts`'s
`@/global.css` side-effect import) -- confirmed those are unrelated to
anything touched this pass, nothing new introduced. Brace-balance clean
on every touched file as a second check. `node --check` clean on the
backend file. **Not yet confirmed live** -- needs Darren's own device
test: Quick Log a glucose/BP/weight reading and feel the confirm tap,
log an activity/sleep/food entry the same way, and (harder to trigger
on demand) a real critical-glucose push arriving while the app is open
should feel distinctly different from the routine save-confirmation
taps -- plus the usual `dev-api` redeploy for the backend half before
that last one can even be tested.

## RESOLVED (2026-12-29): `peterorigin` remote pushed to its own `matilda-patient-mobile` branch, same pattern as `matilda-admin-console`

Closes the 2026-12-28 BACKLOG entry below -- real correction to it, not
just a completion: that entry said `git remote -v` showed only `origin`
configured, "no second remote at all." That check was against this
session's own sandbox clone, not Darren's actual local checkout --
remotes are local git config, never part of the committed repo, so the
two clones can genuinely disagree. On Darren's real machine, `git
remote -v` showed `peterorigin` (`myoolala/matilda.git`) already
configured, confirmed live tonight.

**Real near-miss caught before anything broke**: Darren's first attempt
ran `git push peterorigin main:my-new-branch` -- the exact command given
for `healthcare-ai-main`'s own parity push earlier the same session,
run here by mistake. Correctly rejected as non-fast-forward; `git log
peterorigin/my-new-branch` confirmed that branch already holds
`healthcare-ai-main`'s own commit history (the "today's average"
timezone fix, the Settings/My Devices code-split, HIPAA session-TTL
work, etc.) -- a completely unrelated app's history. Pushing this
repo's `main` there, even after a pull/merge, would have tangled two
unrelated apps' commits onto one shared branch. **Not attempted** --
caught by reading the branch's actual log before merging blind, exactly
the caution the old BACKLOG entry below had already flagged ("don't
improvise this blind, confirm with Darren what Peter's actual current
state is first").

**Fixed the right way**: `git push peterorigin main:matilda-patient-mobile`
-- a brand-new branch name on `myoolala/matilda.git`, so no history
collision, same convention `matilda-admin-console` already established
for itself on this same remote (its own CLAUDE.md, 2026-12-09 standing
policy) rather than colliding with `healthcare-ai-main`'s `my-new-branch`.
Pushed clean, GitHub's own "Create a pull request" prompt confirms it
really is a new branch, not a merge into an existing one. Darren still
needs to tell Peter directly that this repo now lives on its own
`matilda-patient-mobile` branch there, not `my-new-branch`, so Peter
isn't hunting for it in the wrong place.

**Still open, not this session's call to make**: `matilda-clinician-ui`
has this exact same standing BACKLOG entry for itself (2026-12-28, that
repo's own CLAUDE.md) -- worth Darren checking `git remote -v` in his
real local clone of that repo too before assuming it's still missing a
`peterorigin` remote the way this repo's own sandbox-clone check wrongly
assumed.

## Settings popup keyboard-covering-input regression fixed (real root cause, different from the 2026-12-21 fix); Voice Chat per-chunk audio-session reassertion cut from every TTS chunk to once per reply (2026-12-28)

Darren, live, testing the My Devices relocation from Settings: "the
keyboard is covering the text entry field when expanded again. We fixed
this once before, but for some reason it's back." Plus two more in the
same message: Voice Chat's chime-in + the pauses between each spoken
bullet point "pausing considerably long"; and a wrong heart-rate average
(157 bpm) -- that one's a real backend bug, fixed and documented in
`healthcare-ai-main`'s own CLAUDE.md instead (`coach-context.service.js`'s
"today" queries were UTC- not Eastern-midnight-anchored).

**Keyboard regression, real and different cause from the 2026-12-21
fix.** That earlier fix (still correct on its own terms) wrapped the
compact Ask Iris popup in a `KeyboardAvoidingView` in `MatildaDrawer.tsx`
(not inside `coach-chat-panel.tsx`'s own compact branch), reasoning that
`behavior="padding"` on the popup's `position: absolute`, `bottom: 24`
wrapper would grow it upward from its bottom anchor. Confirmed by reading
the actual render tree: that wrapper's one and only child is an
`Animated.View` (`popupCard`) that is ITSELF independently animating its
own `transform: [{translateY}]` for the entrance slide-in
(`popupAnim`) -- and `KeyboardAvoidingView`'s automatic "padding" behavior
works by measuring its own position via `measureInWindow` to compute how
much padding to add. A transform-animated child under a position:
absolute parent with no stable top/height of its own is exactly the kind
of layout `KeyboardAvoidingView`'s automatic measurement is known to get
wrong -- this app's OWN Food Log modal already needed the identical fix
once, for the identical reason (see `healthcare-ai-main`'s CLAUDE.md,
"Food Log modal: real fix for the keyboard animation glitch," which
switched away from `KeyboardAvoidingView` entirely in favor of direct
`Keyboard.addListener` events for this exact class of problem).

**Fixed the same way**: replaced the `KeyboardAvoidingView` wrapper with
a plain `Animated.View` driven by a new `keyboardLift` value, set from
real `Keyboard.addListener('keyboardWillShow'/'keyboardWillHide')`
events (iOS only -- Android already resizes via `windowSoftInputMode`,
same as every other screen in this app), using the event's own reported
height/duration rather than a guessed constant. Applied as a `transform:
[{translateY}]` on the OUTER wrapper, completely independent of
`popupAnim`'s own transform on the INNER card -- two nested
`Animated.View`s each carrying their own transform compose with no
conflict, so the entrance slide-in and the keyboard-avoidance lift never
interfere with each other.

**Voice Chat chime/pause latency, real cause found and fixed, one real
finding ruled out.** Checked first whether physical distance from
Darren's own dev machine (he was testing ~15 miles away) could be a
factor: confirmed via `src/api/config.ts` that `API_BASE_URL` points
directly at the real deployed `https://patient-dev.matildawellness.com`
backend, not through the Expo tunnel/his laptop at all -- so distance
from his computer isn't a factor for the chat-completion or TTS-
synthesis network calls (only Metro/JS-bundle loading goes through the
tunnel, which doesn't apply once the app is already running). The real
cause: `useVoiceChat.ts`'s sentence-chunked TTS playback loop (built
2026-12-16 specifically to cut reply-to-speech latency by firing every
sentence's synthesis request concurrently) called the FULL, expensive
`forceSpeakerRoute()` (a real AVAudioSession deactivate/reactivate dance,
already documented elsewhere in this same file as "real, measurable
latency") before EVERY single chunk's playback, not just once per reply.
Since `splitForSpeech` splits on sentence-ending punctuation (including a
bullet line's own trailing period), a multi-bullet reply produces one
chunk per bullet -- each one re-running the expensive dance, directly
causing "pausing considerably long between each bullet point." The
file's own header comment that originally justified "re-apply before
every playback" is specifically about `ExpoSpeechRecognitionModule
.start()` resetting the route at the top of every LISTENING turn --
that never happens again mid-reply, between one chunk's playback ending
and the next chunk's AudioPlayer beginning (no recognition call runs in
between). **Fixed**: only the FIRST chunk (the one genuinely following
the listening -> speaking transition) uses the full `forceSpeakerRoute`;
every chunk after it uses the already-proven-safe cheap reassertion
(`reassertSpeakerCategoryIOS`, no deactivate/reactivate, already used
elsewhere in this file for an analogous "just make sure it's still
routed right" check) instead.

`npx tsc --noEmit` clean (checked in the scratch copy with a full
`node_modules`, same two pre-existing unrelated errors as always --
`animated-icon.web.tsx`'s CSS-module import, `theme.ts`'s `@/global.css`
side-effect import). **Not yet clicked through live** -- worth Darren
specifically re-testing: the compact Ask Iris popup's text input stays
visible above the keyboard when tapped into from Settings, and a
multi-bullet reply from Iris has noticeably shorter pauses between
bullets than before (the first chunk's startup delay is unchanged by
design -- that's the one spot still doing the full, necessary
reactivation).

## Text-size switcher navigation-reset bug closed (2026-12-23)

Closes the BACKLOG item flagged in the entry directly below this one
the night before. Root cause, confirmed by reading both files:
`ThemeContext.tsx` wrapped `children` in `<View key={textSize}>`
specifically to force a full remount on every text-size change -- but
`Gate` (and the whole `MatildaDrawer` navigator it renders) sits BELOW
`MatildaThemeProvider` in `_layout.tsx`, so every text-size change was
remounting the entire navigator, resetting it to its default route
(Dashboard) -- exactly what Darren saw.

The remount turned out to be unnecessary in the first place:
`scaled-text.tsx`'s `Text` component already calls `useAppTheme()`
directly and reads `fontScale` on every render -- a completely normal
React context consumer. The Provider's value object is recreated on
every render regardless, so every mounted `Text` instance already
re-renders and re-scales the instant `fontScale` changes, with no
remount of anything required. Removed the `key`/wrapping `View`
entirely. `_layout.tsx`'s own comment (which had explained WHY
AuthProvider/WatchSyncProvider/AnimatedSplashOverlay sit outside
MatildaThemeProvider, citing this same remount) was updated to match --
those three are still left in that same outer tier since there's no
reason to move them back, just a corrected rationale.

Not yet live-confirmed by Darren -- worth him specifically testing:
moving the Small/Medium/Large switcher in Settings should now resize
text without leaving the Settings screen, AND a real theme-palette
change (a different known no-remount-needed path already) should still
work exactly as before.

## Spanish Voice Chat TTS fixed (confirmed live); BACKLOG: Settings' text-size switcher kicks you back to Dashboard (2026-12-22)

Follow-up to the same-day fix for Spanish mic transcription (`48687a7`):
Darren reported Iris was replying in Spanish text but SPEAKING it with no
accent at all, "like somebody who doesn't speak Spanish sounding out the
word the way they would in English." Real, confirmed cause:
`useVoiceChat.ts`'s one TTS call site (`fetchSpeechAudioUri(s)`, inside
the `end` handler) never passed a `language` argument, so
`/api/chatbot/speak` always fell back to `tts.service.js`'s default
English Polly voice (Joanna) to synthesize the reply -- regardless of
what language the reply text itself was in. The LLM reply TEXT was
already correctly Spanish (that's a separate request,
`coach-chat-panel.tsx`'s own `languageRef` on `/completions`); only the
TTS synthesis request was missing this. Fixed with a second ref
(`ttsLanguageRef`, plain `'en'`/`'es'`, synced off `useLanguage()`) passed
into `fetchSpeechAudioUri` so Spanish replies now synthesize with Polly's
real Spanish voice (Lupe, es-US, already tuned with its own slower
rate/softer volume per `tts.service.js`). **Confirmed live by Darren**:
spoke Spanish into Voice Chat, got a correctly-accented Spanish reply,
and separately had Iris log a weight in kilograms and correctly convert/
explain the lb equivalent.

**New real bug flagged while testing, not fixed yet, no go-ahead given --
next big mobile push**: moving the Small/Medium/Large text-size switcher
in Settings immediately navigates away to Dashboard instead of staying on
the Settings screen. Given `ThemeContext.tsx`'s own documented mechanism
(a `key={textSize}` remount of everything under `MatildaThemeProvider` to
force every mounted `Text` to pick up the new `fontScale`, see that
file's own comments), this is very likely the drawer navigator itself
losing/resetting its current-screen state across that remount, rather
than Settings' own code doing anything wrong -- worth checking whether
`MatildaDrawer.tsx`'s navigator state (or `AuthProvider`'s position
relative to the remounted subtree) needs to be preserved across a
text-size change, same category of fix as the 2026-12-22 splash-overlay
remount bug (`d2a07f4`) just above this entry's own sibling fix, not yet
investigated.

## Personalized Ask Iris greeting (ported to web too); one more chime-routing gap closed; rest of today's asks deliberately deferred (2026-12-17)

Timestamped logs showed mic warm-up is now consistently ~200-400ms
(`.start()` to `audiostart`) -- genuinely good, confirms the earlier
audiostart-based rework is working as intended. Remaining perceived
slowness is most likely the separate chat/TTS network round-trip, not
the mic-listening path these logs cover; not chased further this pass.

Two concrete fixes shipped, explicitly scoped down per Darren's own
"go ahead with the items I mentioned above where I said also, but the
rest will probably need to be done later tonight" -- the Clinician
Access Disconnect-button styling, clinician insight sync, push
notifications, and a full app-wide error/uniformity pass are ALL
deliberately NOT done this pass, held for later the same day:

1. **Personalized welcome greeting.** "Maybe even change its permanent
   stamped greeting, which I'm sure is just placeholder text." Confirmed
   it was -- fetches the real first name once on mount and swaps it into
   the (still-untouched) welcome message. Ported to web's
   `CoachChatPanel.tsx` too, folded into its existing generation-tone
   welcome-swap effect rather than a second competing one.
2. **Chime still routing through the watch, Listen Once mode
   confirmed.** The earlier `reassertSpeakerCategoryIOS()` call (right
   after `.start()`) apparently isn't the last word -- the native audio
   engine's own setup seems to keep going asynchronously past that
   point, and `'audiostart'` (capture ACTUALLY begun) is later still.
   Added a second reassert call right inside the `'audiostart'` handler,
   immediately before the chime plays, to close that remaining window.

**Not independently re-confirmed this pass**: whether Iris now actually
answers "what's my name" correctly after today's two backend prompt
fixes (firstName + the wording-ambiguity fix) -- Darren's Voice Chat
test said "call me by my first name" but didn't separately re-ask to
confirm the reply used it. Worth him trying that directly next.

`npx tsc --noEmit` clean on mobile; brace-balance clean on web (no tsc
available there, standard caveat).


## Voice Chat fixes confirmed good; Sync Now/Forget Device uniformity + Matilda's gendered pronoun fixed (2026-12-17)

Darren confirmed the no-speech and chime-timing rework is working well
("that's good... helpful now that the chime is not happening until the
microphone is on and Iris is 100% absolutely listening"), with Listen
Once re-confirmed still working too. Still "a little slow" overall --
added `Date.now()` timestamps to the key diagnostic log lines
(startListening/`.start()`/`audiostart`/`end`) rather than guess at a
fourth patch; the next real log capture will show whether remaining lag
is genuine OS mic-engine startup time (not eliminable from JS) or the
separate network/TTS round-trip for Iris's reply, which these logs
don't cover at all.

Two more small fixes from the same message:
- **Sync Now / Forget Device styling** (screenshot provided): same
  uniformity issue as the earlier Pair & Sync button fix, just missed
  on the ALREADY-PAIRED view of the same "My Devices" card -- Sync Now
  was a small left-aligned pill, Forget Device was bare unstyled text.
  New `syncNowButton`/`forgetDeviceButton` styles match
  `two-factor-section.tsx`'s `actionButton` exactly, same as before.
- **"Matilda needs to be treated as an it, not a gender... or swap the
  text to say Iris's learning progress... whichever one you think is
  better."** Found, while deciding, that this was actually TWO issues
  at once: mobile's Learning Progress body copy used "she"/"her" for
  Matilda, but web's own equivalent copy (`amLearningCompleteDesc`/
  `amLearningProgressDesc` in `translations.ts`) has never used a
  pronoun for Matilda at all -- mobile's text had simply drifted from
  web's at some point. Fixed by matching mobile's copy back to web's
  exact wording (title unchanged, "Matilda's Learning Progress" is a
  possessive of the product name, not a pronoun) -- this resolves the
  gender complaint without inventing new copy that would then need its
  own cross-platform consistency pass, and incidentally fixes a real,
  separate text-drift bug in the same move.

`npx tsc --noEmit` clean.


## Voice Chat deep pass: no-speech root-caused from real logs, chime timing tied to the actual mic-start event (2026-12-17)

**No-speech error was ending every turn after the first -- confirmed and
fixed from real Metro logs**, not a guess. Darren captured the actual
event sequence: turn 1 worked fine (real transcript, clean `end`), then
turn 2's very first event was `error: {"error":"no-speech"}` -- the
native recognizer's own internal "nothing heard yet" timeout, firing
independently of and much faster than our own 5000ms wait. The old
`error` handler treated ANY error as fatal and called `stopVoiceChat()`,
so this routine native-side blip was silently ending the whole session
on every turn after the first, every time (confirmed with Keep
Listening on).

**Fixed**: `no-speech` now triggers a quiet restart (no chime, no
transcript reset) instead of ending the session, capped at 6 consecutive
restarts (`noSpeechRestartCountRef`) so a real hardware/permission
problem still can't loop forever. New `pendingStartsRef` is what makes a
quiet restart actually safe -- every `.start()` call (fresh turn OR
quiet restart) increments it, and the `end` handler only treats an `end`
as the CURRENT attempt's real end once it decrements back to 0. Without
this, the FAILED attempt's own trailing `end` event (confirmed in the
logs: it always arrives right after `error`) would still land after a
restart had already begun, and its empty transcript would incorrectly
end the session anyway. **Re-tested live, confirmed working**: a second
log capture showed a no-speech error, a quiet restart, the stale `end`
correctly ignored ("superseded by a newer start()"), and the restarted
attempt successfully capturing "My name is Darren."

**Chime-timing lag, found in that SAME second test**: Darren intentionally
waited a couple extra seconds before his first reply (worked fine), then
started talking within half a second of the chime ending on his second
reply (missed entirely) -- "there's a lag between when it's actually
listening again and when the chime is going off... as soon as that
chime ends, it needs to be listening again." Root cause: the chime was
played and fully awaited BEFORE calling `.start()`, so recognition's own
real native startup latency (spinning up the audio engine -- not
instant) landed entirely AFTER the chime, as dead air the person had no
way to know they needed to wait through.

**Fixed by checking what web already does for this exact problem**
(per Darren's standing direction: anything fixed on mobile needs
considering for desktop too) -- web's `CoachChatPanel.tsx` already plays
its own go-ahead chime from `recognition.onstart`, not right after
calling `.start()`, specifically so "the audible cue and the real start
of capture are the same moment." `expo-speech-recognition` exposes the
exact native equivalent: a real `'audiostart'` event ("audio capturing
had started"). Ported the same pattern -- `.start()` is now called with
NO chime/timer logic directly attached to it; a new `'audiostart'`
handler plays the chime and arms the silence timer, so both now fire at
the actual moment capture begins on whatever device this is running on,
instead of a fixed guessed delay that could be too short (what Darren
hit) or wastefully too long.

Also folded in while reworking this: `skipFullReactivation` lets a
Keep-Listening restart use a cheap speaker-category reassertion instead
of the full, costly session deactivate/reactivate dance a genuinely
fresh Voice Chat session still needs (the previous turn's own TTS
playback already configured the session correctly moments earlier) --
this closes the OTHER half of Darren's report, the lag between Iris
finishing and the chime being able to play at all. `suppressNextStartChimeRef`
(same name/purpose as web's own) stops a no-speech quiet restart from
re-announcing "go ahead" a second time for what's silently still the
same waiting-for-the-first-word window.

**Desktop/web parity check, per Darren's explicit standing instruction**:
confirmed web already treats `'no-speech'`/`'aborted'` as non-fatal (its
`onerror` does nothing extra, letting `onend`'s own circuit-breaker-
guarded restart logic handle it) -- mobile's bug was mobile catching up
to a pattern web already had right from its own past debugging, not a
shared bug needing a second fix on web too. The chime-timing fix is the
same story -- web already ties its chime to `recognition.onstart`; mobile
just didn't, until now.

`npx tsc --noEmit` clean on every change. Diagnostic `console.log` lines
are still in `useVoiceChat.ts` for now (useful given how much real,
non-obvious signal they've already produced this session) -- worth
removing once a few more live rounds confirm this is fully settled.
**Not yet re-confirmed live** for the chime-timing fix specifically
(the no-speech fix IS confirmed, from the second log capture above).


## OS-level Bluetooth pairing WAS the cause of the missing watch -- confirmed; Iris's name fix refined; Voice Chat's "only hears the first ask" needs real diagnostic data (2026-12-17)

**Confirmed fixed**: the hypothesis two entries below (iPhone's own
Settings > Bluetooth pairing never getting cleared by MATILDA's own
"Forget Device") was right -- Darren forgot/unpaired the R50 Pro there
too, and it immediately reappeared in MATILDA's scan and paired
successfully. No code change was the fix here, just the right
diagnosis -- worth remembering for any future "device won't show up
again after Forget Device" report.

**Iris's name, real follow-up (healthcare-ai-main, not this repo)**:
Darren re-tested after the earlier `controller.js` fix and got a
specific, telling answer -- "it can only see my health data, not my
profile info" -- not the old generic "I don't know your name." That
specificity is real signal: it means Iris WAS seeing the name
instruction, but over-applied `coach-context.service.js`'s own "only
state what is listed here, never invent a number" restriction to it
too, even though that restriction lives in a separate part of the
prompt and is written about health metrics specifically. Both sides of
the ambiguity were reworded explicitly rather than left for the model
to infer -- full writeup in that repo's own CLAUDE.md. **This changes
the working theory from "probably just deploy lag" (what the earlier
entry assumed) to "a real prompt-wording bug, now fixed"** -- worth
keeping in mind that deploy-staleness isn't automatically the right
explanation just because other real issues that day happened to be
exactly that.

**Voice Chat, NOT yet fixed -- needs real data, not another guess**:
"when I go to reply to it, I hear the chime, but it's like it's not
hearing me. It only hears me on the very first ask." This is a
DIFFERENT, deeper symptom than the stale-event bug `turnActiveRef`
(two entries below) was built for -- that fix is still believed correct
on its own terms, but clearly isn't the whole story, since every turn
after the first is still failing to capture anything. Rather than ship
a third blind patch to this same loop, added `console.log('[VoiceChat]
...')` lines at every key point (startListening called, recognition
.start() actually invoked, and every result/error/end event with its
real content) -- these show up in the Metro terminal (the window
running `npx expo start --tunnel`). **Next step: have Darren trigger a
second Voice Chat turn, then read back what the terminal actually
shows** -- specifically whether `recognition.start()` is even reached a
second time, and whether any `result`/`error` event fires at all before
`end`. Remove this logging once the real cause is found.


## Third live-testing round: scrollbar flicker, unknown-device grouping; flagged a real OS-level Bluetooth pairing conflict, not yet acted on (2026-12-17)

Two more shipped fixes, same session:
- **Scroll indicator flashing ~twice a second.** `flashScrollIndicators()`
  was re-firing on every change to `foundDevices.length`, which during an
  active scan changes several times a second -- iOS has no "stay
  visible, never fade" native scroll-indicator mode, so repeatedly
  flashing it was the only way the earlier approach could even
  approximate "stay visible," which is exactly what read as flicker.
  Replaced with a plain hand-drawn track + thumb (measured via
  `onLayout`/`onContentSizeChange`/`onScroll`, no native indicator
  involved at all) -- always rendered once content overflows, thumb
  shrinks as more devices are found, no flash/fade logic anywhere.
- **"Plenty of unknown devices all over the place in a huge Bluetooth
  list."** Named/confirmed devices now sort ahead of every unresolved
  "Unknown device" -- safe because a device only ever moves groups ONCE
  (when its name actually resolves), unlike the earlier RSSI sort,
  which reshuffled continuously.

**Flagged, NOT acted on in code -- needs Darren to try something on his
end first.** Two things he reported in the same message both point at
the same real possibility: "I did not forget device on my iPhone. I
still have the R50 watch paired there, but ever since I went to forget
device in Matilda, it has yet to pop up in the Bluetooth menu again,"
and separately, Voice Chat capturing literally zero transcript when he
spoke his name into it ("it's like it didn't hear anything I said").
"Forget Device" in MATILDA only ever clears our own SecureStore-stored
id/token -- it was never going to touch the iPhone's own OS-level
Bluetooth pairing (Settings app), which Darren confirmed is STILL
active. A peripheral already bonded/connected to iOS at the system
level commonly reduces or stops its advertising (no need to advertise
once already connected to the OS), which would explain our app's scan
no longer finding it -- and if iOS still considers the watch a valid
connected Bluetooth accessory at the system level, that could also be
fighting with this session's own audio-routing fix (removing
'allowBluetooth' specifically to keep I/O off any Bluetooth accessory),
possibly explaining the silent mic. Both are plausible given real iOS
Bluetooth behavior, not confirmed -- **next step is for Darren to
forget/unpair the R50 Pro in the iPhone's own Settings > Bluetooth too,
then retest both the device scan and Voice Chat**, before guessing at
more audio-session changes blind.

**Iris still not using the first name** after the `controller.js` fix
from earlier this same session -- Darren re-tested and got the same "I
don't know your name" response. Given this is the same live deployed
AWS environment already flagged twice today for the exact same failure
mode (push-token 404, the clinician-console insight gap), this is very
likely a THIRD instance of the same deploy-staleness pattern (code
correct and pushed to git, dev-api container not yet rebuilt to
include it) rather than a new bug in the fix itself -- held with the
other two for the same AWS redeploy pass, not re-patched blind here.


## Second live-testing round: a real Voice Chat turn-guard bug, Bluetooth list stability, watch confirmation, and Iris's missing name (2026-12-17)

Darren's second pass testing both features from the same session.

**Voice Chat, real bug found by re-reading the whole loop**: "even though
keep on is selected, it backed out, and when I went back in, I spoke my
first name into it, and then it backed out again." All three native
speech-recognition events (`result`/`error`/`end` in `useVoiceChat.ts`)
only ever gated on `activeRef.current` -- true for the WHOLE session,
never checked whether a given event actually belonged to the CURRENT
turn. A trailing/delayed native event left over from a turn the JS side
had already finished handling (`continuous: true` + a fast
Keep-Listening restart is exactly the kind of timing this can happen
under) could still land in the `end` handler's empty-transcript branch
and end the ENTIRE session, even though a brand new turn had already
legitimately started -- same category of bug web's own CLAUDE.md history
needed a restart-counter for, just surfacing differently here, in a
state machine built from scratch rather than ported. **Fixed with a
per-turn liveness flag, `turnActiveRef`**: true only from the moment
`.start()` is actually called for a turn until that SAME turn's own
`end`/`error` has been processed once; any event arriving outside that
window is now ignored outright instead of being treated as real. Also
added a guard in `startListening` itself so a hang-up tap landing while
the go-ahead chime is still playing can no longer silently re-open the
mic right after.

**Bluetooth, three more real reports from the same session:**
- "The items are changing maybe twice per second... I'm just seeing a
  lot of movement." Real cause: the found-device list was re-sorting by
  RSSI on every throttled (400ms) commit -- but RSSI jitters by several
  dBm even for a perfectly stationary device, so this was visibly
  reordering rows live, under the user's thumb, while he was trying to
  read them. **Fixed by dropping the sort entirely** -- a `Map`'s
  iteration order is insertion order, and re-`.set()`ing an existing key
  does NOT move it, so the list is naturally stable (first-seen order)
  with zero extra bookkeeping once the sort is gone. Visual stability
  matters more here than "the strongest one happens to be first."
- "I don't know why the R50 Pro watch is not showing up in the list
  anymore. For all I know, it is, and it's one of the unknown devices."
  The bounded GAP-name-read fallback (3 candidates, added earlier this
  session) now ALSO discovers services during that same brief connection
  and checks for the Moyoung service UUID -- a certain, unambiguous
  answer ("Smartwatch (your watch)") whenever it succeeds, not a guess
  from signal strength, and it works even for a watch with no readable
  GAP name at all. Raised the resolution cap 3 -> 5 since this check is
  more valuable per attempt than a plain name read.
- "The cancel button at the bottom of Bluetooth needs to be a little bit
  more pronounced. It's not completely obvious." The shared
  `resetModalCancel` style (plain text, no border/fill) reads fine in the
  Reset Learning Progress modal next to a bold red confirm button, but
  here it's the ONLY control at the bottom of the screen -- needed to
  actually look like a button on its own. New `devicePickerCancel`/
  `devicePickerCancelText` styles give it a real bordered shape.

**Separate, backend fix (healthcare-ai-main, not this repo)**: Darren
also asked Iris to call him by his first name and got "you haven't
mentioned your name" -- confirmed as a real gap (nothing in the whole
coach pipeline ever told Iris the patient's own name, on web OR
mobile), fixed in `chatbot/controller.js` by threading the already-
fetched `firstName` (same DB row used for generation-tone's DOB) into
the system prompt. Full writeup in that repo's own CLAUDE.md.

`npx tsc --noEmit` clean on every mobile change. **Not yet re-confirmed
live** -- worth Darren specifically re-testing: a multi-turn Voice Chat
conversation with Keep Listening on actually continuing turn after turn
instead of closing after one exchange, the device-picker list holding
still instead of visibly shuffling, the real watch showing up labeled
once the resolver finds it, the Cancel button reading as an actual
button, and asking Iris to use his first name.


## BACKLOG (2026-12-17, held with the push-token deploy): clinician console not showing Darren's latest insight

Darren, mid-session, as a side note while testing Bluetooth/Voice Chat on
mobile: "the latest insight I'm seeing on the app is not in my account
on the clinician UI." Confirmed it's on the real deployed AWS clinician
console, not his local Docker stack. Checked both halves of the real
code in git -- both look correct: `clinician-export.service.js`'s
`getRecentInsights` queries the real `insights` table directly with no
caching, and `PatientDetail.tsx` already re-syncs the clinician's whole
roster on every patient-page mount (a 2026-12-02 fix for exactly this
kind of staleness). Since I can't check the live ECS task's actual image
tag or the clinician console's deployed bundle from here, this is most
likely the same class of gap as the push-token 404 earlier today (code
correct in git, deployed container/build may be older) rather than a new
code bug -- but not confirmed either way yet.

**Darren's explicit call: hold this with the push-token backend deploy,
keep going on mobile for now.** Next step whenever that AWS pass happens:
first try a plain reload of that patient's page (rules out "just a stale
already-open tab," free and instant); if the insight still doesn't show
up after that, check whether the deployed dev-api image and the
clinician console's deployed build are actually current, same investigation
needed for the push-token route.


## Device-picker polish pass: scroll cue, button uniformity, device naming (2026-12-17, same live-testing session)

Three small follow-ups from the same first live test, each confirmed
with Darren directly:

1. **Scroll indicator not visible until scrolling.** "You do not see the
   vertical scroll bar on the right side until you start scrolling...
   needs to be there as soon as the screen pops up." iOS only shows a
   ScrollView's indicator while actively scrolling by default. Added a
   ref on the device-picker's ScrollView + `flashScrollIndicators()`,
   fired once when the picker opens and again each time the found-device
   list grows mid-scan -- the standard native-app nudge for "there's more
   below" instead of waiting for the person to discover it. Also set
   `indicatorStyle="white"` + `persistentScrollbar` -- the default dark
   indicator thumb would be close to invisible against this card's dark
   background.
2. **"Pair & Sync" button inconsistent with the rest of the app.** "Too
   much border radius and is not as bright... as the setup two-factor
   authentication button in the security card underneath it." Same
   accent color either way -- the real difference was shape/scale: a
   small pill (`borderRadius: 999`, `paddingVertical: 6`, left-aligned)
   vs. `two-factor-section.tsx`'s full-width `borderRadius: 10`,
   `paddingVertical: 13` `actionButton`. New `pairSyncButton`/
   `pairSyncButtonText` styles mirror that button's values exactly.
3. **Most scanned devices showing "Unknown device."** Two separate real
   causes, fixed in two passes:
   - A device's advertising packet and its name-carrying scan-response
     packet often arrive as two separate radio packets. With
     `allowDuplicates: false` (the original setting), the OS only ever
     called the scan callback ONCE per device for the whole scan -- if
     that one call happened to land on the nameless packet (a real race,
     exactly why it "sometimes" flipped to the real name and sometimes
     didn't), there was never a second callback to pick up the name once
     the scan response actually arrived. Switched to
     `allowDuplicates: true` so later packets keep re-firing the
     callback, with a 400ms-throttled commit to React state (this can
     fire several times a second per nearby device) and a rule that a
     real name, once captured, can never be downgraded back to "Unknown
     device" by a later nameless sighting.
   - Still "a lot of unknown devices" after that -- a DIFFERENT, deeper
     gap: many BLE peripherals simply never include a local name in
     their advertisement at all (it's an optional field), so no amount
     of re-listening to advertisement packets helps for those. Added a
     bounded, serial fallback: for the first few still-connectable,
     still-nameless devices actually encountered (capped at 3, one at a
     time so it never competes with the live scan for the radio), briefly
     connect, read the standard Generic Access "Device Name"
     characteristic (`00002a00`, under service `00001800` -- a well-known
     GATT characteristic any peripheral can expose, nothing
     Moyoung-specific), then disconnect again so the device stays
     available to actually pick afterward. Deliberately capped, not
     applied to every nameless device seen -- connecting to a stranger's
     device even briefly isn't free, especially in a crowded area.

**Flagged to Darren, not something code can fix**: after "Forget Device"
and reopening the picker, he didn't see the watch's name show up again
at all. This could still be the same "never advertises a name"
situation above (in which case it should now at least appear as
"Unknown device" and be resolvable via the new GAP-read fallback, or
show its real name if the watch happens to expose GAP), but it could
also be a watch-side advertising-sleep behavior -- many BLE wearables
throttle how often they advertise once idle, and may need a wake (tap
the screen/a button) before they show up in a fresh scan again. Worth
specifically trying: wake the watch right before opening the picker,
and see whether it appears at all (named or not) this time.

`npx tsc --noEmit` clean on every change. **Not yet re-confirmed live**
-- same standing caveat as the rest of this Bluetooth work; worth Darren
re-testing a fresh scan (watch awake) and seeing whether its real name
now shows up, or at minimum whether fewer entries read "Unknown device."


## First live test of Bluetooth sync: real UX gaps fixed, plus two unrelated Ask Iris bugs caught in the same report (2026-12-17)

Darren paired the real R50 Pro successfully on the very first try (no
protocol-level bug hit, unlike the honest "treat this as a first draft"
caveat on the entry directly below -- the byte-level port held up). Four
real things came back from that one test, three fixed this pass:

**1. No feedback during the first pair-and-sync round trip -- fixed.**
"When I clicked pair, essentially nothing happened for like 5 or 10
seconds until it paired... put some type of spinner in there." Real gap:
`syncWatch()`'s log was only ever handed back as one complete array at
the very end, and the account-screen card only showed a connecting/
syncing UI inside the "already paired" branch -- `pairedDeviceId` doesn't
get set until a sync actually succeeds, so the WHOLE first connect-
>discover-services->several-protocol-round-trips window had nothing on
screen. Fixed two ways: `syncWatch()` now takes an `onProgress` callback
and streams every log line out live (not just at completion), and the
account-screen card checks `watchSync.syncing` FIRST, ahead of the
paired/unpaired branches, showing a spinner + the live log's own latest
line regardless of whether pairing has ever succeeded yet.

**2. No automatic background syncing -- real gap, not just a feel-good
ask.** "I need to know there is still automatic syncing taking place...
the user does not need to tap sync now... sync now is really just a
manual override." Confirmed: the original hook (`useWatchSync.ts`) had
no auto-resync logic at all -- it only ever synced on an explicit Pair &
Sync or Sync Now tap, the opposite of web's own `BluetoothSyncContext.tsx`
(mounted once at the app root, auto-resyncs every 5 minutes, syncs
immediately on mount). **Fixed by moving this out of a per-screen hook
into an app-root Context** (`src/context/WatchSyncContext.tsx`, replacing
`src/hooks/useWatchSync.ts` outright) -- same reasoning web's own fix
needed: a hook only runs its logic while its one screen happens to be
mounted. Mounted in `src/app/_layout.tsx` inside `AuthProvider` (so it
can gate every auto-sync attempt on `isAuthenticated`, never trying before
anyone's signed in) but outside `MatildaThemeProvider` (a text-size
change's full remount must never tear down the BLE manager/timers
mid-sync). Three real triggers, matching web's own 5-minute cadence plus
one mobile-specific addition:
- An immediate sync once a paired device is known and the user is
  authenticated (mirrors web's "silently reacquire + sync on mount").
- A plain 5-minute `setInterval` while the app is open (same
  `AUTO_RESYNC_INTERVAL_MS` as web).
- An `AppState` `'active'` listener -- added specifically because,
  unlike a desktop browser tab, React Native's own JS timers get
  throttled/suspended while the app is backgrounded, so the 5-minute
  interval alone can't be trusted to have kept firing across a real gap
  (phone locked, app switched away). This is the actual mechanism that
  makes "comes back synced without me tapping anything" true after a
  real gap, not just during one long continuously-open session.
Account-screen copy updated to state this plainly ("Syncs automatically
while MATILDA is open -- Sync Now just does it right now instead of
waiting"), and the Sync Now button no longer disables/spinners itself
(the new top-level syncing banner covers that now, for both a manual tap
and a background auto-sync tick).

**Real, honest limitation this still can't get around, same as web's own
version**: this only runs while the app is open in the foreground. There
is no way to keep a BLE GATT connection alive from a backgrounded RN app
without a much bigger (and battery-costly) background-mode setup, which
hasn't been asked for.

**3 & 4. Two Ask Iris / Voice Chat bugs, caught mid-session while working
on the above, same live phone:**
- **"Iris is closing early, after maybe 1 second of pressing the
  button."** Root cause, confirmed by re-reading `useVoiceChat.ts`
  (2026-12-16's own continuous-mode rewrite): the single shared silence
  timer used `voiceChatSilenceMsRef` (the real, Settings-configurable
  1000-3000ms value) for BOTH the wait for the person to start talking
  in the first place AND an ongoing mid-sentence pause once they
  already have -- and there simply wasn't enough real time between
  pressing the button and the mic genuinely engaging (permission check,
  two audio-session negotiations, the full go-ahead chime playing out)
  for a real word to land before even the upper end of that range
  elapsed, let alone the low end. This is the exact same "waiting for
  the first word vs. an ongoing pause" conflation web's own CLAUDE.md
  history already documents hitting and fixing once (the
  "repeating-every-2-2.5s loop" entry) -- same fix ported here: a
  separate, longer `INITIAL_WAIT_MS` (5000ms, matches web's own
  `VOICE_CHAT_INITIAL_WAIT_MS` exactly) used until real speech has
  actually been heard this turn (new `hasHeardSpeechRef`, reset false
  at the top of every `startListening` call, flipped true the moment a
  `result` event carries real text), falling back to the short
  Settings-configurable value only once speech has genuinely started.
  Also dropped a real, redundant `forceSpeakerRoute()` call sitting in
  `toggleVoiceChat` -- `startListening()` (called right after,
  unconditionally) already does the exact same thing as its own first
  action, so the one in `toggleVoiceChat` was pure extra native
  round-trip latency on the press-to-listening path, not a second real
  effect -- removing it means less dead air before the mic genuinely
  engages, on top of the timer fix itself.
- **"The chime in, chime out is coming through the watch, as weird as
  that is."** Confirmed real, not imagined: the forced-speaker-route
  `categoryOptions` included `'allowBluetooth'` -- the exact
  `AVAudioSessionCategoryOptions` flag that permits the session to route
  audio to a connected Bluetooth accessory instead of the speaker. Now
  that the R50 Pro is BLE-paired (same underlying system Bluetooth
  connection as any classic audio profile it might expose), iOS had a
  real eligible Bluetooth route to send audio to, and did. Removed
  `'allowBluetooth'` entirely -- Darren's stated goal has always been
  speakerphone, not routing to any connected Bluetooth accessory
  (headset or otherwise). Fixed the other half too, found while reading
  the same code: the stop-listening and ended chimes never had the
  route re-forced before playing at all (only the go-ahead chime and
  the TTS reply path did) -- by the time either of those fired,
  recognition's own internal session setup (which can reset the route,
  per this file's own long-standing header comment) had already run.
  Both now force the route immediately before playing, same discipline
  as every other audio moment in this file.

`npx tsc --noEmit` clean on every change. **Not yet re-confirmed live**
-- worth Darren specifically re-testing all four: a fresh pair-and-sync
shows a spinner + live progress text from the first second, leaving the
app and coming back later shows a sync having happened on its own
(check "Show sync details" / the Last Synced line), Voice Chat no longer
closes almost immediately after pressing the button, and all three
Voice Chat chimes (go-ahead, stop-listening, ended) come through the
phone's own speaker now, not the watch.


## Bluetooth watch pairing + sync built -- the last native-module-batch item, untested against real hardware (2026-12-17)

Darren, after confirming "move on to Bluetooth now, deploy backend later"
for the push-token 404: this was explicitly flagged as "a very heavy
lift" when he first raised it, and it's the one item in the whole
backlog that genuinely can't be verified without a real BLE radio + a
real watch in the room -- unlike every other item this cycle (2FA, Reset
Learning Progress, theme, text-size, Voice Chat dictation, file upload,
push plumbing), which typechecked clean and are reasonably confident
first passes, this one is a first draft in the most literal sense.

**What it is**: a direct, byte-for-byte port of web's own
`front-end/src/utils/watchBluetooth.ts` (the Moyoung smartwatch BLE
protocol, itself reverse-engineered from Gadgetbridge's driver and
live-debugged against Darren's real R50 Pro across several 2026-10/2026-11
sessions -- wrong heart-rate command, wrong step byte offset, a watch
that doesn't advertise its service UUID in the plain advertisement, all
documented in that file's own comments and in healthcare-ai-main's
CLAUDE.md). Nothing about the wire protocol changes here -- same
constants, same packet framing, same per-feature decode math for steps/
heart-rate/sleep-stage/stress -- only the BLE I/O layer changes, since
mobile has no Web Bluetooth API and uses `react-native-ble-plx` instead.

**New files**:
- `src/utils/bleBase64.ts` -- pure-JS base64<->bytes + UTF-8 decode. No
  dependency on a global `Buffer`/`atob`, since Hermes doesn't
  guarantee either is present; this keeps the protocol code portable
  and testable (`npx tsc --noEmit`) without a real device.
- `src/utils/watchBluetooth.ts` -- the actual protocol port.
  `WatchBleSync` (packet reassembly + command/response round-trips) is
  rewritten against `react-native-ble-plx`'s `Device` methods
  (`writeCharacteristicWithoutResponseForService`/
  `monitorCharacteristicForService`, operating directly on
  serviceUUID+characteristicUUID strings rather than first fetching
  Characteristic objects) instead of the Web Bluetooth API's GATT
  characteristic objects. Every decode function (`fetchV2WorkoutHeartRate`,
  `fetchPastHeartRateHistory`, `fetchSleepStageHistory`,
  `fetchStressHistory`, `syncWatch`) is otherwise an unchanged copy of
  web's own logic.
- `src/hooks/useWatchSync.ts` -- owns the `BleManager` lifecycle (one
  module-scope instance, per the library's own guidance), Android
  runtime-permission requesting (`BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT`
  on API 31+, `ACCESS_FINE_LOCATION` below that -- genuinely untested,
  Darren's phone is an iPhone), a scan-and-pick-by-name fallback (same
  real quirk web's own file documents: most watches don't put their
  full service list in the plain advertisement, so filtering by UUID
  finds nothing -- the UI shows every nearby device sorted by signal
  strength and lets the person pick), paired-device persistence via
  `expo-secure-store` (NOT a backend pairing token -- this mirrors
  web's own in-browser "Pair & Sync (Chrome Bluetooth)" flow, which
  reuses the same Cognito session already authenticating every other
  screen, not the separate Python/Task-Scheduler auto-sync path that
  needs its own device token), and the actual `POST
  /api/devices/dafit-import` call.
- `src/components/account-screen.tsx` -- new "My Devices" card
  (replacing this file's own long-standing "out of scope" note at the
  top): paired-device display with Sync Now + Forget Device, or a Pair
  & Sync button + device-picker Modal when nothing's paired yet; a
  last-synced line distinguishing this app's own syncs from a desktop-
  browser sync or the unattended script; an expandable raw sync-log
  viewer (mirrors web's own "Show sync details" -- this protocol is
  finicky enough that seeing the actual per-command log matters more
  here than almost anywhere else in the app).
- `src/api/client.ts` -- `apiPost` now takes an optional third
  `extraHeaders` param (needed for `X-Sync-Trigger`).

**Backend (healthcare-ai-main) change, tiny and additive**: 
`devices.controller.js`'s `importDaFitExport` now also recognizes
`X-Sync-Trigger: mobile-bluetooth` as its own distinct `device_sync_log`
source (alongside the existing `browser-bluetooth`/`auto`/`manual`), so
"last synced" can tell a mobile-app sync apart from a desktop-browser
one. No schema change -- `device_sync_log.source` is a plain TEXT
column. Committed/pushed to `origin/main`
(`3b34e9b`); propagated to `peterorigin` as its own branch,
`mobile-bluetooth-sync-trigger` (a direct push to `my-new-branch` was
blocked by this session's own safety classifier as looking like an
overwrite of someone else's branch -- same shape as the push-token
PR-branch workaround from the entry above -- the actual PR itself still
needs opening:
`https://github.com/myoolala/matilda/pull/new/mobile-bluetooth-sync-trigger`).

**Real limitation carried over from web's own version, on purpose, not
a shortcut**: this only runs while the app is open and in the
foreground. There is no way to keep a BLE GATT connection alive from a
backgrounded React Native app without a much bigger (and battery-
costly) background-mode setup, which hasn't been asked for -- same
honest tradeoff web's own CLAUDE.md documents for its Chrome-Bluetooth
sync.

**NOT YET TESTED AGAINST REAL HARDWARE -- this is the single biggest
caveat of this whole session.** `npx tsc --noEmit` is clean, and the
protocol logic is a careful line-for-line port of code that's already
proven correct on web, but:
- `react-native-ble-plx`'s exact behavior for scanning without a
  service-UUID filter, connecting, and sustained
  write/notify round-trips against this specific watch has never been
  exercised once.
- The scan-and-pick-by-name fallback UI has never been seen with a
  real nearby device list.
- Android permission requesting is unverified end to end (Darren's
  phone is an iPhone, so iOS is the only platform that will actually
  get tested).
- The existing EAS dev-client build (the one from earlier today) should
  already have the `react-native-ble-plx` native module compiled in,
  since it was part of the same `expo install` batch as
  `expo-notifications`/`expo-document-picker`/`expo-image-picker`
  that triggered today's required rebuild -- so this should NOT need
  yet another EAS build to test, just opening the app and trying it.
  Worth confirming this assumption first thing, before assuming
  anything else is broken if "My Devices" doesn't show up at all.

**Next session's real next step**: a live debugging pass with Darren's
actual phone and watch in front of him, the same way web's own version
needed several rounds (wrong command ID, wrong byte offset, the
service-UUID-advertisement quirk) before it worked. Treat the first
attempt as diagnostic, not as a verification that this "should just
work" -- read back whatever the sync-log viewer shows on a failed/
partial attempt before guessing at a fix.


## New EAS build cycle: real troubleshooting history for next time (2026-12-17)

First new build since the original 2026-12-15 one, needed to actually
exercise last night's 4 new native modules. Real, non-obvious issues
hit along the way, worth keeping so a future session doesn't
re-diagnose the same things from scratch:

1. **`npm install` has to actually run before anything else.** Darren
   hit `PluginError: Failed to resolve plugin for module
   "expo-document-picker"` first thing this morning -- simply because
   `npm install` was never run after last night's `package.json`
   change. Fixed by running it.
2. **A JS-only fix (npm install) can't paper over a missing native
   module.** Even after `npm install`, the app crashed instantly on
   launch with `Cannot find native module 'ExpoPushTokenManager'` --
   `settings-screen.tsx` imports `push-notifications.ts` at module
   scope, which imports `expo-notifications`, which needs REAL
   compiled native code the OLD dev-client binary (from the 2026-12-15
   build) never had. No amount of `npm install`/Metro restart fixes
   this -- a new EAS build is the only path once a new native module is
   actually wired into a screen that's on the app's critical load path
   (here, Settings is loaded by the main drawer/navigation shell on
   every launch, not just when visiting that screen).
3. **The EAS login session doesn't survive a container/session
   reset.** Had to redo the `eas login --device --non-interactive`
   device-code flow this morning (a fresh `https://expo.dev/oauth/
   device?user_code=...` link) -- yesterday's approval didn't persist.
4. **The FIRST `eas-cli build ... --non-interactive` call silently
   never submitted anything.** It got cut off mid-run when a message
   arrived and the call got moved to a background task -- `eas-cli
   build:list` afterward still showed only the 2026-12-15 build, no
   new one, confirming nothing had actually reached EAS's queue.
   Lesson: after kicking off a build, verify with `eas-cli build:list
   --json` that a NEW build id actually exists before assuming it's
   running -- don't trust a command that got interrupted mid-flight.
5. **The real resubmitted build (`b722f4ab-...`) failed on a genuinely
   new, fixable issue**: `XCODE_BUILD_ERROR` -- "Provisioning profile
   ... doesn't include the Push Notifications capability" /
   "doesn't include the aps-environment entitlement." Adding
   `expo-notifications` requires the Apple Developer App ID to have
   the Push Notifications capability enabled AND a regenerated
   provisioning profile with the `aps-environment` entitlement --
   neither existed yet since the original profile predates this
   package. `eas build --non-interactive` can't fix this on its own
   (no interactive prompt to confirm an Apple-account-level
   capability change) -- a plain `npx eas-cli build --profile
   development --platform ios` (interactive) run, with Darren
   answering the prompts himself (logging into his real Apple
   Developer account so EAS could sync the capability + regenerate
   the profile + generate a new APNs key), is what actually fixed it.
   **Deliberately did NOT pipe `yes` into the interactive prompts to
   force this through non-interactively** -- these specific prompts
   modify Darren's real Apple Developer account (enabling a
   capability, generating a push key), which is exactly the kind of
   account-level change that should go through him directly with his
   own yes/no, not get auto-confirmed by a script.
6. **Installing the new build over the old one silently did nothing
   the first two tries** (tapped the expo.dev install link/QR,
   "Install" button on the page visibly did nothing). Real, known iOS
   OTA-install quirk: reinstalling over an app whose provisioning
   profile just gained a new capability can silently fail without any
   error shown. Fixed by deleting the existing MATILDA app from the
   phone first, then reinstalling fresh from the same link -- worked
   immediately.
7. **Fresh install, familiar last step**: new build's dev client still
   needed the same "Enter URL manually" workaround as every session
   before it (`npx expo start --tunnel`'s printed `exp://...` URL,
   pasted in rather than relying on network auto-discovery) -- not a
   new issue, just the same standing network quirk recurring on a
   fresh binary.

**Confirmed working live on the new build**: My Documents file upload
(`expo-document-picker`) -- a real file picked, uploaded, and showing
in the list. **Confirmed real, flagged gap, not a new bug**: toggling
"Push Notifications (This Device)" in Settings gets a 404 on
`POST /api/user/push-token` -- that route only exists in the
`healthcare-ai-main` GitHub repo so far (see this repo's own
2026-12-16 entry), the actual live `patient-dev.matildawellness.com`
backend hasn't been redeployed with it yet. Darren's explicit call:
leave this as a known gap, handle the real dev-api redeploy (rebuild +
ECR push + Fargate task update) as its own separate pass, not today's
mobile work. Bluetooth pairing is next.

## Native-module batch, part 1: file upload + push-notification plumbing; two scope corrections; Bluetooth pairing still pending (2026-12-16)

Darren confirmed native-module batch next (Bluetooth pairing, file
upload, push notifications, profile photo), Spanish i18n after. Four
new dependencies added via `npx expo install` (exact resolved versions
below) -- `expo-document-picker`/`expo-notifications`/
`expo-image-picker`/`react-native-ble-plx`, plus matching permission
strings and config-plugin entries in `app.json`. **Darren needs to run
`npm install` natively on his own machine before the next EAS build**
(standing convention -- `node_modules` never goes through the device
bridge).

**Two real scope corrections, found before building anything, not
guessed around:**
- **Profile photo -- not a real parity gap.** Confirmed by reading
  web's `AccountManagement.tsx` and the backend's `user` module in
  full: there is no profile-photo field, upload endpoint, or UI
  anywhere on web. The earlier backlog note calling this a gap was
  itself wrong -- there's nothing to port. Skipped, per Darren's
  explicit confirmation. `expo-image-picker` is still installed (zero
  cost, already resolved) in case a genuinely new (not-parity) photo
  feature is wanted later.
- **Push notifications -- real, but NOT a web-parity port.** Web only
  ever had email notifications (Settings' three toggles, sent via
  SES) -- no native push of any kind to port. A full mobile push
  feature needs real NEW backend work (storing a token, and deciding
  what server-side event should actually trigger a send), which is a
  bigger product decision than "port what web has." Darren's explicit
  scope call: mobile-side plumbing only for now.

**File upload, My Documents -- real, closes an explicitly-flagged
gap.** New Upload button next to the existing "+" (Plus) button opens
the phone's own file picker (`expo-document-picker`), reads the
chosen file's bytes as base64 via `expo-file-system`'s `File` class
(already used elsewhere in this file for downloads), and POSTs
`fileData`/`fileMimeType` on the same real `POST /api/health-records`
endpoint web's own file-upload path already uses -- no backend change
needed, that BYTEA storage already exists and already accepts base64
on create. Title defaults to the file's own name, category to
whichever tab is active. **Found and fixed a real, pre-existing bug
while in this file**: `openNew()`'s default date was
`new Date().toISOString().slice(0, 10)` -- the exact UTC-conversion
timezone bug web's own CLAUDE.md has already documented and fixed app-
wide elsewhere (an evening entry rolls onto tomorrow's date). Replaced
with the same local-date `formatDateStr` helper every other screen in
this app already uses.

**Push-notification registration -- mobile-side plumbing, confirmed
scope with Darren.** New `src/utils/push-notifications.ts`
(`registerForPushNotifications()`) requests permission, obtains this
device's real Expo push token (`expo-notifications`, using the real
EAS `projectId` already in `app.json`), and POSTs it to a NEW backend
endpoint. **Backend change, `healthcare-ai-main`** (separate repo,
same session): new `expo_push_token` column on `users`
(`2026-12-16-add-expo-push-token-to-users.js`), new
`updateExpoPushToken(sub, token)` in `user.service.js` (a small,
targeted UPDATE, not the big profile-upsert `updateUser()`), new
`POST /api/user/push-token` (`user.controller.js#savePushToken` +
`user.routes.js`). Pushed to that repo's `origin/main`
(`5d19a61`/`1609c5e`); propagated to `peterorigin` as a PR branch
(`push-token-mobile`, since this is new feature work, not a hotfix) --
the actual PR still needs opening at
`https://github.com/myoolala/matilda/pull/new/push-token-mobile` (no
`gh` CLI available from this session's device bridge to do it
directly). **Deliberately NOT built**: anything that actually SENDS a
push. No server-side trigger (the daily insights job, a missed-log
reminder, anything) reads this column yet -- that's real, separate
follow-up work, a product decision about what should fire a push, not
bundled into this pass.

**New "Push Notifications (This Device)" toggle in Settings** (per
Darren's explicit placement -- "push settings... can live in Settings
in the app"), at the top of the Notifications section, above the
three real email toggles -- device-local state (SecureStore), not a
backend `settings` field, since it's literally "has THIS phone
registered," not an account-wide preference. Turning it on calls the
registration flow above; turning it off is local-only (no
unregister call exists, nothing sends a push through the stored token
regardless).

`npx tsc --noEmit` clean across the whole app. `node --check` clean on
all 3 changed backend files + the new migration (healthcare-ai-main
side) -- that migration has NOT been run against a real database yet.

**Still pending in this batch, explicitly not started**: Bluetooth/
device pairing (the original ask that kicked off this whole session --
porting web's 761-line Moyoung BLE watch-sync protocol
(`watchBluetooth.ts`) to React Native via the newly-added
`react-native-ble-plx`). Confirmed `react-native-ble-plx` resolves
clean for this SDK (`^3.5.1`) and its config plugin is wired into
`app.json`, but the actual pairing/sync code hasn't been written yet.
Flagging honestly, not quietly: this is the one item in the whole
backlog that genuinely CANNOT be verified without live hardware (a
real BLE radio, a real watch nearby) -- every other change this
session was either pure UI/logic (typecheck-verifiable) or, at worst,
needed live confirmation of a timing/audio detail. A translated BLE
protocol built blind, with zero ability to test the actual radio
handshake, packet framing, or the watch's real responses, should be
treated as a true first draft needing a live debugging round with
Darren and the real watch in hand -- not a "should just work" port,
consistent with how every actual BLE fix in this project's history
(see `healthcare-ai-main`'s own CLAUDE.md) has needed at least one
live-device correction pass.

## Voice Chat: manual dictation mode + real Settings-configurable silence-length (2026-12-16)

Closes the last two Ask Iris gaps flagged in the parity backlog: web's
separate "tap mic, speak, fill the text box, decide yourself when to
send" mode (distinct from full Voice Chat), and Voice Chat's own
Settings-page pause-length slider, which previously had nothing to
attach to on mobile (`useVoiceChat.ts` ran `continuous:false`, the
OS's own natural end-of-speech detection, with no exposed tunable
duration at all).

**Voice Chat's silence timer is now real.** Switched
`useVoiceChat.ts` from `continuous:false` to `continuous:true` + a
hand-rolled silence timer, armed on turn start and re-armed on every
`result` event, reading a real `voiceChatSilenceMsRef` (1000-3000ms)
that the hook fetches from the SAME real backend field
(`voiceChatSilenceMs` via `/api/settings`) web's own Settings slider
already writes -- this hook only reads it, Settings screen owns the
actual save, so the two naturally stay in sync without any new wiring
between them.

Worth being explicit about the real risk here, not glossing over it:
switching `continuous` mode reintroduces the EXACT category of problem
(`continuous:false` was deliberately chosen to sidestep in the first
place, per this file's own earlier comment) that caused web's own
multi-session restart-storm history. Confirmed before making this
change that mobile's simpler state machine is safe from that
specific bug class by construction: mobile's `'end'` handler has
always called `stopVoiceChat()` outright on an empty transcript
(never silently restarted the turn the way web's early, buggy version
once did) -- so there's no restart-on-silence path here for a short
timer to spin into a loop, and a single uniform timer value (no
separate "longer initial wait" split, which web's own history needed)
is safe. The chime/speaker-routing fixes from earlier today
(`startListening`'s own forceSpeakerRoute+chime-then-start ordering,
`stopVoiceChat`'s closing chime) are both completely untouched by this
change -- the timer only decides WHEN `.stop()` gets called, never how
listening starts or how a session ends.

**Manual dictation mode, built from scratch** in `coach-chat-panel.tsx`
directly (not inside `useVoiceChat.ts` -- that hook's state machine is
specifically the auto-send conversational loop, a different shape from
"just fill the box and let the person decide"). A new mic button sits
between the text input and Send, matching web's layout. Tap to start:
requests mic permission, starts `continuous:true` recognition, shows
the live transcript in the input box (preserving whatever was already
typed underneath it), and auto-stops after the same fixed 5-second
silence web's own `MANUAL_MIC_SILENCE_MS` uses (never
Settings-configurable on web either -- only Voice Chat's own pause
length is). Tap again, or let it time out, to stop -- unlike Voice
Chat, nothing auto-sends; the person reviews/edits the dictated text
and taps Send themselves, same as web.

Both modes call the same global `ExpoSpeechRecognitionModule`, so
they're mutually exclusive by construction: each side's event handlers
gate on their own "am I the one who started this" ref (`activeRef` in
useVoiceChat, `dictatingRef` here), same discipline web's single
shared `recognitionRef` always needed, and the mic button is disabled
whenever Voice Chat is active (and the text input already disables
itself during Voice Chat, now also during dictation).

**Settings screen** gained a "Voice Chat Pause Length" stepper
(-/+ 500ms buttons, 1.0s-3.0s, reusing the real `voiceChatSilenceMs`
field already returned by `/api/settings`) -- built as a stepper
rather than a drag slider since no slider dependency is installed;
real range and precision either way.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren -- this is
the one change this session that's genuinely risky to verify without a
physical device (a continuous-mode silence timer behaving correctly
depends on real mic/OS timing, not something a typecheck can confirm).
Worth him specifically testing: a full Voice Chat conversation at the
default pause length, changing the pause length in Settings and
confirming Voice Chat actually waits that long before replying, and a
full manual-dictation round (tap mic, speak, watch the box fill in,
tap Send).

## Theme system (full 6-palette port) + app-wide text-size scaling -- the two biggest remaining non-native-module gaps, closed (2026-12-16)

Darren confirmed the full 6-palette port (not a simplified System/
Light/Dark reinterpretation) when asked directly. Both items were
previously flagged as cross-cutting, deliberately-deferred gaps
touching nearly every screen in the app -- here's the real
architecture built for each.

**Theme system.** `constants/theme.ts` gained `THEMES` (Ocean/
Midnight/Forest/Sunset/Nord/Dracula, web's own literal hex values,
copied verbatim from `utils/theme.ts#THEMES`) and
`resolveThemePalette(themeId)`, which expands a theme's 4 web-defined
colors (`primary`/`secondary`/`background`/`text`) into the full
8-token shape every screen already uses (`text`/`background`/
`backgroundElement`/`backgroundSelected`/`textSecondary`/`accent`/
`accentDim`/`cardBorder`). Two real decisions worth knowing:
- `textSecondary` stays the SAME brightened value for all 6 themes --
  confirmed by reading web's own `index.css`, `applyTheme()` only ever
  touches 4 CSS custom properties; text-secondary and card borders are
  fixed regardless of which theme is active on web too, not something
  invented here.
- Ocean specifically is hardcoded to today's exact, already-approved
  hex values (not run through the derivation math) -- zero risk of
  shifting the one theme that's been through many rounds of live
  visual tuning this session. The other 5 (brand new, no existing
  approved look to protect) derive `backgroundElement`/
  `backgroundSelected` via a `lighten()` helper and `cardBorder` via
  `hexToRgba(primary, 0.28)` -- confirmed that formula against Ocean's
  own real `cardBorder` literal, not approximated.

New `context/ThemeContext.tsx` (`ThemeProvider`/`useAppTheme()`)
replaces every real screen's own `const scheme = useColorScheme() ??
'dark'; const colors = Colors[scheme];` pair -- 16 files touched
(all 14 real screen components + `app/index.tsx` + `navigation/
MatildaDrawer.tsx`), each swapped for `const { colors } =
useAppTheme();`. Web has no light theme and no device-driven light/
dark concept at all, so the app's own color theme no longer follows
the phone's system appearance setting -- one of 6 named dark palettes,
picked explicitly in Settings, persisted via SecureStore, defaulting
to Ocean. `TealGlow` (hardcoded to Ocean's own teal) got a companion
`tealGlowFor(color)` so the drawer's glowing hamburger button and
featured buttons glow in whichever theme's own accent is active, not
always teal.

**Text-size scaling.** Web scales the whole page via one CSS custom
property (`--text-zoom`); React Native has no equivalent, and this
app's ~16 screens each declare dozens of literal `fontSize` numbers in
their own `StyleSheet.create()` calls -- threading a multiplier through
every single one individually would be an enormous, high-risk
mechanical rewrite. Real, deliberate choice instead: new
`components/scaled-text.tsx` exports a drop-in `Text` replacement
(same name, so the only change needed anywhere is the IMPORT line, not
any JSX) that reads the active `fontScale` from `useAppTheme()` and
multiplies whatever fontSize a given Text element already had
(defaulting to RN's own 14 if none was set). Every real screen's
`import { Text } from 'react-native'` was swapped for `import { Text }
from '../components/scaled-text'` -- 16 files again, plus
`trend-line-chart.tsx` (a shared sub-component `charts-screen.tsx`
uses, found via a full sweep for any remaining `Text` import from
`'react-native'` across real files). `fontScale` matches web's
TEXT_ZOOM percentages exactly (small 90%, medium 100%, large 115%),
persisted via SecureStore.

One real technique worth flagging honestly, not quietly: changing
`textSize` forces a full remount of everything inside
`MatildaThemeProvider` (a `key={textSize}` on a wrapping `View`) -- the
only reliable way to guarantee every ALREADY-MOUNTED Text instance
picks up a new scale, since nothing else would cause existing screens
to re-render just because a module-level value changed. (An earlier
attempt at monkey-patching RN's own `Text.render`, the classic
approach for this exact problem in older React Native, turned out to
be a dead end on this RN version -- confirmed by reading
`node_modules/react-native/Libraries/Text/Text.js`: modern RN's `Text`
is a plain function component with no static `.render` method to
patch at all. Abandoned before it shipped, in favor of the
`scaled-text.tsx` approach above.) To make sure this remount never
touches real auth state, `AuthProvider` was moved OUTSIDE
`MatildaThemeProvider` in `app/_layout.tsx` (previously nested inside
it) -- a text-size change now only remounts the themed UI below
`AuthProvider`, never the session itself.

**Settings screen**: new "Appearance" section (a 6-card theme grid,
each a small preview swatch + name, the active one outlined in its own
accent) and "Display Settings" section (Small/Medium/Large, same
3-button-group pattern the existing language picker already uses) --
both ahead of Notifications, matching web's own section order.

`npx tsc --noEmit` clean across the whole app after this pass (both
changes touched the same ~16-17 files, verified together). Not yet
live-confirmed by Darren -- worth him specifically checking: every
screen renders correctly under at least 2-3 of the 6 themes (not just
Ocean), text actually gets visibly bigger/smaller at Large/Small, and
the hamburger/featured-button glow changes color when the theme does.

## Account: Reset Learning Progress, closing the one gap left from the 2026-12-15 Learning Progress port (2026-12-16)

Darren asked for a wider pass today ("let's tackle all of these" across
the native-module/architecture/smaller backlog) -- this is the first
item picked up. Web's AccountManagement.tsx has a "Reset Learning
Progress" action (password-reverified, restarts Matilda's 30-day
learning clock) that the 2026-12-15 Learning Progress port deliberately
scoped out as its own follow-up. Built now.

**New `verifyPassword(email, password)` in `src/api/auth.ts`** -- a
real Cognito `InitiateAuth` (`USER_PASSWORD_AUTH`) check, same approach
web's own `utils/cognitoMfa.ts#verifyPassword` uses, deliberately
NOT going through `login()`/`storeTokens()` -- this must never touch or
rotate the actual signed-in session, it only confirms the password
checks out (a token pair OR any further challenge both count as
"correct," matching web's own reasoning for MFA-enabled accounts).

**`account-screen.tsx`**: a "Reset Learning Progress" button under the
existing progress card opens a real confirmation `Modal` (password
field, inline error, Cancel/"Yes, Reset") -- `handleResetLearningProgress`
verifies the typed password against the real Cognito check above, and
only then calls the same real endpoint web uses
(`POST /api/insights/learning-progress/reset`), refreshing the
progress bar from the response. No logged health data is touched by
this action, same as web -- only the learning-progress clock moves.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren.

## Follow-up to the Voice Chat chimes: "go ahead" was routing through the earpiece, not the speaker (2026-12-16, same thread)

Darren, live, right after the chimes above shipped: "while Iris is
hanging up, I hear the chime through the speakerphone, but the initial
chime... is coming through the earpiece. It's 2 separate volume
controls." Real, confirmed bug, not a misperception -- and the same
root-cause family this file's own earlier entries already fought for
Iris's spoken replies (the "sounds way too quiet... going through the
earpiece instead of speakerphone" fix, 2026-12-15).

**Cause**: `startListening` fired `playStartListeningChime()` and then
called `ExpoSpeechRecognitionModule.start()` essentially in the same
tick. `start()` configures its own recording AVAudioSession on iOS --
exactly the same route-reset this file's own header comment already
documents for playback -- and since starting an audio player and its
sound actually coming out of the hardware aren't the same instant, the
recognition module's session setup could steal the route back before
the chime had genuinely finished sounding. The "closing" chime never
had this problem, since nothing calls `recognition.start()` after it --
which is exactly why Darren heard one through the speaker and the other
through the earpiece.

**Fixed, two parts**:
- `chime.ts`'s `playChime` now returns a promise that resolves once
  playback has GENUINELY finished (via the same `playbackStatusUpdate`/
  `didJustFinish` listener already used elsewhere in this app for TTS
  playback), instead of firing and forgetting.
- `startListening` (now `async`) re-forces the speaker route
  immediately before the chime (not relying on whatever route happened
  to already be active -- same "re-apply before every playback"
  discipline the TTS path already follows), then genuinely `await`s the
  chime's playback-finished promise BEFORE calling
  `ExpoSpeechRecognitionModule.start()` at all -- so the chime is
  guaranteed to have already finished sounding, in the speaker route,
  before anything gets a chance to reset it out from under it.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren.

## Voice Chat chimes: never existed on mobile, now built from scratch (2026-12-16)

Darren: "the chime in / chime out for talking to or closing out Iris is
not present. Can we stitch that in?" Confirmed these never existed on
mobile at all -- web's three audio cues (`CoachChatPanel.tsx`'s
`playStartListeningChime`/`playStopListeningChime`/
`playVoiceChatEndedChime`, documented at length in that app's own
CLAUDE.md across several 2026-11-17/11-18 entries) are synthesized live
with the Web Audio API, which doesn't exist in React Native -- nothing
to port 1:1, this needed a real equivalent built from the ground up.

**New `src/utils/chime.ts`**: generates the same three cues as plain
16-bit PCM mono WAV files -- same frequencies, durations, and volume as
web (`[660,880]`/90ms "go ahead", `[440]`/140ms "closed",
`[880,660]`/90ms "closing", all at volume 0.12), including the same
exponential-decay envelope within each tone web's
`gain.exponentialRampToValueAtTime` produces, so a tone fades instead
of clicking off at its cutoff. Each one is written once to a real file
in the OS cache directory via `expo-file-system`'s `File` API (same
module already used for document downloads), cached by key so it's
synthesized at most once per app session, then played with
`expo-audio`'s `createAudioPlayer` -- the exact same module Voice
Chat's own TTS replies already use, so the audio-session/routing story
was already proven working, nothing new to debug there.

**Wired into `useVoiceChat.ts`** at the same trigger points as web's
own `recognition.onstart`/`onend`/session-end logic:
- `playStartListeningChime` -- every turn, from inside `startListening`
  (covers the initial tap and every resumed "Keep Listening" turn).
- `playStopListeningChime` -- the ordinary "this turn has a real
  transcript and is about to be sent" case inside the `'end'` event
  handler.
- `playVoiceChatEndedChime` -- moved inside `stopVoiceChat()` itself
  (gated on `wasActive`, so a defensive/no-op call -- e.g. the unmount
  effect -- never fires a stray chime), so it fires exactly once for
  every real way the session ends: the manual toggle-off, the
  no-transcript branch, the error handler, and the keepListening-false
  branch after a reply finishes. The no-transcript branch deliberately
  skips `playStopListeningChime` -- same split web's own comments call
  out explicitly, so a session close is never double-chimed with both
  cues.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren -- worth him
specifically testing a full Keep Listening round (should hear "go
ahead" -> speak -> "closed" -> Iris replies -> "go ahead" again) and a
manual stop/no-speech-timeout (should hear the descending "closing"
tone, not the plain "closed" one).

## Header: real extra height, not another margin nudge, for the menu-icon-to-divider gap (2026-12-16)

Darren, live, after the earlier marginTop/marginBottom nudge on
`HeaderMenuButton` (documented inline in that function already): still
too close to the divider below the header, wants more padding around
it.

**Real limit of the earlier fix, found this round**: React Navigation's
default header is a FIXED-height box (44pt content height on iOS, 56dp
on Android, plus the safe-area inset on top) -- `headerLeft` is
vertically centered and clipped within that fixed box. A margin on the
button only repositions it inside the same cramped space; it can't add
real additional room, which is exactly why the earlier nudge wasn't
enough.

**Fixed**: `MatildaDrawer.tsx` now computes a real, explicitly taller
`headerStyle.height` (`insets.top + (44 or 56 per platform) + 16`) via
`useSafeAreaInsets()`, instead of relying on the default. Since the
icon is still vertically centered within this new, genuinely bigger
box, the extra 16pt reads as real breathing room both above and below
it, not just a shift.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren.

## Login screen: fixed stacked double-padding squeezing input width (2026-12-16, same day as the parity pass above)

Darren, live, right after the parity pass: "the previous screen looked
better... maybe because it's truncating the username... widen the
boxes." Real cause: the new card added its own `paddingHorizontal` on
top of `scrollContent`'s, stacking two full padding layers
(`Spacing.four` + `Spacing.five` = 56px per side, 112px total) before
the input's own internal padding even started -- confirmed as a real
regression against the rest of this app's convention, not a design
choice: every other screen's own scroll container is a single padding
layer (`account-screen.tsx`'s `scrollContent: { padding: Spacing.three
}`, no second card layer stacked on top).

**Fixed**: `scrollContent` dropped to `Spacing.three` horizontal
(matching the rest of the app), and the card's own horizontal padding
cut to `Spacing.two` rather than a second full layer -- the input boxes
get real width back. Vertical padding on the card (`Spacing.five`) was
untouched; that wasn't the complaint and keeps the card from feeling
cramped top-to-bottom.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren.

## Login screen: real parity pass against web's Login.tsx (2026-12-16)

Darren, standalone request: "the login screen is not in parity with the
desktop app... go ahead and fix that now." Read web's
`front-end/src/components/Login/Login.tsx` + `Login.css` in full against
mobile's old `login-screen.tsx`, which was a bare centered form with no
card, no logo, plain placeholder-only inputs, plain red error text, and
no forgot-password flow at all.

**Built, matching web's 4-screen structure** (sign-in / MFA code /
request-reset / confirm-reset), each wrapped in the same brand header +
card treatment web uses:
- Logo (`assets/matilda-logo.png`, already in the app, used elsewhere)
  + "MATILDA" wordmark + a tagline, above a real card
  (`colors.backgroundElement` + `colors.cardBorder`, the same card
  convention every other screen in this app already uses, with
  `CardShadow`), replacing the old bare full-bleed form.
- Every input now has a label above it (web: a real `<label>` per
  field; mobile had placeholder-only inputs with no labels at all).
- Error and success banners are now colored boxes (red/teal,
  translucent background + border), matching web's `.login-error`/
  `.login-success` -- not plain red `Text` like before.
- **Real branded forgot-password flow, built from scratch** -- this
  was a genuine missing FEATURE, not just styling. New
  `requestPasswordResetCode`/`confirmPasswordReset` in `api/auth.ts`,
  same direct, unauthenticated Cognito calls as web's own
  ForgotPassword/ConfirmForgotPassword (no backend involved, same
  `COGNITO_IDP_ENDPOINT`/`COGNITO_CLIENT_ID` sign-in already uses).
  Two screens: request a code by email, then submit the code + a new
  password -- same copy and flow as web.
- The MFA code screen got the same brand/card treatment it was
  missing before (previously a bare screen, same as sign-in).

**Deliberately NOT built, flagged rather than faked**:
- Web's Google/Facebook sign-in buttons. Real OAuth needs
  `expo-auth-session` wired up with a registered mobile redirect URI
  on the Cognito app client -- genuine new infrastructure, not a
  styling change (confirmed via `package.json`: no auth-session
  package installed, nothing in `app.json` for it either). Showing
  non-functional social buttons would be worse than omitting them, so
  the whole divider + social-button section is left out rather than
  faked.
- Web's separate in-app "Create Account" sign-up wizard
  (`components/SignUp/SignUp.tsx`). Confirmed via search: this app has
  NO sign-up screen at all yet -- a whole separate feature (multi-step
  wizard, Cognito SignUpCommand, email verification), not a
  login-screen parity gap. Account creation on mobile today has to
  happen on web first.
- Web's CSS gradient submit button (`linear-gradient(135deg,
  var(--color-primary), var(--color-secondary))`) -- kept solid
  `colors.accent` instead, matching every other button's convention
  already established across the rest of this app, rather than add a
  new native dependency (`expo-linear-gradient`, not currently
  installed) for one button.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren -- worth him
specifically testing the full forgot-password round trip (request a
code, check email, confirm with a new password, sign in with it), since
that's new, never-before-exercised code on this app, not just a visual
change.

## Global dark-theme secondary-text color brightened (2026-12-16)

Darren, live, reading an Insights detail card's "Physiological Analysis &
Recommendations" body text and the bullet list underneath it: didn't
think the text color had enough contrast against the dark background,
suggested something closer to white (explicitly not a literal `#ffffff`
hex), and correctly flagged that this would need to be a global fix if
the same color is reused elsewhere.

It is -- `colors.textSecondary` (`src/constants/theme.ts`) is the one
shared token behind every secondary/body-copy text color across the
whole app: this exact Insights detail body + bullets, Food Log entry
subtext, Activity/Sleep/Blood Pressure notes, Dashboard card labels,
Account Management descriptions, chat timestamps -- anywhere a screen
passes `colors.textSecondary` rather than `colors.text`. One token
change covers every one of those call sites with no per-screen edits.

**Changed**: `Colors.dark.textSecondary` from `'#9fb6c7'` to
`'#c7dae4'` -- a meaningfully brighter light blue-gray, not pushed all
the way to white so it still reads as visually secondary to `colors.text`
(`'#eef4f7'`), just clearly easier to read. `Colors.light.textSecondary`
left untouched -- the app runs in dark by default today and Darren's
report was specifically about the dark background.

`npx tsc --noEmit` clean (style-token-only change). Not yet live-confirmed
by Darren -- worth him re-checking the same Insights detail card plus a
couple of other screens that lean on this token (Dashboard, Account
Management) to confirm the brighter shade reads well everywhere it's
used, not just in the one place he spotted it.

## Food Log modal squeeze: real second fix (transform, not padding); Ask Iris Keep On/One Reply pill text re-centered (2026-12-16)

Darren's live follow-up on the SAME Food Log bug the two prior entries
below already attempted twice: "Food log is still squeezing the
buttons... They are squeezing specifically on the second movement
after clicking the plus button when the keyboard pops up." Plus two
more items in the same message.

**Food Log -- the real root cause, finally found.** The prior fix
(immediately below) removed `KeyboardAvoidingView` and replaced it with
a manual `Keyboard.addListener` tracking `keyboardHeight`, applied as
`paddingBottom` on `modalOverlay` -- a `flex: 1` container. That fixed
the close-button-unresponsive bug and the open-animation race, but
introduced a NEW squeeze of its own, exactly matching Darren's "second
movement" description: `modalCard` has `maxHeight: '85%'`, computed
against its flex parent's available height. The instant the keyboard
listener fires and `paddingBottom` jumps to the keyboard's height
(300+ px), that parent's available height shrinks, so `modalCard`'s
85%-of-a-now-smaller-box recomputes to a smaller absolute height --
an un-animated, instant resize layered on top of the keyboard's own
smooth slide-up. Two different motions fighting over the same space is
exactly "the second movement."

**Fixed**: stopped touching `modalCard`'s size at all. `modalOverlay`
no longer gets a dynamic `paddingBottom`; instead, `modalCard` (now an
`Animated.View`) gets a `transform: [{ translateY: modalCardTranslateY
}]`, an `Animated.Value` driven by a single `Animated.timing` call
per keyboard show/hide, using the keyboard event's own reported
`duration` so the card's motion is synced to the keyboard's real
animation rather than guessing a fixed duration. The card's own height
never changes -- it just slides up by the keyboard's height and back
down, one motion, no resize.

**Clinician Access card showing bare "A clinician practice"**: confirmed
expected, not a bug -- this mirrors web's own fallback exactly
(`link.practiceName || 'A clinician practice'`, already noted inline in
`account-screen.tsx`'s own comments from the Account Management parity
pass). It means the real `clinician_links` row behind this connection
has a blank `practice_name` on the backend side -- a data gap in
whichever invite created it, not something the mobile (or web) UI can
fix client-side.

**Ask Iris Keep On/One Reply pill, text not vertically centered** --
`listenModeSwitch` (the pill row) had no explicit `alignItems`, and
its two `Text` children had no explicit `lineHeight`. Equal
`paddingVertical` on each side doesn't guarantee equal visual
whitespace above/below the glyphs when the line-box height is left to
the platform's default -- which is exactly what looked "too high."
Fixed with `alignItems: 'center'` on the row plus a fixed `lineHeight`
close to each size variant's `fontSize` (14 for the full-size label,
13 for the compact one), so the text's own box is a known, consistent
height that centers reliably against the pill.

`npx tsc --noEmit` clean. Not yet live-confirmed by Darren.

## Full Ask Iris / My Coach parity audit against web (eleventh and final page in the series) -- 1 real gap closed (2026-12-16)

Same methodology as the ten prior pages, closing out the full
page-by-page parity series. This panel was already extremely mature --
`useVoiceChat.ts`'s real STT, sentence-chunked Polly TTS, and
speaker-forcing audio-session fixes closely mirror web's own heavily-
iterated `CoachChatPanel.tsx` implementation (confirmed by reading
both in full), and the typing-dots/message-entrance animations/Keep
Listening wording were all already addressed in earlier passes today.

One real gap found: web short-circuits BEFORE ever calling the
backend once the daily chat cap is already known to be hit client-side
(`chatUsage.used >= chatUsage.cap`) -- shows a friendly "you've used
all your chats today, come back tomorrow" message instead of spending
a real LLM round trip just to get the same answer back as a raw
error. Mobile already fetched and displayed the same usage count
(`{used} of {cap} messages today`) but never checked it before
sending -- a message sent after the cap was reached would surface
whatever raw error the backend happened to return instead. Added the
same short-circuit inside `sendText` (the one call path both typed
messages and Voice Chat turns funnel through), same message wording
as web's `coachDailyCapReachedMessage`, via a `usageRef` so the check
always reads the live count without re-creating the callback.
**Deliberately NOT added**: disabling the Send button or input once
capped -- confirmed web itself doesn't do that either (the cap check
only lives inside the send handler, not as a UI-disabled state), so
matching that is the real parity target, not inventing a stricter UX
web doesn't have.

**Deliberately NOT ported in this pass**: web's separate manual-
dictation mic (a plain "fill the text box, don't auto-send" speech
button, distinct from the full Voice Chat conversation mode) -- mobile
only has the fuller Voice Chat experience. A real, flagged gap, not an
oversight; scoped out because building it well means genuinely new
native-audio wiring (its own silence-timer and auto-punctuation call,
per web's own multi-session history on this exact feature) that can't
be properly verified without a physical device in hand, unlike the
text/logic-only fixes that made up the rest of this series.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

**This closes the full page-by-page parity series** (Activity Log,
Food Log, Blood Pressure, Sleep Tracking, Charts & Metrics, Daily
Progress, Dashboard, My Documents, Account Management, Insights, Ask
Iris/My Coach -- all 11 pages read in full against web and compared).
Real gaps closed across the series, in addition to the many graphics/
animation/spacing passes done the same day: date navigation on Food
Log, edit-in-place on Food Log/Blood Pressure/Sleep Tracking, real
biomarker cross-logging on My Documents, headline values + a real
grouped bar chart on Charts & Metrics, a calendar launcher + a real
runtime-crash bug on Dashboard, a progress bar relocated and
redesigned on Daily Progress, DOB editability on Account Management,
a header/unread-badge/card-metadata pass on Insights, and this daily-
cap guard on Ask Iris. The manual-dictation-mic gap (Ask Iris) and the
full theme/text-size system (flagged earlier the same day, a
cross-cutting undertaking on the scale of the still-deferred Spanish
i18n pass) remain the two largest known gaps left, both explicitly
flagged rather than silently skipped.

## Full Insights parity audit against web (tenth of the page-by-page series) -- 3 real gaps closed (2026-12-16)

Same methodology as the nine prior pages. This screen was already
close to feature-complete -- tabs, severity colors/icons, read/unread
fading, mark-all, the detail modal with its category tip cards, all
already matched from an earlier pass. Three real gaps found and closed:

1. **No page header at all** -- web shows "Health Insights" + an "N
   New" unread badge; mobile jumped straight into the tab row with no
   title or count anywhere. Added, using the REAL
   `/api/insights/unread-count` endpoint rather than a local recompute
   off the fetched `insights` list -- that list is capped at 100
   most-recent rows server-side (`insights.service.js#listInsights`),
   and web's own Insights.tsx has a whole documented history of once
   getting this exact wrong (a header badge silently undercounting
   once an account passed 100 total insights, found and fixed
   2026-11-17). Using the real endpoint from the start avoids
   reintroducing that same bug here. `markRead`/`markAllFilteredRead`
   now decrement this count optimistically in lockstep, same as
   web's own `InsightsContext`.
2. **No category label or timestamp on each card** -- only a category
   ICON, no readable text, and no indication of when an insight was
   logged at all, even though `created_at` was already in the
   interface and simply never rendered. Added a top-meta row
   (category, uppercase + a relative timestamp, same `timeAgo` format
   Dashboard's own Recent Insights card already uses).
3. **Missing the "Click card for physiological analysis and full
   details" hint line** under each card's message -- a small but real
   discovery cue for the detail modal that web has and mobile didn't.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Full Account Management parity audit against web (ninth of the page-by-page series) -- 1 real gap closed (2026-12-16)

Same methodology as the eight prior pages. This screen had already
been through two real parity passes (Existing Conditions+Medications,
Matilda's Learning Progress, Messages from Clinician, the Clinician
Access redesign earlier today) -- confirmed every real section web has
except "My Devices" (Bluetooth/Da Fit watch pairing, already
deliberately and reasonably deferred in this file's own standing
comment: a phone's native Bluetooth/HealthKit integration is a
different, better-fitting approach than porting the watch-specific BLE
protocol work, not an oversight).

One real gap found: **Date of Birth had no way to ever be edited.**
The edit form only had firstName/lastName/phone/address fields;
`saveProfile` always sent `user.dateOfBirth` straight back unchanged,
silently discarding any correction. Web's own DOB field IS genuinely
editable -- a calendar-picker `<input readOnly>` whose VALUE changes
when a date is clicked in a popup calendar (the `readOnly` only blocks
typing into that specific input, not editing the field). Added a
plain YYYY-MM-DD text field to mobile's edit form instead of porting a
full calendar-picker UI -- same established pattern Blood Pressure and
Sleep Tracking's own date fields already use, since no date-picker
native dependency exists anywhere in this app.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Food Log modal: real fix for the keyboard animation glitch AND a genuine functional bug (close button unresponsive while keyboard shown) (2026-12-16)

Third round on the same modal, same day. Darren's two reports, together:
"still doing its own expansion" (the earlier onShow-focus fix didn't
fully resolve the squeeze-then-settle animation), plus a real
functional bug found alongside it: "there was no way to exit out of
the expanded food log entry card unless you press enter on the
keyboard, meaning the close button in the upper right does not work
when it's slid up."

**Real root cause, confirmed by reasoning through what both symptoms
have in common**: `KeyboardAvoidingView`'s `'padding'` behavior doesn't
just shift the view -- it runs its OWN internal layout reflow every
time the keyboard's reported frame changes, on a separate
timer/measurement pass from the Modal's native slide-in animation AND
the keyboard's own native animation. Three independent animations
racing for the same screen region is exactly what reads as "squeeze
then expand" (the earlier `onShow`-based autoFocus fix addressed one
source of that race, not the only one). The same reflow window is also
a known source of stale touch targets in React Native -- a tap landing
while RN is still recomputing layout from a padding change can be
silently swallowed, which lines up exactly with the X button only
working once the keyboard (and the reflow it triggers) has fully
settled, i.e. after pressing the keyboard's own Return key dismisses
it first.

**Fixed by removing `KeyboardAvoidingView` from this modal entirely**
and replacing it with direct keyboard-height tracking:
`Keyboard.addListener('keyboardWillShow'/'keyboardWillHide', ...)` on
iOS (pre-emptive -- fires before the keyboard's own animation starts,
so the one deliberate state update can run in sync with it rather than
reacting after the fact), `'keyboardDidShow'/'keyboardDidHide'` on
Android (the "will" events are iOS-only). The resulting height becomes
a single `paddingBottom` on the modal overlay -- one state update per
keyboard transition, not an internal heuristic recomputing layout
repeatedly as the keyboard's frame reports intermediate values during
its own animation.

**Scoped to this one modal for now, not yet swept across the app.**
Every other bottom-sheet modal in the app (Sleep Tracking, Blood
Pressure, My Documents, Daily Progress's date form, etc.) still uses
the same `KeyboardAvoidingView` pattern this replaces -- they may carry
the same latent squeeze/stale-touch risk, just not yet reported live
on those screens. Worth sweeping the same fix to the rest once this is
confirmed working, rather than guessing it's needed everywhere before
Darren's actually hit it elsewhere.

Verified: `npx tsc --noEmit` clean. Not yet re-confirmed live on
device -- this is the real structural fix after two lighter attempts
on the same screen; worth Darren specifically re-checking both
symptoms: no visible squeeze/settle when "Add to X" first opens, and
the X button closes the modal on the first tap even while the keyboard
is still up.

## Real root-cause fix: AnimatedPressable's style-split, drawer icon-over-text regression, Food Log modal squeeze-then-settle animation, hamburger icon color (2026-12-16)

Darren's second round of live feedback on the same day's earlier fixes
-- the drawer complaint in particular ("this extra line where the icon
is taking up the top line and the text is taking up the bottom... the
text should always be to the right of the icon... looked better
before") turned out to be a real regression from THIS SAME SESSION's
earlier AnimatedPressable fix, not a new bug -- worth reading in full
since the fix changed shape twice today and the final version is the
one to build on going forward.

**The AnimatedPressable saga, in order:**
1. Original design: the caller's whole `style` lived on the INNER
   Animated.View only. Worked for everything except one case.
2. Bug #1 (found via Darren's screenshot): a flex:1 toggle button
   (Activity Log's Add/Correct Total) collapsed to a tiny circle,
   because flex:1 on the inner View has no real flex CONTAINER to
   size against -- the outer Pressable, its actual parent, had no
   style at all. Fixed by moving the WHOLE style to the outer
   Pressable instead.
3. Bug #2 (found via Darren's screenshot, this round): that fix broke
   the drawer's nav items -- icon above label instead of side by side.
   Moving the whole style to ONLY the outer Pressable left the inner
   Animated.View (which actually wraps the icon+label children) with
   no layout properties at all, so RN's view default
   (`flexDirection: 'column'`) took over for how those children
   arrange. The outer Pressable's own `flexDirection: 'row'` only ever
   governed how its one child (the Animated.View) sits, never how that
   child's OWN children lay out.
4. **Real fix, this entry**: split the style by what each wrapper
   actually needs, rather than moving the whole thing back and forth.
   A narrow allowlist of SIZING keys (`flex`/`flexGrow`/`flexShrink`/
   `flexBasis`/`width`/`minWidth`/`maxWidth` -- `extractSizing()`) goes
   to the outer Pressable; everything else (paint properties, and the
   flex-CONTAINER properties that arrange a caller's own children --
   `flexDirection`/`alignItems`/`justifyContent`/`gap`) stays on the
   inner Animated.View, exactly where it always worked. A fourth
   option -- putting the WHOLE style on both wrappers -- was tried and
   rejected before landing on the split: it paints the same
   background/border twice, and since only the inner wrapper animates,
   pressing a button would show the outer (unscaled) copy's border
   sitting still behind the inner one shrinking -- a visible doubled/
   ghost outline on every press.

**Food Log: "squeezed... seem to expand to normal size during
scrolling, something's going on with the animation."** Real cause,
not the same bug: the search field's `autoFocus` fired the instant the
picker modal mounted, racing the `Modal`'s own `animationType="slide"`
transition -- the keyboard's slide-up animation and
`KeyboardAvoidingView`'s padding recalculation ran concurrently with
the sheet still sliding into place, producing exactly the transient
squeeze-then-settle Darren described (and why it looked normal again
after anything forced a relayout, like scrolling). Fixed by moving the
focus call to the `Modal`'s own `onShow` callback (fires once the
native presentation animation has actually finished) instead of
`autoFocus` (fires on mount, before anything has settled) -- a new
`searchInputRef` + `onShow={() => searchInputRef.current?.focus()}`,
gated to only fire when the search step is the one showing.

**Hamburger icon, second pass**: "try making the slats completely
white instead of the teal color. I just need it to be a little bit
more there." The first pass (this same day, see the entry above)
brightened the badge's background tint but kept the lines themselves
the theme's accent cyan. Switched the icon color itself to plain white
against the teal-tinted circle -- the real contrast jump.

Verified: `npx tsc --noEmit` clean (two real type errors along the
way, both fixed: `StyleSheet.flatten`'s return type includes `null`,
and this React Native version's `TextInput` ref type didn't line up
cleanly with `useRef<TextInput>` -- typed that ref `any` rather than
fight a library-level type mismatch). Not yet re-confirmed live on
device -- this is the third round on the same two screens (drawer,
Food Log modal), worth Darren specifically re-checking both: the
drawer's nav items should read icon-left-label-right again, the
Activity Log steps toggle should still be two even halves (the
original bug this whole saga started from), and the Food Log "Add to
X" modal should no longer visibly squeeze/settle when it first opens.

## Live screenshot feedback: Activity Log widget spacing, hamburger icon brightness, Food Log modal header, Daily Progress bar relocated+redesigned (2026-12-16)

Four real items from Darren's live screenshots, same session as the
page-by-page parity series above (not itself part of that series --
these are all polish/spacing reports on already-ported screens).

1. **Activity Log: "essentially no vertical spacing" around the "62%
   of goal met" line.** Confirmed from the screenshot -- the progress
   bar, its percentage label, and the steps Add/Correct Total toggle
   right below it were nearly touching. `progressPct` (the shared
   style backing every widget's "% of goal met" line -- Steps/Active
   Minutes/Calories/Heart Rate) widened on both sides (marginTop 4->2,
   new marginBottom 10); `progressTrack` and `widgetCount` both got a
   real marginBottom too, so this reads as a fix for the whole widget
   group's rhythm, not just the one line Darren pointed at. Noted as a
   standing instruction, not a one-off: more generous spacing by
   default going forward, not just where specifically flagged.

2. **Drawer hamburger icon "too dark... should be brighter, like the
   Matilda logo or the Iris icon."** The icon's color was already the
   theme's full-brightness accent cyan -- the real gap was visual
   WEIGHT, not hue: a thin 2.4-stroke outline icon inside a
   barely-tinted 12%-opacity badge reads as muted next to the solid,
   densely-saturated logo/Iris raster badges. Bumped the badge
   background from 12% to 30% opacity and the stroke from 2.4 to 3 --
   same hue, meaningfully more presence. (Darren's "everything was
   better before" read as directed at this same icon, not the drawer
   panel's contents, which were unchanged.)

3. **Food Log: "the buttons are squished at the top"** (the Add to
   Dinner modal's title/close row). Gave the sheet real top padding
   (paddingTop bumped to Spacing.five, past the uniform Spacing.four
   the other sides keep) and widened modalHeader's own bottom margin;
   also widened the category-chip row's top margin, which read as
   similarly cramped against the search box above it in the same
   screenshot.

4. **Daily Progress: "the progress bar looks cheap, and I feel like it
   should be at the top of the page, not halfway down."** Moved from
   after the full 7-item checklist to right at the top of the scroll
   content, and rebuilt as a real card (shadow + border, matching
   every other primary card in the app -- previously just a bare label
   over a thin 20px strip with the percentage crammed inside or beside
   the fill). Now a proper heading + a large bold percentage on its
   own line, a taller 12px track.

Verified: `npx tsc --noEmit` clean. Not yet re-confirmed live --
worth Darren specifically re-checking the four screens these came
from against his original screenshots.

## Full My Documents parity audit against web (eighth of the page-by-page series) -- real cross-logging gap closed (2026-12-16)

Same methodology as the seven prior pages. Mobile's manual-entry form
(title/type/date/provider/summary, edit, delete, move-category,
real cross-session download) was already solid and ahead of web in
one way (a freely-editable title and summary; web hardcodes the title
to "Manual Lab Entry" with no way to change it). But reading web's
real `handleManualSave` in full surfaced a materially different
behavior mobile's plain free-text summary field could never produce:
web's ONLY manual-entry path isn't actually free text at all -- it's
a structured biomarker picker (`AVAILABLE_MARKERS`: glucose, A1c,
total/LDL/HDL cholesterol, triglycerides, blood pressure, weight,
BMI, sleep duration), and entering glucose or A1c through it ALSO
writes a real glucose/A1c log entry (`addReading`/`addA1cReading`),
not just document metadata. Someone logging a lab result through My
Documents on mobile would never see it reflected in their glucose/A1c
history at all -- a real, material gap, not cosmetic.

**Fixed, layered onto mobile's existing form rather than replacing it
outright**: ported `AVAILABLE_MARKERS` + `buildMarkerSummary`
verbatim, added a "Log Biomarkers" section (tap to add a marker, a
value input per selected marker, a weight-unit toggle, a remove
button -- same interaction shape as web's add-marker dropdown + rows,
just chip-based instead of a `<select>`). `submit()` now POSTs a real
`/api/blood-glucose` and/or `/api/a1c` entry when those specific
markers are present, and when any marker is selected the summary is
auto-built from them on save (same always-overwrite behavior web's
own manual-entry path has for this case) -- mobile's title/summary
fields stay freely editable the rest of the time, since that's a
real, useful difference from web worth keeping, not something to
remove for parity's own sake.

Also converted the form modal to a `ScrollView` (was a plain `View`,
no internal scroll) since the new marker section can push total
content height past what fits on a smaller phone -- same
`maxHeight: '85%'` pattern Sleep Tracking's own modal already
established; moved the lost inter-field spacing from a parent `gap`
onto each input's own `marginBottom`, matching that same file's
convention.

PDF/file-upload extraction (`pdfjs-dist`, browser-only) remains
out of scope, same already-documented reason as before (needs
`expo-document-picker`, a native module not in the current dev
build -- would require another full EAS build-and-install cycle).

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Full Dashboard parity audit against web (seventh of the page-by-page series) -- 1 real gap closed, 1 real runtime bug caught (2026-12-16)

Same methodology as the six prior pages. This screen had already been
through a real expansion pass (5 metric cards, Quick Log, Quick
Actions, a richer Recent Insights list, all built 2026-12-15), so the
remaining gap list was short, but both findings mattered:

1. **No calendar launcher.** Web has an "Upcoming Appointments"
   section that's really a best-effort deep link into whatever
   calendar app the patient already has -- per the standing "no
   appointment storage, ever" policy (web repo's own CLAUDE.md, the
   2026-10-20 liability call: MATILDA deliberately never stores or
   manages appointments). Mobile had no equivalent card at all. Added,
   using React Native's `Linking` API: iOS gets the native
   `calshow://` scheme, Android a generic calendar content-URI intent,
   both falling back to Google Calendar's web app if the native
   handler doesn't pick it up -- mirrors web's own two-step fallback.

2. **Real pre-existing runtime bug, caught while reading the file in
   full, not introduced today but found today**: the earlier Ask Iris
   icon swap (same-day, earlier pass) had left a stray `//` line
   comment sitting as a literal JSX child directly between two
   `<ActionButton>` elements, instead of a proper `{/* */}` JSX
   comment. `npx tsc --noEmit` never caught this -- a raw string as a
   JSX child is type-valid -- but React Native would have thrown
   "Text strings must be rendered within a `<Text>` component" the
   first time this screen actually mounted on a device, since the
   comment text would render as literal unwrapped text inside a
   `<View>`. Fixed by converting it to `{/* ... */}`. Also ran a
   grep-based sweep across every other `.tsx` file in the app for the
   same shape (a bare `//` line with a JSX-closing line before it and
   a JSX-opening line after it) -- found no other instances.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device -- this one's worth Darren specifically re-confirming the
Dashboard's Quick Actions row renders and behaves correctly, since the
bug just fixed was a real crash risk that `tsc` alone couldn't have
caught.

## Full Daily Progress parity audit against web (sixth of the page-by-page series) -- 1 gap closed (2026-12-16)

Same methodology as the five prior pages. This screen was already in
very good shape -- same 7-item checklist + 4-item sub-goal catalog,
date navigation, food-log-derived checkbox items, all already matched
in earlier passes. One real gap found: web shows a labeled percentage
progress bar ("Progress Toward Goals") under the checklist, filled to
`completedChecklistCount / CHECKLIST_CATALOG.length`; mobile only
ever showed the raw "(X of Y)" count in the section title text, with
no visual bar. Added, matching web's own behavior of putting the
percentage label inside the fill when there's room and just outside
it when the fill is too narrow to hold the text.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Full Charts & Metrics parity audit against web (fifth of the page-by-page series) -- 2 real gaps closed, both substantial (2026-12-16)

Same methodology as the four prior pages. This screen had already been
through a real expansion pass (all 8 summary metrics with quick-log
and trend charts, built 2026-12-15), so the remaining gap list was
short but each item was meaningful, not cosmetic:

1. **Every card showed a chart but no headline number.** Web's whole
   summary-card section exists specifically to give an at-a-glance
   current/average value above each trend chart -- today's avg
   glucose, latest A1C, avg sleep over the selected range, latest
   weight + change since the prior entry, latest heart rate, today's
   SpO2, today's stress, plus a real AHA category label (Normal/
   Elevated/High/Crisis) under the Blood Pressure value. Mobile showed
   NONE of these except the bare BP numbers -- confirmed by reading
   every card's JSX, not assumed. Added a real headline to every card,
   computed the same way web does: today's readings for glucose/SpO2/
   stress (filtered client-side from data already fetched), the
   trend array's own last point for heart rate, a real new
   `/api/weight/latest` call for weight + change (confirmed this
   endpoint already exists and returns exactly that shape), and two
   new `/api/spo2`/`/api/stress` summary calls (distinct from their
   own `/trend` endpoints, confirmed both exist) for today's SpO2/
   stress.
2. **The "Blood Glucose Levels" chart was structurally different from
   web's, not just styled differently.** Web groups readings into
   daily fasting/post-meal AVERAGES with a 130 mg/dL target reference
   line -- a genuinely different visualization that answers "how am I
   trending fasting vs. after meals," not "here are my raw readings."
   Mobile's `glucosePoints` plotted every individual raw reading as
   one undifferentiated line, with the fasting/post-meal distinction
   never even fetched (`GlucoseReading` had no `type` field at all).
   Rebuilt: added `type` to the interface (confirmed the backend's
   `GET /api/blood-glucose` already returns it, no backend change
   needed), grouped into daily fasting/post-meal averages
   (`glucoseDaily`, matching web's own bucketing exactly -- an
   untyped reading is excluded from both buckets, not defaulted into
   fasting), and built a new `GlucoseBarChart` (react-native-svg
   `Rect`s, grouped bars + dashed target line + legend). Deliberately
   capped at the last 14 days with data and fixed-width, same
   convention Blood Pressure's own trend chart already established --
   explicitly NOT wrapped in a per-chart horizontal `ScrollView`,
   since nesting one inside this screen's single outer vertical
   `ScrollView` is the exact iOS scroll-indicator regression
   documented in `trend-line-chart.tsx`'s own 2026-12-15 comment.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device -- worth Darren specifically checking that the three new
backend calls (`/api/weight/latest`, `/api/spo2`, `/api/stress`)
actually return data on his account, and that the glucose bar chart
reads correctly against real fasting/post-meal readings.

## Full Sleep Tracking parity audit against web (fourth of the page-by-page series) -- 4 real gaps closed (2026-12-16)

Same methodology as the three prior pages. Real gaps found and closed:

1. **No edit, only delete** -- web has a pencil-icon edit per row.
   Added `openForm(log?)` + an edit button on each night card, same
   pattern as the Food Log/Blood Pressure edit flows built earlier in
   this series.
2. **The add form always stamped today's date**, with no way to log
   or correct an earlier night. Added a date field to the form.
   `sleep_logs` upserts on `(user, date)` server-side (confirmed in
   `sleep.service.js`) -- editing a log's date here follows the exact
   same behavior web itself has (upserts into the new date's row,
   leaves the old date's row as whatever it was before; web has no
   special dedup for this case either, so this isn't a gap beyond
   parity, just matching reality).
3. **No "% of 8h goal" shown** -- web displays this next to each
   night's total duration. Worth noting: this is NOT the same thing
   as the "Sleep Score" that was removed app-wide back on 2026-10-27
   under the no-estimates policy -- that was a blended duration+quality
   composite being presented as a single number. A plain ratio of two
   real numbers (logged minutes / 480) is not an estimate of anything,
   and web itself kept it after that cleanup. Added the same line.
4. **Notes were captured on entry but never displayed** -- added to
   each card (italic, 2-line clamp), matching the same gap found and
   fixed on the two prior pages.

**Deliberately not changed, not a gap**: mobile's per-night card list
(every logged night visible via scroll) vs. web's single
selected-night view with a dropdown picker -- an intentional,
already-established mobile-appropriate divergence, same category as
Food Log's inline My Foods picker vs. web's separate step.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Full Blood Pressure parity audit against web (third of the page-by-page series) -- 4 real gaps closed (2026-12-16)

Same methodology as Activity Log/Food Log. This screen was already in
good shape (trend chart + CSV export both built in an earlier pass),
so the gap list was shorter -- four real items, all closed:

1. **No edit, only delete.** Added an edit (pencil) button per history
   row, reopening the log form pre-filled (`openForm(reading)`).
   `submit()` now upserts via the backend's own (user, measured_at)
   key and, when editing moved the date/time to a different key,
   deletes the stale original row afterward -- same dedup logic as
   web's own `handleSaveLog`.
2. **The add form always stamped "now," no way to log a reading for an
   earlier date/time** -- real gap, since a backfilled reading simply
   couldn't be entered. Added date/time fields to the form. One
   deliberate choice: web's are native `<input type="date"/"time">`;
   there's no date/time-picker dependency anywhere in this app yet
   (confirmed by grep), so these are plain text fields in the same
   YYYY-MM-DD/HH:MM format web's own inputs store, rather than
   introducing a new native module for one screen.
3. **Pulse never shown on the latest-reading card**, only in the
   history rows below -- added to the card's meta line.
4. **Notes were captured on entry but never displayed anywhere.**
   Added to each history row (italic, 2-line clamp) and a plain empty
   state ("No readings recorded.") for when the list is empty.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## Full Food Log parity audit against web (second of the page-by-page series) -- real gaps found and closed (2026-12-16)

Same methodology as Activity Log (read web's complete `FoodLog.tsx`
line by line, then mobile's `food-log-screen.tsx`, close every real
gap). Seven real gaps found and closed:

1. **No date navigation at all** -- mobile was hardcoded to today only;
   web scopes the whole page to a navigable `currentDate` with
   prev/next-day arrows (next disabled at today). Ported the same
   `formatDateStr`/`changeDate`/`isToday` pattern Activity Log's own
   fix in this series already established.
2. **Meal cards couldn't collapse/expand** -- web's `expandedMeals`
   state, tap the meal header to toggle, chevron up/down. Added.
3. **No way to edit an already-logged entry, only delete** -- web has
   a real pencil-icon edit flow (`startEditEntry`) that reopens the
   modal pre-filled with the entry's values and replaces it in place.
   Mobile had no edit path at all. Added a pencil button per row
   (`startEdit`) that reopens the custom-food form pre-filled with the
   entry's current name/macros; `submitCustomForm` now branches on
   whether an entry is being edited and replaces it in place (same id,
   `loggedAt` preserved) instead of always appending. **One deliberate
   simplification, not a silent cut**: web's edit flow re-selects the
   original `FOOD_DATABASE` item so servings can be re-scaled from its
   real per-serving values -- mobile's `FoodItem` never tracked which
   database item (or servings multiplier) an entry came from, only its
   final computed macros, so edit here always goes through the
   custom-form path. Every field is still correctable, just without a
   servings-multiplier re-scale step for a database-sourced entry.
4. **No real per-entry `loggedAt` timestamp** -- web stamps one on
   creation, preserves it through edits, and shows it next to the food
   name when present (never backfilled for older entries, same
   discipline as Activity Log's `logged_at`). Added the field to
   mobile's `FoodItem` interface, stamped on add/edit, displayed.
5. **No category chips in the food search** -- web filters by
   Proteins/Grains/Vegetables/etc. above the results list. Added a
   horizontal chip row, same pattern as Activity Log's Activity Type
   picker built in the prior pass of this series.
6. **No macro-pie breakdown** -- web has an SVG donut (protein/carbs/
   fat split by kcal, same 4/4/9 weighting) with a legend next to the
   macro bars. Ported with `react-native-svg` (already a dependency,
   used elsewhere for trend charts), same `buildArc` math as web's own
   `FoodLog.tsx` so the two apps agree on the split.
7. **A failed save degraded completely silently** -- `persist()` just
   swallowed the error with no user-visible feedback at all. Added a
   dismissable error banner matching web's own `saveError` UI, and the
   optimistic local update now actually rolls back on a failed save
   (it wasn't before).

**Not ported, on purpose**: web's `react-toastify` success/error
toasts. There is no toast primitive anywhere else in this app yet, and
building one is a cross-cutting change bigger than one screen's parity
pass -- the new error banner covers the one case (a failed save) that
genuinely needed visible feedback; a success toast on every add/delete
wasn't worth inventing a whole new UI primitive for in this pass.

Verified: `npx tsc --noEmit` clean. Not yet clicked through live on
device.

## AnimatedPressable flex-layout bug fixed; Clinician Access card redesigned again; hamburger position, global icon size, Ask Iris dashboard icon, and card border thickness all fixed in one pass (2026-12-16)

Darren's live screenshot report, verbatim highlights: "Massive graphic miss on the add correct bubble... the connection access card still just does not look good... I almost feel like we need to redesign the inside of that card... the bottom portion of the drawer menu icon is resting right up against the bottom of the header... I'm wondering if we should globally increase the icon size app-wide... the Ask Iris icon looks like a generic chat bubble icon... I'm thinking maybe we should increase the thickness of all of the card borders slightly... where are we on themes for appearance?"

**1. AnimatedPressable -- real, structural bug, not a one-off miss.** The
shared component's `style` prop was applied ONLY to the inner
`Animated.View`, never the outer `Pressable`. `flex:1`/width-filling
styles only work relative to an element's own parent, and the outer
`Pressable` had no style at all (shrink-to-fit by default), so a
flex-sized button like Activity Log's Add/Correct Total toggle
collapsed to its content size -- exactly the "tiny teal circle
overlapping text" Darren saw live. This affected every
`AnimatedPressable` built with a flex/width-filling style so far
(toggle buttons, category/intensity chips), not just that one screen.
**Fixed**: moved `style` to the outer `Pressable`; the inner
`Animated.View` now only ever carries the scale transform, no
user-supplied style.

**2. Clinician Access card -- second, real redesign, not a tweak.**
Darren's first redesign attempt this series (badge-on-top, two-row
layout) still didn't line up right for him. Read web's real
`AccountManagement.tsx` directly this time instead of iterating blind
-- it's a genuinely different, simpler shape: a two-column row (info
stacked left: practice name, clinician label, a full descriptive
status SENTENCE -- "Wants to connect to your MATILDA data" / "Connected
-- can view your synced health data" / "Declined" / "Disconnected" --
not a bare status word; actions right, vertically centered). Also
ported two real things only found by reading that file: a
`practiceName || 'A clinician practice'` fallback for a blank name
(explains the literal blank space Darren saw -- not a mobile-only
bug), and a confirmation dialog before Disconnect actually revokes an
accepted link, matching web's own "this is a big deal (your doctor
loses visibility)" comment on that action.

**3. Hamburger button position.** TealGlow's shadow (radius 10, zero
offset) bled evenly in every direction including downward past the
header's bottom edge into the scrolled content below -- that, plus the
button having no vertical nudge at all, is what read as "resting right
up against the bottom of the header... touches things when
scrolling." Fixed with `marginTop: 2, marginBottom: 8` on the button,
shifting it up within the header's centered flex row to give the glow
real clearance.

**4. Global icon-size bump.** Audited every `size={N}` lucide icon
prop app-wide (99 call sites across 16 files, sizes 11-22). Bumped
every tier up by roughly 2px in one pass (11->13, 12->14, 13->15,
14->16, 15->17, 16->18, 18->20, 20->22, 22->24) via a single regex
substitution keyed off the original value, not cascading sed
replacements, so nothing got double-bumped. The one non-icon
`size={180}` (a QR code's pixel size on the 2FA screen) was correctly
left untouched.

**5. Dashboard's Ask Iris quick action.** Was the generic lucide
`MessageSquare` icon -- Darren: "that should be the actual Iris icon
itself." Swapped for the app's real `iris-icon.png` (the same avatar
the floating Ask Iris button already uses), rendered as a small 20px
circular image matching the other three action icons' size.

**6. Card border thickness.** Darren compared directly to web: "the
thickness of the teal border around the cards is thicker, so it pops
out a little bit more." Scoped this to actual card-level containers
(the ~26 styles that pair with `colors.cardBorder` -- main cards, row
items inside them, modal sheets) rather than every `borderWidth: 1` in
the app (inputs, toggles like the steps mode switch, chip outlines
were deliberately left alone -- those aren't the "card" chrome Darren
was pointing at). Bumped `borderWidth: 1` -> `1.5` across all of them,
in app/index.tsx (Dashboard), account-screen, activity-log-screen,
blood-pressure-screen, charts-screen, food-log-screen,
settings-screen, sleep-screen, two-factor-section, documents-screen,
and insights-screen.

**7. Theme/text-size status -- answered directly, not silently built.**
Checked web's real `theme.ts`: it has 6 full named dark palettes
(Ocean/Midnight/Forest/Sunset/Nord/Dracula) plus a real text-size
control (small/medium/large, 90/100/115% zoom via a CSS custom
property). Mobile today only has the OS light/dark split
(`useColorScheme()`), with no in-app theme picker or text-size control
at all -- confirmed this is a real, known, already-documented gap
(settings-screen.tsx's own header comment, written 2026-12-15, already
flags exactly this and explains why it wasn't silently built: a real
port means threading a ThemeContext through every screen's
`Colors[scheme]` call site app-wide, the same cross-cutting-change
shape as the already-deferred Spanish i18n work, not a Settings-screen
-only addition). Not attempted in this pass -- flagged back to Darren
as the next real architectural undertaking if he wants it, same as the
language work.

Verified: `npx tsc --noEmit` clean after each change (AnimatedPressable
+ Clinician Access redesign as one checkpoint, then icon size + border
width + hamburger + Ask Iris icon as a second checkpoint). Not yet
confirmed live on-device by Darren.

## Full Activity Log parity audit against web (first of a planned page-by-page series) -- real, substantial gaps found and closed (2026-12-16)

Darren: "I want you to read all of that for every page on the desktop
version... make sure we are dialing in the parity exactly rather than
me discovering it and then having to go back... one page worth of pass
at a time if that's more appropriate." First page, picked because the
steps Add/Set fix earlier this session had already surfaced one real gap
there -- reading the WHOLE file turned up several more.

Read web's complete `ActivityLog.tsx` (871 lines) top to bottom and
compared every feature against mobile's `activity-log-screen.tsx`
line by line. Confirmed real gaps, not style differences:

1. **No date navigation at all.** Web scopes the entire screen (steps,
   heart rate, activity log, even whether the Quick Logs presets show)
   to a navigable `currentDate` with prev/next-day arrows (next disabled
   once you're on today). Mobile was hardcoded to literally today, with
   no way to view or log a past day from this screen. Added the same
   nav, with every existing call site (`today`, `isToday`) now derived
   from `currentDate` instead of a fixed literal.
2. **No Active Minutes or Calories Burned widgets.** Web tracks both
   against real daily targets (45 min / 300 kcal) with their own
   progress bars, computed from a `totals` reducer over the day's real
   entries. Mobile only ever showed the Steps number, with no goal and
   no bar for steps either. Added all three (Steps/Active Minutes/
   Calories) as real progress-bar widgets inside a new "Daily Progress"
   overview card, matching web's `metric-overview-card` structure.
3. **No Heart Rate widget.** Web pulls real synced watch data from
   `GET /api/devices/heart-rate?date=...` (avg/min/max/latest, or an
   honest "no readings yet" empty state) -- mobile never fetched or
   showed this at all, even though the same endpoint already backs
   Daily Progress's own Heart Rate widget elsewhere in this app. Added
   it as the fourth widget.
4. **No category breakdown bar.** Web shows a proportional bar (walk/
   workout/recreation minutes) plus a legend with real per-category
   minutes -- mobile had nothing like it. Ported verbatim.
5. **Quick Logs presets showed on every day, not just today.** Web
   gates that whole card to `isToday` (logging a "typical session" only
   makes sense for the day you're actually on) -- mobile showed it
   regardless of which date was selected. Fixed.
6. **Entry rows were missing real fields the backend already returns.**
   `activity.service.js` returns `logged_at`, which mobile's own type/
   render never captured -- entries showed no timestamp at all (and,
   per the already-fixed 2026-10-21 web bug this exact thing was
   originally about, a time-only label on a date-scoped list reads as
   "today" even when it isn't). Also added: distance (mobile tracked it
   but never displayed it), notes (ditto), and a real colored category
   badge pill (mobile only had a plain icon, no label).
7. **No Activity Type picker in the Log Activity modal.** Web has a real
   10-option type selector (Running, Cycling, Weightlifting, etc.) that
   also auto-sets category, PLUS a separate, still-editable "Specific
   Name" field for customizing further -- mobile only ever had the free-
   text name field and 3 broad category chips, meaning there was no
   quick way to log "Running" without typing it by hand every time.
   Ported the same type list as a horizontal chip scroller above the
   (now-labeled) Specific Name field.
8. **No info tip about calories being optional/manual.** Small, but a
   direct, verbatim port of web's own tip box -- ties to the standing
   no-estimates policy, making explicit that a blank calories field
   means genuinely untracked, not silently estimated.

**Not ported this pass, flagged rather than silently skipped**: web's
Intensity `<select>` has descriptive sub-labels ("Low (mild effort)",
"Medium (brisk/moderate)", "High (vigorous training)") -- mobile's
Low/Medium/High chips stayed as plain labels; and web's duration input
caps at 480 minutes via `max="480"` -- mobile's doesn't enforce that
ceiling. Both are minor relative to the gaps above; worth a follow-up
if Darren wants full parity down to validation details, not done here
to keep this pass focused on real, substantive feature gaps.

`npx tsc --noEmit` clean throughout (checked after each major chunk of
this rebuild, not just at the end, given its size). Not yet clicked
through live -- this was a genuinely large rebuild of the screen's main
card and modal, worth Darren specifically walking through: date nav
(prev/next day, arrows), all 4 widgets with real progress bars, the
category breakdown bar, an entry's full detail (badge/distance/notes/
timestamp), and the new Activity Type picker in the Log Activity modal.

**Next in this series** (tracked as open tasks, same read-the-whole-
file-first discipline): Food Log, Blood Pressure, Sleep Tracking,
Charts & Metrics, Daily Progress, Dashboard, My Documents, Account
Management, Insights, and Ask Iris/My Coach.

## Global card spacing widened everywhere; Activity Log's missing Add/Correct-Total steps mode found via a real parity check against web (2026-12-16)

Darren sent a full screenshot tour of the app ("so you can see where you
are") and made two more asks: Settings' cards need more vertical room
like Daily Progress got, and more broadly "I really think we need to
increase our margins, or spacing at least, globally." He also recalled a
real feature gap -- the steps area used to let you either add to the
day's total or just enter the total outright, and asked me to check web
for the real UX rather than guess.

**Spacing, truly global this time.** Checked every screen's main
`scrollContent` gap (the one governing distance between separate
cards/sections on each page, as opposed to internal padding within one
card/row): Activity Log, Blood Pressure, Charts & Metrics, Daily
Progress, and Food Log were already at the wider `Spacing.three` from
earlier passes -- but Account, Documents, Settings, Sleep, and the
Dashboard were still at the original `Spacing.two`. All five widened to
match, so every screen in the app now has the same, consistent
breathing room between its cards. **Scoped deliberately to page-level
section spacing, not every internal gap** -- a grep turned up ~40 more
`gap: Spacing.two` uses inside individual rows (a label next to its
input, two buttons side by side), which are a different kind of spacing
than "cards stacked too close" and risk looking odd if blown out
uniformly; left those alone rather than guess past what was actually
asked.

**Activity Log's Add/Correct-Total steps toggle, found by reading web's
real `ActivityLog.tsx` rather than assuming.** Confirmed: web has a real
`stepsMode` state (`'add' | 'set'`, default `'add'`) with its own
two-button toggle, and `logSteps(date, steps, mode)` passes that mode
straight to the backend. Mobile's `saveSteps` had always hardcoded
`mode: 'set'` -- meaning the mode toggle UI was never built here at all,
every save silently overwrote the day's total even if you only meant to
add a quick batch. Built the same toggle (`Add` / `Correct Total`,
matching web's labels), fixed the optimistic local update to actually
differ by mode (`add` increments the current total, `set` replaces it --
previously always treated the typed number AS the new total, which was
simply wrong for an add), and the submit button's icon/label now
reflects the active mode (a `+` for Add, a pencil for Correct Total,
matching web's `Plus`/`Pencil` icons).

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
confirming Settings' cards now have visible room between them (matching
Daily Progress), and that Activity Log's steps card now has the Add/
Correct Total toggle with both modes behaving correctly (add a small
number twice and confirm it sums, then use Correct Total to confirm it
replaces the total outright).

## Teal glow brought back; every "+" add button and the drawer's hamburger menu enlarged with real tap targets (2026-12-16)

Darren, continuing the same graphics pass: the "+" add button in Sleep
Tracking should get the same treatment as the close buttons just fixed,
the hamburger menu icon at top-left "looks a little small," wants
buttons across the app collectively bigger with more pop, and asked
directly whether the Ocean theme's "very subtle teal glow... all over
the patient app" could come back.

**New `TealGlow` constant (`theme.ts`)**, same honest `Platform.select`
split as the existing `CardShadow`: a real colored shadow on iOS
(`shadowColor: '#00bcd4'`, zero offset so it spreads evenly like a halo
rather than reading as a directional drop shadow), a modest `elevation`
bump on Android since `elevation` draws its own fixed-gray shadow and
ignores `shadowColor` entirely there -- a true colored glow on Android
isn't achievable without a different technique (a blurred background
layer), not attempted here; documented plainly rather than faked.

**Hamburger menu**, never customized before -- every screen was using
React Navigation's own unstyled default button. Built a real
`HeaderMenuButton` (`MatildaDrawer.tsx`, wired into the
`Drawer.Navigator`'s `screenOptions.headerLeft`): a 38px circular tap
target, teal-tinted background, `TealGlow`, and `AnimatedPressable` for
press feedback -- same treatment as everything else fixed this pass, now
also covering the one control that's visible on literally every screen
in the app.

**Every "+" add button app-wide** (Sleep, Documents, Activity Log, Food
Log, Blood Pressure -- 5 instances, all sharing the identical
`addButton: { width: 30, height: 30, borderRadius: 15 }` style) enlarged
to 36px, icon bumped 16->18px with a bolder stroke, `TealGlow` added, and
swapped onto `AnimatedPressable`.

**Iris FAB's own shadow recolored** from plain black to the brand teal
(kept its directional offset rather than switching to the flat
zero-offset `TealGlow`, since this one specifically needs to keep
reading as floating above the page -- it's draggable).

`npx tsc --noEmit` clean (one duplicate `AnimatedPressable` import
caught and fixed along the way, from an earlier pass that had already
added it to this same file). Not yet clicked through live -- worth
Darren specifically confirming the glow actually reads as a halo rather
than invisible against the dark background (a subjective call about
`shadowOpacity`/`shadowRadius` only a real device can settle), and that
the hamburger button and every "+" button now feel clearly bigger.

## Every modal close button app-wide rebuilt as a real tap target; Daily Progress rows given more breathing room (2026-12-16)

Darren, on the Ask Iris popup's X: "feels like those tiny X's someone
uses to close a pop-up ad... make these slightly larger, maybe a little
bit more bold... let's see if we can use some better practices... for a
little bit more pop and easier usability," plus Daily Progress's
checklist/sub-goal rows "stacked a little bit too close together," and
"little things like that globally throughout the app."

**Close buttons.** Fixed the Ask Iris popup's X first (the one he
screenshotted), then checked for the same pattern everywhere else in the
app rather than treating it as a one-off -- found the IDENTICAL bare-
icon-no-background close button on every single modal header in the app:
Activity Log, Blood Pressure, Documents, Sleep's "Log ___" sheets,
Food Log's three (Add to Meal / serving-confirm / Custom Food), and
Insights' detail-card header -- 9 instances total across 7 files, every
one just an 18-20px icon sitting in open space with no real tap target.
All rebuilt the same way: a real 34px circular button with a subtle
tinted background (`${textSecondary}20`, the same tint-badge pattern
already used elsewhere in the app), a bolder stroke width on the X
itself, and `AnimatedPressable` instead of plain `Pressable` for real
press feedback -- matches standard modal-close UX (a clearly
discoverable, properly-sized target), not just a visual bump. Left
Activity Log's OTHER small X (the "clear custom minutes" button inside
the preset form, 14px) alone -- that's a different control, not a modal
close, and sizing it the same way would read as over-emphasized for
what it does.

**Daily Progress spacing.** `scrollContent`'s `gap` (which spaces every
row AND section title apart) was `Spacing.two` (8px) -- widened to
`Spacing.three` (16px) for real breathing room between the checklist and
sub-goal rows.

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
confirming the close buttons read as clearly bigger/bolder on at least a
couple of the affected screens (Food Log and Sleep are good spot-checks,
being two different modal shapes), and that Daily Progress's rows now
have visibly more room between them.

## Ask Iris's compact "Keep/Once" toggle wording clarified (2026-12-16)

Darren, on the floating Ask Iris popup: "the word keep by itself...
isn't really descriptive enough. And once could be a little more
elaborate as well."

Confirmed the compact popup was abbreviating all the way down to bare
"Keep"/"Once" (`coach-chat-panel.tsx`'s own `compact ? 'Keep' :
'Keep Listening'` / `compact ? 'Once' : 'Listen Once'` -- the full
screen already shows the complete "Keep Listening"/"Listen Once" labels,
only the compact popup was this terse). Changed the compact labels to
**"Keep On"** and **"One Reply"** -- each adds one real word of context
(stays on vs. handles one reply and stops) over the bare original while
staying about as compact, rather than the full "Keep Listening"/
"Listen Once" which was the original reason this got abbreviated in the
first place (fitting the floating popup's narrower width). Also added
`numberOfLines={1}` to both labels as a safety net, so if the new
wording is still tight on some device width, it ellipsizes instead of
wrapping to a second line and breaking the pill's layout -- and swapped
the switch itself onto the new `AnimatedPressable` for a bit of press
feedback while in this area.

`npx tsc --noEmit` clean. **Not visually verified** -- I can't see how
much horizontal room the compact popup actually has, so worth Darren
specifically confirming "Keep On" and "One Reply" both read cleanly on
one line, not clipped or wrapped, in the floating popup specifically
(the full-screen Ask Iris view is unaffected, it already showed the
full long-form labels).

## Same "Invalid Date" bug on Charts & Metrics -- found and fixed in the ONE shared helper backing all 7 metric trend charts, plus a full app-wide sweep (2026-12-16)

Darren, right after the Sleep Tracking fix: same "Invalid Date" text
under the Sleep AND Weight trend charts on Charts & Metrics, and asked
to check the whole app since other cards might be silently showing the
same thing without having been expanded/looked at yet.

**Confirmed real and systemic, not a one-off.** `charts-screen.tsx`'s
`shortDate()` is the ONE shared helper backing the x-axis label for
ALL SEVEN metric trend charts on that page (glucose, weight, A1C, sleep,
heart rate, SpO2, stress) -- and it had the exact same bug just fixed in
Sleep Tracking: unconditionally appending `'T00:00:00'` onto a date
string that, for at least the weight and sleep endpoints (confirmed
live in the screenshot), already comes back as a complete ISO timestamp.
Fixed with one conditional check (`dateStr.includes('T')`) so it
correctly handles both a bare "YYYY-MM-DD" and an already-complete ISO
string -- covers all 7 charts with the one fix, not just the two Darren
happened to have open.

**Full app-wide sweep done, per Darren's explicit ask to check
everything**: grepped for the exact buggy pattern
(`+ 'T00:00:00'`) across the whole `src/` tree -- after this fix, zero
remaining instances anywhere. Also reviewed every other
`new Date(...)`/`.toLocaleDateString()`/`.toLocaleString()` call site in
the app (Account's message timestamps, Blood Pressure's chart/entry
dates, Documents' record dates, Daily Progress's date-strip math) --
every one of them either parses a raw API date string directly with no
risky concatenation, or operates on an already-constructed `Date` object
(not a raw string at all). No further instances of this bug class found.

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
confirming every one of the 7 Charts & Metrics trend charts now shows a
real date range under its x-axis, not just Sleep and Weight.

## Sleep Tracking: "Invalid Date" under the chart + a raw ISO timestamp dumped in the Nightly Log card, both fixed (2026-12-16)

Darren's screenshot: Weekly Sleep Stages chart's x-axis read literally
"Invalid Date", and the Nightly Logs card below it showed the raw API
value ("2026-12-15T00:00:00.000Z") instead of a formatted date.

**Real, confirmed root cause for both, same underlying mistake twice.**
`log.date` already comes back from the API as a full, valid ISO
timestamp string -- but `weeklySleepData`'s chart-label line did
`new Date(log.date + 'T00:00:00')`, appending a second time component
onto an ALREADY-complete ISO string (producing an unparseable
"...000ZT00:00:00"), which is exactly what rendered as the literal text
"Invalid Date" once passed through `toLocaleDateString()`. The Nightly
Log card's date line never formatted `log.date` at all -- just rendered
the raw string directly.

**Fixed**: the chart label now parses `log.date` directly (it's already
a valid date, nothing to append), and the card now formats it the same
way the rest of the app does (`toLocaleDateString` with weekday/month/
day/year, matching blood-pressure-screen.tsx and documents-screen.tsx's
existing convention) instead of showing the raw ISO string. CSV export's
own use of the raw `l.date` value was left untouched -- a raw ISO date
in exported CSV data is normal, that was never the bug.

`npx tsc --noEmit` clean. Not yet clicked through live.

## Iris chat animations + real latency fix; app-wide tactile press feedback started (2026-12-16, same morning)

Darren's long message: wants the chat to animate more (typing dots
during voice, messages "going up on screen"), wants the gap between
speaking and a reply shortened if at all possible, and wants the whole
app to feel less "dry" generally -- more fluid motion as a branding/UX
point, not just chat.

**1. Typing-dots bubble never showed during Voice Chat -- real, confirmed
gap, not a request for something new.** The bubble (built 2026-12-15) was
gated on `isSending`, a state ONLY ever touched by the typed-message send
path (`handleSend`) -- `useVoiceChat`'s `onTranscriptReady` calls
`sendText()` directly with nothing setting `isSending` around it, so a
voice exchange's "she's thinking" moment had zero visual feedback the
whole time. `useVoiceChat` already tracks exactly this as its own
`'thinking'` phase (used for the "Thinking..." status label) -- the fix
is reusing it: `ListFooterComponent` now shows the bubble on
`isSending || voiceChat.phase === 'thinking'`, covering both paths with
no new state.

**2. New `AnimatedMessageBubble`** -- every real sent/received message
(not the welcome message, already on screen at open) now fades in +
slides up 14px over 220ms on arrival, via a mount-time effect keyed by
the FlatList's existing stable `keyExtractor`, so it only ever plays
once per message, never replays on an unrelated re-render.

**3. Real latency fix, not just animation -- found by reading the actual
request path, not guessed.** Two genuine serial delays were stacked in
front of every single message, voice or typed:
- `coach-chat-panel.tsx#sendText` used to `await refetchLanguage()`
  (a full `GET /api/settings` round trip) BEFORE even starting the real
  chat request. Changed to fire-and-forget -- this message goes out
  immediately on whatever `languageRef` already holds (correct in the
  overwhelming common case), and the fetch's result is ready in time for
  the next message if the language was just changed.
- Backend (`healthcare-ai-main/backend/src/server/chatbot/controller.js`):
  the DOB lookup (for generation-tone) and the full coach-context build
  were two independent, sequential `await`s stacked one after another
  even though neither depends on the other's result -- now run
  concurrently via `Promise.allSettled`, same fail-soft behavior
  preserved for each. The daily-chat-cap check stays sequential/first on
  purpose (it's a genuine early-exit). Pushed to `origin/main`
  (`9a73c5b`); not yet attempted on `peterorigin` given its documented,
  not-yet-resynced drift (see that repo's own CLAUDE.md).
- The Bedrock LLM call itself (the actual generation time) is the one
  piece neither of these touches, and isn't something client/backend
  restructuring can shrink -- that's provider-side.

**4. New `src/components/animated-pressable.tsx`** -- a drop-in
`Pressable` replacement adding a real scale-down-on-press animation.
Audited every `Pressable` in the app first: not one styled the `pressed`
state or used `android_ripple`, so literally every tap anywhere in the
app gave zero visual feedback that it even registered -- the single
highest-leverage "feels dry" fix available, per Darren's own framing
("branding and UX 101"). **Deliberately not a blind find/replace of
every ~100+ Pressable in the app in one pass** -- too large, too risky
to sweep unsupervised. Applied to the first wave of highest-traffic
surfaces: `MatildaDrawer`'s nav items (the single most-tapped control in
the whole app), Dashboard's Quick Actions cards and every Quick Log Save
button, and Daily Progress's date chips, checklist rows, and sub-goal
rows. Swap in more call sites screen-by-screen in future graphics
passes, same pattern.

**Parity check, this pass**: spot-checked Ask Iris's feature set against
web's `MyCoach.tsx` (medical disclaimer footer, Keep Listening/Listen
Once toggle, `{{LINK:page|Label}}` deep-link buttons) -- all three
already ported, no new gap found there. Settings' own documented gap
list (theme switcher, text size, Voice Chat silence-timer slider,
autoSave -- see that file's header comment) still stands as the real,
current parity backlog; not re-audited from scratch this pass given
time, worth a dedicated full sweep next.

`npx tsc --noEmit` clean. Not yet clicked through live.

## Clinician Access card restructured; Daily Progress date-strip stopped jumping to the far right on tap (2026-12-16)

Darren, two more real items from a fresh morning pass.

**1. "Accepted low and left in the card...is bothering me."** The status
badge was the LAST line of a stacked text column on the left (practice
name, clinician label, status), vertically centered against the whole
row -- reading as buried at the bottom with no visual relationship to the
Disconnect/Accept-Decline action on the right. Restructured
`account-screen.tsx`'s clinician-link card into two real rows: practice
name + status badge share a top row (badge now mirrors the name it
describes instead of sitting three lines below it, and is now a real
pill -- `${color}20` tint background, matching the icon-badge treatment
used elsewhere in the app), optional clinician label on its own line,
then the action (Disconnect, or Accept/Decline) right-aligned on its own
bottom row.

**2. Date-strip jump-to-right on tap.** Confirmed real, root cause found
by reading `dateRange`'s own `useMemo`: it rebuilt itself from
`selectedDate` on every single render -- always "6 days before
selectedDate through selectedDate" -- so whichever chip was just tapped
immediately became the new rightmost entry of a freshly-regenerated
strip. Decoupled the visible window from the selection: a new
`rangeAnchor` state now drives `dateRange`, untouched by a chip tap, so
tapping any date already visible in the strip just highlights it in
place. `rangeAnchor` only moves when the chevron arrows
(`goPrevDay`/`goNextDay`) step the selection outside the currently
visible window, sliding by exactly one day to keep the new selection in
view -- not re-centering or re-ending on it every time.

`npx tsc --noEmit` clean. Not yet clicked through live.

## Dashboard's top margin fixed -- a real double-applied safe-area inset, unique to this screen (2026-12-15, same evening)

Darren: "Top margin is too big. You can see the blank space before the
top border. Other pages are ok."

**Real, confirmed cause, found by direct comparison, not guessed.**
`src/app/index.tsx` (Dashboard) was the only screen in the entire app
wrapping its content in `<SafeAreaView edges={['top']}>`. Every sibling
screen (`account-screen.tsx` and the rest) correctly uses
`edges={['bottom']}` only -- because `MatildaDrawer.tsx`'s
`Drawer.Navigator` already renders a real header (`headerShown: true`,
the "Dashboard"/"Account"/etc. title bar every screen already has) which
accounts for the top safe-area inset on its own. Dashboard was applying
that same top inset a SECOND time on top of the header's own, pushing
its content down by an extra ~50pt that no other page in the app has.
Fixed: `edges={['top']}` -> `edges={['bottom']}`, matching every other
screen's convention exactly.

While investigating, also found and fixed a smaller, real, redundant
spacing issue in the same area: `dateRow`'s own `marginBottom:
Spacing.two` was stacking on top of `scrollContent`'s flex `gap`
(which already adds spacing between every child in that column) --
removed the now-redundant `marginBottom`.

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
confirming Dashboard's content now starts right under the header, same
gap as every other page.

## Key-prop warning FOUND AND FIXED, via the expanded LogBox stack trace Darren sent (2026-12-15, same evening)

Closes out the item flagged across the last several entries as
unresolved despite three independent automated sweeps -- all three
sweeps were correct that there was no literal missing `key=` anywhere in
the codebase, which is exactly why static analysis alone couldn't find
this one.

Darren tapped the warning banner (not its X) and sent the expanded
LogBox view, which named the real culprit directly: "Check the render
method of `ScrollView`. It was passed a child from AccountScreen" ->
`account-screen.tsx` line 417-418, `visibleLinks.map((link) => (<View
key={link.invite_code} ...`.

**Real cause: not a missing key, a non-unique one.** `invite_code` WAS
present as a key on every item -- but `healthcare-ai-main`'s own
CLAUDE.md documents a known, real backend data-quality issue: a patient
can end up with duplicate `clinician_links` rows (see that repo's "A1C
sync mismatch" follow-up entry, "Cleanup needed on Darren's data...
there are now two duplicate accepted clinician_links rows for his own
account"), and depending on how a given row was created, `invite_code`
itself can come back empty/null rather than a real generated code. Two
`visibleLinks` entries sharing the same key value (whether a duplicated
real code or two empty ones) is exactly what produces this specific
warning -- React's message for a non-unique key is textually identical to
its message for a missing one, which is why grepping for "no key=" came
up empty three times: the key was there, it just wasn't unique for every
item.

**Fixed**: the map now also takes the array `index` and keys on
`` `${link.invite_code || 'link'}-${index}` `` -- guarantees a unique key
per rendered item regardless of what the backend returns, without
needing the underlying duplicate-row data cleaned up first (that cleanup
is still a separate, real to-do flagged in the backend repo's own
CLAUDE.md, unrelated to this client-side fix).

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
confirming the warning doesn't resurface on Account (especially since
his own account is a known case with duplicate clinician_links rows per
the backend notes above, making this exactly the account most likely to
have exercised the bug).

## Real "Unauthenticated" bug found and fixed (concurrent SecureStore-read race); card-border pass completed everywhere (2026-12-15, same evening, Darren's Dashboard screenshot)

Darren's screenshot: Dashboard showing a raw red "Unauthenticated" line
right under the date, while every metric card below it (steps, weight,
calories) showed real, correctly-loaded data -- a genuine contradiction
worth chasing down, not dismissed as cosmetic.

**Root cause, found by reading the actual request path, not guessed.**
`loadDashboard()` fires 7 API calls at once via `Promise.allSettled`.
`api/client.ts#apiFetch` calls `getAccessToken()` independently for EVERY
request -- and `getAccessToken()` had zero caching, hitting
`SecureStore.getItemAsync` (the OS keychain/keystore) fresh on every
single call. Firing 7 concurrent keychain reads for the exact same token
is a real, known source of occasional flakiness -- one read returning
null or throwing while its siblings, fired at the same instant, succeed.
When that happens, `apiFetch` sends that one request with no
`Authorization` header at all, and the backend's `resolveUser` middleware
correctly 401s it with `{ error: "Unauthenticated" }`
(`user.controller.js`) -- while the other 6 concurrent calls, which
happened to get a real token back, all succeed. This exactly explains the
screenshot: `/api/user/active`'s rejection set the page-level `error`
state (rendered in red), while `glucoseRes`/`stepsRes`/`weightRes`/etc.
all fulfilled normally in the very same batch.

**Fixed, two parts:**
1. `api/auth.ts#getAccessToken` now caches the token in memory
   (`cachedToken`) and, critically, collapses concurrent calls into ONE
   real SecureStore read via a shared `inFlightRead` promise -- every
   request in a batch like Dashboard's now gets the exact same resolved
   value instead of racing 7 independent keychain reads. Invalidated on
   every real token change (`storeTokens` on sign-in, `logout`) so a
   stale value can never survive an auth-state transition.
2. Independent of the race fix, the Dashboard's error-banner logic was
   also wrong on its own terms: it only ever derived the page's error
   state from `/api/user/active` specifically -- the LEAST consequential
   of the 7 calls (it only backs the greeting's first name, which already
   has a graceful no-name fallback) -- while every other, more meaningful
   call's failure was silently ignored. Removed that error-surfacing
   entirely (and the now-fully-dead `error`/`setError` state along with
   it) -- a transient failure of this one soft-dependency call should
   never again show a raw backend error string across the top of an
   otherwise correctly-loaded dashboard.

**Card-border pass, completed.** Also swept the whole app one more time
for the same near-invisible `borderColor: colors.backgroundSelected`
pattern already fixed in the two passes above, and found several real
stragglers Darren's "the Quick Actions below don't have the borders"
report pointed at directly: Dashboard's `quickLogCard` (had no border at
all) and `actionCard` (had a border, just the same invisible shade as the
background -- exactly Darren's complaint), Dashboard's Recent Insights
row, Daily Progress's "derived" (auto-from-Food-Log) row outline, the
floating Ask Iris popup card (`MatildaDrawer.tsx`), and every bottom-
sheet modal card (Activity Log, Blood Pressure, Documents, Food Log,
Sleep, and Insights' own detail modal) -- all now use the real teal
`cardBorder` token. **Deliberately left alone, consistency with the
earlier passes' reasoning**: every plain text input/`quickLogInput`
field, the Fasting/Post-Meal `typeToggle` buttons, Ask Iris's chat
message bubbles (a teal border on every single reply would clutter an
ongoing conversation more than it would "pop"), and the voice-chat mic
toggle button -- all small controls or high-repetition elements where a
border reads as noise rather than polish. This should now be a genuinely
complete sweep: every actual card/row container in the app uses
`cardBorder`.

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
specifically re-checking that the Dashboard no longer shows the
Unauthenticated banner (even after navigating away and back a few times,
since the race was intermittent/timing-dependent) and that Quick Actions
now reads with a visible border like every other card.

## Scroll indicator hidden app-wide (real fix attempt #2); key-prop warning STILL not located despite 3 exhaustive automated sweeps -- needs the expanded warning text (2026-12-15, same evening, Darren's screenshot)

Darren sent a fresh screenshot on Charts & Metrics (all-empty-data state,
no chart actually rendered) showing both a persistent thin vertical line
running the full height of the screen -- NOT at the true left edge, but
inset -- and the key-prop LogBox warning banner, confirming neither the
earlier "remove the nested horizontal ScrollView" fix nor the earlier
"no missing key found" conclusion actually resolved what he's seeing.

**Vertical line, real fix attempt #2.** Since this screenshot shows zero
chart data (every card reads "No ... logged yet"), `TrendLineChart`
never even renders in this exact view -- ruling out the earlier nested-
ScrollView theory as the active cause here specifically. Checked every
`<ScrollView>` in the app (`grep -rn "<ScrollView"`): none of the main
page-level vertical ScrollViews set `showsVerticalScrollIndicator`
anywhere, while every HORIZONTAL ScrollView in the app already
consistently sets `showsHorizontalScrollIndicator={false}` (Daily
Progress's date strip, Documents' category/type rows). That's a real,
confirmed inconsistency -- vertical indicators were never deliberately
hidden anywhere, horizontal ones always were. Rather than keep guessing
at why the native indicator might be rendering in the wrong place (iOS's
UIScrollView draws it natively; RN doesn't expose a way to reposition
it, and nothing in this app forces RTL -- checked, no `I18nManager`
usage anywhere), **hid it outright** on every main-content
`showsVerticalScrollIndicator={false}` across all 12 files with a
page-level ScrollView (index.tsx, account/activity-log/blood-pressure/
charts/daily-progress/documents/food-log/insights/settings/sleep
screens, MatildaDrawer's nav list) -- same design choice already applied
consistently to every horizontal scroll in this app, and a guaranteed
fix for the reported symptom regardless of its exact native root cause.

**Key-prop warning: still not found, despite three separate exhaustive
passes now (two before this entry, one just now).** This pass ran an
automated script over every `.tsx` file in `src/` that finds every
`.map(` call, balances its parens to extract the full callback body, and
flags any whose body contains JSX (a `<Tag` pattern) but no `key=`/`key:`
anywhere in that body -- **zero results across the whole app.** Also
separately scanned for the other ways this exact warning can fire: raw
JSX array literals (`[<Foo/>, ...]` not built via `.map()`),
`React.Children`/`cloneElement` usage, and `Object.entries/keys/values`
iteration anywhere followed by unkeyed JSX -- all came back clean too.
Manually re-verified `charts-screen.tsx` and `trend-line-chart.tsx`
(the two files touched most recently, most likely to have introduced
this) line by line -- every map (gridlines, data points, axis labels,
range chips) already has a `key`. Re-checked `MatildaDrawer.tsx` (the one
component mounted on literally every screen, so a strong candidate for
"shows up on Blood Pressure AND Charts") -- both `MENU_ITEMS.map()` calls
there are also keyed correctly.

**Given three independent static-analysis passes have found nothing,
this needs the warning's own expanded/full text or component stack to
actually locate it** -- tapping the LogBox banner (rather than its X) in
the dev client normally expands to show which component/file is
responsible, which is real diagnostic information nothing here can
substitute for. Flagged to Darren rather than continuing to guess
blindly a fourth time.

`npx tsc --noEmit` clean. Not yet clicked through live -- worth Darren
specifically confirming the vertical line is gone (should be, now that
the indicator's hidden outright) and, if he can, tapping the warning
banner itself (not its X) to get the expanded stack trace for the still-
open key-prop question.

## Teal card-border pop pass extended to the rest of the app; Iris's own data gap found and fixed (2026-12-15, same evening, two more follow-up messages)

Darren confirmed the teal-border pass above looked good and, separately,
caught a real bug: asked Iris his weight right after logging it (visible
correctly on Dashboard) and she had no idea. Also asked for the Iris
floating button to bounce-snap to an edge (see entry above -- same
request, just restating it clearer: "that is the move"), and to extend
the card-border/contrast pop to the rest of the app, not just the four
screens covered above.

- **Iris's own data gap, backend (`healthcare-ai-main`, not this repo)**:
  confirmed `coach-context.service.js` never referenced weight anywhere,
  on any platform -- same bug class as the already-fixed blood-pressure/
  health-records gaps. Fixed there (full writeup in that repo's own
  CLAUDE.md) -- weight, plus heart rate/SpO2/stress found missing the
  same way while checking what else the clinician export already knew
  that Iris didn't. Nothing to change on the mobile side for this one;
  it's a shared backend context block.
- **Card-border pass extended to every remaining screen using
  `backgroundElement`** -- the same `cardBorder` teal token from the
  first pass, applied to: Activity Log (`stepsCard`, `presetsCard`,
  `entryRow`), Food Log (`totalsCard`, `foodRow`, `previewCard`,
  `searchBox`, `customFoodRow`, `resultRow`), Blood Pressure
  (`latestCard`, `chartCard`), Sleep (`weeklyCard`, `card`), Settings
  (`row` -- the shared helper every settings section's toggles render
  through, so this one change covers most of the page at once;
  `usageCard`; `languageRow`), and the shared `two-factor-section.tsx`
  (`card`). Deliberately left alone, same reasoning as Insights in the
  first pass: Blood Pressure's `entryRow` and Documents' `entryCard`
  already carry their own intentional category-colored left-accent strip
  (`borderLeftWidth`/`borderLeftColor`) -- a full border there would
  compete with that existing design, not reinforce it. Plain text
  `input` fields were also left alone throughout -- "more pop on the
  cards" reads as containers/rows, not every form field, and bordering
  every single text input would be visually noisy rather than "pop."
  This should now cover every screen in the app that has a
  `backgroundElement`-colored card/row.

`npx tsc --noEmit` clean. Not yet clicked through live.

## Iris language switcher, Insights read-fade, FAB edge-snap+bounce, teal-border contrast pass (2026-12-15, same evening, follow-up messages)

Four more items from the same evening's testing session.

- **"English and Espanol switcher at the bottom of settings does not
  work... that needs to change the displayed language as well as
  Iris's language."** Root-caused the Iris half: confirmed via
  `settings.controller.js`/`settings.service.js`/`settings.validator.js`
  the backend correctly persists `language` -- not a backend bug. The
  real cause: `coach-chat-panel.tsx`'s `languageRef` was only ever
  populated once, in a mount-time effect. Since React Navigation's
  Drawer keeps the Ask Iris screen's instance of this component
  permanently mounted (same stale-screen bug class as the Dashboard
  weight fix above), changing the language in Settings after Ask Iris
  had already been opened once was never picked up. Fixed with a new
  `refetchLanguage()`, called on mount AND fresh at the start of every
  `sendText()` -- so every send uses whatever's actually saved right
  now, regardless of this component's mount lifecycle. **The other
  half of Darren's ask -- changing the DISPLAYED app UI language, not
  just Iris's -- is NOT done.** This app has no i18n/translation layer
  at all today (no `t()` helper, no translations file, every screen's
  text is a hardcoded English string literal) -- that's a real,
  separate, large undertaking (same category as web's own translation
  sweeps documented in `healthcare-ai-main`'s CLAUDE.md: hundreds of
  strings across every screen, a locale-aware date/number layer, a
  shared `useLanguage()`/`t()` pattern threaded through every
  component), not a quick follow-up to the Iris-language fix. Flagged
  to Darren rather than silently scoped down -- needs an explicit
  go-ahead before starting, given the size.
- **Insights card didn't fade its colored left border when marked
  read** -- only the unread dot was removed; `cardUnread: { opacity: 1
  }` was a no-op, so a read card had no distinguishing fade at all.
  Confirmed against web's real `.insight-card.read { opacity: 0.65 }`
  (applied to the WHOLE card, which is why its child border-strip fades
  too -- opacity cascades to every child uniformly). Fixed the same way:
  new `cardRead: { opacity: 0.65 }` applied to the whole card
  `Pressable` when `item.read`, in place of the old no-op.
- **Iris floating button: "can be dropped literally anywhere... common
  practice for it to magnetize towards the far left or right edge...
  the native settings cog inside the development app has that
  functionality."** The FAB has been draggable since earlier tonight
  (PanResponder + Animated.ValueXY, persisted via SecureStore) but only
  ever clamped to the screen edges, never snapped. Fixed:
  `onPanResponderRelease` now picks whichever edge (left/right) the
  button's center is closer to and springs there -- same reference
  Darren named (Expo Dev Client's own floating dev-menu bubble). Y is
  left alone (just screen-clamped), only X snaps. Also added the
  requested bounce: the settle spring uses `friction: 5, tension: 60`
  (overshoots past the edge and springs back) instead of the old plain
  `friction: 7` settle.
- **"A little bit more pop... brighter teal border on most of the
  cards... reference the brighter colors of the Iris icon."** Audited
  every screen using `colors.backgroundElement` for its cards and found
  a real, consistent gap: Dashboard's cards had a border, but it was
  `colors.backgroundSelected` -- nearly the same shade as the card's
  own background, so visually it read as no border at all; Account and
  Charts & Metrics' cards had NO border at all (`CardShadow` is
  shadow-only, adds no border); Daily Progress's unchecked checkboxes
  had the same near-invisible `backgroundSelected` outline Darren
  flagged as low-contrast. New `cardBorder` token in `theme.ts`
  (`rgba(0, 188, 212, 0.28)` dark / `rgba(0, 151, 167, 0.28)` light --
  the same teal family as `accent`, the Iris-icon color, just
  low-alpha so it reads as an edge, not a glow) applied to: Dashboard's
  metric cards (replacing the old invisible border), every Account
  card (6 usage sites, `borderWidth` added to the style since it had
  none), every Charts & Metrics card (2 usage sites, same), and Daily
  Progress's checklist/sub-goal rows (both previously border-less).
  Daily Progress's unchecked-checkbox border separately bumped from
  `backgroundSelected` to `accentDim` at `borderWidth: 2` (brighter,
  teal-family, but dimmer than the full-bright `accent` used when
  checked, so unchecked still reads as visually distinct from checked).
  Insights cards were deliberately left alone -- their left-edge-only
  severity strip (`borderLeftWidth: 3`, no full border) is an
  intentional port of web's own `.insight-card` design, not a gap.
  **Scope note**: this pass covered the screens Darren has specifically
  called out across tonight's messages (Dashboard, Account, Charts &
  Metrics, Daily Progress) plus the one shared token everything else
  can adopt from -- it did not touch every single
  `backgroundElement`-using screen in the app (Activity Log, Food Log,
  Blood Pressure, Documents, Sleep, Settings, two-factor-section,
  explore/app-tabs). Worth a further pass applying the same
  `cardBorder` token there too if Darren wants the "most of the cards"
  treatment to be literally every remaining screen, not just these four.

`npx tsc --noEmit` clean across all 8 changed files. Not yet clicked
through live -- needs Darren to reload the dev client.

## Big live-testing bug/polish batch (2026-12-15, Darren's long list after the Dashboard/Charts richness pass)

Darren tested everything live after tonight's richness passes and sent
a long list of bugs + polish items in one message. All addressed:

**Real bugs:**
- **Dashboard showed stale data** after Iris logged his weight via chat
  -- it appeared correctly on Charts but Dashboard's Weight card still
  said "No weight logged yet." Confirmed the backend is consistent
  (Iris's log_weight tool and the manual POST both call the same
  upsertWeightLog) -- Dashboard just never re-fetched after its initial
  mount, and React Navigation's Drawer keeps screens mounted across
  navigation. Fixed with `useFocusEffect` (replacing the old mount-only
  effect) -- Dashboard now refreshes every time it gains focus.
- **Charts & Metrics' vertical scrollbar rendered wrong** (cut off on
  the left) -- a direct regression from the richer-trend-chart commit
  earlier tonight, which had wrapped each of 6 charts in its own
  horizontal ScrollView. Nested horizontal ScrollViews inside one outer
  vertical ScrollView is a known source of exactly this kind of
  scroll-indicator confusion on iOS. Fixed by dropping the nested
  scroll entirely -- back to a fixed-width chart with up to 5
  intelligently-sampled x-axis labels instead of either only-first/last
  or every-single-one.
- **Daily Progress's "Eat Breakfast"/"Track Carbohydrate Intake"
  checkboxes "don't work"** -- confirmed this is intentional, matching
  web exactly (both are auto-derived from real Food Log data, not meant
  to be tapped). The real problem was clarity, not logic: the only
  signal was a tiny italic tag, easy to mistake for "the checkbox is
  broken." Made the row visually distinct (outlined, not filled) when
  derived, with an icon + a clearer "Auto, from Food Log" label.

**Graphics/polish:**
- Ask Iris: real 3-dot "thinking" animation (bouncing, staggered,
  ported exactly from web's .typing-indicator spec) replacing a plain
  spinner; the floating popup now fades + slides in over 240ms instead
  of appearing instantly.
- Account: Clinician Access status text ("accepted," etc.) now uses
  real per-status colors (amber/cyan/gray, exact values from
  AccountManagement.css) plus a small status dot, instead of always
  being plain gray.
- App-wide: widened the gap between a bright label and its muted
  secondary text from a flat 2px to 4-5px across 7 files (Settings'
  row descriptions -- Darren's own literal example -- Account, Activity
  Log, Blood Pressure, My Documents, Food Log, 2FA).
- Daily Progress: fixed the date-strip chip text sizing ("Yesterday"
  was tight enough to wrap/crowd against the day number below it,
  inconsistent with the short 3-letter weekday chips around it) --
  auto-shrink + wider chip + bigger internal gap.
- Settings: audited every section against the real, current web
  Settings.tsx rather than assuming the existing mobile structure was
  right. Found and fixed one real mismatch -- the clinician-sharing
  toggle was under an invented "Privacy" heading; web has no such
  section, that toggle actually lives in web's real "Ask Iris" section
  alongside the usage indicator. Restructured to match. Every other
  still-missing web Settings item (theme, text size, the Voice Chat
  silence slider, autoSave) is now documented in the file's own header
  comment with the real reason it isn't a quick add, confirming nothing
  was silently missed.
- Charts & Metrics: every card header icon now sits in a colored badge
  circle (matching Dashboard's own treatment), closing the last
  bare-icon gap -- the richer trend chart (gridlines + gradient fill)
  already renders inside each of these same cards, not separately.

**Known limitation, explained rather than attempted:** My Documents
still can't upload a file from the phone -- this needs
`expo-document-picker`, a native module not in the current dev build,
which means another EAS build-and-reinstall cycle, not a quick fix.
Already flagged in this file's own parity backlog as the next
native-module batch item; download/manual-entry/edit/delete/category
all already work without it.

All typechecked clean. No new native module in any of this -- every
fix hot-reloads, no rebuild needed except (eventually) the file-upload
item above.


## Dashboard + Charts & Metrics: major graphics/richness pass (2026-12-15, Darren's "get better with the graphics in line with the desktop app" direction)

Darren, live, after the Activity Log/Food Log color pass: "continue
building off of what you see on the desktop app... I'm noticing
there's very few icons throughout the entire mobile app... in the
dashboard area... only those 4 squares there... in charts and metrics,
there should definitely be more of a chart to it." Two substantial
rebuilds, both audited against the real web source rather than
guessing at "richer":

**Dashboard** (`src/app/index.tsx`, full rewrite): web's real
Dashboard.tsx/.css has a 5th metric card (Calories/Nutrition -- mobile
only had 4), a status badge on every card (trend icon + real text:
"Within target range", "Excellent control", "X% of goal", weight
change since last entry), labeled min/target-label/max ticks under
every progress bar, a full Quick Log panel (glucose/BP/weight, right
on the Dashboard -- mobile had zero logging on this screen before,
only navigation), a Quick Actions row (4 icon shortcuts: Log Progress/
Ask Health Coach/View Documents/View Charts), and a richer Recent
Insights list (category icon colored BY CATEGORY -- a different
convention from the Insights page's own BY-SEVERITY coloring, confirmed
by reading both files -- plus a severity badge, age, unread dot, and a
real action button deep-linking via the same target_page map Insights'
detail modal uses). All colors/icons pulled from the real
`Dashboard.css`, nothing invented. Deliberate simplification: web's
Recent Insights is a literal HTML `<table>`, kept as a card list on
mobile instead since a table doesn't translate to a mobile layout.

**Charts & Metrics** (`src/components/trend-line-chart.tsx`, the one
shared component backing all 6 trend charts on this screen): added
real horizontal gridlines (3, evenly spaced, each labeled with its
value -- previously just one bottom baseline), a gradient area fill
under the curve (SVG LinearGradient fading to transparent -- a genuine
enhancement past web's own plainer hand-rolled chart on this specific
page), every x-axis label shown via horizontal scroll for ranges with
more than a handful of points (previously only first/last), a thicker
line, and bigger point markers. One shared upgrade cascades across
Glucose/A1C/Weight/Heart Rate/SpO2/Stress all at once.

Both typechecked clean. No new native module in either -- react-native-
svg's Defs/LinearGradient/Stop/Path are standard exports already
available (same package used for the QR code and Blood Pressure's
trend chart). Hot-reloads, no rebuild needed.


## Food Log: colored macro bars + real fiber tracking (2026-12-15, same color-pass thread as Activity Log above)

Continuing the color-pass request, re-checked Food Log against web's
`FoodLog.tsx`/`.css` and found the same gap as Activity Log had: web's
daily summary colors each macro distinctly with a progress bar against
its target (protein `#60a5fa`, carbs `#34d399`, fat `#fbbf24`, fiber
`#a78bfa`); mobile's totals card was plain monochrome numbers, no bars,
no color at all.

Fixed, and found a real tracking gap along the way: fiber is a full 4th
macro web tracks (own color, own 30g daily target) that mobile never
tracked -- the data already existed in `foodDatabase.ts` (every item
has a real fiber value), it just was never wired through `FoodItem`/
the add-to-meal flow/the custom-food form/totals. Wired end to end --
database-item adds now carry real scaled fiber, the custom-food form
gained a Fiber (g) field (saved to My Foods too), totals sum it like
every other macro. New `MacroBar` component (colored label + progress
bar) replaces the old plain `TotalStat` for all four macros, plus a
calorie badge matching web's own styling.

Typechecked clean. No new native module -- `persist()` already POSTs
the whole meals object with no field allowlist, so no backend change
was needed for fiber to round-trip.


## Fixed: keyboard hiding bottom-sheet modals app-wide + real per-category color pass on Activity Log (2026-12-15, same thread as the splash-screen fix above)

Two more live reports from Darren, same session. Both fixed:

**Keyboard hiding modal content.** Darren: Food Log's "Add to Lunch/
Dinner" sheet gets covered by the keyboard when typing. Confirmed the
real cause and, rather than patch only the one screen he hit, grepped
for every screen sharing the same bottom-sheet modal pattern WITH a
text field -- found the identical bug on Activity Log, Blood Pressure,
My Documents, and Sleep Tracking too (5 screens total). Every one of
these modals was a plain `View` with `justifyContent: 'flex-end'` and
no `KeyboardAvoidingView` -- nothing ever pushed the sheet above the
keyboard once it opened. Fixed all 5 the same way (iOS: `behavior:
'padding'`; Android: `undefined`, since Android's own
`windowSoftInputMode` already resizes the screen by default).

**Color pass on Activity Log.** Darren: "all over the desktop patient
UI there are plenty of colors assisting icons for things like HIIT,
different types of workout activities... use a little bit more color
in the mobile app, but only use inspiration from the desktop app."
Activity Log was the clear gap -- web colors every entry, preset, and
category selector by type (walk cyan `#00bcd4`/Footprints, workout
orange `#ff9800`/Dumbbell, recreation purple `#9c27b0`/Sparkles --
exact values and icons pulled from `ActivityLog.tsx`'s real
`getCategoryIcon()` and `.activity-icon.*` CSS), while mobile's whole
screen was monochrome with no icon at all. New `CATEGORY_META` map
applied to logged entries (a colored icon circle), the category
selector in the Log Activity form (colored icon + tint when selected),
and the Quick Logs presets (icon + colored left border). Also audited
Charts & Metrics, My Documents, and Dashboard's existing per-metric
colors against their real web sources while doing this pass -- all
three already matched exactly from earlier work tonight, no further
gaps found there.

Both typechecked clean. No new native module in either -- pure
layout/style changes, hot-reload, no rebuild needed.


## Graphics pass: fixed an invented danger-red color + Voice Chat's active-state visual treatment (2026-12-15, same thread as the Voice Chat fix above)

Continuing Darren's "work on [voice]... as you work on another
graphic pass" instruction. Audited every hardcoded hex color across
the app's screens (grepped all `#RRGGBB` literals, cross-checked each
distinct value against the real web source) rather than waiting for
Darren to spot another mismatch live, same discipline as the earlier
graphics pass tonight.

- **`#ef5a5a`** (disconnect-button text, login/2FA error text, the
  chat error-bubble border) -- grepped the ENTIRE web source for this
  exact string: zero matches anywhere. This was never a real ported
  color, just an invented close-enough red. Web's actual, consistently
  -used danger/error red (`AccountManagement.css`'s own disconnect/
  alert rules) is `#f44336` -- the same Material red already used
  correctly elsewhere in the app (Blood Pressure's "High" category,
  the glucose metric icon). All 8 occurrences across Account, Login,
  2FA, Dashboard, and `coach-chat-panel.tsx` corrected to match.
- **Voice Chat's active-state button** was a solid `#ef5350`-filled
  circle with a white icon. Web's real `.voice-chat-toggle-button.active`
  (`MyCoach.css`) is a translucent red fill
  (`rgba(255, 107, 107, 0.22)`) with a red ring and `#ff6b6b` icon/
  text color -- a meaningfully different, more subtle treatment (that
  file's own CLAUDE.md documents an entire dedicated graphics pass
  just on getting this exact button's border/fill right on web).
  Matched exactly in `coach-chat-panel.tsx` -- RN approximates web's
  inset box-shadow ring with a colored border, same visual effect.

Typechecked clean. No new native module -- pure style change,
hot-reloads, no rebuild needed.


## Voice Chat: fixed earpiece routing on later turns + sentence-chunked TTS for faster replies (2026-12-15, live bug report)

Darren, live, trying Voice Chat on his phone: "still too quiet... I
think it's still going through the earpiece instead of the
speakerphone" + "Iris is a little slow to respond." Both real,
confirmed by reading `useVoiceChat.ts`, both fixed -- see the file's
own header comment for the full technical writeup, short version here:

1. **Earpiece routing**: `shouldRouteThroughEarpiece: false` was only
   ever applied once, at the moment Voice Chat is first toggled on.
   `ExpoSpeechRecognitionModule.start()` -- called again at the start
   of every single listening turn -- configures its own recording
   AVAudioSession on iOS, which very plausibly resets that route
   override each time. So the first reply might have sounded right,
   every reply after the mic re-engaged for a second turn was likely
   routing back to the quiet earpiece speaker. Fixed by factoring the
   override into a `forceSpeakerRoute()` helper and re-applying it
   immediately before every playback, not just once per session.
2. **Slow replies**: the whole reply was synthesized as one TTS
   request, so nothing played until the ENTIRE reply had finished
   synthesizing server-side. Ported web's own fix for this exact
   problem (`CoachChatPanel.tsx`'s `splitForSpeech`/`speakCoachReply` --
   see that app's own CLAUDE.md, "Seventeenth follow-up"): split the
   reply into sentences (decimal-safe, won't fracture "98.6"), fire
   every sentence's synthesis request concurrently, play them back in
   order as each one's audio actually arrives. Time-to-first-sound now
   tracks the first (usually short) sentence, not the whole reply.

Typechecked clean. No new native module -- pure change inside the
already-linked hook, hot-reloads, no rebuild needed. **Not yet
re-confirmed live** -- worth Darren specifically testing a multi-turn
Voice Chat conversation (not just one exchange) and confirming the
second and later replies come through the speaker at full volume, and
that a longer reply starts speaking noticeably sooner than before.


## Blood Pressure, Activity Log, My Documents: three more real parity gaps found and closed in the same re-audit pass (2026-12-15, same thread as the Insights/Settings/Sleep/Daily-Progress entry above)

Continuing Darren's "keep going... getting closer in parity each time"
instruction (same thread, after he upgraded to Claude Max), re-audited
every remaining screen the backlog had marked "not yet re-audited" or
close-but-unchecked, rather than waiting for Darren to spot gaps live.
Three real, confirmed-by-direct-comparison gaps found and closed:

- **Blood Pressure**: no Recent Trend chart (web: a 14-reading
  systolic/diastolic Recharts line chart) and no CSV export. Added
  both -- the chart hand-rolled with `react-native-svg` (already
  linked, used for the 2FA QR code earlier tonight) as two polylines
  with dot markers, same 14-reading window and the same real stroke
  colors as web's own `<Line>`s (systolic `#e91e63`, diastolic
  `#00bcd4`); CSV export via RN's core `Share` API, same column order
  as web's `exportToCSV`.
- **Activity Log**: no "Quick Logs" presets (web: Morning Walk/HIIT
  Session/Evening Yoga, one tap opens a small inline minutes editor
  then logs through the real endpoint). Ported verbatim -- see the
  dedicated commit for the full writeup.
- **My Documents**: no one-tap "move to a different category" action
  (web: a per-document `<select>` calling the real
  `PATCH /api/health-records/:id/category`; mobile only changed
  category via the full edit modal). Added a folder icon per card that
  toggles an inline category-chip strip.

All three (plus the Sleep Tracking weekly chart/CSV-export and Daily
Progress date-navigation/4th-subgoal closures logged in the entry
above this one) are real, confirmed-by-direct-source-comparison gaps,
not invented busywork -- each was checked against the actual web
source file before building, same discipline as every other closure
tonight. Every change typechecked clean and needed no new native
module -- all hot-reload, no EAS rebuild required.


## Insights detail modal, Settings language picker + daily usage indicator (2026-12-15, same graphics/feature-parity thread as the entries below)

Two more parity gaps closed in the same pass as the rest of tonight's
work (draggable FAB, graphics pass, Charts & Metrics expansion, Ask
Iris floating popup -- all logged further down).

**Insights detail modal** -- web's Insights page has always let a
patient tap a card to see a full detail view (severity, the quoted
alert text, a "Physiological Analysis & Recommendations" section using
the real `detailed_message` DB column, a category-specific tip card,
and an action button that deep-links to the relevant page). Mobile
only ever showed the 3-line-truncated card with no way to see more --
a real, confirmed gap, not a stylistic choice. Fixed: `insights-screen.tsx`
now opens a real `<Modal>` on tap (marks read + opens, replacing the
old tap-to-mark-read-only behavior), built from the real
`detailed_message`/`target_page`/`action_label` columns (confirmed via
`insights.service.js`'s own `SELECT *`), with English category tips
ported verbatim from web's `translations.ts` (`dietTip1-3`/
`activityTip1-3`/`sleepTip1-3`). `target_page` values
(`activitylog`/`charts`/`metrics`/`foodlog`/`sleeptracking`) are a
genuinely different vocabulary from the chat {{LINK}} system's page
keys (`sleep`, not `sleeptracking`) -- confirmed by grepping every real
`createInsight()` call site, not assumed; both maps are kept separate
on purpose rather than merged.

**Settings: language picker + daily usage indicator.** Web's Settings
page has a language preference (`en`/`es`, read server-side by
Iris's chat/insights/alert-email generation -- NOT a UI translation
switch, the mobile app's own screens stay English for this pass, see
the "not attempted" note below) and a daily-chat-usage bar under
"Today's Chats with Iris" -- neither existed on mobile. Added both:
a two-chip language picker in a new "General" section (saves via the
existing `/api/settings` PATCH pattern), and a usage card
(`GET /api/chatbot/usage-today`, "N of 20 messages", a progress bar
that turns red at the cap) matching web's own usage-cap-bar styling
intent. **The actual functional payoff**: `coach-chat-panel.tsx` now
reads the saved `language` once on mount (`GET /api/settings`) and
sends it on every `/api/chatbot/completions` call instead of a
hardcoded `'en'` -- so a Spanish-speaking patient gets real,
server-generated Spanish replies from Iris today, even before any
mobile screen itself is translated. This was a deliberate, narrow
scope choice (see the "Not attempted" note in the entry below): wiring
just the `language` field through is low-risk and immediately useful;
a full UI i18n port is a separate, much larger piece of work, explicitly
not started this session.

Typechecked clean (`npx tsc --noEmit`, 0 errors) after both changes.
No new native module in either -- Darren needs no rebuild, both
hot-reload like any other screen/component edit. Pushed to both
`origin main` and `peterorigin main:mobile-app`.


## All 11 nav items built; Voice Chat + custom EAS dev-client pipeline live; full 100%-parity backlog below (2026-12-15, same thread as the repo-scaffold entry below)

Darren's explicit standing directive, verbatim: "I want to make sure
100% of the features and functions available in desktop are also
available in mobile." This entry is the tracked backlog that directive
calls for -- read it before saying a feature is "done" on mobile; a
screen existing is not the same as full parity with its web
counterpart, and the gaps below are real, not hypothetical.

**Built and confirmed working live this session** (10 of 11 drawer
items were real screens by the time this backlog was written; Charts
and My Documents landed in the same pass that wrote this entry, making
all 11 real):

- Real drawer navigation (`src/navigation/MatildaDrawer.tsx`) -- full
  port of the web Sidebar's item order/icons/labels, real MATILDA
  theme (navy/teal, not React Navigation's default blue), real logo.
- **Dashboard** -- real glucose/A1C/steps/weight/insights summary.
- **Ask Iris** -- real chat (`/api/chatbot/completions`), `{{LINK:..}}`
  deep-link buttons, `**bold**`/`- bullet` formatting, daily usage
  indicator, and a full **Voice Chat** (phone toggle, Keep Listening/
  Listen Once switch, real on-device speech-to-text via
  `expo-speech-recognition`, real TTS playback via `expo-audio`).
- **Insights**, **Food Log**, **Activity Log** (+ Steps), **Blood
  Pressure**, **Daily Progress**, **Settings**, **Sleep Tracking**,
  **Account**, **Charts & Metrics** (Glucose + Weight trend lines),
  **My Documents** (manual CRUD + real file download).

**The custom EAS development-build pipeline** (needed the moment
Voice Chat's native `expo-speech-recognition` module was added -- a
real native module breaks plain Expo Go for the WHOLE app, not just
voice, since Metro bundles everything together): Apple Developer
Program enrollment ($99/year, real payment, real multi-hour Apple-side
activation delay -- confirmed via Apple's own developer forums as a
common, sometimes multi-day wait, not a bug on our end), `eas init`
(`@dandre89/matilda-patient-mobile`), a real Apple Distribution
Certificate (EAS-generated), device UDID registration, iOS Developer
Mode enabled on Darren's phone, and `npx expo start --tunnel` (local
network discovery proved unreliable on his network, same root cause
documented elsewhere -- the tunnel's printed URL has to be pasted into
the dev client's "Enter URL manually" field). All confirmed working
live end to end.

**Four real bugs found and fixed this session** (full root-cause
detail in commit messages, `git log`):
1. Activity Log crash -- `GET /api/activity/log` nests its array one
   level deeper (`{data:{date,entries:[...]}}`) than Food Log's/
   Insights' flat `{data:[...]}`.
2. Settings stuck loading forever -- `/api/settings` returns the raw
   object directly, not wrapped in `{success,data}` like almost every
   other endpoint.
3. Dashboard's A1C card showed the OLDEST reading, not the latest --
   `GET /api/a1c` sorts `DATE DESC`, code assumed ascending.
4. Voice Chat audio was quiet even at max volume -- iOS routes
   playback through the quiet earpiece speaker once `allowsRecording:
   true` is set (needed for the mic) unless `shouldRouteThroughEarpiece:
   false` is also set. **Not yet confirmed fixed live by Darren** --
   re-test this specifically next time voice chat comes up.

**Known backend response-shape inconsistencies, worth checking before
wiring any NEW endpoint** (bit us three separate times above): most
return `{success,data}`; `/api/settings` doesn't; `/api/activity/log`
GET nests one level deeper than Food Log/Insights; sort order varies
by endpoint (`/api/a1c` and `/api/weight` are both `DATE DESC`,
newest-first, not ascending) -- always read the real controller/service
source before assuming a shape, the same lesson `healthcare-ai-main`'s
own CLAUDE.md has recorded repeatedly for the web app.

### 100%-parity backlog, by screen -- what's real vs. what web has that mobile doesn't yet

**Ask Iris**
- Real Iris icon -- CLOSED 2026-12-15 (same session, Darren asked
  directly): the real `iris-icon.png` now shows on the drawer's
  featured "Ask Iris" button AND on a floating action button
  (bottom-right on every screen except Ask Iris itself, mobile port of
  web's `AskIrisFab.tsx`). The FAB is now draggable (see the next
  bullet) and tapping it opens a real compact floating chat popup
  (see the "Floating Ask Iris button" item below) -- full parity with
  web's own `AskIrisFab.tsx` + `CoachChatPanel.tsx` (compact mode).
- Keep Listening/Listen Once not persisted -- CLOSED 2026-12-15, same
  session, Darren caught this live ("switching to it and refreshing
  the page... goes back to keep listening"). `useVoiceChat.ts`'s
  `keepListening` was plain in-memory useState; a fresh mount of
  ask-iris-screen.tsx (navigating to it, or a refresh) always reset it
  to the `true` default. Now persisted via SecureStore (the same
  module already linked for auth tokens, reused for one boolean rather
  than adding a storage dependency).
- Floating Ask Iris button is now draggable with a remembered
  position -- CLOSED 2026-12-15, same session, Darren's explicit
  request. Built with React Native's core PanResponder + Animated (no
  new gesture library -- react-native-gesture-handler would need
  another EAS dev-client build; PanResponder ships in core RN).
  Defaults to bottom-right, a small movement threshold distinguishes a
  drag from a tap (tap still navigates to Ask Iris), final position is
  clamped on-screen and persisted via SecureStore.
- Manual dictation mode (tap mic, speak one phrase into the text
  box, separate from full Voice Chat) not built -- only full Voice
  Chat exists. Web has both.
- Voice Chat's silence-length setting (web: a Settings-page slider,
  `VOICE_CHAT_SILENCE_MS`) has no mobile equivalent -- deliberately not
  faked in Settings (see Settings section below) since
  `useVoiceChat.ts` runs `continuous:false` (per-turn, OS-driven
  end-of-speech detection) rather than the web's hand-rolled
  continuous-listening + silence-timer state machine. A real mobile
  equivalent would need `continuous:true` and porting that state
  machine -- not attempted, real architecture decision to make
  deliberately, not a quick toggle.
- Web's chat has a documented 8-way "generation tone" calibration and
  Spanish-language support server-side -- both apply automatically
  since mobile calls the same `/api/chatbot/completions` endpoint, so
  no mobile-side work needed there; just noting it's inherited, not
  independently verified on a mobile client.

**Floating Ask Iris button** -- CLOSED 2026-12-15 (same session, later
pass): the "navigates to full screen instead of a popup" scope cut
above is now closed too. The chat implementation was factored out of
`ask-iris-screen.tsx` into a shared `coach-chat-panel.tsx`
(`compact`/`onClose` props), mirroring web's own `CoachChatPanel.tsx`
reused by both `MyCoach.tsx` and `AskIrisFab.tsx`. Tapping the FAB now
opens a real compact chat card (fixed bottom-sheet-style popup, not
anchored to the FAB's live dragged position -- a deliberate
simplification, documented inline, to avoid tracking the FAB's
Animated value just for positioning) with the full chat, including
Voice Chat. The popup hard-closes (unmounts `CoachChatPanel`) on any
navigation change, matching web's own unmount-kills-Voice-Chat
behavior.

**Food Log** -- CLOSED 2026-12-15 (same session): database search +
"My Foods" saved-foods picker (with servings scaling and a save-for-
next-time checkbox) are both built, against the real `FOOD_DATABASE`
data file and the real `/api/custom-foods` endpoint. Remaining gap:
- No per-meal-slot photo/PDF-extraction flow (web's My Documents page
  has a separate PDF-extraction path for food; not applicable the same
  way on Food Log itself, but worth noting the broader "extract from a
  photo" pattern web has in a couple of places that mobile has
  nowhere).

**Activity Log** -- CLOSED, substantially, 2026-12-15 (same session,
re-audit pass): the re-check found a real gap -- web's "Quick Logs"
box (3 one-tap presets: Morning Walk/HIIT Session/Evening Yoga, each
with a typical duration a tap opens a small inline editor to adjust
before logging) had no mobile equivalent at all. Ported verbatim,
same tap-to-edit-then-confirm flow, same real POST, no calorie
estimate on a preset. Manual entry (category/duration/intensity/
distance/calories/notes) was already at parity.

**Account**
- Emergency contacts -- CLOSED 2026-12-15 (same session): view/add/
  edit/remove, same `{name,relationship,phone,email?,address?}` shape
  as web, saved through the same profile-save action.
- Existing Conditions/Medications, Matilda's Learning Progress,
  Messages from Clinician -- CLOSED 2026-12-15 (same session,
  re-audit pass): all three had zero mobile equivalent before this --
  confirmed by section-by-section comparison against
  `AccountManagement.tsx`. All real GETs against already-existing
  endpoints. Web's "Reset Learning Progress" (password-reverified
  destructive action) deliberately NOT ported -- flagged as its own
  separate follow-up, not rushed into this pass.
- No device/Bluetooth pairing (My Devices card, Da Fit/Moyoung watch
  sync) -- web's entire smartwatch-sync feature (file import, Web
  Bluetooth live sync, auto-resync) has zero mobile equivalent. This
  is a real, substantial feature, not a quick follow-up -- flag to
  Darren explicitly before assuming it's wanted on mobile too, since a
  phone's own Bluetooth/HealthKit integration might be a completely
  different (and arguably more natural) approach than porting the
  watch-specific BLE protocol work.
- 2FA -- CLOSED 2026-12-15 (same session): real Cognito TOTP
  enrollment/disable, same cognitoMfa.ts approach as web (no QR image
  this pass -- secret shown as selectable text for manual entry; a QR
  would need a new, non-native npm dependency, a deliberate follow-up
  not bundled in). Also required adding the login screen's missing
  MFA code-entry step, which didn't exist before -- without it,
  enabling 2FA here would have locked the next sign-in out entirely.
- No profile photo.

**Settings**
- No theme/text-size controls. CORRECTION (2026-12-15): the earlier
  note here calling this a "midnight/light theme picker" was wrong --
  checked web's real `utils/theme.ts`: `THEMES` is 6 named **dark**
  color palettes (Ocean/Midnight/Forest/Sunset/Nord/Dracula, every one
  a dark background with a different primary/secondary accent), not a
  light/dark toggle at all -- there is no "light" theme in the web
  app. Deliberately NOT built as a fake "System/Light/Dark" picker,
  which would be a different feature from what web actually has and
  would misrepresent itself as parity. A real port means either (a)
  defining all 6 palettes as React Native style tokens and threading a
  ThemeContext through every one of the ~13 screen files that
  currently call `useColorScheme()` directly (mechanical but
  cross-cutting -- every screen needs touching, higher risk of a
  one-file mistake breaking everything with less isolated
  verification than a single-file change gets), or (b) a deliberately
  smaller native-feeling reinterpretation (System/Light/Dark instead
  of 6 palettes) -- Darren should pick which before this is built, not
  have one assumed for him. Text-size has the same cross-cutting shape
  (web scales via a single CSS `zoom` custom property with no React
  Native equivalent -- would need a `fontScale` multiplier threaded
  through every screen's styles).
- No Voice Chat silence-length slider (see Ask Iris section above --
  architectural gap, not just unwired).
- Clinician-privacy opt-in (`shareCoachSummaryWithClinician`), the
  three notification toggles, a language picker (en/es, wired into
  Ask Iris's chat calls -- CLOSED 2026-12-15, see the dedicated entry
  at the top of this file), and the daily chat-usage indicator ARE
  built and real -- this screen is closer to parity than most, just
  missing theme/text-size and the Voice Chat silence slider above.

**My Documents**
- No file UPLOAD from the phone (see this session's own commit
  message) -- needs `expo-document-picker`, a new native module, which
  means another EAS dev-client build-and-reinstall cycle. Download,
  manual entry, edit, delete, and category tabs are all real.
- No PDF biomarker-extraction flow (web: upload a lab PDF, auto-fill
  marker values via `pdfjs-dist`) -- out of scope until file upload
  itself exists.
- "Move to a different category" -- CLOSED 2026-12-15 (same session,
  re-audit pass): a folder icon per document card toggles an inline
  chip strip of the other categories, tapping one calls the real
  PATCH /api/health-records/:id/category directly -- no need to open
  the full edit form just to reassign a category anymore.

**Charts & Metrics** -- CLOSED, substantially, 2026-12-15 (same
session, Darren: "charts and metrics, having a lot more on that
page"). Now matches web's own summary-card grid metric for metric,
each with inline quick-log + a trend chart: Blood Glucose, A1C, Blood
Pressure (links to the dedicated BP screen rather than a third logging
spot), Sleep (a single "hours slept" quick entry, same as web's own
handleLogSleep -- a real stage breakdown stays on the dedicated Sleep
screen), Weight, Heart Rate, SpO2 (blood oxygen), and Stress. **Real
gap closed in the process, not just a nice-to-have**: mobile had NO
way to log a glucose reading anywhere in the entire app before this --
confirmed by grep across every screen -- a significant omission for a
Type 2 diabetes app, not a cosmetic one. Heart Rate/SpO2/Stress are
new to mobile entirely (`/api/devices/heart-rate`, `/api/spo2`,
`/api/stress`, each with its own `/trend` route). Sleep and Blood
Pressure's own DEDICATED screens remain the place for full history/
detail -- Charts only adds the trend-line view, matching how web
treats them too.

**Insights** -- CLOSED, substantially, 2026-12-15 (same session): 5
tabs, severity colors, mark-read, mark-all-read, PLUS the detailed-
insight modal web has (tap a card -> severity + quoted message,
"Physiological Analysis & Recommendations" using the real
`detailed_message` column, a category tip card ported from web's
`translations.ts`, and an action button that deep-links to the
relevant page via the real `target_page` column). See the dedicated
entry at the top of this file for the full writeup.

**Sleep Tracking** -- CLOSED, substantially, 2026-12-15 (same
session, re-audit pass): the real per-night composition bar (ported
from web's own fix away from fake sleep visualization) and quality
rating, PLUS the two items the earlier note here flagged as
unaudited -- a Weekly Sleep Stages stacked bar chart (hand-rolled with
plain Views, same stacking order as web's Recharts `<Bar>`s) and a
CSV export (RN's core `Share` API handing the native share sheet the
same CSV columns as web's `exportToCSV`, since a phone has no browser-
style file download to port literally).

**Daily Progress** -- CLOSED, substantially, 2026-12-15 (same
session, re-audit pass): checklist + sub-goals with real Food-Log-
derived auto-check for `eat_breakfast`/`track_carbs`, PLUS two real
gaps found and fixed in the re-audit -- (1) date navigation (a rolling
7-day date strip + prev/next-day arrows, capped at today, mirroring
web's `getDateRange`/`goToPreviousDay`/`goToNextDay` exactly; mobile
previously only ever showed today with no way to view/edit a past
day), and (2) the `SUBGOAL_CATALOG` was missing web's 4th sub-goal
("Swap one processed meal for a whole food option") -- mobile only
had 3 of 4. `CHECKLIST_CATALOG`'s 7 items were already a verbatim
match, confirmed by direct comparison against `DailyProgress.tsx`.

**App-wide / not screen-specific**
- No push notifications (web has in-app insights + email; mobile has
  neither native push nor the email-notification UI reach beyond the
  Settings toggles that control server-side email sending).
- No offline/retry handling beyond each screen's own `.catch(() => {})`
  fail-soft pattern (matches web's general philosophy, but not
  independently verified under a real flaky-connection test).
- Language/i18n: web supports English/Spanish (Chinese on hold) across
  nearly every string. Mobile is English-only -- no `LanguageContext`
  port, no translation keys used anywhere. This is a real, substantial
  gap if full parity includes it -- flag to Darren explicitly rather
  than assuming it's in scope for "100%" without asking, since it's a
  large mechanical port (700+ translation keys) rather than a quick
  addition.
- No clinician-link accept/decline/revoke notification badges beyond
  what Account screen shows inline (matches web's own Account
  Management card, not the sidebar).

**Order of operations when this backlog is picked back up**: the
clearly-scoped, no-new-native-dependency items (Food Log's My Foods
picker + database search, Charts' Sleep/BP/A1C lines, Account's
emergency contacts, Settings' theme/text-size, a closer Insights/
Sleep/Daily-Progress re-audit) are all a normal edit-rsync-typecheck-
commit cycle, same as every screen built this session -- no blocker.
The items that DO need a new native module and therefore another EAS
build (`expo-document-picker` for file upload, device/Bluetooth
pairing if that's wanted as a direct port rather than a native
HealthKit-style integration, 2FA's QR-code generation if it needs a
different library than what's already pulled in) should be grouped
into one build cycle rather than one-at-a-time, since each EAS build +
reinstall is real wall-clock time Darren has to spend on his phone.

## New repo, 2026-12-15: scaffolded, real Cognito login, real authenticated home screen

Darren's direction: build the iOS patient app via React Native + Expo
(decided after a head-to-head comparison against native Swift and
Flutter -- RN won because the team already knows React/TypeScript, it
gets Android "down the line" largely for free, and it minimizes how
often a Mac/EC2-Mac-instance is actually needed, since Expo's own EAS
cloud build service compiles and submits iOS builds without requiring a
locally-owned Mac at all -- see the full reasoning in `healthcare-ai-main`'s
own CLAUDE.md, same date, under the mobile-planning thread).

**Where this repo lives, and why it's NOT in OneDrive like the other
three**: every other MATILDA repo sits inside Darren's OneDrive-synced
`MATILDA` folder tree. This one deliberately doesn't -- `C:\MatildaMobile\
matilda-patient-mobile`, a plain local folder outside OneDrive sync
entirely. Confirmed live, not guessed: a first attempt to scaffold
directly inside the OneDrive `MATILDA` folder failed mid-`npm install`
with `EACCES: permission denied, rename ...` -- OneDrive's real-time sync
actively fights Node's install-time temp-file-rename pattern on
`node_modules`, a well-known bad combination for any Node project kept
in a OneDrive-synced folder. Since this repo (unlike the three web
consoles) needs frequent native `npx expo start` runs directly on
Windows -- not just occasional edits + a Docker rebuild -- that friction
would have been a recurring, worsening problem rather than a one-time
annoyance. **This does NOT reduce backup safety** -- the real redundancy
for every repo in this project was always the two GitHub remotes
(`origin` + `peterorigin`), never OneDrive; OneDrive sync was always just
incidental local convenience for the other three repos, not a backup
mechanism. Confirmed this reasoning with Darren directly after he raised
the concern.

**Built so far, this session:**
- Scaffolded via `npx create-expo-app@latest matilda-patient-mobile
  --template default` (SDK 58, TypeScript, Expo Router with the native
  tabs starter). The actual `npm install` had to run in a scratch
  directory on the device-bridge VM first (`~/mobile-scaffold/`, NOT a
  connected/synced folder) -- copying node_modules (500+ packages,
  thousands of files) directly into a Windows-connected folder through
  the device bridge was too slow to finish even with the tool's max
  timeout. Source files (excluding `node_modules`/`.git`) are rsync'd
  between the scratch copy (used here for fast `tsc --noEmit` checks,
  since it has a full `node_modules`) and the real `C:\MatildaMobile\...`
  working copy after every change -- the scratch copy is a verification
  tool, not the source of truth; `C:\MatildaMobile\...` is.
- `src/api/config.ts` -- points the app at the already-live `patient-dev`
  backend and the real Cognito pool/client (`us-east-1_LZ9itg2mo` /
  `753jf2tutmrr1op02ve8s9h94c`), pulled live from
  `https://patient-dev.matildawellness.com/config.json` on 2026-12-15 --
  the exact same pool the web app authenticates against. If that pool/
  client is ever rotated, update here too.
- `src/api/auth.ts` -- direct, unauthenticated `InitiateAuth`/
  `USER_PASSWORD_AUTH` calls against Cognito's regional identity-provider
  endpoint, the exact same approach `front-end/src/components/Login/
  Login.tsx` in `healthcare-ai-main` already uses and already explains in
  detail (its own extensive comment history is worth reading before
  touching this file) -- no AWS SDK needed, just `fetch`, fully portable
  from web to React Native with zero new native dependency. Tokens are
  stored in `expo-secure-store` (the OS keychain/keystore), not
  AsyncStorage -- these are real credentials. ID-token JWT-claim decoding
  uses a small hand-written base64 decoder (not `atob`/`Buffer`) so it
  works identically across every RN/Hermes version with no polyfill
  dependency. **Deliberately out of v1 scope**: MFA code entry (the login
  function returns an `mfa_required` status with a session token so this
  can be added later without touching the core flow), forgot-password,
  and refresh-token-based silent renewal (a session just expires today
  and asks the user to sign in again -- the simplest safe behavior, not a
  gap anyone's hit yet).
- `src/api/client.ts` -- shared authenticated `fetch` wrapper
  (`apiGet`/`apiPost`/`apiFetch`), attaches the stored access token as a
  Bearer header, talks to the exact same backend every other MATILDA
  client already calls. Same pattern as the web app's `api-wrapper.ts`.
- `src/context/AuthContext.tsx` -- app-wide auth state (`isAuthenticated`,
  `isLoading`, `claims`, `signIn`, `signOut`), checks SecureStore once on
  launch for a still-valid session.
- `src/components/login-screen.tsx` + `src/app/_layout.tsx` -- a real,
  working login screen (plain email/password against the live Cognito
  pool), and the root layout now gates between it and the main app based
  on live auth state (`Gate` component inside `_layout.tsx`).
- `src/app/index.tsx` -- replaced the default Expo demo content with a
  **real authenticated screen**: calls `GET /api/user/active` with the
  stored token and shows the signed-in patient's actual name/email, plus
  a working sign-out button. This is the actual proof-of-concept
  milestone -- not just that the login form renders, but that the full
  sign-in -> authenticated API call -> real backend data loop works end
  to end against the live AWS deployment.
- `src/components/app-tabs.tsx` simplified to a single real "Home" tab --
  the default template's second "Explore" tab was unmodified demo
  content with nothing real behind it, and leaving it next to the real
  Home screen would read as unfinished. Add tabs back as real screens
  (Chat, Log, Account, etc.) get built -- `src/app/explore.tsx` is still
  there, just not wired to a tab trigger right now.
- `app.json` -- renamed the display name to "MATILDA", set
  `bundleIdentifier`/`package` to `com.activatedmobilesolutions.matilda`
  (iOS and Android both, so Android needs no re-decision when it's
  picked up later), and recolored the splash screen background from
  Expo's default blue to the brand's navy (`#0a1826`). **No real icon/
  logo asset swapped in yet** -- still the default Expo icon/splash
  images; the real MATILDA logo exists at
  `healthcare-ai-main/front-end/src/assets/matilda-logo.png` but hasn't
  been checked for resolution/copied in yet. Quick follow-up, not
  blocking.
- `eas.json` -- added development/preview/production build profiles,
  ready to use once an Expo account is linked (`eas login`/`eas init`,
  needs Darren's own credentials, not done yet).
- `src/constants/theme.ts` -- light/dark color tokens replaced with
  MATILDA's real navy/teal brand palette (same values used across the
  patient web app's Ocean theme, the clinician console, and the admin
  console), kept in the same shape the Expo starter already used so
  `ThemeProvider`/`useColorScheme` keep working unchanged.

**Verified so far**: `npx tsc --noEmit` clean (checked in the scratch
copy, which has a full `node_modules` -- the two pre-existing errors it
reports, `animated-icon.web.tsx`'s CSS-module import and `global.css`'s
side-effect import, are both from the unmodified default template's
web-only files and unrelated to anything built here; neither affects an
iOS/Android build). **Not yet run live** -- `npm install` hadn't finished
on Darren's actual machine as of this entry (first attempt failed
outright: plain Windows Command Prompt had no Node.js/npm on PATH at
all, separate from whatever Node runs inside Docker containers -- fixed
by having him run `winget install OpenJS.NodeJS.LTS` and reopen the
terminal). Once `npm install` completes for real,
`npx expo start` + Expo Go on his phone is the next real test -- should
show the real login screen, and a real signed-in Home screen on success.

## Standing conventions for this repo (read before making changes)

- **Working copy lives at `C:\MatildaMobile\matilda-patient-mobile` on
  Darren's machine -- NOT inside any OneDrive-connected folder.** Don't
  move it back into OneDrive to "match" the other three repos; that
  reintroduces the exact `npm install` failure documented above. If
  Claude's device-bridge session needs to touch this repo and
  `C:\MatildaMobile` isn't yet a connected folder in that session, call
  `device_request_folder_access` for it directly -- it's fine to request
  a folder outside the three standard OneDrive-connected ones.
- **`node_modules` never goes through the device bridge.** It's too slow
  (thousands of small files) and Windows-connected-folder writes are
  already documented as slow for bulk operations. Any change to
  `package.json` needs `npm install` run by Darren himself, natively, in
  his own Command Prompt -- same as the initial setup above.
- **Dual-remote backup applies here too, same as every other repo**:
  push every real commit to both `origin` (Darren's own GitHub,
  `matilda-patient-mobile`) and `peterorigin` (`myoolala/matilda`, on its
  own branch -- e.g. `mobile-app`, matching the pattern `clinician-ui`
  already uses on that same remote for a different app sharing one
  upstream repo). Not yet actually pushed anywhere as of this entry --
  `origin` doesn't exist on GitHub yet, waiting on Darren to create it.
- **A fast local `tsc --noEmit` check exists via the scratch copy**
  (`~/mobile-scaffold/matilda-patient-mobile` on the device-bridge VM,
  which keeps a full `node_modules` install) -- `rsync -a --exclude
  node_modules --exclude .git` the real working copy's source files over
  before running `npx tsc --noEmit` there. Keep doing this for every
  change until Darren's own `npm install` on `C:\MatildaMobile\...`
  finishes, at which point typechecking can happen directly on his
  machine instead and the scratch copy becomes optional.
