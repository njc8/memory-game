// The grey office's one-shots (story mode): plastic, close, dry. Each entry is fn(E, opts, S), like the
// sounds in sfx.js, which spreads this table into SOUNDS.
import { begin, tone, burst, rand, vary } from './engine.js';

export const OFFICE_SOUNDS = {
  // A key on the office keyboard: the cap's clack, the thock of it bottoming out, a tick as it comes back.
  'office:key'(E, o) {
    const r = vary(0.1), v = begin(E, o, { bus: 'ui', peak: 0.12, dur: 0.16, wet: 0.05, jitter: 0.002 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: 2600 * r, q: 1.6, peak: 0.5, a: 0.001, d: 0.014, buf: 'white' });
    tone(v, v.out, { f: 190 * r, f2: 150 * r, t: t + 0.004, peak: 0.05, a: 0.002, d: 0.035 });
    burst(v, v.out, { t: t + rand(0.07, 0.09), f: 3400 * r, q: 2, peak: 0.16, a: 0.001, d: 0.008, buf: 'white' });
  },
  // The mouse button: a small sharp click down and a softer one up.
  'office:click'(E, o) {
    const r = vary(0.06), v = begin(E, o, { bus: 'ui', peak: 0.09, dur: 0.12, wet: 0.03, jitter: 0.002 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, type: 'highpass', f: 3800 * r, q: 0.8, peak: 0.42, a: 0.0008, d: 0.007, buf: 'white' });
    tone(v, v.out, { f: 2100 * r, t, peak: 0.018, a: 0.0008, d: 0.01 });
    burst(v, v.out, { t: t + 0.055, type: 'highpass', f: 4300 * r, q: 0.8, peak: 0.16, a: 0.0008, d: 0.005, buf: 'white' });
  },
};
