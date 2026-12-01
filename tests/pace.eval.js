// Lane pace proof (phase 5): the work gates every arrival, and the work line says what the work is. For
//   node tests/smoke.mjs --lane pace5 --port 8141 --eval tests/pace.eval.js --out <dir>
// Story mode. Real keys and real mouse presses (smoke.mjs __input; the smoke page has no pointer lock, so the
// mouse is drag-look and a tap is a click). Stretch 1 and 2 are played: the inbox clicked email by email, the
// other tasks finished with game.desktop.debug.finishTask() (they are not this lane's to click), the walk to
// the cooler, Print clicked when the print window has a button, the walk to the printer. Before each piece of
// work is done the story's clock is run on by three minutes (debug.hurry) and nothing may arrive. Then the
// staged task (stretch 4: Sync) is lined up only with you in the chair, and the line is seen in the dark room.
// Every check is PASS or FAIL with what it saw; a screenshot of the work line in each situation on the way.
const log = [];
const proof = async () => {
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const g = game, S = g.story, D = g.desktop, w = g.walker, cin = g.cinema, O = g.office, U = g.officeUi;
const cv = document.getElementById('game');
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await frame();
  }
};
const r2 = v => +Number(v).toFixed(2);
const step = () => S.state.step;
const line = () => (U && typeof U.workText === 'string' ? U.workText : null);
const lineEl = () => document.querySelector('#ui > .os-work');
const lineShown = () => { const el = lineEl(); return !!el && !el.hidden && el.classList.contains('is-in'); };
const taskName = () => (D.task ? D.task.name : null);
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };

// what the director costs a frame, measured round its own update
const cost = [];
{
  const up = S.update.bind(S);
  S.update = dt => { const t0 = performance.now(); up(dt); cost.push(performance.now() - t0); };
}
// every task finished, and every arrival begun, with how much work the stretch had done by then
const doneLog = [], arrivals = [];
let started = null;          // the task that started last and is not finished yet
g.bus.on('desktop:task', e => {
  if (!e) return;
  if (e.done) { doneLog.push({ name: e.name, chapter: S.state.chapter, step: step() }); if (started === e.name) started = null; }
  else started = e.name;
});
g.bus.on('story:step', e => { if (e && e.step === 'window') arrivals.push({ chapter: e.chapter, work: S.debug.work.done }); });

// The story's clock run on by `seconds` of idling (debug.hurry), with nobody touching anything.
async function idle(seconds, k = 20) {
  const c0 = S.debug.clock;
  S.debug.hurry(k);
  await until(() => S.debug.clock - c0 >= seconds, (seconds / k) * 1000 + 8000);
  S.debug.hurry(1);
  return S.debug.clock - c0;
}

// ---------------------------------------------------------------- the floor, on foot (walker-proof.eval.js's way)
// (the room is built once play begins: the walking grid is made the first time it is needed)
const HW = g.config.player.halfWidth;
let B = null, nx = 0, nz = 0, open = null;
const thingOf = kind => (O.things || []).find(t => t.kind === kind) || null;
const middle = t => ({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2 });
const onRoom = () => {
  for (const [x, y] of [[640, 400], [900, 520], [900, 200], [330, 200], [330, 620], [1100, 400], [160, 400]]) if (document.elementFromPoint(x, y) === cv) return [x, y];
  return [640, 400];
};
const clickRoom = async () => { const [x, y] = onRoom(); await __input('move', x, y); await __input('down'); await sleep(40); await __input('up'); await sleep(60); };
const RES = 0.25, GROW = HW + 0.1;
const pointOf = (ix, iz) => ({ x: B.x0 + (ix + 0.5) * RES, z: B.z0 + (iz + 0.5) * RES });
function grid() {
  if (open) return true;
  B = O.bounds;
  if (!B) return false;
  nx = Math.ceil((B.x1 - B.x0) / RES); nz = Math.ceil((B.z1 - B.z0) / RES);
  const boxes = ((O.ground && O.ground.boxes) || []).filter(q => q.y0 < B.floorY + 1.8 && q.y1 > B.floorY + 0.01);
  open = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const { x, z } = pointOf(ix, iz);
    let ok = x >= B.x0 + GROW && x <= B.x1 - GROW && z >= B.z0 + GROW && z <= B.z1 - GROW;
    for (const q of boxes) if (ok && x > q.x0 - GROW && x < q.x1 + GROW && z > q.z0 - GROW && z < q.z1 + GROW) ok = false;
    open[iz * nx + ix] = ok ? 1 : 0;
  }
  return true;
}
function nearestOpen(x, z) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const p = pointOf(i % nx, Math.floor(i / nx)), d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function routeTo(x, z) {
  if (!grid()) return null;
  const from = nearestOpen(w.pos.x, w.pos.z), to = nearestOpen(x, z);
  if (from < 0 || to < 0) return null;
  const prev = new Int32Array(open.length).fill(-1), queue = [from];
  prev[from] = from;
  for (let hd = 0; hd < queue.length && prev[to] < 0; hd++) {
    const i = queue[hd], ix = i % nx, iz = Math.floor(i / nx);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jz * nx + jx;
      if (!open[j] || prev[j] >= 0) continue;
      if (dx && dz && (!open[iz * nx + jx] || !open[jz * nx + ix])) continue;
      prev[j] = i; queue.push(j);
    }
  }
  if (prev[to] < 0) return null;
  const path = [];
  for (let i = to; i !== from; i = prev[i]) path.push(pointOf(i % nx, Math.floor(i / nx)));
  return path.reverse();
}
// Walk there with W held (a real key), steering the view along the way; stops early when `stopIf()`.
async function walkTo(x, z, { stop = 0.3, ms = 30000, stopIf = null } = {}) {
  const path = routeTo(x, z);
  if (!path) return { ok: false, why: 'no way there' };
  const t0 = performance.now();
  await __input('keydown', 'KeyW');
  outer: for (const p of path) {
    for (;;) {
      const dx = p.x - w.pos.x, dz = p.z - w.pos.z;
      if (stopIf && stopIf()) break outer;
      if (Math.hypot(dx, dz) < 0.18 || Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
      w.yaw = Math.atan2(-dx, -dz); w.pitch = 0;
      await frame();
      if (performance.now() - t0 > ms) { await __input('keyup', 'KeyW'); return { ok: false, why: 'took too long' }; }
    }
    if (Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
  }
  await __input('keyup', 'KeyW');
  await sleep(200);
  return { ok: true, seconds: r2((performance.now() - t0) / 1000) };
}
async function face(t) { await cin.lookAt(middle(t), 0.35); await sleep(80); return w.target; }
async function standUp() {
  await key('KeyW', 40);
  return !!(await until(() => w.posture === 'standing' && cin.afoot && !cin.active, 4000));
}
// Back to the chair on foot and click it.
async function sitBack() {
  const chair = thingOf('chair');
  if (!chair) return false;
  await walkTo(O.stand.x, O.stand.z, { stop: 0.3 });
  const tgt = await face(chair);
  if (!tgt || tgt.kind !== 'chair') return false;
  await clickRoom();
  return !!(await until(() => w.posture === 'seated' && !cin.active, 4000));
}

// ---------------------------------------------------------------- the computer, seated
// A real click on an element of the computer's page (it is DOM fitted onto the monitor).
async function clickEl(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  if (!hit || !(hit === el || el.contains(hit))) return false;
  await __input('move', x, y); await __input('down'); await sleep(30); await __input('up'); await sleep(70);
  return true;
}
// Wait for a task on the computer that is not finished yet.
const nextTask = (not, ms = 6000) => until(() => { const n = started || (doneLog.length ? null : taskName()); return n && n !== not ? n : null; }, ms);
// Finish the task that is up: the inbox with real clicks, email by email; anything else through the desktop's
// own debug hook (not this lane's to click). Returns how it was done.
async function finishTask() {
  const name = await nextTask(null);
  if (!name) return null;
  const before = doneLog.length;
  if (name === 'inbox') {
    for (let i = 0; i < 14; i++) {
      const row = document.querySelector('.dk-mail-row.is-unread');
      if (!row) break;
      await clickEl(row);
    }
    if (await until(() => doneLog.length > before, 4000)) return 'inbox (clicked)';
  }
  D.debug.finishTask();
  await until(() => doneLog.length > before, 3000);
  return name + (name === 'inbox' ? ' (clicks missed: debug)' : ' (debug)');
}
// Play, clicked for real when the button is on the page, else the desktop's own press.
async function pressPlay() {
  await until(() => S.debug.arrived && w.posture === 'seated', 30000);
  const btn = await until(() => { const b = document.querySelector('.dk-play'); const r = b && b.getBoundingClientRect(); return r && r.width > 20 && getComputedStyle(b).visibility !== 'hidden' ? b : null; }, 6000);
  await sleep(400);
  const real = btn ? await clickEl(btn) : false;
  if (!(await until(() => step() !== 'window', 1500))) D.debug.pressPlay();
  return real;
}
// The chapter's goal met by the hook, and back to work: the next stretch, seated.
async function backToWork(next) {
  await until(() => step() === 'play', 20000);
  S.debug.goal();
  return !!(await until(() => S.state.chapter === next && step() === 'office' && !cin.active, 40000));
}

check('the director, the desktop, the walker, the room and the office words are the real ones', !S.isStub && !D.isStub && !w.isStub && !O.isStub && U && !U.isStub && typeof U.work === 'function',
  { desktop: !D.isStub, walker: !w.isStub, office: !O.isStub, words: !!U && typeof U.work });
if (!U || typeof U.work !== 'function') return log;

// ---------------------------------------------------------------- the opening: no work line
await until(() => step() === 'opening', 4000);
await sleep(1200);
check('the opening: no work line over the black', step() === 'opening' && !lineShown() && line() === '', { step: step(), line: line() });
await shot('pace-01-opening-no-line');
S.debug.skip();
await until(() => step() === 'office' && !w.locked && !cin.active, 8000);
await sleep(600);
check('the room is there to walk in', !!(await until(() => grid(), 8000)), { bounds: O.bounds });

// ---------------------------------------------------------------- stretch 1
const W1 = 3;
const first = await nextTask(null);
await sleep(500);
check('stretch 1, seated: the line is "Work: " and the task\'s Today line', first === 'inbox' && line() === 'Work: Mark 12 emails as read.' && lineShown(), { task: first, line: line() });
await shot('pace-02-seated-work-inbox');
// three minutes of nothing: no break, no arrival
await idle(180);
check('stretch 1: three idle minutes and nothing happens (no break, no arrival)', step() === 'office' && !D.breakOpen && S.debug.work.done === 0, { step: step(), breakOpen: D.breakOpen, done: S.debug.work.done });
check('... and the line breathes once no work has been finished for 25 s', U.workPulse === true && lineEl().classList.contains('is-pulse'), { pulse: U.workPulse });
await shot('pace-03-seated-pulse');
const how1 = [];
how1.push(await finishTask());
await sleep(300);
check('a finished task stops the line breathing', U.workPulse === false, { pulse: U.workPulse, how: how1[0] });
const second = await nextTask(null);
await sleep(300);
check('the next task\'s line', /^Work: .+\.$/.test(line()), { task: second, line: line() });
await shot('pace-04-seated-work-next');
how1.push(await finishTask());
await idle(180);
check('stretch 1, one task short: three more idle minutes, still nothing', step() === 'office' && !D.breakOpen && S.debug.work.done === W1 - 1, { done: S.debug.work.done, breakOpen: D.breakOpen });
how1.push(await finishTask());
const brk = await until(() => D.breakOpen, 4000);
await sleep(400);
check('the third task: the movement break, and the line says to stand up and walk', !!brk && line() === 'Stand up (W A S D) and walk to the water cooler.', { how: how1, line: line() });
await shot('pace-05-break-seated');
await idle(180);
check('the break up, three idle minutes in the chair: it does not come for you there', step() === 'office' && D.breakOpen, { step: step() });
const up1 = await standUp();
await sleep(300);
check('on your feet on the break: "Walk to the water cooler."', up1 && line() === 'Walk to the water cooler.' && lineShown(), { up: up1, line: line() });
await shot('pace-06-break-standing');
const cooler = thingOf('cooler');
const walk1 = await walkTo(O.spots.cooler.x, O.spots.cooler.z, { stop: 0.5, stopIf: () => step() !== 'office' });
const arrived1 = await until(() => step() === 'window', 3000);
check('the walk to the cooler starts arrival 1, with the work done', !!arrived1 && walk1.ok && arrivals.length === 1 && arrivals[0].work >= W1, { walk: walk1, arrivals });
await sleep(1500);
check('the line goes as the arrival begins', !lineShown() && line() === '', { line: line() });
await shot('pace-07-arrival-1-no-line');
await until(() => S.debug.arrived, 30000);
const sat1 = await sitBack();
const real1 = await pressPlay();
check('back in the chair and Play: chapter 1', sat1 && !!(await until(() => step() === 'play', 15000)), { sat: sat1, realClick: real1 });
check('no work line on the island', !lineShown(), { line: line() });

// ---------------------------------------------------------------- stretch 2
const back2 = await backToWork(2);
check('back to work: stretch 2, seated, its work at nothing', back2 && S.debug.work.done === 0, { back: back2, done: S.debug.work.done });
await idle(180);
check('stretch 2: three idle minutes and nothing happens (no print errand, no arrival)', step() === 'office' && taskName() !== 'print' && !g.office.errand.haunted, { task: taskName(), haunted: g.office.errand.haunted });
// on your feet with nothing to do in the room; at the printer before its errand it is only a printer
const up2 = await standUp();
await sleep(300);
check('on your feet with nothing to do in the room: "Sit back down: click your chair."', up2 && line() === 'Sit back down: click your chair.', { line: line() });
await shot('pace-10-standing-sit-back-down');
const printer = thingOf('printer');
await walkTo(O.spots.printer.x, O.spots.printer.z, { stop: 0.5 });
const tp = await face(printer);
const said0 = document.querySelector('#ui > .os-say') ? document.querySelector('#ui > .os-say').textContent : '';
if (tp && tp.kind === 'printer') await clickRoom();
await sleep(400);
check('at the printer before the work: nothing arrives (it is only a printer)', step() === 'office' && arrivals.length === 1, { target: tp && tp.kind, step: step(), said: document.querySelector('#ui > .os-say') && document.querySelector('#ui > .os-say').textContent });
await shot('pace-11-at-the-printer-before-the-work');
await idle(60);
check('... and standing there a minute more changes nothing', step() === 'office', { step: step() });
const sat2 = await sitBack();
check('back in the chair by clicking it', sat2, { posture: w.posture });
const how2 = [await finishTask(), await finishTask()];
const print = await until(() => taskName() === 'print', 4000);
await sleep(600);
check('two tasks, then "Print the report.", haunted, and the line says so', !!print && g.office.errand.haunted === true && /^Work: Print the report\.$|^Collect|printer/i.test(line()), { how: how2, task: taskName(), haunted: g.office.errand.haunted, line: line() });
await shot('pace-12-print-the-report');
// Print, if the print window has a button by now (lane errand's dialog)
const printBtn = [...document.querySelectorAll('.dk-errand button, .dk-print button, [class*="print"] button')].find(b => /print/i.test(b.textContent || ''));
let clickedPrint = false;
if (printBtn) { clickedPrint = await clickEl(printBtn); await sleep(600); }
check('Print clicked if the print window has one' + (printBtn ? '' : ' (it has none yet: lane errand\'s dialog is not in)'), !printBtn || clickedPrint, { button: !!printBtn, clicked: clickedPrint, prompt: g.office.errand.prompt, line: line() });
if (g.office.errand.prompt) {
  check('an errand that needs the room: the line is the errand\'s own prompt', line() === g.office.errand.prompt.trim(), { line: line() });
  await shot('pace-13-errand-prompt');
}
const up3 = await standUp();
await sleep(300);
check('on your feet with the errand up: the line still says where to go' + (g.office.errand.prompt ? '' : ' (no prompt: sit back down)'),
  up3 && (g.office.errand.prompt ? line() === g.office.errand.prompt.trim() : line() === 'Sit back down: click your chair.'), { line: line() });
await shot('pace-14-errand-standing');
const walk2 = await walkTo(O.spots.printer.x, O.spots.printer.z, { stop: 0.5, stopIf: () => step() !== 'office' });
let arrived2 = await until(() => step() === 'window', 2500);
if (!arrived2) { const t = await face(printer); if (t && t.kind === 'printer') await clickRoom(); arrived2 = await until(() => step() === 'window', 2500); }
check('the walk to the printer starts arrival 2, with the work done; the errand is no longer haunted', !!arrived2 && arrivals.length === 2 && arrivals[1].work >= 2 && g.office.errand.haunted === false,
  { walk: walk2, arrivals, haunted: g.office.errand.haunted });
await sleep(2500);
check('no work line in arrival 2', !lineShown(), { line: line() });
await shot('pace-15-arrival-2-pages');
await until(() => S.debug.arrived, 30000);
await sitBack();
await pressPlay();
await until(() => step() === 'play', 15000);

// ---------------------------------------------------------------- stretch 4: a staged task waits for the chair
S.debug.goto(4);
await until(() => S.state.chapter === 4 && step() === 'office' && !cin.active, 8000);
await sleep(800);
// (a jump here can land on the shredding that followed arrival 2's print: an open errand, whose prompt is the
// line; it is done here as one of the stretch's tasks)
await nextTask(null);
const leftover = taskName();
if (leftover === 'print' || leftover === 'shred') {
  check('a leftover errand on the computer: the line is its prompt', line() === g.office.errand.prompt.trim(), { task: leftover, line: line() });
  await finishTask();
  await nextTask(leftover);
}
await sleep(400);
check('stretch 4, seated: a task line', /^Work: .+\.$/.test(line()) && lineShown(), { line: line() });
await shot('pace-20-stretch-4-seated');
while (S.debug.work.done < 2) { if (!(await finishTask())) break; }
await idle(120);
check('stretch 4, one task short: no Sync after two idle minutes', taskName() !== 'sync' && step() === 'office', { task: taskName() });
// the last task, then up before the Sync can be lined up: it waits for you in the chair
const before4 = doneLog.length;
await nextTask(null);
D.debug.finishTask();
await until(() => doneLog.length > before4, 3000);
const up4 = await standUp();
await idle(60);
check('the work done but you are on your feet: no Sync, and the line says to sit down', up4 && taskName() !== 'sync' && line() === 'Sit back down: click your chair.' && step() === 'office', { task: taskName(), line: line() });
await shot('pace-21-staged-task-due-standing');
const sat4 = await sitBack();
const sync = await until(() => taskName() === 'sync', 4000);
await sleep(300);
check('back in the chair: Sync is lined up and the line says so', sat4 && !!sync && line() === 'Work: Wait for Sync.', { line: line() });
await shot('pace-22-wait-for-sync');
const arrived4 = await until(() => step() === 'window', 8000);
check('arrival 4 comes a few seconds into Sync, seated', !!arrived4 && arrivals[arrivals.length - 1].chapter === 4 && arrivals[arrivals.length - 1].work >= 3, { arrivals });
await sleep(1000);
check('no work line in arrival 4', !lineShown(), { line: line() });

// ---------------------------------------------------------------- stretch 5: the dark room (stage 4)
S.debug.goto(5);
await until(() => S.state.chapter === 5 && step() === 'office' && !cin.active, 8000);
await nextTask(null, 8000);
await sleep(900);
check('stretch 5, the room dark since arrival 4: the work line reads over it', /^Work: .+\.$/.test(line()) && lineShown(), { line: line(), stage: O.stage });
await shot('pace-30-dark-room-seated');
await standUp();
await sleep(400);
check('on your feet in the dark room: sit back down', line() === 'Sit back down: click your chair.', { line: line() });
await shot('pace-31-dark-room-standing');
await sitBack();
while (S.debug.work.done < 2) { if (!(await finishTask())) break; }
const arrived5 = await until(() => step() === 'window', 6000);
check('stretch 5: the morning a short beat after the second task', !!arrived5 && arrivals[arrivals.length - 1].chapter === 5 && arrivals[arrivals.length - 1].work >= 2, { arrivals });

// ---------------------------------------------------------------- the cost
cost.sort((a, b) => a - b);
const q = p => r2(cost[Math.min(cost.length - 1, Math.floor(cost.length * p))]);
check('the director stays cheap with the work line: story.update p95 under 0.5 ms', q(0.95) < 0.5, { frames: cost.length, median: q(0.5), p95: q(0.95), p99: q(0.99), max: r2(cost[cost.length - 1]) });
log.push('arrivals ' + JSON.stringify(arrivals));
log.push('tasks finished ' + doneLog.length + ': ' + doneLog.map(d => d.chapter + ':' + d.name + (d.step !== 'office' ? '(' + d.step + ')' : '')).join(' '));
return log;
};
// an exception comes back with its stack and the checks made so far
try { return await proof(); } catch (e) { log.push('ERROR ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); return log; }
