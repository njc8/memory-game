// Smoke eval for lane S (body of an async function: game, sleep, shot): the whole of story mode v2 in the
// real page, moved along with the story's debug hooks (end the office stretch, click Play, meet the goal),
// with screenshots of each interruption, each chapter's goal line and painted path, each thought, the
// ending and "Things to do". Prints the steps it saw, what was on screen, and the per-frame cost of the
// story director and its pages.
//   node tests/smoke.mjs --lane S --port 8304 --out /private/tmp/claude-501/gallery-S3/shots --eval tests/story-ui.eval.js
const S = game.story, D = S && S.debug, st = S && S.state;
const out = { steps: [], checks: {}, cost: {}, errors: [] };
if (!S || S.isStub || !D) return { error: 'no story engine' };
const $ = sel => document.querySelector(sel);
const shown = el => {
  if (!el || el.hidden) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05;
};
const t0 = performance.now();
const log = what => out.steps.push([+((performance.now() - t0) / 1000).toFixed(1), st.chapter, st.step, game.layer, what]);
// keep the page playing: a flip into the game asks for pointer lock, which headless Chrome never gives
const keep = () => { if (game.mode !== 'play' && game.mode !== 'dead' && game.mode !== 'desktop') game.debugPlay(); };
async function until(pred, ms = 30000, what = '') {
  const start = performance.now();
  while (!pred()) {
    if (performance.now() - start > ms) throw new Error('timed out (' + what + '): chapter ' + st.chapter + ' step ' + st.step + ' layer ' + game.layer + ' mode ' + game.mode);
    keep();
    await sleep(100);
  }
  keep();
}
const timeIt = async (obj, key, ms) => {
  const f = obj[key], samples = [];
  obj[key] = function (...a) { const s0 = performance.now(); const r = f.apply(this, a); samples.push(performance.now() - s0); return r; };
  await sleep(ms);
  obj[key] = f;
  samples.sort((a, b) => a - b);
  if (!samples.length) return null;
  return { median: +samples[samples.length >> 1].toFixed(3), p95: +samples[Math.floor(samples.length * 0.95)].toFixed(3), max: +samples[samples.length - 1].toFixed(3), n: samples.length };
};
// Turn to face a point (the painted path runs toward it), looking a little down at the ground.
function face(p) {
  const me = game.localPlayer, b = me.body.pos;
  me.yaw = Math.atan2(-(p.x + 0.5 - b.x), -(p.z + 0.5 - b.z));
  me.pitch = -0.32;
}

// The paint on the route a few blocks ahead, against the ground the same distance off to the side.
function pathPaint() {
  const route = S.route, r = D.route, mem = game.renderer.memory;
  if (!route || !r || !mem || !mem.at) return null;
  const on = [], off = [];
  for (let j = r.i + 8; j <= Math.min(route.length - 2, r.i + 14); j++) {
    const c = route[j], n = route[j + 1], dx = n.x - c.x, dz = n.z - c.z, l = Math.hypot(dx, dz) || 1;
    on.push(mem.at(c.x, c.z));
    off.push(mem.at(Math.round(c.x - (dz / l) * 6), Math.round(c.z + (dx / l) * 6)));
  }
  const avg = a => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null);
  return { ahead: avg(on), aside: avg(off), n: on.length, length: route.length };
}
// Face along the route, about ten blocks ahead.
function faceRoute() {
  const route = S.route, r = D.route;
  if (route && r && route.length) face(route[Math.min(route.length - 1, r.i + 10)]);
}

D.hurry(1.5);
out.checks.places = { mine: !!(game.places && game.places.mine), meadowDesk: game.places && game.places.meadowDesk || null, spawn: game.world.spawn };
out.checks.boot = { chapter: st.chapter, step: st.step, layer: game.layer, hudHushed: !shown($('.lh-goal')) };
await until(() => st.chapter === 1 && st.step === 'office', 10000, 'office');
log('office');
await sleep(2500);
await shot('s-00-office');

const variants = ['', 'first', 'blinds', 'spreadsheet', 'drips', 'final'];
for (let ch = 1; ch <= 5; ch++) {
  D.office();
  await until(() => st.step === 'window', 10000, 'window ' + ch);
  log('window');
  await sleep(ch === 2 ? 2600 : 2200);
  await shot('s-' + ch + '1-window-' + variants[ch]);
  await until(() => st.step === 'window' || st.step === 'enter', 20000, 'interruption ' + ch);
  await sleep(ch === 2 ? 2500 : 800);
  D.play();
  await until(() => st.step === 'play', 30000, 'into chapter ' + ch);
  log('play');
  await sleep(1600);
  const goalEl = $('.st-goal'), textEl = $('.st-goal-text');
  out.checks['goal' + ch] = { text: textEl && textEl.textContent, shown: shown(goalEl), state: st.goal, hudGoal: shown($('.lh-goal')), t: +game.time.t.toFixed(3) };
  if (ch === 1 || ch === 5) {
    await until(() => D.route && D.route.ready, 8000, 'route ' + ch);
    faceRoute();
    await sleep(1500);
    out.checks['route' + ch] = { targets: D.route.targets, paint: pathPaint() };
  }
  if (ch === 1) out.cost.storyPlay = await timeIt(S, 'update', 2000);
  if (ch === 5 && S.route && S.route.length > 20) {
    // part way along the walk, where the ground is still pencil: the ribbon of colour runs on ahead
    const c = S.route[Math.min(S.route.length - 12, 14)], me = game.localPlayer;
    Object.assign(me.body.pos, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 });
    await sleep(1800);
    faceRoute();
    me.pitch = -0.42;
    await sleep(900);
    out.checks.route5along = pathPaint();
    await shot('s-52b-path-along');
  }
  await sleep(1400);
  await shot('s-' + ch + '2-goal');
  if (ch === 4) { game.time.t = 0.82; await sleep(1500); await shot('s-42-night'); }
  D.goal();
  await until(() => st.goalDone, 5000, 'goal ' + ch);
  await sleep(600);
  await shot('s-' + ch + '3-goal-met');
  if (ch < 5) {
    await until(() => !!st.thought, 8000, 'thought ' + ch);
    await sleep(700);
    out.checks['thought' + ch] = { text: $('.st-thought') && $('.st-thought').textContent, shown: shown($('.st-thought')), state: st.thought };
    await shot('s-' + ch + '4-thought');
    await until(() => st.chapter === ch + 1 && st.step === 'office', 60000, 'back to work ' + ch);
    log('office');
    await sleep(1500);
    await shot('s-' + ch + '5-back-to-work');
  }
}

// the ending: the window will not close, the walls peel, the meadow at golden hour
await until(() => st.step === 'ending', 20000, 'ending');
log('ending');
for (let i = 0; i < 6 && st.step === 'ending'; i++) { await sleep(1600); await shot('s-6' + i + '-ending'); }
await until(() => st.done, 60000, 'free');
log('free');
await sleep(2600);
await shot('s-70-free');
const book = $('.st-book');
out.checks.free = {
  chapter: st.chapter, step: st.step, layer: game.layer, t: +game.time.t.toFixed(3), speed: game.time.speed,
  book: shown(book), title: $('.st-book-title') && $('.st-book-title').textContent,
  ticked: [...document.querySelectorAll('.st-item[data-done=true]')].map(li => li.dataset.id),
  goalGone: !shown($('.st-goal')),
};
// look around the meadow: the desk, the lake
game.localPlayer.yaw += Math.PI; game.localPlayer.pitch = -0.1;
await sleep(1200);
await shot('s-71-free-behind');
out.cost.storyFree = await timeIt(S, 'update', 2000);
out.cost.storyUi = await timeIt(game.storyUi, 'update', 2000);
out.checks.save = (() => { const j = S.toJSON(); return { v: j.v, chapter: j.chapter, bytes: JSON.stringify(j).length }; })();
return out;
