// Proof that a speed-up leaves the picture as it was, and what it buys (body of an async function: game, sleep, shot).
//   node tests/smoke.mjs --lane perf5 --port 8152 --out /private/tmp/claude-501/gallery-perf5/<run> --eval tests/perf-look.eval.js
//   [--query 'look=shader&ratio=1.25']  (story mode: the office, the island by day, at night, in a cave)
//   [--query 'look=shader&mode=parkour']  [--query 'look=shader&mode=host&relay=loopback']
// The game is frozen (every update is handed dt 0, so time, creatures, the hand and the shader clock stand
// still), then for each scene the same frame is drawn with the change switched off ('before') and on
// ('after') in this page:
//   pixels   the canvas read back right after each frame: maxDiff (largest channel difference, 0..255),
//            meanDiff, over1 / over3 (pixels with any channel off by more than 1 / 3), of n pixels, leaving
//            out the `masked` pixels that change by themselves between two frames of the same side (a
//            sheep's fleece speckles on a clock of its own); `unmasked` is the same over every pixel
//   shots    perf-look-<scene>-before.png / -after.png (the page as shown)
//   speed    offscreen throughput of what the change touches, rounds interleaved so a GPU clock that wanders
//            moves both alike: ms per pass, median of the rounds, before and after
// Changes ('look'):
//   shader   the memory material works out its paint and its pencil lines only where they show
//            (materials.js MEM_NEED: before = define MEM_NEED(c) as true)
//   resolve  the frame's multisampled target resolved once, colour only (msaa.js); before = the same draws
//            into a three.js multisampled render target, resolved by three after each render (colour and
//            depth), as the renderer did before; it is drawn over the renderer's frame in the same task.
//            Speed: the whole frame offscreen (world, hand or office, resolve, post pass), shadows held.
//   post     the post pass reads the paper's grain and its edge of vision from a float target worked out
//            once per size (post.js); before = define PAPER_INLINE (worked out every frame, as before).
//            Speed: the post pass alone, offscreen.
//   all      every change at once: before = the full shader, the paper inline and three's resolves, after =
//            the frame as drawn now. Speed: the whole frame offscreen (world, hand or office, resolve, post),
//            shadows held. Drawn in one page in interleaved rounds, this is the fair before and after on a
//            shared Mac, where another page using the GPU can slow any one run by half.
const THREE = await import('three');
const q = new URLSearchParams(location.search);
const MODE = q.get('mode') || 'story';
const LOOK = q.get('look') || 'shader';
const RATIO = Number(q.get('ratio')) || 1;
const ONLY = (q.get('scenes') || '').split(',').filter(Boolean);
const R = game.renderer, gl = R.gl, ctx = gl.getContext(), P = game.localPlayer, S = game.story && game.story.debug;
const { createMsaa } = await import('/src/render/msaa.js');
const out = { mode: MODE, look: LOOK, ratio: RATIO, scenes: {}, notes: [] };
const r2 = v => Math.round(v * 100) / 100;
const until = async (fn, ms = 5000, step = 50) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(step); } return null; };
const frames = n => new Promise(res => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
R.setPixelRatio(RATIO);

// ---------------------------------------------------------------- freezing
let frozen = false;
function freezeCall(obj, name) {
  if (!obj || typeof obj[name] !== 'function' || obj[name].__frozen) return;
  const fn = obj[name];
  obj[name] = function (dt, ...a) { return fn.call(this, frozen ? 0 : dt, ...a); };
  obj[name].__frozen = true;
}
function freezeAll() {
  const g = game, o = g.office;
  for (const m of [g.story, o, o && o.haunt, o && o.errand, g.cinema, g.walker, g.controller, g.hand, R, g.desktop, g.entities, g.time, g.parkour, g.net, g.storyUi, g.officeUi, g.hud, g.notes]) freezeCall(m, 'update');
  freezeCall(g.controller, 'placeCamera');
  if (g.parkour && g.parkour.fireworks) freezeCall(g.parkour.fireworks, 'update');
}

// ---------------------------------------------------------------- reading the frame back
let want = null, redraw = null;
const rawRender = R.render;
R.render = function (...a) {
  const r = rawRender.apply(this, a);
  if (redraw) redraw();
  if (want) {
    const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.state.bindFramebuffer(ctx.FRAMEBUFFER, null);
    ctx.readPixels(0, 0, w, h, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
    const k = want; want = null; k({ w, h, px });
  }
  return r;
};
const grab = () => new Promise(res => { want = res; });
// mask: pixels that change by themselves from frame to frame (a sheep's fleece speckles on its own clock)
function moving(...grabs) {
  const n = grabs[0].w * grabs[0].h, m = new Uint8Array(n);
  for (let g = 1; g < grabs.length; g++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) if (grabs[g].px[i * 4 + c] !== grabs[0].px[i * 4 + c]) m[i] = 1;
  return m;
}
function diff(a, b, mask) {
  if (a.w !== b.w || a.h !== b.h) return { error: 'sizes differ' };
  let max = 0, sum = 0, over1 = 0, over3 = 0, masked = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const n = a.w * a.h;
  for (let i = 0; i < n; i++) {
    if (mask && mask[i]) { masked++; continue; }
    let m = 0;
    for (let c = 0; c < 3; c++) { const d = Math.abs(a.px[i * 4 + c] - b.px[i * 4 + c]); sum += d; if (d > m) m = d; }
    if (m > max) max = m;
    if (m > 1) { over1++; const x = i % a.w, y = a.h - 1 - Math.floor(i / a.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (m > 3) over3++;
  }
  return { n: n - masked, masked, maxDiff: max, meanDiff: +(sum / ((n - masked) * 3)).toFixed(4), over1, over3, box: over1 ? [x0, y0, x1, y1] : null };
}

// ---------------------------------------------------------------- the changes, before and after
function memMaterials() {
  const list = new Set([...Object.values(R.materials || {}), ...Object.values(R.officeMaterials || {})]);
  // anything else drawn with the memory material's program (effects, the office's props)
  for (const s of [R.scene, R.officeScene]) s && s.traverse(o => { const m = o.material; if (m && m.customProgramCacheKey && /lantern-memory/.test(m.customProgramCacheKey())) list.add(m); });
  return [...list];
}
function setShader(full) {
  for (const m of memMaterials()) {
    if (!m.__perfOrig) { m.__perfOrig = m.onBeforeCompile; m.__perfKey = m.customProgramCacheKey; }
    if (full) {
      m.onBeforeCompile = (sh, r) => { m.__perfOrig(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#ifndef MEM_NEED', '#define MEM_NEED(c) true\n#ifndef MEM_NEED'); };
      m.customProgramCacheKey = () => m.__perfKey() + '|mem-need-all';
    } else { m.onBeforeCompile = m.__perfOrig; m.customProgramCacheKey = m.__perfKey; }
    m.needsUpdate = true;
  }
}
// the frame as the renderer draws it (renderer.js render()), into a target handle; the post pass from a texture
let postScene = null, postCam = null;
const glRender = gl.render.bind(gl);
gl.render = (scene, cam) => { if (!gl.getRenderTarget()) { postScene = scene; postCam = cam; } return glRender(scene, cam); };
function drawWorld(handle) {
  gl.setRenderTarget(handle);
  if (R.layer === 'office') {
    if (R.reveal > 0) {
      glRender(R.scene, R.camera);
      const bg = R.officeScene.background;
      R.officeScene.background = null; gl.autoClear = false;
      glRender(R.officeScene, R.camera);
      gl.autoClear = true; R.officeScene.background = bg;
    } else glRender(R.officeScene, R.camera);
  } else {
    glRender(R.scene, R.camera);
    gl.autoClear = false; gl.clearDepth(); glRender(R.handScene, R.handCamera); gl.autoClear = true;
  }
}
function postFrom(tex, to) {
  const u = postScene.children[0].material.uniforms.tCol, keep = u.value;
  u.value = tex; gl.setRenderTarget(to); glRender(postScene, postCam); u.value = keep;
  gl.setRenderTarget(null);
}
let oldRT = null, newMsaa = null, postOut = null;
const held = fn => { const sm = gl.shadowMap, auto = sm.autoUpdate; sm.autoUpdate = false; fn(); sm.autoUpdate = auto; };
function oldFrame(to) {
  const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight;
  if (!oldRT || oldRT.width !== w || oldRT.height !== h) { if (oldRT) oldRT.dispose(); oldRT = new THREE.WebGLRenderTarget(w, h, { samples: 4 }); }
  held(() => drawWorld(oldRT));
  postFrom(oldRT.texture, to);
}
function newFrame(to) {
  if (!newMsaa) newMsaa = createMsaa(gl, 4);
  newMsaa.setSize(ctx.drawingBufferWidth, ctx.drawingBufferHeight);
  held(() => drawWorld(newMsaa.target));
  newMsaa.resolve();
  postFrom(newMsaa.texture, to);
}
function framePass(side) {
  const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight;
  if (!postOut || postOut.width !== w || postOut.height !== h) { if (postOut) postOut.dispose(); postOut = new THREE.WebGLRenderTarget(w, h); }
  (side === 'before' ? oldFrame : newFrame)(postOut);
}
function setPostInline(on) {
  const m = postScene.children[0].material, has = !!(m.defines && 'PAPER_INLINE' in m.defines);
  if (has === on) return;
  m.defines = on ? { PAPER_INLINE: '' } : {};
  m.needsUpdate = true;
}
function postPass() {
  const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight;
  if (!postOut || postOut.width !== w || postOut.height !== h) { if (postOut) postOut.dispose(); postOut = new THREE.WebGLRenderTarget(w, h); }
  gl.setRenderTarget(postOut); glRender(postScene, postCam); gl.setRenderTarget(null);
}
const CHANGES = {
  shader: { before: () => setShader(true), after: () => setShader(false) },
  resolve: { before: () => { redraw = () => oldFrame(null); }, after: () => { redraw = null; }, pass: framePass, sync: () => postOut },
  post: { before: () => setPostInline(true), after: () => setPostInline(false), pass: postPass, sync: () => postOut },
  all: {
    before: () => { setShader(true); setPostInline(true); redraw = () => oldFrame(null); },
    after: () => { setShader(false); setPostInline(false); redraw = null; },
    pass: framePass, sync: () => postOut,
  },
};
const change = CHANGES[LOOK];
if (!change) return { error: 'no change ' + LOOK };

// ---------------------------------------------------------------- speed: the scene pass offscreen
let target = null;
const tiny = new Uint8Array(4);
function scenePass() {
  const office = R.layer === 'office';
  const scene = office ? R.officeScene : R.scene;
  if (!target || target.width !== ctx.drawingBufferWidth || target.height !== ctx.drawingBufferHeight) {
    if (target) target.dispose();
    target = new THREE.WebGLRenderTarget(ctx.drawingBufferWidth, ctx.drawingBufferHeight, { samples: 4 });
  }
  const sm = gl.shadowMap, auto = sm.autoUpdate;
  sm.autoUpdate = false; sm.needsUpdate = !office;
  gl.setRenderTarget(target); gl.render(scene, R.camera); gl.setRenderTarget(null);
  sm.autoUpdate = auto;
}
async function speed(rounds = 7, n = 12) {
  const res = { before: [], after: [] };
  let paused = true;
  const loop = R.render;
  R.render = function (...a) { if (!paused) return loop.apply(this, a); };
  for (let r = 0; r < rounds; r++) {
    for (const side of (r % 2 ? ['after', 'before'] : ['before', 'after'])) {
      change[side]();
      const pass = change.pass ? () => change.pass(side) : scenePass, sync = () => gl.readRenderTargetPixels(change.sync ? change.sync() : target, 0, 0, 1, 1, tiny);
      pass(); sync();        // compile, settle
      const t0 = performance.now();
      for (let i = 0; i < n; i++) pass();
      sync();
      res[side].push((performance.now() - t0) / n);
      await sleep(20);
    }
  }
  R.render = loop;
  change.after();
  const med = a => r2([...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]);
  return { before: med(res.before), after: med(res.after), gain: r2(1 - med(res.after) / med(res.before)) };
}

async function prove(name) {
  if (ONLY.length && !ONLY.includes(name)) return;
  freezeAll();
  frozen = true;
  await frames(4);
  const res = { calls: R.stats.calls, layer: R.layer };
  change.before(); await frames(4);
  const a = await grab(); await shot('perf-look-' + name + '-before');
  const a2 = await grab();
  change.after(); await frames(4);
  const b = await grab(); await shot('perf-look-' + name + '-after');
  const b2 = await grab();
  const mask = moving(a, a2, b2), mb = moving(b, b2);
  res.pixels = diff(a, b, mask.map((v, i) => v | mb[i]));
  res.unmasked = diff(a, b);
  res.speed = await speed();
  frozen = false;
  out.scenes[name] = res;
}

// ---------------------------------------------------------------- scenes
const toPlay = async () => {
  const there = () => game.layer === 'game' && game.story.state.step === 'play' && !(game.cinema && game.cinema.active);
  for (let i = 0; i < 240 && !there(); i++) {
    const st = game.story.state.step;
    if (st === 'office') S.office(); else if (st === 'window') S.play(); else if (st !== 'play') S.skip();
    await sleep(500);
  }
  return there();
};
if (MODE === 'story' && S) {
  S.goto(4); await sleep(3500);
  await prove('office');
  if (LOOK === 'resolve') {
    // the walls peeling away: the island first, then the office over it with the depth kept
    game.office.props.peel(0.4); await sleep(1500);
    await prove('reveal');
    game.office.props.peel(0); await sleep(500);
  }
  S.goto(1); await sleep(1500);
  out.notes.push('island reached: ' + await toPlay());
  game.time.t = 1 / 3; await sleep(2500);
  await prove('day');
  // look out over the far sketch, then down at the painted ground at your feet
  P.pitch = 0.05; await sleep(600);
  await prove('day-far');
  // the sun at the horizon: its shadow has faded to nothing (uShadowK 0)
  game.time.t = 0.665; await sleep(2500);
  out.notes.push('dusk: the sun at ' + game.time.t + ', shadows ' + (R.gl.shadowMap.autoUpdate ? 'drawn' : 'faded out'));
  await prove('dusk');
  game.time.t = 0.82; await sleep(2500);
  await prove('night');
  // a cave: the deepest open air under the surface within reach
  const W = game.world, px = Math.floor(P.body.pos.x), pz = Math.floor(P.body.pos.z);
  let cave = null;
  for (let r = 4; r < 60 && !cave; r += 2) for (let a = 0; a < 16 && !cave; a++) {
    const x = px + Math.round(Math.cos(a / 16 * 6.283) * r), z = pz + Math.round(Math.sin(a / 16 * 6.283) * r), top = W.topY(x, z);
    for (let y = top - 6; y > 4; y--) if (W.get(x, y, z) === 0 && W.get(x, y + 1, z) === 0 && W.get(x, y - 1, z) !== 0 && game.light.getSky(x, y + 1, z) < 4) { cave = { x: x + 0.5, y, z: z + 0.5 }; break; }
  }
  if (cave) {
    game.time.t = 1 / 3;
    Object.assign(P.body.pos, cave); P.body.vel.x = P.body.vel.y = P.body.vel.z = 0; P.pitch = -0.2;
    await sleep(2500);
    await prove('cave');
  } else out.notes.push('no cave found');
}
if (MODE === 'parkour' && game.parkour) {
  game.parkour.teleport(2); await sleep(2500);
  await prove('pk-tree');
  game.parkour.teleport(7); await sleep(2500);
  await prove('pk-summit');
}
if (MODE === 'host') {
  await sleep(2500);
  await prove('host');
}
return out;
