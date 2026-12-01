// 16-bit PCM WAV files for the proof renders, so a person can listen to what headless Chrome cannot play.
// Pure (typed arrays in, typed arrays out): the page encodes, node decodes and writes (tests/audio-wav.mjs).

// channels: one Float32Array per channel, all the same length, samples in -1..1 (anything beyond is clamped,
// NaN is written as silence). Returns the bytes of a RIFF/WAVE file.
export function encodeWav(channels, sampleRate) {
  const ch = channels.length, n = ch ? channels[0].length : 0, bytes = n * ch * 2;
  const out = new Uint8Array(44 + bytes), v = new DataView(out.buffer);
  const tag = (at, s) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); tag(8, 'WAVE');
  tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, bytes, true);
  let at = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const x = channels[c][i], s = x !== x ? 0 : x < -1 ? -1 : x > 1 ? 1 : x;
    v.setInt16(at, Math.round(s * 32767), true); at += 2;
  }
  return out;
}

// The reverse, for files this module wrote (16-bit PCM, a 44-byte header).
export function decodeWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ch = v.getUint16(22, true), sampleRate = v.getUint32(24, true), n = Math.floor(v.getUint32(40, true) / (ch * 2));
  const channels = Array.from({ length: ch }, () => new Float32Array(n));
  for (let i = 0, at = 44; i < n; i++) for (let c = 0; c < ch; c++, at += 2) channels[c][i] = v.getInt16(at, true) / 32767;
  return { sampleRate, channels };
}

// Cut the silence after the last sample louder than `floor`, keeping `tail` seconds of it.
export function trimEnd(channels, sampleRate, tail = 0.3, floor = 1e-4) {
  let last = -1;
  for (const d of channels) for (let i = d.length - 1; i > last; i--) if (Math.abs(d[i]) > floor) { last = i; break; }
  const n = Math.min(channels[0].length, last + 1 + Math.round(tail * sampleRate));
  return channels.map(d => d.subarray(0, n));
}

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(text) {
  const s = atob(text), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
