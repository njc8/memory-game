// Lane errand (phase 5): the print and shred errands as a player does them, for
//   node tests/smoke.mjs --lane errand5 --port 8144 --eval tests/errand.eval.js --out <dir>
// Real keys and real mouse presses throughout (smoke.mjs __input); a smoke page has no pointer lock, so the
// mouse is drag-look and a tap is a click (src/player/input.js). The director is held still for part A (as
// tests/walker-proof.eval.js does), so nothing arrives; its office:use listener still runs, so every use
// goes through the director's used() and the errand module as in the game. Part B plays stretch 2 live.
//   A. Print clicked at the desk, on your feet, the blinking job light, the use label, collect (the whir, the
//      page into the tray, the page in your hand), carry it across the floor, shred it, sit back down; the
//      lines the errand says itself and the director's flat lines it leaves alone; sitting down with the page.
//   B. Stretch 2 with the director running: the work, Print, the walk to the printer, arrival 2 starts, and
//      nothing of the errand is left in the room.
// Every check is PASS or FAIL with what it saw; screenshots of every step.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const g = game, w = g.walker, cin = g.cinema, O = g.office, E = O.errand, D = g.desktop, cv = document.getElementById('game');
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => { const t0 = performance.now(); for (;;) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (performance.now() - t0 > ms) return null; await frame(); } };
const r2 = v => +Number(v).toFixed(2);
const deg = r => r2(r * 180 / Math.PI);
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
const onRoom = () => { for (const [x, y] of [[640, 400], [900, 520], [330, 200], [900, 200]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return [640, 400]; };
const click = async () => { const [x, y] = onRoom(); await __input('move', x, y); await __input('down'); await sleep(40); await __input('up'); await sleep(80); };
const heard = [];
for (const t of ['office:use', 'office:page', 'office:printer', 'desktop:task', 'desktop:print', 'errand:haunt', 'errand:sent', 'errand:whir', 'errand:printed', 'errand:feed', 'errand:shredded', 'errand:blink']) g.bus.on(t, e => heard.push({ t, e, at: performance.now() }));
const since = (t0, type) => heard.filter(h => h.at >= t0 && (!type || h.t === type));
let sayLog = [];
const realSay = g.officeUi.say.bind(g.officeUi);
g.officeUi.say = (text, s) => { sayLog.push(text); return realSay(text, s); };
const hudUse = () => { const el = document.querySelector('.lh-hud > .lh-use'); return el && !el.hidden && getComputedStyle(el).display !== 'none' ? el.textContent : ''; };
const thingOf = kind => (O.things || []).find(t => t.kind === kind) || null;
const middle = t => ({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2 });
const handMesh = () => g.renderer.officeScene.children.find(o => o.renderOrder === 20 && o.isMesh);
const B = O.bounds, HW = g.config.player.halfWidth;

// the floor as a quarter-metre grid round the furniture, a breadth-first way across it
const RES = 0.25, GROW = HW + 0.1;
const nx = Math.ceil((B.x1 - B.x0) / RES), nz = Math.ceil((B.z1 - B.z0) / RES);
const boxes = ((O.ground && O.ground.boxes) || []).filter(q => q.y0 < B.floorY + 1.8 && q.y1 > B.floorY + 0.01);
const pointOf = (ix, iz) => ({ x: B.x0 + (ix + 0.5) * RES, z: B.z0 + (iz + 0.5) * RES });
const open = new Uint8Array(nx * nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const { x, z } = pointOf(ix, iz);
  let ok = x >= B.x0 + GROW && x <= B.x1 - GROW && z >= B.z0 + GROW && z <= B.z1 - GROW;
  for (const q of boxes) if (ok && x > q.x0 - GROW && x < q.x1 + GROW && z > q.z0 - GROW && z < q.z1 + GROW) ok = false;
  open[iz * nx + ix] = ok ? 1 : 0;
}
const nearestOpen = (x, z) => { let best = -1, bd = Infinity; for (let i = 0; i < open.length; i++) { if (!open[i]) continue; const p = pointOf(i % nx, Math.floor(i / nx)), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i; } } return best; };
function routeTo(x, z) {
  const from = nearestOpen(w.pos.x, w.pos.z), to = nearestOpen(x, z);
  const prev = new Int32Array(open.length).fill(-1), queue = [from];
  prev[from] = from;
  for (let h = 0; h < queue.length && prev[to] < 0; h++) {
    const i = queue[h], ix = i % nx, iz = Math.floor(i / nx);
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
// W held (a real key), the view steered along the way at eye level, as a person walks
async function walkTo(x, z, stop = 1.2, ms = 40000, during) {
  const path = routeTo(x, z);
  if (!path) return { ok: false, why: 'no way there' };
  const t0 = performance.now();
  let frames = 0, worst = 0, last = performance.now();
  await __input('keydown', 'KeyW');
  for (const p of path) {
    while (Math.hypot(p.x - w.pos.x, p.z - w.pos.z) >= 0.18 && Math.hypot(x - w.pos.x, z - w.pos.z) >= stop) {
      w.yaw = Math.atan2(-(p.x - w.pos.x), -(p.z - w.pos.z)); w.pitch = 0;
      await frame();
      const now = performance.now(); frames++; worst = Math.max(worst, now - last); last = now;
      if (during && during() === 'stop') { await __input('keyup', 'KeyW'); return { ok: true, stopped: true, seconds: r2((now - t0) / 1000) }; }
      if (now - t0 > ms) { await __input('keyup', 'KeyW'); return { ok: false, why: 'took too long' }; }
    }
    if (Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
  }
  await __input('keyup', 'KeyW');
  await sleep(250);
  const s = (performance.now() - t0) / 1000;
  return { ok: true, seconds: r2(s), fps: r2(frames / s), worstMs: r2(worst) };
}
// Walk up to a thing facing it at eye level, then aim at it with the mouse (real drags, a few pixels at a
// time) until the crosshair is on it, as a person does. Returns how far down the view had to turn.
async function aimAt(t) {
  const m = middle(t);
  w.yaw = Math.atan2(-(m.x - w.pos.x), -(m.z - w.pos.z)); w.pitch = 0;
  await frame(); await frame();
  const [x, y] = onRoom();
  let yy = y, drags = 0;
  while ((!w.target || w.target.id !== t.id) && w.pitch > -1.2 && drags < 40) {
    await __input('move', x, yy); await __input('down');
    await __input('move', x, yy + 12, 3); await __input('up');
    drags++; await frame(); await frame();
  }
  // a little further, past the edge of the box, as nobody stops at the very first pixel
  if (w.target && w.target.id === t.id) { await __input('move', x, yy); await __input('down'); await __input('move', x, yy + 10, 2); await __input('up'); await frame(); await frame(); }
  return { on: !!w.target && w.target.id === t.id, down: deg(-w.pitch), distance: r2(Math.hypot(m.x - w.pos.x, m.z - w.pos.z)), label: hudUse() };
}
const stand = async () => { await key('KeyW'); await until(() => cin.afoot && w.posture === 'standing', 3000); await sleep(150); };
const sitAtChair = async () => {
  const chair = thingOf('chair'), c = middle(chair);
  await walkTo(c.x, c.z, 1.1);
  const a = await aimAt(chair);
  await click();
  await until(() => w.posture === 'seated' && !cin.active, 6000);
  await sleep(300);
  return a;
};

// ---------------------------------------------------------------- A. the errand, the director held still
check('the errand, the walker, the desktop and the room are the real ones', !!E && !E.isStub && !!w && !w.isStub && !!D && !D.isStub && typeof O.props.printout === 'function',
  { errand: !!E && !E.isStub, walker: !!w && !w.isStub, desktop: !!D && !D.isStub, props: !!(O.props && O.props.printout) });
if (g.story.state.step === 'start' || g.story.state.step === 'opening') { await until(() => g.story.state.step === 'opening', 3000); g.story.debug.skip(); }
await until(() => g.story.state.step === 'office' && !w.locked && !cin.active, 8000);
const storyUpdate = g.story.update;
g.story.update = () => {};
await sleep(400);
const printer = thingOf('printer'), shredder = thingOf('shredder');

// 1. the print dialog
D.nextTask('print');
await sleep(900);
const win = D.debug.current && D.debug.current.el, go = win && win.querySelector('.dk-errand-go');
const winText = win ? win.textContent.replace(/\s+/g, ' ') : '';
check('1. "Print the report." is a print dialog: the document, the printer, Copies 1, and a Print button',
  !!go && go.textContent === 'Print' && /Q3_report_FINAL\.pdf, 1 page/.test(winText) && /PRN-04-B, back wall/.test(winText) && /Copies\s*1/.test(winText),
  { text: winText.slice(0, 200), button: go && go.textContent });
check('1. before Print the errand asks nothing of the room (the work line shows the task\'s own line)', E.prompt === '' && E.busy && E.state.mode === 'dialog', E.state);
await shot('e01-print-dialog');
// a real click on Print
{
  const t0 = performance.now(), r = go.getBoundingClientRect();
  await __input('move', r.left + r.width / 2, r.top + r.height / 2, 4); await __input('down'); await sleep(50); await __input('up');
  await sleep(300);
  const status = win.querySelector('.dk-errand-status');
  check('1. clicking Print: "Sent to PRN-04-B. Collect it from the printer.", desktop:print, errand:sent, and the job waits at the printer',
    since(t0, 'desktop:print').length === 1 && since(t0, 'errand:sent').length === 1 && status && status.textContent === 'Sent to PRN-04-B. Collect it from the printer.' && E.state.mode === 'waiting' && go.disabled,
    { status: status && status.textContent, heard: since(t0).map(h => h.t), mode: E.state.mode });
  check('6. the work line now says where to go', E.prompt === 'Collect the report from the printer (back wall).', E.prompt);
  await shot('e02-print-sent');
}

// 2. on your feet; the light blinks while the job waits, seen from across the room
await stand();
{
  const t0 = performance.now();
  const p = middle(printer);
  // halfway across the floor, then look at the printer
  await walkTo(p.x - 1.5, p.z - 5.5, 0.6);
  await cin.lookAt({ x: p.x, y: p.y + 0.2, z: p.z }, 0.4);
  let shotOn = false;
  for (const t1 = performance.now(); performance.now() - t1 < 3000;) {
    await frame();
    if (!shotOn && heard.length && heard[heard.length - 1].t === 'errand:blink' && performance.now() - heard[heard.length - 1].at < 120) { shotOn = true; await shot('e03-job-light-blinking'); }
  }
  const blinks = since(t0, 'errand:blink').length;
  check('2. the job light blinks while the job waits (a tick each time it comes on, about once a second)', blinks >= 3 && blinks <= 8, { blinks, seconds: r2((performance.now() - t0) / 1000) });
}

// 3. at the printer: aim, and the HUD says what a click does
const walkP = await walkTo(middle(printer).x, middle(printer).z, 1.3);
const aimP = await aimAt(printer);
check('3. walked to the printer, and the crosshair finds it with the head turned only a little down', walkP.ok && aimP.on && aimP.down <= 25, { walk: walkP, aim: aimP });
check('3. the HUD\'s use label says what a click does: "Collect the printout"', aimP.label === 'Collect the printout', aimP.label);
await shot('e04-use-label-collect');

// 4. collect: the whir, the page slides into the tray, the page in your hand
{
  const t0 = performance.now(), says0 = sayLog.length;
  await click();
  check('4. using the printer with the job waiting: it whirs (errand:whir), no flat line', since(t0, 'errand:whir').length === 1 && sayLog.length === says0 && E.state.mode === 'collecting',
    { heard: since(t0).map(h => h.t), said: sayLog.slice(says0), mode: E.state.mode });
  await cin.lookAt(O.spots.tray, 0.3);
  await sleep(450);
  await shot('e05-printing-into-the-tray');
  await until(() => E.hand, 3000);
  const took = (performance.now() - t0) / 1000;
  const tasks = since(t0, 'desktop:task').map(h => h.e.name + (h.e.done ? ':done' : ''));
  check('4. about a second later the page is in your hand; "Collected." (the print task done) and "Shred the report." up at once',
    E.hand && took > 1 && took < 2.2 && tasks.includes('print:done') && tasks.includes('shred') && D.task && D.task.name === 'shred' && !D.task.done,
    { seconds: r2(took), tasks, desk: D.task });
  check('4. errand:printed from the printer', since(t0, 'errand:printed').some(h => h.e.from === 'printer'));
  check('5. the work line now says where to take it', E.prompt === 'Take the report to the shredder (by the filing cabinets).', E.prompt);
  // look up off the printer, level, to see the page in your hand
  // turned toward the middle of the room
  await cin.look(Math.atan2(-((B.x0 + B.x1) / 2 - w.pos.x), -((B.z0 + B.z1) / 2 - w.pos.z)), -0.08, 0.5);
  await sleep(400);
  const hm = handMesh();
  check('4. the page is in your hand: drawn at the bottom right of the view while you stand', !!hm && hm.visible, { visible: hm && hm.visible });
  await shot('e06-page-in-hand');
}

// the printer again: nothing else is waiting (the errand's own line, not "Paper jam")
{
  const p = middle(printer);
  await cin.lookAt(p, 0.3); await aimAt(printer);
  const says0 = sayLog.length;
  await click(); await sleep(250);
  check('7. the printer again with the page in your hand: the errand says its own line', sayLog.slice(says0).join('|') === 'Nothing else is waiting.', sayLog.slice(says0));
  await sleep(500);
}

// 5. carry it across the floor to the shredder (the page in view the whole way)
let hidden = 0, frames = 0, errandMs = [];
const walkS = await walkTo(middle(shredder).x, middle(shredder).z, 1.2, 40000, () => {
  frames++;
  const hm = handMesh(); if (!hm || !hm.visible) hidden++;
  const t0 = performance.now(); E.update(0); errandMs.push(performance.now() - t0);
});
check('5. carried across the floor: the page in view the whole way', walkS.ok && hidden <= 2 && frames > 60, { walk: walkS, framesWithoutIt: hidden, frames });
errandMs.sort((a, b) => a - b);
check('errand.update is cheap (median and worst of a walk)', errandMs[errandMs.length >> 1] < 0.05 && errandMs[errandMs.length - 1] < 1, { medianMs: +errandMs[errandMs.length >> 1].toFixed(4), worstMs: +errandMs[errandMs.length - 1].toFixed(3) });
check('60 fps (or the battery cap of about 30) while walking with the page', walkS.fps > 27, { fps: walkS.fps, worstFrameMs: walkS.worstMs });
await shot('e07-carrying-to-the-shredder');
const aimS = await aimAt(shredder);
check('5. at the shredder: the crosshair finds it with the head turned only a little down, and the label says "Shred the report"', aimS.on && aimS.down <= 25 && aimS.label === 'Shred the report', aimS);
await shot('e08-use-label-shred');
{
  const t0 = performance.now(), says0 = sayLog.length;
  await click();
  check('5. using the shredder with the page: it goes in (errand:feed), no flat line, the empty grind left out (the use is marked taken)',
    since(t0, 'errand:feed').length === 1 && sayLog.length === says0 && since(t0, 'office:use').some(h => h.e.kind === 'shredder' && h.e.taken),
    { heard: since(t0).map(h => h.t), said: sayLog.slice(says0) });
  await sleep(500);
  await shot('e09-shredding');
  await until(() => since(t0, 'errand:shredded').length, 3000);
  await sleep(100);
  check('5. "Shredded.": the shred task done, the page gone', D.task && D.task.name === 'shred' && D.task.done && !E.hand && since(t0, 'desktop:task').some(h => h.e.name === 'shred' && h.e.done),
    { desk: D.task, hand: E.hand });
  check('6. the way back: the work line says to sit down', E.prompt === 'Sit back down: click your chair.', E.prompt);
  await sleep(900);
  await shot('e10-shredded');
}
// 7. the shredder again: the director's flat line, unchanged
{
  const says0 = sayLog.length;
  await click(); await sleep(250);
  check('7. the shredder with nothing in your hand: "Nothing to shred." (the director\'s)', sayLog.slice(says0).join('|') === 'Nothing to shred.', sayLog.slice(says0));
}
// 6. back to the chair
{
  const a = await sitAtChair();
  check('6. the chair: the label says "Sit down", a click sits you down, and nothing of the errand is left', a.label === 'Sit down' && w.posture === 'seated' && E.prompt === '' && !E.busy, { label: a.label, posture: w.posture, prompt: E.prompt });
  await until(() => D.task && !D.task.done && D.task.name !== 'shred', 4000);
  check('6. at the desk the next task is waiting', !!D.task && D.task.name !== 'shred' && D.task.name !== 'print', D.task);
  await shot('e11-back-at-the-desk');
}

// 7. every other use gets its flat line: the printer with no job; the printer before Print
{
  await stand();
  const p = middle(printer);
  await walkTo(p.x, p.z, 1.3); await aimAt(printer);
  let says0 = sayLog.length;
  check('7. the printer with no job: the HUD names it ("Printer")', hudUse() === 'Printer', hudUse());
  await click(); await sleep(300);
  check('7. the printer with no job: "Paper jam. There is no paper in it." (the director\'s)', sayLog.slice(says0).join('|') === 'Paper jam. There is no paper in it.', sayLog.slice(says0));
  D.nextTask('print'); await sleep(600);
  says0 = sayLog.length;
  await sleep(450); await click(); await sleep(300);
  check('7. the printer before Print was clicked: "Nothing has been sent to it yet." (the errand\'s own line)', sayLog.slice(says0).join('|') === 'Nothing has been sent to it yet.', sayLog.slice(says0));
  await shot('e12-nothing-sent-yet');
}

// 8. sitting down with the page keeps it
{
  await sitAtChair();
  const r = D.debug.current.el.querySelector('.dk-errand-go').getBoundingClientRect();
  await __input('move', r.left + r.width / 2, r.top + r.height / 2, 4); await __input('down'); await sleep(50); await __input('up');
  await sleep(300);
  await stand();
  await walkTo(middle(printer).x, middle(printer).z, 1.3); await aimAt(printer); await click();
  await until(() => E.hand, 3000);
  await sitAtChair();
  await sleep(600);
  const hm = handMesh();
  check('8. sat down with the page: kept, not drawn in the chair, the shred task still open, the work line still asking',
    E.hand && (!hm || !hm.visible) && D.task && D.task.name === 'shred' && !D.task.done && E.prompt === 'Take the report to the shredder (by the filing cabinets).',
    { hand: E.hand, drawn: hm && hm.visible, desk: D.task, prompt: E.prompt });
  await shot('e13-seated-with-the-page');
  await stand();
  await until(() => { const m = handMesh(); return m && m.visible; }, 2000);
  check('8. up again: the page comes back up into view', !!handMesh() && handMesh().visible);
  E.reset();
  await sleep(200);
  check('reset(): no page in your hand, no job; the shred task left open finds its page in the tray', !E.hand && E.state.mode === 'tray' && E.prompt === 'Collect the report from the printer (back wall).', E.state);
  E.reset();
}
g.story.update = storyUpdate;

// ---------------------------------------------------------------- B. stretch 2, live: the haunted printer
{
  if (w.posture === 'standing') { await w.sitDown(); await sleep(300); }
  g.story.debug.goto(2);
  await until(() => g.story.state.step === 'office' && !cin.active, 10000);
  await sleep(600);
  // the work first: finish what the desktop puts up until the print errand comes (lane pace: 2 tasks, then print)
  const t0 = performance.now();
  for (let i = 0; i < 6 && !(D.task && D.task.name === 'print' && !D.task.done); i++) {
    await until(() => D.task && !D.task.done, 6000);
    if (D.task && D.task.name === 'print') break;
    D.debug.finish(); await sleep(400);
  }
  const up = await until(() => D.task && D.task.name === 'print' && !D.task.done, 20000);
  await until(() => E.haunted, 3000);
  check('B. stretch 2: after the work "Print the report." is up and the director has set errand.haunted', !!up && E.haunted, { task: D.task, haunted: E.haunted, seconds: r2((performance.now() - t0) / 1000) });
  await sleep(700);
  await shot('e14-stretch2-print');
  const go2 = D.debug.current && D.debug.current.el.querySelector('.dk-errand-go');
  if (go2) { const r = go2.getBoundingClientRect(); await __input('move', r.left + r.width / 2, r.top + r.height / 2, 4); await __input('down'); await sleep(50); await __input('up'); await sleep(300); }
  check('B. Print clicked: the job waits at the printer (haunted or not)', E.state.mode === 'waiting', E.state);
  await stand();
  const says0 = sayLog.length, t1 = performance.now();
  const p = middle(printer);
  const walk2 = await walkTo(p.x, p.z, 1.3, 40000, () => (g.story.state.step !== 'office' ? 'stop' : null));
  // the walk is what counts; if the arrival has not begun by itself, using the printer is the haunting
  let used = false;
  if (g.story.state.step === 'office') { await aimAt(printer); if (g.story.state.step === 'office') { await click(); used = true; } }
  const started = await until(() => g.story.state.step !== 'office', 15000);
  check('B. arrival 2 starts at the printer (by the walk, or the haunted use: errand:haunt)', !!started && (!used || since(t1, 'errand:haunt').length === 1),
    { step: g.story.state.step, used, haunts: since(t1, 'errand:haunt').length, walk: walk2 });
  check('B. no flat line at the haunted printer, and no whir or page of the errand\'s', !sayLog.slice(says0).some(s => /Paper jam|Nothing/.test(s)) && !since(t1, 'errand:whir').length && !E.hand,
    { said: sayLog.slice(says0), whir: since(t1, 'errand:whir').length, hand: E.hand });
  // look at the printer's tray, as anyone standing there would
  { const tr = O.spots.tray; w.yaw = Math.atan2(-(tr.x - w.pos.x), -(tr.z - w.pos.z)); w.pitch = Math.atan2(tr.y - w.eye.y, Math.hypot(tr.x - w.pos.x, tr.z - w.pos.z)); }
  await sleep(1500);
  await shot('e15-arrival2-printing');
  await sleep(2500);
  check('B. the haunted printer prints lane H\'s pages as before (office:printer on, office:page)', since(t1, 'office:printer').some(h => h.e && h.e.on) && since(t1, 'office:page').length >= 3,
    { printer: since(t1, 'office:printer').map(h => h.e && h.e.on), pages: since(t1, 'office:page').length });
  check('B. arrival 2 has reset the errand: nothing in your hand, no job, no light, no prompt', !E.hand && !E.state.job && E.prompt === '' && !E.haunted, E.state);
  await shot('e16-arrival2-pages');
  const opened = await until(() => g.story.state.step === 'window' && D.gameWindow !== 'hidden', 20000);
  check('B. arrival 2 plays on to the window as before (lane H\'s printed pages untouched)', !!opened, { step: g.story.state.step, window: D.gameWindow });
  await sleep(1500);
  await shot('e17-arrival2-window');
}
return log;
