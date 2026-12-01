// Other climbers as ghosts on the parkour course, end to end, for
//   node tests/smoke.mjs --lane ghosts5 --port 8151 --relay --query 'mode=parkour&name=Ada' --eval tests/parkour-ghosts.eval.js --out <dir>
// and with no relay at all (the plain static server):
//   node tests/smoke.mjs --lane ghosts5 --port 8151 --query 'mode=parkour&name=Ada&expect=alone' --eval tests/parkour-ghosts.eval.js --out <dir>
// With the relay: this page is Ada; Sam and Kit are two more parkour pages in small iframes, every page in the
// relay's PARKOUR peer room over real WebSockets. Each sees the others as ghosts; Sam walking is drawn smoothly
// on Ada's page; names float over heads; Ada walks straight through Kit's ghost with real keys; Kit reaching
// the trophy gets a star; Ada's prize card lists who else made it, with times; a page closing takes its ghost
// away; then ten ghosts at once for the cost per frame. Alone: no ghosts, nothing under the clock, the climb as
// before. Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => { log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); return ok; };
const until = async (fn, ms = 8000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const frames = n => new Promise(res => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const r2 = v => Math.round(v * 100) / 100;
const g = game, pk = g.parkour, run = pk.run, me = g.localPlayer, CP = pk.course.checkpoints;
const alone = new URLSearchParams(location.search).get('expect') === 'alone';
const gh = pk.ghosts;

check('ghosts: the parkour page made them', !!gh && typeof gh.update === 'function', { ghosts: !!gh });
check('ghosts: your name comes from the URL', gh.name === 'Ada', gh.name);
check('ghosts: not entities, so nothing can hit, push or pick them', g.entities.list.every(e => e.type === 'sheep'), g.entities.list.map(e => e.type));
check('ghosts: drawn after the course, see-through, depth pass first', gh.meshes.length === 2 && gh.meshes[0].renderOrder < gh.meshes[1].renderOrder
  && gh.meshes[0].renderOrder > 2 && gh.meshes.every(m => m.material.transparent) && gh.meshes[0].material.colorWrite === false && gh.meshes[1].material.depthWrite === false);

// ============================================================================================ alone
if (alone) {
  await sleep(3000);
  check('alone: no relay found, nothing opened', gh.presence === null && gh.count === 0, { presence: gh.presence && gh.presence.status });
  check('alone: nothing under the clock', pk.ui.othersText === '' && document.querySelector('.pk-others').hidden);
  check('alone: no ghosts drawn, no names', gh.meshes.every(m => !m.visible && m.count === 0) && !document.querySelector('.pk-ghost-name'));
  pk.teleport(2);
  check('alone: the climb is as before', !!(await until(() => run.checkpoint === 2, 3000)), { cp: run.checkpoint });
  pk.restart();
  await sleep(400);
  await shot('ghosts-alone');
  return log;
}

// ============================================================================================ together
await until(() => gh.presence && gh.presence.status === 'open', 6000);
check('relay: Ada is in the PARKOUR room', gh.presence && gh.presence.status === 'open' && /\/relay/.test(gh.presence.url), gh.presence && { status: gh.presence.status, url: gh.presence.url });

// two more climbers, each a whole parkour page of its own
async function climber(name, side) {
  const f = document.createElement('iframe');
  f.style.cssText = `position:fixed;bottom:0;${side}:0;width:256px;height:160px;border:0;z-index:20`;
  f.src = '/?debug&mode=parkour&name=' + name;
  document.body.appendChild(f);
  const cg = await until(() => { const x = f.contentWindow && f.contentWindow.__game; return x && x.parkour && x.mode === 'title' && x; }, 40000, 100);
  if (cg) cg.debugPlay();
  return { f, cw: f.contentWindow, g: cg, name };
}
const sam = await climber('Sam', 'right'), kit = await climber('Kit', 'left');
check('climbers: Sam and Kit boot their own parkour pages', !!sam.g && !!kit.g && sam.g.parkour.ghosts.name === 'Sam' && kit.g.parkour.ghosts.name === 'Kit');
if (!sam.g || !kit.g) return log;
const hideFrames = on => { for (const c of [sam, kit]) if (c.f.isConnected) c.f.style.opacity = on ? '0' : '1'; };
async function photo(name) { hideFrames(true); await frames(2); await shot(name); hideFrames(false); }

const ghostOf = name => [...gh.ghosts.values()].find(x => x.name === name && !x.gone);
const everyone = [g, sam.g, kit.g];
check('relay: every page sees the other two', !!(await until(() => everyone.every(x => x.parkour.ghosts.count === 2), 10000)), everyone.map(x => x.parkour.ghosts.count));
check('clock: "2 others climbing" under the clock', !!(await until(() => pk.ui.othersText === '2 others climbing', 2000)) && !document.querySelector('.pk-others').hidden, pk.ui.othersText);

function place(c, x, y, z, yaw, pitch = -0.1) {
  const p = c.localPlayer, b = p.body;
  b.pos.x = x; b.pos.y = y; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0; b.onGround = true;
  p.yaw = yaw; p.pitch = pitch;
}
const key = (c, type, code) => c.cw.document.dispatchEvent(new c.cw.KeyboardEvent(type, { code, key: code === 'KeyW' ? 'w' : code, bubbles: true }));

// ---- on the course: Ada on the start pad, Sam and Kit on the garden stones ahead, facing her
const pad = CP[0];
place(g, pad.x, pad.y, pad.z, 0, -0.16);
place(sam.g, 128.5, 22, 150.5, Math.PI);
place(kit.g, 127.6, 22, 147.6, Math.PI - 0.5, 0.3);
await sleep(1200);
const S = ghostOf('Sam'), K = ghostOf('Kit');
check('ghosts: Sam and Kit stand where they stand', !!S && !!K && Math.hypot(S.x - 128.5, S.z - 150.5) < 0.2 && Math.abs(S.y - 22) < 0.2 && Math.hypot(K.x - 127.6, K.z - 147.6) < 0.2,
  S && K && { sam: [r2(S.x), r2(S.y), r2(S.z)], kit: [r2(K.x), r2(K.y), r2(K.z)], samPage: ['x', 'y', 'z'].map(k => r2(sam.g.localPlayer.body.pos[k])) });
check('ghosts: fully faded in, at the ghost opacity', S && K && S.alpha === 1 && K.alpha === 1 && gh.meshes[1].count === 2, S && { alpha: [S.alpha, K.alpha], drawn: gh.meshes[1].count });
check('ghosts: each in its own scarf colour, facing the way it faces', S && K && S.scarf !== K.scarf && Math.abs(S.yaw - Math.PI) < 0.05, S && { sam: S.scarf, kit: K.scarf, yaw: r2(S.yaw) });
check('ghosts: Kit\'s head follows Kit\'s look up', K && K.head > 0.2, K && r2(K.head));
// names over heads, in the handwriting
{
  const rect = S && S.el.getBoundingClientRect();
  const v = new (g.renderer.camera.position.constructor)(S.x, S.y + 1.8, S.z);
  const pr = g.renderer.project(v);
  check('names: Sam\'s name shows over Sam\'s head', S && +S.el.style.opacity > 0.8 && S.text.textContent === 'Sam' && rect.bottom <= pr.y + 4 && Math.abs((rect.left + rect.right) / 2 - pr.x) < 30,
    S && { op: S.el.style.opacity, bottom: Math.round(rect.bottom), head: [Math.round(pr.x), Math.round(pr.y)] });
  check('names: in the handwriting', /Caveat/.test(getComputedStyle(S.el).fontFamily));
}
await photo('ghosts-01-on-the-course');

// ---- Sam walks away along flat ground (real keys in his page): Ada's ghost of him moves smoothly
const W = g.world, { BLOCKS } = await import('/src/world/blocks.js');
const solid = id => !!(BLOCKS[id] && BLOCKS[id].solid);
let lane = null;
for (let x = 121; x <= 125 && !lane; x++) {
  const y0 = W.topY(x, 151);
  let flat = true;
  for (let z = 152; z >= 140; z--) if (W.topY(x, z) !== y0 || solid(W.get(x, y0 + 1, z)) || solid(W.get(x, y0 + 2, z))) flat = false;
  if (flat) lane = { x: x + 0.5, y: y0 + 1 };
}
check('a stretch of flat ground beside the stones', !!lane, lane);
if (lane) {
  place(g, lane.x, lane.y, 155.5, 0, -0.2);
  place(sam.g, lane.x, lane.y, 151.5, 0);
  await sleep(900);
  key(sam, 'keydown', 'KeyW');
  await sleep(450);                                    // up to walking pace, and the ghost's delay behind
  const samples = [];
  await new Promise(res => {
    const t0 = performance.now();
    (function f() {
      const s = ghostOf('Sam');
      if (s && (!samples.length || s.at !== samples[samples.length - 1].t / 1000)) samples.push({ t: s.at * 1000, x: s.x, z: s.z });
      if (performance.now() - t0 < 1400) requestAnimationFrame(f); else res();
    })();
  });
  key(sam, 'keyup', 'KeyW');
  const speeds = [];
  let back = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i].t - samples[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const dz = samples[i].z - samples[i - 1].z;
    if (dz > 0.001) back++;
    speeds.push(Math.hypot(samples[i].x - samples[i - 1].x, dz) / dt);
  }
  const sorted = speeds.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1] || 0;
  const off = speeds.filter(v => Math.abs(v - med) > med * 0.5).length;
  check('smooth: the ghost walks at Sam\'s pace', med > 3 && med < 5.5, { median: r2(med), frames: speeds.length });
  check('smooth: no jumps, stalls or steps back between his 10 Hz updates', speeds.length > 30 && off <= speeds.length * 0.1 && back === 0,
    { off, of: speeds.length, back, min: r2(sorted[0]), max: r2(sorted[sorted.length - 1]) });
  check('smooth: the legs swing while he walks', (ghostOf('Sam') || {}).amp > 0.3, r2((ghostOf('Sam') || {}).amp));

  // ---- Ada walks straight through Kit's ghost (real keys): nothing slows her, nothing moves Kit
  place(kit.g, lane.x, lane.y, 148.5, Math.PI);
  place(g, lane.x, lane.y, 151.5, 0, -0.1);
  await sleep(900);
  const kitAt = { ...kit.g.localPlayer.body.pos }, x0 = me.body.pos.x, z0 = me.body.pos.z;
  let tIn = 0, tOut = 0;                               // when Ada's body enters Kit's, and leaves it
  await __input('keydown', 'KeyW');
  await until(() => {
    const t = performance.now(), z = me.body.pos.z;
    if (!tIn && z < kitAt.z + 0.6) tIn = t;
    if (!tOut && z < kitAt.z - 0.6) tOut = t;
    return z < kitAt.z - 1.5;
  }, 4000, 5);
  await __input('keyup', 'KeyW');
  await sleep(300);
  const kb = kit.g.localPlayer.body.pos;
  const pace = tIn && tOut > tIn ? 1.2 / ((tOut - tIn) / 1000) : 0;
  check('through: Ada walks right through Kit\'s ghost', me.body.pos.z < kitAt.z - 1 && Math.abs(me.body.pos.x - x0) < 0.05,
    { from: r2(z0), to: r2(me.body.pos.z), kit: r2(kitAt.z), dx: r2(me.body.pos.x - x0) });
  check('through: at walking pace the whole way through', pace > 3, { pace: r2(pace) });
  check('through: Kit never moved', Math.hypot(kb.x - kitAt.x, kb.z - kitAt.z) < 0.05, { kit: [r2(kb.x), r2(kb.z)] });
}

// ---- Kit reaches the trophy: a crayon star over Kit's name
place(g, pad.x, pad.y, pad.z, 0, -0.16);
place(kit.g, 127.6, 22, 147.6, Math.PI - 0.5, 0.1);
place(sam.g, 128.5, 22, 150.5, Math.PI);
await sleep(600);
const kitRun = kit.g.parkour.run;
check('Kit is climbing', kitRun.state === 'running', kitRun.state);
kit.g.parkour.finish();
const kitTime = kitRun.time;
check('star: Kit\'s ghost knows Kit made it', !!(await until(() => ghostOf('Kit') && ghostOf('Kit').done, 3000)));
const kEl = ghostOf('Kit') && ghostOf('Kit').el;
check('star: a crayon star over Kit\'s name, none over Sam\'s', !!kEl && kEl.classList.contains('is-done') && !!kEl.querySelector('svg.pk-star') && !ghostOf('Sam').el.querySelector('svg.pk-star'));
await sleep(500);
await photo('ghosts-02-star-over-kit');

// ---- Ada reaches the top: her prize card lists Kit (and Sam, who makes it while the card is up), with times
check('Ada is climbing', run.state === 'running', run.state);
pk.finish();
const card = await until(() => pk.ui.prizeCard, 6000);
check('prize: the card comes up', !!card);
const rows = () => [...document.querySelectorAll('.pk-finished-row')].map(r => r.textContent);
const fmt = t => { const s = Math.floor(t * 10 + 1e-6); return Math.floor(s / 600) + ':' + String(Math.floor((s % 600) / 10)).padStart(2, '0') + '.' + (s % 10); };
check('prize: Kit is listed with Kit\'s time', card && rows().length === 1 && rows()[0] === 'Kit' + fmt(Math.round(kitTime * 10) / 10), { rows: rows(), kit: r2(kitTime) });
check('prize: under the heading', card && /Also at the top/.test(card.querySelector('.pk-finished-title').textContent));
sam.g.parkour.finish();
const samTime = sam.g.parkour.run.time;
check('prize: Sam making it while the card is up joins the list, fastest first', !!(await until(() => rows().length === 2, 4000)) && rows().join('|').includes('Sam'),
  { rows: rows(), sam: r2(samTime) });
await sleep(400);
await photo('ghosts-03-prize-card');
pk.ui.hidePrize();
if (g.closeOverlay) g.closeOverlay();
g.debugPlay();

// ---- a page closing: its ghost goes, its name with it
const gone0 = performance.now();
sam.f.remove();
check('leave: Sam\'s ghost goes when his page closes', !!(await until(() => !ghostOf('Sam') && ![...gh.ghosts.values()].some(x => x.name === 'Sam'), 4000)), { ms: Math.round(performance.now() - gone0) });
check('leave: Sam\'s name goes too', ![...document.querySelectorAll('.pk-ghost-text')].some(e => e.textContent === 'Sam'));
check('leave: "1 other climbing"', pk.ui.othersText === '1 other climbing', pk.ui.othersText);
kit.f.remove();
check('leave: with nobody else, nothing under the clock and nothing drawn', !!(await until(() => pk.ui.othersText === '' && gh.ghosts.size === 0 && !gh.meshes[1].visible, 4000)), pk.ui.othersText);

// ---- ten ghosts at once: what they cost a frame (ten more climbers in the room, from this page's own presence code)
{
  const { createPresence } = await import('/src/net/presence.js');
  const bots = [];
  for (let i = 0; i < 10; i++) bots.push(createPresence({ url: gh.presence.url, name: 'Climber ' + (i + 1) }));
  const base = { x: 128.5, y: 22, z: 146 };
  let t = 0;
  const tick = setInterval(() => {
    t += 0.016;
    bots.forEach((b, i) => {
      const a = t * 0.6 + i * 0.63, r = 3 + (i % 3) * 2;
      b.send({ x: base.x + Math.cos(a) * r, y: base.y, z: base.z + Math.sin(a) * r, yaw: -a, pitch: 0, cp: 1 + (i % 7), done: i === 3, best: null, time: null });
      b.update(0.016);
    });
  }, 16);
  place(g, pad.x, pad.y, pad.z, 0, -0.12);
  check('ten: all ten ghosts drawn', !!(await until(() => gh.meshes[1].count === 10, 8000)), gh.meshes[1].count);
  await sleep(1200);
  const fpsOf = () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(n / 2.5); })(); });
  // the cost: update() timed over many calls (one frame's timing is coarse in a page), and the smoothed per-frame figure
  let t0 = performance.now();
  for (let k = 0; k < 300; k++) gh.update(1 / 60);
  const perUpdate = (performance.now() - t0) / 300;
  const fps10 = await fpsOf();
  const calls10 = g.renderer.stats.calls;
  await photo('ghosts-04-ten-climbers');
  check('ten: the names of ten, one star', document.querySelectorAll('.pk-ghost-name').length === 10 && document.querySelectorAll('.pk-ghost-name.is-done').length === 1);
  {
    const shown = [...document.querySelectorAll('.pk-ghost-name')].filter(e => +e.style.opacity > 0.5).map(e => e.getBoundingClientRect());
    let clash = 0;
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const a = shown[i], b = shown[j];
      if (a.left < b.right - 6 && a.right > b.left + 6 && a.top < b.bottom - 6 && a.bottom > b.top + 6) clash++;
    }
    check('ten: no two clear names on top of each other (the nearer one wins)', clash === 0, { clear: shown.length, clash });
  }
  clearInterval(tick);
  for (const b of bots) b.close();
  await until(() => gh.ghosts.size === 0, 4000);
  await sleep(600);
  const fps0 = await fpsOf();
  const calls0 = g.renderer.stats.calls;
  check('ten: the frame rate holds with ten ghosts', fps10 >= Math.min(55, fps0 - 5), { fps10: r2(fps10), fps0: r2(fps0) });
  check('ten: ghosts cost well under a millisecond a frame', perUpdate < 0.5, { msPerFrame: Math.round(perUpdate * 1000) / 1000, smoothedInGame: Math.round(gh.stats.ms * 1000) / 1000 });
  check('ten: two draw calls for all of them', calls10 - calls0 <= 2, { calls10, calls0, triangles: gh.triangles * 10 });
}
return log;
