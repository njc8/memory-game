// The time-of-day palette from memory-walk.html (KEYS), sampled at game.time.look():
// 0 bright afternoon, 0.4 golden hour, 0.7 dusk, 1 night (indigo paper, chalk ink).
// The sun or moon direction comes from game.time.sunDirection(), not from these keys.
import * as THREE from 'three';

const hexVec = h => new THREE.Vector3(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const KEYS = [
  { t: 0, name: 'Afternoon', paper: '#f4ecdd', ink: '#4b4038', wash: '#8db8dc', sunWash: '#fff2d2', disk: '#fffaf0', sun: '#fff3df', sunI: 2.7, hs: '#e3ecf7', hg: '#a49b85', hI: 1.55, exp: 1.0, lamp: 0.05, night: 0, tint: '#c3cbe6' },
  { t: 0.4, name: 'Golden hour', paper: '#f5ebdb', ink: '#4f3f35', wash: '#a3b6d8', sunWash: '#f8c68e', disk: '#fff3dc', sun: '#ffd29c', sunI: 3.0, hs: '#f1dfc6', hg: '#8c7a66', hI: 1.4, exp: 1.05, lamp: 0.25, night: 0, tint: '#bdb5df' },
  { t: 0.7, name: 'Dusk', paper: '#ecdccf', ink: '#493843', wash: '#7f7bb0', sunWash: '#f2a27f', disk: '#ffd9b8', sun: '#ff9f78', sunI: 1.3, hs: '#aa9cc2', hg: '#4f4352', hI: 1.0, exp: 1.12, lamp: 0.75, night: 0.2, tint: '#a29ccd' },
  { t: 1, name: 'Night', paper: '#1e2543', ink: '#d9d1bf', wash: '#323c6e', sunWash: '#7f8fc8', disk: '#eef0ff', sun: '#a9bdf0', sunI: 0.9, hs: '#55679f', hg: '#272b42', hI: 1.05, exp: 1.25, lamp: 1, night: 1, tint: '#55608f' },
];
const VEC = ['paper', 'ink', 'wash', 'sunWash', 'disk', 'tint'], COL = ['sun', 'hs', 'hg'], NUM = ['sunI', 'hI', 'exp', 'lamp', 'night'];
for (const k of KEYS) {
  for (const n of VEC) k[n + 'V'] = hexVec(k[n]);
  for (const n of COL) k[n + 'C'] = new THREE.Color(k[n]);
}

// Caves out of reach of sky and lamps borrow the night paper and chalk.
export const DARK_PAPER = KEYS[3].paperV.clone();
export const CHALK = KEYS[3].inkV.clone();

export function createPaletteState() {
  const s = {};
  for (const n of VEC) s[n] = new THREE.Vector3();
  for (const n of COL) s[n] = new THREE.Color();
  for (const n of NUM) s[n] = 0;
  return s;
}

export function samplePalette(t, out) {
  t = Math.min(1, Math.max(0, t));
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = smooth(0, 1, (t - a.t) / (b.t - a.t));
  for (const n of VEC) out[n].lerpVectors(a[n + 'V'], b[n + 'V'], f);
  for (const n of COL) out[n].lerpColors(a[n + 'C'], b[n + 'C'], f);
  for (const n of NUM) out[n] = lerp(a[n], b[n], f);
  return out;
}

// The page's paper and ink: the HUD and menus draw with them (the CSS tokens in base.css). From dusk into
// night the world's paper darkens while its ink lightens, so halfway through both are the same grey: words
// on the page vanish, and stay gone while the clock is held behind the title and pause cards. So the page
// keeps dusk's pair until that midpoint (pageLook) and takes night's after it, easing toward its pair with
// a PAGE_EASE-second time constant: a held look stays readable, and the swap is a quick crossfade.
export const PAGE_EASE = 0.25;

export function pageLook(t) {
  const dusk = KEYS[KEYS.length - 2].t, night = KEYS[KEYS.length - 1].t;
  if (t <= dusk || t >= night) return t;
  return t < (dusk + night) / 2 ? dusk : night;
}

// update(look, dt) eases page.paper and page.ink (sRGB 0..1) toward the page's pair at look; the first
// call takes it at once, so a page never fades in from the default cream.
export function createPage() {
  const target = createPaletteState();
  const page = { paper: new THREE.Vector3(), ink: new THREE.Vector3() };
  let started = false;
  page.update = (look, dt) => {
    samplePalette(pageLook(look), target);
    const k = started ? 1 - Math.exp(-Math.max(0, dt || 0) / PAGE_EASE) : 1;
    started = true;
    page.paper.lerp(target.paper, k);
    page.ink.lerp(target.ink, k);
    return page;
  };
  return page;
}
