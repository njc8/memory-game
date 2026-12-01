// Keyboard, mouse and pointer lock for the local player. Input owns no game state: the controller and
// the interaction read it every frame, and main.js calls endFrame() once the frame is done.
//
// Pointer lock is the normal way to look around. If the browser cannot lock the pointer (no API, a
// sandboxed frame, or two real failures in a row) input switches to drag mode for the rest of the
// session: drag with the left button to look, a still press is a held left button, a tap is a left
// click, and right / middle buttons work as usual. Esc leaves drag mode's "lock" like it leaves a real one.
//
// main.js enables the input wherever the mouse is the view's: the island, and story mode's office while
// you are on your feet (seated there, the real cursor works the computer and the input is off). Both a real
// lock and drag mode come and go with that: requestLock() on standing up, releaseLock() on sitting down.
//
// lockSoon() is for wanting the lock with no gesture at hand (the satchel closed with Esc: a browser grants
// no lock on that key). Play goes on with the pointer free, and the lock is taken at the next gesture: a
// mousedown on the canvas, which is swallowed (it is not a click for the game: nothing breaks, nothing is
// placed), or a keydown that is not Escape, which still counts as that key.

const BUTTONS = ['left', 'middle', 'right'];
const KEEP_FROM_PAGE = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
const DRAG_START_PX = 5;        // a press that moves further than this is a drag (look), not a click
const DRAG_HOLD_MS = 180;       // a press held still this long becomes a held left button (break)
const DRAG_GAIN = 1.4;          // drag distances are short; look a little further per pixel (prototype)
const ESC_COOLDOWN_MS = 2000;   // browsers refuse a new lock for about a second after Esc: not a failure
const SPIKE_PX = 400;           // some browsers report a huge movement right as the lock engages

// Wheel deltas differ wildly between a mouse wheel (one big event per notch, or line units) and a
// trackpad (a stream of small pixel deltas). Returns a function (deltaY, deltaMode, nowMs) -> steps.
export function createWheelStepper({ notch = 50, trackpadStep = 50, idleMs = 220 } = {}) {
  let acc = 0, last = -1e9;
  return (deltaY, deltaMode = 0, now = 0) => {
    const d = deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? 400 : 1);
    if (!d) return 0;
    const s = Math.sign(d), idle = now - last > idleMs;
    last = now;
    if (Math.abs(d) >= notch || idle || Math.sign(acc) === -s) { acc = 0; return s; }
    acc += d;
    if (Math.abs(acc) >= trackpadStep) { acc -= s * trackpadStep; return s; }
    return 0;
  };
}

export function createInput(game, canvas) {
  const doc = canvas.ownerDocument || document;
  const win = doc.defaultView || window;
  const now = () => (win.performance ? win.performance.now() : Date.now());
  const edges = new Set(), clicks = new Set();
  const wheelStep = createWheelStepper();
  let enabled = false;
  let pending = false, failures = 0, lastUnlock = -1e9;
  let soon = false;                    // lockSoon(): take the lock at the next user gesture
  let press = null, holdTimer = 0;     // drag mode: the current left press {x, y, moved, held}

  const input = {
    keys: {},
    buttons: { left: false, right: false, middle: false },
    wheel: 0,
    lookDelta: { x: 0, y: 0 },
    locked: false,
    drag: false,
    pressed: code => edges.has(code),
    clicked: button => clicks.has(button),
    requestLock,
    releaseLock,
    lockSoon,
    endFrame,
    get wantsLock() { return soon; },
    // True when requestLock() would ask the browser for a real pointer lock, which it only grants inside a
    // user gesture. Drag mode and a pointer that is already locked need none.
    get needsGesture() { return !input.drag && doc.pointerLockElement !== canvas && typeof canvas.requestPointerLock === 'function'; },
    get enabled() { return enabled; },
    set enabled(v) {
      v = !!v;
      if (v === enabled) return;
      enabled = v;
      if (!v) soon = false;
      releaseAll();
    },
  };

  function releaseAll() {
    for (const k in input.keys) input.keys[k] = false;
    input.buttons.left = input.buttons.right = input.buttons.middle = false;
    edges.clear(); clicks.clear();
    input.wheel = 0; input.lookDelta.x = input.lookDelta.y = 0;
    endPress();
  }

  function endPress() {
    if (holdTimer) { win.clearTimeout(holdTimer); holdTimer = 0; }
    press = null;
    syncCursor();
  }

  function syncCursor() {
    canvas.style.cursor = input.drag && input.locked ? (press && press.moved ? 'grabbing' : 'grab') : '';
  }

  function setLocked(v) {
    input.locked = v;
    if (v) soon = false;
    if (!v) releaseAll();
    syncCursor();
    game.bus.emit('input:lock', input.drag ? { locked: v, drag: true } : { locked: v });
  }

  function enterDrag() {
    pending = false;
    input.drag = true;
    if (doc.pointerLockElement === canvas && doc.exitPointerLock) doc.exitPointerLock();
    setLocked(true);
  }

  // ---------------------------------------------------------------- pointer lock
  function requestLock() {
    // Already "locked" (drag mode, or the pointer never left): say so again so main.js enters play.
    if (input.drag || doc.pointerLockElement === canvas) { queueMicrotask(() => setLocked(true)); return; }
    if (typeof canvas.requestPointerLock !== 'function') { queueMicrotask(enterDrag); return; }
    pending = true;
    try {
      const r = canvas.requestPointerLock();
      if (r && typeof r.then === 'function') r.then(null, lockFailed);
    } catch (e) {
      lockFailed(e);
    }
  }

  // The promise rejection and the pointerlockerror event can both fire for one request: count it once.
  function lockFailed() {
    if (!pending) return;
    pending = false;
    if (now() - lastUnlock < ESC_COOLDOWN_MS) return;   // the Esc cooldown; main.js offers "click to continue"
    if (++failures >= 2) enterDrag();
  }

  // The lock at the next user gesture (see the header). Armed until the pointer is locked, releaseLock() is
  // called or the input is turned off.
  function lockSoon() { if (!input.locked) soon = true; }
  // Inside that gesture: ask, when a browser would grant it (a refused request counts towards giving up on
  // pointer lock for the session). Synthetic events carry no activation; drag mode needs none.
  function lockNow() {
    const ua = win.navigator && win.navigator.userActivation;
    if (input.needsGesture && ua && !ua.isActive) return false;
    requestLock();
    return true;
  }

  function releaseLock() {
    pending = false; soon = false;
    if (input.drag) { if (input.locked) setLocked(false); return; }
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
    else if (input.locked) setLocked(false);
  }

  doc.addEventListener('pointerlockchange', () => {
    const on = doc.pointerLockElement === canvas;
    if (on) { pending = false; failures = 0; } else lastUnlock = now();
    if (input.drag) return;
    if (on !== input.locked) setLocked(on);
  });
  doc.addEventListener('pointerlockerror', () => lockFailed());

  // ---------------------------------------------------------------- keyboard
  const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  doc.addEventListener('keydown', e => {
    if (!enabled || typing(e.target)) return;
    if (e.code === 'Escape' && input.drag && input.locked) { setLocked(false); return; }
    if (e.metaKey || e.ctrlKey) return;       // shortcuts: on a Mac the key-up never arrives while Cmd is down
    if (soon && !input.locked && !e.repeat && e.code !== 'Escape') lockNow();     // and the key still counts
    if (KEEP_FROM_PAGE.has(e.code)) e.preventDefault();
    if (!e.repeat) edges.add(e.code);
    input.keys[e.code] = true;
  });
  doc.addEventListener('keyup', e => {
    input.keys[e.code] = false;
    if (e.key === 'Meta') for (const k in input.keys) input.keys[k] = false;
  });
  win.addEventListener('blur', releaseAll);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) releaseAll(); });

  // ---------------------------------------------------------------- mouse
  canvas.addEventListener('mousedown', e => {
    if (!enabled) return;
    const name = BUTTONS[e.button];
    if (!name) return;
    if (e.button === 1) e.preventDefault();    // no autoscroll
    // the click that takes the pointer back is only that: swallowed, so it neither breaks nor places
    if (soon && !input.locked) { if (lockNow()) e.preventDefault(); return; }
    if (input.drag && name === 'left') {
      endPress();
      press = { x: e.clientX, y: e.clientY, moved: false, held: false };
      holdTimer = win.setTimeout(() => {
        holdTimer = 0;
        if (press && !press.moved && enabled) { press.held = true; input.buttons.left = true; clicks.add('left'); }
      }, DRAG_HOLD_MS);
      return;
    }
    input.buttons[name] = true;
    clicks.add(name);
  });

  doc.addEventListener('mouseup', e => {
    const name = BUTTONS[e.button];
    if (!name) return;
    input.buttons[name] = false;
    if (name === 'left' && press) {
      if (enabled && !press.moved && !press.held) clicks.add('left');   // a tap is a click
      endPress();
    }
  });

  doc.addEventListener('mousemove', e => {
    if (!enabled) return;
    if (input.locked && !input.drag) {
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (Math.abs(dx) > SPIKE_PX || Math.abs(dy) > SPIKE_PX) return;
      input.lookDelta.x += dx; input.lookDelta.y += dy;
      return;
    }
    if (!press) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.moved) {
      if (Math.hypot(dx, dy) <= DRAG_START_PX) return;
      press.moved = true;
      if (holdTimer) { win.clearTimeout(holdTimer); holdTimer = 0; }
      syncCursor();
    }
    input.lookDelta.x += dx * DRAG_GAIN; input.lookDelta.y += dy * DRAG_GAIN;
    press.x = e.clientX; press.y = e.clientY;
  });

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    if (!enabled) return;
    e.preventDefault();
    input.wheel += wheelStep(e.deltaY, e.deltaMode, now());
  }, { passive: false });

  function endFrame() {
    edges.clear(); clicks.clear();
    input.wheel = 0;
    input.lookDelta.x = input.lookDelta.y = 0;
  }

  return input;
}
