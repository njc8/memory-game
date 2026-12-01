// Lane H: the haunt's two drawings, each made once on a canvas in the island's palette.
//   paintingsCanvas()   the printer's three small paintings side by side: a tree, the lake, a sheep
//   horizonCanvas()     the island's night horizon in thin lines (trees, the hill, a moon), for the far wall
// The paintings are in the manner of the painted page lane D lands on your screen (desktop-art.js
// paintIsland): a washed sky, wobbling ridges, a meadow of many short dabs, on a sheet with a bare margin.
// Nothing here has a face.

function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const PAINTING = { w: 256, h: 181, n: 3 };     // one painting's cell: an A4 sheet on its side
const MARGIN = 9;

const wob = (x, f, a, ph) => Math.sin(x * f + ph) * a + Math.sin(x * f * 2.3 + ph * 1.7) * a * 0.45;
function sky(g, R, w, h, low) {
  const gr = g.createLinearGradient(0, 0, 0, h * 0.66);
  gr.addColorStop(0, '#9cc4e4'); gr.addColorStop(0.6, '#cfe0ea'); gr.addColorStop(1, low);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let c = 0; c < 3; c++) {
    const cx = w * (0.16 + c * 0.3 + R() * 0.08), cy = h * (0.1 + R() * 0.14), cw = w * (0.07 + R() * 0.05);
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(cx + (R() - 0.5) * cw * 2, cy + (R() - 0.5) * cw * 0.3, cw * (0.4 + R() * 0.4), cw * 0.22, 0, 0, Math.PI * 2); g.fill(); }
  }
}
// everything below a wobbling line, filled
function ridge(g, w, h, y0, amp, f, ph, fill) {
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, y0 + wob(x, f, amp, ph));
  g.lineTo(w, h); g.closePath(); g.fillStyle = fill; g.fill();
}
function meadow(g, R, w, h, top, dabs = 520) {
  const mg = g.createLinearGradient(0, top, 0, h);
  mg.addColorStop(0, '#9ccb72'); mg.addColorStop(1, '#6a9f52');
  ridge(g, w, h, top, h * 0.02, 0.02, 2.2, mg);
  g.lineCap = 'round';
  for (let i = 0; i < dabs; i++) {
    const x = R() * w, y = top + R() * (h - top), l = 2 + R() * 6 * (y / h), tone = R();
    g.strokeStyle = tone < 0.4 ? 'rgba(86, 140, 70, 0.5)' : tone < 0.8 ? 'rgba(170, 210, 120, 0.45)' : 'rgba(60, 110, 60, 0.45)';
    g.lineWidth = 1 + R() * 1.1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke();
  }
}
function flowers(g, R, w, h, top, n) {
  const fl = ['#ee8f7e', '#f3c75a', '#f6f0e4', '#7f9be0'];
  for (let i = 0; i < n; i++) { const x = R() * w, y = top + R() * (h - top); g.fillStyle = fl[(R() * fl.length) | 0]; g.beginPath(); g.arc(x, y, 1.2 + R() * 1.8 * (y / h), 0, Math.PI * 2); g.fill(); }
}
// a tree standing at (x, y), th tall: a leaning trunk and a crown of overlapping dabs, light on top
function oak(g, R, w, x, y, th) {
  g.fillStyle = 'rgba(50, 80, 40, 0.22)';
  g.beginPath(); g.ellipse(x + th * 0.08, y + 2, th * 0.32, th * 0.045, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#6f4f37'; g.lineCap = 'round'; g.lineWidth = th * 0.075;
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - th * 0.02, y - th * 0.4, x + th * 0.012, y - th * 0.68); g.stroke();
  g.lineWidth = th * 0.03;
  g.beginPath(); g.moveTo(x, y - th * 0.42); g.quadraticCurveTo(x + th * 0.12, y - th * 0.52, x + th * 0.18, y - th * 0.66); g.stroke();
  for (const [col, k, dy] of [['#4c8a4a', 1, 0], ['#5f9a55', 0.86, -0.04], ['#78b065', 0.66, -0.09], ['#9ccc7a', 0.36, -0.14]]) {
    g.fillStyle = col;
    for (let i = 0; i < 24; i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * th * 0.3 * k;
      g.beginPath(); g.ellipse(x + Math.cos(a) * d * 1.15, y - th * 0.76 + th * dy + Math.sin(a) * d * 0.8, th * 0.12 * k + 2, th * 0.1 * k + 2, R(), 0, Math.PI * 2); g.fill();
    }
  }
}
// paper grain over the paint, a warm edge, then the sheet's bare margin
function finish(g, R, w, h) {
  for (let i = 0; i < 900; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255, 255, 255, 0.07)' : 'rgba(80, 60, 40, 0.05)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
  const rg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  rg.addColorStop(0, 'rgba(120, 80, 40, 0)'); rg.addColorStop(1, 'rgba(120, 80, 40, 0.2)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f4eee0';
  g.fillRect(0, 0, w, MARGIN); g.fillRect(0, h - MARGIN, w, MARGIN); g.fillRect(0, 0, MARGIN, h); g.fillRect(w - MARGIN, 0, MARGIN, h);
  g.strokeStyle = 'rgba(150, 132, 104, 0.45)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
}

function tree(g, R, w, h) {
  sky(g, R, w, h, '#e9e4c8');
  ridge(g, w, h, h * 0.56, h * 0.03, 0.02, 1.3, 'rgba(150, 178, 170, 0.8)');
  meadow(g, R, w, h, h * 0.64);
  oak(g, R, w, w * 0.5, h * 0.86, h * 0.66);
  flowers(g, R, w, h, h * 0.72, 26);
}
function lake(g, R, w, h) {
  sky(g, R, w, h, '#f7d9a6');
  const sx = w * 0.74, sy = h * 0.4;
  const rg = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.45);
  rg.addColorStop(0, 'rgba(255, 228, 160, 0.85)'); rg.addColorStop(0.35, 'rgba(255, 214, 140, 0.35)'); rg.addColorStop(1, 'rgba(255, 214, 140, 0)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255, 247, 222, 0.95)'; g.beginPath(); g.arc(sx, sy, h * 0.06, 0, Math.PI * 2); g.fill();
  ridge(g, w, h, h * 0.47, h * 0.04, 0.022, 1.3, 'rgba(150, 178, 170, 0.78)');
  ridge(g, w, h, h * 0.52, h * 0.03, 0.034, 4.1, 'rgba(128, 170, 120, 0.9)');
  g.fillStyle = '#86b8d6'; g.fillRect(0, h * 0.57, w, h * 0.25);
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) { const y = h * (0.58 + R() * 0.22), x = R() * w, l = 6 + R() * 26; g.strokeStyle = 'rgba(232, 244, 250, ' + (0.25 + R() * 0.35) + ')'; g.lineWidth = 1 + R() * 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke(); }
  for (let i = 0; i < 26; i++) { const y = h * (0.58 + i * 0.008), half = 4 + R() * 18; g.strokeStyle = 'rgba(255, 230, 170, ' + (0.55 - i * 0.016) + ')'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - half, y); g.lineTo(sx + half, y); g.stroke(); }
  meadow(g, R, w, h, h * 0.8, 260);
  oak(g, R, w, w * 0.16, h * 0.86, h * 0.34);
  flowers(g, R, w, h, h * 0.84, 14);
}
function sheep(g, R, w, h) {
  sky(g, R, w, h, '#e9e4c8');
  ridge(g, w, h, h * 0.5, h * 0.035, 0.02, 0.6, 'rgba(150, 178, 170, 0.8)');
  ridge(g, w, h, h * 0.55, h * 0.025, 0.03, 4.1, 'rgba(128, 170, 120, 0.9)');
  meadow(g, R, w, h, h * 0.6);
  oak(g, R, w, w * 0.84, h * 0.7, h * 0.3);
  // in the grass, seen from the side with its head turned away: wool in puffs, dark legs, a dark head
  const x = w * 0.46, y = h * 0.72, u = h * 0.1;
  g.fillStyle = 'rgba(50, 80, 40, 0.25)'; g.beginPath(); g.ellipse(x, y + u * 1.05, u * 1.9, u * 0.3, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#4a3f38'; g.lineWidth = u * 0.28; g.lineCap = 'round';
  for (const lx of [-0.8, -0.3, 0.4, 0.9]) { g.beginPath(); g.moveTo(x + lx * u, y + u * 0.3); g.lineTo(x + lx * u, y + u * 1.05); g.stroke(); }
  g.fillStyle = '#4a3f38'; g.beginPath(); g.ellipse(x + u * 1.5, y - u * 0.2, u * 0.46, u * 0.38, 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f6f1e6';
  for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(x + (R() - 0.5) * u * 2.3, y + (R() - 0.5) * u * 0.95, u * (0.45 + R() * 0.22), 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(200, 188, 168, 0.6)'; g.beginPath(); g.ellipse(x, y + u * 0.38, u * 1.25, u * 0.28, 0, 0, Math.PI); g.fill();
  flowers(g, R, w, h, h * 0.68, 30);
}

export function paintingsCanvas() {
  const { w, h, n } = PAINTING, c = document.createElement('canvas');
  c.width = w * n; c.height = h;
  const g = c.getContext('2d');
  [tree, lake, sheep].forEach((draw, k) => {
    const R = rng(77 + k * 31);
    g.save(); g.translate(k * w, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    draw(g, R, w, h); finish(g, R, w, h);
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
