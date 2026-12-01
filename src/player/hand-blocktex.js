// Painted textures for the first-person hand. For a held block: the block's colour with a small
// hand-drawn hint of its surface pattern (plank lines, ore flecks, brick mortar, wool stitches ...), drawn
// once per block face on a 64 x 64 canvas and cached. For the arm itself: one sheet of skin (at the end of
// this file). Canvas 2D only; the caller wraps a canvas in a texture.
import { PATTERN as K } from '../world/blocks.js';

const S = 64;

function rgb(hex) {
  const n = parseInt(String(hex || '#999999').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
// Mix towards black (amt < 0) or white (amt > 0).
function shade(hex, amt, alpha = 1) {
  const c = rgb(hex).map(v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A slightly wobbly line, like a pen stroke.
function stroke(g, r, pts, color, width = 1.4) {
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => { const jx = x + (r() - 0.5) * 0.8, jy = y + (r() - 0.5) * 0.8; if (i) g.lineTo(jx, jy); else g.moveTo(jx, jy); });
  g.stroke();
}
function dots(g, r, n, color, size = 1.3) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) { g.beginPath(); g.arc(r() * S, r() * S, size * (0.6 + r() * 0.7), 0, Math.PI * 2); g.fill(); }
}
function blob(g, x, y, rx, ry, fill, line) {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.strokeStyle = line; g.lineWidth = 1.3; g.stroke(); }
}

function paint(g, r, kind, base, accent, block) {
  const ink = shade(base, -0.32, 0.75), soft = shade(base, -0.18, 0.6), hi = shade(base, 0.22, 0.6);
  const acc = accent || shade(base, -0.4);
  switch (kind) {
    case K.PLANKS:
      for (const y of [21, 42]) stroke(g, r, [[0, y], [S, y]], ink);
      for (let row = 0; row < 3; row++) { const x = 8 + r() * 48; stroke(g, r, [[x, row * 21 + 2], [x, row * 21 + 19]], soft); }
      for (let i = 0; i < 4; i++) { const y = 5 + r() * 54, x = r() * 40; stroke(g, r, [[x, y], [x + 10 + r() * 12, y + (r() - 0.5)]], hi, 1); }
      break;
    case K.BARK: case K.NEEDLES:
      if (kind === K.BARK) {
        for (let x = 4; x < S; x += 9 + r() * 4) stroke(g, r, [[x, 0], [x + 2, 16], [x - 1, 32], [x + 2, 48], [x, S]], ink, 1.6);
      } else {
        for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S; stroke(g, r, [[x, y], [x + 4, y + 4]], i % 2 ? ink : hi, 1.3); }
      }
      break;
    case K.BIRCH:
      for (let i = 0; i < 9; i++) { const x = r() * 52, y = 4 + r() * 56; stroke(g, r, [[x, y], [x + 6 + r() * 8, y]], acc, 2); }
      break;
    case K.STONE: case K.ORE: case K.SANDSTONE:
      if (kind === K.SANDSTONE) { for (const y of [16, 30, 47]) stroke(g, r, [[0, y], [22, y + 1], [44, y - 1], [S, y]], soft, 1.2); break; }
      stroke(g, r, [[8 + r() * 10, 10], [20, 22], [18, 34]], soft, 1);
      stroke(g, r, [[44, 40], [52, 50], [60, 52]], soft, 1);
      dots(g, r, 10, soft, 1);
      if (kind === K.ORE) {
        for (let c = 0; c < 4; c++) {
          const cx = 10 + r() * 44, cy = 10 + r() * 44;
          for (let i = 0; i < 4; i++) blob(g, cx + (r() - 0.5) * 12, cy + (r() - 0.5) * 12, 2.4 + r() * 1.6, 2 + r() * 1.4, acc, shade(base, -0.45, 0.5));
        }
      }
      break;
    case K.LEAVES:
      for (let i = 0; i < 22; i++) {
        const x = r() * 58 + 3, y = r() * 58 + 3;
        g.strokeStyle = i % 3 ? ink : hi; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, 3, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      }
      break;
    case K.GRASS_TOP:
      for (let i = 0; i < 34; i++) { const x = r() * S, y = r() * S; stroke(g, r, [[x, y], [x + (r() - 0.5) * 3, y - 4]], i % 3 ? soft : hi, 1.2); }
      break;
    case K.GRASS_SIDE: {
      dots(g, r, 18, shade(base, -0.25, 0.6), 1.1);
      const top = block.colors.sideTop || '#86ad60';
      g.fillStyle = top; g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0);
      for (let x = S; x >= 0; x -= 8) g.lineTo(x, 13 + Math.sin(x * 0.4) * 3 + r() * 3);
      g.closePath(); g.fill();
      for (let i = 0; i < 10; i++) { const x = r() * S; stroke(g, r, [[x, 2], [x + 1, 8]], shade(top, -0.25, 0.7), 1.1); }
      break;
    }
    case K.TILES:
      for (let y = 6; y < S; y += 14) for (let x = (y / 14) % 2 ? -6 : 0; x < S; x += 12) { g.strokeStyle = ink; g.lineWidth = 1.3; g.beginPath(); g.arc(x + 6, y, 6, 0, Math.PI); g.stroke(); }
      break;
    case K.SAND: dots(g, r, 60, soft, 0.9); dots(g, r, 20, hi, 0.9); break;
    case K.DIRT: dots(g, r, 26, ink, 1.1); dots(g, r, 10, hi, 1); break;
    case K.PATH: dots(g, r, 46, soft, 1); for (let i = 0; i < 5; i++) blob(g, r() * S, r() * S, 3, 2.2, null, ink); break;
    case K.SNOW: dots(g, r, 8, shade('#9fb4c8', 0, 0.5), 1); break;
    case K.CLAY: dots(g, r, 10, soft, 1.6); break;
    case K.RINGS: {
      g.fillStyle = shade(block.colors.side, 0); g.fillRect(0, 0, S, S);
      g.fillStyle = base; g.fillRect(5, 5, S - 10, S - 10);
      for (let rad = 6; rad < 26; rad += 6) { g.strokeStyle = soft; g.lineWidth = 1.2; g.beginPath(); g.ellipse(32 + r(), 32 + r(), rad, rad * 0.95, 0, 0, Math.PI * 2); g.stroke(); }
      break;
    }
    case K.COBBLE: case K.FURNACE:
      for (let y = 7; y < S; y += 16) for (let x = (y / 16) % 2 ? 0 : 8; x < S + 8; x += 17) blob(g, x + (r() - 0.5) * 3, y + (r() - 0.5) * 3, 7 + r() * 2, 6 + r() * 1.5, shade(base, (r() - 0.5) * 0.12), shade(acc, -0.3, 0.8));
      if (kind === K.FURNACE) {
        g.fillStyle = '#3b3430'; g.fillRect(18, 30, 28, 20);
        g.fillStyle = acc; g.fillRect(20, 44, 24, 4);
      }
      break;
    case K.BRICKS:
      g.fillStyle = acc;
      for (let y = 0; y < S; y += 11) { g.fillRect(0, y, S, 2); for (let x = (y / 11) % 2 ? 0 : 10; x < S; x += 20) g.fillRect(x, y, 2, 11); }
      break;
    case K.STONE_BRICKS:
      for (const y of [0, 31]) stroke(g, r, [[0, y + 1], [S, y + 1]], ink, 1.6);
      stroke(g, r, [[22, 2], [22, 31]], ink, 1.6); stroke(g, r, [[48, 33], [48, S]], ink, 1.6); stroke(g, r, [[10, 33], [10, S]], ink, 1.6);
      dots(g, r, 8, soft, 1);
      break;
    case K.GLASS:
      g.strokeStyle = shade(base, -0.35, 0.85); g.lineWidth = 3; g.strokeRect(4, 4, S - 8, S - 8);
      stroke(g, r, [[14, 30], [30, 14]], 'rgba(255,255,255,0.85)', 2.2); stroke(g, r, [[20, 40], [40, 20]], 'rgba(255,255,255,0.6)', 1.6);
      break;
    case K.WOOL:
      for (let y = 6; y < S; y += 9) for (let x = 3; x < S; x += 9) stroke(g, r, [[x, y], [x + 3, y + 5], [x + 6, y]], acc, 1.5);
      break;
    case K.GRAVEL:
      for (let i = 0; i < 22; i++) { const s = 2 + r() * 4; blob(g, r() * S, r() * S, s, s * 0.8, shade(base, (r() - 0.5) * 0.3), shade(acc, -0.3, 0.7)); }
      break;
    case K.METAL:
      g.strokeStyle = shade(acc, -0.1, 0.9); g.lineWidth = 2; g.strokeRect(7, 7, S - 14, S - 14);
      for (const [x, y] of [[12, 12], [52, 12], [12, 52], [52, 52]]) blob(g, x, y, 2, 2, shade(acc, -0.25), null);
      stroke(g, r, [[18, 44], [44, 18]], 'rgba(255,255,255,0.55)', 2.5);
      break;
    case K.TABLE_TOP:
      stroke(g, r, [[32, 2], [32, 62]], shade(acc, 0, 0.8), 1.8); stroke(g, r, [[2, 32], [62, 32]], shade(acc, 0, 0.8), 1.8);
      g.strokeStyle = shade(acc, 0, 0.9); g.lineWidth = 2; g.strokeRect(2, 2, S - 4, S - 4);
      stroke(g, r, [[10, 12], [22, 20]], soft, 1.2); stroke(g, r, [[42, 44], [52, 50]], soft, 1.2);
      break;
    case K.BOOKS: {
      const hues = ['#7a4a3a', '#4f6a8a', '#6f8a4f', '#a8794f', '#8a4f6a'];
      for (const y0 of [6, 36]) {
        let x = 4;
        while (x < 58) { const w = 4 + Math.floor(r() * 4), h = 18 + r() * 5; g.fillStyle = hues[Math.floor(r() * hues.length)]; g.fillRect(x, y0 + 22 - h, w, h); x += w + 1; }
        stroke(g, r, [[0, y0 + 23], [S, y0 + 23]], ink, 2);
      }
      break;
    }
    case K.HAY:
      for (let i = 0; i < 24; i++) { const y = r() * S, x = r() * 40; stroke(g, r, [[x, y], [x + 14 + r() * 10, y + (r() - 0.5) * 2]], i % 2 ? soft : hi, 1.2); }
      g.fillStyle = acc; g.fillRect(0, 26, S, 6);
      break;
    case K.PUMPKIN:
      for (let x = 8; x < S; x += 12) stroke(g, r, [[x, 0], [x - 2, 32], [x, S]], acc, 2);
      break;
    case K.CHEST:
      stroke(g, r, [[0, 24], [S, 24]], shade(base, -0.4, 0.85), 2);
      g.fillStyle = acc; g.fillRect(27, 18, 10, 14); g.fillStyle = shade(acc, -0.45); g.fillRect(30, 24, 4, 5);
      break;
    case K.COAL_BLOCK:
      for (let i = 0; i < 26; i++) { const x = r() * S, y = r() * S; stroke(g, r, [[x, y], [x + 6, y + 3], [x + 2, y + 7]], i % 2 ? shade(acc, -0.2) : shade(base, 0.2, 0.7), 1.3); }
      break;
    default:
      dots(g, r, 12, soft, 1.1);
  }
}

const cache = new Map();

// face: 'top' | 'side' | 'bottom'. Returns a cached HTMLCanvasElement.
export function blockFaceCanvas(block, face) {
  const key = block.id + ':' + face;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const base = (block.colors && block.colors[face]) || '#a0a0a0';
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const r = rng(block.id * 97 + (face === 'top' ? 1 : face === 'side' ? 2 : 3));
  // A soft watercolour bloom: a few slightly lighter and darker washes.
  for (let i = 0; i < 5; i++) { g.fillStyle = shade(base, (r() - 0.5) * 0.14, 0.5); g.beginPath(); g.ellipse(r() * S, r() * S, 10 + r() * 18, 8 + r() * 14, r() * 3, 0, Math.PI * 2); g.fill(); }
  paint(g, r, block.kinds[face], base, block.accent, block);
  // Pigment pools at the edge of each face, like a wash drying.
  g.strokeStyle = shade(base, -0.28, 0.45); g.lineWidth = 3; g.strokeRect(1.5, 1.5, S - 3, S - 3);
  cache.set(key, c);
  return c;
}

// ---------------------------------------------------------------- the arm's skin
// One 256 x 256 sheet for the whole arm, painted the way the blocks above are: a wash of skin colour with
// a few blooms, the paper's grain, pigment pooled at the edge of every face, and pen strokes where the
// fingers part. Our own drawing: no pattern, sleeve or colour taken from anywhere else.
const SHEET = 256;
export const SKIN = '#f1bc9b';
const BLUSH = 'rgba(226,132,112,';

// A tile of the sheet and its UV rectangle (v runs up, the canvas runs down), pulled in by a texel and a
// half so a face never samples its neighbour.
const tile = (x, y, w, h) => ({ x, y, w, h, u0: (x + 1.5) / SHEET, u1: (x + w - 1.5) / SHEET, v0: 1 - (y + h - 1.5) / SHEET, v1: 1 - (y + 1.5) / SHEET });
export const ARM_TILES = {
  skin: tile(0, 0, 128, 128),          // any plain face
  knuckles: tile(128, 0, 128, 128),    // the top of the fist: four fingers side by side, running away from the eye
  back: tile(0, 128, 128, 128),        // the back of the hand, which faces the eye
  forearm: tile(128, 128, 64, 128),    // the long faces of the forearm
};

// A longer pen stroke than stroke() draws: it wanders a little every few pixels.
function penLine(g, r, x0, y0, x1, y1, color, width) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14)), pts = [];
  for (let i = 0; i <= n; i++) pts.push([x0 + (x1 - x0) * i / n + (r() - 0.5) * 2.2, y0 + (y1 - y0) * i / n + (r() - 0.5) * 2.2]);
  stroke(g, r, pts, color, width);
}

function skinTile(g, r, t, marks, pool = 'all') {
  const { w, h } = t;
  g.save();
  g.beginPath(); g.rect(t.x, t.y, w, h); g.clip();
  g.translate(t.x, t.y);
  g.fillStyle = SKIN; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {                                  // watercolour blooms, a few of them a warmer pink
    g.fillStyle = i % 3 === 2 ? BLUSH + (0.1 + r() * 0.1).toFixed(3) + ')' : shade(SKIN, (r() - 0.5) * 0.2, 0.45);
    g.beginPath(); g.ellipse(r() * w, r() * h, 14 + r() * 30, 10 + r() * 22, r() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < (w * h) / 16; i++) {                       // the paper's grain
    g.fillStyle = 'rgba(80,60,40,' + (r() * 0.08).toFixed(3) + ')';
    g.fillRect(r() * w, r() * h, 1, 1);
  }
  if (marks) marks(w, h);
  g.strokeStyle = shade(SKIN, -0.3, 0.4); g.lineWidth = 5;       // pigment pools at the edge of the face
  if (pool === 'all') g.strokeRect(2.5, 2.5, w - 5, h - 5);
  else { g.beginPath(); g.moveTo(2.5, 0); g.lineTo(2.5, h); g.moveTo(w - 2.5, 0); g.lineTo(w - 2.5, h); g.stroke(); }
  g.restore();
}

let armSkin = null;

// The arm's sheet, drawn once. Returns a cached HTMLCanvasElement laid out as ARM_TILES says.
export function armSkinCanvas() {
  if (armSkin) return armSkin;
  const c = document.createElement('canvas');
  c.width = c.height = SHEET;
  const g = c.getContext('2d'), r = rng(4015);
  const line = shade(SKIN, -0.4, 0.8), soft = shade(SKIN, -0.26, 0.55);
  g.fillStyle = SKIN; g.fillRect(0, 0, SHEET, SHEET);
  skinTile(g, r, ARM_TILES.skin);
  // Looking down on the fist: the three gaps between four fingers, from the knuckles (bottom) to where
  // the fingers fold out of sight (top).
  skinTile(g, r, ARM_TILES.knuckles, (w, h) => {
    for (const x of [0.26, 0.5, 0.74]) penLine(g, r, x * w, 3, x * w, h - 3, line, 2.4);
  });
  // The back of the hand: the same three gaps running a little way down from the knuckles, and a small
  // curve under each knuckle.
  skinTile(g, r, ARM_TILES.back, (w, h) => {
    for (const x of [0.26, 0.5, 0.74]) penLine(g, r, x * w, 3, x * w + (r() - 0.5) * 3, h * 0.17, line, 2.4);
    g.strokeStyle = soft; g.lineWidth = 1.8; g.lineCap = 'round';
    for (const x of [0.13, 0.38, 0.62, 0.87]) { g.beginPath(); g.arc(x * w + (r() - 0.5) * 2, h * 0.1, w * 0.07, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
  });
  // The forearm: a few long, faint strokes along its length, pooled only down its two long edges.
  skinTile(g, r, ARM_TILES.forearm, (w, h) => {
    for (let i = 0; i < 3; i++) { const x = w * (0.25 + r() * 0.5), y = r() * h * 0.5; penLine(g, r, x, y, x + (r() - 0.5) * 4, y + 26 + r() * 30, shade(SKIN, -0.14, 0.4), 1.4); }
  }, 'sides');
  armSkin = c;
  return c;
}
