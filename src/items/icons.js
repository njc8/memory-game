// Hand-drawn item icons. iconFor(key) returns a cached 64 x 64 canvas (clone it with cloneNode and
// drawImage if you need several). iconURL(key, size) returns a cached PNG data URL, sharper for <img>.
// Every drawing works in a 64-unit space and is scaled, so any size looks the same.
// Ink stays a fixed warm brown so icons read on day paper and night paper alike.
import { BLOCK, PATTERN as P } from '../world/blocks.js';
import { items } from './items.js';

const INK = '#4f3f35';
const HANDLE = '#8c6a4c';
export const TOOL_COLORS = { wood: '#b88a58', stone: '#9d9e98', iron: '#dcdad4', gold: '#e8c24a', diamond: '#7fe3e6' };

// ---------------------------------------------------------------- small helpers
const parse = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function mix(a, b, t) { const A = parse(a), B = parse(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); }
const lighten = (c, t) => mix(c, '#ffffff', t);
const darken = (c, t) => mix(c, '#2e2119', t);      // toward warm ink, never grey-black

function rng(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A wobbly closed (or open) path through `pts`: each edge bows a little, like a pen line.
function sketch(g, pts, rnd, { close = true, amp = 0.7 } = {}) {
  const J = pts.map(([x, y]) => [x + (rnd() - 0.5) * amp, y + (rnd() - 0.5) * amp]);
  g.beginPath();
  g.moveTo(J[0][0], J[0][1]);
  const n = close ? J.length : J.length - 1;
  for (let i = 1; i <= n; i++) {
    const a = J[i - 1], b = J[i % J.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, off = (rnd() - 0.5) * amp * 1.3;
    g.quadraticCurveTo((a[0] + b[0]) / 2 - (dy / len) * off, (a[1] + b[1]) / 2 + (dx / len) * off, b[0], b[1]);
  }
  if (close) g.closePath();
}
function stroke(g, color, w) { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
function fill(g, color) { g.fillStyle = color; g.fill(); }
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }
function shadow(g, cx, cy, rx, ry) {
  g.save(); g.globalAlpha = 0.13; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = INK; g.fill(); g.restore();
}
function blob(cx, cy, r, n, rnd, squash = 1) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.3, rr = r * (0.78 + rnd() * 0.32);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * squash]);
  }
  return pts;
}

// ---------------------------------------------------------------- isometric cube
// Faces map (u, v) in 0..1 to icon space: P = o + u * U + v * V. Sides run top (v 0) to bottom (v 1).
const FACES = {
  top: { o: [7, 17.5], u: [25, -12.5], v: [25, 12.5] },
  left: { o: [7, 17.5], u: [25, 12.5], v: [0, 29] },
  right: { o: [32, 30], u: [25, -12.5], v: [0, 29] },
};
const at = (F, u, v) => [F.o[0] + u * F.u[0] + v * F.v[0], F.o[1] + u * F.u[1] + v * F.v[1]];
const quad = F => [at(F, 0, 0), at(F, 1, 0), at(F, 1, 1), at(F, 0, 1)];

// Pattern drawing kit bound to one face.
function kit(g, F, rnd) {
  const k = {
    line(uv, color, w = 1, a = 1) {
      g.save(); g.globalAlpha = a;
      sketch(g, uv.map(([u, v]) => at(F, u, v)), rnd, { close: false, amp: 0.45 });
      stroke(g, color, w); g.restore();
    },
    dot(u, v, r, color, a = 1) { const [x, y] = at(F, u, v); g.save(); g.globalAlpha = a; circle(g, x, y, r); fill(g, color); g.restore(); },
    ring(u, v, r, color, w = 1, fillColor = null) {
      const pts = [];
      for (let i = 0; i < 9; i++) { const t = (i / 9) * Math.PI * 2; pts.push(at(F, u + Math.cos(t) * r * (0.85 + rnd() * 0.3), v + Math.sin(t) * r * (0.85 + rnd() * 0.3))); }
      sketch(g, pts, rnd, { amp: 0.35 });
      if (fillColor) fill(g, fillColor);
      stroke(g, color, w);
    },
    rect(u0, v0, u1, v1, color) { sketch(g, [at(F, u0, v0), at(F, u1, v0), at(F, u1, v1), at(F, u0, v1)], rnd, { amp: 0.4 }); fill(g, color); },
    r: (a, b) => a + rnd() * (b - a),
  };
  return k;
}

function drawPattern(g, kind, F, face, b, base, rnd) {
  const K = kit(g, F, rnd), dk = darken(base, 0.28), lt = lighten(base, 0.35), acc = b.accent || dk;
  const front = face === 'left';
  switch (kind) {
    case P.PLANKS: {
      for (const v of [1 / 3, 2 / 3]) K.line([[0, v], [1, v]], dk, 1, 0.8);
      for (let row = 0; row < 3; row++) { const u = K.r(0.25, 0.8); K.line([[u, row / 3 + 0.03], [u, (row + 1) / 3 - 0.03]], dk, 0.9, 0.6); }
      break;
    }
    case P.BARK: for (const u of [0.2, 0.5, 0.8]) K.line([0, 0.25, 0.5, 0.75, 1].map(v => [u + K.r(-0.05, 0.05), v]), dk, 1, 0.75); break;
    case P.BIRCH: for (let i = 0; i < 5; i++) { const u = K.r(0.08, 0.7), v = K.r(0.1, 0.92); K.line([[u, v], [u + K.r(0.14, 0.24), v + K.r(-0.02, 0.02)]], acc, 1.7); } break;
    case P.RINGS: K.ring(0.5, 0.5, 0.3, dk, 1); K.ring(0.5, 0.5, 0.14, dk, 0.9); K.dot(0.5, 0.5, 0.9, dk); break;
    case P.STONE: {
      const u = K.r(0.15, 0.4);
      K.line([[u, 0], [u + 0.1, 0.3], [u + 0.04, 0.5], [u + 0.18, 0.7]], dk, 0.8, 0.6);
      for (let i = 0; i < 4; i++) K.dot(K.r(0.15, 0.9), K.r(0.15, 0.9), 0.8, dk, 0.55);
      break;
    }
    case P.ORE: {
      K.line([[0.1, 0.2], [0.3, 0.32], [0.28, 0.5]], dk, 0.8, 0.45);
      const spots = face === 'top' ? [[0.3, 0.35], [0.68, 0.62]] : [[0.3, 0.3], [0.7, 0.45], [0.38, 0.75]];
      for (const [cu, cv] of spots) for (let i = 0; i < 3; i++) {
        const [x, y] = at(F, cu + K.r(-0.1, 0.1), cv + K.r(-0.1, 0.1));
        circle(g, x, y, K.r(1.2, 2)); fill(g, acc); stroke(g, darken(acc, 0.45), 0.6);
      }
      break;
    }
    case P.LEAVES: for (let i = 0; i < 7; i++) { const u = K.r(0.1, 0.85), v = K.r(0.12, 0.85); K.line([[u - 0.07, v], [u, v + 0.08], [u + 0.07, v]], dk, 1.1, 0.8); } break;
    case P.NEEDLES: for (let i = 0; i < 9; i++) { const u = K.r(0.08, 0.85), v = K.r(0.1, 0.85), s = i % 2 ? 1 : -1; K.line([[u, v], [u + 0.08 * s, v + 0.1]], dk, 1.1, 0.8); } break;
    case P.GRASS_TOP: for (let i = 0; i < 9; i++) { const u = K.r(0.1, 0.9), v = K.r(0.1, 0.9); K.line([[u, v], [u - 0.04, v - 0.08]], dk, 1, 0.7); } break;
    case P.GRASS_SIDE: {
      const edge = [];
      for (let i = 0; i <= 6; i++) edge.push([i / 6, 0.24 + (i % 2 ? 0.08 : 0) + K.r(-0.02, 0.02)]);
      sketch(g, [at(F, 0, 0), at(F, 1, 0), ...edge.reverse().map(([u, v]) => at(F, u, v))], rnd, { amp: 0.3 });
      fill(g, face === 'right' ? darken(b.colors.sideTop, 0.2) : b.colors.sideTop);
      K.line(edge, darken(b.colors.sideTop, 0.3), 0.9, 0.8);
      for (let i = 0; i < 4; i++) K.dot(K.r(0.1, 0.9), K.r(0.5, 0.9), 0.8, dk, 0.5);
      break;
    }
    case P.SAND: for (let i = 0; i < 12; i++) K.dot(K.r(0.06, 0.94), K.r(0.06, 0.94), 0.6, dk, 0.55); break;
    case P.DIRT: for (let i = 0; i < 8; i++) K.dot(K.r(0.08, 0.92), K.r(0.08, 0.92), 0.85, dk, 0.6); break;
    case P.PATH:
      for (let i = 0; i < 12; i++) K.dot(K.r(0.06, 0.94), K.r(0.06, 0.94), 0.7, dk, 0.55);
      K.ring(0.3, 0.4, 0.08, dk, 0.8); K.ring(0.7, 0.68, 0.07, dk, 0.8);
      break;
    case P.SNOW: for (let i = 0; i < 4; i++) K.dot(K.r(0.15, 0.85), K.r(0.15, 0.85), 1, '#b9d2e2', 0.9); break;
    case P.CLAY: for (let i = 0; i < 4; i++) K.dot(K.r(0.15, 0.85), K.r(0.15, 0.85), 1.6, i % 2 ? lt : dk, 0.35); break;
    case P.GRAVEL: for (let i = 0; i < 7; i++) K.ring(K.r(0.12, 0.88), K.r(0.12, 0.88), K.r(0.06, 0.1), dk, 0.8, i % 2 ? lt : darken(base, 0.1)); break;
    case P.COBBLE:
      for (const [u, v] of [[0.27, 0.27], [0.73, 0.3], [0.3, 0.73], [0.74, 0.74]]) K.ring(u + K.r(-0.03, 0.03), v + K.r(-0.03, 0.03), 0.19, acc, 1, i0(base, rnd));
      break;
    case P.BRICKS: {
      for (const v of [0.25, 0.5, 0.75]) K.line([[0, v], [1, v]], acc, 1.5);
      [[0.5], [0.25, 0.75], [0.5], [0.25, 0.75]].forEach((us, row) => us.forEach(u => K.line([[u, row / 4], [u, (row + 1) / 4]], acc, 1.5)));
      break;
    }
    case P.STONE_BRICKS:
      K.line([[0, 0.5], [1, 0.5]], acc, 1.2);
      K.line([[0.5, 0], [0.5, 0.5]], acc, 1.2); K.line([[0.22, 0.5], [0.22, 1]], acc, 1.2); K.line([[0.78, 0.5], [0.78, 1]], acc, 1.2);
      break;
    case P.GLASS:
      K.line([[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88], [0.12, 0.12]], '#9cc3cc', 1, 0.9);
      K.line([[0.3, 0.62], [0.55, 0.3]], '#ffffff', 1.6, 0.9); K.line([[0.45, 0.72], [0.62, 0.5]], '#ffffff', 1.2, 0.8);
      break;
    case P.WOOL:
      for (const v of [0.22, 0.5, 0.78]) for (const u of [0.2, 0.45, 0.7]) K.line([[u - 0.07, v - 0.07], [u, v + 0.05], [u + 0.07, v - 0.07]], acc, 1.2, 0.95);
      break;
    case P.METAL:
      K.line([[0.15, 0.15], [0.85, 0.15], [0.85, 0.85], [0.15, 0.85], [0.15, 0.15]], acc, 1.1);
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) K.dot(u, v, 1, darken(acc, 0.2));
      K.line([[0.3, 0.6], [0.6, 0.35]], '#ffffff', 1.6, 0.75);
      break;
    case P.TABLE_TOP:
      K.line([[0.5, 0.06], [0.5, 0.94]], acc, 1.1); K.line([[0.06, 0.5], [0.94, 0.5]], acc, 1.1);
      K.line([[0.18, 0.2], [0.32, 0.34]], acc, 0.9, 0.7); K.line([[0.66, 0.7], [0.8, 0.62]], acc, 0.9, 0.7);
      break;
    case P.BOOKS: {
      const hues = [acc, '#5f7f9a', '#8a9a5b', '#c49a4a', '#9a5a6a'];
      K.line([[0, 0.5], [1, 0.5]], dk, 1.2);
      for (const [v0, v1] of [[0.1, 0.46], [0.56, 0.94]]) {
        let u = 0.08;
        for (let i = 0; i < 5 && u < 0.86; i++) { const w = K.r(0.1, 0.16); K.rect(u, v0 + K.r(0, 0.06), Math.min(0.92, u + w), v1, hues[(i + (v0 > 0.5 ? 2 : 0)) % hues.length]); u += w + 0.03; }
      }
      break;
    }
    case P.HAY:
      for (const v of [0.2, 0.4, 0.62, 0.82]) K.line([[0.05, v + K.r(-0.03, 0.03)], [0.95, v + K.r(-0.03, 0.03)]], dk, 0.9, 0.6);
      K.rect(0.42, 0, 0.56, 1, acc);
      break;
    case P.PUMPKIN:
      if (face === 'top') { for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; K.line([[0.5, 0.5], [0.5 + Math.cos(t) * 0.45, 0.5 + Math.sin(t) * 0.45]], acc, 1, 0.8); } K.dot(0.5, 0.5, 2.2, '#6b7a3a'); }
      else for (const u of [0.25, 0.5, 0.75]) K.line([[u, 0.02], [u - 0.05, 0.5], [u, 0.98]], acc, 1.3);
      break;
    case P.FURNACE:
      for (const [u, v] of [[0.25, 0.22], [0.75, 0.22]]) K.ring(u, v, 0.15, darken(base, 0.3), 0.9);
      if (front) {
        K.rect(0.26, 0.5, 0.74, 0.88, '#3a2e27');
        K.line([[0.3, 0.82], [0.7, 0.82]], acc, 2);
        K.line([[0.26, 0.5], [0.74, 0.5], [0.74, 0.88], [0.26, 0.88], [0.26, 0.5]], INK, 1);
      } else for (const [u, v] of [[0.3, 0.7], [0.72, 0.72]]) K.ring(u, v, 0.15, darken(base, 0.3), 0.9);
      break;
    case P.CHEST:
      K.line([[0, 0.38], [1, 0.38]], INK, 1.2);
      K.line([[0, 0.7], [1, 0.7]], dk, 0.9, 0.6);
      if (front) { K.rect(0.42, 0.28, 0.58, 0.52, acc); K.line([[0.42, 0.28], [0.58, 0.28], [0.58, 0.52], [0.42, 0.52], [0.42, 0.28]], INK, 0.9); }
      break;
    case P.SANDSTONE: for (const v of [0.3, 0.56, 0.8]) K.line([0, 0.25, 0.5, 0.75, 1].map(u => [u, v + K.r(-0.025, 0.025)]), acc, 1.1); break;
    case P.COAL_BLOCK:
      for (let s = 0; s < 3; s++) { const pts = []; for (let i = 0; i < 6; i++) pts.push([K.r(0.1, 0.9), K.r(0.1, 0.9)]); K.line(pts, '#6e6863', 0.9, 0.8); }
      break;
    default: break;
  }
}
// A cobble cell's fill: the base tone nudged lighter or darker.
function i0(base, rnd) { return rnd() < 0.5 ? lighten(base, 0.08) : darken(base, 0.06); }

function drawCube(g, b, rnd, alpha = 1) {
  shadow(g, 32, 59.5, 22, 3.2);
  const cols = b.colors;
  const faces = [
    ['top', lighten(cols.top, 0.1), b.kinds.top],
    ['left', cols.side, b.kinds.side],
    ['right', darken(cols.side, 0.2), b.kinds.side],
  ];
  for (const [name, base, kind] of faces) {
    const F = FACES[name];
    g.save();
    g.beginPath(); quad(F).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.clip();
    g.globalAlpha = alpha;
    g.fillStyle = base; g.fillRect(0, 0, 64, 64);
    g.globalAlpha = 1;
    drawPattern(g, kind, F, name, b, base, rnd);
    g.restore();
  }
  const T = at(FACES.top, 1, 0), Lf = at(FACES.top, 0, 0), Rt = at(FACES.top, 1, 1), C = at(FACES.top, 0, 1);
  sketch(g, [T, Rt, [57, 46.5], [32, 59], [7, 46.5], Lf], rnd); stroke(g, INK, 1.5);
  sketch(g, [Lf, C, Rt], rnd, { close: false }); stroke(g, INK, 1.2);
  sketch(g, [C, [32, 59]], rnd, { close: false }); stroke(g, INK, 1.2);
}

// ---------------------------------------------------------------- small drawings
function drawFlower(g, b, rnd) {
  shadow(g, 32, 59, 10, 2.2);
  const green = b.accent || '#5b8f45';
  sketch(g, [[32, 58], [31, 46], [33, 32]], rnd, { close: false }); stroke(g, INK, 4.2);
  sketch(g, [[32, 58], [31, 46], [33, 32]], rnd, { close: false }); stroke(g, green, 2.4);
  for (const s of [-1, 1]) {
    g.save(); g.translate(32 + s * 6, 47 - (s > 0 ? 3 : 0)); g.rotate(s * 0.6);
    g.beginPath(); g.ellipse(0, 0, 6.5, 2.8, 0, 0, Math.PI * 2); fill(g, green); stroke(g, INK, 1.1); g.restore();
  }
  const petal = b.colors.side, center = b.key === 'flower_yellow' ? '#c9822f' : '#f2c94c';
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    circle(g, 33 + Math.cos(a) * 7.5, 24 + Math.sin(a) * 7.5, 5.6 + rnd() * 0.6); fill(g, petal); stroke(g, INK, 1.2);
  }
  circle(g, 33, 24, 4); fill(g, center); stroke(g, INK, 1.1);
}

function drawTallGrass(g, b, rnd) {
  shadow(g, 32, 59, 16, 2.5);
  const col = b.colors.side;
  for (let i = 0; i < 7; i++) {
    const x = 16 + i * 5 + rnd() * 2, top = 14 + rnd() * 18, lean = (rnd() - 0.5) * 14;
    const shade = i % 2 ? col : darken(col, 0.12);
    sketch(g, [[x - 2.4, 58], [x + lean * 0.5, (58 + top) / 2], [x + lean, top], [x + lean * 0.5 + 1.6, (58 + top) / 2], [x + 2.4, 58]], rnd, { amp: 0.4 });
    fill(g, shade); stroke(g, INK, 1.1);
  }
}

function glow(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(255, 210, 122, 0)');
  g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
}

function drawTorch(g, b, rnd) {
  shadow(g, 32, 59, 7, 1.8);
  glow(g, 32, 21, 20, 'rgba(255, 207, 106, 0.5)');
  sketch(g, [[28.2, 30], [35.8, 30], [35, 58], [29, 58]], rnd, { amp: 0.4 }); fill(g, b.colors.side); stroke(g, INK, 1.5);
  sketch(g, [[30.5, 33], [30.5, 55]], rnd, { close: false, amp: 0.3 }); stroke(g, lighten(b.colors.side, 0.3), 1);
  sketch(g, [[32, 4], [40, 18], [38.5, 27], [32, 31.5], [25.5, 27], [24, 19]], rnd, { amp: 0.5 }); fill(g, b.accent); stroke(g, INK, 1.5);
  sketch(g, [[32, 14], [35.5, 22], [32, 28], [28.5, 22]], rnd, { amp: 0.3 }); fill(g, '#fff1c4');
}

function drawLantern(g, b, rnd) {
  shadow(g, 32, 59, 13, 2.4);
  glow(g, 32, 36, 28, 'rgba(255, 210, 122, 0.55)');
  const dark = b.accent || '#4a3323';
  g.beginPath(); g.arc(32, 13, 6, Math.PI, 0); stroke(g, INK, 1.8);
  sketch(g, [[22, 20], [42, 20], [38, 14], [26, 14]], rnd, { amp: 0.3 }); fill(g, dark); stroke(g, INK, 1.2);
  sketch(g, [[21, 21], [43, 21], [43, 50], [21, 50]], rnd, { amp: 0.4 });
  const grad = g.createRadialGradient(32, 36, 1, 32, 36, 16);
  grad.addColorStop(0, '#fff6d8'); grad.addColorStop(1, b.colors.side);
  fill(g, grad); stroke(g, INK, 1.4);
  for (const x of [27.5, 36.5]) { sketch(g, [[x, 21], [x, 50]], rnd, { close: false, amp: 0.3 }); stroke(g, dark, 1.6); }
  circle(g, 32, 37, 3.2); fill(g, '#ffb347');
  sketch(g, [[20, 50], [44, 50], [44, 55], [20, 55]], rnd, { amp: 0.3 }); fill(g, dark); stroke(g, INK, 1.2);
}

function drawSign(g, b, rnd) {
  shadow(g, 32, 59, 12, 2.2);
  const wood = b.colors.side, post = b.accent || HANDLE;
  sketch(g, [[29, 36], [35, 36], [34.6, 58], [29.4, 58]], rnd, { amp: 0.35 }); fill(g, post); stroke(g, INK, 1.4);
  sketch(g, [[51, 14], [54, 12], [54, 36], [51, 38]], rnd, { amp: 0.3 }); fill(g, darken(wood, 0.22)); stroke(g, INK, 1.2);
  sketch(g, [[10, 14], [51, 14], [51, 38], [10, 38]], rnd, { amp: 0.45 }); fill(g, wood); stroke(g, INK, 1.5);
  sketch(g, [[10.5, 26], [50.5, 26]], rnd, { close: false, amp: 0.3 }); stroke(g, darken(wood, 0.28), 0.9);
  for (const [y, x1] of [[20.5, 40], [32, 33]]) {
    const pts = [];
    for (let x = 16; x <= x1; x += 3) pts.push([x, y + (x % 6 ? -1.1 : 1.1)]);
    sketch(g, pts, rnd, { close: false, amp: 0.4 }); stroke(g, INK, 1.2);
  }
}

// ---------------------------------------------------------------- tools and materials
function drawHandle(g, y0, y1, rnd, w = 5) {
  sketch(g, [[-w / 2, y0], [w / 2, y0], [w / 2, y1], [-w / 2, y1]], rnd, { amp: 0.35 }); fill(g, HANDLE); stroke(g, INK, 1.4);
  sketch(g, [[-0.6, y0 - 2], [-0.6, y1 + 2]], rnd, { close: false, amp: 0.3 }); stroke(g, lighten(HANDLE, 0.3), 0.9);
}

function drawTool(g, tool, rnd) {
  const col = TOOL_COLORS[tool.material] || '#cccccc', hi = lighten(col, 0.5), ink = INK;
  shadow(g, 32, 59, 17, 2.6);
  g.save(); g.translate(32, 32); g.rotate(Math.PI / 4);
  const head = pts => { sketch(g, pts, rnd, { amp: 0.4 }); fill(g, col); stroke(g, ink, 1.5); };
  switch (tool.type) {
    case 'pickaxe': {
      drawHandle(g, 27, -17, rnd);
      g.beginPath();
      g.moveTo(-23, -8); g.quadraticCurveTo(-12, -27, 0, -26); g.quadraticCurveTo(12, -27, 23, -8);
      g.lineTo(20, -3.5); g.quadraticCurveTo(9, -16, 0, -15); g.quadraticCurveTo(-9, -16, -20, -3.5); g.closePath();
      fill(g, col); stroke(g, ink, 1.6);
      g.beginPath(); g.moveTo(-15, -15); g.quadraticCurveTo(-7, -23, 4, -22.5); stroke(g, hi, 1.4);
      break;
    }
    case 'axe': {
      drawHandle(g, 27, -22, rnd);
      head([[1.5, -21], [11, -26], [19, -16], [17, -1], [8, -5], [1.5, -8]]);
      sketch(g, [[13, -22], [17, -12], [15.5, -4]], rnd, { close: false, amp: 0.3 }); stroke(g, hi, 1.3);
      head([[-1.5, -20], [-7, -18], [-7, -10], [-1.5, -9]]);
      break;
    }
    case 'shovel': {
      drawHandle(g, 27, -4, rnd);
      sketch(g, [[-6, 27], [6, 27], [6, 30], [-6, 30]], rnd, { amp: 0.3 }); fill(g, HANDLE); stroke(g, ink, 1.3);
      g.beginPath();
      g.moveTo(-8.5, -5); g.lineTo(8.5, -5); g.lineTo(8.5, -18); g.quadraticCurveTo(8, -27, 0, -30); g.quadraticCurveTo(-8, -27, -8.5, -18); g.closePath();
      fill(g, col); stroke(g, ink, 1.5);
      sketch(g, [[-3.5, -9], [-3.5, -20]], rnd, { close: false, amp: 0.3 }); stroke(g, hi, 1.3);
      break;
    }
    case 'sword': default: {
      head([[-3.8, 9], [-3.8, -20], [0, -28], [3.8, -20], [3.8, 9]]);
      sketch(g, [[0, -22], [0, 7]], rnd, { close: false, amp: 0.25 }); stroke(g, hi, 1.2);
      drawHandle(g, 23, 12, rnd, 4.4);
      sketch(g, [[-11, 9], [11, 9], [11, 13.5], [-11, 13.5]], rnd, { amp: 0.35 }); fill(g, darken(col, 0.25)); stroke(g, ink, 1.4);
      circle(g, 0, 25.5, 3.2); fill(g, col); stroke(g, ink, 1.3);
      break;
    }
  }
  g.restore();
}

function drawLump(g, rnd, base, speck, sheen) {
  shadow(g, 32, 56, 20, 3);
  sketch(g, blob(32, 35, 20, 10, rnd, 0.82), rnd, { amp: 0.6 }); fill(g, base); stroke(g, INK, 1.6);
  for (let i = 0; i < 8; i++) { circle(g, 20 + rnd() * 24, 27 + rnd() * 17, 1.1 + rnd() * 1.5); fill(g, speck); }
  sketch(g, [[20, 31], [26, 24], [34, 22.5]], rnd, { close: false, amp: 0.3 }); stroke(g, sheen, 1.8);
}

function drawIngot(g, rnd, col) {
  shadow(g, 32.5, 55, 24, 3.2);
  g.save(); g.translate(32.5, 33); g.scale(1.3, 1.3); g.translate(-32.5, -33);
  const top = [[15, 31], [37, 20], [50, 26.5], [28, 37.5]], left = [[15, 31], [28, 37.5], [28, 46.5], [15, 40]], right = [[28, 37.5], [50, 26.5], [50, 35.5], [28, 46.5]];
  sketch(g, left, rnd, { amp: 0.35 }); fill(g, col); stroke(g, INK, 1.3);
  sketch(g, right, rnd, { amp: 0.35 }); fill(g, darken(col, 0.22)); stroke(g, INK, 1.3);
  sketch(g, top, rnd, { amp: 0.35 }); fill(g, lighten(col, 0.25)); stroke(g, INK, 1.4);
  sketch(g, [[24, 29], [35, 23.5]], rnd, { close: false, amp: 0.3 }); stroke(g, '#ffffff', 1.6);
  g.restore();
}

function drawDiamond(g, rnd) {
  const col = TOOL_COLORS.diamond;
  shadow(g, 32, 56, 12, 2.4);
  const outline = [[18, 25], [25, 15], [39, 15], [46, 25], [32, 53]];
  sketch(g, outline, rnd, { amp: 0.35 }); fill(g, col); stroke(g, INK, 1.5);
  sketch(g, [[25, 15], [29, 25], [32, 53]], rnd, { close: false, amp: 0.3 }); stroke(g, darken(col, 0.35), 1);
  sketch(g, [[39, 15], [35, 25], [32, 53]], rnd, { close: false, amp: 0.3 }); stroke(g, darken(col, 0.35), 1);
  sketch(g, [[18, 25], [46, 25]], rnd, { close: false, amp: 0.3 }); stroke(g, darken(col, 0.35), 1);
  sketch(g, [[25, 15], [29, 25], [18, 25]], rnd, { amp: 0.3 }); fill(g, lighten(col, 0.45));
  g.save(); g.translate(47, 13);
  for (const a of [0, Math.PI / 2]) { g.beginPath(); g.moveTo(Math.cos(a) * -4, Math.sin(a) * -4); g.lineTo(Math.cos(a) * 4, Math.sin(a) * 4); stroke(g, INK, 1.2); }
  g.restore();
}

function drawLeather(g, rnd) {
  shadow(g, 32, 56, 18, 2.6);
  const hide = [[16, 18], [25, 21], [32, 15], [39, 21], [48, 18], [46, 30], [50, 42], [41, 46], [36, 53], [28, 53], [23, 46], [14, 42], [18, 30]];
  sketch(g, hide, rnd, { amp: 0.5 }); fill(g, '#a8714a'); stroke(g, INK, 1.5);
  g.save(); g.setLineDash([2.2, 2.4]);
  sketch(g, hide.map(([x, y]) => [32 + (x - 32) * 0.72, 34 + (y - 34) * 0.72]), rnd, { amp: 0.3 }); stroke(g, '#e6c39a', 1.1);
  g.restore();
}

function drawStick(g, rnd) {
  shadow(g, 32, 58, 14, 2.2);
  g.save(); g.translate(32, 32); g.rotate(Math.PI / 4);
  drawHandle(g, 25, -25, rnd, 4.6);
  sketch(g, [[1.5, -6], [8, -13], [9, -16]], rnd, { close: false, amp: 0.3 }); stroke(g, INK, 3.4);
  sketch(g, [[1.5, -6], [8, -13], [9, -16]], rnd, { close: false, amp: 0.2 }); stroke(g, HANDLE, 1.8);
  g.restore();
}

function drawUnknown(g) {
  g.save(); g.setLineDash([3, 3]); circle(g, 32, 32, 18); stroke(g, INK, 1.5); g.restore();
}

function drawItem(g, key) {
  const rnd = rng(key);
  const it = items.get(key);
  if (!it) return drawUnknown(g);
  if (it.kind === 'tool') return drawTool(g, it.tool, rnd);
  if (it.kind === 'material') {
    switch (key) {
      case 'stick': return drawStick(g, rnd);
      case 'coal': return drawLump(g, rnd, '#3e3b39', '#2a2725', '#7c7570');
      case 'raw_iron': return drawLump(g, rnd, '#d8a27e', '#a9755a', '#f2d3bd');
      case 'raw_gold': return drawLump(g, rnd, '#f2c94c', '#c4952b', '#fff0b8');
      case 'iron_ingot': return drawIngot(g, rnd, TOOL_COLORS.iron);
      case 'gold_ingot': return drawIngot(g, rnd, TOOL_COLORS.gold);
      case 'diamond': return drawDiamond(g, rnd);
      case 'leather': return drawLeather(g, rnd);
      default: return drawUnknown(g);
    }
  }
  const b = BLOCK[key];
  if (!b) return drawUnknown(g);
  if (b.render === 'cross') return key === 'tall_grass' ? drawTallGrass(g, b, rnd) : drawFlower(g, b, rnd);
  if (b.render === 'torch') return drawTorch(g, b, rnd);
  if (b.render === 'lantern') return drawLantern(g, b, rnd);
  if (b.render === 'sign') return drawSign(g, b, rnd);
  return drawCube(g, b, rnd, b.render === 'glass' ? 0.55 : 1);
}

// ---------------------------------------------------------------- public
function render(key, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.scale(size / 64, size / 64);
  drawItem(g, key);
  return c;
}

const canvases = new Map();
const urls = new Map();

export function iconFor(key) {
  let c = canvases.get(key);
  if (!c) { c = render(key, 64); canvases.set(key, c); }
  return c;
}

// A PNG data URL of the icon at `size` pixels (default 128, crisp at 64 CSS px on a retina screen).
export function iconURL(key, size = 128) {
  const id = key + '@' + size;
  let u = urls.get(id);
  if (!u) { u = render(key, size).toDataURL('image/png'); urls.set(id, u); }
  return u;
}
