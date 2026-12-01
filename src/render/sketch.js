// The sketched cells of the old house (docs/STORY.md "The old house (chapter 3)"): where a block is missing,
// a pencil sketch of a block floats in its place, waiting to be clicked and filled.
//
// The story keeps the set at game.sketch: null, or {cells() -> [{x, y, z, id}] of the cells still empty}.
// Each of those is drawn as a quick sketch of a cube: its twelve edges as hand-drawn strokes, slightly wobbly,
// each edge drawn twice a little apart, in the island's ink (chalk at night and in the dark), with a very
// faint wash on its faces so it reads as a block and not a wire cage. The cube sits a hair inside its cell,
// so it never fights the blocks beside it, and it is depth-tested against the world.
//   - It sketches itself in: when the set first appears each cell draws over DRAW.seconds, edge after edge,
//     the cells staggered by DRAW.stagger in list order.
//   - A cell that is filled fades in DRAW.fade seconds; when game.sketch goes null they all do.
//   - The line weight breathes, slowly and slightly, so the eye finds them (not under reduced motion).
//   - The cell under the crosshair (mark()) is drawn firmer, so lane P's highlight box reads on top of it.
// One mesh, one draw call; nothing at all is done while game.sketch is null and nothing is fading.
//
// The first half of this file is pure (the edge list, the strokes, the stagger, the vertex buffers) and is
// tested in node. three.js is handed to createSketch() rather than imported, so the file loads there.

// ---------------------------------------------------------------- pure: how a cell is sketched
export const DRAW = { seconds: 0.5, stagger: 0.06, fade: 0.2 };
export const INSET = 0.012;          // the sketched cube stands this far inside its cell on every side
const PIECES = 3;                    // straight pieces to a stroke (so it can wobble)
const PASSES = 2;                    // every edge is drawn twice
const FAR = 1e9;                     // "not filled yet"

// The unit cube's twelve edges in the order a hand would draw them: round the bottom, the four uprights,
// round the top. Each is [from, to].
export const EDGES = [
  [[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [1, 0, 1]], [[1, 0, 1], [0, 0, 1]], [[0, 0, 1], [0, 0, 0]],
  [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 1], [0, 1, 1]],
  [[0, 1, 0], [1, 1, 0]], [[1, 1, 0], [1, 1, 1]], [[1, 1, 1], [0, 1, 1]], [[0, 1, 1], [0, 1, 0]],
];
export const STROKES = EDGES.length * PASSES;                 // 24 to a cell
export const CELL_VERTS = 24 + STROKES * PIECES * 4, CELL_INDICES = (6 + STROKES * PIECES) * 6;

// When cell `index` of a set that appeared at `t0` starts to draw, and how much of it is drawn at time t.
export const startOf = (index, t0 = 0) => t0 + index * DRAW.stagger;
export const drawnAt = (t, start) => Math.min(1, Math.max(0, (t - start) / DRAW.seconds));
export const fadedAt = (t, end) => 1 - Math.min(1, Math.max(0, (t - end) / DRAW.fade));

function hash(a, b, c, d) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177) ^ Math.imul(d | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// The strokes of one cell: [{order: [from, to] (its place in the cell's drawing, 0..1), pts: [[x, y, z] x 4]}],
// 24 of them: the twelve edges once, then all twelve again a little apart. Every point stays inside the cell
// (a stroke wanders inward from its edge, never out into the block next door); the ends stop short or run
// a little over, as a quick hand does. The same cell always gives the same strokes.
export function strokesOf(x, y, z) {
  const out = [], lo = INSET, hi = 1 - INSET;
  for (let pass = 0; pass < PASSES; pass++) for (let e = 0; e < EDGES.length; e++) {
    const [a, b] = EDGES[e], k = pass * EDGES.length + e;
    const R = n => hash(x * 7 + e, y * 13 + pass, z * 5 + n, k * 31 + n);
    const axis = a[0] !== b[0] ? 0 : a[1] !== b[1] ? 1 : 2, sgn = b[axis] > a[axis] ? 1 : -1;
    // the two directions across the edge that lead into the cell
    const across = [0, 1, 2].filter(i => i !== axis).map(i => ({ i, into: a[i] === 0 ? 1 : -1 }));
    const from = lo + (R(1) - 0.75) * -0.045, to = hi - (R(2) - 0.75) * -0.045;        // short of a corner more often than over it
    const base = pass === 0 ? 0.001 : 0.017;                                            // the second line lies a little apart from the first
    const pts = [];
    for (let s = 0; s <= PIECES; s++) {
      const t = s / PIECES, p = [0, 0, 0], along = Math.min(1 - 0.002, Math.max(0.002, from + (to - from) * t));
      p[axis] = (sgn > 0 ? along : 1 - along);
      across.forEach((c, n) => {
        const wob = base + R(10 + s * 2 + n) * 0.011 + (pass ? R(20 + n) * 0.01 : 0);
        p[c.i] = (c.into > 0 ? lo + wob : hi - wob);
      });
      pts.push([x + p[0], y + p[1], z + p[2]]);
    }
    out.push({ order: [k / STROKES, (k + 1) / STROKES], pts });
  }
  return out;
}

// The six faces of the inset cube, each [4 corners], wound counter-clockwise seen from outside.
const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// Vertex buffers for a list of cells [{x, y, z, start, end, dark}] (start: when it began to draw; end: when
// it was filled, or nothing while it is still there; dark 0..1: how far its place is from any light).
//   position  f32 x3   a face corner, or one end of a piece of a stroke
//   other     f32 x3   strokes: the other end of the piece (the shader widens the piece across the screen)
//   line      f32 x4   side (-1 or +1; 0 for a face), which end (0 or 1), its place in the drawing 0..1, grain
//   cell      f32 x4   the cell's x, y, z, and its start
//   fate      f32 x2   its end (very far off while it is still there), dark
// `into` (optional) is a set of arrays to write into when it is large enough.
export function buildSketch(cells, into) {
  const n = cells.length, nv = n * CELL_VERTS, ni = n * CELL_INDICES;
  const b = into && into.capacity >= n ? into : {
    capacity: n, position: new Float32Array(nv * 3), other: new Float32Array(nv * 3), line: new Float32Array(nv * 4),
    cell: new Float32Array(nv * 4), fate: new Float32Array(nv * 2), index: nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni),
  };
  let v = 0, i = 0;
  const vert = (c, p, o, side, end, order, grain) => {
    b.position[v * 3] = p[0]; b.position[v * 3 + 1] = p[1]; b.position[v * 3 + 2] = p[2];
    b.other[v * 3] = o[0]; b.other[v * 3 + 1] = o[1]; b.other[v * 3 + 2] = o[2];
    b.line[v * 4] = side; b.line[v * 4 + 1] = end; b.line[v * 4 + 2] = order; b.line[v * 4 + 3] = grain;
    b.cell[v * 4] = c.x; b.cell[v * 4 + 1] = c.y; b.cell[v * 4 + 2] = c.z; b.cell[v * 4 + 3] = c.start || 0;
    b.fate[v * 2] = c.end == null ? FAR : c.end; b.fate[v * 2 + 1] = c.dark || 0;
    return v++;
  };
  const quad = s => { b.index[i++] = s; b.index[i++] = s + 1; b.index[i++] = s + 2; b.index[i++] = s; b.index[i++] = s + 2; b.index[i++] = s + 3; };
  for (const c of cells) {
    const grain = hash(c.x, c.y, c.z, 7) * 40, h = 0.5 - INSET, mid = [c.x + 0.5, c.y + 0.5, c.z + 0.5];
    // the faint wash: the faces, before the lines that lie on them
    for (const f of FACES) {
      const s = v;
      for (const [su, sv] of CORNERS) {
        const p = [0, 1, 2].map(k => mid[k] + (f.n[k] + su * f.u[k] + sv * f.v[k]) * h);
        vert(c, p, p, 0, 0, 0, grain);
      }
      quad(s);
    }
    for (const st of strokesOf(c.x, c.y, c.z)) {
      for (let k = 0; k < PIECES; k++) {
        const p0 = st.pts[k], p1 = st.pts[k + 1], o0 = st.order[0] + (st.order[1] - st.order[0]) * (k / PIECES), o1 = st.order[0] + (st.order[1] - st.order[0]) * ((k + 1) / PIECES), s = v;
        vert(c, p0, p1, -1, 0, o0, grain); vert(c, p0, p1, 1, 0, o0, grain);
        vert(c, p1, p0, 1, 1, o1, grain); vert(c, p1, p0, -1, 1, o1, grain);
        quad(s);
      }
    }
  }
  b.vertexCount = v; b.indexCount = i;
  return b;
}

// What to draw now, given what was drawn before and the cells the story says are still empty.
//   live     [{x, y, z, start, end: null}] in the story's order
//   leaving  cells that have just been filled (or let go of), each with the time it went
// A set that appears where there was none sketches itself in, cell after cell; a cell that joins a set
// already there starts at once. Returns null when nothing has changed.
const keyOf = c => c.x + ',' + c.y + ',' + c.z;
export function nextSketch(prev, cells, t) {
  const live = prev.live, same = live.length === cells.length && live.every((c, k) => c.x === cells[k].x && c.y === cells[k].y && c.z === cells[k].z);
  const still = prev.leaving.filter(c => t - c.end < DRAW.fade);
  if (same && still.length === prev.leaving.length) return null;
  const had = new Map(live.map(c => [keyOf(c), c])), fresh = live.length === 0;
  const next = cells.map((c, k) => {
    const old = had.get(keyOf(c));
    if (old) { had.delete(keyOf(c)); return old; }
    return { x: c.x, y: c.y, z: c.z, start: fresh ? startOf(k, t) : t, end: null, dark: 0 };
  });
  for (const c of had.values()) still.push({ ...c, end: t });
  return { live: next, leaving: still };
}

// ---------------------------------------------------------------- the mesh (three.js is passed in)
const VERT = /* glsl */`
attribute vec3 aOther; attribute vec4 aLine; attribute vec4 aCell; attribute vec2 aFate;
uniform float uTime; uniform vec2 uRes; uniform float uBreath; uniform vec4 uMark; uniform vec2 uWidth;
varying vec3 vW; varying vec4 vLine; varying vec3 vWhen; varying vec2 vMark;
void main(){
  float mark = uMark.w * (1.0 - step(0.5, distance(aCell.xyz, uMark.xyz)));
  vec4 a = projectionMatrix * viewMatrix * vec4(position, 1.0);
  if (aLine.x != 0.0) {
    // a piece of a stroke: widened across the screen, never thinner than a pencil line can be seen
    vec4 b = projectionMatrix * viewMatrix * vec4(aOther, 1.0);
    vec2 d = (b.xy / max(b.w, 1e-3) - a.xy / max(a.w, 1e-3)) * uRes;
    d = (dot(d, d) > 1e-8 ? normalize(d) : vec2(1.0, 0.0)) * (aLine.y > 0.5 ? -1.0 : 1.0);
    float px = max(uWidth.y, uWidth.x * uRes.y * 0.5 * projectionMatrix[1][1] / max(a.w, 0.05));
    px *= 1.0 + uBreath * 0.16 * sin(uTime * 1.5 + aLine.w) + 0.55 * mark;
    a.xy += vec2(-d.y, d.x) * aLine.x * px / uRes * a.w;
  }
  vW = position; vLine = aLine; vWhen = vec3(aCell.w, aFate.x, aFate.y); vMark = vec2(mark, abs(aLine.x));     // (marked, a stroke and not a face)
  gl_Position = a;
}`;
const FRAG = /* glsl */`
uniform float uTime; uniform vec3 uInk; uniform vec3 uChalk; uniform vec3 uPaper; uniform float uNight; uniform vec3 uFade;
varying vec3 vW; varying vec4 vLine; varying vec3 vWhen; varying vec2 vMark;
float sHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(sHash(i + vec3(0.0, 1.0, 0.0)), sHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0.0, 0.0, 1.0)), sHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(sHash(i + vec3(0.0, 1.0, 1.0)), sHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
void main(){
  float drawn = clamp((uTime - vWhen.x) / uFade.x, 0.0, 1.0);
  float left = 1.0 - clamp((uTime - vWhen.y) / uFade.y, 0.0, 1.0);
  if (left <= 0.0) discard;
  vec3 ink = mix(uInk, uChalk, vWhen.z);
  if (vMark.y > 0.5) {
    if (vLine.z > drawn) discard;                                          // the hand has not got here yet
    float tooth = 0.6 + 0.4 * sNoise(vW * 34.0 + vLine.w);                 // pencil over the paper's grain
    gl_FragColor = vec4(ink, mix(0.8 * tooth, 0.97, vMark.x) * left);
  } else {
    if (!gl_FrontFacing) discard;                                          // one thin layer, not two
    vec3 wash = mix(uPaper, uChalk, max(uNight, vWhen.z));
    gl_FragColor = vec4(wash, mix(0.1, 0.2, vMark.x) * drawn * left);
  }
}`;

// THREE: the three.js module. light: {darkAt(x, y, z) -> 0..1}. look: {ink, paper, chalk (THREE.Vector3,
// display colours, read live), res (THREE.Vector2: the drawing buffer in pixels), night() -> 0..1,
// reduceMotion}.
export function createSketch(THREE, game, scene, light, look) {
  const uniforms = {
    uTime: { value: 0 }, uRes: { value: look.res }, uBreath: { value: look.reduceMotion ? 0 : 1 }, uMark: { value: new THREE.Vector4(0, 0, 0, 0) },
    uWidth: { value: new THREE.Vector2(0.022, 1.5) },     // a stroke's width in metres, and the least it is in pixels
    uInk: { value: look.ink }, uChalk: { value: look.chalk }, uPaper: { value: look.paper }, uNight: { value: 0 },
    uFade: { value: new THREE.Vector3(DRAW.seconds, DRAW.fade, 0) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'sketch';
  mesh.renderOrder = -1;            // before the island's other see-through things: the highlight box, water, glass
  scene.add(mesh);

  const stats = { ms: 0, maxMs: 0, cells: 0, builds: 0 };
  const NONE = [], BLANK = { x: 0, y: 0, z: 0, start: 0, end: null, dark: 0 };
  let state = { live: [], leaving: [] }, buffers = null, lit = 0, failed = false, held = null;

  function upload(list) {
    if (!buffers || buffers.capacity < list.length) {
      // room for a few more than asked, so a ruin that gains a cell or two does not allocate again
      buffers = buildSketch(new Array(Math.max(16, list.length + 4)).fill(BLANK));
      const A = (arr, size) => new THREE.BufferAttribute(arr, size).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', A(buffers.position, 3)); geometry.setAttribute('aOther', A(buffers.other, 3)); geometry.setAttribute('aLine', A(buffers.line, 4));
      geometry.setAttribute('aCell', A(buffers.cell, 4)); geometry.setAttribute('aFate', A(buffers.fate, 2));
      geometry.setIndex(new THREE.BufferAttribute(buffers.index, 1));
    }
    buildSketch(list, buffers);
    for (const k of ['position', 'aOther', 'aLine', 'aCell', 'aFate']) geometry.attributes[k].needsUpdate = true;
    geometry.index.needsUpdate = true;
    geometry.setDrawRange(0, list.length * CELL_INDICES);
    stats.builds++;
  }
  // How far each cell's place is from any light (the ink turns to chalk there, as the world's own lines do).
  function relight(list) {
    let changed = false;
    for (const c of list) {
      const d = light && light.darkAt ? light.darkAt(c.x + 0.5, c.y + 0.5, c.z + 0.5) : 0;
      if (Math.abs(d - c.dark) > 0.02) { c.dark = d; changed = true; }
    }
    return changed;
  }

  // t: the renderer's clock, seconds. Every frame the island is drawn.
  function update(t) {
    const sk = game.sketch;
    if (!sk && !mesh.visible) return;                       // the usual case: nothing to draw, nothing done
    const t0 = performance.now();
    let cells = NONE;
    if (sk && typeof sk.cells === 'function') {
      try { cells = sk.cells() || NONE; }
      catch (e) { if (!failed) { failed = true; console.error('[sketch] game.sketch.cells() threw', e); } }
    }
    const next = nextSketch(state, cells, t);
    let rebuild = false;
    if (next) { state = next; rebuild = true; lit = -1; }
    const all = state.leaving.length ? state.live.concat(state.leaving) : state.live;
    if (t - lit > 0.5 || lit < 0) { lit = t; if (relight(all)) rebuild = true; }
    if (rebuild) upload(all);
    mesh.visible = all.length > 0;
    uniforms.uTime.value = held == null ? t : held;
    uniforms.uNight.value = look.night ? look.night() : 0;
    stats.cells = state.live.length;
    const ms = performance.now() - t0;
    stats.ms = stats.ms * 0.9 + ms * 0.1;
    if (ms > stats.maxMs) stats.maxMs = ms;
  }

  // The cell under the crosshair (lane P's highlight), or null: it is drawn firmer.
  function mark(c) {
    if (c && Number.isFinite(c.x)) uniforms.uMark.value.set(c.x, c.y, c.z, 1); else uniforms.uMark.value.w = 0;
  }

  // For proofs: draw the sketch as it stands at moment t of the renderer's clock (the draw-in caught half
  // way), until hold(null). Only the picture is held; the set of cells goes on being followed.
  function hold(t) { held = Number.isFinite(t) ? t : null; }

  return { update, mark, hold, mesh, stats, get cells() { return state.live; }, get leaving() { return state.leaving; } };
}
