// One pointer press, followed from its pointerdown until it is over, and ended exactly once whatever ends it.
//
// trackPress(el, down, { move(ev), end(ev, how) }, win = window) -> { cancel(), live }
//   el     the element pressed (it takes pointer capture, so the press keeps its events off the element)
//   down   the pointerdown that started the press
//   move   each pointermove of this pointer while the press lasts
//   end    called once, with the event that ended it and how:
//            'up'        the button was let go (ev: the pointerup; the only end that should drop or click)
//            'cancel'    the browser took the pointer (pointercancel)
//            'lost'      pointer capture went elsewhere (pointer lock, another element took it)
//            'blur'      the window lost focus, so the release may never arrive here
//            'released'  a move with the button no longer held: it was let go where this page never heard it
//            'abort'     the caller's cancel() (what was pressed went away, input stopped)
// A drag that leaves anything on screen (a ghost, a cursor) clears it in end(), so nothing outlives its press.
const BUTTON_BIT = [1, 4, 2, 8, 16];     // MouseEvent.button -> its bit in MouseEvent.buttons

export function trackPress(el, down, handlers = {}, win = typeof window !== 'undefined' ? window : null) {
  const id = down.pointerId;
  const bit = BUTTON_BIT[down.button] || 1;
  let live = true;
  try { el.setPointerCapture(id); } catch (e) { /* a synthetic pointer cannot take capture */ }

  const mine = ev => live && ev.pointerId === id;
  const onMove = ev => {
    if (!mine(ev)) return;
    if (ev.pointerType === 'mouse' && !(ev.buttons & bit)) { finish(ev, 'released'); return; }
    if (handlers.move) handlers.move(ev);
  };
  const onUp = ev => { if (mine(ev)) finish(ev, 'up'); };
  const onCancel = ev => { if (mine(ev)) finish(ev, 'cancel'); };
  const onLost = ev => { if (mine(ev)) finish(ev, 'lost'); };
  const onBlur = () => finish(null, 'blur');

  function finish(ev, how) {
    if (!live) return;
    live = false;
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    el.removeEventListener('lostpointercapture', onLost);
    if (win) win.removeEventListener('blur', onBlur);
    try { if (el.hasPointerCapture && el.hasPointerCapture(id)) el.releasePointerCapture(id); } catch (e) { /* gone */ }
    if (handlers.end) handlers.end(ev, how);
  }

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('lostpointercapture', onLost);
  if (win) win.addEventListener('blur', onBlur);
  return {
    cancel() { finish(null, 'abort'); },
    get live() { return live; },
  };
}
