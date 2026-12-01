// Ghosts of other climbers, the pure part (node-tested in tests/ghosts-model.test.js; ghosts.js draws them):
// the game's own player figure (src/entities/models.js MODELS.player) as flat vertex arrays, the walk cycle
// read from how a ghost moves, the fades, the "3 others climbing" words, and who else reached the top.
import { MODELS } from '../entities/models.js';
import { formatTime } from './run.js';

export const GHOST = {
  opacity: 0.35,        // how much of a ghost shows
  cap: 32,              // ghosts drawn at once (the nearest); presence keeps at most 64
  near: [0.7, 2.2],     // m from your eye: a ghost fades out as it comes this close, so it never fills the view
  fadeIn: 0.35,         // s for a new ghost to appear, and
  fadeOut: 0.5,         //   for a ghost that left to go
  names: [14, 42],      // m: a name is full up to the first, gone by the second
  lift: 2.05,           // m above the feet: where a name sits (just over the hair)
  stride: 2.1,          // m per walk cycle, and the swing of legs and arms (as view.js draws a friend)
  swing: 0.7,
};

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------- the figure
// sRGB hex -> linear rgb, as THREE.Color.set does with colour management on.
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function linearRgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)];
}
// Euler XYZ (three.js's default order) as a row-major 3 x 3.
function rotXYZ([a, b, c]) {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [cb * cc, -cb * sc, sb, ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb, sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb];
}
const mul = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// A box model -> { pos, nrm, col, part, dye (Float32Array), idx (Uint16Array), pivots: 9 x [x, y, z] }.
// Feet at y = 0, facing -Z, every box's six faces wound outward (front faces are the outside).
export function figureArrays(model = MODELS.player) {
  const pos = [], nrm = [], col = [], part = [], dye = [], idx = [];
  for (const b of model.boxes) {
    const hs = [b.s[0] / 2, b.s[1] / 2, b.s[2] / 2], R = b.rot ? rotXYZ(b.rot) : null, c = linearRgb(b.col);
    for (const f of FACES) {
      const base = pos.length / 3;
      for (const [su, sv] of CORNERS) {
        let off = [0, 1, 2].map(a => f.n[a] * hs[a] + su * f.u[a] * hs[a] + sv * f.v[a] * hs[a]);
        let n = f.n;
        if (R) { off = mul(R, off); n = mul(R, n); }
        pos.push(b.c[0] + off[0], b.c[1] + off[1], b.c[2] + off[2]);
        nrm.push(n[0], n[1], n[2]);
        col.push(c[0], c[1], c[2]);
        part.push(b.p); dye.push(b.dye || 0);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const pivots = [];
  for (let i = 0; i < 9; i++) pivots.push((model.pivots && model.pivots[i]) || [0, 0, 0]);
  return {
    pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Float32Array(col),
    part: new Float32Array(part), dye: new Float32Array(dye), idx: new Uint16Array(idx), pivots,
  };
}

// ------------------------------------------------------------------------------------------- one ghost
// What ghosts.js keeps per drawn ghost: where it is drawn (sampled from its presence track), its walk cycle
// and how much of it shows.
export function newGhost(id) {
  return { id, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, placed: false, phase: 0, amp: 0, speed: 0, head: 0, fade: 0, alpha: 0, gone: false, done: false, name: '', scarf: '#c4574a' };
}

// Move a ghost to where its track says it is now (s: {x, y, z, yaw, pitch}), and advance its walk cycle,
// head and fade. eye: your eye {x, y, z}. Returns the ghost's alpha (0..1, times GHOST.opacity when drawn).
export function stepGhost(g, s, dt, eye) {
  if (s) {
    if (!g.placed) { g.x = s.x; g.y = s.y; g.z = s.z; g.placed = true; }
    const mx = s.x - g.x, mz = s.z - g.z, my = s.y - g.y;
    const jump = Math.hypot(mx, my, mz) > 6;                 // a teleport (back to a checkpoint): no stride for it
    const sp = dt > 0 && !jump ? Math.min(8, Math.hypot(mx, mz) / dt) : 0;
    const k = 1 - Math.exp(-dt * 10);
    g.speed += (sp - g.speed) * k;
    g.x = s.x; g.y = s.y; g.z = s.z; g.yaw = s.yaw; g.pitch = s.pitch;
  }
  g.phase = (g.phase + g.speed * dt * (Math.PI * 2) / GHOST.stride) % (Math.PI * 200);
  g.amp += (Math.min(1, g.speed / 2.2) * GHOST.swing - g.amp) * (1 - Math.exp(-dt * 10));
  g.head += (Math.max(-0.9, Math.min(0.9, g.pitch)) - g.head) * (1 - Math.exp(-dt * 6));
  g.fade = g.gone ? Math.max(0, g.fade - dt / GHOST.fadeOut) : Math.min(1, g.fade + dt / GHOST.fadeIn);
  const d = eye ? Math.hypot(g.x - eye.x, g.y + 1 - eye.y, g.z - eye.z) : 99;
  g.alpha = g.fade * smooth(GHOST.near[0], GHOST.near[1], d);
  return g.alpha;
}

// How much of a name shows at distance d (m) from your eye.
export const nameAlpha = d => 1 - smooth(GHOST.names[0], GHOST.names[1], d);
// ... and how big it is drawn (1 near, smaller far away), as notes.js scales a friend's name.
export const nameScale = d => Math.max(17, Math.min(30, 30 - d * 0.7)) / 30;

// ------------------------------------------------------------------------------------------- words
export function othersText(n) {
  if (!(n > 0)) return '';
  return n === 1 ? '1 other climbing' : n + ' others climbing';
}
export const FINISHED = {
  heading: 'Also at the top while you climbed',
  noTime: 'made it',
  more: n => 'and ' + n + ' more',
};
export const finishLine = f => (f.time != null ? formatTime(f.time) : FINISHED.noTime);

// Who else reached the trophy while you were here: a peer counts when it goes from not done to done while
// you watch (one already done when you first see it finished before you came). A second finish by the same
// climber keeps the better time. see(peers) once a frame (cheap: one comparison per peer).
export function createFinishers() {
  const was = new Map();          // peer id -> done when last seen
  const byId = new Map();         // peer id -> {id, name, time}
  let list = [], version = 0;
  function see(peers) {
    let changed = false;
    for (const [id, p] of peers) {
      const before = was.get(id);
      was.set(id, !!p.done);
      if (p.done && before === false) {
        const old = byId.get(id), time = p.time != null ? p.time : null;
        if (!old) byId.set(id, { id, name: p.name || 'Someone', time });
        else {
          old.name = p.name || old.name;
          if (time != null && (old.time == null || time < old.time)) old.time = time;
        }
        changed = true;
      }
    }
    for (const id of was.keys()) if (!peers.has(id)) was.delete(id);     // gone: if it comes back, it is new
    if (changed) {
      list = [...byId.values()].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
      version++;
    }
    return changed;
  }
  return { see, get list() { return list; }, get version() { return version; } };
}
