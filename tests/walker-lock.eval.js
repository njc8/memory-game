// Lane C: the pointer's rules with a pointer lock shaped like a real one, for
//   node tests/smoke.mjs --lane C4 --port 8404 --eval tests/walker-lock.eval.js --out <dir>
// A smoke page has no pointer lock (smoke.mjs takes requestPointerLock away, so a hidden Chrome can never grab
// the real cursor), which leaves main.js's lock rules unproved there. This eval gives the page a pretend one:
// it grants a request only inside a real user gesture (navigator.userActivation, as a browser does), shows
// itself through document.pointerLockElement and pointerlockchange, and never touches the real pointer.
// Keys and clicks are real ones (smoke.mjs __input), so the gestures are real too: W and a click are, Esc
// is not, and a gesture goes stale after about five seconds.
//   the office: W takes the lock as it stands you up, Esc pauses, the pause card takes it back, sitting lets
//               it go; stood up with no gesture, the "click to continue" card asks for one
//   the game:   the satchel closes straight into play with E or Esc; with no gesture to hand the game runs on
//               with the pointer free and takes it at the next click (swallowed) or key; a chest opens on the
//               satchel's card; losing the lock by Esc while playing still pauses
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const g = game, w = g.walker, cin = g.cinema, cv = document.getElementById('game');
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
const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

// ---------------------------------------------------------------- the pretend lock
let lockEl = null;
const lock = { asked: 0, granted: 0, refused: 0, exits: 0 };
Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => lockEl });
cv.requestPointerLock = () => {
  lock.asked++;
  if (!navigator.userActivation.isActive) {
    lock.refused++;
    document.dispatchEvent(new Event('pointerlockerror'));
    return Promise.reject(new DOMException('no user gesture', 'NotAllowedError'));
  }
  lock.granted++; lockEl = cv;
  document.dispatchEvent(new Event('pointerlockchange'));
  return Promise.resolve();
};
document.exitPointerLock = () => { if (!lockEl) return; lock.exits++; lockEl = null; document.dispatchEvent(new Event('pointerlockchange')); };
// What a browser does when Esc is pressed under a lock: it lets the pointer go, and the page never sees the key.
const escUnderLock = () => document.exitPointerLock();
const key = async (code, ms = 50) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
const clickAt = async (x, y) => { await __input('move', x, y); await __input('down'); await sleep(40); await __input('up'); await sleep(60); };
const clickOn = async el => { const r = el.getBoundingClientRect(); await clickAt(r.left + r.width / 2, r.top + r.height / 2); };
const onRoom = () => { for (const [x, y] of [[640, 400], [900, 520], [900, 200], [330, 200], [1100, 400]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return [640, 400]; };
const card = name => document.querySelector('.lh-menu:not([hidden]) .lh-card--' + name);
const stale = () => until(() => !navigator.userActivation.isActive, 9000);     // the last gesture has gone cold
const state = () => ({ mode: g.mode, locked: g.input.locked, drag: !!g.input.drag, input: g.input.enabled, posture: w && w.posture, lock: { ...lock } });

check('the page has a pointer lock to ask for, and nothing has asked yet', g.input.needsGesture === true && !g.input.drag && lock.asked === 0, state());

// ================================================================ the office
if (g.story.state.step === 'opening' || g.story.state.step === 'start') { await until(() => g.story.state.step === 'opening', 3000); g.story.debug.skip(); }
await until(() => g.story.state.step === 'office' && !w.locked && !cin.active, 6000);
const storyUpdate = g.story.update;
g.story.update = () => {};                      // the director stands still while the pointer is put through its rules
await sleep(200);

// W is the gesture: the lock is asked for inside that keydown, once, and granted
await __input('keydown', 'KeyW');
const inKey = { posture: w.posture, asked: lock.asked, granted: lock.granted, locked: g.input.locked };
await __input('keyup', 'KeyW');
await until(() => cin.afoot, 3000);
check('office: the W that stands you up takes the pointer lock inside its own keydown', inKey.posture === 'standing' && inKey.asked === 1 && inKey.granted === 1 && inKey.locked && g.mode === 'play' && g.input.locked && !g.input.drag && g.input.enabled,
  { inKey, ...state() });
{
  const [x, y] = onRoom(), y0 = w.yaw;
  await __input('move', x, y); await sleep(40);
  await __input('move', x - 100, y, 5); await sleep(80);
  check('office: under the lock the mouse looks (100 px is 0.22 rad)', Math.abs(wrap(w.yaw - y0) - 0.22) < 0.03, { turned: +wrap(w.yaw - y0).toFixed(3) });
}
// Esc under the lock pauses, as on the island; Resume on the pause card (a click: a gesture) takes it back
escUnderLock(); await sleep(120);
const paused = state();
const go = document.querySelector('.lh-menu:not([hidden]) .lh-go');
if (go) await clickOn(go);
await until(() => g.mode === 'play', 2000); await sleep(100);
check('office: Esc on your feet loses the lock and pauses; Resume takes it back, still standing', paused.mode === 'paused' && !paused.locked && paused.posture === 'standing' && !!go && g.mode === 'play' && g.input.locked && w.posture === 'standing' && lock.refused === 0,
  { paused: { mode: paused.mode, locked: paused.locked, posture: paused.posture }, resumeButton: !!go, ...state() });
// sitting down lets the pointer go, and that is not a pause
{
  const exits0 = lock.exits;
  await w.sitDown(); await sleep(150);
  check('office: seated again the lock is let go on purpose, with no pause', w.posture === 'seated' && g.mode === 'play' && !g.input.locked && g.input.enabled === false && lock.exits === exits0 + 1 && lockEl === null, state());
  await key('Escape'); await sleep(100);
  const seatedPause = g.mode;
  g.resume(); await sleep(150);
  check('office: Esc in the chair pauses, and coming back asks for no lock', seatedPause === 'paused' && g.mode === 'play' && !g.input.locked && lock.asked === 2, { seatedPause, ...state() });
}
// stood up by the story, with no gesture to hand: no request (a refusal would count against pointer lock);
// the "click to continue" card asks for the click
{
  await stale();
  const asked0 = lock.asked;
  const up = w.standUp();
  await sleep(100);
  const waiting = { mode: g.mode, card: !!card('resume'), asked: lock.asked - asked0, posture: w.posture, input: g.input.enabled };
  const c = card('resume');
  if (c) await clickOn(c);
  await up; await until(() => g.mode === 'play' && g.input.locked, 2000);
  check('office: stood up with no gesture, the card asks for a click, and the click takes the lock', waiting.mode === 'resuming' && waiting.card && waiting.asked === 0 && waiting.posture === 'standing' && g.mode === 'play' && g.input.locked && g.input.enabled && lock.refused === 0 && !card('resume'),
    { waiting, ...state() });
  await shot('lock-01-office-standing');
  await w.sitDown(); await sleep(150);
}

// ================================================================ the game layer (free play after the ending)
g.story.update = storyUpdate;
await key('KeyZ');                               // a live gesture, as when Play is clicked
g.story.debug.goto(6);
await until(() => g.layer === 'game' && !cin.active && (g.mode === 'play' || !!card('resume')), 12000);
if (card('resume')) await clickOn(card('resume'));
await until(() => g.mode === 'play' && g.input.locked, 3000);
check('game: into the island with the pointer locked', g.layer === 'game' && g.mode === 'play' && g.input.locked && g.input.enabled, state());

// E opens the satchel (the pointer is let go), E closes it: play at once, the lock back inside that key
{
  await key('KeyE'); await sleep(150);
  const open = state();
  await __input('keydown', 'KeyE');
  const atOnce = state();
  await __input('keyup', 'KeyE'); await sleep(900);
  check('game: E closes the satchel straight into play, with the lock, and no card follows', open.mode === 'inventory' && !open.locked && atOnce.mode === 'play' && atOnce.locked && g.mode === 'play' && g.input.locked && !card('resume'),
    { open: open.mode, atOnce: { mode: atOnce.mode, locked: atOnce.locked }, later: g.mode });
}
// Esc closes it too. With no gesture to hand (Esc is none, and the last one has gone cold) the browser will
// not lock: the game runs on with the pointer free, nothing is asked, no card comes up
async function escOutOfSatchel() {
  await key('KeyE'); await sleep(100);
  await stale();
  const t0 = g.time.t, asked0 = lock.asked;
  await __input('keydown', 'Escape');
  const atOnce = state();
  await __input('keyup', 'Escape');
  await sleep(1000);
  return { atOnce, later: state(), card: !!card('resume') || !!card('pause'), ran: g.time.t !== t0, asked: lock.asked - asked0, wants: g.input.wantsLock };
}
{
  const r = await escOutOfSatchel();
  check('game: Esc closes the satchel straight into play and never pauses: the game runs on with the pointer free', r.atOnce.mode === 'play' && r.later.mode === 'play' && !r.card && r.ran && !r.later.locked && r.later.input && r.asked === 0 && r.wants === true && lock.refused === 0,
    { atOnce: r.atOnce.mode, later: r.later.mode, card: r.card, running: r.ran, locked: r.later.locked, asked: r.asked, waitingForAGesture: r.wants });
  await shot('lock-02-game-pointer-free');
  // the next click on the canvas takes the lock, and is only that: nothing is hit, broken or placed
  const cells0 = g.world.edits ? g.world.edits.size : null;
  await __input('move', 640, 400); await __input('down'); await sleep(250);
  const held = { locked: g.input.locked, left: g.input.buttons.left, breaking: g.interaction.breaking || null, wants: g.input.wantsLock };
  await __input('up'); await sleep(100);
  check('game: the next click takes the lock and is swallowed (no break, no place)', held.locked && held.left === false && held.breaking === null && held.wants === false && (cells0 === null || g.world.edits.size === cells0) && g.mode === 'play',
    { held, edits: cells0 === null ? undefined : g.world.edits.size - cells0 });
  await __input('down'); await sleep(30);
  const real = g.input.buttons.left;
  await __input('up'); await sleep(60);
  check('game: and the click after that is a click again', real === true, { left: real });
}
{
  const r = await escOutOfSatchel();
  await __input('keydown', 'KeyW'); await sleep(60);
  const held = { locked: g.input.locked, w: !!g.input.keys.KeyW, mode: g.mode };
  await __input('keyup', 'KeyW'); await sleep(60);
  check('game: or the next key press takes it, and still counts as that key', r.atOnce.mode === 'play' && !r.later.locked && held.locked && held.w && held.mode === 'play' && lock.refused === 0, { free: !r.later.locked, held });
}
// with a gesture still warm (E a moment ago) even Esc gets the lock at once
{
  await key('KeyE'); await sleep(150);
  await __input('keydown', 'Escape');
  const atOnce = state();
  await __input('keyup', 'Escape'); await sleep(100);
  check('game: Esc a moment after E closes the satchel with the lock straight back', atOnce.mode === 'play' && g.input.locked && lock.refused === 0, { atOnce: { mode: atOnce.mode, locked: atOnce.locked }, locked: g.input.locked });
}

// a chest opens on the satchel's card, in the satchel's mode, and closes like it
{
  const W = g.world, list = (g.places && g.places.chests) || [];
  const held = list.filter(c => W.chestAt && W.chestAt(c.x, c.y, c.z));
  check('game: the world\'s chests are filled at boot (the kid\'s torch, the kid\'s diamond)', list.length > 0 && held.length === list.length && list.every(c => { const e = W.chestAt(c.x, c.y, c.z); return e && c.items.every(k => e.items.includes(k)); }),
    { generated: list.map(c => c.items), held: held.length });
  const c = list[0];
  if (c && typeof g.openChest === 'function') {
    g.openChest(c.x, c.y, c.z); await sleep(200);
    const open = { mode: g.mode, chest: !!g.inventoryScreen.isChestOpen, locked: g.input.locked };
    await shot('lock-03-chest');
    await key('Escape'); await sleep(200);
    const closed = { mode: g.mode, chest: !!g.inventoryScreen.isChestOpen };
    check('game: openChest shows the chest in the satchel\'s mode, and Esc closes it into play', open.mode === 'inventory' && open.chest && !open.locked && closed.mode === 'play' && !closed.chest, { open, closed });
    await until(() => g.input.locked, 300) || await key('KeyZ');
    g.openChest(c.x, c.y + 40, c.z); await sleep(150);
    check('game: openChest where there is no chest opens nothing', g.mode === 'play' && !g.inventoryScreen.isOpen, { mode: g.mode, open: !!g.inventoryScreen.isOpen });
  } else check('game: a chest to open, and game.openChest', false, { chests: list.length, openChest: typeof g.openChest });
}

// and losing the lock by Esc while actually playing still pauses, as it always has
{
  if (!g.input.locked) await key('KeyZ');
  await until(() => g.input.locked, 1000);
  const before = state();
  escUnderLock(); await sleep(150);
  check('game: Esc while playing (the lock lost) still pauses', before.mode === 'play' && before.locked && g.mode === 'paused' && !!card('pause'), { before: { mode: before.mode, locked: before.locked }, mode: g.mode, card: !!card('pause') });
}
check('nothing was ever asked of the browser outside a gesture: no refused request in the whole run', lock.refused === 0 && !g.input.drag, lock);
return log;
