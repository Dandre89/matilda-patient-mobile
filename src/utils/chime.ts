// Short synthesized audio cues for Voice Chat -- parity with web's own
// Web Audio API chimes in CoachChatPanel.tsx (playStartListeningChime/
// playStopListeningChime/playVoiceChatEndedChime, 2026-11-17/11-18
// entries in that app's CLAUDE.md). React Native has no Web Audio API,
// so these are synthesized once as tiny real WAV files (plain 16-bit
// PCM sine tones -- same frequencies, durations, and volume as web),
// cached in the OS cache directory via expo-file-system, and played
// back with expo-audio -- the same module Voice Chat's own TTS replies
// already use (useVoiceChat.ts), so the audio-session/routing story is
// already proven to work on this app, nothing new to debug there.
//
// Same three cues, same meaning, same trigger points as web:
// - playStartListeningChime: two-note ascending blip (660 -> 880Hz),
//   "go ahead" -- played the instant a listening turn actually starts.
// - playStopListeningChime: one lower tone (440Hz), "closed" -- played
//   at the end of an ordinary turn that has a real transcript and is
//   about to be sent/processed.
// - playVoiceChatEndedChime: the same two notes in reverse (880 ->
//   660Hz), "closing" -- played once whenever the whole Voice Chat
//   session actually ends (manual stop, Listen Once's auto-stop, or
//   nobody saying anything), never together with the plain "closed"
//   tone for the same close (same discipline web's own comments call
//   out explicitly).
//
// 2026-12-16, Darren: "the chime in / chime out for talking to or
// closing out Iris is not present. Can we stitch that in?" -- these
// never existed on mobile at all; wired into useVoiceChat.ts right
// after this file.

import { File, Paths } from 'expo-file-system';
import { createAudioPlayer } from 'expo-audio';

const SAMPLE_RATE = 44100;

// Builds a mono 16-bit PCM WAV, one tone per entry in `frequencies`,
// played back-to-back with no gap (matching web's own sequential
// `t += toneMs / 1000` note placement). Each tone gets an exponential-
// decay envelope from `volume` down to ~0.0001, the same curve web's
// `gain.gain.exponentialRampToValueAtTime(0.0001, t + toneMs / 1000)`
// produces -- without it, a tone would click audibly at its cutoff
// instead of fading.
function synthesizeChimeWav(frequencies: number[], toneMs: number, volume: number): Uint8Array {
  const samplesPerTone = Math.round((toneMs / 1000) * SAMPLE_RATE);
  const pcm = new Int16Array(samplesPerTone * frequencies.length);
  const toneDurationSec = toneMs / 1000;
  const decayK = Math.log(0.0001 / volume) / toneDurationSec;

  let offset = 0;
  for (const freq of frequencies) {
    for (let i = 0; i < samplesPerTone; i++) {
      const t = i / SAMPLE_RATE;
      const envelope = volume * Math.exp(decayK * t);
      const sample = Math.sin(2 * Math.PI * freq * t) * envelope;
      pcm[offset + i] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    }
    offset += samplesPerTone;
  }

  const dataSize = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  new Int16Array(buffer, 44).set(pcm);

  return new Uint8Array(buffer);
}

// Generated at most once per app session (the bytes never change) and
// cached by key -- a real file on disk, written once, reused on every
// subsequent chime of that kind rather than resynthesized/rewritten
// per call.
const cachedChimeUris: Record<string, Promise<string | null>> = {};

function getChimeUri(key: string, frequencies: number[], toneMs: number, volume: number): Promise<string | null> {
  if (!cachedChimeUris[key]) {
    cachedChimeUris[key] = (async () => {
      try {
        const file = new File(Paths.cache, `matilda-chime-${key}.wav`);
        if (!file.exists) {
          file.create();
          await file.write(synthesizeChimeWav(frequencies, toneMs, volume));
        }
        return file.uri;
      } catch {
        return null;
      }
    })();
  }
  return cachedChimeUris[key];
}

// Resolves once playback genuinely finishes (or at once, if nothing
// could be played) -- never throws, never blocks real Voice Chat
// functionality, same discipline as web's own try/catch-wrapped
// playChime. Callers that need the chime to have actually finished
// SOUNDING before doing anything else (see playStartListeningChime's
// own comment) `await` this; callers that don't care can call it
// without awaiting.
async function playChime(key: string, frequencies: number[], toneMs: number, volume: number): Promise<void> {
  try {
    const uri = await getChimeUri(key, frequencies, toneMs, volume);
    if (!uri) return;
    const player = createAudioPlayer(uri);
    await new Promise<void>((resolve) => {
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) {
          try {
            player.remove();
          } catch {
            // Already released -- fine.
          }
          resolve();
        }
      });
      player.play();
    });
  } catch {
    // Never let a chime failure affect real voice functionality.
  }
}

// 2026-12-16, Darren's live follow-up: the "go ahead" chime was coming
// through the quiet earpiece, not the speaker, even though the
// "closing" chime and Iris's own replies correctly come through the
// speaker. Real cause, confirmed by reading useVoiceChat.ts's own
// existing comments on this exact class of bug: `startListening` calls
// `ExpoSpeechRecognitionModule.start()` immediately after firing this
// chime -- and that call configures its own recording AVAudioSession on
// iOS (the same reset this file's header comment already documents for
// playback), which can steal the route back before the chime's actual
// audio has rendered through hardware, since starting a player and its
// sound actually coming out aren't the same instant. The "closing"
// chime never has this problem -- nothing calls recognition.start()
// after it. Fixed at the call site in useVoiceChat.ts by awaiting this
// function's playback-finished promise BEFORE calling
// ExpoSpeechRecognitionModule.start(), so the chime is guaranteed to
// have finished sounding, in the speaker route, before anything gets a
// chance to reset it.
export const playStartListeningChime = () => playChime('start', [660, 880], 90, 0.12);
export const playStopListeningChime = () => playChime('stop', [440], 140, 0.12);
export const playVoiceChatEndedChime = () => playChime('ended', [880, 660], 90, 0.12);
