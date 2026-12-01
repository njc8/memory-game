// The way back to work at the end of a chapter (docs/STORY.md "Going in and coming back"), in a real page:
//   node tests/smoke.mjs --lane pullback5 --port 8148 --out /private/tmp/claude-501/gallery-pullback5/<run> --eval tests/pullback.eval.js
// (add --query 'chapters=1' to end fewer chapters; the default is chapters 1 and 3)
// Each chapter is reached with story.debug.goto(ch) and debug.office() (the stretch's work is the pace lane's
// test), its window opened by the arrival as the story plays it, Play pressed (desktop.debug.pressPlay()), the
// dive watched, and the goal met with debug.goal(). From then on nothing is touched: the thought, the flip
// back to the office, the pull back from the screen to the chair, the cursor to the close button, the window
// closing, the colour draining, "Back to work." and the next stretch are the story's own, at its own pace.
// Every frame from the goal to the next stretch is recorded after lane D has fitted its page (the last thing
// in the frame that places anything): the camera, the page's quad against the monitor's projected corners,
// what the computer shows, the island's clock and its creatures. Times are the page's own frame clock (the dt
// main.js hands every lane), so a frame held for a screenshot (below) costs the timeline nothing. Every check
// is PASS or FAIL with what it saw.
// Screenshots, pb-<ch>-<n>-<what>.png, eight per chapter: the last of the game (in the gap after the thought),
// the first frame back in the office, the lean back a third and two thirds of the way (these four frame-exact:
// the page's animation frames are held while each is taken, and given back with a clock that has no gap in it,
// so the camera never jumps for it), then in real time (from here on lane D's own timers run, which a held
// frame would cut short) the chair as the lean ends, the cursor on its way to the close button, the colour
// draining, and "Back to work.".
const log = [], hooks = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const hook = (what, why) => { if (!hooks.some(h => h.startsWith(what + ':'))) hooks.push(what + ': ' + why); };
const until = async (fn, ms = 10000, every = 40) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const S = game.story, D = game.desktop, C = game.cinema, O = game.office, H = O && O.haunt, R = game.renderer, cam = R.camera;
const st = () => S.state;
const r2 = v => +Number(v).toFixed(2), r3 = v => +Number(v).toFixed(3);
const fit = await import('/src/office/desktop-fit.js');
const chapters = (new URLSearchParams(location.search).get('chapters') || '1,3').split(',').map(Number).filter(n => n >= 1 && n <= 4);
hook('story.debug.goto(ch) and debug.office()', 'the office stretch and its work are lane pace\'s own test; the arrival itself plays as the story plays it');
hook('desktop.debug.pressPlay()', 'clicking Play for real is e2e-story2\'s; here only the way out of the chapter matters');
hook('story.debug.goal()', 'how each goal is met is the chapter\'s own test; from the goal on nothing is touched');

const screenEl = D.debug.screen, drainEl = document.querySelector('.dk-drain'), cursorEl = screenEl.querySelector('.dk-cursor');
const wordEl = screenEl.querySelector('.dk-word'), workEl = document.querySelector('.os-work');
const visible = el => !!el && !el.hidden && getComputedStyle(el).visibility !== 'hidden' && +getComputedStyle(el).opacity > 0.02;
// The page's four corners on screen, from the transform lane D wrote (matrix3d, column-major, origin 0 0).
function pageQuad() {
  const t = screenEl.style.transform, m = /matrix3d\(([^)]+)\)/.exec(t || '');
  if (!m) return null;
  const v = m[1].split(',').map(Number), Wp = parseFloat(screenEl.style.width), Hp = parseFloat(screenEl.style.height);
  const at = (x, y) => { const w = v[3] * x + v[7] * y + v[15]; return { x: (v[0] * x + v[4] * y + v[12]) / w, y: (v[1] * x + v[5] * y + v[13]) / w }; };
  return [at(0, 0), at(Wp, 0), at(Wp, Hp), at(0, Hp)];
}
// The monitor's corners as this frame's camera projects them (what the renderer drew).
function monitorQuad() {
  const m = O.monitor;
  cam.updateMatrixWorld();
  return fit.monitorCorners(m, cam.position).map(c => fit.projectPoint(cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, c, innerWidth, innerHeight));
}
const dMon = () => Math.hypot(cam.position.x - O.monitor.x, cam.position.y - O.monitor.y, cam.position.z - O.monitor.z);
const dSeat = () => Math.hypot(cam.position.x - O.seat.x, cam.position.y - O.seat.y, cam.position.z - O.seat.z);

// ---------------------------------------------------------------- holding a frame for a screenshot
// requestAnimationFrame is wrapped: while `held`, the callbacks asked for wait, and when they are given back
// every timestamp the page sees from then on is shifted by the time it was held, so main.js's frame clock
// runs on as if no time had passed.
const realRAF = window.requestAnimationFrame.bind(window);
let held = null, heldAt = 0, shift = 0;
const waiting = [];
window.requestAnimationFrame = cb => { if (held) { waiting.push(cb); return 0; } return realRAF(ts => cb(ts - shift)); };
function holdFrame(name) { if (!held) { held = name; heldAt = performance.now(); } }
async function takeHeld(file) {
  await shot(file);
  shift += performance.now() - heldAt;
  held = null;
  for (const cb of waiting.splice(0)) realRAF(ts => cb(ts - shift));
}

// ---------------------------------------------------------------- every frame, after lane D's fit
let rec = null, entityCalls = 0, clk = 0, frameShots = null;
const realEntities = game.entities.update;
game.entities.update = function (dt) { if (rec && game.layer === 'office') entityCalls++; return realEntities.call(this, dt); };
const realD = D.update;
D.update = function (dt) {
  const r = realD.call(this, dt);
  if (rec) {
    clk += dt;
    const office = game.layer === 'office', pageOn = office && !!D.monitorRect && visible(screenEl);
    let err = null;
    if (pageOn) {
      const a = pageQuad(), b = monitorQuad();
      if (a && b.every(p => p.visible !== false || p.w > 0)) err = Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
    }
    const hs = H && H.state;
    rec.push({
      t: clk, layer: game.layer, step: st().step, ch: st().chapter, mode: game.mode,
      x: cam.position.x, y: cam.position.y, z: cam.position.z, yaw: cam.rotation.y, pitch: cam.rotation.x, fov: cam.fov,
      dMon: dMon(), dSeat: dSeat(), active: !!C.active, gw: D.gameWindow, screen: D.screenMode,
      cursor: !!cursorEl && cursorEl.classList.contains('is-on'), word: !!wordEl && wordEl.classList.contains('is-on'),
      drain: !!drainEl && !drainEl.hidden, task: D.task ? D.task.name : null, work: visible(workEl) && !!workEl.textContent.trim(),
      live: !!(hs && hs.live), quad: !!(hs && hs.screen && hs.screen.shown), pageOn, err,
      time: game.time ? game.time.t : null, thought: !!st().thought,
    });
    // the frame-exact shots: asked for by the frame they are of (it is on the canvas until the next one)
    if (frameShots && !held) {
      const f = rec[rec.length - 1], flipT = frameShots.flipT;
      if (f.layer === 'office' && flipT < 0) frameShots.flipT = f.t;
      const since = frameShots.flipT >= 0 ? f.t - frameShots.flipT : -1;
      const want = frameShots.todo[0];
      const due = want === 'game' ? f.layer === 'game' && f.step === 'thought' && !f.thought && frameShots.thoughtSeen
        : want === 'flip' ? since === 0
        : want === 'lean-1' ? since >= STORY_LEAN / 3
        : want === 'lean-2' ? since >= STORY_LEAN * 2 / 3
        : false;
      if (f.thought) frameShots.thoughtSeen = true;
      if (due) { frameShots.todo.shift(); holdFrame(want); }
      else if (want === 'game' && f.layer === 'office') frameShots.todo.shift();      // (no gap seen: none)
    }
  }
  return r;
};

const { STORY } = await import('/src/story/chapters.js');
const STORY_LEAN = STORY.leanBack || STORY.pullOut;

async function intoChapter(ch) {
  S.debug.goto(ch);
  await until(() => st().chapter === ch && st().step === 'office', 5000);
  await until(() => !C.active, 4000);
  S.debug.office();
  const open = await until(() => S.debug.arrived && D.gameWindow === 'windowed', 30000);
  await sleep(600);
  if (D.debug.pressPlay) D.debug.pressPlay();
  if (st().step === 'window') S.debug.play();
  const playing = await until(() => st().step === 'play' && game.layer === 'game' && !C.active, 15000);
  if (game.mode !== 'play') game.debugPlay();
  await sleep(1200);
  return !!open && !!playing;
}

async function endChapter(ch) {
  const out = { chapter: ch };
  check('ch' + ch + ': into the chapter', await intoChapter(ch), { step: st().step, layer: game.layer });
  rec = []; entityCalls = 0;
  const timeAtGoal = game.time.t;
  S.debug.goal();
  // the screenshots: five frame-exact ones as the frames come, then three in real time
  const shots = [], s0 = performance.now(), cls = el => !!el && el.classList.contains('is-on');
  const take = async (name, what) => { const file = 'pb-' + ch + '-' + (shots.length + 1) + '-' + name; await shot(file); shots.push({ name: file, what, at: r2(clk) }); };
  frameShots = { todo: ['game', 'flip', 'lean-1', 'lean-2'], flipT: -1, thoughtSeen: false };
  while (frameShots.todo.length || held) {
    if (held) { const what = held, file = 'pb-' + ch + '-' + (shots.length + 1) + '-' + what; await takeHeld(file); shots.push({ name: file, what, at: r2(clk) }); }
    if (performance.now() - s0 > 30000) break;
    await sleep(4);
  }
  frameShots = null;
  // in real time each shot is taken as soon as its moment comes (a screenshot can take a second on a busy
  // machine: one that is missed, because the next moment is already there, is left out)
  const moments = [
    { name: 'chair', what: 'in the chair as the lean back ends', now: () => game.layer === 'office' && !C.active, gone: () => cls(cursorEl) },
    { name: 'cursor', what: 'the cursor on its way to the close button', now: () => cls(cursorEl) && cursorFor() > 0.4, gone: () => drainEl && !drainEl.hidden },
    { name: 'drain', what: 'the colour draining', now: () => drainEl && !drainEl.hidden, gone: () => cls(wordEl) },
    { name: 'back-to-work', what: '"Back to work."', now: () => cls(wordEl), gone: () => st().step !== 'leave' },
  ];
  let cursorAt = 0, triedW = null;
  const cursorFor = () => { if (!cls(cursorEl)) return 0; if (!cursorAt) cursorAt = performance.now(); return (performance.now() - cursorAt) / 1000; };
  // a real W as the cursor sets off for the close button: the chair is held, you stay at the computer
  async function tryW() {
    await __input('keydown', 'KeyW'); await sleep(90); await __input('keyup', 'KeyW'); await sleep(60);
    triedW = { posture: game.walker.posture, locked: game.walker.locked, step: st().step };
  }
  const tEnd = performance.now() + 20000;
  while (moments.length && performance.now() < tEnd) {
    const m = moments[0];
    if (!triedW && cls(cursorEl)) await tryW();
    if (m.now()) { await take(m.name, m.what); moments.shift(); }
    else if (m.gone()) moments.shift();
    else await sleep(6);
  }
  check('ch' + ch + ': a W while the window closes does not stand you up', !!triedW && triedW.step === 'leave' && triedW.posture === 'seated' && triedW.locked === true, triedW);
  out.shots = shots;
  await until(() => st().chapter === ch + 1 && st().step === 'office' && !C.active && D.task, 20000);
  await sleep(300);
  const F = rec; rec = null;

  // ---------------------------------------------------------------- the timeline
  const first = (pred, from = 0) => { for (let i = from; i < F.length; i++) if (pred(F[i])) return i; return -1; };
  const at = i => (i >= 0 ? r2(F[i].t - F[0].t) : null);
  const iLeave = first(r => r.step === 'leave');
  const iFlip = first(r => r.layer === 'office');
  const iCursor = first(r => r.cursor);
  const iClosed = first(r => r.gw === 'hidden', Math.max(0, iCursor));
  const iWord = first(r => r.word);
  const iStretch = first(r => r.ch === ch + 1 && r.step === 'office');
  const iTask = first(r => !!r.task, Math.max(0, iLeave));
  const iWork = first(r => r.work, Math.max(0, iLeave));
  // the pull back: frames in the office (from the flip until the cursor shows) on which the camera moved
  const moved = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 1e-5 || Math.abs(a.fov - b.fov) > 1e-4 || Math.abs(a.yaw - b.yaw) > 1e-5 || Math.abs(a.pitch - b.pitch) > 1e-5;
  const endScan = iCursor > iFlip ? iCursor : iStretch > 0 ? iStretch : F.length;
  let iPull0 = -1, iPull1 = -1;
  for (let i = Math.max(1, iFlip + 1); i < endScan; i++) if (F[i].layer === 'office' && moved(F[i], F[i - 1])) { if (iPull0 < 0) iPull0 = i - 1; iPull1 = i; }
  out.timeline = {
    leave: at(iLeave), flip: at(iFlip), pullFrom: at(iPull0), pullTo: at(iPull1), cursor: at(iCursor), closed: at(iClosed),
    word: at(iWord), stretch: at(iStretch), task: at(iTask), workLine: at(iWork), frames: F.length,
  };

  // ---------------------------------------------------------------- the order
  const tt = out.timeline;
  check('ch' + ch + ': the flip comes before the cursor moves', iFlip >= 0 && iCursor > iFlip, { flip: tt.flip, cursor: tt.cursor });
  const fl = iFlip >= 0 ? F[iFlip] : null;
  check('ch' + ch + ': at the flip the game window is open on the screen, the island live on it', !!fl && fl.gw !== 'hidden' && fl.live && fl.screen === 'island', fl && { gw: fl.gw, live: fl.live, screen: fl.screen });
  check('ch' + ch + ': at the flip the camera is at the screen, the screen filling the view', !!fl && fl.dMon < 0.6, fl && { dMon: r3(fl.dMon), fov: r2(fl.fov) });
  const pullS = iPull1 > iPull0 && iPull0 >= 0 ? F[iPull1].t - F[iPull0].t : 0;
  out.pullSeconds = r2(pullS);
  check('ch' + ch + ': a pull back from the screen to the chair of 1.6 to 2 s', pullS >= 1.5 && pullS <= 2.15, { seconds: r2(pullS) });
  const endPull = iPull1 >= 0 ? F[iPull1] : null;
  check('ch' + ch + ': the pull back ends in the chair', !!endPull && endPull.dSeat < 0.02, endPull && { dSeat: r3(endPull.dSeat), dMon: r3(endPull.dMon) });
  check('ch' + ch + ': the pull back has finished before the cursor starts to move', iPull1 >= 0 && iCursor > iPull1, { pullTo: tt.pullTo, cursor: tt.cursor });
  check('ch' + ch + ': the window closes after the cursor', iClosed > iCursor, { cursor: tt.cursor, closed: tt.closed });
  // (on a busy machine lane D's 0.15 s between the two can fall inside one frame)
  check('ch' + ch + ': "Back to work." shows once the window has closed, never over it', iWord >= iClosed && iClosed > 0 && F.slice(iWord).every(r => !r.word || r.gw === 'hidden'), { closed: tt.closed, word: tt.word });
  check('ch' + ch + ': the next stretch starts after "Back to work."', iStretch > iWord && iWord > 0, { word: tt.word, stretch: tt.stretch });
  check('ch' + ch + ': no task and no work line before "Back to work."', (iTask < 0 || iTask > iWord) && (iWork < 0 || iWork > iWord), { task: tt.task, workLine: tt.workLine, word: tt.word });

  // ---------------------------------------------------------------- the pull back itself
  const pull = iPull0 >= 0 ? F.slice(iPull0, iPull1 + 1) : [];
  const live = iFlip >= 0 && iClosed > iFlip ? F.slice(iFlip, iClosed) : [];
  check('ch' + ch + ': the window stays open and the island live on it until the window closes', live.length > 0 && live.every(r => r.gw !== 'hidden' && r.live), { frames: live.length, notLive: live.filter(r => !r.live).length, hidden: live.filter(r => r.gw === 'hidden').length });
  const errs = pull.map(r => r.err);
  const drawn = pull.filter(r => r.pageOn).length, worst = Math.max(0, ...errs.filter(e => e !== null));
  out.fit = { frames: pull.length, drawn, worstPx: r2(worst) };
  check('ch' + ch + ': the page is drawn on every frame of the pull back', pull.length > 0 && drawn === pull.length, out.fit);
  check('ch' + ch + ': the page stays fitted to the monitor on every frame of the pull back (under 0.75 px)', pull.length > 0 && errs.every(e => e !== null && e < 0.75), out.fit);
  let maxStep = 0, maxFov = 0, maxTurn = 0, maxJerk = 0;
  const steps = [];
  for (let i = 1; i < pull.length; i++) {
    const a = pull[i - 1], b = pull[i], dt = Math.max(1e-3, b.t - a.t);
    const v = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / dt;
    steps.push(v);
    maxStep = Math.max(maxStep, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    maxFov = Math.max(maxFov, Math.abs(b.fov - a.fov) / dt);
    maxTurn = Math.max(maxTurn, Math.hypot(b.yaw - a.yaw, b.pitch - a.pitch) / dt);
  }
  for (let i = 1; i < steps.length; i++) maxJerk = Math.max(maxJerk, Math.abs(steps[i] - steps[i - 1]));
  out.motion = {
    metres: r3(pull.length ? Math.hypot(pull[0].x - pull[pull.length - 1].x, pull[0].y - pull[pull.length - 1].y, pull[0].z - pull[pull.length - 1].z) : 0),
    fovFrom: pull.length ? r2(pull[0].fov) : null, fovTo: pull.length ? r2(pull[pull.length - 1].fov) : null,
    maxStepCm: r2(maxStep * 100), maxSpeed: r2(Math.max(0, ...steps)), maxSpeedJump: r2(maxJerk), maxFovPerS: r2(maxFov), maxTurnPerS: r3(maxTurn),
  };
  check('ch' + ch + ': the camera moves without a jump (no frame over 3 cm)', pull.length > 0 && maxStep < 0.03, out.motion);
  check('ch' + ch + ': the field of view changes smoothly (under 12 degrees a second)', pull.length > 0 && maxFov < 12, out.motion);

  // ---------------------------------------------------------------- the island stands still
  const office = iFlip >= 0 ? F.slice(iFlip, iStretch > 0 ? iStretch : F.length) : [];
  const times = new Set(office.map(r => r.time));
  check('ch' + ch + ': no island time passes after the flip', office.length > 0 && times.size === 1, { distinct: times.size, t: office.length ? r3(office[0].time) : null });
  check('ch' + ch + ': no creature is stepped in the office', entityCalls === 0, { calls: entityCalls });
  check('ch' + ch + ': no frame of the game layer after the flip', office.every(r => r.layer === 'office'), {});
  check('ch' + ch + ': the chair is let go once the next stretch begins', !game.walker.locked && game.walker.posture === 'seated', { locked: game.walker.locked, posture: game.walker.posture });
  out.timeAtGoal = r3(timeAtGoal);
  return out;
}

const results = [];
for (const ch of chapters) results.push(await endChapter(ch));
D.update = realD; game.entities.update = realEntities; window.requestAnimationFrame = realRAF;
const fails = log.filter(l => l.startsWith('FAIL')).length;
return { summary: (log.length - fails) + ' / ' + log.length + ' PASS', log, results, hooks };
