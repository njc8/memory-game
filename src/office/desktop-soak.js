// Paint soaking through the screen. Lane D.
//
// When Memory Game arrives, the grey desktop (or the black screen) does not cut to the island: colour soaks
// through it like watercolour through wet paper, and where it has soaked the page is gone, so the monitor
// behind the page shows (lane H renders the live island onto it).
//
// How: a "soak map" says when the paint reaches each pixel (0 first, 1 last): distance from where the colour
// starts, pushed about by noise so the front is uneven, with fingers and blooms. One SVG filter on the cover
// thresholds that map at a moving time t:
//   keep  = clamp(K * (map - t))               the cover's alpha: gone behind the front, a soft wet edge on it
//   stain = clamp(K2 * (t + LEAD - map))       a wash of pigment that runs a little ahead of the front
//   out   = (cover, with the stain laid over it) * keep
// The map and the wash are small canvases made once; a frame of the animation only rewrites two short
// attributes, and the browser does the rest on the GPU (measured in tests/desktop-smoke.eval.js: 60 fps).
//
// soakField, keepMatrix and stainMatrix are pure (node tests them); createSoak needs a DOM.

export const SOAK = {
  K: 19,            // how sharp the wet edge is (alpha per unit of map)
  K2: 8,            // how sharp the leading edge of the stain is, at strength 1
  LEAD: 0.15,       // how far ahead of the front the stain runs (in map units)
  MAP_W: 400,       // the soak map's width in pixels (its height follows the page)
};
SOAK.T0 = -Math.max(1 / SOAK.K, SOAK.LEAD);   // nothing has started: the cover is whole and unstained
SOAK.T1 = 1;                            // the cover is gone

const ZERO = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ';
const num = v => (Math.abs(v) < 1e-6 ? '0' : String(+v.toFixed(4)));
// feColorMatrix values that turn the map's red channel into the cover's alpha at time t.
export const keepMatrix = (t, K = SOAK.K) => ZERO + num(K) + ' 0 0 0 ' + num(-K * t);
// ... and into the stain's alpha. Strength 1 is a tint on the grey desktop; over a black screen it wants 2
// or more, which makes a band of solid pigment behind a sharper leading edge. 0 is a front with no pigment
// at all (the colour draining away).
export const stainMatrix = (t, strength = 1, K2 = SOAK.K2, lead = SOAK.LEAD) =>
  ZERO + num(-K2 * strength) + ' 0 0 0 ' + num(K2 * (t + lead) * strength);
// The cover's alpha where the map reads `v` at time `t` (what the filter computes; for tests).
export const keepAt = (v, t, K = SOAK.K) => Math.max(0, Math.min(1, K * (v - t)));

// ---------------------------------------------------------------- noise
function lattice(seed) {
  let s = (seed >>> 0) || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const N = 64, v = new Float32Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = r();
  const at = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
    const a = v[(yi & 63) * N + (xi & 63)], b = v[(yi & 63) * N + ((xi + 1) & 63)];
    const c = v[((yi + 1) & 63) * N + (xi & 63)], d = v[((yi + 1) & 63) * N + ((xi + 1) & 63)];
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  };
  // four octaves, 0..1
  return (x, y) => (at(x, y) * 0.5 + at(x * 2.1 + 9.2, y * 2.1 + 5.7) * 0.25 + at(x * 4.3 + 3.1, y * 4.3 + 17.4) * 0.125 + at(x * 8.7 + 11.9, y * 8.7 + 2.3) * 0.0625) / 0.9375;
}

// When the paint reaches each pixel of a w x h map: a Float32Array of w * h values, 0 (first) to 1 (last).
//   {kind: 'bloom', x, y, w, h, rough}   outward from a point or a box (fractions of the page; w, h default 0):
//                                        a dot that blooms, a page whose paint runs, a grid that grows
//   {kind: 'streaks'}                    from the top down in runs, like paint running down glass
//   {kind: 'even'}                       everywhere at about the same time, in big soft patches, top a little first
// `aspect` is the page's width over its height (so a bloom is round on the page, not on the map).
export function soakField(w, h, spec = {}) {
  const { kind = 'bloom', seed = 7, aspect = w / h } = spec;
  const fbm = lattice(seed);
  const out = new Float32Array(w * h);
  const cx = spec.x ?? 0.5, cy = spec.y ?? 0.5, hw = (spec.w || 0) / 2, hh = (spec.h || 0) / 2;
  const rough = spec.rough ?? 0.42;
  // the farthest corner from the box, for scale (page heights)
  let far = 1e-6;
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    far = Math.max(far, Math.hypot(Math.max(Math.abs(u - cx) - hw, 0) * aspect, Math.max(Math.abs(v - cy) - hh, 0)));
  }
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / h;
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w, px = u * aspect, py = v;
      let val;
      if (kind === 'streaks') {
        // each column has its own head start; within a run the paint keeps a ragged tip
        const run = fbm(px * 7.3, py * 0.45 + 3.1), fine = fbm(px * 23, py * 1.7 + 8);
        val = v - run * 0.62 - fine * 0.16 + (fbm(px * 5, py * 5) - 0.5) * 0.07;
      } else if (kind === 'even') {
        val = fbm(px * 1.9 + 4, py * 1.9 + 1) * 0.74 + v * 0.2 + (fbm(px * 9, py * 9) - 0.5) * 0.12;
      } else {
        const dx = (Math.abs(u - cx) - hw) * aspect, dy = Math.abs(v - cy) - hh;
        const d = (Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)) / far;
        // the noise is bent by slower noise, so the front grows lobes and fingers and not just wobble
        const bx = fbm(px * 2.2 + 31, py * 2.2 + 7) - 0.5, by = fbm(px * 2.2 + 3, py * 2.2 + 41) - 0.5;
        val = d + (fbm(px * 3.1 + bx * 1.6, py * 3.1 + by * 1.6) - 0.5) * rough
          + (fbm(px * 11 + by * 2, py * 11 + bx * 2) - 0.5) * 0.13;
      }
      out[j * w + i] = val;
      if (val < lo) lo = val;
      if (val > hi) hi = val;
    }
  }
  const span = hi - lo || 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / span;
  return out;
}

// ---------------------------------------------------------------- the pigment that runs ahead of the front
// Sky above, a warm line where the horizon is, lake and meadow below, with patches of the island's other
// colours: roughly the picture that is about to come through. `night` is the same in the dark's colours.
const WASH = {
  day: { bands: [[0, '#8fc0e6'], [0.42, '#cfe0ea'], [0.55, '#f7d9a6'], [0.63, '#86b8d6'], [0.76, '#9ccb72'], [1, '#5f9a55']], dabs: ['#f3c75a', '#6fae5b', '#9cc4e4', '#a4d07a', '#ee8f7e', '#ffe6ae'] },
  night: { bands: [[0, '#27325e'], [0.45, '#3e4d9a'], [0.6, '#5a6fb5'], [0.72, '#2f5f62'], [1, '#24483f']], dabs: ['#f3e3a0', '#8fa6e0', '#b8e07a', '#4a63b0', '#3f8f8a'] },
};
function washCanvas(name, w, h) {
  const pal = WASH[name] || WASH.day;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, 0, h);
  for (const [at, col] of pal.bands) lg.addColorStop(at, col);
  g.fillStyle = lg; g.fillRect(0, 0, w, h);
  let s = 99;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 46; i++) {
    const x = r() * w, y = r() * h, rad = 8 + r() * 26, col = pal.dabs[(r() * pal.dabs.length) | 0];
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, col + 'c8'); rg.addColorStop(1, col + '00');
    g.fillStyle = rg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return c;
}

function fieldCanvas(field, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let i = 0; i < field.length; i++) {
    const v = Math.round(field[i] * 255);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

const NS = 'http://www.w3.org/2000/svg';
let made = 0;
const idle = () => new Promise(resolve => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 250 });
  else setTimeout(resolve, 0);
});
const frames = n => new Promise(resolve => {
  let left = n;
  const done = setTimeout(resolve, 120 * n);          // a hidden tab gets no frames: go on anyway
  (function tick() { if (left-- <= 0) { clearTimeout(done); resolve(); } else requestAnimationFrame(tick); })();
});
async function ready(url) {
  const im = new Image();
  im.src = url;
  try { await im.decode(); } catch (e) { /* the filter draws it when it can */ }
  return url;
}

// createSoak(el, host, size) -> soak
//   el      the element that soaks away (the cover)
//   host    where the <svg> holding the filter lives (anywhere in the document)
//   size    () => {w, h}: the cover's size in its own CSS pixels
// soak.prepare(key, spec)   make a soak map ahead of time (in an idle moment); Promise
// soak.run({key, spec, from, to, seconds, ease, stain, wash, onReady, onStart})
//                           move the front from `from` to `to` (SOAK.T0 .. SOAK.T1). Resolves true when it
//                           got there, false if another run or clear() took over. `onReady` runs once the
//                           filter is on the element at `from`, before the first frame is drawn; `onStart`
//                           at the moment the front starts to move (`seconds` from there to the end).
// soak.clear()              take the filter off (the caller hides or shows the element itself)
export function createSoak(el, host, size) {
  const id = 'dk-soak-' + (++made);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
  svg.innerHTML = '<filter id="' + id + '" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB">' +
    '<feImage preserveAspectRatio="none" x="0" y="0" result="map"/>' +
    '<feColorMatrix in="map" type="matrix" values="' + keepMatrix(SOAK.T0) + '" result="keep"/>' +
    '<feColorMatrix in="map" type="matrix" values="' + stainMatrix(SOAK.T0, 0) + '" result="lead"/>' +
    '<feImage preserveAspectRatio="none" x="0" y="0" result="wash"/>' +
    '<feComposite in="wash" in2="lead" operator="in" result="stain"/>' +
    '<feMerge result="wet"><feMergeNode in="SourceGraphic"/><feMergeNode in="stain"/></feMerge>' +
    '<feComposite in="wet" in2="keep" operator="in"/>' +
    '</filter>';
  host.append(svg);
  const filter = svg.firstChild;
  const [mapImg, keep, lead, washImg] = filter.children;
  const maps = new Map(), washes = new Map();
  let token = 0, raf = 0, timer = 0, active = false, sizeNow = '';

  function fitSize() {
    const s = size(), key = s.w + 'x' + s.h;
    if (key === sizeNow) return;
    sizeNow = key;
    for (const n of [filter, mapImg, washImg]) { n.setAttribute('width', s.w); n.setAttribute('height', s.h); }
  }
  function prepare(key, spec) {
    if (!maps.has(key)) {
      maps.set(key, idle().then(() => {
        const s = size(), w = SOAK.MAP_W, h = Math.max(8, Math.round((w * s.h) / s.w));
        return ready(fieldCanvas(soakField(w, h, { ...spec, aspect: s.w / s.h }), w, h).toDataURL('image/png'));
      }));
    }
    return maps.get(key);
  }
  function wash(name) {
    if (!washes.has(name)) { const s = size(); washes.set(name, ready(washCanvas(name, 200, Math.max(8, Math.round((200 * s.h) / s.w))).toDataURL('image/png'))); }
    return washes.get(name);
  }
  function set(t, stain) {
    keep.setAttribute('values', keepMatrix(t));
    lead.setAttribute('values', stainMatrix(t, stain));
  }
  function stop() { token++; cancelAnimationFrame(raf); clearTimeout(timer); active = false; }

  async function run({ key, spec, from = SOAK.T0, to = SOAK.T1, seconds = 2.5, ease = k => k, stain = 1, wash: palette = 'day', onReady, onStart } = {}) {
    stop();
    const my = token;
    active = true;
    const [mapUrl, washUrl] = await Promise.all([prepare(key, spec), wash(palette)]);
    if (my !== token) return false;
    if (mapImg.getAttribute('href') !== mapUrl) mapImg.setAttribute('href', mapUrl);
    if (washImg.getAttribute('href') !== washUrl) washImg.setAttribute('href', washUrl);
    fitSize();
    set(from, stain);
    el.style.filter = 'url(#' + id + ')';
    if (onReady) { try { onReady(); } catch (e) { console.error('[desktop] soak onReady failed', e); } }
    await frames(2);                         // the filter has its images before the front moves
    if (my !== token) return false;
    if (onStart) { try { onStart(); } catch (e) { console.error('[desktop] soak onStart failed', e); } }
    return new Promise(resolve => {
      const start = performance.now(), ms = Math.max(1, seconds * 1000);
      const finish = ok => { cancelAnimationFrame(raf); clearTimeout(timer); if (ok) { set(to, stain); active = false; } resolve(ok); };
      timer = setTimeout(() => finish(my === token), ms + 500);     // frames may stop (a hidden tab): still end
      (function frame() {
        if (my !== token) { finish(false); return; }
        const k = Math.min(1, (performance.now() - start) / ms);
        set(from + (to - from) * ease(k), stain);
        if (k < 1) raf = requestAnimationFrame(frame); else finish(true);
      })();
    });
  }
  function clear() { stop(); el.style.filter = ''; }

  return { id, prepare, run, clear, get active() { return active; } };
}
