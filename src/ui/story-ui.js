// The story's two pages: the grey typed work list and the kid's crayon notebook. Lane J.
//
// createStoryUi(game) -> { update(dt), el, ending }. It listens to story:tick, story:phase and story:inbox and reads
// game.story.state ({phase, items: {id: {done, at}}, ticks, inbox, colour}); the state is the truth, the
// events only wake it up (and stand in for the state if the engine has none).
//
//   prologue  the work list alone, big, refilling: Inbox (12), a pinned "Process the papers on your desk".
//   outside   a pencil line strikes the work list through, it shrinks back, and the notebook slides in:
//             twelve crayon doodles in wobbly boxes, no words. Each tick is drawn in crayon with a chime.
//   balanced  the work list pins "Finish the last papers on your desk" and stops growing (the engine's rule).
//   done      Inbox (0), "All caught up", and once, a quiet notebook card: "Day 3. Done for today."
//
// Anything that changes before the first frame of play is a load from a save, so it is drawn as it
// stands; after that, changes animate (a change while the satchel or a menu is open waits for play).
// Cost: update() compares a phase, a count and twelve flags; canvases are redrawn only while a tick, the
// strike or the ending underline is moving. The doodles are drawn once, at creation.
import { h, uiRoot, play } from './hud-dom.js';
import { ITEM_IDS, workSubject, pinnedLine, inboxLabel, clockText, endingLines } from './story-words.js';
import { paintDoodle, paintBox, tickStroke, crayonStroke, grain, seedOf, PENCIL, CRAYON } from './story-crayon.js';

const SHOW = new Set(['play', 'resuming', 'note', 'name']);
const PHASES = new Set(['prologue', 'outside', 'balanced', 'done']);
// Work list rows shown under the pinned line: four while it is the only page, two once the notebook is
// in (the list shrinks only after the strike-through has been drawn), none when it is all done.
const ROWS_ALONE = 4, ROWS_BESIDE = 2;
const ROW_STAGGER = 0.12;
// Notebook cell geometry (CSS px): a box on the left, the doodle (100 x 70 units) beside it.
const CELL_W = 112, CELL_H = 58, BOX = 21, BOX_X = 3, ART_X = 29, ART_SCALE = 0.8;
const TICK_PAD = 12, TICK_SECONDS = 0.42, STRIKE_SECONDS = 0.8, BOOK_DELAY = 0.45;
const END_DELAY = 1.4, END_HOLD = 8, END_FADE = 1.6, END_LINE_FROM = 0.7, END_LINE_SECONDS = 0.7;

// What each doodle shows, for screen readers only (the page itself has no words).
const DESCRIBE = {
  punch_tree: 'a fist and a tree', bad_house: 'a lopsided little house', name_sheep: 'a sheep with a heart',
  sunset: 'a sun half under a line', first_night: 'a moon over a tiny house', dig_down: 'an arrow going down',
  tower: 'a tall tower in a cloud', high_dive: 'a stick figure diving into water', get_lost: 'a question mark',
  diamonds: 'a diamond', mountain_top: 'someone on top of a mountain', pretty_thing: 'a rainbow of squares',
};

const ENVELOPE_SVG = '<svg viewBox="0 0 16 12" aria-hidden="true"><rect x="0.75" y="0.75" width="14.5" height="10.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.2 1.6 L8 6.6 L14.8 1.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
const PIN_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.6" fill="currentColor"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.4 L4.9 9 L9.8 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Canvases are drawn at no less than 1.5x, so the page stays crisp when tall screens scale it up (story.css).
const dprNow = () => Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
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

export function createStoryUi(game) {
  const bus = game.bus;
  const dpr = dprNow();

  // ---------------------------------------------------------------- the work list
  const count = h('span.st-count');
  const pinText = h('span.st-pin-text');
  const pinGlyph = h('span.st-pin-glyph');
  const pin = h('div.st-pin', { hidden: true }, pinGlyph, pinText);
  const rowsEl = h('ol.st-rows');
  const strikeCanvas = h('canvas.st-strike', { 'aria-hidden': 'true' });
  const work = h('section.st-work', { 'aria-label': 'Work' },
    h('header.st-work-head', null, h('span.st-env', { html: ENVELOPE_SVG }), h('span.st-inbox', null, count)),
    pin, rowsEl, strikeCanvas);

  // ---------------------------------------------------------------- the notebook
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
  const book = h('aside.st-book', { 'aria-label': 'Things to do' }, h('div.st-page', null, items));
  tornTop(book.firstChild);

  const root = h('div.st-story', { hidden: true, dataset: { phase: 'prologue' } }, work, book);

  // ---------------------------------------------------------------- the ending card
  const endDay = h('span.st-end-day'), endText = h('span.st-end-text');
  const endLine = sizedCanvas('st-end-line', 250, 18, dpr);
  const endStroke = crayonStroke([[6, 10], [86, 8.5], [164, 10.5], [244, 8]], { w: 3.4, colour: CRAYON.orange, alpha: 0.9, amp: 0.8, seed: 31, step: 2 });
  const endCard = h('div.st-end-card', null, h('p.st-end-words', null, endDay, ' ', h('span.st-end-wrap', null, endText, endLine)));
  const ending = h('div.st-end', { hidden: true, role: 'status', 'aria-live': 'polite' }, endCard);
  tornTop(endCard);

  uiRoot().append(root, ending);

  // ---------------------------------------------------------------- state
  const shadow = { phase: 'prologue', items: {}, ticks: 0, inbox: 0 };
  let heard = false;                // an event arrived (the shadow state is worth reading)
  let synced = false;               // the first live frame has been drawn: from now on changes animate
  let shown = { phase: null, inbox: null };
  let rows = [], subjectN = 0;
  let strikeP = 0, strikeTarget = 0, strikeFrom = null, strikeSize = '', strikeDirty = true;
  let bookT = -1;
  let end = { pending: false, wait: 0, age: -1 };
  let nightCheck = 0;

  const stateNow = () => {
    const s = game.story && game.story.state;
    if (s && PHASES.has(s.phase)) return s;
    return heard ? shadow : null;
  };

  bus.on('story:phase', e => { heard = true; if (e && PHASES.has(e.phase)) shadow.phase = e.phase; });
  bus.on('story:inbox', e => { heard = true; if (e && Number.isFinite(e.count)) shadow.inbox = e.count; });
  bus.on('story:tick', e => {
    heard = true;
    if (e && e.id) { shadow.items[e.id] = { done: true, at: game.clock ? game.clock() : 0 }; shadow.ticks = e.ticks ?? shadow.ticks + 1; }
  });

  // ---------------------------------------------------------------- work list rows
  function makeRow(subject, time) {
    return h('li.st-row', null, h('i.st-dot', { 'aria-hidden': 'true' }), h('span.st-subj', null, subject), h('time.st-time', null, time));
  }
  function leave(el, cls) {
    el.classList.add(cls);
    let gone = false;
    const drop = () => { if (!gone) { gone = true; el.remove(); } };
    el.addEventListener('animationend', drop, { once: true });
    setTimeout(drop, 900);
  }
  function stamp() { return clockText(game.time ? game.time.t : 0.33); }
  // Bring the rows to `want` (newest on top), arrivals sliding in at the top when `animate`.
  const rowCap = phase => (phase === 'done' ? 0 : root.classList.contains('is-out') ? ROWS_BESIDE : ROWS_ALONE);
  function setRows(inbox, phase, animate) {
    const max = rowCap(phase);
    const prev = shown.inbox == null ? inbox : shown.inbox;
    const want = Math.min(Math.max(0, inbox), max);
    if (inbox > prev) {
      const add = Math.min(inbox - prev, max);
      for (let i = 0; i < add; i++) {
        const el = makeRow(workSubject(subjectN++), stamp());
        if (animate) { el.classList.add('is-new'); el.style.animationDelay = ((add - 1 - i) * ROW_STAGGER).toFixed(2) + 's'; }
        rowsEl.prepend(el);
        rows.unshift(el);
      }
    } else if (inbox < prev) {
      const take = Math.min(prev - inbox, rows.length);
      for (let i = 0; i < take; i++) {
        const el = rows.shift();
        if (animate) leave(el, 'is-done'); else el.remove();
      }
    }
    while (rows.length > want) { const el = rows.pop(); if (animate) leave(el, 'is-gone'); else el.remove(); }
    // Older mail fills the bottom when the list has room for more than it shows.
    while (rows.length < want) { const el = makeRow(workSubject(subjectN++), stamp()); rowsEl.append(el); rows.push(el); }
  }
  function setCount(inbox, animate) {
    count.textContent = inboxLabel(inbox);
    if (animate) { count.classList.remove('is-bump'); void count.offsetWidth; count.classList.add('is-bump'); }
  }
  function setPin(phase) {
    const text = pinnedLine(phase);
    pin.hidden = !text;
    pinText.textContent = text;
    pinGlyph.innerHTML = phase === 'done' ? CHECK_SVG : PIN_SVG;
    pin.dataset.kind = phase === 'done' ? 'clear' : 'task';
  }

  // ---------------------------------------------------------------- the pencil strike-through
  function drawStrike() {
    const w = work.clientWidth, hgt = work.clientHeight;
    if (!w || !hgt) return;
    const key = w + 'x' + hgt;
    if (key !== strikeSize) {
      strikeSize = key;
      strikeCanvas.width = Math.round(w * dpr); strikeCanvas.height = Math.round(hgt * dpr);
      strikeCanvas.style.width = w + 'px'; strikeCanvas.style.height = hgt + 'px';
      // One firm stroke from corner to corner, then a lighter one back across: the way a list is
      // crossed out. Rebuilt when the panel changes size, so it always spans the whole list.
      strikeFrom = [
        crayonStroke([[w * 0.03, hgt * 0.84], [w * 0.36, hgt * 0.66], [w * 0.68, hgt * 0.42], [w * 0.97, hgt * 0.14]], { w: 2.5, colour: PENCIL, alpha: 0.9, amp: 0.9, seed: 11, step: 4 }),
        crayonStroke([[w * 0.9, hgt * 0.26], [w * 0.52, hgt * 0.58], [w * 0.1, hgt * 0.86]], { w: 1.7, colour: PENCIL, alpha: 0.62, amp: 1, seed: 12, step: 4 }),
      ];
    }
    const g = strikeCanvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, strikeCanvas.width, strikeCanvas.height);
    if (strikeP <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = Math.min(1, strikeP / 0.72), b = Math.max(0, (strikeP - 0.72) / 0.28);
    strikeFrom[0].draw(g, a);
    if (b > 0) strikeFrom[1].draw(g, b);
    grain(g, dpr, 0.4);
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { strikeDirty = true; }).observe(work);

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

  // ---------------------------------------------------------------- phase
  function setPhase(phase, animate) {
    const prev = shown.phase;
    shown.phase = phase;
    root.dataset.phase = phase;
    setPin(phase);
    const out = phase !== 'prologue';
    if (!out) { strikeTarget = 0; strikeP = 0; strikeDirty = true; bookT = -1; root.classList.remove('is-out'); return; }
    strikeTarget = 1;
    if (animate && prev === 'prologue') {
      strikeP = 0.0001;
      bookT = 0;
      play(game, 'note:write');
    } else {
      strikeP = 1; strikeDirty = true; bookT = -1;
      root.classList.add('is-out');
    }
    if (animate && phase === 'done' && prev && prev !== 'done') { end.pending = true; end.wait = END_DELAY; }
  }

  // ---------------------------------------------------------------- ending card
  function tickEnding(dt, visible) {
    if (end.pending && visible) {
      if ((end.wait -= dt) <= 0) {
        end.pending = false; end.age = 0;
        const [day, text] = endingLines(game.time ? game.time.day : 1);
        endDay.textContent = day; endText.textContent = text;
        ending.classList.remove('is-out');
        ending.hidden = false;
        play(game, 'group');
      }
    }
    if (end.age < 0) return;
    if (!visible) { ending.hidden = true; return; }
    ending.hidden = false;
    end.age += dt;
    const p = Math.min(1, Math.max(0, (end.age - END_LINE_FROM) / END_LINE_SECONDS));
    if (p > 0 && end.lineP !== p) {
      end.lineP = p;
      const g = endLine.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, endLine.width, endLine.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      endStroke.draw(g, p);
      grain(g, dpr, 0.35);
    }
    if (end.age > END_HOLD && !ending.classList.contains('is-out')) ending.classList.add('is-out');
    if (end.age > END_HOLD + END_FADE) { end.age = -1; end.lineP = 0; ending.hidden = true; }
  }

  // ---------------------------------------------------------------- per frame
  function reconcile(st, animate) {
    if (st.phase !== shown.phase) setPhase(st.phase, animate);
    const inbox = Math.max(0, Number(st.inbox) || 0);
    if (inbox !== shown.inbox || rows.length !== Math.min(inbox, rowCap(st.phase))) {
      setRows(inbox, st.phase, animate);
      if (inbox !== shown.inbox) setCount(inbox, animate && shown.inbox != null);
      shown.inbox = inbox;
    }
    const its = st.items || {};
    for (const id of ITEM_IDS) setDone(id, !!(its[id] && its[id].done), animate);
  }

  function update(dt) {
    const st = stateNow();
    const visible = !!st && SHOW.has(game.mode);
    if (root.hidden === visible) root.hidden = !visible;
    if (!st) return;
    if (visible) {
      reconcile(st, synced);
      synced = true;
    }
    tickEnding(dt, visible);
    if (!visible) return;

    if ((nightCheck -= dt) <= 0) {
      nightCheck = 0.5;
      const night = !!(game.time && game.time.isNight && game.time.isNight());
      if ((root.dataset.night === 'true') !== night) root.dataset.night = String(night);
    }
    if (strikeP > 0 && strikeP < strikeTarget) {
      strikeP = Math.min(strikeTarget, strikeP + dt / STRIKE_SECONDS);
      strikeDirty = true;
    }
    if (bookT >= 0 && (bookT += dt) >= BOOK_DELAY + STRIKE_SECONDS * 0.6) { bookT = -1; root.classList.add('is-out'); }
    if (strikeDirty) { strikeDirty = false; drawStrike(); }
    for (const cell of cells.values()) {
      if (!cell.animating) continue;
      cell.p = Math.min(1, cell.p + dt / TICK_SECONDS);
      if (cell.p >= 1) cell.animating = false;
      drawTick(cell);
    }
  }

  // ending: the "Done for today." card is on its way or up (the HUD keeps its goal line quiet meanwhile).
  return { update, get el() { return root; }, get ending() { return end.pending || end.age >= 0; } };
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
