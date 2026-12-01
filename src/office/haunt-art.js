// Lane H: the haunt's two drawings, each made once on a canvas in the island's palette.
//   paintingsCanvas()   the printer's three small paintings side by side: a tree, the lake, a sheep
//   horizonCanvas()     the island's night horizon in thin lines (trees, the hill, a moon), for the far wall
// Loose watercolour: washes laid as soft blobs that overlap and pool a little darker at their edges, on
// warm paper. Nothing here has a face.

function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';

export const PAINTING = { w: 208, h: 147, n: 3 };     // one painting's cell: an A4 sheet on its side

// A wash: a soft-edged blob of one pigment, a little stronger in a ring near its edge (where paint pools).
function blob(g, x, y, r, hex, a = 0.5) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(hex, a * 0.85)); gr.addColorStop(0.7, rgba(hex, a)); gr.addColorStop(0.9, rgba(hex, a * 0.55)); gr.addColorStop(1, rgba(hex, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
}
function washBand(g, R, x0, x1, y, h, hex, a, n = 14) {
  for (let k = 0; k < n; k++) blob(g, x0 + (x1 - x0) * (k + R() * 0.8) / n, y + (R() - 0.5) * h * 0.5, h * (0.7 + R() * 0.6), hex, a);
}
function paper(g, R, w, h) {
  g.fillStyle = '#f7f1e3'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 9; k++) blob(g, R() * w, R() * h, 30 + R() * 50, '#e9dcc0', 0.1);
  for (let k = 0; k < 260; k++) { g.fillStyle = rgba('#8a6f4f', R() * 0.06); g.fillRect(R() * w, R() * h, 1, 1); }
  g.strokeStyle = rgba('#b9a888', 0.5); g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
}

function tree(g, R, w, h) {
  washBand(g, R, 0, w, h * 0.22, h * 0.2, '#a9cfe4', 0.3, 9);                    // sky
  washBand(g, R, 6, w - 6, h * 0.86, h * 0.13, '#8fbf6a', 0.6, 12);              // meadow
  g.fillStyle = rgba('#8c6a4c', 0.85);
  g.beginPath(); g.moveTo(w * 0.47, h * 0.86); g.lineTo(w * 0.485, h * 0.5); g.lineTo(w * 0.53, h * 0.5); g.lineTo(w * 0.545, h * 0.86); g.closePath(); g.fill();
  blob(g, w * 0.51, h * 0.68, 10, '#6b4f3a', 0.3);
  for (const [x, y, r, c] of [[0.5, 0.36, 34, '#5f9a55'], [0.39, 0.42, 24, '#5f9a55'], [0.62, 0.41, 26, '#5f9a55'], [0.46, 0.27, 24, '#7fb36a'], [0.57, 0.28, 22, '#7fb36a'], [0.5, 0.2, 18, '#9cc46c'], [0.36, 0.34, 14, '#9cc46c'], [0.66, 0.33, 14, '#7fb36a']]) blob(g, w * x + (R() - 0.5) * 4, h * y + (R() - 0.5) * 4, r, c, 0.62);
  for (let k = 0; k < 5; k++) blob(g, w * (0.2 + R() * 0.6), h * (0.84 + R() * 0.08), 3, k % 2 ? '#e4675a' : '#f6d55c', 0.9);
}
function lake(g, R, w, h) {
  washBand(g, R, 0, w, h * 0.2, h * 0.22, '#a9cfe4', 0.36, 9);
  blob(g, w * 0.74, h * 0.24, 13, '#f6d55c', 0.9); blob(g, w * 0.74, h * 0.24, 26, '#f6d55c', 0.22);
  // the far hill and its trees
  g.fillStyle = rgba('#86ad60', 0.7);
  g.beginPath(); g.moveTo(0, h * 0.52); g.quadraticCurveTo(w * 0.3, h * 0.26, w * 0.62, h * 0.5); g.quadraticCurveTo(w * 0.82, h * 0.44, w, h * 0.5); g.lineTo(w, h * 0.56); g.lineTo(0, h * 0.56); g.closePath(); g.fill();
  for (const x of [0.12, 0.2, 0.44, 0.86]) blob(g, w * x, h * (0.44 - (x > 0.15 && x < 0.5 ? 0.06 : 0)), 8, '#4f7d5a', 0.75);
  washBand(g, R, 4, w - 4, h * 0.68, h * 0.16, '#6aa7c4', 0.62, 12);
  washBand(g, R, 10, w - 10, h * 0.74, h * 0.07, '#6f8fd6', 0.3, 8);
  g.strokeStyle = rgba('#f7f1e3', 0.7); g.lineWidth = 1.6; g.lineCap = 'round';
  for (let k = 0; k < 7; k++) { const x = w * (0.12 + R() * 0.7), y = h * (0.62 + R() * 0.16), l = 10 + R() * 22; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke(); }
  washBand(g, R, 0, w, h * 0.93, h * 0.1, '#8fbf6a', 0.6, 10);
}
function sheep(g, R, w, h) {
  washBand(g, R, 0, w, h * 0.2, h * 0.2, '#a9cfe4', 0.26, 8);
  washBand(g, R, 4, w - 4, h * 0.84, h * 0.16, '#8fbf6a', 0.62, 12);
  // seen from the side, looking away over the meadow: legs, a wool body, the back of a head
  g.fillStyle = rgba('#d8c2aa', 0.95);
  for (const x of [0.37, 0.44, 0.58, 0.65]) g.fillRect(w * x, h * 0.62, w * 0.035, h * 0.2);
  g.fillStyle = rgba('#6b5a4c', 0.9);
  for (const x of [0.37, 0.44, 0.58, 0.65]) g.fillRect(w * x, h * 0.79, w * 0.035, h * 0.035);
  for (const [x, y, r] of [[0.42, 0.5, 21], [0.52, 0.47, 23], [0.62, 0.5, 20], [0.47, 0.57, 19], [0.58, 0.57, 19], [0.36, 0.53, 13], [0.68, 0.54, 12]]) { blob(g, w * x, h * y, r + 2, '#b9a48c', 0.3); blob(g, w * x, h * y, r, '#ffffff', 0.95); }
  g.fillStyle = rgba('#e6cdb4', 1); g.fillRect(w * 0.255, h * 0.4, w * 0.1, h * 0.15);
  blob(g, w * 0.3, h * 0.39, 9, '#ffffff', 0.95);
  g.fillStyle = rgba('#dcc0a6', 1); g.fillRect(w * 0.235, h * 0.43, w * 0.03, h * 0.035);
  g.strokeStyle = rgba('#6b5a4c', 0.4); g.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) { const x = w * (0.38 + R() * 0.28), y = h * (0.44 + R() * 0.16); g.beginPath(); g.arc(x, y, 4 + R() * 3, R() * 6, R() * 6 + 3.6); g.stroke(); }
  for (let k = 0; k < 4; k++) blob(g, w * (0.1 + R() * 0.8), h * (0.86 + R() * 0.07), 3, k % 2 ? '#7f9be0' : '#f6d55c', 0.9);
}

export function paintingsCanvas() {
  const { w, h, n } = PAINTING, c = document.createElement('canvas');
  c.width = w * n; c.height = h;
  const g = c.getContext('2d');
  [tree, lake, sheep].forEach((draw, k) => {
    const R = rng(77 + k * 31);
    g.save(); g.translate(k * w, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    paper(g, R, w, h); draw(g, R, w, h);
    g.restore();
  });
  return c;
}

// The night horizon as line and light only (the wall's shader colours it), on black: green carries the thin
// lines, red the soft light of the moon. Left to right is along the wall.
export function horizonCanvas() {
  const w = 1280, h = 256, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), R = rng(404);
  g.fillStyle = '#000000'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  const base = h * 0.66;
  // the ground line: flat meadow, one long hill, a dip where the lake lies
  const ground = x => { const u = x / w; return base - 46 * Math.exp(-Math.pow((u - 0.3) / 0.13, 2)) - 12 * Math.exp(-Math.pow((u - 0.86) / 0.07, 2)) + 3 * Math.sin(u * 37) + 2 * Math.sin(u * 91); };
  const moon = { x: w * 0.62, y: h * 0.25, r: 19 };
  const gr = g.createRadialGradient(moon.x, moon.y, 0, moon.x, moon.y, 120);
  gr.addColorStop(0, 'rgba(255,0,0,0.6)'); gr.addColorStop(0.155, 'rgba(255,0,0,0.55)'); gr.addColorStop(0.2, 'rgba(255,0,0,0.17)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#00ff00'; g.fillStyle = '#00ff00'; g.lineWidth = 1.7; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = pts => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  { const pts = []; for (let x = 0; x <= w; x += 6) pts.push([x, ground(x)]); line(pts); }
  g.beginPath(); g.arc(moon.x, moon.y, moon.r, 0, 6.2832); g.stroke();
  // trees along it: pines (a spine with strokes each side) and round ones (a loose ring on a trunk)
  for (let x = 30; x < w - 20; x += 26 + R() * 70) {
    const u = x / w;
    if (u > 0.78 && u < 0.94) continue;                              // the lake: no trees, a few ripples below
    const y = ground(x), tall = 34 + R() * 44;
    if (R() < 0.55) {
      line([[x, y], [x, y - tall]]);
      for (let k = 1; k <= 5; k++) { const yy = y - tall * (0.18 + 0.16 * k), wd = (6 - k) * (3 + R() * 1.4); line([[x - wd, yy + 6], [x, yy - 3], [x + wd, yy + 6]]); }
    } else {
      const r = 13 + R() * 11, cy = y - tall * 0.55 - r * 0.4;
      line([[x, y], [x + (R() - 0.5) * 3, cy + r * 0.7]]);
      const pts = []; for (let a = 0; a <= 6.4; a += 0.42) pts.push([x + Math.cos(a) * r * (0.88 + R() * 0.24), cy + Math.sin(a) * r * (0.8 + R() * 0.24)]);
      line(pts);
    }
  }
  for (let k = 0; k < 6; k++) { const x = w * (0.8 + R() * 0.12), y = base + 12 + k * 7; line([[x, y], [x + 14 + R() * 30, y]]); }
  // grass ticks under the line, and stars
  for (let k = 0; k < 70; k++) { const x = R() * w, y = ground(x) + 4 + R() * 30; line([[x, y], [x + (R() - 0.5) * 3, y - 4 - R() * 5]]); }
  for (let k = 0; k < 46; k++) { const x = R() * w, y = R() * h * 0.42; if (Math.hypot(x - moon.x, y - moon.y) < 40) continue; g.beginPath(); g.arc(x, y, 0.9 + R() * 0.8, 0, 6.2832); g.fill(); }
  return c;
}
