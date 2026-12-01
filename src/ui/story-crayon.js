// Crayon and pencil, drawn in code: the kid's doodles, wobbly boxes, ticks and the pencil strike-through
// on canvases, and (story v3) the lines the step line's helpers are made of, as points for SVG paths: the
// ring round a thing in the world, the arrow at the edge of the view, the five-bar gates of a tally, and
// the four little creatures that sit beside the tallies. Lane J.
//
// A doodle has two layers. Colour: fixed crayon colours on a canvas. Ink: the outlines, drawn in black on
// a second canvas that story-ui turns into a CSS mask over a var(--ink) fill, so the outlines follow the
// paper's ink by day and turn to chalk at night with no redraw. Everything is seeded by the item id, so a
// doodle looks the same on every load. Doodles are designed in a 100 x 70 unit box.
//
// The crayon look: every line is a slow hand wobble plus a thinner second pass a hair off the first (wax
// is never even), shapes are filled with a back-and-forth scribble over a faint wash, and a speckled
// grain is punched out of the finished layer so the paper's tooth shows through.

const TAU = Math.PI * 2;

export function seeded(seed) {
  let s = (seed >>> 0) % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
export function seedOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Crayon box. Fixed accents (like --hurt and --glow): they are crayons, not paper or ink.
export const CRAYON = {
  red: '#dc4a3d', orange: '#ee8c2f', yellow: '#f3c63a', leaf: '#59a845', green: '#3f8f3c',
  blue: '#3f7fcf', sky: '#8cc8ee', water: '#4f95d8', purple: '#8b5ec6', brown: '#8a5730',
  tan: '#e2a760', skin: '#f0b287', stone: '#a3a39d', slate: '#7f8aa0', white: '#fbfaf5',
  night: '#3e4d9a', cyan: '#73d0e2', pink: '#ea7aa5', dark: '#3b3633',
  moss: '#86ab66', shirt: '#55679c', bone: '#fdfcf6', blot: '#3d3468',
};
export const TICK_COLOUR = '#dc4a3d';
// the ring and the arrow in the world: the same red crayon pressed harder, so it carries over grass, bark and night
export const RING_COLOUR = '#ee4c36';
export const PENCIL = '#45464b';

// ---------------------------------------------------------------- shapes (unit space)
export const ellipse = (cx, cy, rx, ry, n = 30, a0 = 0) =>
  Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * TAU; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
export const arc = (cx, cy, r, a0, a1, n = 16, ry = r) =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * (i / n); return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry]; });
export const star = (cx, cy, r1, r2, n = 5, a0 = -Math.PI / 2) =>
  Array.from({ length: n * 2 }, (_, i) => { const a = a0 + (i / (n * 2)) * TAU, r = i % 2 ? r2 : r1; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
// A lumpy blob: an ellipse whose radius breathes, for tree crowns and clouds.
export function blob(cx, cy, rx, ry, lumps, rnd, n = 36) {
  const p = rnd() * TAU, q = rnd() * TAU;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, k = 1 + lumps * (0.65 * Math.sin(a * 5 + p) + 0.35 * Math.sin(a * 3 + q));
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
}
// A cloud or a fleece: a ring of bumps around an ellipse.
export function bumps(cx, cy, rx, ry, count, depth = 0.22) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * TAU, a1 = ((i + 1) / count) * TAU;
    for (let j = 0; j <= 6; j++) {
      const t = j / 6, a = a0 + (a1 - a0) * t, k = 1 + depth * Math.sin(t * Math.PI);
      out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
  }
  return out;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// ---------------------------------------------------------------- strokes
function resample(pts, closed, step) {
  const out = [], n = pts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  out.push(closed ? out[0].slice() : pts[n - 1].slice());
  return out;
}

// The hand's slow wobble: each point pushed along the line's normal by two slow sines.
function wobble(pts, closed, rnd, amp, step = 1.2) {
  const d = resample(pts, closed, step);
  const p1 = rnd() * TAU, p2 = rnd() * TAU, f1 = 0.16 + rnd() * 0.1, f2 = 0.55 + rnd() * 0.35;
  const out = [];
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    if (i) s += Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]);
    const off = amp * (0.72 * Math.sin(s * f1 + p1) + 0.28 * Math.sin(s * f2 + p2));
    out.push([d[i][0] - ty * off, d[i][1] + tx * off]);
  }
  // A closed shape is drawn the way a hand closes it: past the start, a little off.
  if (closed) for (let i = 1; i < Math.min(5, out.length); i++) out.push([out[i][0] + 0.25, out[i][1] + 0.35]);
  return out;
}

function trace(g, d, w, colour, alpha, upTo = d.length) {
  if (upTo < 2) return;
  g.globalAlpha = alpha;
  g.strokeStyle = colour;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(d[0][0], d[0][1]);
  for (let i = 1; i < upTo; i++) g.lineTo(d[i][0], d[i][1]);
  g.stroke();
}

// A crayon line prepared once and drawn any number of times, wholly or in part (ticks and the
// strike-through draw themselves over a few frames). Points are in the context's current units.
export function crayonStroke(pts, { w = 3, colour = '#000', alpha = 0.92, amp = 0.55, closed = false, seed = 1, step = 1.2 } = {}) {
  const rnd = seeded(seed);
  const main = wobble(pts, closed, rnd, amp, step);
  const jx = (rnd() - 0.5) * w * 0.4, jy = (rnd() - 0.5) * w * 0.4;
  const second = main.map(p => [p[0] + jx, p[1] + jy]);
  return {
    draw(g, progress = 1) {
      const n = Math.max(0, Math.min(main.length, Math.ceil(main.length * progress)));
      trace(g, main, w, colour, alpha, n);
      trace(g, second, w * 0.55, colour, alpha * 0.55, n);
      g.globalAlpha = 1;
    },
    get end() { return main[main.length - 1]; },
    // the two passes as points, for drawing the same line as SVG paths (svgPath)
    get points() { return [main, second]; },
  };
}

// ---------------------------------------------------------------- lines for SVG
// Points -> an SVG path. SVG strokes can follow var(--ink) and keep their width under a transform, which
// a canvas cannot: the ring in the world, the edge arrow and the tallies are drawn this way.
export function svgPath(pts, digits = 1) {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + pts[i][0].toFixed(digits) + ' ' + pts[i][1].toFixed(digits);
  return d;
}

// A ring the way a hand circles something: radius about 1 round the origin, a slow wobble, started at
// the upper left, closed past its own start and a little inside it. Returns [main, second] like a crayon
// stroke's points (the second pass sits a hair off the first).
export function ringLoop(seed, n = 80) {
  const r = seeded(seed), p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU;
  const a0 = -2.5 + r() * 0.7, total = TAU + 0.45 + r() * 0.3;
  const main = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + t * total;
    const k = 1 + 0.04 * Math.sin(2 * a + p1) + 0.028 * Math.sin(3 * a + p2) + 0.012 * Math.sin(7 * a + p3) + 0.075 * (0.5 - t);
    main.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  const jx = (r() - 0.5) * 0.05, jy = (r() - 0.5) * 0.05;
  return [main, main.map(([x, y], i) => [x * 0.985 + jx, y * 0.985 + jy + 0.008 * Math.sin(i * 0.9)])];
}

// An arrow pointing along +x, about 62 units long round the origin: [[shaft, shaft2], [head, head2]].
export function arrowLines(seed) {
  const shaft = crayonStroke([[-31, 2.5], [-13, -1.5], [6, 1.2], [27, 0]], { amp: 0.9, step: 2, seed });
  const head = crayonStroke([[10, -14], [29.5, 0], [11, 14]], { amp: 0.6, step: 2, seed: seed ^ 0x1f123bb5 });
  return [shaft.points, head.points];
}

// One five-bar gate of a tally in a 24 x 22 box: four upright strokes and the slash across them, in the
// order they are drawn. Each is a list of points.
export function tallyGate(seed) {
  const r = seeded(seed), j = a => (r() - 0.5) * a;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const x = 3.2 + i * 5.6 + j(1.1), lean = 0.5 + j(1.6);
    out.push(crayonStroke([[x, 2.2 + j(1.4)], [x + lean * 0.5, 11 + j(1)], [x + lean, 19.8 + j(1.4)]], { amp: 0.35, step: 1.5, seed: (r() * 2147483646) | 0 }).points[0]);
  }
  out.push(crayonStroke([[0.6, 16 + j(1.6)], [12, 10.6 + j(1)], [23.4, 5.4 + j(1.6)]], { amp: 0.4, step: 1.5, seed: (r() * 2147483646) | 0 }).points[0]);
  return out;
}

// A pen bound to one context and one seed: line, fill and dot, all in crayon.
export function pen(g, seed, defaults = {}) {
  const rnd = seeded(seed);
  const base = { w: 3, colour: '#000', alpha: 0.92, ...defaults };
  return {
    rnd,
    line(pts, o = {}) {
      const opts = { ...base, ...o };
      crayonStroke(pts, { ...opts, seed: (rnd() * 2147483646) | 0 }).draw(g, 1);
    },
    loop(pts, o = {}) { this.line(pts, { ...o, closed: true }); },
    // Scribble fill: a faint wash, then back-and-forth strokes clipped to the shape.
    fill(poly, colour, { angle = -0.55 + (rnd() - 0.5) * 0.5, gap = 2.5, w = 3.1, alpha = 0.78, wash = 0.32 } = {}) {
      const edge = wobble(poly, true, rnd, 0.35);
      g.save();
      g.beginPath();
      edge.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      if (wash > 0) { g.globalAlpha = wash; g.fillStyle = colour; g.fill(); }
      g.clip();
      const ca = Math.cos(angle), sa = Math.sin(angle);
      let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
      for (const [x, y] of edge) {
        const u = x * ca + y * sa, v = -x * sa + y * ca;
        if (u < umin) umin = u; if (u > umax) umax = u; if (v < vmin) vmin = v; if (v > vmax) vmax = v;
      }
      const zig = [];
      let flip = false;
      for (let v = vmin - gap * 0.3; v <= vmax + gap; v += gap * (0.8 + rnd() * 0.4)) {
        const a = flip ? umax + 1.5 : umin - 1.5, b = flip ? umin - 1.5 : umax + 1.5;
        zig.push([a * ca - v * sa, a * sa + v * ca], [b * ca - v * sa, b * sa + v * ca]);
        flip = !flip;
      }
      if (zig.length > 1) trace(g, wobble(zig, false, rnd, 0.3, 2), w, colour, alpha);
      g.restore();
      g.globalAlpha = 1;
    },
    dot(x, y, r, colour = base.colour, alpha = 0.95) {
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.beginPath();
      ellipse(x + (rnd() - 0.5) * 0.4, y + (rnd() - 0.5) * 0.4, r * (0.9 + rnd() * 0.2), r * (0.9 + rnd() * 0.2), 12).forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.fill();
      g.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- grain
const grainCanvases = new Map();
function grainCanvas(dpr) {
  const key = Math.round(dpr * 4) / 4;
  if (grainCanvases.has(key)) return grainCanvases.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(96 * key);
  const x = c.getContext('2d'), r = seeded(97);
  x.fillStyle = '#000';
  const specks = Math.round(c.width * c.height * 0.05 / key);
  for (let i = 0; i < specks; i++) {
    const s = (0.6 + r() * 1.1) * key;
    x.globalAlpha = 0.3 + r() * 0.7;
    x.fillRect(r() * c.width, r() * c.height, s, s * (0.5 + r() * 0.6));
  }
  // short wax streaks, all leaning one way like the crayon's angle on the page
  x.strokeStyle = '#000';
  x.lineWidth = 0.8 * key;
  for (let i = 0; i < 70; i++) {
    const px = r() * c.width, py = r() * c.height, l = (2 + r() * 4) * key;
    x.globalAlpha = 0.25 + r() * 0.4;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + l * 0.94, py - l * 0.34); x.stroke();
  }
  grainCanvases.set(key, c);
  return c;
}

// Punch the paper's tooth out of whatever is on the canvas.
export function grain(g, dpr, strength = 0.5) {
  const c = g.canvas;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = strength;
  g.fillStyle = g.createPattern(grainCanvas(dpr), 'repeat');
  g.fillRect(0, 0, c.width, c.height);
  g.restore();
}

// ---------------------------------------------------------------- the twelve doodles
// Each gets (c, k, r): a colour pen, an ink pen (its colour is replaced by --ink) and a seeded random.
// They read without words: a fist and a tree, a lopsided house, a sheep with a heart, ...
const C = CRAYON;
export const DOODLES = {
  punch_tree(c, k, r) {
    const trunk = [[67, 67], [68, 36], [76, 36], [78, 67]];
    const crown = blob(73, 21, 20, 15, 0.08, r);
    c.fill(trunk, C.brown);
    c.fill(crown, C.leaf);
    k.loop(crown);
    k.line([[68, 37], [67, 67]]);
    k.line([[76, 37], [78, 67]]);
    k.line([[58, 67.5], [98, 66.5]], { w: 2.4 });
    // a fist punching in from the left: sleeve, the back of the hand, four curled fingers, the thumb
    const sleeve = [[1, 36], [13, 35], [14, 61], [1, 62]];
    c.fill(sleeve, C.blue);
    k.line([[1, 36], [13, 35], [14, 61], [1, 62]]);
    const hand = [[13, 34], [33, 31], [33, 63], [13, 61]];
    c.fill(hand, C.skin);
    k.line([[13, 34], [33, 31]]);
    k.line([[13, 61], [33, 63]]);
    for (let i = 0; i < 4; i++) {
      const y0 = 31 + i * 8, y1 = y0 + 8;
      const finger = [[31, y0], [43, y0 + 0.3], [46.5, y0 + 2], [47.5, (y0 + y1) / 2], [46.5, y1 - 2], [43, y1 - 0.3], [31, y1]];
      c.fill(finger, C.skin, { gap: 2 });
      k.line(finger, { w: 2.5 });
    }
    k.line([[16, 46], [24, 41.5], [32, 43]], { w: 2.6 });
    // the hit, and the swing behind it
    const hit = star(56.5, 47, 8, 3.4, 7);
    c.fill(hit, C.yellow, { gap: 2 });
    k.loop(hit, { w: 2.2 });
    k.line([[2, 27], [16, 27.5]], { w: 2.2 });
    k.line([[4, 69], [17, 68.5]], { w: 2.2 });
  },

  bad_house(c, k) {
    const walls = [[22, 65], [20.5, 37], [67, 31.5], [71, 63]];
    const roof = [[13, 39.5], [44, 7], [76, 33]];
    const door = [[37, 64], [36.5, 47.5], [46, 46.5], [47.5, 63.5]];
    const win = [[54, 40.5], [63.5, 39], [64.5, 48.5], [55, 49.5]];
    c.fill(walls, C.tan);
    c.fill(roof, C.red);
    c.fill(door, C.brown);
    c.fill(win, C.sky, { wash: 0.45 });
    k.loop(walls);
    k.loop(roof);
    k.loop(door, { w: 2.5 });
    k.loop(win, { w: 2.4 });
    k.line([[59, 39.8], [59.7, 49]], { w: 2 });
    k.line([[54.5, 45], [64.3, 43.8]], { w: 2 });
    // the chimney leans the other way, and one wall block never got placed
    c.fill([[56, 20.5], [57, 9], [63.5, 10], [62, 25.5]], C.stone);
    k.line([[56, 20.5], [57, 9], [63.5, 10], [62, 25.5]], { w: 2.5 });
    c.fill([[24, 52], [31, 51.5], [31.5, 58], [24.5, 58.5]], '#ffffff', { wash: 0 });
    k.loop([[24, 52], [31, 51.5], [31.5, 58], [24.5, 58.5]], { w: 2 });
    k.line([[4, 66], [96, 65]], { w: 2.2 });
  },

  name_sheep(c, k, r) {
    const fleece = bumps(42, 44, 22, 12.5, 9, 0.2);
    c.fill(fleece, C.white, { wash: 0.85, alpha: 0.6 });
    k.loop(fleece, { w: 2.6, amp: 0.3 });
    for (const x of [29, 37, 48, 56]) k.line([[x, 55], [x + (r() - 0.5) * 1.5, 66]], { w: 2.8 });
    const head = ellipse(69, 39, 8.5, 7, 22, 0.3);
    c.fill(head, C.dark, { wash: 0.8 });
    k.loop(head, { w: 2.4 });
    c.dot(71.5, 37.5, 1.5, '#fbfaf5');
    k.line([[62.5, 34.5], [59, 31]], { w: 2.4 });
    // the heart floating above it
    const heart = [[48, 26], [40.5, 19], [38.5, 13.5], [41.5, 9], [46, 9.5], [48.5, 13.5], [51, 9.2], [55.5, 9], [58, 13.5], [56, 19]];
    c.fill(heart, C.red, { wash: 0.5, gap: 2 });
    k.loop(heart, { w: 2.5 });
  },

  sunset(c, k) {
    const sun = arc(50, 45, 19, Math.PI, TAU, 18);
    c.fill(sun, C.orange);
    c.fill(arc(50, 45, 11, Math.PI, TAU, 14), C.yellow, { wash: 0.5, gap: 2 });
    k.line(sun);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + ((i + 0.5) / 7) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      c.line([[50 + ca * 24, 45 + sa * 24], [50 + ca * 31, 45 + sa * 31]], { w: 3, colour: C.orange });
    }
    const sea = [[3, 45], [97, 45], [97, 66], [3, 66]];
    c.fill(sea, C.water, { wash: 0.4 });
    k.line([[2, 45.5], [98, 44.5]], { w: 3.2 });
    c.line([[40, 51], [60, 51]], { w: 3, colour: C.orange });
    c.line([[44, 57], [56, 57]], { w: 3, colour: C.orange });
    c.line([[47, 62.5], [53, 62.5]], { w: 3, colour: C.orange });
  },

  first_night(c, k) {
    // a fat crescent: the outer circle round the left, back along a shallower inner curve
    const moon = [...arc(30, 22, 15, -1.25, 1.25 - TAU, 24), ...arc(43.9, 22, 16.9, 2.146, 4.137, 14)];
    c.fill(moon, C.yellow, { wash: 0.5 });
    k.loop(moon, { w: 2.6 });
    for (const [x, y, s] of [[60, 9, 4.6], [84, 19, 4], [52, 32, 3.4], [12, 52, 3.2]]) {
      const st = star(x, y, s, s * 0.45);
      c.fill(st, C.yellow, { gap: 1.6, wash: 0.6 });
      k.loop(st, { w: 1.8 });
    }
    const walls = [[61, 66], [61, 50], [83, 50], [83, 66]];
    const roof = [[57.5, 51], [72, 38], [86.5, 51]];
    c.fill(walls, C.night);
    c.fill(roof, C.purple);
    c.fill([[67, 54], [74, 54], [74, 60], [67, 60]], C.yellow, { wash: 0.7, gap: 1.6 });
    k.loop(walls);
    k.loop(roof);
    k.loop([[67, 54], [74, 54], [74, 60], [67, 60]], { w: 2 });
    k.line([[4, 66.5], [96, 66]], { w: 2.2 });
  },

  dig_down(c, k) {
    // the ground in layers, with a shaft dug straight down through it
    for (const [x0, x1] of [[6, 43], [57, 94]]) {
      c.fill(rect(x0, 14, x1, 20), C.leaf);
      c.fill(rect(x0, 20, x1, 38), C.brown, { alpha: 0.62 });
      c.fill(rect(x0, 38, x1, 66), C.stone, { alpha: 0.7 });
      k.line([[x0, 14], [x1, 14]], { w: 2.4 });
      k.line([[x0, 20.5], [x1, 20]], { w: 1.6 });
      k.line([[x0, 38], [x1, 38.5]], { w: 1.6 });
    }
    k.line([[43, 14], [43.5, 62]], { w: 2.4 });
    k.line([[57, 14], [56.5, 62]], { w: 2.4 });
    k.line([[43.5, 62], [56.5, 62]], { w: 2.4 });
    c.line([[50, 1], [50, 52]], { w: 5, colour: C.red });
    c.fill([[41.5, 46], [58.5, 46], [50, 58.5]], C.red, { wash: 0.7, gap: 1.8 });
    k.loop([[41.5, 46], [58.5, 46], [50, 58.5]], { w: 2.2 });
  },

  tower(c, k, r) {
    let y = 67;
    for (let i = 0; i < 6; i++) {
      const x = 43 + (r() - 0.5) * 2.2, b = [[x, y], [x + 14, y], [x + 14, y - 8.5], [x, y - 8.5]];
      c.fill(b, i % 2 ? C.stone : C.tan, { gap: 2.1 });
      k.loop(b, { w: 2.2 });
      y -= 8.5;
    }
    const cloud = bumps(51, 15, 27, 9, 8, 0.24);
    c.fill(cloud, C.white, { wash: 0.95, alpha: 0.7 });
    c.fill(cloud, C.sky, { wash: 0.25, alpha: 0.45, gap: 3.4 });
    k.loop(cloud, { w: 2.4, amp: 0.3 });
    k.line([[16, 67.5], [86, 67]], { w: 2.2 });
  },

  high_dive(c, k) {
    const cliff = [[1, 70], [1, 21], [24, 21], [27, 70]];
    c.fill(cliff, C.stone);
    c.fill(rect(1, 19, 24, 23), C.leaf, { gap: 1.6 });
    k.line([[1, 21], [24, 21], [27, 70]]);
    const sea = [[36, 57], [99, 57], [99, 70], [36, 70]];
    c.fill(sea, C.water, { wash: 0.4 });
    k.line([[35, 57.5], [99, 56.5]], { w: 2.6 });
    // the jump, dotted
    for (let i = 1; i < 7; i++) {
      const t = i / 7, x = 25 + t * 25, y = 18 - Math.sin(t * Math.PI * 0.85) * 11 + t * 3;
      k.dot(x, y, 0.95);
    }
    // the diver, head first, arms out ahead
    k.loop(ellipse(71, 44, 4.4, 4.4, 16), { w: 2.6 });
    k.line([[68, 39.5], [58, 26]], { w: 3 });
    k.line([[66.5, 37.5], [78.5, 42]], { w: 2.8 });
    k.line([[66.5, 37.5], [64, 51]], { w: 2.8 });
    k.line([[58, 26], [48.5, 22.5]], { w: 2.8 });
    k.line([[58, 26], [54, 16.5]], { w: 2.8 });
  },

  get_lost(c, k) {
    // a wandering trail of footsteps that goes nowhere in particular
    const trail = [[6, 64], [14, 58], [10, 50], [18, 45], [28, 50], [26, 60], [36, 63], [44, 58]];
    for (let i = 0; i < trail.length - 1; i++) {
      const a = trail[i], b = trail[i + 1];
      for (let j = 0; j < 2; j++) { const t = j / 2; k.dot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.05); }
    }
    // the question mark
    const hook = [...arc(64, 22, 13, Math.PI * 1.05, Math.PI * 2.35, 20), [60, 40], [60, 47]];
    c.line(hook, { w: 7.5, colour: C.purple, amp: 0.3 });
    c.dot(60.3, 58.5, 4.2, C.purple);
    k.line(hook, { w: 1.8, alpha: 0.55, amp: 0.3 });
  },

  diamonds(c, k) {
    const gem = [[33, 18], [67, 18], [81, 30], [50, 66], [19, 30]];
    c.fill(gem, C.cyan);
    c.fill([[33, 18], [44, 30], [56, 30], [67, 18]], C.sky, { wash: 0.5, gap: 2 });
    k.loop(gem);
    k.line([[19, 30], [81, 30]], { w: 2.2 });
    k.line([[33, 18], [44, 30], [50, 66]], { w: 2 });
    k.line([[67, 18], [56, 30], [50, 66]], { w: 2 });
    k.line([[50, 18.5], [44, 30]], { w: 1.8 });
    k.line([[50, 18.5], [56, 30]], { w: 1.8 });
    for (const [x, y, s] of [[86, 12, 6], [12, 52, 5], [88, 50, 4]]) {
      k.line([[x - s, y], [x + s, y]], { w: 2 });
      k.line([[x, y - s], [x, y + s]], { w: 2 });
    }
  },

  mountain_top(c, k) {
    const back = [[52, 68], [76, 36], [99, 68]];
    c.fill(back, C.slate, { alpha: 0.55 });
    k.line([[60, 57.4], [76, 36], [99, 68]], { w: 2.2 });
    const peak = [[2, 68], [40, 27], [78, 68]];
    c.fill(peak, C.brown, { alpha: 0.7 });
    const snow = [[31.5, 36], [40, 27], [48.5, 36], [44.5, 39.5], [40.5, 35.5], [36, 39.5]];
    c.fill(snow, C.white, { wash: 0.95 });
    k.loop(peak);
    k.line(snow.slice(3).concat([[31.5, 36]]), { w: 2 });
    // someone standing on the very top, arms up
    k.loop(ellipse(40.5, 9.5, 3.4, 3.4, 14), { w: 2.3 });
    k.line([[40.5, 13], [40.5, 21]], { w: 2.5 });
    k.line([[40.5, 21], [37.5, 27.5]], { w: 2.4 });
    k.line([[40.5, 21], [43.5, 27.5]], { w: 2.4 });
    k.line([[40.5, 15.5], [34.5, 9]], { w: 2.4 });
    k.line([[40.5, 15.5], [46.5, 9]], { w: 2.4 });
    c.line([[47, 9], [48.5, 1.5]], { w: 2, colour: C.dark });
    c.fill([[48.5, 1.5], [57, 3.5], [48.2, 6.5]], C.red, { wash: 0.8, gap: 1.5 });
  },

  pretty_thing(c, k, r) {
    const colours = [C.red, C.orange, C.yellow, C.leaf, C.blue, C.purple];
    colours.forEach((col, i) => {
      const a = Math.PI * (1.08 + (i / 5) * 0.84), x = 50 + Math.cos(a) * 34, y = 60 + Math.sin(a) * 38;
      const s = 6.6, t = (r() - 0.5) * 0.35, ct = Math.cos(t), st = Math.sin(t);
      const sq = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([u, v]) => [x + u * ct - v * st, y + u * st + v * ct]);
      c.fill(sq, col, { gap: 2.1 });
      k.loop(sq, { w: 2.2 });
    });
    for (const [x, y, s] of [[50, 47, 4.6], [17, 15, 3.4], [84, 15, 3.4]]) {
      k.line([[x - s, y], [x + s, y]], { w: 1.8 });
      k.line([[x, y - s], [x, y + s]], { w: 1.8 });
    }
  },
};

// ---------------------------------------------------------------- the four creatures of the night
// Tiny drawings for the tallies of chapter 4, designed in a 40 x 40 unit box and read at 28 px: each is
// one bold shape you can name at a glance (arms held out; a skull over ribs; eight legs; a splat on stubs).
// Same two layers as the doodles. Anything that must stay dark or pale whatever the ink is doing (eyes,
// sockets) goes in the colour layer.
export const CREATURES = {
  // grey-green, slumped, a torn dark shirt, arms held out in front
  zombie(c, k) {
    const legs = [[10.5, 27], [15, 27], [15.5, 38], [10.5, 38]], leg2 = [[16.5, 27], [21, 27], [22, 38], [17, 38]];
    c.fill(legs, C.brown, { gap: 1.8 }); c.fill(leg2, C.brown, { gap: 1.8 });
    k.line([[10.5, 27.5], [10.5, 38], [15.5, 38]], { w: 2 }); k.line([[21, 27.5], [22, 38], [17, 38]], { w: 2 });
    const torso = [[9.5, 14.5], [21.5, 14], [22, 27.5], [18, 26], [15.5, 28.5], [12.5, 26], [9.5, 28]];
    c.fill(torso, C.shirt, { gap: 1.9, wash: 0.5 });
    k.loop(torso, { w: 2.2 });
    const far = [[20, 13.5], [34, 11.5], [34.5, 15.5], [20, 17.5]], near = [[19, 18], [37, 16.5], [37.5, 21], [19, 22.5]];
    c.fill(far, C.moss, { gap: 1.7, wash: 0.55 }); k.loop(far, { w: 1.9 });
    c.fill(near, C.moss, { gap: 1.7, wash: 0.6 }); k.loop(near, { w: 2.2 });
    const head = [[7, 3.5], [20.5, 1.5], [22, 13], [8.5, 15]];
    c.fill(head, C.moss, { gap: 1.8, wash: 0.6 });
    k.loop(head, { w: 2.3 });
    c.dot(12.2, 7.6, 1.5, C.dark); c.dot(17.6, 6.8, 1.5, C.dark);
    c.line([[12, 11.6], [18.4, 10.7]], { w: 1.6, colour: C.dark });
  },
  // bone white and thin: a skull with dark sockets, a ribcage you can see through, a bow
  skeleton(c, k) {
    const skull = [[11.5, 3.5], [14, 1.6], [22, 1.6], [24.5, 3.5], [24.8, 10], [22.5, 12], [22, 14.2], [14, 14.2], [13.5, 12], [11.2, 10]];
    c.fill(skull, C.bone, { wash: 0.96, alpha: 0.7, gap: 1.8 });
    k.loop(skull, { w: 2.2, amp: 0.3 });
    c.dot(15.4, 7.2, 1.9, C.dark); c.dot(20.6, 7.2, 1.9, C.dark);
    c.line([[15.5, 12], [20.5, 12]], { w: 1.2, colour: C.dark });
    k.line([[18, 14.5], [18, 28]], { w: 2.3 });
    for (const [y, hw] of [[17.6, 6], [21, 5.4], [24.4, 4.4]]) k.line([[18 - hw, y + 0.8], [18, y - 0.4], [18 + hw, y + 0.8]], { w: 2 });
    k.line([[14.5, 28.4], [21.5, 28.4]], { w: 2.2 });
    k.line([[15.2, 28.6], [14.2, 38]], { w: 2.2 }); k.line([[20.8, 28.6], [21.8, 38]], { w: 2.2 });
    k.line([[12.4, 17.4], [7.5, 25.5]], { w: 2 }); k.line([[23.6, 17.4], [30.4, 21.5]], { w: 2 });
    c.line(arc(26.5, 21.5, 10.5, -1.15, 1.15, 12), { w: 2.6, colour: C.brown });
    k.line([[30.8, 12], [30.8, 31]], { w: 1.2, alpha: 0.75 });
  },
  // low and wide: eight legs, a dark body, a cluster of small pale eyes
  spider(c, k) {
    for (const s of [-1, 1]) {
      const X = x => 20 + s * x;
      k.line([[X(7), 19], [X(13), 11.5], [X(17.5), 18.5]], { w: 2.1 });
      k.line([[X(8.5), 22], [X(15.5), 17.5], [X(19), 26]], { w: 2.1 });
      k.line([[X(8.5), 25], [X(15), 25], [X(17.5), 33.5]], { w: 2.1 });
      k.line([[X(6.5), 27.5], [X(10.5), 31.5], [X(11.5), 38]], { w: 2.1 });
    }
    const body = ellipse(20, 24, 9.6, 7.6, 22, 0.2);
    c.fill(body, C.dark, { wash: 0.85, gap: 1.7 });
    k.loop(body, { w: 2.1, amp: 0.3 });
    const head = ellipse(20, 15.6, 5.6, 4.6, 16, 0.4);
    c.fill(head, C.dark, { wash: 0.9, gap: 1.6 });
    k.loop(head, { w: 1.9, amp: 0.25 });
    for (const [x, y, rr] of [[17.6, 15.2, 1.15], [20, 14.2, 1.25], [22.4, 15.2, 1.15], [18.8, 17.4, 0.9], [21.2, 17.4, 0.9]]) c.dot(x, y, rr, C.bone);
  },
  // a walking ink blot: a dark, wobbling splat on four short legs, drops flying off it
  blot(c, k, r) {
    for (const x of [11.5, 17, 23, 28.5]) k.line([[x, 28], [x + (r() - 0.5), 37.5]], { w: 3 });
    const body = blob(20, 18.5, 12.2, 11, 0.13, r, 30);
    c.fill(body, C.blot, { wash: 0.92, gap: 1.6, alpha: 0.9 });
    k.loop(body, { w: 2.2, amp: 0.3 });
    c.dot(35.6, 7, 2, C.blot); c.dot(4.4, 9.5, 1.6, C.blot); c.dot(36.5, 29.5, 1.4, C.blot); c.dot(31.5, 3.2, 1, C.blot);
    c.line(arc(18.5, 17, 6.4, 3.5, 4.6, 6), { w: 1.8, colour: C.bone, alpha: 0.85 });
  },
};

// Draw one creature into the two layers. `place` maps units to CSS px: {x, y, scale}.
export function paintCreature(type, colourCtx, inkCtx, dpr, place) {
  const fn = CREATURES[type];
  if (!fn) return false;
  const seed = seedOf('creature:' + type);
  for (const g of [colourCtx, inkCtx]) g.setTransform(dpr * place.scale, 0, 0, dpr * place.scale, dpr * place.x, dpr * place.y);
  fn(pen(colourCtx, seed, { colour: '#000' }), pen(inkCtx, seed ^ 0x5bd1e995, { colour: '#000' }), seeded(seed ^ 0x2545f491));
  for (const g of [colourCtx, inkCtx]) g.setTransform(1, 0, 0, 1, 0, 0);
  return true;
}

// Draw one doodle into the two layers. `place` maps units to CSS px: {x, y, scale}.
export function paintDoodle(id, colourCtx, inkCtx, dpr, place) {
  const fn = DOODLES[id];
  if (!fn) return false;
  const seed = seedOf(id);
  for (const g of [colourCtx, inkCtx]) g.setTransform(dpr * place.scale, 0, 0, dpr * place.scale, dpr * place.x, dpr * place.y);
  const c = pen(colourCtx, seed, { colour: '#000' });
  const k = pen(inkCtx, seed ^ 0x5bd1e995, { colour: '#000' });
  fn(c, k, seeded(seed ^ 0x2545f491));
  for (const g of [colourCtx, inkCtx]) g.setTransform(1, 0, 0, 1, 0, 0);
  return true;
}

// A wobbly checkbox in ink, s units square with its top-left at (x, y) in CSS px.
export function paintBox(inkCtx, dpr, x, y, s, seed) {
  inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = seeded(seed), j = () => (r() - 0.5) * s * 0.09;
  const k = pen(inkCtx, seed, { w: 1.9, amp: 0.45 });
  k.loop([[x + j(), y + j()], [x + s + j(), y + j()], [x + s + j(), y + s + j()], [x + j(), y + s + j()]]);
  inkCtx.setTransform(1, 0, 0, 1, 0, 0);
}

// A crayon tick that overflows a box of side s (CSS px), its top-left at (x, y).
export function tickStroke(x, y, s, seed) {
  return crayonStroke([[x + s * 0.12, y + s * 0.5], [x + s * 0.42, y + s * 0.86], [x + s * 0.72, y + s * 0.28], [x + s * 1.12, y - s * 0.2]],
    { w: Math.max(2.6, s * 0.17), colour: TICK_COLOUR, alpha: 0.95, amp: 0.5, seed, step: 1 });
}
