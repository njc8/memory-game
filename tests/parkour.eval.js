// The parkour mode end to end, for
//   node tests/smoke.mjs --lane parkour5 --port 8146 --relay --query 'mode=parkour' --eval tests/parkour.eval.js --out <dir>
// (--relay: this server's own relay and leaderboard, so the page never reaches for the shared server online)
// Real input (__input: CDP keys and clicks) wherever a player would act: the title card's buttons, walking off
// the start pad, a real fall and the wipe back, the swim up the water tower, the walk into the trophy, the
// prize card's buttons, a double tap of Space to fly, R, Esc and the pause card. Debug teleports
// (game.parkour.teleport) only carry you to each checkpoint. Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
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
const g = game, pk = g.parkour, run = pk && pk.run, me = g.localPlayer, b = me.body;
const C = pk.course, CP = C.checkpoints;
const r1 = v => Math.round(v * 10) / 10;
const where = () => [r1(b.pos.x), r1(b.pos.y), r1(b.pos.z)];
const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
async function click(el) { const [x, y] = centre(el); await __input('move', x, y, 4); await __input('down'); await sleep(40); await __input('up'); await sleep(120); }
async function tap(code, ms = 60) { await __input('keydown', code); await sleep(ms); await __input('keyup', code); }
const face = (x, z) => { me.yaw = Math.atan2(-(x - b.pos.x), -(z - b.pos.z)); me.pitch = -0.1; };
const btn = (root, text) => [...root.querySelectorAll('button')].find(x => x.textContent.trim() === text);

check('parkour: the launch mode, the real module, the course', g.launch.mode === 'parkour' && !!pk && !pk.isStub && CP.length === 7, { mode: g.launch.mode, stub: pk && pk.isStub });
check('parkour: no story, no office, no net, no world save, no creative rules yet', !g.story && !g.office && !g.net && g.config.save.key === null && g.config.creative === null);
const ents = g.entities.list.map(e => e.type);
check('parkour: a few sheep and nothing else', ents.length >= 1 && ents.length <= 6 && ents.every(t => t === 'sheep'), ents);
check('parkour: the afternoon is held', Math.abs(g.time.t - g.config.parkour.time) < 1e-9 && g.time.speed === 0, { t: g.time.t });
check('parkour: the island is painted from the first frame', [[0, 0], [30, 20], [-20, -15], [10, 35]].every(([dx, dz]) => g.renderer.memory.at(128 + dx, 128 + dz) > 0.9),
  [[0, 0], [30, 20], [-20, -15]].map(([dx, dz]) => r1(g.renderer.memory.at(128 + dx, 128 + dz))));
check('parkour: the hearts and the hotbar are hidden, the clock shows', getComputedStyle(document.querySelector('.lh-hearts')).display === 'none'
  && getComputedStyle(document.querySelector('.lh-hotbar')).display === 'none' && !document.querySelector('.pk-hud').hidden && document.querySelector('.pk-time').textContent === '0:00.0');
check('parkour: on the start pad facing the first stone', run.state === 'ready' && Math.abs(b.pos.y - CP[0].y) < 0.01 && Math.abs(me.yaw - CP[0].yaw) < 0.3, { at: where(), yaw: r1(me.yaw) });

// ---- the title cards: the story title's third button lists the climbs, each leaves for its ?mode=parkour&level=;
// the parkour card's Begin plays
{
  let went = null;
  const nav = g.menus.navigate;
  g.menus.navigate = url => { went = url; };
  g.menus.showTitle({ canContinue: false });
  const menu = document.querySelector('#ui > .lh-menu');
  const labels = [...menu.querySelectorAll('.lh-actions button')].map(x => x.textContent.trim());
  check('title: Story, Multiplayer, then Parkour', JSON.stringify(labels) === JSON.stringify(['Story', 'Multiplayer', 'Parkour']), labels);
  await sleep(700);                                        // the card fades in
  await shot('parkour-00-story-title');
  await click(btn(menu, 'Parkour'));
  const levels = [...menu.querySelectorAll('.lh-levels .lh-level')].map(x => x.dataset.level);
  check('title: the Parkour button lists the three climbs', JSON.stringify(levels) === JSON.stringify(['island', 'peak', 'fair']) && went === null, levels);
  await shot('parkour-00-story-title-climbs');
  await click(menu.querySelector('.lh-level[data-level="island"]'));
  check('title: a climb loads ?mode=parkour&level=', !!went && new URL(went).searchParams.get('mode') === 'parkour' && new URL(went).searchParams.get('level') === 'island' && new URL(went).searchParams.has('debug'), went);
  g.menus.navigate = nav;
  g.menus.showTitle({ canContinue: false, launch: { mode: 'parkour' } });
  const card = document.querySelector('#ui > .lh-menu .lh-card--parkour');
  check('title: a parkour page shows its own card with Begin the climb', !!card && !!btn(card, 'Begin the climb') && !!btn(card, 'Back to the title') && card.dataset.level === 'island');
  await click(btn(card, 'Begin the climb'));
  check('title: Begin plays', !!(await until(() => g.mode === 'play' && g.input.locked, 3000)) && document.querySelector('#ui > .lh-menu').hidden, { mode: g.mode, locked: g.input.locked });
}

// ---- off the pad: the clock starts
{
  face(CP[0].x, CP[0].pad.z0 - 3);
  await sleep(200);
  check('clock: still while you stand on the start pad', run.state === 'ready' && run.time === 0);
  await __input('keydown', 'KeyW');
  const started = await until(() => run.state === 'running', 3000);
  await sleep(150);
  await __input('keyup', 'KeyW');
  const t1 = run.time;
  await sleep(700);
  check('clock: starts when you walk off the start pad', !!started && run.time > t1 + 0.5, { state: run.state, time: r1(run.time) });
  check('clock: shown at the top in tenths', /^0:0\d\.\d$/.test(document.querySelector('.pk-time').textContent), document.querySelector('.pk-time').textContent);
  await shot('parkour-01-garden');
}

// ---- the sections, by teleport: each pad is its checkpoint, with its crayon note
for (let n = 2; n <= 7; n++) {
  pk.teleport(n);
  const got = await until(() => run.checkpoint === n, 2000);
  await sleep(250);
  const note = document.querySelector('.pk-note');
  check('checkpoint ' + n + ': counted, with its note', !!got && !note.hidden && note.textContent === 'Checkpoint ' + n + ' of 7' && document.querySelector('.pk-cp').textContent === 'Checkpoint ' + n + ' of 7',
    { cp: run.checkpoint, note: note.textContent });
  await sleep(350);
  await shot('parkour-0' + n + '-checkpoint-' + n);
}

// ---- a real fall: off the pillars' pad sideways, the paper wipe, and back on the pad facing on
// (a new climb first: a teleport back down from checkpoint 7 would itself be a fall)
{
  pk.restart();
  pk.teleport(5);
  await until(() => run.checkpoint >= 5, 1500);
  const pad = CP[4];
  face(pad.x, pad.z + 6);                                  // south, off the ledge
  const t0 = run.time;
  await __input('keydown', 'KeyW');
  const fell = await until(() => run.falling, 4000, 16);
  await __input('keyup', 'KeyW');
  await sleep(120);
  const wiping = !document.querySelector('.pk-wipe').hidden;
  await shot('parkour-10-wipe');
  const back = await until(() => !run.falling && !pk.ui.wiping, 3000);
  check('fall: walking off the pillars\' pad is a fall', !!fell && wiping, { y: r1(b.pos.y), cp: pad.y });
  check('fall: back on the pad, facing on, the clock still running', !!back && Math.abs(b.pos.y - pad.y) < 0.01 && Math.hypot(b.pos.x - pad.x, b.pos.z - pad.z) < 0.6
    && Math.abs(me.yaw - pad.yaw) < 1e-6 && run.time > t0 && run.state === 'running', { at: where(), time: r1(run.time) });
}

// ---- the water tower with real keys: W and Space from its door, up and out onto the pillars' pad
{
  pk.restart();
  pk.teleport(4);
  await until(() => run.checkpoint === 4, 1500);
  const before = run.checkpoint;
  const t = C.tube, out = CP[4];
  face((t.x0 + t.x1 + 1) / 2, (t.z0 + t.z1 + 1) / 2);
  await __input('keydown', 'KeyW');
  await until(() => b.inWater, 3000, 16);
  face(out.x, out.z);
  await __input('keydown', 'Space');
  const t0 = performance.now();
  await sleep(1500);
  await shot('parkour-11-swimming');
  const up = await until(() => b.onGround && Math.abs(b.pos.y - out.y) < 0.01, 9000, 16);
  const secs = (performance.now() - t0) / 1000;
  await __input('keyup', 'Space'); await __input('keyup', 'KeyW');
  check('water tower: Space swims you up and out onto the next pad', !!up, { at: where(), seconds: r1(secs), from: before });
}

// ---- a real walk into the trophy: the clock stops, fireworks, music, wings, the card
let finishTime = 0;
{
  pk.teleport(7);
  await until(() => run.checkpoint === 7, 1500);
  const s = C.path[C.path.length - 1], t = C.trophy;
  b.pos.x = (s.x0 + s.x1 + 1) / 2; b.pos.y = s.top; b.pos.z = (s.z0 + s.z1 + 1) / 2; b.vel.x = b.vel.y = b.vel.z = 0;
  face(t.x, t.z);
  await sleep(300);
  await shot('parkour-12-summit');
  try { localStorage.removeItem(g.config.parkour.bestKey); } catch (e) { /* none */ }
  run.best = null;
  await __input('keydown', 'KeyW');
  const done = await until(() => run.state === 'done', 5000, 16);
  await __input('keyup', 'KeyW');
  finishTime = run.time;
  const shown = document.querySelector('.pk-time').textContent;
  await sleep(600);
  check('trophy: walking into it stops the clock', !!done && run.time === finishTime && document.querySelector('.pk-time').textContent === shown, { time: r1(run.time), shown });
  check('trophy: fireworks over the island, and wings', pk.fireworks.alive > 0 && pk.wings && !!g.config.creative && g.config.creative.fly === 10.9, { fireworks: pk.fireworks.alive });
  await sleep(1300);
  await shot('parkour-13-fireworks');
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(g.config.parkour.bestKey)); } catch (e) { stored = null; }
  check('trophy: the best time is kept in localStorage', !!stored && Math.abs(stored.best - finishTime) < 1e-9, stored);
  const card = await until(() => g.mode === 'prize' && pk.ui.prizeCard, 4000);
  await sleep(700);
  const text = card ? card.textContent : '';
  check('prize card: the words, the time, the best with a gold star, the two buttons', !!card && text.includes('You made it to the top!') && text.includes('Your prize: wings. Double tap Space to fly.')
    && !!card.querySelector('.pk-star') && !!btn(card, 'Climb again') && !!btn(card, 'Fly around') && text.includes(document.querySelector('.pk-time').textContent), text);
  check('prize card: a climb a teleport helped stays off the leaderboard', run.assisted && !card.querySelector('.pk-entry-name') && text.includes('A teleport helped this climb'), text);
  await shot('parkour-14-prize-card');
  await click(btn(card, 'Fly around'));
  check('prize card: Fly around goes back to play', !!(await until(() => g.mode === 'play', 2000)) && !pk.ui.prizeCard, { mode: g.mode });
}

// ---- flying: double tap Space, Space climbs
{
  const y0 = b.pos.y;
  await tap('Space', 50); await sleep(70);
  await __input('keydown', 'Space');
  const flying = await until(() => me.flying, 1000, 16);
  await sleep(1200);
  await __input('keyup', 'Space');
  check('wings: a double tap of Space flies, and Space climbs', !!flying && b.pos.y > y0 + 4, { from: r1(y0), to: r1(b.pos.y) });
  face(C.trophy.x, C.trophy.z); me.pitch = -0.6;          // looking down on the summit garden from the air
  await sleep(500);
  await shot('parkour-15-flying');
  check('wings: no falls once the climb is done', run.state === 'done' && !run.falling);
}

// ---- R restarts: the start pad, the clock at nought, no wings
{
  await tap('KeyR');
  await sleep(300);
  check('R: back to the start pad with the clock at 0:00.0 and no wings', run.state === 'ready' && run.time === 0 && run.checkpoint === 1 && !pk.wings && g.config.creative === null
    && Math.abs(b.pos.y - CP[0].y) < 0.05 && Math.hypot(b.pos.x - CP[0].x, b.pos.z - CP[0].z) < 0.5 && document.querySelector('.pk-time').textContent === '0:00.0', { at: where(), state: run.state });
  check('R: the best is shown', document.querySelector('.pk-best').textContent.startsWith('Best '), document.querySelector('.pk-best').textContent);
}

// ---- the pause card: the clock stops; Restart the climb
{
  face(CP[0].x, CP[0].pad.z0 - 3);
  await __input('keydown', 'KeyW');
  await until(() => run.state === 'running', 3000);
  await sleep(300);
  await __input('keyup', 'KeyW');
  await tap('Escape');
  const paused = await until(() => g.mode === 'paused', 2000);
  const t0 = run.time;
  await sleep(800);
  const menu = document.querySelector('#ui > .lh-menu');
  const labels = [...menu.querySelectorAll('button')].map(x => x.textContent.trim());
  check('pause: Esc pauses and the clock waits', !!paused && run.time === t0, { mode: g.mode, t0: r1(t0), now: r1(run.time) });
  check('pause: Resume, Restart the climb, the sound switch, Back to the title', ['Resume', 'Restart the climb', 'Back to the title'].every(l => labels.includes(l)) && labels.some(l => /^Sound (on|off)$/.test(l)), labels);
  await shot('parkour-16-pause');
  await click(btn(menu, 'Restart the climb'));
  check('pause: Restart the climb plays again from the start', !!(await until(() => g.mode === 'play', 2000)) && run.state === 'ready' && run.time === 0, { mode: g.mode, state: run.state });
}

// ---- R while climbing: away from your checkpoint, back onto it; on it, back one more; on the start pad, a fresh
// climb with the clock at nought. The clock runs on all the way back.
{
  face(CP[0].x, CP[0].pad.z0 - 3);
  await __input('keydown', 'KeyW');
  await until(() => run.state === 'running', 3000);
  await __input('keyup', 'KeyW');
  pk.teleport(3);
  await until(() => run.checkpoint === 3, 1500);
  const next = C.path[CP[2].index + 1];
  b.pos.x = (next.x0 + next.x1 + 1) / 2; b.pos.y = next.top; b.pos.z = (next.z0 + next.z1 + 1) / 2; b.vel.x = b.vel.y = b.vel.z = 0;
  await sleep(300);
  const onPad = n => Math.abs(b.pos.y - CP[n - 1].y) < 0.01 && Math.hypot(b.pos.x - CP[n - 1].x, b.pos.z - CP[n - 1].z) < 0.05 && Math.abs(me.yaw - CP[n - 1].yaw) < 1e-6;
  const press = async () => { await tap('KeyR'); await until(() => pk.ui.wiping, 1000, 16); return until(() => !run.falling && !pk.ui.wiping, 3000); };
  const t0 = run.time;
  await press();
  check('R: off the checkpoint, back onto it, the clock running on', onPad(3) && run.checkpoint === 3 && run.time > t0 && run.state === 'running', { at: where(), cp: run.checkpoint });
  await sleep(250);
  await press();
  check('R: on the checkpoint, back to the one before', onPad(2) && run.checkpoint === 2 && run.state === 'running', { at: where(), cp: run.checkpoint });
  await sleep(250);
  await press();
  check('R: and back again, onto the start pad, the clock still running', onPad(1) && run.checkpoint === 1 && run.state === 'running' && run.time > t0, { at: where(), time: r1(run.time) });
  await sleep(250);
  await tap('KeyR');
  await sleep(200);
  check('R: on the start pad, a fresh climb with the clock at nought', run.state === 'ready' && run.time === 0 && onPad(1) && document.querySelector('.pk-time').textContent === '0:00.0', { state: run.state, time: run.time });
  check('R: the panel says what it does', [...document.querySelectorAll('.pk-panel li')].some(li => li.textContent.includes('again for the one before')));
}

// ---- performance on the course: the beams (the canopy, the posts, the tower and the pillars in view) against
// the start pad on this same machine just before. A busy or battery-capped Mac (about 30) lowers both alike.
{
  const measure = () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); })(); });
  await sleep(400);
  const base = await measure();
  pk.teleport(3);
  await sleep(500);
  const fps = await measure();
  check('performance: frames a second on the beams, against the start pad', fps >= Math.min(55, base * 0.85), { beams: fps, start: base });
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) pk.update(1 / 60);
  check('performance: parkour.update is cheap', (performance.now() - t0) / 200 < 0.3, r1((performance.now() - t0) / 200 * 1000) + ' us');
}

return { pass: log.filter(l => l.startsWith('PASS')).length, fail: log.filter(l => l.startsWith('FAIL')).length, finishTime: r1(finishTime), genMs: g.world.genInfo.ms, log };
