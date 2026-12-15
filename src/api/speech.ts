// Fetches Iris's spoken reply as raw audio (same /api/chatbot/speak
// endpoint CoachChatPanel.tsx calls -- Polly-synthesized mp3, returned
// as raw binary, not JSON). apiFetch in client.ts assumes a JSON body,
// so this is its own small fetch, same auth header, different response
// handling.

import { API_BASE_URL } from './config';
import { getAccessToken } from './auth';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Binary -> base64 encode, no Buffer dependency (same reasoning as
// auth.ts's own decode: works identically on every RN/Hermes version).
function base64Encode(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;

    result += BASE64_CHARS[b0 >> 2];
    result += BASE64_CHARS[((b0 & 0x03) << 4) | (b1 !== undefined ? b1 >> 4 : 0)];
    result += b1 !== undefined ? BASE64_CHARS[((b1 & 0x0f) << 2) | (b2 !== undefined ? b2 >> 6 : 0)] : '=';
    result += b2 !== undefined ? BASE64_CHARS[b2 & 0x3f] : '=';
  }
  return result;
}

// Returns a data: URI ready for expo-audio, or null if there's nothing
// to speak (the backend returns 204 for empty/whitespace/emoji-only
// text -- same as the web app's own handling).
export async function fetchSpeechAudioUri(text: string, language = 'en'): Promise<string | null> {
  const token = await getAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}/api/chatbot/speak`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text, language }),
  });

  if (response.status === 204) return null;
  if (!response.ok) {
    throw new Error(`Could not get Iris's voice (${response.status})`);
  }

  const buffer = await response.arrayBuffer();
  const base64 = base64Encode(new Uint8Array(buffer));
  return `data:audio/mpeg;base64,${base64}`;
}
