// Voice Chat -- hands-free conversation with Iris. Mobile port of the
// core loop in CoachChatPanel.tsx's Voice Chat system: tap to start,
// speak, auto-send once you pause, hear Iris's reply, then either
// listen again (Keep Listening) or stop (Listen Once).
//
// 2026-12-22 HIPAA audit fix: two of the debug console.log lines added
// during the 2026-12-17/18 debugging passes below used to log the REAL
// spoken-transcript content (JSON.stringify(text) /
// JSON.stringify(transcriptRef.current)) -- a patient\'s actual spoken
// health conversation with Iris, shipped uninstrumented into whatever
// reads this device\'s logs (Console.app, Xcode, any future crash-
// reporting SDK). Swapped for just the string LENGTH, which is all these
// specific debug lines ever actually needed (confirming empty vs.
// non-empty at a given event, not the words themselves).

// Deliberately a simpler state machine than the web version's, which
// evolved over many iterations to work around browser-specific quirks
// (short built-in silence timeouts, restart storms, stale closures --
// see CoachChatPanel.tsx's own extensive history).
//
// 2026-12-16: switched from `continuous: false` (the OS's own natural
// end-of-speech detection per turn) to `continuous: true` + a real,
// Settings-configurable silence timer (voiceChatSilenceMsRef, 1000-
// 3000ms, same real `/api/settings` field -- `voiceChatSilenceMs` --
// web's own Settings slider already writes, just read here instead of
// written), closing the "Voice Chat's silence-length setting has no
// mobile equivalent" gap. This DOES reintroduce the category of
// problem `continuous: false` was originally chosen to sidestep --
// but mobile's 'end' handler was always built to call stopVoiceChat()
// outright on an empty transcript (never to silently restart the turn
// the way web's own early, buggy version once did -- see web's own
// CLAUDE.md "repeating-every-2-2.5s loop" history) -- so there is no
// restart-on-silence path here for a short timer to accidentally spin
// into a loop. One uniform timer value, armed on start and re-armed on
// every `result` event, is safe by construction for this simpler state
// machine; a separate "longer initial wait vs. shorter ongoing pause"
// split (which web's own history needed) isn't needed here for that
// same reason.
//
// Two real bugs fixed 2026-12-15, Darren's live report ("still too
// quiet... going through the earpiece instead of speakerphone" + "a
// little slow to respond"):
// 1. `shouldRouteThroughEarpiece: false` was only ever applied ONCE,
//    at the moment Voice Chat is first toggled on (toggleVoiceChat
//    below). But `ExpoSpeechRecognitionModule.start()` -- called again
//    at the top of every single listening turn via startListening --
//    configures its own recording AVAudioSession on iOS, which very
//    plausibly resets the route override each time. So turn 1 might
//    sound right, but every reply after the mic re-engages for a
//    second turn was likely routing back to the quiet earpiece
//    speaker. Fixed by re-applying the same setAudioModeAsync call
//    immediately before EVERY playback, not just once at the start of
//    the session.
// 2. Replies were synthesized as one single TTS request for the whole
//    reply -- on a longer reply, nothing plays until the ENTIRE text
//    has been synthesized server-side, which is exactly what reads as
//    "slow to respond." Ported web's own fix for this same problem
//    (CoachChatPanel.tsx's splitForSpeech/speakCoachReply, Seventeenth
//    follow-up in that app's CLAUDE.md): split the reply into
//    sentences, fire every sentence's synthesis request CONCURRENTLY,
//    then play them back in order as each one's audio actually
//    arrives -- time-to-first-sound now tracks the first (usually
//    short) sentence, not the whole reply, and later sentences are
//    already fetching in the background while the first one plays.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, AudioPlayer } from 'expo-audio';
import * as SecureStore from 'expo-secure-store';
import { fetchSpeechAudioUri } from '../api/speech';
import { apiGet } from '../api/client';
import { playStartListeningChime, playStopListeningChime, playVoiceChatEndedChime } from '../utils/chime';
import { tapAcknowledged } from '../utils/haptics';
import { useLanguage } from '../context/LanguageContext';

// Persisted across screens/app restarts via the same SecureStore module
// already linked for auth tokens -- reused here rather than pulling in a
// new storage dependency for one boolean. Darren's report (2026-12-15):
// switching to Ask Iris and refreshing always showed Keep Listening again
// even after he'd explicitly left it on Listen Once -- confirmed by
// reading this hook, `keepListening` was plain in-memory useState with no
// read/write to anything persistent at all, so every fresh mount of
// ask-iris-screen.tsx (which recreates this hook) silently reset back to
// the `true` default.
const KEEP_LISTENING_KEY = 'matilda_voice_chat_keep_listening';
// 2026-12-27, Darren's follow-up question after the allowBluetooth ->
// allowBluetoothA2DP fix a few commits up: phone-only mic is higher
// fidelity when the phone is actually near your mouth, but a headset
// mic (positioned at the ear, with its own noise handling) can
// genuinely transcribe BETTER in a loud room with the phone in a
// pocket/hand -- there's no single right default for every person/
// environment, so this is a real, persisted per-device choice rather
// than a hardcoded assumption either way. Defaults to phone-only
// (false) -- same reasoning as KEEP_LISTENING_KEY just above: this
// needs to survive navigating away/app restarts, not just this one
// Voice Chat session.
const HEADSET_MIC_KEY = 'matilda_voice_chat_headset_mic';

// Decimal-safe sentence split, ported verbatim from web's own
// splitForSpeech -- splits only on whitespace immediately following
// sentence-ending punctuation, so it never fractures a number like
// "98.6" or "6.5%" mid-reading.
function splitForSpeech(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text];
}

// Cheap, synchronous-ish re-assertion of speaker routing -- just the
// direct AVAudioSession category call, no session deactivate/reactivate
// dance. Safe to call as often as needed (e.g. right after recognition's
// own .start(), which may reset the category itself) without the real
// latency cost forceSpeakerRoute() below carries.
function reassertSpeakerCategoryIOS(allowHeadsetMic: boolean) {
  try {
    // 2026-12-27, Darren: "I want to make sure we are able to connect to
    // a Bluetooth audio headset in place of using the phone's
    // speakerphone if one is in... like, for example, I have a pair of
    // Beats Fit Pro." First attempt added BOTH 'allowBluetooth' (classic
    // two-way HFP -- mic AND speaker over the headset) and
    // 'allowBluetoothA2DP' (the higher-quality, OUTPUT-ONLY profile real
    // earbuds use for music/media). Darren tested it live: chimes came
    // through the Beats fine, but "the mic function isn't working, the
    // translated text is off" -- real, and explained by the two
    // profiles' very different audio quality, not a bug in the
    // recognition code itself. HFP exists for phone calls: it's narrow-
    // band, mono, optimized for intelligibility over a cellular voice
    // channel, not for feeding a speech-to-text model -- noticeably
    // worse than either the phone's own built-in mic or A2DP audio.
    // 'allowBluetooth' is what let iOS route the MIC through that
    // low-quality HFP link in the first place.
    //
    // Fixed (as the default, phone-mic behavior) by removing
    // 'allowBluetooth' and keeping only 'allowBluetoothA2DP' -- A2DP has
    // no input channel at all (it's a one-way media-streaming profile),
    // so without 'allowBluetooth' iOS has nothing to route recording to
    // over Bluetooth and falls back to the phone's own built-in mic
    // automatically, while output (the chimes, Iris's spoken replies)
    // still rides the headset's A2DP link same as before.
    //
    // 2026-12-27 follow-up, same conversation: Darren pushed back on
    // always defaulting to the phone mic -- in a loud room with the
    // phone in a pocket/hand (not held near the mouth), a headset mic
    // positioned at the ear, with its own noise handling, can genuinely
    // transcribe BETTER despite HFP's lower raw quality. Neither choice
    // is right for every person/environment, so this is now a real,
    // persisted per-person toggle (HEADSET_MIC_KEY, read into
    // headsetMicRef below) rather than a hardcoded assumption --
    // allowHeadsetMic re-adds 'allowBluetooth' only when the person has
    // explicitly opted into it.
    //
    // This also puts the Dec 17 fix's actual protection back in place
    // for anyone who leaves the default off: that fix removed
    // 'allowBluetooth' specifically because the R50 Pro watch, once
    // BLE-paired, got misidentified by iOS as an eligible HFP audio
    // accessory and stole the mic/chime route from the phone speaker.
    // A2DP-only can't be hijacked by the watch's plain BLE GATT link the
    // same way, since the watch was never a real A2DP media device to
    // begin with -- opting into allowHeadsetMic does reopen that same
    // old risk, which is the real, named tradeoff of turning it on.
    ExpoSpeechRecognitionModule.setCategoryIOS({
      category: 'playAndRecord',
      mode: 'default',
      categoryOptions: allowHeadsetMic
        ? ['defaultToSpeaker', 'allowBluetooth', 'allowBluetoothA2DP']
        : ['defaultToSpeaker', 'allowBluetoothA2DP'],
    });
  } catch {
    // iOS only -- throws (or is a no-op) on Android/web, which already
    // route correctly by default and don't need this at all.
  }
}

// Forces playback through the speaker rather than the earpiece, AND
// makes sure the session is genuinely (re)activated -- the full,
// comparatively expensive version. Re-applied right before the FIRST
// chunk of a reply's speech (the one moment that genuinely follows a
// listening turn's own recognition .start(), which can reset the
// route), NOT before every chunk any more -- CORRECTED 2026-12-28, see
// the per-chunk playback loop's own comment for why running this full
// dance for every single sentence/bullet was the real cause of
// Darren's "pausing considerably long between each bullet point"
// report. Also NOT used before every single mic-start any more (see
// startListening's own 2026-12-17 comment) -- this full deactivate/
// reactivate dance is real, measurable latency, and calling it again
// immediately after Iris's own TTS reply JUST did the exact same thing
// moments earlier was adding a real, avoidable gap between "Iris stops
// talking" and "the go-ahead chime plays" -- part of what Darren
// described as "a lot of lag... between the chime for me to keep
// talking."
async function forceSpeakerRoute(allowHeadsetMic: boolean) {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: true,
    shouldRouteThroughEarpiece: false,
  });
  try {
    await setIsAudioActiveAsync(false);
  } catch {
    // Some states refuse deactivation (e.g. nothing was active) --
    // harmless either way, we still reactivate next.
  }
  await setIsAudioActiveAsync(true);

  // Still not reliable enough on its own (confirmed live, Darren's
  // second report) -- going straight at the AVAudioSession instead of
  // going through expo-audio's own setAudioMode. Two real reasons this
  // is the more trustworthy path, both found by reading native source,
  // not guessed:
  // 1. expo-audio's setAudioMode only calls session.setCategory when
  //    sessionOptions isn't empty -- it never passes `mode:` on that
  //    branch, so whatever mode was already active (recognition's own
  //    default setup uses `.measurement`, confirmed in
  //    ExpoSpeechRecognizer.swift) is left untouched. `.measurement`
  //    mode is documented by Apple to disable some of the system's own
  //    dynamics processing, which can affect routing.
  // 2. expo-audio's own activateSession(for:) no-ops when its internal
  //    `sessionIsActive` flag already reads true -- it's possible for
  //    that bookkeeping to be out of sync with the REAL native session
  //    state once a different module (expo-speech-recognition) has
  //    also been touching the same shared AVAudioSession underneath it.
  //
  // expo-speech-recognition's own setCategoryIOS calls
  // AVAudioSession.setCategory directly, with no bookkeeping/guard of
  // its own to get out of sync -- and explicitly resets `mode` to
  // `.default` every time, closing the gap in point 1 above. Already
  // linked (it's the same module Voice Chat's own mic input runs on),
  // so this needs no new native dependency.
  reassertSpeakerCategoryIOS(allowHeadsetMic);
}

export type VoiceChatPhase = 'idle' | 'listening' | 'thinking' | 'speaking';

interface UseVoiceChatOptions {
  // Called once a turn's transcript is ready. Should send it as a chat
  // message and resolve with Iris's reply text (for speaking) -- the
  // hook never touches message state itself, that stays owned by the
  // screen.
  onTranscriptReady: (transcript: string) => Promise<string>;
}

export function useVoiceChat({ onTranscriptReady }: UseVoiceChatOptions) {
  const [phase, setPhase] = useState<VoiceChatPhase>('idle');
  const [keepListening, setKeepListeningState] = useState(true);

  // Refs, not state -- read inside event handlers/async callbacks where
  // a stale closure over state would otherwise see an outdated value
  // (same reasoning CoachChatPanel.tsx's own refs document at length).
  const activeRef = useRef(false);
  const keepListeningRef = useRef(true);
  const transcriptRef = useRef('');
  const playerRef = useRef<AudioPlayer | null>(null);

  // 2026-12-22, real bug Darren hit live: speaking SPANISH into Voice
  // Chat still transcribed it as if it were English (confirmed from a
  // screenshot -- "Call Iris Ko" / "Go home" as the literal recognized
  // text for what he said he spoke in Spanish). Root cause: every
  // ExpoSpeechRecognitionModule.start() call in this file hardcoded
  // `lang: 'en-US'` -- Iris's REPLY language (and voice) is driven
  // server-side by the saved `language` setting, completely independent
  // of what locale the on-device recognizer is told to listen for, so
  // fixing the reply side alone never touched this. A ref (not state)
  // so startListening/the no-speech quiet-restart handler -- both
  // useCallbacks with `[]` deps, read via refs specifically to avoid
  // stale closures, same reasoning as every other ref in this file --
  // always read the current value without needing to be
  // recreated/re-registered when the language setting changes.
  const { language } = useLanguage();
  const recognitionLangRef = useRef(language === 'es' ? 'es-US' : 'en-US');
  useEffect(() => {
    recognitionLangRef.current = language === 'es' ? 'es-US' : 'en-US';
  }, [language]);

  // 2026-12-22, follow-up to the STT fix above: the 'end' handler's own
  // reasoning ("Iris's reply voice is driven server-side by the saved
  // language setting") was only half true. The LLM's REPLY TEXT does
  // come back in Spanish correctly (coach-chat-panel.tsx's own
  // languageRef sends `language` on the /completions call) -- but
  // fetchSpeechAudioUri (below) is a SEPARATE request, to
  // /api/chatbot/speak, and tts.service.js only picks the Spanish Polly
  // voice (Lupe, Generative engine, its own slower/softer-tuned
  // prosody) when THAT request's own `language` field says 'es'. The
  // call site never passed one at all, so it silently fell back to the
  // default English voice (Joanna) reading the Spanish reply text
  // phonetically -- exactly Darren's report: "sounds like somebody who
  // doesn't speak Spanish... sounding it out the way they would sound a
  // word out in English." A second ref (plain 'en'/'es', not the
  // es-US/en-US STT-locale string above) so the 'end' handler -- not a
  // useCallback, but still registered once via useSpeechRecognitionEvent
  // and therefore just as prone to a stale closure -- always reads the
  // current value.
  const ttsLanguageRef = useRef(language);
  useEffect(() => {
    ttsLanguageRef.current = language;
  }, [language]);

  // Load the saved preference once on mount, after the `true` default has
  // already rendered -- a split-second flash of the default before the
  // real value loads is preferable to blocking the whole screen on a
  // SecureStore read.
  useEffect(() => {
    SecureStore.getItemAsync(KEEP_LISTENING_KEY)
      .then((stored) => {
        if (stored === 'false') {
          setKeepListeningState(false);
          keepListeningRef.current = false;
        }
      })
      .catch(() => {
        // No saved value yet, or storage unavailable -- the `true`
        // default stands, same as a fresh install.
      });
  }, []);

  const setKeepListening = useCallback((value: boolean) => {
    setKeepListeningState(value);
    SecureStore.setItemAsync(KEEP_LISTENING_KEY, String(value)).catch(() => {
      // Best-effort -- a failed save just means the preference won't
      // survive this one app restart, not a reason to block the toggle.
    });
  }, []);

  useEffect(() => {
    keepListeningRef.current = keepListening;
  }, [keepListening]);

  // "Use headset microphone when connected" -- same persisted-boolean
  // pattern as keepListening just above, defaulting to false (phone
  // mic) since that's the higher-fidelity choice when it applies, but
  // explicitly a per-person choice now, not a hardcoded one -- see
  // reassertSpeakerCategoryIOS's own comment for the real tradeoff.
  const [useHeadsetMic, setUseHeadsetMicState] = useState(false);
  const headsetMicRef = useRef(false);

  useEffect(() => {
    SecureStore.getItemAsync(HEADSET_MIC_KEY)
      .then((stored) => {
        if (stored === 'true') {
          setUseHeadsetMicState(true);
          headsetMicRef.current = true;
        }
      })
      .catch(() => {
        // No saved value yet, or storage unavailable -- the `false`
        // default (phone mic) stands, same as a fresh install.
      });
  }, []);

  const setUseHeadsetMic = useCallback((value: boolean) => {
    setUseHeadsetMicState(value);
    SecureStore.setItemAsync(HEADSET_MIC_KEY, String(value)).catch(() => {
      // Best-effort -- a failed save just means the preference won't
      // survive this one app restart, not a reason to block the toggle.
    });
  }, []);

  useEffect(() => {
    headsetMicRef.current = useHeadsetMic;
  }, [useHeadsetMic]);

  // Real, Settings-configurable silence length (1000-3000ms, the same
  // `voiceChatSilenceMs` field web's own Settings slider already writes
  // to `/api/settings` -- this hook only ever reads it, Settings screen
  // owns the actual save). Re-read once per app session (on mount) --
  // good enough for a preference someone changes rarely in Settings,
  // not something that needs to react live mid-conversation.
  const voiceChatSilenceMsRef = useRef(2000);
  useEffect(() => {
    apiGet<{ voiceChatSilenceMs?: number }>('/api/settings')
      .then((res) => {
        const raw = (res as any)?.voiceChatSilenceMs;
        if (typeof raw === 'number' && raw >= 1000 && raw <= 3000) {
          voiceChatSilenceMsRef.current = raw;
        }
      })
      .catch(() => {
        // Best-effort -- the 2000ms default stands if this fails.
      });
  }, []);

  const voiceChatSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearVoiceChatSilenceTimer = useCallback(() => {
    if (voiceChatSilenceTimerRef.current) {
      clearTimeout(voiceChatSilenceTimerRef.current);
      voiceChatSilenceTimerRef.current = null;
    }
  }, []);
  // 2026-12-17, real bug fix (Darren's live report: "Iris is closing
  // early, after maybe 1 second of pressing the button"): the single
  // shared timer below used voiceChatSilenceMsRef (the Settings-
  // configurable 1000-3000ms value) for BOTH the wait for the person to
  // start talking in the first place AND an ongoing mid-sentence pause
  // once they already have -- if that setting is on the low end (even
  // the documented 1000ms floor), there was nowhere near enough time
  // between pressing the button and the mic genuinely engaging (permission
  // check, two audio-session negotiations, the full go-ahead chime
  // playing out) for a real word to land before the timer already fired
  // and ended the session with an empty transcript. This is the exact
  // same "waiting for the first word vs. an ongoing pause" conflation
  // web's own CLAUDE.md history documents hitting and fixing once
  // already (the "repeating-every-2-2.5s loop" entry) -- same fix here:
  // a separate, longer INITIAL_WAIT_MS (matches web's own
  // VOICE_CHAT_INITIAL_WAIT_MS exactly) until speech has actually been
  // heard this turn, tracked by hasHeardSpeechRef (reset false at the
  // top of every startListening call, flipped true the moment a `result`
  // event carries real text) -- only then does the short, Settings-
  // configurable value take over for genuine mid-sentence pauses.
  const INITIAL_WAIT_MS = 5000;
  const hasHeardSpeechRef = useRef(false);
  // Armed on every turn start and re-armed on every `result` event (any
  // new speech means the person is still talking) -- `continuous: true`
  // never auto-ends a turn on its own, so this timer is now the only
  // thing deciding when a pause has genuinely gone on long enough to
  // mean "done talking." Calling `.stop()` (not `.abort()`) when it
  // fires preserves whatever transcript has accumulated so far and
  // triggers the real `end` event, same as a natural
  // `continuous: false` boundary would have.
  const armVoiceChatSilenceTimer = useCallback(() => {
    clearVoiceChatSilenceTimer();
    const waitMs = hasHeardSpeechRef.current ? voiceChatSilenceMsRef.current : INITIAL_WAIT_MS;
    voiceChatSilenceTimerRef.current = setTimeout(() => {
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        // Not currently running -- fine.
      }
    }, waitMs);
  }, [clearVoiceChatSilenceTimer]);

  const stopPlayback = useCallback(() => {
    if (playerRef.current) {
      try {
        playerRef.current.pause();
        playerRef.current.remove();
      } catch {
        // Already released -- fine.
      }
      playerRef.current = null;
    }
  }, []);

  // 2026-12-17, Darren's live report ("even though keep on is selected,
  // it backed out... I spoke my first name into it, and then it backed
  // out again"): real suspected cause, found by re-reading the whole
  // conversation loop end to end. Every one of the three native speech-
  // recognition events (`result`/`error`/`end`) only ever gated on
  // `activeRef.current` -- true for the ENTIRE Voice Chat session, not
  // just the current turn. If the native module ever fires a trailing/
  // delayed event from a turn that our own JS side has already finished
  // handling (e.g. a late `end` arriving just as the NEXT turn's
  // `.start()` is already spinning back up, continuous:true + a fast
  // restart loop being exactly the kind of timing this can happen
  // under), that stale event's "transcript is empty" branch would call
  // stopVoiceChat() and end the WHOLE session -- even though a brand
  // new turn had just legitimately begun. This is the same class of bug
  // web's own CLAUDE.md history documents needing a restart-counter/
  // circuit-breaker for, just surfacing differently here. Fixed with a
  // simple per-turn liveness flag (turnActiveRef): true only from the
  // moment `.start()` is ACTUALLY called for a turn until that same
  // turn's own `end`/`error` has been processed once -- any event
  // arriving outside that window (a duplicate, or one left over from an
  // already-closed turn) is now ignored outright instead of being
  // treated as real.
  const turnActiveRef = useRef(false);
  // 2026-12-17, real root cause found from live Metro logs (Darren: "it
  // only hears me on the very first ask," confirmed happening with Keep
  // Listening on): every SECOND+ turn's `error` event fired almost
  // immediately with `{"error":"no-speech"}` -- the native speech
  // recognizer has its OWN internal "nothing heard yet" timeout, well
  // under our 5000ms INITIAL_WAIT_MS, and it fires independently of our
  // own JS-side timer. The old code treated ANY `error` event as fatal
  // and called stopVoiceChat() -- so a routine "hasn't started talking
  // yet" blip from the native layer was ending the WHOLE session, before
  // the person even had a real chance to speak. This is exactly the
  // "no-speech is routine, not fatal" lesson web's own CLAUDE.md history
  // already learned once (its own onerror handler does nothing extra for
  // 'no-speech'/'aborted', letting its restart logic -- with its own
  // circuit breaker -- take over).
  //
  // Fixed by restarting recognition QUIETLY (no chime, no transcript
  // reset -- same logical turn, the native engine just needs a nudge)
  // instead of ending the session, capped by noSpeechRestartCountRef so
  // this can't loop forever if the mic genuinely never picks up anything
  // (a real hardware/permission problem). pendingStartsRef is the piece
  // that makes a quiet restart actually safe: every `.start()` call
  // (fresh turn OR quiet restart) increments it, and the `end` handler
  // only treats an `end` event as "the current attempt's real end" once
  // it decrements back to 0 -- i.e. once it's the matching `end` for the
  // MOST RECENT `.start()` call. Without this, the FAILED attempt's own
  // trailing `end` event (confirmed in the logs: it always arrives right
  // after `error`) would still land after we'd already restarted, and
  // its empty transcript would incorrectly end the session anyway.
  const pendingStartsRef = useRef(0);
  const noSpeechRestartCountRef = useRef(0);
  const MAX_NO_SPEECH_RESTARTS = 6; // same precedent as web's own MAX_CONSECUTIVE_VOICE_CHAT_RESTARTS
  // A no-speech quiet restart is silently still within the same
  // "waiting for the first word" window from the person's own
  // perspective -- nothing really changed for them, so the go-ahead
  // chime shouldn't replay on every one of these. Same purpose as web's
  // own suppressNextStartChimeRef (CoachChatPanel.tsx).
  const suppressNextStartChimeRef = useRef(false);

  const stopVoiceChat = useCallback(() => {
    // Only chime if a session was actually active -- stopVoiceChat() is
    // also called defensively (e.g. the unmount effect below) when
    // nothing was running, and that's not a real "closing" moment.
    const wasActive = activeRef.current;
    activeRef.current = false;
    turnActiveRef.current = false;
    // Reset the accounting ledger here too, not just at the top of each
    // fresh startListening() call -- if the session ends abruptly while
    // a no-speech quiet restart was still in flight (pendingStartsRef > 0),
    // leaving that count behind would corrupt the NEXT Voice Chat
    // session's own end-event bookkeeping.
    pendingStartsRef.current = 0;
    noSpeechRestartCountRef.current = 0;
    transcriptRef.current = '';
    clearVoiceChatSilenceTimer();
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Not currently running -- fine.
    }
    stopPlayback();
    setPhase('idle');
    if (wasActive) {
      // Re-force the route before this chime too, not just the "go
      // ahead" one and the TTS path -- recognition's own session setup
      // (still active until the .stop() call above actually lands) can
      // have reset the route since the last time it was forced.
      forceSpeakerRoute(headsetMicRef.current).finally(() => playVoiceChatEndedChime());
    }
  }, [stopPlayback, clearVoiceChatSilenceTimer]);

  // 2026-12-16, Darren's live follow-up: the "go ahead" chime was
  // routing through the quiet earpiece instead of the speaker. Real
  // cause: `ExpoSpeechRecognitionModule.start()` configures its own
  // recording AVAudioSession on iOS, which can reset the route. The
  // original fix made the chime fully finish BEFORE calling .start() at
  // all, so nothing could reset the route out from under it.
  //
  // 2026-12-17 REWORKED ENTIRELY, Darren's live report after that fix
  // was confirmed working: "there was a lot of lag between the chime
  // for me to keep talking when Iris would finish talking," and
  // separately, speaking within half a second of the chime ending
  // wasn't being picked up at all -- "there's a lag between when it's
  // actually listening again and when the chime is going off... as soon
  // as that chime ends, it needs to be listening again."
  //
  // The old code played the chime FIRST (fully awaited), THEN called
  // .start() -- meaning recognition's own real native startup latency
  // (spinning up the audio engine/tap, which is NOT instant) landed
  // entirely AFTER the chime, as dead air the person had to wait through
  // before their speech actually started being captured. An initial
  // attempt at this fix tried reordering (start() before the chime, so
  // the chime's own playback time doubles as warm-up) -- but there's a
  // much more direct, correct fix available, and it's exactly what web's
  // CoachChatPanel.tsx already does (per Darren's own standing
  // direction: anything fixed here needs to be considered for desktop
  // too) -- expo-speech-recognition fires a real 'audiostart' event the
  // moment audio capture has GENUINELY begun, the same role web's own
  // `recognition.onstart` plays (see that file's own comment: "the
  // audible + visual cue and the real start of capture are the same
  // moment"). So now: call .start() immediately, and let the 'audiostart'
  // handler below (not this function) play the chime and arm the
  // silence timer -- there's no more guessing at how long warm-up takes,
  // the chime plays at the ACTUAL moment the mic is ready, on both
  // platforms' own best signal for that.
  const startListening = useCallback(async (opts: { skipFullReactivation?: boolean } = {}) => {
    console.log('[VoiceChat] startListening() called, skipFullReactivation=', !!opts.skipFullReactivation, 'ts=', Date.now());
    transcriptRef.current = '';
    hasHeardSpeechRef.current = false;
    noSpeechRestartCountRef.current = 0;
    setPhase('listening');
    // The FULL session reactivation (forceSpeakerRoute) is still real,
    // measurable latency -- but it's only actually needed when the
    // session state is genuinely unknown (a brand new Voice Chat
    // session). A Keep-Listening restart's session was JUST configured
    // correctly by the previous turn's own TTS playback moments earlier;
    // redoing the full dance there added a real, avoidable gap between
    // "Iris stops talking" and "the go-ahead chime plays."
    // skipFullReactivation lets that path use the cheap reassertion
    // instead.
    if (opts.skipFullReactivation) {
      reassertSpeakerCategoryIOS(headsetMicRef.current);
    } else {
      await forceSpeakerRoute(headsetMicRef.current);
    }
    // Bail here, BEFORE actually engaging the mic, if Voice Chat was
    // stopped while we were awaiting the route above -- without this, a
    // tap on the hang-up button landing in this window would still
    // silently re-open the mic right after.
    if (!activeRef.current) {
      console.log('[VoiceChat] startListening() bailed: activeRef is false before start()');
      return;
    }
    turnActiveRef.current = true;
    pendingStartsRef.current += 1;
    console.log('[VoiceChat] calling ExpoSpeechRecognitionModule.start()', 'ts=', Date.now());
    ExpoSpeechRecognitionModule.start({
      lang: recognitionLangRef.current,
      interimResults: true,
      continuous: true,
    });
    // Re-assert speaker routing right after start() too (cheap, no
    // deactivate/reactivate) -- recognition's own session setup may have
    // reset the category, and this guarantees the chime (played from
    // 'audiostart', once capture genuinely begins) still comes out the
    // speaker regardless.
    reassertSpeakerCategoryIOS(headsetMicRef.current);
  }, []);

  const toggleVoiceChat = useCallback(async () => {
    // Fired first, synchronously, before any permission check or native
    // call -- this is the "I heard you, something is starting" signal
    // for the real gap between this tap and the audiostart-gated chime
    // below (native audio-engine startup, ~200-400ms, confirmed not
    // reducible from JS -- see this file's own 'audiostart' comment).
    // Deliberately on both the start AND stop path: both are a genuine
    // user tap that deserves instant acknowledgment, not just the start
    // half of the toggle.
    tapAcknowledged();
    if (activeRef.current) {
      stopVoiceChat();
      return;
    }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setPhase('idle');
      return;
    }
    // shouldRouteThroughEarpiece: false is the real fix for "Iris sounds
    // way too quiet" -- on iOS, once allowsRecording is true (needed for
    // the mic), playback defaults to routing through the quiet earpiece
    // speaker (meant for phone calls) unless told otherwise. The actual
    // forceSpeakerRoute() call for THIS session start lives inside
    // startListening() itself (called next) -- it already does this as
    // its very first action every single turn, so doing it again here
    // first was pure redundant latency on the press-to-listening path,
    // not a second real effect.
    activeRef.current = true;
    startListening();
  }, [startListening, stopVoiceChat]);

  // Fires the moment audio capture has GENUINELY begun -- the native
  // equivalent of web's own `recognition.onstart` (CoachChatPanel.tsx),
  // and the actual fix for "there's a lag between when it's actually
  // listening again and when the chime is going off." The chime and the
  // silence timer both start from here instead of right after calling
  // .start(), so the audible cue and the real start of capture are
  // always the same moment, regardless of how long native warm-up
  // happens to take on a given device/attempt.
  useSpeechRecognitionEvent('audiostart', () => {
    if (!activeRef.current || !turnActiveRef.current) return;
    console.log('[VoiceChat] audiostart event -- mic genuinely capturing now', 'ts=', Date.now());
    // 2026-12-17, Darren's live report: "one of the chimes is still
    // coming through the watch... when I tap on the mic again, I'm
    // hearing the prompt chime coming through my watch." Real,
    // confirmed-live (Listen Once mode, so genuinely this chime and not
    // the ended one) gap: the earlier reassertSpeakerCategoryIOS() call
    // in startListening() runs right after .start() is CALLED, but the
    // native audio engine's own setup appears to continue asynchronously
    // past that point -- 'audiostart' (fired once capture has ACTUALLY
    // begun, i.e. after the engine has genuinely finished its own setup)
    // is a later point in time than that, so re-asserting the category
    // here too, immediately before the chime itself plays, closes
    // whatever window let the engine's own setup win the race and
    // silently re-open a Bluetooth-eligible route.
    reassertSpeakerCategoryIOS(headsetMicRef.current);
    if (suppressNextStartChimeRef.current) {
      // A no-speech quiet restart -- silently still within the same
      // "waiting for the first word" window from the person's own
      // perspective, so don't re-announce "go ahead" again.
      suppressNextStartChimeRef.current = false;
    } else {
      playStartListeningChime();
    }
    armVoiceChatSilenceTimer();
  });

  // Accumulate the latest transcript as results come in (interim + final
  // both land here -- we only act on it once 'end' fires).
  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript ?? '';
    console.log('[VoiceChat] result event, activeRef=', activeRef.current, 'turnActiveRef=', turnActiveRef.current, 'textLength=', text.length);
    if (!activeRef.current || !turnActiveRef.current) return;
    if (text) {
      transcriptRef.current = text;
      hasHeardSpeechRef.current = true;
      // Real speech landed -- the mic is clearly working, so any earlier
      // no-speech hiccups this turn don't count against the circuit
      // breaker anymore.
      noSpeechRestartCountRef.current = 0;
    }
    armVoiceChatSilenceTimer();
  });

  useSpeechRecognitionEvent('error', (event) => {
    console.log('[VoiceChat] error event, activeRef=', activeRef.current, 'turnActiveRef=', turnActiveRef.current, 'error=', JSON.stringify(event));
    if (!activeRef.current || !turnActiveRef.current) return;

    // 2026-12-17 real fix -- see the comment on noSpeechRestartCountRef's
    // declaration above for the full live-log-confirmed reasoning.
    // "no-speech" is routine (the native recognizer's own internal
    // timeout, independent of and much faster than our own silence
    // timer) -- restart quietly instead of ending the whole session.
    if (event.error === 'no-speech') {
      noSpeechRestartCountRef.current += 1;
      if (noSpeechRestartCountRef.current > MAX_NO_SPEECH_RESTARTS) {
        console.log('[VoiceChat] too many consecutive no-speech restarts -- giving up for real');
        turnActiveRef.current = false;
        clearVoiceChatSilenceTimer();
        stopVoiceChat();
        return;
      }
      try {
        pendingStartsRef.current += 1;
        suppressNextStartChimeRef.current = true;
        console.log('[VoiceChat] quiet restart after no-speech, attempt', noSpeechRestartCountRef.current);
        ExpoSpeechRecognitionModule.start({
          lang: recognitionLangRef.current,
          interimResults: true,
          continuous: true,
        });
        reassertSpeakerCategoryIOS(headsetMicRef.current);
        // Timer is armed from the 'audiostart' handler once this restart
        // genuinely begins capturing, not here -- same reasoning as
        // startListening's own 2026-12-17 rework.
      } catch {
        // Couldn't restart -- don't leave the session stuck claiming to
        // listen while nothing is actually running.
        turnActiveRef.current = false;
        clearVoiceChatSilenceTimer();
        stopVoiceChat();
      }
      return;
    }

    // Anything else (mic permission revoked mid-session, etc.) stops the
    // loop for real, since it's not going to recover on its own.
    turnActiveRef.current = false;
    clearVoiceChatSilenceTimer();
    stopVoiceChat();
  });

  useSpeechRecognitionEvent('end', () => {
    pendingStartsRef.current = Math.max(0, pendingStartsRef.current - 1);
    console.log('[VoiceChat] end event, activeRef=', activeRef.current, 'turnActiveRef=', turnActiveRef.current, 'pendingStarts=', pendingStartsRef.current, 'transcriptLength=', transcriptRef.current.length, 'ts=', Date.now());
    if (!activeRef.current || !turnActiveRef.current) return;
    if (pendingStartsRef.current > 0) {
      // A newer .start() has already been issued since this one began
      // (a no-speech quiet restart) -- this `end` belongs to that NOW-
      // SUPERSEDED attempt, not the current one. Ignoring it is exactly
      // what stops its empty transcript from prematurely ending a turn
      // that's already moved on.
      console.log('[VoiceChat] end event ignored -- superseded by a newer start()');
      return;
    }
    turnActiveRef.current = false;
    clearVoiceChatSilenceTimer();
    const transcript = transcriptRef.current.trim();
    transcriptRef.current = '';

    if (!transcript) {
      // Nothing was said this turn -- end the session rather than
      // silently looping forever. stopVoiceChat() plays the "closing"
      // chime itself; no separate "closed" tone here, same as web.
      stopVoiceChat();
      return;
    }

    setPhase('thinking');
    // Start re-asserting the speaker route NOW, in parallel with the
    // network round trip for the reply -- not right before playback.
    // This gives the route change the whole "thinking" phase (often a
    // second or more) to actually settle on iOS before any audio needs
    // to come out, instead of racing it against playback starting
    // immediately after. Also used for the stop-listening chime
    // itself (2026-12-17 fix) -- that chime never had its route forced
    // before this, which was the other half of "chime in/chime out is
    // coming through the watch."
    const routePromise = forceSpeakerRoute(headsetMicRef.current);
    routePromise.then(() => playStopListeningChime());
    onTranscriptReady(transcript)
      .then(async (replyText) => {
        if (!activeRef.current) return;
        setPhase('speaking');
        try {
          await routePromise;
          // Fire every sentence's synthesis request now, concurrently --
          // this is what lets sentence 2's audio be ready and waiting by
          // the time sentence 1 finishes playing, instead of only
          // starting that fetch after sentence 1 ends.
          const sentences = splitForSpeech(replyText);
          const fetches = sentences.map((s) => fetchSpeechAudioUri(s, ttsLanguageRef.current));

          for (let i = 0; i < fetches.length; i++) {
            if (!activeRef.current) return;
            const uri = await fetches[i];
            if (!activeRef.current) return;
            if (!uri) continue; // Nothing to speak for this sentence (e.g. emoji-only) -- skip it.
            // CORRECTED 2026-12-28 (Darren, live: "it is pausing
            // considerably long between each bullet point it reads" --
            // several bullets in one reply means several short
            // chunks, splitForSpeech splitting on each bullet's own
            // trailing period). Real cause: every single chunk was
            // re-running the FULL forceSpeakerRoute -- a genuine
            // deactivate/reactivate dance, already documented above as
            // "real, measurable latency" and specifically why it was
            // removed from the mic-start path for this exact reason.
            // The file's own header comment that originally justified
            // "re-apply before every playback" is about
            // ExpoSpeechRecognitionModule.start() resetting the route
            // at the top of every LISTENING turn -- that never happens
            // again mid-reply, between one chunk's playback ending and
            // the next chunk's beginning (no recognition call runs in
            // between, just one AudioPlayer handing off to the next).
            // So only the FIRST chunk -- the one right after the
            // listening -> speaking transition, where that reset
            // genuinely can have happened -- needs the full, expensive
            // version. Every chunk after it reuses the same cheap,
            // no-deactivate-reactivate category reassertion already
            // proven safe for an analogous "just make sure it's still
            // routed right" check elsewhere in this file
            // (reassertSpeakerCategoryIOS, used right after
            // recognition's own .start()).
            if (i === 0) {
              await forceSpeakerRoute(headsetMicRef.current);
            } else {
              reassertSpeakerCategoryIOS(headsetMicRef.current);
            }
            await new Promise<void>((resolve) => {
              const player = createAudioPlayer(uri);
              playerRef.current = player;
              player.addListener('playbackStatusUpdate', (status) => {
                if (status.didJustFinish) {
                  playerRef.current = null;
                  resolve();
                }
              });
              player.play();
            });
          }

          if (!activeRef.current) return;
          // skipFullReactivation: true -- routePromise (forceSpeakerRoute)
          // was already awaited above this turn, so the session is
          // already in a known-good, freshly-forced state; redoing the
          // full dance again here would just be the same avoidable
          // latency this whole rework is trying to remove.
          if (keepListeningRef.current) startListening({ skipFullReactivation: true });
          else stopVoiceChat();
        } catch {
          // TTS failed -- still resume/stop normally rather than
          // leaving Voice Chat stuck in "speaking" forever.
          if (activeRef.current) {
            if (keepListeningRef.current) startListening({ skipFullReactivation: true });
            else stopVoiceChat();
          }
        }
      })
      .catch(() => {
        if (!activeRef.current) return;
        if (keepListeningRef.current) startListening();
        else stopVoiceChat();
      });
  });

  useEffect(() => stopVoiceChat, [stopVoiceChat]);

  return {
    phase,
    voiceChatActive: phase !== 'idle',
    keepListening,
    setKeepListening,
    useHeadsetMic,
    setUseHeadsetMic,
    toggleVoiceChat,
  };
}
