// Writes the WAV files of the audio proof, so a person can listen to what headless Chrome renders muted.
//
//   node tests/smoke.mjs --lane A4 --port 8406 --out <dir> --query wav --eval tests/audio-proof.eval.js | node tests/audio-wav.mjs <dir>/wav
//
// Reads smoke.mjs's output on stdin, writes result.wav[name] (base64, from the eval) to <dir>/<name>.wav,
// and prints everything else as smoke printed it, with a line per file written (length, peak, RMS).
// Exits 1 when smoke reported a failure or there was nothing to write.
import fs from 'node:fs';
import path from 'node:path';
import { decodeWav } from '../src/audio/wav.js';

const dir = process.argv[2];
if (!dir) { console.error('usage: ... | node tests/audio-wav.mjs <dir>'); process.exit(2); }
const text = fs.readFileSync(0, 'utf8');

// smoke prints one JSON object, indented, between whatever else it logs: from the first line that is "{" to
// the last line that is "}"
const lines = text.split('\n');
const from = lines.indexOf('{'), to = lines.lastIndexOf('}');
if (from < 0 || to < from) { process.stdout.write(text); console.error('audio-wav: no result in the input'); process.exit(1); }
const data = JSON.parse(lines.slice(from, to + 1).join('\n'));
const wav = (data.result && data.result.wav) || {};
if (data.result) delete data.result.wav;

fs.mkdirSync(dir, { recursive: true });
const written = [];
for (const [name, b64] of Object.entries(wav)) {
  const bytes = Buffer.from(b64, 'base64'), file = path.join(path.resolve(dir), name.replace(/[^\w.-]+/g, '-') + '.wav');
  fs.writeFileSync(file, bytes);
  const { sampleRate, channels } = decodeWav(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length));
  let peak = 0, sum = 0;
  for (const d of channels) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; }
  const n = channels[0].length;
  written.push(`${file}  ${(n / sampleRate).toFixed(2)} s  peak ${peak.toFixed(4)}  rms ${Math.sqrt(sum / (n * channels.length || 1)).toFixed(5)}`);
}

console.log(lines.slice(0, from).join('\n'));
console.log(JSON.stringify(data, null, 1));
console.log(lines.slice(to + 1).join('\n').trimEnd());
console.log(`--- ${written.length} WAV files in ${path.resolve(dir)} ---`);
for (const w of written) console.log(w);
process.exit(written.length && !/^smoke failed|^pageerror|^error:/m.test(lines.slice(to + 1).join('\n')) ? 0 : 1);
