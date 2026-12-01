import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, decodeWav, trimEnd, toBase64, fromBase64 } from '../src/audio/wav.js';

const text = (bytes, at, n) => String.fromCharCode(...bytes.subarray(at, at + n));

test('encodeWav: a RIFF/WAVE header for 16-bit PCM', () => {
  const b = encodeWav([new Float32Array(10), new Float32Array(10)], 44100), v = new DataView(b.buffer);
  assert.equal(b.length, 44 + 10 * 2 * 2);
  assert.equal(text(b, 0, 4), 'RIFF');
  assert.equal(text(b, 8, 8), 'WAVEfmt ');
  assert.equal(text(b, 36, 4), 'data');
  assert.equal(v.getUint32(4, true), b.length - 8);
  assert.equal(v.getUint16(20, true), 1, 'PCM');
  assert.equal(v.getUint16(22, true), 2, 'channels');
  assert.equal(v.getUint32(24, true), 44100);
  assert.equal(v.getUint32(28, true), 44100 * 4, 'bytes a second');
  assert.equal(v.getUint16(32, true), 4, 'bytes a frame');
  assert.equal(v.getUint16(34, true), 16, 'bits');
  assert.equal(v.getUint32(40, true), 40);
});

test('encodeWav: channels are interleaved, loud samples clamp, NaN is silence', () => {
  const b = encodeWav([Float32Array.of(0, 1, -1, 0.5), Float32Array.of(2, -3, NaN, -0.5)], 8000), v = new DataView(b.buffer);
  const got = Array.from({ length: 8 }, (_, i) => v.getInt16(44 + i * 2, true));
  assert.deepEqual(got, [0, 32767, 32767, -32767, -32767, 0, 16384, -16383]);
});

test('a file read back is the file written, to 16 bits', () => {
  const l = Float32Array.from({ length: 500 }, (_, i) => Math.sin(i / 7) * 0.4), r = Float32Array.from({ length: 500 }, (_, i) => Math.cos(i / 5) * 0.2);
  const back = decodeWav(encodeWav([l, r], 22050));
  assert.equal(back.sampleRate, 22050);
  assert.equal(back.channels.length, 2);
  for (let i = 0; i < 500; i++) { assert.ok(Math.abs(back.channels[0][i] - l[i]) < 1 / 30000); assert.ok(Math.abs(back.channels[1][i] - r[i]) < 1 / 30000); }
});

test('true silence is written as zeros', () => {
  const back = decodeWav(encodeWav([new Float32Array(64)], 44100));
  assert.ok(back.channels[0].every(x => x === 0));
});

test('trimEnd keeps the sound and a short tail of what follows', () => {
  const l = new Float32Array(1000), r = new Float32Array(1000);
  l[99] = 0.5; r[199] = -0.2; r[600] = 0.00001;            // the last one is under the floor
  const out = trimEnd([l, r], 100, 0.5);
  assert.equal(out[0].length, 250);
  assert.equal(out[1].length, 250);
  assert.equal(out[1][199], r[199]);
  assert.equal(trimEnd([l, r], 100, 100)[0].length, 1000, 'never longer than the render');
  assert.equal(trimEnd([new Float32Array(50)], 100, 0.1)[0].length, 10, 'a silent render keeps only the tail');
});

test('base64 there and back', () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) & 255);
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});
