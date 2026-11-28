// One pointer press, ended exactly once whatever ends it (src/ui/press.js), so nothing a drag puts on screen
// can outlive the press.
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackPress } from '../src/ui/press.js';

const ev = (type, props = {}) => Object.assign(new Event(type), { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 0, clientY: 0 }, props);

// An element that records pointer capture like a browser does (EventTarget alone has none).
function element() {
  const el = new EventTarget();
  el.captured = null;
  el.setPointerCapture = id => { el.captured = id; };
  el.hasPointerCapture = id => el.captured === id;
  el.releasePointerCapture = id => { if (el.captured === id) el.captured = null; };
  return el;
}
function press(el = element(), win = new EventTarget(), down = ev('pointerdown', { buttons: 1 })) {
  const ends = [], moves = [];
  const p = trackPress(el, down, { move: e => moves.push(e), end: (e, how) => ends.push({ e, how }) }, win);
  return { el, win, p, ends, moves };
}

test('the press takes pointer capture and follows its own pointer only', () => {
  const t = press();
  assert.equal(t.el.captured, 1);
  t.el.dispatchEvent(ev('pointermove', { clientX: 5 }));
  t.el.dispatchEvent(ev('pointermove', { pointerId: 2 }));
  assert.equal(t.moves.length, 1);
  assert.equal(t.ends.length, 0);
  assert.equal(t.p.live, true);
});

for (const [name, fire, how] of [
  ['pointerup', t => t.el.dispatchEvent(ev('pointerup', { buttons: 0 })), 'up'],
  ['pointercancel', t => t.el.dispatchEvent(ev('pointercancel')), 'cancel'],
  ['lostpointercapture', t => t.el.dispatchEvent(ev('lostpointercapture')), 'lost'],
  ['a window blur', t => t.win.dispatchEvent(new Event('blur')), 'blur'],
  ['a mouse move with the button no longer held', t => t.el.dispatchEvent(ev('pointermove', { buttons: 0 })), 'released'],
  ["the caller's cancel()", t => t.p.cancel(), 'abort'],
]) {
  test('ends once on ' + name + ', lets go of the pointer and stops listening', () => {
    const t = press();
    fire(t);
    assert.deepEqual(t.ends.map(e => e.how), [how]);
    assert.equal(t.p.live, false);
    assert.equal(t.el.captured, null, 'capture released');
    // nothing after the end reaches the handlers, and every other way to end it is now a no-op
    t.el.dispatchEvent(ev('pointermove', { clientX: 9 }));
    t.el.dispatchEvent(ev('pointerup', { buttons: 0 }));
    t.el.dispatchEvent(ev('pointercancel'));
    t.el.dispatchEvent(ev('lostpointercapture'));
    t.win.dispatchEvent(new Event('blur'));
    t.p.cancel();
    assert.equal(t.ends.length, 1);
    assert.equal(t.moves.length, 0);
  });
}

test('only the release hands its event over (where the button came up)', () => {
  const t = press();
  const up = ev('pointerup', { clientX: 40, clientY: 30, buttons: 0 });
  t.el.dispatchEvent(up);
  assert.equal(t.ends[0].e, up);
  const c = press();
  c.p.cancel();
  assert.equal(c.ends[0].e, null);
});

test('only a mouse press is ended by its buttons field (a synthetic pointer has no pointerType, and reports none)', () => {
  const t = press();
  t.el.dispatchEvent(ev('pointermove', { pointerType: '', buttons: 0 }));
  t.el.dispatchEvent(ev('pointermove', { pointerType: 'pen', buttons: 0 }));
  assert.equal(t.ends.length, 0);
  assert.equal(t.moves.length, 2);
});

test('a right-button press ends when the right button is no longer held, not the left', () => {
  const t = press(element(), new EventTarget(), ev('pointerdown', { button: 2, buttons: 2 }));
  t.el.dispatchEvent(ev('pointermove', { buttons: 3 }));
  t.el.dispatchEvent(ev('pointermove', { buttons: 2 }));
  assert.equal(t.ends.length, 0);
  t.el.dispatchEvent(ev('pointermove', { buttons: 1 }));
  assert.deepEqual(t.ends.map(e => e.how), ['released']);
});

test('an element that cannot take capture (a synthetic pointer) still ends cleanly', () => {
  const el = new EventTarget();
  el.setPointerCapture = () => { throw new Error('InvalidPointerId'); };
  const t = press(el);
  t.el.dispatchEvent(ev('pointerup', { buttons: 0 }));
  assert.deepEqual(t.ends.map(e => e.how), ['up']);
});
