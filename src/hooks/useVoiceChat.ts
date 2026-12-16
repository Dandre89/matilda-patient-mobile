// Voice Chat -- hands-free conversation with Iris. Mobile port of the
// core loop in CoachChatPanel.tsx's Voice Chat system: tap to start,
// speak, auto-send once you pause, hear Iris's reply, then either
// listen again (Keep Listening) or stop (Listen Once).
//
// Deliberately a simpler state machine than the web version's, which
// evolved over many iterations to work around browser-specific quirks
// (short built-in silence timeouts, restart storms, stale closures --
// see CoachChatPanel.tsx's own extensive history). expo-speech-
// recognition's `continuous: false` mode uses the OS's own natural
// end-of-speech detection per turn, which sidesteps most of that
// category of problem outright rather than needing a hand-rolled
// silence timer and circuit breaker to be ported too.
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
import { playStartListeningChime, playStopListeningChime, playVoiceChatEndedChime } from '../utils/chime';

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

// Forces playback through the speaker rather than the earpiece. Must be
// re-applied right before every playback, not just once per session --
// see the file header comment for why.
async function forceSpeakerRoute() {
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
  try {
    ExpoSpeechRecognitionModule.setCategoryIOS({
      category: 'playAndRecord',
      mode: 'default',
      categoryOptions: ['defaultToSpeaker', 'allowBluetooth'],
    });
  } catch {
    // iOS only -- throws (or is a no-op) on Android/web, which already
    // route correctly by default and don't need this at all.
  }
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

  const stopVoiceChat = useCallback(() => {
    // Only chime if a session was actually active -- stopVoiceChat() is
    // also called defensively (e.g. the unmount effect below) when
    // nothing was running, and that's not a real "closing" moment.
    const wasActive = activeRef.current;
    activeRef.current = false;
    transcriptRef.current = '';
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Not currently running -- fine.
    }
    stopPlayback();
    setPhase('idle');
    if (wasActive) playVoiceChatEndedChime();
  }, [stopPlayback]);

  // 2026-12-16, Darren's live follow-up: the "go ahead" chime was
  // routing through the quiet earpiece instead of the speaker, even
  // though the "closing" chime and Iris's own replies correctly use the
  // speaker. Real cause: `ExpoSpeechRecognitionModule.start()` (below)
  // configures its own recording AVAudioSession on iOS -- the exact
  // same route-reset this file's header comment already documents --
  // and it was being called essentially in the same tick as the chime,
  // so recognition's own session setup could steal the route back
  // before the chime's audio had actually rendered through hardware.
  // Fixed by re-forcing the speaker route immediately before the chime
  // (not relying on whatever route was already active, same "re-apply
  // before every playback" discipline as the TTS path), then genuinely
  // AWAITING the chime's own playback-finished promise before calling
  // recognition.start() at all -- so the chime is guaranteed to have
  // already finished sounding, in the speaker route, before anything
  // gets a chance to reset it out from under it.
  const startListening = useCallback(async () => {
    transcriptRef.current = '';
    setPhase('listening');
    await forceSpeakerRoute();
    await playStartListeningChime();
    ExpoSpeechRecognitionModule.start({
      lang: 'en-US',
      interimResults: true,
      continuous: false,
    });
  }, []);

  const toggleVoiceChat = useCallback(async () => {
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
    // speaker (meant for phone calls) unless told otherwise. Confirmed
    // from expo-audio's own AudioMode docs: this option "only has an
    // effect when allowsRecording is true," which is exactly this case.
    // Re-applied again before every playback below, not just here --
    // see the file header comment.
    await forceSpeakerRoute();
    activeRef.current = true;
    startListening();
  }, [startListening, stopVoiceChat]);

  // Accumulate the latest transcript as results come in (interim + final
  // both land here -- we only act on it once 'end' fires).
  useSpeechRecognitionEvent('result', (event) => {
    if (!activeRef.current) return;
    const text = event.results[0]?.transcript ?? '';
    if (text) transcriptRef.current = text;
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (!activeRef.current) return;
    // "no-speech"/"speech-timeout" are routine (nobody said anything
    // before the OS's own timeout) -- end the session quietly rather
    // than surfacing an error for normal silence. Anything else (mic
    // permission revoked mid-session, etc.) stops the loop too, since
    // it's not going to recover on its own.
    stopVoiceChat();
  });

  useSpeechRecognitionEvent('end', () => {
    if (!activeRef.current) return;
    const transcript = transcriptRef.current.trim();
    transcriptRef.current = '';

    if (!transcript) {
      // Nothing was said this turn -- end the session rather than
      // silently looping forever. stopVoiceChat() plays the "closing"
      // chime itself; no separate "closed" tone here, same as web.
      stopVoiceChat();
      return;
    }

    playStopListeningChime();
    setPhase('thinking');
    // Start re-asserting the speaker route NOW, in parallel with the
    // network round trip for the reply -- not right before playback.
    // This gives the route change the whole "thinking" phase (often a
    // second or more) to actually settle on iOS before any audio needs
    // to come out, instead of racing it against playback starting
    // immediately after.
    const routePromise = forceSpeakerRoute();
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
          const fetches = sentences.map((s) => fetchSpeechAudioUri(s));

          for (let i = 0; i < fetches.length; i++) {
            if (!activeRef.current) return;
            const uri = await fetches[i];
            if (!activeRef.current) return;
            if (!uri) continue; // Nothing to speak for this sentence (e.g. emoji-only) -- skip it.
            // Re-applied before every chunk, not just once per session --
            // see the file header comment for why this has to happen here.
            await forceSpeakerRoute();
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
          if (keepListeningRef.current) startListening();
          else stopVoiceChat();
        } catch {
          // TTS failed -- still resume/stop normally rather than
          // leaving Voice Chat stuck in "speaking" forever.
          if (activeRef.current) {
            if (keepListeningRef.current) startListening();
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
    toggleVoiceChat,
  };
}
