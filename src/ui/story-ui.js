// What the story says on screen in the island (story mode v2). Lane S.
//
// createStoryUi(game) -> { update(dt), el, ending }. It reads game.story.state ({chapter, layer, step, goal,
// goalDone, nudge, thought, items}); the state is the truth, nothing here listens for story events.
//
//   goal       one handwritten line where the HUD's goal line sits (the HUD hushes its own in story mode):
//              the chapter's goal while you play it, crossed out in crayon when it is met
//   nudge      a quiet line under it, only after you have been stuck at one part a while
//   thought    the character's one thought at the end of a chapter, in the middle of the screen, once
//   notebook   after the ending: the v1 crayon notebook as "Things to do", twelve doodles in wobbly boxes;
//              what you already did on the way is ticked, the rest ticks as you do it
//
// Anything that is already so on the first frame it can be seen is a load from a save, drawn as it stands;
// after that, changes animate. Cost: update() compares a few strings and twelve flags; canvases are
// redrawn only while a tick or the goal's strike is moving. The doodles are drawn once, at creation.
import { h, uiRoot, play } from './hud-dom.js';
import { ITEM_IDS, BOOK_TITLE } from './story-words.js';
import { paintDoodle, paintBox, tickStroke, crayonStroke, grain, seedOf, PENCIL } from './story-crayon.js';

// Modes where the island's words show (like the HUD); the goal line only while you can act on it.
const SHOW = new Set(['play', 'resuming', 'note', 'name']);
const GOAL_SHOW = new Set(['play', 'resuming']);
// Notebook cell geometry (CSS px): a box on the left, the doodle (100 x 70 units) beside it.
const CELL_W = 112, CELL_H = 58, BOX = 21, BOX_X = 3, ART_X = 29, ART_SCALE = 0.8;
const TICK_PAD = 12, TICK_SECONDS = 0.42, STRIKE_SECONDS = 0.55, OUT_SECONDS = 1.1;

// What each doodle shows, for screen readers only (the page itself has no words).
const DESCRIBE = {
  punch_tree: 'a fist and a tree', bad_house: 'a lopsided little house', name_sheep: 'a sheep with a heart',
  sunset: 'a sun half under a line', first_night: 'a moon over a tiny house', dig_down: 'an arrow going down',
  tower: 'a tall tower in a cloud', high_dive: 'a stick figure diving into water', get_lost: 'a question mark',
  diamonds: 'a diamond', mountain_top: 'someone on top of a mountain', pretty_thing: 'a rainbow of squares',
};

// Canvases are drawn at no less than 1.5x, so the page stays crisp when tall screens scale it up (story.css).
const dprNow = () => Math.min(2, Math.max(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
function sizedCanvas(cls, w, hgt, dpr) {
  const c = h('canvas.' + cls, { 'aria-hidden': 'true' });
  c.width = Math.round(w * dpr); c.height = Math.round(hgt * dpr);
  c.style.width = w + 'px'; c.style.height = hgt + 'px';
  return c;
}
// An ink layer: black strokes on a canvas, shown as a mask over var(--ink) so it follows day and night.
function inkLayer(cls, canvas) {
  const url = 'url(' + canvas.toDataURL() + ')';
  const el = h('i.' + cls, { 'aria-hidden': 'true' });
  el.style.webkitMaskImage = url; el.style.maskImage = url;
  return el;
}
// Show an element now, or fade it out and hide it when the fade is done.
function reveal(el, on, animate) {
  clearTimeout(el._outTimer);
  if (on) {
    el.hidden = false;
    el.classList.remove('is-out');
    if (animate) { el.classList.remove('is-in'); void el.offsetWidth; el.classList.add('is-in'); }
    return;
  }
  if (el.hidden) return;
  if (!animate) { el.hidden = true; el.classList.remove('is-in', 'is-out'); return; }
  el.classList.add('is-out');
  el._outTimer = setTimeout(() => { el.hidden = true; el.classList.remove('is-in', 'is-out'); }, OUT_SECONDS * 1000);
}

export function createStoryUi(game) {
  const dpr = dprNow();

  // ---------------------------------------------------------------- the goal line and its nudge
  const goalText = h('span.st-goal-text');
  const strikeCanvas = h('canvas.st-goal-strike', { 'aria-hidden': 'true' });
  const goal = h('div.st-goal', { hidden: true, role: 'status', 'aria-live': 'polite' },
    h('span.st-goal-dot', { 'aria-hidden': 'true' }), h('span.st-goal-wrap', null, goalText, strikeCanvas));
  const nudge = h('p.st-nudge', { hidden: true, 'aria-live': 'polite' });
  const goalBox = h('div.st-goalbox', null, goal, nudge);

  // ---------------------------------------------------------------- the thought
  const thought = h('p.st-thought', { hidden: true, role: 'status', 'aria-live': 'polite' });

  // ---------------------------------------------------------------- the notebook: Things to do
  const cells = new Map();
  const items = h('ol.st-items');
  for (const id of ITEM_IDS) {
    const seed = seedOf(id);
    const colour = sizedCanvas('st-art', CELL_W, CELL_H, dpr);
    const inkC = sizedCanvas('st-art', CELL_W, CELL_H, dpr);
    const boxY = (CELL_H - BOX) / 2;
    paintBox(inkC.getContext('2d'), dpr, BOX_X, boxY, BOX, seed ^ 0x9e3779b9);
    paintDoodle(id, colour.getContext('2d'), inkC.getContext('2d'), dpr, { x: ART_X, y: 1, scale: ART_SCALE });
    grain(colour.getContext('2d'), dpr, 0.5);
    grain(inkC.getContext('2d'), dpr, 0.3);
    const tickSize = BOX + TICK_PAD * 2;
    const tick = sizedCanvas('st-tick', tickSize, tickSize, dpr);
    tick.style.left = (BOX_X - TICK_PAD) + 'px';
    tick.style.top = (boxY - TICK_PAD) + 'px';
    const li = h('li.st-item', { 'aria-label': DESCRIBE[id] || id, dataset: { id } }, colour, inkLayer('st-ink', inkC), tick);
    items.append(li);
    cells.set(id, { li, tick, stroke: tickStroke(TICK_PAD, TICK_PAD, BOX, seed ^ 0x51ed27), p: 0, animating: false, done: false });
  }
  const page = h('div.st-page', null, h('h2.st-book-title', null, BOOK_TITLE), items);
  const book = h('aside.st-book', { hidden: true, 'aria-label': BOOK_TITLE }, page);
  tornTop(page);

  uiRoot().append(goalBox, thought, book);

  // ---------------------------------------------------------------- state
  let seen = false;                 // the island's words have been visible once: from now on changes animate
  const shown = { goal: '', done: false, nudge: '', thought: '', book: false };
  let strikeP = 0, strikeFrom = null;

  // ---------------------------------------------------------------- the goal's crayon strike
  function clearStrike() {
    const g = strikeCanvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, strikeCanvas.width, strikeCanvas.height);
  }
  function drawStrike() {
    // nothing to measure while the line is hidden: at least never leave the last goal's strike on it
    if (strikeP <= 0) { clearStrike(); return; }
    const w = Math.ceil(goalText.offsetWidth) + 10, hgt = 26;
    if (!w || w < 12) { clearStrike(); return; }
    if (!strikeFrom || strikeCanvas.width !== Math.round(w * dpr)) {
      strikeCanvas.width = Math.round(w * dpr); strikeCanvas.height = Math.round(hgt * dpr);
      strikeCanvas.style.width = w + 'px'; strikeCanvas.style.height = hgt + 'px';
      strikeFrom = crayonStroke([[3, hgt * 0.6], [w * 0.35, hgt * 0.5], [w * 0.7, hgt * 0.56], [w - 3, hgt * 0.44]], { w: 2.6, colour: PENCIL, alpha: 0.85, amp: 0.8, seed: 23, step: 3 });
    }
    const g = strikeCanvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, strikeCanvas.width, strikeCanvas.height);
    if (strikeP <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    strikeFrom.draw(g, Math.min(1, strikeP));
    grain(g, dpr, 0.35);
  }
  function setGoal(text, animate) {
    shown.goal = text; shown.done = false;
    strikeP = 0; strikeFrom = null;
    // a new goal starts clean; a crossed-out one fading away keeps its strike while it fades
    if (text || !animate) clearStrike();
    if (text) goalText.textContent = text;
    goal.classList.remove('is-done');
    reveal(goal, !!text, animate);
  }
  function setDoneGoal(animate) {
    shown.done = true;
    goal.classList.add('is-done');
    strikeFrom = null;
    if (animate) { strikeP = 0.0001; play(game, 'note:write'); } else strikeP = 1;
    drawStrike();
  }

  // ---------------------------------------------------------------- ticks
  function drawTick(cell) {
    const g = cell.tick.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cell.tick.width, cell.tick.height);
    if (cell.p <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell.stroke.draw(g, cell.p);
    grain(g, dpr, 0.35);
  }
  function setDone(id, done, animate) {
    const cell = cells.get(id);
    if (!cell || cell.done === done) return;
    cell.done = done;
    cell.li.dataset.done = String(done);
    cell.li.classList.remove('is-ticked');
    if (!done) { cell.p = 0; cell.animating = false; drawTick(cell); return; }
    if (animate) {
      cell.p = 0; cell.animating = true;
      void cell.li.offsetWidth;
      cell.li.classList.add('is-ticked');
      play(game, 'story:tick');
    } else { cell.p = 1; cell.animating = false; drawTick(cell); }
  }

  // ---------------------------------------------------------------- per frame
  function hideAll() {
    if (!goal.hidden) setGoal('', false);
    reveal(nudge, false, false); shown.nudge = '';
    reveal(thought, false, false); shown.thought = '';
    book.hidden = true; book.classList.remove('is-in');
  }

  function update(dt) {
    const st = game.story && game.story.state;
    if (!st || !('chapter' in st)) { hideAll(); return; }
    const inGame = st.layer === 'game';
    const visible = inGame && SHOW.has(game.mode);
    const animate = seen;

    // the goal line and its nudge
    const wantGoal = visible && GOAL_SHOW.has(game.mode) && (st.step === 'play' || st.step === 'thought') && st.goal ? st.goal : '';
    if (wantGoal !== shown.goal) setGoal(wantGoal, animate);
    if (wantGoal && st.goalDone && !shown.done) setDoneGoal(animate);
    const wantNudge = wantGoal && !st.goalDone && st.nudge ? st.nudge : '';
    if (wantNudge !== shown.nudge) {
      shown.nudge = wantNudge;
      if (wantNudge) nudge.textContent = wantNudge;
      reveal(nudge, !!wantNudge, animate);
    }

    // the thought
    const wantThought = visible && st.thought ? st.thought : '';
    if (wantThought !== shown.thought) {
      shown.thought = wantThought;
      if (wantThought) thought.textContent = wantThought;
      reveal(thought, !!wantThought, animate);
    }

    // Things to do, after the ending (ticked as it stands while hidden; new ticks animate once it is up)
    const wantBook = visible && st.chapter >= 6;
    const its = st.items || {};
    for (const id of ITEM_IDS) setDone(id, !!(its[id] && its[id].done), animate && shown.book && wantBook);
    if (wantBook !== shown.book) {
      shown.book = wantBook;
      book.hidden = !wantBook;
      book.classList.remove('is-in');
      if (wantBook) {
        if (animate && !book.dataset.arrived) { void book.offsetWidth; book.classList.add('is-in'); }
        book.dataset.arrived = 'true';
      }
    }

    if (visible) seen = true;
    if (strikeP > 0 && strikeP < 1) { strikeP = Math.min(1, strikeP + dt / STRIKE_SECONDS); drawStrike(); }
    if (!wantBook) return;
    for (const cell of cells.values()) {
      if (!cell.animating) continue;
      cell.p = Math.min(1, cell.p + dt / TICK_SECONDS);
      if (cell.p >= 1) cell.animating = false;
      drawTick(cell);
    }
  }

  // ending: kept for the HUD's older check (it now hushes its goal line whenever the story has a chapter)
  return { update, get el() { return book; }, get ending() { return false; } };
}

// A page torn from a notebook: a ragged top edge, cut once with clip-path at its laid-out size.
function tornTop(el) {
  const r = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const pts = [];
  const teeth = 26;
  for (let i = 0; i <= teeth; i++) {
    const x = (i / teeth) * 100;
    pts.push(x.toFixed(2) + '% ' + (1 + r() * 6 + (i % 2 ? 2.5 : 0)).toFixed(1) + 'px');
  }
  el.style.clipPath = 'polygon(' + pts.join(', ') + ', 100% 100%, 0% 100%)';
}
