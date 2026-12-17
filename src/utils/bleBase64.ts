// Pure-JS base64 <-> Uint8Array helpers, with no dependency on a global
// Buffer/atob/btoa (not guaranteed present under Hermes on every Expo SDK).
// react-native-ble-plx exchanges characteristic values as base64 strings,
// but the Moyoung protocol itself (ported from watchBluetooth.ts) operates
// on raw bytes -- these two functions are the only bridge needed between
// the two.

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;

    result += B64_CHARS[b0 >> 2];
    result += B64_CHARS[((b0 & 0x03) << 4) | (b1 !== undefined ? (b1 >> 4) : 0)];
    result += b1 !== undefined ? B64_CHARS[((b1 & 0x0f) << 2) | (b2 !== undefined ? (b2 >> 6) : 0)] : '=';
    result += b2 !== undefined ? B64_CHARS[b2 & 0x3f] : '=';
  }
  return result;
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const lookup: Record<string, number> = {};
  for (let i = 0; i < B64_CHARS.length; i++) lookup[B64_CHARS[i]] = i;

  const byteLength = Math.floor((clean.length * 6) / 8);
  const out = new Uint8Array(byteLength);
  let outIdx = 0;
  let buffer = 0;
  let bitsInBuffer = 0;

  for (let i = 0; i < clean.length; i++) {
    const value = lookup[clean[i]];
    if (value === undefined) continue;
    buffer = (buffer << 6) | value;
    bitsInBuffer += 6;
    if (bitsInBuffer >= 8) {
      bitsInBuffer -= 8;
      out[outIdx++] = (buffer >> bitsInBuffer) & 0xff;
    }
  }
  return out;
}

export function bytesToUtf8(bytes: Uint8Array): string {
  // Minimal UTF-8 decode -- the only thing this is ever used for is the
  // watch's device-info "manufacturer name" characteristic, which is a
  // short ASCII-range string in practice.
  let result = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      result += String.fromCharCode(b0);
    } else if (b0 >= 0xc0 && b0 < 0xe0 && i < bytes.length) {
      const b1 = bytes[i++];
      result += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if (b0 >= 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      result += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    }
    // 4-byte sequences intentionally not handled -- not expected here.
  }
  return result;
}
