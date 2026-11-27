// Hand-drawn pieces of the HUD: SVG markup strings and the painted damage wash. Lane U.
// Ink and paper come from CSS (currentColor, var(--ink), var(--paper)) so everything follows the
// time of day; only the fixed accents (--hurt, --glow) are colours of their own.

// The prototype's crosshair: two slightly crooked pencil strokes.
export const CROSS_SVG =
  '<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M11.2 4.2 L10.8 17.6 M4.3 11.3 L17.7 10.7" fill="none" ' +
  'stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

// One heart with its four layers; CSS shows the right ones from data-state (full | half | empty).
const HEART = 'M12 20.4 C9.4 18.3 2.5 13.5 2.3 8.2 C2.1 4.7 4.6 2.5 7.4 2.6 C9.5 2.7 11.2 4.1 12.1 6.1 C13 4.1 14.8 2.4 17.1 2.6 C19.9 2.8 22 5 21.7 8.4 C21.3 13.6 14.6 18.4 12 20.4 Z';
const HEART_LEFT = 'M12 20.4 C9.4 18.3 2.5 13.5 2.3 8.2 C2.1 4.7 4.6 2.5 7.4 2.6 C9.5 2.7 11.2 4.1 12.1 6.1 L12 20.4 Z';
export const HEART_SVG =
  '<svg viewBox="0 0 24 23" aria-hidden="true">' +
  '<path class="h-empty" d="' + HEART + '"/>' +
  '<path class="h-full" d="' + HEART + '"/>' +
  '<path class="h-half" d="' + HEART_LEFT + '"/>' +
  '<path class="h-shine" d="M6.2 6.3 C5.1 7 4.7 8.3 5.1 9.6"/>' +
  '<path class="h-line" d="' + HEART + '"/>' +
  '</svg>';

// The time dial: a pencil arc over a wobbly horizon; the sun or moon glyph travels along it.
export const DIAL_W = 92, DIAL_H = 50, DIAL_R = 36, DIAL_CX = 46, DIAL_CY = 44;
export const DIAL_SVG =
  '<svg viewBox="0 0 ' + DIAL_W + ' ' + DIAL_H + '" aria-hidden="true">' +
  '<path class="d-arc" d="M10 44 C10.6 24.5 27 8.4 46.2 8 C65.6 8.2 81.6 24.2 82 44"/>' +
  '<path class="d-ground" d="M3 44.4 C20 43.6 33 44.9 47 44.1 C61 43.4 74 44.6 89 43.8"/>' +
  '<g class="d-body">' +
  '<g class="d-sun"><path class="d-rays" d="M0 -10.5 V-8 M0 8 V10.5 M-10.5 0 H-8 M8 0 H10.5 M-7.4 -7.4 L-5.7 -5.7 M5.7 5.7 L7.4 7.4 M-7.4 7.4 L-5.7 5.7 M5.7 -5.7 L7.4 -7.4"/>' +
  '<circle class="d-disc" r="5.6"/></g>' +
  '<g class="d-moon"><path class="d-crescent" d="M2.6 -6.2 C-3.4 -6.6 -7.2 -1.6 -5.8 3.2 C-4.6 7 0.6 8.4 4.4 5.6 C0.4 5.2 -2.4 2.2 -1.8 -1.6 C-1.4 -4 0.4 -5.6 2.6 -6.2 Z"/></g>' +
  '</g></svg>';

// A small drawn lantern for the title card.
export const LANTERN_SVG =
  '<svg viewBox="0 0 40 56" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M16.6 7 C16.4 2.8 23.4 2.6 23.3 7.1"/>' +
  '<path class="l-metal" d="M12.6 13.1 L15.3 7.3 L24.8 7.1 L27.5 13.2 Z"/>' +
  '<path class="l-glass" d="M13.1 13.5 C12.4 22 12.3 33 13.3 42.3 L26.8 42.1 C27.7 33 27.6 22 26.9 13.3 Z"/>' +
  '<path class="l-flame" d="M20 36.4 C17.4 33.2 18 29.4 20.3 26.4 C22 29.4 22.8 32.8 20 36.4 Z"/>' +
  '<path d="M13.2 18.6 L26.9 18.4"/>' +
  '<path class="l-metal" d="M11.3 42.5 L28.7 42.3 L27.6 47.2 L12.5 47.3 Z"/>' +
  '</g></svg>';

// Paint the red-ink wash for the screen edges into `canvas` at a quarter of the screen size (the
// browser scales it up, which keeps it soft). Deterministic, so a resize does not make it jump.
export function paintWash(canvas, w, h, color = '#c4574a') {
  const s = 0.25, cw = Math.max(8, Math.ceil(w * s)), ch = Math.max(8, Math.ceil(h * s));
  canvas.width = cw; canvas.height = ch;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, cw, ch);
  const [r, gg, b] = hexRgb(color);
  const rgba = a => 'rgba(' + r + ',' + gg + ',' + b + ',' + a + ')';
  const grad = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.32, cw / 2, ch / 2, Math.hypot(cw, ch) * 0.55);
  grad.addColorStop(0, rgba(0));
  grad.addColorStop(0.55, rgba(0.18));
  grad.addColorStop(1, rgba(0.72));
  g.fillStyle = grad;
  g.fillRect(0, 0, cw, ch);
  // Watercolour blooms along the edges: soft blots, a few darker pooled rims.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const per = 2 * (cw + ch);
  for (let i = 0; i < 70; i++) {
    let d = rnd() * per, x, y;
    if (d < cw) { x = d; y = 0; } else if ((d -= cw) < ch) { x = cw; y = d; } else if ((d -= ch) < cw) { x = cw - d; y = ch; } else { x = 0; y = ch - (d - cw); }
    const rad = (0.05 + rnd() * 0.12) * Math.min(cw, ch);
    const blot = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
    const a = 0.1 + rnd() * 0.22;
    blot.addColorStop(0, rgba(a));
    blot.addColorStop(0.75, rgba(a * 0.75));
    blot.addColorStop(1, rgba(0));
    g.fillStyle = blot;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
}

function hexRgb(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return [196, 87, 74];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
