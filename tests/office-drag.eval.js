// No drag outlives its press in the office (story mode), with real (trusted) mouse input:
//   node tests/smoke.mjs --lane drag --port 8304 --query mode=story --eval tests/office-drag.eval.js [--out <dir>]
// QA found a dragged "FINAL_v2.doc" tile stuck over the next task's "Confirm approval" dialog: the files task
// ended while the file was held, and the ghost (on the desktop page, outside the task's window) was only ever
// removed by a pointerup on the file. Each case below holds a FINAL file mid-drag, ends the drag some other
// way, and checks the ghost and the faded original are gone at once, and that nothing is filed by accident.
// The story stays alive (its clock slowed so it does not interrupt on its own) and is used for real in the
// last case. Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const until = async (fn, ms = 8000) => { const t0 = performance.now(); while (!fn()) { if (performance.now() - t0 > ms) return false; await sleep(50); } return true; };
const S = game.story, D = game.desktop;
const input = window.__input;
if (!S || !S.debug || !D || D.isStub || !input) { check('story, desktop and trusted input are loaded', false, { story: !!S, desktop: !!D, input: !!input }); return log; }
const screenEl = D.debug.screen;
const ghosts = () => screenEl.querySelectorAll('.dk-ghost').length;
const faded = () => screenEl.querySelectorAll('.dk-file.is-dragging').length;
const clean = () => ({ ghosts: ghosts(), faded: faded() });
const isClean = c => c.ghosts === 0 && c.faded === 0;
const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const taskName = () => D.task && D.task.name;

await until(() => S.state.step === 'office' && D.isOpen && D.task, 15000);
S.debug.hurry(0.0001);         // the office stretch holds until a case moves the story on itself
await sleep(2500);             // seated, the page fitted onto the monitor
check('story mode boots into the office with a task on the computer', S.state.step === 'office' && game.layer === 'office' && !!taskName(), { step: S.state.step, layer: game.layer, task: D.task });

// A fresh files task; the second FINAL file is the one QA was holding.
async function filesTask() {
  if (game.layer !== 'office') { game.layer = 'office'; game.debugPlay(); await sleep(300); }
  if (!D.isOpen) D.open();
  D.hideGameWindow();
  D.nextTask('files');
  await sleep(700);
  const files = [...screenEl.querySelectorAll('.dk-files .dk-file')];
  const finals = files.filter(f => /^FINAL/.test(f.dataset.name));
  return { files, finals, archive: screenEl.querySelector('.dk-files .dk-archive'), task: D.debug.current };
}
// Press on the file and drag it toward `to` (screen px) with the button held.
async function hold(f, to) {
  const a = centre(f);
  await input('move', a.x, a.y, 2);
  await input('down');
  await input('move', a.x + (to.x - a.x) * 0.5, a.y + (to.y - a.y) * 0.5, 8);
  await input('move', to.x, to.y, 6);
  await sleep(80);
}
const beside = archive => { const c = centre(archive); return { x: c.x - 120, y: c.y }; };
async function each(name, fn) {
  try { await fn(); } catch (e) { check(name + ' (ran)', false, String(e && e.message || e)); }
  try { await input('up'); } catch (e) { /* already up */ }
  try { await input('focus'); } catch (e) { /* focused */ }
  await sleep(400);
  // a leftover from a failing case must not make the next one fail too
  for (const g of screenEl.querySelectorAll('.dk-ghost')) g.remove();
  for (const f of screenEl.querySelectorAll('.dk-file.is-dragging')) f.classList.remove('is-dragging');
}

// ---------------------------------------------------------------- ordinary drags still work
await each('drop', async () => {
  const t = await filesTask();
  await hold(t.finals[0], centre(t.archive));
  const during = ghosts();
  await input('up');
  check('a FINAL dropped on Archive is filed, and its ghost goes', during === 1 && isClean(clean()) && t.task.filed === 1, { during, ...clean(), filed: t.task.filed });
});
await each('last drop', async () => {
  const t = await filesTask();
  for (const f of t.finals) { await hold(f, centre(t.archive)); await input('up'); await sleep(300); }
  const filed = t.task.filed;
  await until(() => taskName() === 'approve', 4000);
  check('the last FINAL dropped finishes the task with no ghost left', filed === 3 && taskName() === 'approve' && isClean(clean()), { filed, next: taskName(), ...clean() });
});
await each('outside', async () => {
  const t = await filesTask();
  await hold(t.finals[1], { x: 6, y: 6 });
  await input('up');
  check('released over the room outside the computer: the ghost goes, nothing is filed', isClean(clean()) && t.task.filed === 0, { ...clean(), filed: t.task.filed });
});
await each('off window', async () => {
  const t = await filesTask();
  await hold(t.finals[1], { x: -60, y: window.innerHeight + 80 });
  await input('up');
  check('released outside the browser window: the ghost goes, nothing is filed', isClean(clean()) && t.task.filed === 0, { ...clean(), filed: t.task.filed });
});

// ---------------------------------------------------------------- the drag ends some other way
await each('finish', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  const during = ghosts();
  D.debug.finishTask();                        // the task is over while the file is held
  await until(() => taskName() === 'approve', 4000);
  await sleep(300);
  await shot('drag-1-finished-while-held');
  const seen = clean();
  await input('up');
  check('the task finishing mid-drag: no ghost over the next task (the QA report)', during === 1 && taskName() === 'approve' && isClean(seen) && isClean(clean()), { during, next: taskName(), whileHeld: seen, afterRelease: clean() });
});
await each('replaced', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  D.nextTask('approve');                       // what the story's lined-up task (chapters 3 and 4) does
  await sleep(400);
  const seen = clean();
  await input('up');
  check('another task replacing it mid-drag: the ghost goes with it', isClean(seen) && isClean(clean()), { whileHeld: seen, afterRelease: clean() });
});
await each('cover', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  D.showGameWindow('blinds');                  // a Memory Game window comes over the desktop
  await until(() => D.gameWindow !== 'hidden', 3000);
  await sleep(100);
  const seen = clean();
  await input('move', centre(t.archive).x, centre(t.archive).y, 4);
  await input('up');
  check('a game window covering the desktop mid-drag: the drag is let go, nothing is filed', isClean(seen) && isClean(clean()) && t.task.filed === 0, { whileHeld: seen, afterRelease: clean(), filed: t.task.filed });
  D.hideGameWindow();
});
await each('close', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  D.close();
  await sleep(100);
  const seen = clean();
  await input('up');
  D.open();
  await sleep(300);
  check('the desktop closing mid-drag: no ghost when it opens again', isClean(seen) && isClean(clean()), { whileClosed: seen, reopened: clean() });
});
await each('layer', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  game.layer = 'game';                         // into the game (main.js asks for pointer lock)
  await sleep(300);
  const seen = clean();
  await input('up');
  game.layer = 'office'; game.debugPlay();
  await sleep(500);
  check('the layer flipping to the game mid-drag: no ghost back in the office', isClean(seen) && isClean(clean()), { inGame: seen, back: clean() });
});
await each('capture', async () => {
  const t = await filesTask();
  const f = t.finals[1];
  await hold(f, beside(t.archive));
  const had = f.hasPointerCapture(1);
  document.getElementById('game').setPointerCapture(1);   // something else takes the pointer
  await input('move', 300, 300, 3);
  const seen = clean();
  await input('up');
  check('pointer capture lost mid-drag: the ghost goes', had && isClean(seen) && isClean(clean()) && t.task.filed === 0, { hadCapture: had, afterLoss: seen, afterRelease: clean() });
});
await each('blur', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  await input('blur');                         // another tab takes focus while the button is held
  await sleep(200);
  const seen = clean();
  await input('up');
  await input('focus');
  await sleep(200);
  check('the window losing focus mid-drag: the drag is let go at once', document.hasFocus() && isClean(seen) && isClean(clean()) && t.task.filed === 0, { away: seen, back: clean(), filed: t.task.filed });
});
// ---------------------------------------------------------------- the room's drag-look (cinema.js)
await each('look', async () => {
  D.hideGameWindow();
  const C = game.cinema, canvas = document.getElementById('game');
  const at = { x: 160, y: 600 };               // the room, below the lamp, clear of the computer and the HUD
  await input('move', at.x, at.y, 2);
  await sleep(150);
  const y0 = C.view.yaw;
  await input('down');
  await input('move', at.x + 40, at.y, 6);
  await sleep(150);
  const turned = Math.abs(C.view.yaw - y0) > 0.01, held = canvas.style.cursor;
  document.body.setPointerCapture(1);          // something else takes the pointer, and the release with it
  await input('move', at.x + 50, at.y, 2);
  await input('up');
  await sleep(150);
  const y1 = C.view.yaw;
  await input('move', at.x + 160, at.y, 10);   // the mouse moves on with no button held
  await sleep(250);
  const drift = Math.abs(C.view.yaw - y1);
  check('the room drag-look ends when its press loses capture: moving the mouse after does not turn the head',
    turned && held === 'grabbing' && drift < 0.005 && canvas.style.cursor === 'grab',
    { turned, held, drift: +drift.toFixed(3), cursor: canvas.style.cursor });
});
// last: it moves the story on. Story v3's first arrival takes the screen away from the task: the lights die
// first, and about five seconds in the computer shows nothing but its one dot (lane D's dot), with the file
// still held.
await each('story', async () => {
  const t = await filesTask();
  await hold(t.finals[1], beside(t.archive));
  S.debug.hurry(1);
  S.debug.office();
  const taken = await until(() => D.screenMode === 'dot' || (D.dark && D.dark !== 'off'), 14000);
  await sleep(300);
  await shot('drag-2-story-interrupts-while-held');
  const seen = clean();
  await input('up');
  check("the story's first arrival taking the screen mid-drag (the dot): the ghost goes, and nothing is filed", taken && isClean(seen) && isClean(clean()) && t.task.filed === 0,
    { step: S.state.step, screen: D.screenMode, dark: D.dark, whileHeld: seen, afterRelease: clean(), filed: t.task.filed });
});

const fails = log.filter(l => l.startsWith('FAIL')).length;
log.push(fails ? fails + ' FAIL' : 'all PASS');
return log;
