// The crayon trail (docs/STORY.md "Help that is always there"): wherever the story walks you somewhere (the
// tree in chapter 1, the old chest in chapter 3, back to your house in the night, the way to the mine's
// doorway in chapter 5), a hand-drawn crayon line lies on the ground along the walk: dashes, with a small
// arrowhead every few blocks pointing the way, in the same red crayon as the ring, over a pale paper edge so
// it reads on grass that is already in colour, on dirt, in a cave and at night.
//
// The director (src/story/story.js) leaves the walk in game.story.state.trail: null, or
//   {id, cells, end}  cells: the walk, feet cells [{x, y, z}] in order (the route the painted path follows);
//                     end: the last index the line goes to; id: changes whenever the walk does.
// The line shows the next TRAIL.ahead metres of it from where you are and follows you as you go; behind you
// it is gone. It lies on the floor of each cell, climbs the face of a step, and is depth-tested like any
// block, so a wall or a hill in front of it hides it (it never draws through them, and never floats).
//
// The first half of this file is pure (the line, the dashes, the arrowheads, where you are along it) and
// tested in node (tests/trail-line.test.js). createTrail() takes three.js from story-ui rather than
// importing it, so the file loads in node.
//
// Cost: the mesh is built once per walk (well under a millisecond for a hundred blocks of it, a few
// thousand vertices, one draw call). Per frame: where you are along the line (a look at the few segments
// near where you were last frame), one uniform written, and the three points the edge arrow looks at.

export const TRAIL = {
  lift: 0.035,          // metres above the floor it lies on
  ahead: 20,            // metres of trail shown ahead of you ...
  behind: 0.4,          // ... and this much behind
  fadeIn: 1.4,          // the near end fades in over this many metres
  fadeOut: 5,           // the far end fades out over this many
  period: 1,            // a dash every metre ...
  dash: 0.6,            // ... this long
  arrowEvery: 4,        // every fourth one is an arrowhead instead
  head: 0.42,           // an arrowhead is this long ...
  spread: 0.3,          // ... and its arms reach this far out to each side
  width: 0.18,          // the crayon's width
  halo: 0.4,            // the pale paper under it
  wobble: 0.055,        // the hand's wobble either side of the walk
  skew: 0.09,           // each dash is laid a little askew: its ends this far apart either side, at most
  riser: 0.03,          // a climb is drawn this far out from the face of its step
  look: [2.5, 5, 7.5],  // the edge arrow looks at the line this many metres ahead of you (and aims at the middle one)
};

// ---------------------------------------------------------------- pure: the line along a walk
// trailLine(cells, end) -> {pts: [{x, y, z, s, px, pz, rise, gap}], length}
// One point on the floor of each cell's middle, and where the walk steps up or down, two more on the face
// of the step (a vertical climb). s: metres along the line from its start. px, pz: the horizontal unit
// across the walk there (the way the crayon's width lies). rise: the point is on a climb. gap: the walk
// does not run on from the point before to this one (cells more than a step apart: a stretch no body
// could walk was left out), so nothing is drawn between them.
export function trailLine(cells, end = Infinity) {
  const pts = [];
  if (!Array.isArray(cells) || !cells.length) return { pts, length: 0 };
  const last = Math.min(cells.length - 1, Number.isFinite(end) ? Math.max(0, end | 0) : cells.length - 1);
  const L = TRAIL.lift;
  const dirOf = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };
  for (let i = 0; i <= last; i++) {
    const c = cells[i];
    const p = i > 0 ? cells[i - 1] : null;
    const gap = !!p && (Math.max(Math.abs(c.x - p.x), Math.abs(c.z - p.z)) > 1 || Math.abs(c.y - p.y) > 3);
    if (p && !gap) {
      if (c.y !== p.y) {
        const [dx, dz] = dirOf(p, c);
        // the climb stands on the face between the two cells: just in front of the step going up (the block
        // under c), just past the edge going down (the block under p)
        const k = c.y > p.y ? -TRAIL.riser : TRAIL.riser;
        const mx = (p.x + c.x) / 2 + 0.5 + dx * k, mz = (p.z + c.z) / 2 + 0.5 + dz * k;
        pts.push({ x: mx, y: p.y + L, z: mz, s: 0, px: -dz, pz: dx, rise: true });
        pts.push({ x: mx, y: c.y + L, z: mz, s: 0, px: -dz, pz: dx, rise: true });
      }
    }
    // across the walk: the mean of the way in and the way out
    const a = cells[Math.max(0, i - 1)], b = cells[Math.min(last, i + 1)];
    let [dx, dz] = i === 0 ? dirOf(c, b) : i === last ? dirOf(a, c) : (() => { const u = dirOf(a, c), v = dirOf(c, b); return [u[0] + v[0], u[1] + v[1]]; })();
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) { const u = dirOf(a, c); dx = u[0]; dz = u[1]; } else { dx /= d; dz /= d; }
    if (!Number.isFinite(dx) || (dx === 0 && dz === 0)) { dx = 1; dz = 0; }
    pts.push({ x: c.x + 0.5, y: c.y + L, z: c.z + 0.5, s: 0, px: -dz, pz: dx, rise: false, gap });
  }
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    s += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    b.s = s;
  }
  return { pts, length: s };
}

// The point at s metres along the line: {x, y, z, px, pz, i} (i: the segment it lies on), clamped to the line.
export function pointAt(line, s, hint = 0) {
  const P = line.pts;
  if (!P.length) return null;
  if (s <= 0 || P.length === 1) return { x: P[0].x, y: P[0].y, z: P[0].z, px: P[0].px, pz: P[0].pz, i: 0 };
  if (s >= line.length) { const q = P[P.length - 1]; return { x: q.x, y: q.y, z: q.z, px: q.px, pz: q.pz, i: P.length - 2 }; }
  let i = Math.max(0, Math.min(P.length - 2, hint | 0));
  while (i > 0 && P[i].s > s) i--;
  while (i < P.length - 2 && P[i + 1].s < s) i++;
  const a = P[i], b = P[i + 1], k = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
  const px = a.px + (b.px - a.px) * k, pz = a.pz + (b.pz - a.pz) * k, n = Math.hypot(px, pz) || 1;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, px: px / n, pz: pz / n, i };
}

// Where you are along the line: {s, d, i}, s metres along it at the point nearest your feet, d how far that
// point is (height counts half), i its segment. Looks at the segments round `hint` first (cheap), and over
// the whole line only when you are far from that stretch.
export function nearestAlong(line, pos, hint = 0) {
  const P = line.pts;
  if (P.length < 2) return P.length ? { s: 0, d: Math.hypot(P[0].x - pos.x, (P[0].y - pos.y) * 0.5, P[0].z - pos.z), i: 0 } : { s: 0, d: Infinity, i: -1 };
  let best = { s: 0, d: Infinity, i: 0 };
  const look = (from, to) => {
    for (let i = from; i <= to; i++) {
      const a = P[i], b = P[i + 1];
      const ex = b.x - a.x, ey = (b.y - a.y) * 0.5, ez = b.z - a.z;
      const wx = pos.x - a.x, wy = (pos.y - a.y) * 0.5, wz = pos.z - a.z;
      const ee = ex * ex + ey * ey + ez * ez;
      const k = ee > 1e-9 ? Math.max(0, Math.min(1, (wx * ex + wy * ey + wz * ez) / ee)) : 0;
      const d = Math.hypot(wx - ex * k, wy - ey * k, wz - ez * k);
      if (d < best.d) best = { s: a.s + (b.s - a.s) * k, d, i };
    }
  };
  const h = Math.max(0, Math.min(P.length - 2, hint | 0));
  look(Math.max(0, h - 12), Math.min(P.length - 2, h + 40));
  if (best.d > 3) look(0, P.length - 2);
  return best;
}

// A small seeded wobble, the same for the same walk every time (a hand's line, not noise that crawls).
function wobbleOf(seed) {
  const a = (seed % 997) * 0.013, b = (seed % 613) * 0.021;
  return s => TRAIL.wobble * (0.62 * Math.sin(s * 1.37 + a) + 0.38 * Math.sin(s * 3.11 + b));
}

// The strokes the line is drawn with: [{s, pts: [[x, y, z, cx, cz], ...], kind: 'dash' | 'head'}] (cx, cz: the
// horizontal unit across the stroke at that point, the way its width lies). A dash follows
// the line (bending at its corners, climbing its steps); an arrowhead is two arms meeting in a point on the
// line, ahead, on flat ground only (where a dash goes instead if the line climbs there). s is where the
// stroke sits along the line (the window of what shows is judged by it).
export function trailStrokes(line, seed = 1) {
  const out = [], P = line.pts;
  if (P.length < 2 || line.length < 0.5) return out;
  const wob = wobbleOf(seed >>> 0);
  const T = TRAIL;
  // the line's points between s0 and s1, the ends cut to fit, each moved by the wobble and the dash's skew
  // (a hand never lays two dashes quite the same way)
  const span = (s0, s1, skew) => {
    const a = pointAt(line, s0), pts = [], mid = (s0 + s1) / 2, k = skew / Math.max(0.1, s1 - s0);
    const put = (q, s) => { const o = wob(s) + (s - mid) * k; pts.push([q.x + q.px * o, q.y, q.z + q.pz * o, q.px, q.pz]); };
    put(a, s0);
    for (let i = a.i + 1; i < P.length && P[i].s < s1; i++) put(P[i], P[i].s);
    put(pointAt(line, s1, a.i), s1);
    return pts;
  };
  const flat = (s0, s1) => { for (const q of P) if (q.rise && q.s >= s0 - 0.25 && q.s <= s1 + 0.25) return false; return true; };
  // a stroke never bridges a gap in the walk
  const whole = (s0, s1) => { for (let i = 1; i < P.length; i++) if (P[i].gap && s0 < P[i].s + 0.05 && s1 > P[i - 1].s - 0.05) return false; return true; };
  let k = 0;
  for (let s = T.period * 0.35; s + T.dash * 0.5 < line.length; s += T.period, k++) {
    const head = k % T.arrowEvery === T.arrowEvery - 1;
    const s0 = s, s1 = Math.min(line.length, s + T.dash);
    if (!whole(s0 - 0.05, s0 + Math.max(T.dash, T.head) + 0.05)) continue;
    if (head && flat(s0 - 0.1, s0 + T.head + 0.1) && s0 + T.head <= line.length) {
      const tip = pointAt(line, s0 + T.head), back = pointAt(line, s0);
      const w = wob(s0 + T.head * 0.5);
      const tx = tip.x + tip.px * w, tz = tip.z + tip.pz * w;
      for (const side of [-1, 1]) {
        const bx = back.x + back.px * (w + side * T.spread), bz = back.z + back.pz * (w + side * T.spread);
        const ax = tx - bx, az = tz - bz, n = Math.hypot(ax, az) || 1;
        out.push({ s: s0, kind: 'head', pts: [[bx, back.y, bz, -az / n, ax / n], [tx, tip.y, tz, -az / n, ax / n]] });
      }
      continue;
    }
    const r = Math.sin((k + 1) * 12.9898 + (seed % 1000) * 0.37) * 43758.5453;
    out.push({ s: s0, kind: 'dash', pts: span(s0, s1, T.skew * 2 * (r - Math.floor(r) - 0.5)) });
  }
  return out;
}

// The vertex buffers for a list of strokes: every stroke twice, the paper under it first (wider), then the
// crayon, so the crayon is always drawn over every edge. Per vertex:
//   position  x, y, z
//   aS        where the stroke sits along the line (all of a stroke shows or fades together)
//   aUv       metres along the stroke (from -half before its start to its length + half after its end),
//             -1..1 across it, the stroke's length
//   aKind     0 the paper edge, 1 the crayon
// Each piece of a stroke is a quad lying across the walk (on a climb it stands on the step's face); the
// first and last run on half the stroke's width past its ends, for the rounded end a wax crayon leaves.
export function trailBuffers(strokes) {
  let quads = 0;
  for (const st of strokes) quads += Math.max(0, st.pts.length - 1);
  quads *= 2;
  const position = new Float32Array(quads * 4 * 3), s = new Float32Array(quads * 4), uv = new Float32Array(quads * 4 * 3), kind = new Float32Array(quads * 4);
  const index = new Uint32Array(quads * 6);
  let v = 0, q = 0;
  for (const layer of [0, 1]) {
    const half = (layer ? TRAIL.width : TRAIL.halo) / 2;
    for (const st of strokes) {
      const pts = st.pts;
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      let along = 0;
      const last = pts.length - 1;
      // a point moved on along a piece by d metres
      const past = (p, q, d) => { const e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1; return [p[0] + ((p[0] - q[0]) / e) * d, p[1] + ((p[1] - q[1]) / e) * d, p[2] + ((p[2] - q[2]) / e) * d, p[3], p[4]]; };
      for (let i = 1; i < pts.length; i++) {
        let a = pts[i - 1], b = pts[i];
        const seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        let ua = along, ub = along + seg;
        if (i === 1) { a = past(pts[0], pts[1], half); ua -= half; }
        if (i === last) { b = past(pts[last], pts[last - 1], half); ub += half; }
        // each end lies across the walk the way the line does there (so a bend is mitred, a climb stands
        // on its step's face)
        const ends = [[a, ua], [b, ub]];
        for (const [p, u] of ends) for (const side of [-1, 1]) {
          position[v * 3] = p[0] + p[3] * half * side; position[v * 3 + 1] = p[1]; position[v * 3 + 2] = p[2] + p[4] * half * side;
          s[v] = st.s; uv[v * 3] = u; uv[v * 3 + 1] = side; uv[v * 3 + 2] = len; kind[v] = layer;
          v++;
        }
        const o = v - 4;
        index.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], q * 6);
        q++;
        along += seg;
      }
    }
  }
  return { position, s, uv, kind, index, quads };
}

// What shows of the line, as [from, to] metres along it: from just behind you to TRAIL.ahead ahead.
export function trailWindow(at, length) {
  return [at - TRAIL.behind, Math.min(length, at + TRAIL.ahead)];
}

// ---------------------------------------------------------------- the line in the island
const VERT = [
  'attribute float aS; attribute vec3 aUv; attribute float aKind;',
  'varying float vS; varying vec3 vUv; varying float vKind;',
  'void main(){ vS = aS; vUv = aUv; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
].join('\n');
const FRAG = [
  'uniform vec4 uWin; uniform vec3 uCrayon; uniform vec3 uPaper; uniform float uAlpha; uniform vec2 uHalf;',
  'varying float vS; varying vec3 vUv; varying float vKind;',
  'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'void main(){',
  // the window: fades in just behind you, out toward its far end
  '  float a = smoothstep(uWin.x, uWin.x + uWin.z, vS) * (1.0 - smoothstep(uWin.y - uWin.w, uWin.y, vS));',
  '  if (a <= 0.003) discard;',
  // a rounded end at each end of a stroke (a capsule: how far past its end, in half widths, and across),
  // the hand pressing harder and lighter along it, and a ragged edge (wax catches the paper unevenly)
  '  float along = vUv.x, len = vUv.z, hw = vKind < 0.5 ? uHalf.x : uHalf.y;',
  '  float press = 0.8 + 0.2 * sin(along * 5.3 + len * 17.0);',
  '  float past = max(0.0, max(-along, along - len)) / hw;',
  '  float r = length(vec2(past, vUv.y / press));',
  '  float rag = n2(vec2(along * 9.0, vUv.y * 1.5 + vKind * 7.0));',
  '  if (vKind < 0.5) {',
  // the paper under it: soft, so it lifts the crayon off dark ground without reading as paint
  '    float al = (1.0 - smoothstep(0.35 + 0.25 * rag, 1.0, r)) * a * 0.6 * uAlpha;',
  '    if (al <= 0.003) discard;',
  '    gl_FragColor = vec4(uPaper, al);',
  '    return;',
  '  }',
  '  float edge = 1.0 - smoothstep(0.62 + 0.25 * rag, 1.0, r);',
  // the crayon: streaks along the stroke where the wax skipped, and the paper's tooth in specks
  '  float streak = n2(vec2(along * 3.0, vUv.y * 9.0 + 4.0));',
  '  float tooth = n2(vec2(along * 38.0, vUv.y * 6.0)) * 0.6 + n2(vec2(along * 77.0 + 3.0, vUv.y * 13.0)) * 0.4;',
  '  float wax = smoothstep(0.2, 0.45, tooth) * mix(0.6, 1.0, smoothstep(0.25, 0.55, streak));',
  '  vec3 c = uCrayon * (0.84 + 0.22 * tooth);',
  '  float al = edge * a * mix(0.42, 1.0, wax) * uAlpha;',
  '  if (al <= 0.003) discard;',
  '  gl_FragColor = vec4(c, al);',
  '}',
].join('\n');

const hexRgb = (THREE, hex) => new THREE.Color(hex);

// createTrail(THREE, game, {colour, paper}) -> {update(dt, trail, show), ahead, stats, mesh}
//   update: trail is state.trail (or null), show whether the line may show now (in the island, playing, no
//   card open). Returns nothing; afterwards `ahead` is the points TRAIL.look metres on along the line from
//   you ([{x, y, z}], nearest first) for the edge arrow, or null when the line is not showing.
export function createTrail(THREE, game, look = {}) {
  const scene = game.renderer && game.renderer.scene;
  const stats = { builds: 0, buildMs: 0, ms: 0, maxMs: 0, quads: 0, at: 0, off: 0 };
  if (!scene || !THREE) return { update() {}, get ahead() { return null; }, stats, mesh: null };
  const uniforms = {
    uWin: { value: new THREE.Vector4(0, 0, TRAIL.fadeIn, TRAIL.fadeOut) },
    uCrayon: { value: hexRgb(THREE, look.colour || '#ee4c36') },
    uPaper: { value: hexRgb(THREE, look.paper || '#f6efe2') },
    uAlpha: { value: 0 },
    uHalf: { value: new THREE.Vector2(TRAIL.halo / 2, TRAIL.width / 2) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, side: THREE.DoubleSide,
  });
  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'story-trail'; mesh.visible = false; mesh.renderOrder = -1; mesh.frustumCulled = false;
  scene.add(mesh);

  let id = null, line = null, hint = 0, alpha = 0, ahead = null;
  function build(t) {
    const t0 = performance.now();
    line = trailLine(t.cells, t.end);
    const seed = t.cells.length ? (t.cells[0].x * 73856093) ^ (t.cells[0].z * 19349663) ^ (t.cells.length * 83492791) : 1;
    const B = trailBuffers(trailStrokes(line, seed));
    geometry.setAttribute('position', new THREE.BufferAttribute(B.position, 3));
    geometry.setAttribute('aS', new THREE.BufferAttribute(B.s, 1));
    geometry.setAttribute('aUv', new THREE.BufferAttribute(B.uv, 3));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(B.kind, 1));
    geometry.setIndex(new THREE.BufferAttribute(B.index, 1));
    geometry.setDrawRange(0, B.quads * 6);
    hint = 0;
    stats.builds++; stats.quads = B.quads; stats.buildMs = performance.now() - t0;
  }

  function update(dt, t, show) {
    const t0 = performance.now();
    const want = !!show && !!t && Array.isArray(t.cells) && t.cells.length > 1;
    if (want && t.id !== id) { id = t.id; build(t); }
    if (!want && !t) { id = null; }
    // fade the whole line in and out (a quarter second), so it never pops
    alpha = want ? Math.min(1, alpha + dt * 4) : Math.max(0, alpha - dt * 6);
    uniforms.uAlpha.value = alpha;
    mesh.visible = alpha > 0 && !!line && line.pts.length > 1;
    ahead = null;
    if (mesh.visible) {
      const p = game.localPlayer && game.localPlayer.body && game.localPlayer.body.pos;
      if (p) {
        const n = nearestAlong(line, p, hint);
        hint = Math.max(0, n.i);
        // (off the line, it shows from its nearest point until the director has found the way from you)
        const at = n.s;
        stats.at = at; stats.off = n.d;
        const [a, b] = trailWindow(at, line.length);
        uniforms.uWin.value.set(a, b, TRAIL.fadeIn, Math.min(TRAIL.fadeOut, Math.max(0.5, b - a - TRAIL.fadeIn)));
        if (want) ahead = TRAIL.look.map(d => { const q = pointAt(line, Math.min(line.length, at + d), hint); return { x: q.x, y: q.y + 0.3, z: q.z }; });
      }
    }
    const ms = performance.now() - t0;
    stats.ms = stats.ms ? stats.ms * 0.95 + ms * 0.05 : ms;
    if (ms > stats.maxMs) stats.maxMs = ms;
  }

  return {
    update, mesh, stats,
    get ahead() { return ahead; },
    get line() { return line; },
    get shown() { return mesh.visible ? { from: uniforms.uWin.value.x, to: uniforms.uWin.value.y, alpha } : null; },
  };
}
