// The pictures on the grey computer. Lane D.
//
// The desktop itself is drawn in thin grey line icons (currentColor, so CSS sets the grey), and its cursor is
// grey too. The only colour comes with Memory Game: the painted page that lands on the screen (paintIsland,
// drawn once), the little pixel picture the spreadsheet paints itself into (PIXEL_ART), the crayon Play
// button (paintPlay) and the flower the close button blooms into.
import { pen, grain, CRAYON } from '../ui/story-crayon.js';

const svg = (body, vb = '0 0 64 64') => '<svg viewBox="' + vb + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';

// ---------------------------------------------------------------- desktop icons (48 x 48 on the wallpaper)
export const ICON_SVG = {
  mail: svg('<rect x="9" y="16" width="46" height="32" rx="3"/><path d="M10 18 L32 35 L54 18"/>'),
  sheet: svg('<path d="M16 8 H40 L50 18 V56 H16 Z"/><path d="M40 8 V18 H50"/><path d="M22 28 H44 M22 36 H44 M22 44 H44 M30 24 V50 M38 24 V50"/>'),
  drive: svg('<rect x="8" y="22" width="48" height="22" rx="4"/><path d="M8 34 H56"/><circle cx="47" cy="39" r="1.6" fill="currentColor"/><path d="M16 22 L22 12 H42 L48 22"/>'),
  folder: svg('<path d="M8 18 H26 L30 23 H56 V50 H8 Z"/><path d="M8 28 H56"/>'),
  // the errands' machines, and the figure on the movement break
  printer: svg('<path d="M18 24 V9 H46 V24"/><rect x="8" y="24" width="48" height="22" rx="3"/><path d="M18 39 H46 V56 H18 Z"/><path d="M24 46 H40 M24 51 H35"/><circle cx="48" cy="31" r="1.6" fill="currentColor"/>'),
  shredder: svg('<path d="M21 15 V6 H43 V15"/><rect x="11" y="15" width="42" height="13" rx="3"/><path d="M18 21.5 H46"/><path d="M15 28 V57 H49 V28"/><path d="M22 28 V46 M28 28 V51 M34 28 V43 M40 28 V49"/>'),
  walk: svg('<circle cx="35" cy="11" r="5"/><path d="M33 19 L29 36 L20 53 M29 36 L39 45 L41 57 M32 23 L23 30 L20 39 M33 23 L42 31 L49 30"/>'),
};
// A mouse, for "mouse to look" on the movement break.
export const MOUSE_SVG = '<svg viewBox="0 0 24 34" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="18" height="30" rx="9"/><path d="M3 14 H21 M12 2 V14"/><path d="M12 6 V10" stroke-width="2.6"/></svg>';

// A document icon with a folded corner; `kind` only changes the little mark on its face.
export function fileSvg(kind) {
  const mark = kind === 'xlsx' ? '<path d="M22 32 H42 M22 39 H42 M22 46 H42 M30 28 V50"/>'
    : kind === 'jpg' ? '<circle cx="27" cy="33" r="3.5"/><path d="M20 49 L29 40 L35 45 L40 40 L46 49 Z"/>'
      : kind === 'pdf' ? '<path d="M22 34 H42 M22 40 H38"/><rect x="22" y="44" width="12" height="5" rx="1"/>'
        : '<path d="M22 31 H42 M22 37 H42 M22 43 H42 M22 49 H34"/>';
  return svg('<path d="M15 6 H39 L50 17 V58 H15 Z"/><path d="M39 6 V17 H50"/>' + mark);
}

// Window chrome glyphs: minimise, maximise, close.
export const CHROME_SVG = {
  min: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5 H9.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  max: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="2.5" width="7" height="7" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
  close: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3 L9 9 M9 3 L3 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
};

export const CHECK_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.3 L5 8.8 L9.8 3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The pointer that moves by itself: the plain arrow every computer has, in this computer's grey (the real
// cursor over the page is the same arrow: --dk-arrow in styles/office.css).
export const CURSOR_SVG = '<svg viewBox="0 0 16 22" aria-hidden="true"><path d="M1.5 1.5 L1.5 17.2 L5.6 13.4 L8.5 19.9 L11.3 18.7 L8.5 12.3 L14 12.3 Z" fill="#c3c6cb" stroke="#3b3e44" stroke-width="1.3" stroke-linejoin="round"/></svg>';

// The flower the close button becomes. Petals are separate paths so CSS can unfold them one by one.
export function flowerSvg() {
  const petals = [];
  const cols = ['#f2a3a0', '#f6b2a2', '#f2a3a0', '#f6b2a2', '#f2a3a0', '#f6b2a2'];
  for (let i = 0; i < 6; i++) {
    petals.push('<g transform="rotate(' + i * 60 + ')"><path class="dk-petal" style="--i:' + i + '" d="M0 -2 C5.5 -4 7.5 -12 0 -17 C-7.5 -12 -5.5 -4 0 -2 Z" fill="' + cols[i] + '" stroke="#7a4a44" stroke-width="1.1" stroke-linejoin="round"/></g>');
  }
  return '<svg class="dk-flower-svg" viewBox="-20 -20 40 40" aria-hidden="true">' +
    '<g class="dk-leaf"><path d="M2 8 C9 6 14 10 15 15 C9 16 4 13 2 8 Z" fill="#8cc26a" stroke="#4f6b3e" stroke-width="1.1" stroke-linejoin="round"/></g>' +
    '<g class="dk-petals">' + petals.join('') + '</g>' +
    '<circle class="dk-heart" r="4.6" fill="#ffd27a" stroke="#7a5a2e" stroke-width="1.1"/>' +
    '<path class="dk-heart" d="M-1.6 -1.2 C-0.8 -2 0.6 -2 1.4 -1.4" fill="none" stroke="#fff3cf" stroke-width="1" stroke-linecap="round"/>' +
    '</svg>';
}

// ---------------------------------------------------------------- captcha tiles (grey line drawings)
const grid = (x, y, w, h, cols, rows) => {
  let d = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.5"/>';
  for (let i = 1; i < cols; i++) d += '<path d="M' + (x + (w * i) / cols) + ' ' + y + ' V' + (y + h) + '"/>';
  for (let j = 1; j < rows; j++) d += '<path d="M' + x + ' ' + (y + (h * j) / rows) + ' H' + (x + w) + '"/>';
  return d;
};
export const TILE_SVG = {
  sheet: svg(grid(10, 14, 44, 36, 4, 5) + '<rect x="10" y="14" width="44" height="7.2" fill="currentColor" opacity="0.25" stroke="none"/>', '0 0 64 64'),
  laptop: svg('<rect x="13" y="14" width="38" height="25" rx="2"/><path d="M7 46 H57 L53 40 H11 Z"/>' + grid(17, 18, 30, 17, 3, 3).replace('rx="1.5"', 'rx="0" stroke-width="1.3"')),
  printout: svg('<path d="M18 8 H46 V56 H18 Z"/>' + grid(22, 14, 20, 26, 3, 5).replace('rx="1.5"', 'rx="0" stroke-width="1.3"') + '<path d="M22 47 H34"/>'),
  monitor: svg('<rect x="8" y="10" width="48" height="32" rx="2.5"/><path d="M26 42 L24 52 H40 L38 42 M20 52 H44"/>' + grid(13, 15, 38, 22, 4, 4).replace('rx="1.5"', 'rx="0" stroke-width="1.3"')),
  pie: svg('<circle cx="32" cy="33" r="19"/><path d="M32 33 V14 M32 33 L49 41"/><path d="M32 14 A19 19 0 0 1 49 41 L32 33 Z" fill="currentColor" opacity="0.22" stroke="none"/>'),
  bars: svg('<path d="M10 52 H54"/><rect x="15" y="34" width="7" height="18"/><rect x="28" y="22" width="7" height="30"/><rect x="41" y="28" width="7" height="24"/>'),
  mug: svg('<path d="M16 20 H42 V48 C42 52 39 54 35 54 H23 C19 54 16 52 16 48 Z"/><path d="M42 26 C52 26 52 42 42 42"/><path d="M24 8 C22 12 26 13 24 16 M32 8 C30 12 34 13 32 16"/>'),
  stapler: svg('<path d="M8 44 H56 V50 H8 Z"/><path d="M10 44 L14 32 C16 28 20 26 26 26 H52 C55 26 56 28 56 31 V38 H14"/><circle cx="16" cy="44" r="1.5" fill="currentColor"/>'),
  envelope: svg('<rect x="9" y="17" width="46" height="31" rx="2.5"/><path d="M10 19 L32 35 L54 19 M10 46 L26 31 M54 46 L38 31"/>'),
  chair: svg('<rect x="20" y="8" width="24" height="24" rx="5"/><path d="M16 34 H48 M32 34 V46 M20 52 L32 46 L44 52 M26 32 V34 M38 32 V34"/><circle cx="20" cy="54" r="2"/><circle cx="44" cy="54" r="2"/>'),
  sheep: svg('<path d="M17 36 C12 36 12 28 17 27 C17 21 24 19 27 23 C30 18 38 18 40 23 C45 21 50 25 48 30 C52 32 51 39 46 39 C45 43 38 44 35 41 C31 44 24 43 22 40 C19 41 16 39 17 36 Z"/><ellipse cx="51" cy="30" rx="5" ry="4.2" fill="currentColor" opacity="0.6"/><path d="M24 41 V50 M40 41 V50"/>'),
};

// ---------------------------------------------------------------- the spreadsheet's pixel picture
// Twelve columns by twelve rows, one letter per cell. The cells are wide (about 2:1), so the shapes are drawn
// for wide pixels: a round tree crown is five cells by four, a sheep is three cells by two.
export const PIXEL_ART = [
  'sssssssssoSo',
  'shhhssccsoSo',
  'ghhggsssssos',
  'gghgGsssssss',
  'GgggGsssssss',
  'sGgGssssssss',
  'mmtmmmmmmmmm',
  'bbtbbbwwwkbb',
  'lltlllWwWlll',
  'lltlllklklll',
  'LllflLllllfl',
  'dlLllldLllld',
];
const SKY_TOP = [167, 203, 230], SKY_LOW = [244, 220, 178];
export const PIXEL_COLOURS = {
  S: '#ffd27a', o: '#ffe6ae', c: '#fbfaf6',
  h: '#8cc46e', g: '#6fae5b', G: '#4f8f47', t: '#8a6444',
  w: '#f6f1e6', W: '#e0d7c6', k: '#4a3f38', m: '#9dbd8c', b: '#86b8d6',
  l: '#86bd63', L: '#a4d07a', d: '#6fa556', f: '#ee8f7e',
};
export function pixelColour(col, row) {
  const ch = PIXEL_ART[row] && PIXEL_ART[row][col];
  if (!ch) return '#cccccc';
  if (ch === 's') {
    const k = row / 5;
    const c = SKY_TOP.map((v, i) => Math.round(v + (SKY_LOW[i] - v) * k));
    return 'rgb(' + c.join(',') + ')';
  }
  return PIXEL_COLOURS[ch] || '#cccccc';
}

// ---------------------------------------------------------------- the painted island (the game window)
// Painted once onto a canvas: sky, a low sun, far hills, the lake, the meadow, a tree, a sheep, flowers.
// Soft wobbly edges and many short dabs stand in for brush strokes; the same seed gives the same picture.
export function paintIsland(canvas, w, h, dpr = 1.5, seed = 7) {
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const wob = (x, f, a, ph) => Math.sin(x * f + ph) * a + Math.sin(x * f * 2.3 + ph * 1.7) * a * 0.45;

  // sky
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#9cc4e4'); sky.addColorStop(0.55, '#cfe0ea'); sky.addColorStop(1, '#f7d9a6');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  // sun glow and disc
  const sx = w * 0.8, sy = h * 0.43;
  let rg = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.42);
  rg.addColorStop(0, 'rgba(255, 228, 160, 0.85)'); rg.addColorStop(0.35, 'rgba(255, 214, 140, 0.35)'); rg.addColorStop(1, 'rgba(255, 214, 140, 0)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255, 247, 222, 0.95)';
  g.beginPath(); g.arc(sx, sy, h * 0.052, 0, Math.PI * 2); g.fill();
  // clouds: soft clusters of ovals
  for (let c = 0; c < 4; c++) {
    const cx = w * (0.12 + c * 0.24 + r() * 0.06), cy = h * (0.1 + r() * 0.16), cw = w * (0.06 + r() * 0.05);
    g.fillStyle = 'rgba(255, 255, 255, 0.42)';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(cx + (r() - 0.5) * cw * 2, cy + (r() - 0.5) * cw * 0.3, cw * (0.4 + r() * 0.4), cw * 0.22, 0, 0, Math.PI * 2); g.fill(); }
  }
  // a ridge from y(x) down to the bottom, filled
  const ridge = (y0, amp, f, ph, fill) => {
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, y0 + wob(x, f, amp, ph));
    g.lineTo(w, h); g.closePath(); g.fillStyle = fill; g.fill();
  };
  ridge(h * 0.5, h * 0.035, 0.011, 1.3, 'rgba(150, 178, 170, 0.75)');
  ridge(h * 0.555, h * 0.03, 0.017, 4.1, 'rgba(128, 170, 120, 0.9)');
  // the lake, with light on it
  g.fillStyle = '#86b8d6'; g.fillRect(0, h * 0.6, w, h * 0.12);
  for (let i = 0; i < 60; i++) {
    const y = h * (0.61 + r() * 0.1), x = r() * w, l = 10 + r() * 40;
    g.strokeStyle = 'rgba(232, 244, 250, ' + (0.25 + r() * 0.35) + ')'; g.lineWidth = 1 + r() * 1.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke();
  }
  // sun path on the water
  for (let i = 0; i < 26; i++) {
    const y = h * (0.61 + i * 0.004), half = 6 + r() * 24;
    g.strokeStyle = 'rgba(255, 230, 170, ' + (0.5 - i * 0.015) + ')'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(sx - half, y); g.lineTo(sx + half, y); g.stroke();
  }
  // the meadow
  const mg = g.createLinearGradient(0, h * 0.68, 0, h);
  mg.addColorStop(0, '#9ccb72'); mg.addColorStop(1, '#6a9f52');
  ridge(h * 0.7, h * 0.022, 0.009, 2.2, mg);
  for (let i = 0; i < 900; i++) {
    const x = r() * w, y = h * (0.7 + r() * 0.3), l = 3 + r() * 7 * (y / h);
    const tone = r();
    g.strokeStyle = tone < 0.4 ? 'rgba(86, 140, 70, 0.5)' : tone < 0.8 ? 'rgba(170, 210, 120, 0.45)' : 'rgba(60, 110, 60, 0.45)';
    g.lineWidth = 1 + r() * 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - l); g.stroke();
  }
  // the tree
  const tx = w * 0.23, ty = h * 0.77, th = h * 0.26;
  g.strokeStyle = '#6f4f37'; g.lineWidth = w * 0.014; g.lineCap = 'round';
  g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx - w * 0.004, ty - th * 0.5, tx + w * 0.003, ty - th * 0.78); g.stroke();
  g.lineWidth = w * 0.006;
  g.beginPath(); g.moveTo(tx, ty - th * 0.5); g.quadraticCurveTo(tx + w * 0.03, ty - th * 0.62, tx + w * 0.045, ty - th * 0.78); g.stroke();
  const crown = [['#4c8a4a', 1, 0], ['#5f9a55', 0.86, -0.03], ['#78b065', 0.66, -0.07], ['#9ccc7a', 0.36, -0.11]];
  for (const [col, k, dy] of crown) {
    g.fillStyle = col;
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * w * 0.075 * k;
      g.beginPath(); g.ellipse(tx + Math.cos(a) * d * 1.15, ty - th * 0.86 + h * dy + Math.sin(a) * d * 0.8, w * 0.03 * k + 3, w * 0.026 * k + 3, r(), 0, Math.PI * 2); g.fill();
    }
  }
  // the tree's shadow and a sheep in the grass
  g.fillStyle = 'rgba(50, 80, 40, 0.22)';
  g.beginPath(); g.ellipse(tx + w * 0.02, ty + 2, w * 0.07, h * 0.012, 0, 0, Math.PI * 2); g.fill();
  const shx = w * 0.62, shy = h * 0.83, su = w * 0.022;
  g.fillStyle = 'rgba(50, 80, 40, 0.25)';
  g.beginPath(); g.ellipse(shx, shy + su * 1.05, su * 1.8, su * 0.3, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#4a3f38'; g.lineWidth = su * 0.28; g.lineCap = 'round';
  for (const lx of [-0.8, -0.3, 0.4, 0.9]) { g.beginPath(); g.moveTo(shx + lx * su, shy + su * 0.3); g.lineTo(shx + lx * su, shy + su * 1.05); g.stroke(); }
  g.fillStyle = '#f6f1e6';
  for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(shx + (r() - 0.5) * su * 2.2, shy + (r() - 0.5) * su * 0.9, su * (0.45 + r() * 0.2), 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(200, 188, 168, 0.6)';
  g.beginPath(); g.ellipse(shx, shy + su * 0.35, su * 1.2, su * 0.28, 0, 0, Math.PI); g.fill();
  g.fillStyle = '#4a3f38';
  g.beginPath(); g.ellipse(shx + su * 1.45, shy - su * 0.15, su * 0.45, su * 0.38, 0.3, 0, Math.PI * 2); g.fill();
  // flowers
  const fl = ['#ee8f7e', '#f3c75a', '#f6f0e4', '#e9a1c0'];
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = h * (0.74 + r() * 0.25);
    g.fillStyle = fl[(r() * fl.length) | 0];
    g.beginPath(); g.arc(x, y, 1.4 + r() * 1.8 * (y / h), 0, Math.PI * 2); g.fill();
  }
  // paper grain and a warm vignette, so it reads as paint on paper
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255, 255, 255, 0.07)' : 'rgba(80, 60, 40, 0.05)';
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
  rg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  rg.addColorStop(0, 'rgba(120, 80, 40, 0)'); rg.addColorStop(1, 'rgba(120, 80, 40, 0.22)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
  return canvas;
}

// ---------------------------------------------------------------- the crayon Play button
// A wobbly box scribbled full of yellow, a second colour pressed lightly across it, and a dark wax outline
// that does not quite close. The word on it is type (styles/office.css); this is only the box.
export function paintPlay(canvas, w, h, dpr = 2, seed = 41) {
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const m = 7, x0 = m, y0 = m + 1, x1 = w - m, y1 = h - m, r = Math.min(15, (y1 - y0) / 2.6);
  const box = [];
  const corner = (cx, cy, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + (i / 5) * Math.PI / 2; box.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  corner(x1 - r, y0 + r, -Math.PI / 2); corner(x1 - r, y1 - r, 0); corner(x0 + r, y1 - r, Math.PI / 2); corner(x0 + r, y0 + r, Math.PI);
  const c = pen(g, seed, { w: 3.2 });
  c.fill(box, CRAYON.yellow, { gap: 3.4, w: 4.6, alpha: 0.92, wash: 0.6, angle: -0.5 });
  c.fill(box, CRAYON.orange, { gap: 10, w: 2.8, alpha: 0.32, wash: 0, angle: 0.4 });
  c.loop(box, { colour: CRAYON.dark, w: 3, amp: 1.1, alpha: 0.9 });
  grain(g, dpr, 0.42);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

// A painted underline under the window's title: one warm stroke, as an SVG path.
export const TITLE_STROKE_SVG = '<svg viewBox="0 0 220 16" preserveAspectRatio="none" aria-hidden="true"><path d="M5 10 C48 6 92 11 136 8 C166 6 196 9 215 7" fill="none" stroke="#e8965a" stroke-width="5" stroke-linecap="round" opacity="0.9"/><path d="M14 12 C60 9 120 13 206 9" fill="none" stroke="#f3c75a" stroke-width="2.4" stroke-linecap="round" opacity="0.8"/></svg>';
