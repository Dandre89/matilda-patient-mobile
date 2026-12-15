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

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import * as SecureStore from 'expo-secure-store';
import { fetchSpeechAudioUri } from '../api/speech';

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
    activeRef.current = false;
    transcriptRef.current = '';
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Not currently running -- fine.
    }
    stopPlayback();
    setPhase('idle');
  }, [stopPlayback]);

  const startListening = useCallback(() => {
    transcriptRef.current = '';
    setPhase('listening');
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
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldRouteThroughEarpiece: false,
    });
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
      // silently looping forever.
      stopVoiceChat();
      return;
    }

    setPhase('thinking');
    onTranscriptReady(transcript)
      .then(async (replyText) => {
        if (!activeRef.current) return;
        setPhase('speaking');
        try {
          const uri = await fetchSpeechAudioUri(replyText);
          if (!activeRef.current) return;
          if (!uri) {
            // Nothing to speak (e.g. an emoji-only reply) -- just move on.
            if (keepListeningRef.current) startListening();
            else stopVoiceChat();
            return;
          }
          const player = createAudioPlayer(uri);
          playerRef.current = player;
          player.addListener('playbackStatusUpdate', (status) => {
            if (status.didJustFinish && activeRef.current) {
              playerRef.current = null;
              if (keepListeningRef.current) startListening();
              else stopVoiceChat();
            }
          });
          player.play();
        } catch {
          // TTS failed -- still resume/stop normally rather than
          // leaving Voice Chat stuck in "speaking" forever.
          if (keepListeningRef.current) startListening();
          else stopVoiceChat();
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
