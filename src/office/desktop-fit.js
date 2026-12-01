// Fitting the fake desktop onto the monitor. Lane D. Pure math, no DOM, so node can test it.
//
// The desktop is a flat DOM page of a fixed logical size (W x H). Each frame its four corners are placed on
// the monitor's four projected corners with one CSS matrix3d: a projective map (homography) from the page
// rectangle onto the screen quad, so the page sits in perspective on the 3D monitor while you look around.
// The same map, inverted, turns a mouse position on screen back into page coordinates (for dragging).
//
// A homography is kept as [a, b, c, d, e, f, g, h] for the 3x3 matrix [a b c; d e f; g h 1]:
//   x' = (a x + b y + c) / (g x + h y + 1),  y' = (d x + e y + f) / (g x + h y + 1).

// The monitor rectangle {x, y, z, w, h, normal} (centre, size and plane; lane O) -> its corners in world
// space, in page order: top left, top right, bottom right, bottom left, as seen by `eye` (the camera). The
// normal is turned to face the eye whichever way it was given, so the page always reads left to right from
// where you sit; any `corners` the rectangle carries are ignored (their order is not part of the contract).
export function monitorCorners(m, eye) {
  let n = norm(m.normal || { x: 0, y: 0, z: 1 });
  if (eye && (eye.x - m.x) * n.x + (eye.y - m.y) * n.y + (eye.z - m.z) * n.z < 0) n = { x: -n.x, y: -n.y, z: -n.z };
  // right = up x n (looking at the screen from in front, along -n); a screen facing straight up keeps +x.
  let r = cross({ x: 0, y: 1, z: 0 }, n);
  if (len(r) < 1e-6) r = { x: 1, y: 0, z: 0 };
  r = norm(r);
  const u = cross(n, r);
  const hw = m.w / 2, hh = m.h / 2;
  const at = (sx, sy) => ({ x: m.x + r.x * sx + u.x * sy, y: m.y + r.y * sx + u.y * sy, z: m.z + r.z * sx + u.z * sy });
  return [at(-hw, hh), at(hw, hh), at(hw, -hh), at(-hw, -hh)];
}

// A world point -> screen pixels {x, y, w, visible} through a camera's view and projection matrices (three.js
// Matrix4 elements, column-major), for a vw x vh viewport. The same as renderer.project, without reading the
// canvas size (that read forces a layout when the page has changed this frame). `w` is how far in front of
// the eye's own plane the point is, in world units (a perspective camera); it is not the distance to the eye.
export function projectPoint(view, proj, p, vw, vh) {
  const v = view, q = proj;
  const x = v[0] * p.x + v[4] * p.y + v[8] * p.z + v[12];
  const y = v[1] * p.x + v[5] * p.y + v[9] * p.z + v[13];
  const z = v[2] * p.x + v[6] * p.y + v[10] * p.z + v[14];
  const cx = q[0] * x + q[4] * y + q[8] * z + q[12];
  const cy = q[1] * x + q[5] * y + q[9] * z + q[13];
  const cz = q[2] * x + q[6] * y + q[10] * z + q[14];
  const cw = q[3] * x + q[7] * y + q[11] * z + q[15];
  if (!(cw > 1e-6)) return { x: 0, y: 0, w: cw, visible: false };
  const nz = cz / cw;
  return { x: (cx / cw * 0.5 + 0.5) * vw, y: (-cy / cw * 0.5 + 0.5) * vh, w: cw, visible: nz > -1 && nz < 1 };
}
// A corner this close to the plane of the eye is as good as behind it: its projection runs off toward
// infinity, and the page fitted to it is thousands of pixels wide (world units, metres in the office).
export const NEAR_EYE = 0.1;

// The page (0,0)-(W,H) onto the quad q = [tl, tr, br, bl] (screen points {x, y}). Heckbert's square-to-quad.
export function homography(W, H, q) {
  const [p0, p1, p2, p3] = q;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
    const det = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(det) < 1e-12) return null;
    g = (sx * dy2 - dx2 * sy) / det;
    h = (dx1 * sy - sx * dy1) / det;
  }
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x, c = p0.x;
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y, f = p0.y;
  // from the unit square to page pixels: divide the x terms by W and the y terms by H
  return [a / W, b / H, c, d / W, e / H, f, g / W, h / H];
}

export function apply(m, x, y) {
  const w = m[6] * x + m[7] * y + 1;
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
}

export function invert(m) {
  const [a, b, c, d, e, f, g, h] = m, i = 1;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const r = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ];
  const k = r[8];
  if (Math.abs(k) < 1e-12) return null;
  return [r[0] / k, r[1] / k, r[2] / k, r[3] / k, r[4] / k, r[5] / k, r[6] / k, r[7] / k];
}

// CSS wants the 4x4 matrix column by column, with the page's z left alone.
export function cssMatrix(m) {
  const v = [m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, 1];
  return 'matrix3d(' + v.map(x => (Math.abs(x) < 1e-12 ? 0 : +x.toPrecision(9))).join(',') + ')';
}

// A quad is worth drawing when it is convex, faces the viewer (clockwise on screen, y down) and is not tiny.
// Given the view it is drawn in ({w, h} in pixels, and the page's own `aspect`, width over height), it must
// also really be in view:
//   on screen     some of it inside the viewport;
//   not flung out no corner further than FLUNG viewports beyond an edge. With the head turned nearly square to
//                 the monitor's own plane, the far corners sit a few centimetres in front of the eye's plane
//                 and project many thousands of pixels away; a page fitted to that is drawn as smears, when
//                 it is drawn at all;
//   not edge-on   neither pair of opposite sides all but closed up.
// A page that fails any of these is hidden, whatever it was in the middle of showing.
export const FLUNG = 2.5, EDGE_ON = 0.12;
export function usable(q, view) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-6) return false;
    const s = Math.sign(z);
    if (sign && s !== sign) return false;
    sign = s;
  }
  if (!(sign > 0 && area(q) > 400)) return false;
  if (!view) return true;
  const { x0, y0, x1, y1 } = bounds(q);
  if (![x0, y0, x1, y1].every(Number.isFinite)) return false;
  if (x1 <= 0 || y1 <= 0 || x0 >= view.w || y0 >= view.h) return false;
  if (x0 < -FLUNG * view.w || x1 > (1 + FLUNG) * view.w || y0 < -FLUNG * view.h || y1 > (1 + FLUNG) * view.h) return false;
  const side = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const wide = (side(q[0], q[1]) + side(q[3], q[2])) / 2, tall = (side(q[0], q[3]) + side(q[1], q[2])) / 2;
  const squeeze = wide / tall / (view.aspect || 1.6);      // 1 seen square on
  return squeeze > EDGE_ON && squeeze < 1 / EDGE_ON;
}

// The box round a quad, in the same pixels: {x0, y0, x1, y1}.
export function bounds(q) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of q) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return { x0, y0, x1, y1 };
}

export function area(q) {
  let s = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

// ---------------------------------------------------------------- keeping a panel clear of the page
// The office controls panel (src/ui/hud.js) must never lie over the fitted page. It lives on the left of the
// view, half way down; when the page is there (you are standing beside the desk, or the window is small) it
// moves to the first of these spots that is clear.
export const PANEL_SPOTS = ['left', 'left-top', 'left-bottom', 'right', 'right-top', 'right-bottom'];
// Where a panel of `size` {w, h} sits in a `view` {w, h} at `spot`, `margin` pixels in from the edges.
export function spotBox(spot, size, view, margin = 14) {
  const [side, edge] = String(spot).split('-');
  const x0 = side === 'right' ? view.w - margin - size.w : margin;
  const y0 = edge === 'top' ? margin : edge === 'bottom' ? view.h - margin - size.h : (view.h - size.h) / 2;
  return { x0, y0, x1: x0 + size.w, y1: y0 + size.h };
}
export const overlaps = (a, b, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
// The spot for the panel given the box to `avoid` (null: nothing to avoid): home ('left') whenever home is
// clear, else where it already is if that is still clear, else the first clear spot; null when the page
// leaves no room at all (the panel yields). It takes a wider gap to come home than to stay away, so a page
// that hovers at the edge of the panel does not make it hop.
export function clearSpot(size, view, avoid, current = 'left', pad = 10) {
  if (!avoid) return 'left';
  const clear = (spot, gap) => !overlaps(spotBox(spot, size, view), avoid, gap);
  if (clear('left', current === 'left' ? pad : pad * 3)) return 'left';
  if (current && current !== 'left' && PANEL_SPOTS.includes(current) && clear(current, pad / 2)) return current;
  for (const spot of PANEL_SPOTS) if (spot !== 'left' && clear(spot, pad)) return spot;
  return null;
}

// The largest change of any corner between two quads, in screen pixels (to skip needless style writes).
export function moved(a, b) {
  if (!a || !b) return Infinity;
  let m = 0;
  for (let i = 0; i < 4; i++) m = Math.max(m, Math.abs(a[i].x - b[i].x), Math.abs(a[i].y - b[i].y));
  return m;
}

// A centred rectangle quad of the page's aspect, `frac` of the viewport wide at most (the fallback when there
// is no monitor to fit, and the "full" fit in the game layer when frac is 1 and stretch is set).
export function rectQuad(vw, vh, W, H, { frac = 0.72, stretch = false } = {}) {
  if (stretch) return [{ x: 0, y: 0 }, { x: vw, y: 0 }, { x: vw, y: vh }, { x: 0, y: vh }];
  const s = Math.min((vw * frac) / W, (vh * frac) / H);
  const w = W * s, h = H * s, x = (vw - w) / 2, y = (vh - h) / 2;
  return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}

const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = v => Math.hypot(v.x, v.y, v.z);
const norm = v => { const l = len(v) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
