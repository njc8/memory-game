// Frame-time profile of the real game, scene by scene (body of an async function: game, sleep, shot).
//   node tests/smoke.mjs --lane perf5 --port 8152 --out /private/tmp/claude-501/gallery-perf5/<run> --eval tests/perf.eval.js
//   [--query 'perf=desk0,desk3'] (a subset of the story scenes)   [--query 'mode=parkour']   [--query 'mode=host&relay=loopback']
//   [--query 'perfSec=5&perfDpr=1,2']
// Each scene is measured at each device pixel ratio in turn (1 = a plain screen, 2 = a Retina screen: the
// renderer then draws at min(2, config.render.pixelRatioMax), as it would on the Mac's own display).
// Nothing in the game is changed: the profile wraps the calls main.js makes each frame (by property, so the
// wrappers are what it calls), the three.js render calls and the shadow map, requestAnimationFrame, and
// splits the GPU's frame into segments with EXT_disjoint_timer_query_webgl2 (the renderer's own whole-frame
// query is held off while this runs: two TIME_ELAPSED queries cannot be open at once).
// Per scene and ratio it returns, over every frame drawn:
//   interval   ms between frames (vsync; 33 under macOS Low Power Mode's 30 fps cap)
//   main       ms of main-thread work per frame: the frame's rAF callbacks plus the browser's own style,
//              layout and paint after them (to the first task after the frame)
//   js         ms of the rAF callbacks alone
//   gpu        ms the GPU spent on the frame's WebGL work (the sum of its segments)
//   cost       max(main, gpu) per frame: what limits the frame rate once vsync does not
//   cpu        per subsystem {mean, p95, max} ms (the game's own update calls, each render pass on the CPU)
//   gpuBy      per render pass {mean, p95, max} ms on the GPU: shadow, island, view (the office screens'
//              live island), office, hand, post, other
//   calls, tris (island or office pass), built (columns meshed), heapMBs (JS heap growth per second), gcs
//   sat        the real cost of one frame's drawing, which vsync hides: renderer.render run k times back to
//              back with its last draw (the post pass) sent to an offscreen target of the canvas's size, then a
//              pixel read back from it, so the GPU runs flat out and at its full clock; {ms, min} per frame,
//              median and best of 7 batches. The GPU timer above reads the time at whatever clock the GPU
//              chose for a vsync-capped frame, so compare versions by `sat`
//   compiles   shader programs linked while measuring (each one a hitch the first time a look is drawn);
//              the time spent waiting on them is the cpu label 'compile'
const q = new URLSearchParams(location.search);
const MODE = q.get('mode') || 'story';
const SEC = Number(q.get('perfSec')) || 5;
const DPRS = (q.get('perfDpr') || '1,2').split(',').map(Number).filter(n => n > 0);
const PICK = (q.get('perf') || '').split(',').filter(Boolean);
// 'frame': one GPU timer over the whole frame (the default: a timer query boundary can split a render pass
// on the Mac's GPU, so per-pass timing adds cost of its own); 'pass': one per render pass, for attribution
const GPU_MODE = q.get('perfGpu') || 'frame';
const SAT = q.get('perfSat') !== '0';
const R = game.renderer, gl = R.gl, ctx = gl.getContext(), P = game.localPlayer;
const out = { mode: MODE, sec: SEC, ratioMax: game.config.render.pixelRatioMax, size: [innerWidth, innerHeight], scenes: {}, notes: [] };
const until = async (fn, ms = 5000, step = 50) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(step); } return null; };
const r2 = v => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- per-frame records
let recording = false, rec = null, frameId = 0, lastStamp = -1, prevTs = 0;
const frames = [];
const add = (label, ms) => { if (rec) rec.cpu[label] = (rec.cpu[label] || 0) + ms; };
const mc = new MessageChannel(), mainQ = [];
mc.port1.onmessage = () => { const r = mainQ.shift(); if (r) r.main = performance.now() - r.start; };
function beginFrame(ts, t0) {
  pollGpu();
  frameId++;
  const heap = performance.memory ? performance.memory.usedJSHeapSize : 0;
  rec = recording ? { id: frameId, interval: prevTs ? ts - prevTs : 0, start: t0, js: 0, main: 0, cpu: {}, gpu: {}, heap, calls: 0, tris: 0, built: R.chunks.stats.built } : null;
  if (rec) { frames.push(rec); mainQ.push(rec); mc.port2.postMessage(0); }
  prevTs = ts;
}
const rawRAF = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = cb => rawRAF(ts => {
  const t0 = performance.now();
  if (ts !== lastStamp) { lastStamp = ts; beginFrame(ts, t0); }
  const r = rec;
  try { cb(ts); } finally { if (r) r.js += performance.now() - t0; }
});

// ---------------------------------------------------------------- the GPU, in segments
const ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2');
const qBegin = ctx.beginQuery.bind(ctx), qEnd = ctx.endQuery.bind(ctx), qParam = ctx.getQueryParameter.bind(ctx);
const mine = new WeakSet(), pending = [], gpuByFrame = new Map();
let open = null;
if (ext) {
  ctx.beginQuery = (t, qq) => { if (mine.has(qq)) qBegin(t, qq); };
  ctx.endQuery = () => {};
  ctx.getQueryParameter = (qq, p) => (mine.has(qq) ? qParam(qq, p) : (p === ctx.QUERY_RESULT_AVAILABLE ? false : 0));
}
function seg(label) {
  if (!ext) return;
  if (open) { qEnd(ext.TIME_ELAPSED_EXT); pending.push(open); open = null; }
  if (label && rec) { const qq = ctx.createQuery(); mine.add(qq); qBegin(ext.TIME_ELAPSED_EXT, qq); open = { q: qq, label, rec }; }
}
function pollGpu() {
  if (!ext) return;
  const disjoint = ctx.getParameter(ext.GPU_DISJOINT_EXT);
  while (pending.length) {
    const p = pending[0];
    if (!qParam(p.q, ctx.QUERY_RESULT_AVAILABLE)) break;
    const ns = qParam(p.q, ctx.QUERY_RESULT);
    ctx.deleteQuery(p.q); pending.shift();
    if (disjoint) p.rec.disjoint = true;
    else p.rec.gpu[p.label] = (p.rec.gpu[p.label] || 0) + ns / 1e6;
  }
}

// ---------------------------------------------------------------- shader compiles
const rawLink = ctx.linkProgram.bind(ctx), rawPP = ctx.getProgramParameter.bind(ctx);
ctx.linkProgram = p => { if (rec) rec.compiles = (rec.compiles || 0) + 1; const t0 = performance.now(); rawLink(p); add('compile', performance.now() - t0); };
ctx.getProgramParameter = (p, n) => { if (n !== ctx.LINK_STATUS) return rawPP(p, n); const t0 = performance.now(); const v = rawPP(p, n); add('compile', performance.now() - t0); return v; };

// ---------------------------------------------------------------- the render passes
const rawRender = gl.render.bind(gl);
let outer = null;
function passOf(scene) {
  const t = gl.getRenderTarget();
  if (!t) return 'post';
  if (scene === R.scene) return R.islandView && t.texture === R.islandView.texture ? 'view' : 'island';
  if (scene === R.officeScene) return 'office';
  if (scene === R.handScene) return 'hand';
  return 'other';
}
const perPass = GPU_MODE === 'pass';
gl.render = (scene, camera) => {
  const label = passOf(scene), t0 = performance.now();
  if (perPass) { seg(label); outer = label; }
  rawRender(scene, camera);
  if (perPass) { seg(null); outer = null; }
  add('render:' + label, performance.now() - t0);
  if (rec && (label === 'island' || label === 'office')) { rec.calls += gl.info.render.calls; rec.tris += gl.info.render.triangles; }
};
const sm = gl.shadowMap, rawShadow = sm.render.bind(sm);
sm.render = (lights, scene, camera) => {
  if (!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate) || !lights.length) return rawShadow(lights, scene, camera);
  const t0 = performance.now(), back = outer;
  if (perPass) seg('shadow');
  rawShadow(lights, scene, camera);
  if (perPass) seg(back);
  add('shadow', performance.now() - t0);
};

// ---------------------------------------------------------------- the game's own calls
const wrapped = new WeakMap();
function wrap(obj, name, label) {
  if (!obj || typeof obj[name] !== 'function') return;
  let set = wrapped.get(obj);
  if (!set) { set = new Set(); wrapped.set(obj, set); }
  if (set.has(name)) return;
  set.add(name);
  const fn = obj[name];
  obj[name] = function (...a) { const t0 = performance.now(); try { return fn.apply(this, a); } finally { add(label, performance.now() - t0); } };
}
function wrapAll() {
  const g = game, o = g.office;
  wrap(g.story, 'update', 'story');
  wrap(o, 'update', 'office');
  if (o) { wrap(o.haunt, 'update', 'haunt'); wrap(o.errand, 'update', 'errand'); }
  wrap(g.cinema, 'update', 'cinema');
  wrap(g.walker, 'update', 'walker');
  wrap(g.controller, 'update', 'controller');
  wrap(g.controller, 'placeCamera', 'controller');
  wrap(g.interaction, 'update', 'interaction');
  wrap(g.net, 'update', 'net');
  wrap(g.parkour, 'update', 'parkour');
  wrap(g.hand, 'update', 'hand');
  wrap(R, 'update', 'renderer.update');
  if (!wrapped.has(R) || !wrapped.get(R).has('render')) {
    // the whole frame's GPU work is what renderer.render submits
    const fn = R.render;
    R.render = function (...a) { if (!perPass) seg('frame'); try { return fn.apply(this, a); } finally { if (!perPass) seg(null); } };
  }
  wrap(R, 'render', 'renderer.render');
  wrap(R.chunks, 'update', 'chunks');
  wrap(g.desktop, 'update', 'desktop');
  wrap(g.hud, 'update', 'hud');
  wrap(g.notes, 'update', 'notes');
  wrap(g.storyUi, 'update', 'storyUi');
  wrap(g.officeUi, 'update', 'officeUi');
  wrap(g.audio, 'update', 'audio');
  wrap(g.entities, 'update', 'entities');
  wrap(g.time, 'update', 'time');
  wrap(g.light, 'onBlockChanged', 'light');
  wrap(g.light, 'computeAll', 'light');
}
wrapAll();

// ---------------------------------------------------------------- measuring
const pct = (s, p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
const sum3 = a => { const s = [...a].sort((x, y) => x - y); return s.length ? { median: r2(pct(s, 0.5)), p95: r2(pct(s, 0.95)), max: r2(s[s.length - 1]) } : null; };
const mean3 = a => { const s = [...a].sort((x, y) => x - y); return s.length ? { mean: r2(s.reduce((x, y) => x + y, 0) / s.length), p95: r2(pct(s, 0.95)), max: r2(s[s.length - 1]) } : null; };
async function measure(sec = SEC) {
  wrapAll();
  frames.length = 0;
  recording = true;
  await sleep(sec * 1000);
  recording = false;
  await sleep(250);                                     // the last GPU results come back
  for (let i = 0; i < 4; i++) { pollGpu(); await new Promise(r => rawRAF(r)); }
  const F = frames.slice(1).filter(f => f.main > 0);    // the first one started before the clock did
  const G = F.filter(f => !f.disjoint && Object.keys(f.gpu).length);
  const gpuTot = f => Object.values(f.gpu).reduce((x, y) => x + y, 0);
  const cpuLabels = [...new Set(F.flatMap(f => Object.keys(f.cpu)))];
  const gpuLabels = [...new Set(G.flatMap(f => Object.keys(f.gpu)))];
  const cpu = {}, gpuBy = {};
  for (const l of cpuLabels) cpu[l] = mean3(F.map(f => f.cpu[l] || 0));
  for (const l of gpuLabels) gpuBy[l] = mean3(G.map(f => f.gpu[l] || 0));
  let grow = 0, gcs = 0;
  for (let i = 1; i < F.length; i++) { const d = F[i].heap - F[i - 1].heap; if (d > 0) grow += d; else if (d < -2e5) gcs++; }
  const secs = F.length ? (F[F.length - 1].start - F[0].start) / 1000 : 1;
  const top = Object.entries(cpu).filter(([l]) => !/^renderer\.(update|render)$/.test(l)).sort((a, b) => b[1].mean - a[1].mean).slice(0, 6).map(([l, v]) => l + ' ' + v.mean);
  return {
    frames: F.length, fps: r2(F.length / secs),
    interval: sum3(F.map(f => f.interval)), main: sum3(F.map(f => f.main)), js: sum3(F.map(f => f.js)),
    gpu: G.length ? sum3(G.map(gpuTot)) : null, gpuFrames: G.length,
    cost: sum3(F.map(f => Math.max(f.main, f.disjoint ? 0 : gpuTot(f)))),
    calls: sum3(F.map(f => f.calls)), tris: Math.round(F.reduce((s, f) => s + f.tris, 0) / Math.max(1, F.length)),
    built: F.length ? F[F.length - 1].built - F[0].built : 0,
    heapMBs: r2(grow / 1e6 / secs), gcs, compiles: F.reduce((s, f) => s + (f.compiles || 0), 0),
    top, cpu, gpuBy,
  };
}
const THREE = await import('three');
let satOut = null;
const satPx = new Uint8Array(4);
async function saturate(batches = 7, k = 16) {
  // the renderer's own frame k times over, its last draw (the post pass to the screen) sent to a target of the
  // canvas's size instead, then one pixel read back from it: the wall time of k frames with the GPU flat out
  const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight;
  if (!satOut || satOut.width !== w || satOut.height !== h) { if (satOut) satOut.dispose(); satOut = new THREE.WebGLRenderTarget(w, h); }
  const setRT = gl.setRenderTarget;
  const times = [];
  let warm = 0;
  for (let b = 0; b < batches + 1; b++) {
    await new Promise(r => rawRAF(() => setTimeout(r, 0)));      // between the game's frames
    gl.setRenderTarget = function (t, ...a) { return setRT.call(this, t || satOut, ...a); };
    try {
      gl.readRenderTargetPixels(satOut, 0, 0, 1, 1, satPx);
      // the first batch runs half a second, so the GPU has raised its clock before anything counts
      if (!b) { const t0 = performance.now(); while (performance.now() - t0 < 500) { for (let i = 0; i < 4; i++) R.render(0); gl.readRenderTargetPixels(satOut, 0, 0, 1, 1, satPx); warm += 4; } continue; }
      const t0 = performance.now();
      for (let i = 0; i < k; i++) R.render(0);
      gl.readRenderTargetPixels(satOut, 0, 0, 1, 1, satPx);
      times.push((performance.now() - t0) / k);
    } finally { gl.setRenderTarget = setRT; gl.setRenderTarget(null); }
  }
  times.sort((x, y) => x - y);
  return { k, ms: r2(times[Math.floor(times.length / 2)]), min: r2(times[0]), warm };
}
// a scene: set it up, then for each ratio: prepare (a walk restarts from its start), measure, screenshot
const effRatio = d => Math.min(d, game.config.render.pixelRatioMax);
async function scene(name, setup, each) {
  if (PICK.length && !PICK.includes(name)) return;
  const res = {};
  try {
    const t0 = performance.now();
    const ctxS = (await setup()) || {};
    res.setupMs = Math.round(performance.now() - t0);
    for (const d of DPRS) {
      R.setPixelRatio(effRatio(d));
      let stop = null;
      if (each) stop = await each(ctxS, d);
      await sleep(400);
      res['dpr' + d] = await measure();
      if (SAT) res['dpr' + d].sat = await saturate();
      if (typeof stop === 'function') await stop();
      await shot('perf-' + name + '-dpr' + d);
    }
  } catch (e) { res.error = String(e && e.stack || e); }
  out.scenes[name] = res;
}
const hold = async (code, on) => __input(on ? 'keydown' : 'keyup', code);
// walk: hold W, turning a little every 1.2 s, until stopped
function walker(turn = 0.35) {
  let alive = true;
  const it = (async () => {
    await hold('KeyW', true);
    while (alive) { await sleep(1200); if (!alive) break; P.yaw += turn; }
    await hold('KeyW', false);
  })();
  return async () => { alive = false; await it; };
}
const story = game.story, S = story && story.debug;
const toPlay = async () => {
  // through the office stretch, the arrival and the window, and the dive into the island
  const seen = [];
  const there = () => game.layer === 'game' && story.state.step === 'play' && !(game.cinema && game.cinema.active);
  for (let i = 0; i < 240 && !there(); i++) {
    const st = story.state.step;
    if (seen[seen.length - 1] !== st) seen.push(st);
    if (st === 'office') S.office(); else if (st === 'window') S.play(); else if (st !== 'play') S.skip();
    await sleep(500);
  }
  out.notes.push('steps: ' + seen.join(' > ') + ' > ' + story.state.step + ' / ' + game.layer);
  return there();
};
const place = (x, y, z, yaw, pitch = 0) => { const b = P.body; b.pos.x = x; b.pos.y = y; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0; P.yaw = yaw; P.pitch = pitch; };
const surfaceY = (x, z) => game.world.topY(Math.floor(x), Math.floor(z)) + 1;

// ================================================================ story
if (MODE === 'story' && story) {
  await scene('desk0', async () => { S.goto(1); await sleep(3000); return {}; });
  await scene('desk3', async () => { S.goto(4); await sleep(3000); return {}; });
  await scene('walk3', async () => {
    if (game.walker.posture !== 'standing') await game.walker.standUp();
    await sleep(800);
    return { yaw: game.walker.yaw, x: game.walker.pos.x, z: game.walker.pos.z };
  }, async (c, d) => {
    game.walker.yaw = c.yaw + (d > 1 ? Math.PI : 0);
    let alive = true;
    const it = (async () => { await hold('KeyW', true); while (alive) { await sleep(1500); if (alive) game.walker.yaw += 1.4; } await hold('KeyW', false); })();
    return async () => { alive = false; await it; };
  });
  await scene('arrival', async () => {
    if (game.walker.posture === 'standing') await game.walker.sitDown();
    return {};
  }, async () => { S.arrival(3); await until(() => R.islandView.on, 8000); return null; });
  await scene('meadow', async () => {
    S.goto(1); await sleep(1500);
    const ok = await toPlay();
    out.notes.push('meadow reached play: ' + ok);
    await sleep(1500);
    game.time.t = 1 / 3;
    return { x: P.body.pos.x, y: P.body.pos.y, z: P.body.pos.z, yaw: P.yaw };
  }, async (c, d) => {
    place(c.x, c.y, c.z, c.yaw + (d > 1 ? Math.PI / 2 : 0));
    await sleep(300);
    return walker();
  });
  await scene('fight', async () => {
    S.goto(4); await sleep(1500);
    const ok = await toPlay();
    out.notes.push('fight reached play: ' + ok);
    game.authority.setSlot(P.id, P.inventory.selected, 'wood_sword');
    const guard = setInterval(() => { if (!P.dead && P.health < P.maxHealth) P.health = P.maxHealth; }, 100);
    const KINDS = ['zombie', 'skeleton', 'spider', 'blot'];
    const monsters = () => game.entities.list.filter(e => KINDS.includes(e.type) && !e.dying && !e.gone);
    if (!(await until(() => monsters().length >= 10, 15000))) {
      out.notes.push('fight: the story sent ' + monsters().length + ' monsters; the horde is asked for directly');
      game.time.t = 0.8;
      game.entities.horde({ types: KINDS, alive: 14, around: { x: P.body.pos.x, z: P.body.pos.z }, ring: [9, 20] });
      await until(() => monsters().length >= 10, 15000);
    }
    out.notes.push('fight monsters: ' + monsters().length + ', night ' + game.time.isNight());
    return { guard, monsters };
  }, async c => {
    // keep looking at the nearest monster
    let alive = true;
    const it = (async () => {
      while (alive) {
        const m = c.monsters().sort((a, b) => Math.hypot(a.body.pos.x - P.body.pos.x, a.body.pos.z - P.body.pos.z) - Math.hypot(b.body.pos.x - P.body.pos.x, b.body.pos.z - P.body.pos.z))[0];
        if (m) P.yaw = Math.atan2(-(m.body.pos.x - P.body.pos.x), -(m.body.pos.z - P.body.pos.z));
        await sleep(500);
      }
    })();
    return async () => { alive = false; await it; };
  });
}

// ================================================================ parkour
if (MODE === 'parkour' && game.parkour) {
  const pk = game.parkour;
  await scene('pk-tree', async () => { pk.teleport(2); await sleep(1500); return {}; }, async () => { pk.teleport(2); P.pitch = 0.15; await sleep(300); return null; });
  await scene('pk-summit', async () => ({}), async () => {
    pk.restart(); pk.teleport(7); await sleep(600);
    const s = pk.course.summit; place(s.x, s.y, s.z, P.yaw, -0.1);
    if (!pk.finish()) out.notes.push('summit: finish() refused');
    await sleep(200);
    return null;
  });
}

// ================================================================ multiplayer (host)
if (MODE === 'host') {
  await scene('host', async () => { await sleep(1500); return { x: P.body.pos.x, y: P.body.pos.y, z: P.body.pos.z, yaw: P.yaw }; }, async (c, d) => {
    place(c.x, c.y, c.z, c.yaw + (d > 1 ? Math.PI / 2 : 0)); await sleep(300); return walker();
  });
}

R.setPixelRatio(effRatio(1));
return out;
