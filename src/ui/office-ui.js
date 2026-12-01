// What the office says on screen in story mode v3: the two opening lines on black, and the one flat line a
// thing gets when you use it. Lane S. The words are src/story/office-words.js's; the story director hands
// them over, and nothing here listens to the bus.
//
// createOfficeUi(game) -> { update(dt), showOpening(lines) -> Promise, say(text, seconds), dispose() }
//
//   showOpening(lines)  black at once, then each line alone in the middle of it, one after the other (about
//                       three seconds each). The Promise resolves as the last line has gone and the black
//                       starts to lift, so the room's lights can come on under it. A new call takes over from
//                       a running one (whose Promise resolves); showOpening([]) just lifts the black.
//   say(text, seconds)  one flat line at the bottom centre of the view for about 2.5 s, then it fades. A new
//                       line replaces the one showing; say('') takes it away. Only in the office: a flip to
//                       the game takes it away at once.
//   update(dt)          every frame. The opening's clock stops with the game (title, pause), like the story's.
//   dispose()           removes its elements; a waiting Promise resolves.
//
// The office speaks in the computer's grey system type (styles/office-story.css), never in the island's
// handwriting. Cost: update() is two comparisons while nothing shows; the DOM is touched only on a change.
import { h, uiRoot } from './hud-dom.js';

// Seconds. A line fades in, stays, fades out (IN + HOLD + OUT: "about three seconds each"); the fades
// themselves are CSS transitions of the same lengths (office-story.css).
const LEAD = 0.9, IN = 0.8, HOLD = 1.9, OUT = 0.6, GAP = 0.3, LIFT = 1.4;
const SAY_SECONDS = 2.5, SAY_OUT = 0.6;
// Modes where the game is not running: the opening waits with it.
const IDLE_MODES = new Set(['boot', 'title', 'paused', 'dead']);

// How long showOpening(lines) takes to resolve, for a caller that wants to know (n lines).
export const openingSeconds = n => (n > 0 ? LEAD + n * (IN + HOLD + OUT) + (n - 1) * GAP : 0);

export function createOfficeUi(game) {
  const line = h('p.os-line', { role: 'status', 'aria-live': 'polite' });
  const veil = h('div.os-veil', { hidden: true }, line);
  const sayEl = h('p.os-say', { hidden: true, role: 'status', 'aria-live': 'polite' });
  uiRoot().append(veil, sayEl);

  // ---------------------------------------------------------------- the opening
  let op = null;            // {lines, i, phase: 'lead' | 'line' | 'gap', left, resolve}
  let lifting = 0;          // seconds until the lifted black is put away
  function settle() {
    if (!op) return;
    const { resolve } = op;
    op = null;
    resolve();
  }
  function lift() {
    line.classList.remove('is-on');
    if (veil.hidden) return;
    veil.classList.add('is-lifting');
    lifting = LIFT;
  }
  function showOpening(lines) {
    settle();
    const list = (Array.isArray(lines) ? lines : []).filter(s => typeof s === 'string' && s.trim());
    if (!list.length) { lift(); return Promise.resolve(); }
    lifting = 0;
    line.classList.remove('is-on');
    line.textContent = '';
    veil.classList.remove('is-lifting');
    veil.hidden = false;
    return new Promise(resolve => { op = { lines: list, i: -1, phase: 'lead', left: LEAD, resolve }; });
  }
  function advance() {
    if (op.phase === 'line') {
      // this line fades out; the next one waits for it (and a breath), the last one only for it
      line.classList.remove('is-on');
      op.phase = 'gap';
      op.left += OUT + (op.i < op.lines.length - 1 ? GAP : 0);
      return;
    }
    op.i++;
    if (op.i >= op.lines.length) { settle(); lift(); return; }
    line.textContent = op.lines[op.i];
    void line.offsetWidth;
    line.classList.add('is-on');
    op.phase = 'line';
    op.left += IN + HOLD;
  }

  // ---------------------------------------------------------------- the flat line
  let sayLeft = 0, sayOut = 0;
  function hideSay() {
    sayLeft = 0; sayOut = 0;
    sayEl.hidden = true;
    sayEl.classList.remove('is-in');
  }
  function say(text, seconds) {
    if (typeof text !== 'string' || !text.trim()) { hideSay(); return; }
    sayEl.textContent = text;
    sayEl.hidden = false;
    sayEl.classList.remove('is-in');
    void sayEl.offsetWidth;
    sayEl.classList.add('is-in');
    sayLeft = Number(seconds) > 0 ? Number(seconds) : SAY_SECONDS;
    sayOut = 0;
  }

  function update(dt) {
    if (!(dt > 0)) return;
    if (op && !IDLE_MODES.has(game.mode)) {
      op.left -= dt;
      while (op && op.left <= 0) advance();
    }
    if (lifting > 0 && (lifting -= dt) <= 0) {
      lifting = 0;
      veil.hidden = true;
      veil.classList.remove('is-lifting');
      line.textContent = '';
    }
    if (sayLeft > 0 || sayOut > 0) {
      if (game.layer === 'game') hideSay();
      else if (sayLeft > 0) {
        if ((sayLeft -= dt) <= 0) { sayLeft = 0; sayOut = SAY_OUT; sayEl.classList.remove('is-in'); }
      } else if ((sayOut -= dt) <= 0) hideSay();
    }
  }

  function dispose() {
    settle();
    veil.remove();
    sayEl.remove();
  }

  return {
    update, showOpening, say, dispose,
    get opening() { return !!op; },                 // the lines are still playing
    get el() { return { veil, line, say: sayEl }; },
  };
}
