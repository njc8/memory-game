// Lane H: what grows and what drips.
//   createGrass(ctx)     painted grass and small flowers pushing up through the carpet (arrival 3): tufts of
//                        leaning blades and the island's own little block flowers, each springing up in its
//                        turn; the carpet round them paints. When the office is gone they join the meadow.
//   createThreads(ctx)   the stain's threads of paint falling off the desk's edge, and the puddles of pigment
//                        they leave on the carpet (arrival 1)
// ctx: { group, material, paint, room(), island: {scene, material} | null }
import { PaintBatch, PIGMENTS, GRASS, STEM, HEART, HEART_WARM, PETALS } from './haunt-mesh.js';
import { grassPlan, rng, smooth } from './haunt-room.js';

const easeBack = t => { const c = 1.9; t = Math.min(1, Math.max(0, t)); return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

// The five outward faces of a small upright box (no bottom), as quads q .. q + 4.
function boxQuads(b, q, x0, y0, z0, x1, y1, z1, rgb) {
  b.put(q, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
  b.put(q + 1, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
  b.put(q + 2, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
  b.put(q + 3, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  b.put(q + 4, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
  b.tint(q, shade(rgb, 1.05)); b.tint(q + 1, shade(rgb, 0.94)); b.tint(q + 2, shade(rgb, 0.9)); b.tint(q + 3, rgb); b.tint(q + 4, shade(rgb, 0.88));
  return 5;
}

const BLADE_Q = 2, FLOWER_Q = 2 + 25;

export function createGrass(ctx) {
  let batch = null, base = null, tufts = [], next = 0, t = 0, dur = 1, growing = false, grown = false, moved = false, floorY = 0;
  const active = [];

  // Every tuft at full height into the batch; `base` keeps those positions to grow them from.
  function build() {
    const room = ctx.room(), plan = grassPlan(room);
    floorY = room.floorY;
    let quads = 0;
    const list = plan.tufts.map(p => { const blades = 3 + (p.seed & 1), n = blades * BLADE_Q + (p.flower >= 0 ? FLOWER_Q : 0), o = { ...p, q0: quads, n, blades, g: 0, on: false }; quads += n; return o; });
    if (batch && batch.max < quads) { batch.mesh.parent.remove(batch.mesh); batch.geometry.dispose(); batch = null; }
    if (!batch) batch = new PaintBatch(ctx.material, ctx.group, Math.max(64, quads), 0);
    const y = floorY + 0.004;
    for (const p of list) {
      const R = rng(p.seed + 1);
      let q = p.q0;
      for (let k = 0; k < p.blades; k++) {
        const a = R() * Math.PI, bx = p.x + (R() - 0.5) * 0.17, bz = p.z + (R() - 0.5) * 0.17, h = p.h * (0.6 + R() * 0.55);
        const w0 = 0.018 + R() * 0.008, w1 = 0.005, lx = (R() - 0.5) * h * 0.5, lz = (R() - 0.5) * h * 0.5, cx = Math.cos(a), cz = Math.sin(a);
        batch.put2(q, bx - cx * w0, y, bz - cz * w0, bx + cx * w0, y, bz + cz * w0, bx + lx + cx * w1, y + h, bz + lz + cz * w1, bx + lx - cx * w1, y + h, bz + lz - cz * w1);
        const c = shade(GRASS, 0.86 + R() * 0.3), tip = shade(c, 1.18);
        batch.tint(q, c, tip); batch.tint(q + 1, c, tip);
        q += BLADE_Q;
      }
      if (p.flower >= 0) {
        // the island's flower: a stem, four petals round a heart (render/mesher.js)
        const h = 0.2 + R() * 0.16, fx = p.x + (R() - 0.5) * 0.06, fz = p.z + (R() - 0.5) * 0.06, py = y + h, a = R() * Math.PI, cx = Math.cos(a) * 0.012, cz = Math.sin(a) * 0.012;
        batch.put2(q, fx - cx, y, fz - cz, fx + cx, y, fz + cz, fx + cx, py, fz + cz, fx - cx, py, fz - cz);
        batch.tint(q, STEM); batch.tint(q + 1, STEM);
        q += 2;
        const petal = PETALS[p.flower], s = 0.036;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q += boxQuads(batch, q, fx + dx * 0.06 - s, py - 0.016, fz + dz * 0.06 - s, fx + dx * 0.06 + s, py + 0.028, fz + dz * 0.06 + s, petal);
        q += boxQuads(batch, q, fx - 0.032, py - 0.008, fz - 0.032, fx + 0.032, py + 0.04, fz + 0.032, p.flower === 1 ? HEART_WARM : HEART);
      }
    }
    base = batch.P.slice(0, quads * 12);
    tufts = list;
    batch.hide(0, quads);
    batch.commit(quads, true);
    batch.mesh.visible = false;
  }

  // Tuft p at growth g (0 nothing, 1 full): it rises from its own spot with a little overshoot.
  function write(p, g) {
    const P = batch.P, o0 = p.q0 * 12, o1 = (p.q0 + p.n) * 12, sy = Math.max(0, easeBack(g)), sx = g <= 0 ? 0 : 0.45 + 0.55 * Math.min(1, g), y0 = floorY + 0.004;
    for (let o = o0; o < o1; o += 3) {
      P[o] = p.x + (base[o] - p.x) * sx; P[o + 1] = y0 + (base[o + 1] - y0) * sy; P[o + 2] = p.z + (base[o + 2] - p.z) * sx;
    }
  }

  function grow(seconds) {
    if (moved) return;
    build();
    t = 0; dur = Math.max(0.2, seconds); next = 0; active.length = 0; growing = true; grown = false;
    batch.mesh.visible = true;
  }
  function setGrown(on) {
    if (moved) return;
    growing = false; active.length = 0;
    if (!on) { grown = false; if (batch) { batch.mesh.visible = false; } tufts = []; return; }
    build();
    batch.P.set(base);
    batch.commit(base.length / 12);
    for (const p of tufts) { p.g = 1; p.on = true; }
    grown = true;
    stampAll();
  }
  function stampAll() { tufts.forEach((p, k) => { if (k % 3 === 0) ctx.paint.stamp(p.x, p.z, 0.6, 0.85, true); }); }

  function update(dt) {
    if (!growing || !batch) return;
    t += dt;
    const k = Math.min(1, t / dur);
    // the last tuft starts early enough to be full grown when the time is up
    const front = t / Math.max(0.1, dur - 0.62);
    while (next < tufts.length && tufts[next].at <= front) {
      const p = tufts[next];
      p.on = true; active.push(p);
      if (next % 3 === 0) ctx.paint.stamp(p.x, p.z, 0.6, 0.85, true);
      next++;
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      p.g = Math.min(1, p.g + dt / 0.55);
      write(p, p.g);
      if (p.g >= 1) active.splice(i, 1);
    }
    batch.geometry.attributes.position.needsUpdate = true;
    if (k >= 1 && next >= tufts.length && !active.length) { growing = false; grown = true; }
  }

  // The office is gone: the grass that came up through its carpet stands in the meadow now, an ordinary
  // part of the island (lit and painted by it).
  function toIsland() {
    if (moved || !batch || !ctx.island || !(grown || growing)) return false;
    if (growing) { batch.P.set(base); batch.geometry.attributes.position.needsUpdate = true; growing = false; grown = true; }
    batch.mesh.material = ctx.island.material;
    batch.emit(0);
    batch.mesh.receiveShadow = true;
    ctx.island.scene.add(batch.mesh);
    moved = true;
    return true;
  }

  return {
    grow, setGrown, update, toIsland,
    get growing() { return growing; }, get grown() { return grown; }, get moved() { return moved; },
    get tufts() { return tufts; },
    get mesh() { return batch && batch.mesh; },
  };
}

// ---------------------------------------------------------------- threads of paint and their puddles
const THREAD_Q = 4 + 2 + 10, SEG = 10;

export function createThreads(ctx) {
  const batch = new PaintBatch(ctx.material, ctx.group, 8 * THREAD_Q, 0);
  let list = [], floorY = 0, dirty = false;

  function set(plan) {
    floorY = ctx.room().floorY;
    list = plan.threads.slice(0, 8).map((th, k) => ({ ...th, fall: 0, pud: 0, gone: 0, q0: k * THREAD_Q, seed: k * 1.7 + 0.3 }));
    list.forEach(th => { const c = PIGMENTS[th.col % PIGMENTS.length]; for (let q = 0; q < THREAD_Q; q++) batch.tint(th.q0 + q, c); });
    dirty = true;
    batch.commit(list.length * THREAD_Q, true);
  }
  // k: 0..1 through the bleed. Each drip gathers at the edge, falls faster and faster, lands, and its
  // thread thins and lets go from the top while the puddle spreads; two or three are in the air at a time.
  function play(k) {
    for (const th of list) {
      const p = Math.min(1, Math.max(0, (k - th.at) / 0.15));
      th.fall = p * p; th.gone = smooth(0, 1, (k - th.at - 0.16) / 0.09); th.pud = smooth(0, 1, (k - th.at - 0.13) / 0.3);
    }
    dirty = true;
  }
  function finish() { for (const th of list) { th.fall = 1; th.pud = 1; th.gone = 1; } dirty = true; }
  function rest(plan) { set(plan); finish(); draw(); }
  function clear() { list = []; batch.commit(0); }

  function draw() {
    const fy = floorY + 0.005;
    for (const th of list) {
      const q = th.q0, top = th.top - 0.004, yTop = top - th.gone * (top - fy), yHead = top - th.fall * (top - fy), w = th.w * 0.42 * (1 - 0.5 * th.gone);
      if (th.fall <= 0 || yTop - yHead < 0.004) batch.hide(q, 6);
      else {
        // the thread: two crossed ribbons, thinner where it has stretched, and a round bead at its head
        batch.put2(q, th.x - w, yHead, th.z, th.x + w, yHead, th.z, th.x + w * 0.55, yTop, th.z, th.x - w * 0.55, yTop, th.z);
        batch.put2(q + 2, th.x, yHead, th.z - w, th.x, yHead, th.z + w, th.x, yTop, th.z + w * 0.55, th.x, yTop, th.z - w * 0.55);
        const hw = th.w * 0.95, hy = Math.max(fy, yHead - hw);
        batch.put2(q + 4, th.x - hw, hy, th.z - hw, th.x + hw, hy, th.z + hw, th.x + hw * 0.7, hy + hw * 2.6, th.z + hw * 0.7, th.x - hw * 0.7, hy + hw * 2.6, th.z - hw * 0.7);
      }
      // the puddle: a ragged round of pigment on the carpet
      if (th.pud <= 0) { batch.hide(q + 6, SEG); continue; }
      const r = (0.045 + th.w * 4.5) * th.pud, rim = j => { const a = (j / SEG) * Math.PI * 2, rr = r * (0.72 + 0.34 * Math.abs(Math.sin(j * 2.3 + th.seed)) + 0.12 * Math.sin(j * 5.1 + th.seed)); return [th.x + Math.cos(a) * rr, th.z + Math.sin(a) * rr]; };
      for (let sg = 0; sg < SEG; sg++) {
        const a = rim(sg), m = rim(sg + 0.5), b = rim(sg + 1);
        batch.put(q + 6 + sg, th.x, fy, th.z, b[0], fy, b[1], m[0], fy, m[1], a[0], fy, a[1]);
      }
    }
    batch.commit(list.length * THREAD_Q);
    dirty = false;
  }

  function update() { if (dirty && list.length) draw(); }
  return { set, play, finish, rest, clear, update, get count() { return list.length; } };
}
