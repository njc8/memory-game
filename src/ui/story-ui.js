// What the story says on screen in the island (story mode v3). Lanes S and J.
//
// createStoryUi(game) -> { update(dt), el, ending }. It reads game.story.state; the state is the truth,
// nothing here listens for story events, and a field that is missing or null draws nothing.
//
//   goal         one handwritten line where the HUD's goal line sits (the HUD hushes its own in story
//                mode): the chapter's goal while you play it, crossed out in crayon when it is met
//   stepLine     {text, keys, n, of, done, pulse} (src/story/steps.js): the step line right under the goal,
//                from the first second. The keys are drawn as small paper keycaps, then the sentence. When
//                the step changes the old one gets a crayon tick and slides out and the next slides in
//                (a step that only stands in for another, or a step back, slides without a tick). `pulse`
//                makes it breathe: the step has dragged on. While the satchel or a chest is open the line
//                sits above the card.
//   ring         {x, y, z, kind: 'block' | 'cell' | 'point', r}: a wobbly crayon ring round that place in
//                the world, sized to what it circles (a block or cell: its size on screen; a point: r
//                metres), placed every frame from the camera's own matrices. Off screen or behind you, a
//                crayon arrow at the edge of the view points the way to turn instead. Never both. Hidden
//                while the satchel, a chest, the pause card or a thought is showing. It grows while the
//                step pulses. `min` (optional): the least radius in px, for a place that has to read from
//                far off (the cave's mouth). `sight` (optional): circled only while nothing solid stands
//                between your eye and it (leaves aside), so it never circles a hill or a wall in front of it.
//   trail        {id, cells, end} (src/ui/story-trail.js): the walk the story leads you along, drawn as a
//                crayon line on the ground for the next twenty metres ahead of you. While it shows, the edge
//                arrow points at its next stretch (not at a far place behind a hill), and when that stretch
//                is in view there is no arrow: the line itself is the way.
//   tallies      [{type, n, of}]: the fight's four tallies under the step, five-bar gates in ink with a
//                tiny crayon drawing of each creature; a full tally gets a crayon tick
//   satchelRing  an item key or null, passed on to game.inventoryScreen.highlight when it changes
//   nudge        a quiet line, only after you have been stuck at one part a while (phase 3; the step line
//                replaces it once the director stops setting it)
//   thought      the character's one thought at the end of a chapter, in the middle of the screen, once
//   notebook     after the ending: the v1 crayon notebook as "Things to do", twelve doodles in wobbly boxes
//
// (state.step is the director's own phase word, a string such as 'office' or 'play'. This file never reads
// it: the goal shows while state.goal is set, and the step line is state.stepLine and nothing else.)
//
// Anything that is already so on the first frame it can be seen is a load from a save, drawn as it stands;
// after that, changes animate. Cost: update() compares a few strings and flags, and with a ring showing
// projects nine points and writes one transform (a trail adds where you are along it, one uniform and three
// more points projected); canvases are redrawn only while a tick or the goal's strike is moving. The doodles
// are drawn once.
import * as THREE from 'three';
import { h, uiRoot, play } from './hud-dom.js';
import { createTrail } from './story-trail.js';
import { BLOCKS } from '../world/blocks.js';
import { ITEM_IDS, BOOK_TITLE } from './story-words.js';
import {
  paintDoodle, paintBox, tickStroke, crayonStroke, grain, seedOf, PENCIL, RING_COLOUR,
  paintCreature, ringLoop, arrowLines, tallyGate, svgPath,
} from './story-crayon.js';
import { countText } from '../story/steps.js';

// Modes where the island's words show (like the HUD); the goal line only while you can act on it.
const SHOW = new Set(['play', 'resuming', 'note', 'name']);
const GOAL_SHOW = new Set(['play', 'resuming']);
// A card is open over the game (the satchel, or a chest: main.js opens both in this mode): the step line
// moves above it.
const CARD_OPEN = new Set(['inventory']);
// Notebook cell geometry (CSS px): a box on the left, the doodle (100 x 70 units) beside it.
const CELL_W = 112, CELL_H = 58, BOX = 21, BOX_X = 3, ART_X = 29, ART_SCALE = 0.8;
const TICK_PAD = 12, TICK_SECONDS = 0.42, STRIKE_SECONDS = 0.55, OUT_SECONDS = 1.1;
// The step line: the tick is drawn, then the old line slides out as the new one slides in (0.4 s in all).
const STEP_TICK = 0.16, STEP_SLIDE = 0.24, STEP_TRAVEL = 15, STEP_TICK_BOX = 50;
// The tallies: a creature 28 px square, gates of five strokes.
const FACE = 28, GATE_W = 24, GATE_H = 22, GATE_GAP = 6;
// The ring and the arrow (CSS px unless said). A ring turns into an arrow when its centre comes within
// EDGE_OUT of the edge of the view, and back into a ring once it is EDGE_IN inside it.
const RING = {
  near: 0.12, edgeOut: 22, edgeIn: 60, pad: 1.24, extra: 7, min: 14, max: 0.44,
  boil: 0.22, loud: 1.2, breathe: 0.09,
  // where the arrow sits: clear of the controls panel, the goal and the hotbar
  marginX: 340, marginTop: 118, marginBottom: 176, bob: 5, arrow: 1.5, arrowLoud: 1.85,
};
const SVG_NS = 'http://www.w3.org/2000/svg';

// What each doodle shows, for screen readers only (the page itself has no words).
const DESCRIBE = {
  punch_tree: 'a fist and a tree', bad_house: 'a lopsided little house', name_sheep: 'a sheep with a heart',
  sunset: 'a sun half under a line', first_night: 'a moon over a tiny house', dig_down: 'an arrow going down',
  tower: 'a tall tower in a cloud', high_dive: 'a stick figure diving into water', get_lost: 'a question mark',
  diamonds: 'a diamond', mountain_top: 'someone on top of a mountain', pretty_thing: 'a rainbow of squares',
};
const CREATURE_NAMES = { zombie: 'zombies', skeleton: 'skeletons', spider: 'spiders', blot: 'blots' };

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
function svgEl(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k in attrs) el.setAttribute(k, attrs[k]);
  el.append(...kids);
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

// ---------------------------------------------------------------- keycaps
// A key is a small paper key with its letter; a mouse press is a little mouse with the part to use inked in.
const MOUSE_PART = { 'left click': 'l', 'right click': 'r', click: 'lr', scroll: 'w' };
function keycap(label) {
  const name = String(label), part = MOUSE_PART[name.toLowerCase()];
  if (!part) return h('kbd.st-key', null, name);
  const wide = part === 'w';
  const svg = svgEl('svg', { class: 'st-mouse', viewBox: wide ? '0 0 31 29' : '0 0 20 29', role: 'img', 'aria-label': name });
  svg.append(svgEl('path', { class: 'st-mouse-body', d: 'M10 1.6c4.4 0 8 3.6 8 8v9.6c0 4.4-3.6 8-8 8s-8-3.6-8-8V9.6c0-4.4 3.6-8 8-8z' }));
  if (part.includes('l')) svg.append(svgEl('path', { class: 'st-mouse-on', d: 'M2 12.4V9.6c0-4.4 3.6-8 8-8v10.8z' }));
  if (part.includes('r')) svg.append(svgEl('path', { class: 'st-mouse-on', d: 'M10 1.6c4.4 0 8 3.6 8 8v2.8h-8z' }));
  svg.append(svgEl('path', { class: 'st-mouse-line', d: 'M2.4 12.4h15.2M10 2v10.4' }));
  if (wide) {
    svg.append(svgEl('rect', { class: 'st-mouse-wheel is-on', x: 7.9, y: 4.2, width: 4.2, height: 7, rx: 2.1 }));
    svg.append(svgEl('path', { class: 'st-mouse-turn', d: 'M22.4 9.6l3.3-3.8 3.3 3.8M22.4 18.6l3.3 3.8 3.3-3.8' }));
  }
  return svg;
}
// "Press E." -> ['Press E', '.']: a count goes between the words and the full stop.
function splitStop(text) {
  const m = /^(.*?)([.!?]?)$/.exec(String(text));
  return [m[1], m[2]];
}
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function createStoryUi(game) {
  const dpr = dprNow();
  const motion = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const still = () => !!(motion && motion.matches);

  // ---------------------------------------------------------------- the goal line and its nudge
  const goalText = h('span.st-goal-text');
  const strikeCanvas = h('canvas.st-goal-strike', { 'aria-hidden': 'true' });
  const goal = h('div.st-goal', { hidden: true, role: 'status', 'aria-live': 'polite' },
    h('span.st-goal-dot', { 'aria-hidden': 'true' }), h('span.st-goal-wrap', null, goalText, strikeCanvas));
  const nudge = h('p.st-nudge', { hidden: true, 'aria-live': 'polite' });

  // ---------------------------------------------------------------- the step line
  // Two tags share one grid cell: the one in front, and the one sliding out behind it.
  function makeStep(seed) {
    const keys = h('span.st-keys', { 'aria-hidden': 'true' });
    const body = document.createTextNode(''), stop = document.createTextNode('');
    const count = h('span.st-step-count');
    const tick = sizedCanvas('st-step-tick', STEP_TICK_BOX, STEP_TICK_BOX, dpr);
    const tag = h('div.st-step-tag', null, keys, h('span.st-step-words', null, body, count, stop), tick);
    const el = h('div.st-step', { hidden: true }, tag);
    return { el, tag, keys, body, stop, count, tick, stroke: tickStroke(13, 15, 22, seed), tickP: 0, keySig: null, n: null, of: null };
  }
  const stepEls = [makeStep(0x4a31), makeStep(0x7c05)];
  const steps = h('div.st-steps', { hidden: true, role: 'status', 'aria-live': 'polite' }, stepEls[0].el, stepEls[1].el);

  // ---------------------------------------------------------------- the tallies (built when first asked for)
  const tallyBox = h('div.st-tallies', { hidden: true, role: 'group', 'aria-label': 'The night so far' });
  let tallies = [], tallySig = '';

  const goalBox = h('div.st-goalbox', null, goal, steps, tallyBox, nudge);

  // ---------------------------------------------------------------- the ring and the arrow
  const crayonPaths = (group, d) => {
    group.append(svgEl('path', { class: 'st-ring-under', d: d[0] }), svgEl('path', { class: 'st-ring-main', d: d[0] }), svgEl('path', { class: 'st-ring-second', d: d[1] }));
    return group;
  };
  // three drawings of the same ring, shown in turn: the line boils a little, as a hand-drawn one does
  const loops = [11, 23, 37].map(seed => {
    const [a, b] = ringLoop(seed);
    const g = crayonPaths(svgEl('g'), [svgPath(a, 3), svgPath(b, 3)]);
    g.style.display = 'none';
    return g;
  });
  const loop = svgEl('g', { class: 'st-ring-loop' }, ...loops);
  const [shaft, head] = arrowLines(0x2f6b);
  const arrow = crayonPaths(svgEl('g', { class: 'st-ring-arrow' }), [svgPath(shaft[0]) + svgPath(head[0]), svgPath(shaft[1]) + svgPath(head[1])]);
  loop.style.display = 'none'; arrow.style.display = 'none';
  const ringSvg = svgEl('svg', { class: 'st-ring', 'aria-hidden': 'true' }, loop, arrow);
  ringSvg.style.setProperty('--st-crayon', RING_COLOUR);
  ringSvg.style.display = 'none';

  // ---------------------------------------------------------------- the crayon trail on the ground
  // (the same red crayon as the ring, over the paper's own colour)
  const paperRgb = (() => {
    try { const v = getComputedStyle(document.documentElement).getPropertyValue('--paper-rgb').split(',').map(Number); if (v.length === 3 && v.every(Number.isFinite)) return v; } catch (e) { /* the default below */ }
    return [245, 235, 219];
  })();
  const trail = createTrail(THREE, game, { colour: RING_COLOUR, paper: '#' + paperRgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('') });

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

  // the ring goes first in the layer: it circles things in the world, so every word and card sits over it
  uiRoot().prepend(ringSvg);
  uiRoot().append(goalBox, thought, book);

  // ---------------------------------------------------------------- state
  let seen = false;                 // the island's words have been visible once: from now on changes animate
  const shown = { goal: '', done: false, nudge: '', thought: '', book: false, over: false, satchelRing: null };
  let strikeP = 0, strikeFrom = null;

  // the view's size in CSS px, read on resize only (never per frame: reading it forces a layout)
  let vw = 1280, vh = 800;
  const measure = () => { vw = window.innerWidth || vw; vh = window.innerHeight || vh; };
  if (typeof window !== 'undefined') { measure(); window.addEventListener('resize', measure); }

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

  // ---------------------------------------------------------------- crayon ticks (notebook, step line, tallies)
  function drawTickOn(canvas, stroke, p) {
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (p <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    stroke.draw(g, p);
    grain(g, dpr, 0.35);
  }
  const drawTick = cell => drawTickOn(cell.tick, cell.stroke, cell.p);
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

  // ---------------------------------------------------------------- the step line
  // step.cur: what the tag in front shows ({key, chapter, index, done}) or null. step.move: the slide
  // under way ({t, tick, lead: the tag coming in or null, out: the tag leaving or null}).
  const step = { front: 0, cur: null, last: '', move: null, doneP: 0 };
  const keyOf = s => String(s.id != null ? s.id : s.text) + '|' + s.text;
  function fillStep(tag, s) {
    const sig = Array.isArray(s.keys) ? s.keys.join('\n') : '';
    if (sig !== tag.keySig) {
      tag.keySig = sig;
      tag.keys.textContent = '';
      if (sig) for (const k of s.keys) tag.keys.append(keycap(k));
    }
    const [body, stop] = splitStop(s.text);
    tag.body.nodeValue = body; tag.stop.nodeValue = stop;
    tag.n = tag.of = NaN;                 // never equal to anything: the count is written afresh
    tag.count.classList.remove('is-bump');
    setCount(tag, s, false);
    setTick(tag, 0);
    tag.tag.classList.toggle('is-pulse', !!s.pulse);
  }
  function setCount(tag, s, animate) {
    if (s.n === tag.n && s.of === tag.of) return;
    tag.n = s.n; tag.of = s.of;
    const c = countText(s.n, s.of);
    tag.count.textContent = c ? ' ' + c : '';
    if (animate && c) { tag.count.classList.remove('is-bump'); void tag.count.offsetWidth; tag.count.classList.add('is-bump'); }
  }
  function setTick(tag, p) {
    if (tag.tickP === p) return;
    tag.tickP = p;
    drawTickOn(tag.tick, tag.stroke, p);
  }
  function pose(tag, opacity, y) {
    tag.el.style.opacity = opacity >= 1 ? '' : String(opacity);
    tag.el.style.transform = y ? 'translateY(' + y.toFixed(1) + 'px)' : '';
  }
  function settleSteps() {
    const m = step.move;
    if (!m) return;
    step.move = null;
    if (m.out) { m.out.el.hidden = true; pose(m.out, 1, 0); m.out.tag.classList.remove('is-pulse'); }
    if (m.lead) pose(m.lead, 1, 0);
    else steps.hidden = true;
  }
  // The line goes away at once (a pause, a menu, the office): nothing to animate.
  function hideSteps() {
    settleSteps();
    if (!step.cur && steps.hidden) return;
    step.cur = null; step.doneP = 0;
    steps.hidden = true;
    for (const t of stepEls) { t.el.hidden = true; pose(t, 1, 0); }
  }
  // want: the step object to show, or null. st: the story state (its chapter tells the next step from a
  // step of another chapter; goalDone ticks the last step off as it leaves).
  function setStep(want, st, animate) {
    const cur = step.cur;
    if (!want) {
      if (!cur) return;
      // the last step of a chapter goes with a tick when the goal is met
      if (!animate) { hideSteps(); return; }
      settleSteps();
      const out = stepEls[step.front];
      const tick = (cur.done || !!st.goalDone) && out.tickP < 1;
      out.tag.classList.remove('is-pulse');
      step.move = { t: tick ? 0 : STEP_TICK, tick, lead: null, out };
      step.cur = null; step.doneP = 0;
      return;
    }
    const key = keyOf(want);
    if (cur && cur.key === key) {
      const tag = stepEls[step.front];
      setCount(tag, want, animate);
      tag.tag.classList.toggle('is-pulse', !!want.pulse && !want.done);
      if (want.done && !cur.done) { cur.done = true; step.doneP = animate ? 0.0001 : 1; if (animate) play(game, 'story:tick'); else setTick(tag, 1); }
      else if (!want.done && cur.done) { cur.done = false; step.doneP = 0; setTick(tag, 0); }
      return;
    }
    settleSteps();
    const next = { key, chapter: st.chapter, index: Number.isFinite(want.index) ? want.index : null, done: false };
    // back on screen with the step it left with (the satchel closed, a pause ended): no slide
    const returning = !cur && step.last === st.chapter + '|' + key;
    step.last = st.chapter + '|' + key;
    if (!cur || !animate) {
      const tag = stepEls[step.front];
      fillStep(tag, want);
      steps.hidden = false; tag.el.hidden = false;
      stepEls[1 - step.front].el.hidden = true;
      step.cur = next; step.doneP = 0;
      if (animate && !returning) { pose(tag, 0, still() ? 0 : STEP_TRAVEL); step.move = { t: STEP_TICK, tick: false, lead: tag, out: null }; }
      else pose(tag, 1, 0);
      if (want.done) { next.done = true; setTick(tag, 1); }
      return;
    }
    // the next step: tick the old one when it is behind you (it was done, or the new one comes later in
    // the same chapter; with no order to go by, a change means the old one is done)
    const forward = cur.done || (cur.chapter === next.chapter && (cur.index === null || next.index === null || next.index > cur.index));
    const out = stepEls[step.front], lead = stepEls[1 - step.front];
    step.front = 1 - step.front;
    fillStep(lead, want);
    lead.el.hidden = false; pose(lead, 0, still() ? 0 : STEP_TRAVEL);
    out.tag.classList.remove('is-pulse');
    const tick = forward && out.tickP < 1;
    if (tick) play(game, 'story:tick');
    step.move = { t: tick ? 0 : STEP_TICK, tick, lead, out };
    step.cur = next; step.doneP = 0;
    if (want.done) { next.done = true; setTick(lead, 1); }
  }
  function moveSteps(dt) {
    // a step marked done draws its tick and keeps it
    if (step.doneP > 0 && step.doneP < 1 && step.cur) {
      step.doneP = Math.min(1, step.doneP + dt / STEP_TICK);
      setTick(stepEls[step.front], step.doneP);
    }
    const m = step.move;
    if (!m) return;
    m.t += dt;
    if (m.tick && m.out) setTick(m.out, Math.min(1, m.t / STEP_TICK));
    if (still()) {
      // no slide: a tick is held a moment, then the lines swap
      if (m.t >= (m.tick ? STEP_TICK + STEP_SLIDE : STEP_TICK)) settleSteps();
      return;
    }
    const k = ease((m.t - STEP_TICK) / STEP_SLIDE);
    if (m.out) pose(m.out, 1 - k, -STEP_TRAVEL * k);
    if (m.lead) pose(m.lead, k, STEP_TRAVEL * (1 - k));
    if (m.t >= STEP_TICK + STEP_SLIDE) settleSteps();
  }

  // ---------------------------------------------------------------- the tallies
  function buildTallies(list) {
    tallyBox.textContent = '';
    tallies = list.map((t, i) => {
      const type = String(t.type), of = Math.max(1, Math.min(30, t.of | 0)), seed = seedOf('tally:' + type);
      const colour = sizedCanvas('st-tally-art', FACE, FACE, dpr), inkC = sizedCanvas('st-tally-art', FACE, FACE, dpr);
      paintCreature(type, colour.getContext('2d'), inkC.getContext('2d'), dpr, { x: 0, y: 0, scale: FACE / 40 });
      grain(colour.getContext('2d'), dpr, 0.4);
      grain(inkC.getContext('2d'), dpr, 0.25);
      const face = h('span.st-tally-face', null, colour, inkLayer('st-tally-ink', inkC));
      const gates = Math.ceil(of / 5), width = gates * GATE_W + (gates - 1) * GATE_GAP;
      const svg = svgEl('svg', { class: 'st-tally-gates', width, height: GATE_H, viewBox: '0 0 ' + width + ' ' + GATE_H, 'aria-hidden': 'true' });
      const strokes = [];
      for (let g = 0; g < gates; g++) {
        const lines = tallyGate(seed + g * 7919), x0 = g * (GATE_W + GATE_GAP);
        for (let j = 0; j < 5 && strokes.length < of; j++) {
          const path = svgEl('path', { class: 'st-tally-stroke', pathLength: 1, d: svgPath(lines[j].map(p => [p[0] + x0, p[1]])) });
          svg.append(path);
          strokes.push(path);
        }
      }
      const tick = sizedCanvas('st-tally-tick', FACE + 16, FACE + 16, dpr);
      const el = h('span.st-tally', { role: 'img', dataset: { type } }, face, svg, tick);
      tallyBox.append(el);
      return { el, type, of, strokes, tick, stroke: tickStroke(9, 12, FACE - 6, seed ^ (0x51ed27 + i)), n: -1, p: 0, animating: false };
    });
  }
  function setTallies(list, animate) {
    if (!list) { if (!tallyBox.hidden) tallyBox.hidden = true; return; }
    const sig = list.map(t => t.type + ':' + t.of).join(',');
    if (sig !== tallySig) { tallySig = sig; buildTallies(list); animate = false; }
    if (tallyBox.hidden) tallyBox.hidden = false;
    for (let i = 0; i < tallies.length; i++) {
      const T = tallies[i], n = Math.max(0, Math.min(T.of, list[i].n | 0));
      if (n === T.n) continue;
      const grew = animate && n > T.n && T.n >= 0;
      for (let j = 0; j < T.strokes.length; j++) {
        const s = T.strokes[j], on = j < n;
        s.classList.toggle('is-on', on);
        s.classList.toggle('is-new', on && grew && j >= T.n);
      }
      const full = n >= T.of, was = T.n >= T.of;
      T.n = n;
      T.el.setAttribute('aria-label', (CREATURE_NAMES[T.type] || T.type) + ': ' + n + ' of ' + T.of);
      T.el.classList.toggle('is-full', full);
      if (grew) { T.el.classList.remove('is-hit'); void T.el.offsetWidth; T.el.classList.add('is-hit'); }
      if (full && !was) {
        if (grew) { T.p = 0.0001; T.animating = true; play(game, 'story:tick'); } else { T.p = 1; T.animating = false; drawTickOn(T.tick, T.stroke, 1); }
      } else if (!full && was) { T.p = 0; T.animating = false; drawTickOn(T.tick, T.stroke, 0); }
    }
  }
  function moveTallies(dt) {
    for (const T of tallies) {
      if (!T.animating) continue;
      T.p = Math.min(1, T.p + dt / TICK_SECONDS);
      if (T.p >= 1) T.animating = false;
      drawTickOn(T.tick, T.stroke, T.p);
    }
  }

  // ---------------------------------------------------------------- the ring and the arrow
  const ring = { mode: '', variant: -1, t: 0, last: '', loud: false, side: 0, trail: false };
  function ringMode(mode) {
    if (ring.mode === mode) return;
    ring.mode = mode; ring.last = '';
    ringSvg.style.display = mode ? '' : 'none';
    loop.style.display = mode === 'ring' ? '' : 'none';
    arrow.style.display = mode === 'arrow' ? '' : 'none';
  }
  function place(group, transform) {
    if (transform === ring.last) return;
    ring.last = transform;
    group.setAttribute('transform', transform);
  }
  // Where a place is on screen, from the camera's matrices (three.js column-major arrays) and the view
  // size cached on resize. Nothing here reads the DOM. Fills `spot` and returns it.
  const spot = { ex: 0, ey: 0, ez: 0, depth: 0, sx: 0, sy: 0, inView: false };
  function look(V, P, x, y, z, margin) {
    const ex = V[0] * x + V[4] * y + V[8] * z + V[12], ey = V[1] * x + V[5] * y + V[9] * z + V[13], ez = V[2] * x + V[6] * y + V[10] * z + V[14];
    const depth = -ez, halfW = vw / 2, halfH = vh / 2;
    spot.ex = ex; spot.ey = ey; spot.ez = ez; spot.depth = depth; spot.inView = false;
    if (depth > RING.near) {
      spot.sx = halfW + ((P[0] * ex + P[8] * ez) / depth) * halfW;
      spot.sy = halfH - ((P[5] * ey + P[9] * ez) / depth) * halfH;
      spot.inView = spot.sx >= margin && spot.sx <= vw - margin && spot.sy >= margin && spot.sy <= vh - margin;
    }
    return spot;
  }
  // A ring with `sight`: is there nothing solid (leaves aside) between the eye and its place? Looked along
  // every third frame, a quarter metre at a time; it has to stay hidden (or seen) a quarter second before
  // the answer changes, so walking past a trunk does not make it blink.
  const sight = { clear: true, want: true, t: 0, frame: 0, key: '' };
  function canSee(x, y, z, dt) {
    const W = game.world, cam = game.renderer && game.renderer.camera;
    if (!W || !cam || typeof W.get !== 'function') return true;
    const key = x + ',' + y + ',' + z, fresh = key !== sight.key;
    if (fresh) { sight.key = key; sight.frame = 0; }
    if (sight.frame++ % 3 === 0) {
      const o = cam.position, dx = x - o.x, dy = y - o.y, dz = z - o.z, n = Math.min(400, Math.ceil(Math.hypot(dx, dy, dz) / 0.25));
      let clear = true;
      for (let i = 2; i < n - 2 && clear; i++) {
        const k = i / n, b = BLOCKS[W.get(Math.floor(o.x + dx * k), Math.floor(o.y + dy * k), Math.floor(o.z + dz * k))];
        if (b && b.solid && b.opaque && b.sound !== 'leaf') clear = false;
      }
      sight.want = clear;
      if (fresh) sight.clear = clear;              // a new place: as it is now, at once
    }
    if (sight.want === sight.clear) sight.t = 0;
    else if ((sight.t += dt) >= 0.25) { sight.clear = sight.want; sight.t = 0; }
    return sight.clear;
  }
  // R: the ring's place (or null); T: the trail's next stretch, a few points along it nearest first (or
  // null). The ring when its place is in view; else, while a trail shows, nothing when any of those points
  // is in view, and an arrow toward the middle one when none is; else an arrow toward the place.
  function moveRing(R, T, dt, loud) {
    const cam = game.renderer && game.renderer.camera;
    const V = cam && cam.matrixWorldInverse && cam.matrixWorldInverse.elements, P = cam && cam.projectionMatrix && cam.projectionMatrix.elements;
    const cell = !!R && R.kind !== 'point';
    const x = R ? (cell ? R.x + 0.5 : R.x) : NaN, y = R ? (cell ? R.y + 0.5 : R.y) : NaN, z = R ? (cell ? R.z + 0.5 : R.z) : NaN;
    const placed = Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
    const along = Array.isArray(T) && T.length > 0 && T.every(q => q && Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z));
    if (!V || !P || (!placed && !along)) { ringMode(''); return; }
    ring.t += dt;
    if (ring.loud !== loud) { ring.loud = loud; ringSvg.classList.toggle('is-loud', loud); }
    const halfW = vw / 2, halfH = vh / 2;
    const s = placed ? look(V, P, x, y, z, ring.mode === 'arrow' && !ring.trail ? RING.edgeIn : RING.edgeOut) : null;
    if (s && R.sight && !canSee(x, y, z, dt)) s.inView = false;
    if (s && s.inView) {
      const { ex, ey, ez, depth, sx, sy } = s;
      // how big: a block's eight corners on screen, or r metres at that depth
      const focal = P[5] * halfH;
      let rx, ry, cx = sx, cy = sy;
      let boxed = false;
      if (cell) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        boxed = true;
        for (let i = 0; i < 8; i++) {
          const a = i & 1 ? 0.5 : -0.5, b = i & 2 ? 0.5 : -0.5, c = i & 4 ? 0.5 : -0.5;
          const cz = ez + V[2] * a + V[6] * b + V[10] * c;
          if (-cz <= RING.near) { boxed = false; break; }
          const px = halfW + ((P[0] * (ex + V[0] * a + V[4] * b + V[8] * c) + P[8] * cz) / -cz) * halfW;
          const py = halfH - ((P[5] * (ey + V[1] * a + V[5] * b + V[9] * c) + P[9] * cz) / -cz) * halfH;
          if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
        }
        if (boxed) { cx = (x0 + x1) / 2; cy = (y0 + y1) / 2; rx = ((x1 - x0) / 2) * RING.pad + RING.extra; ry = ((y1 - y0) / 2) * RING.pad + RING.extra; }
      }
      if (!boxed) rx = ry = ((cell ? 0.9 : Math.max(0.2, +R.r || 0.6)) * focal) / depth;
      const grow = loud ? RING.loud + (still() ? 0 : RING.breathe * Math.sin(ring.t * 3.7)) : 1;
      const cap = Math.min(vw, vh) * RING.max, least = Math.max(RING.min, Math.min(cap, +R.min || 0));
      rx = Math.max(least, Math.min(cap, rx * grow)); ry = Math.max(least, Math.min(cap, ry * grow));
      ringMode('ring');
      const v = still() ? 0 : Math.floor(ring.t / RING.boil) % loops.length;
      if (v !== ring.variant) {
        if (ring.variant >= 0) loops[ring.variant].style.display = 'none';
        loops[v].style.display = '';
        ring.variant = v;
      }
      place(loop, 'translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') scale(' + rx.toFixed(1) + ' ' + ry.toFixed(1) + ')');
      return;
    }
    // Off screen with a trail showing: the arrow points at the trail's next stretch, and goes once that
    // stretch is in view (the line on the ground is the way then).
    let a = s;
    if (along) {
      const m = ring.mode === 'arrow' && ring.trail ? RING.edgeIn : RING.edgeOut;
      for (let i = 0; i < T.length; i++) if (i !== T.length >> 1 && look(V, P, T[i].x, T[i].y, T[i].z, m).inView) { ring.trail = false; ringMode(''); return; }
      const q = T[T.length >> 1];
      a = look(V, P, q.x, q.y, q.z, m);
      if (a.inView) { ring.trail = false; ringMode(''); return; }
    }
    ring.trail = along;
    const { ex, ey, ez, depth, sx, sy } = a;
    // the way to turn: toward where it is on screen when it is ahead of you, else by how far round it is
    let dx, dy;
    if (depth > RING.near) { dx = sx - halfW; dy = sy - halfH; }
    else {
      // Behind you: mostly "turn round", the shorter way. Almost straight behind, it keeps the side it
      // last pointed to (no flipping left and right), and it never points more up or down than round.
      // (Scaled so the arrow does not jump as the place passes from just ahead of you to just behind.)
      const flat = Math.hypot(ex, ez) || 1e-6;
      dx = Math.abs(ex) < 0.2 * flat && ring.side ? ring.side * Math.PI : Math.atan2(ex, -ez);
      dy = Math.max(-Math.abs(dx), Math.min(Math.abs(dx), (-Math.PI / 2) * (ey / flat)));
    }
    ring.side = dx < 0 ? -1 : 1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
    const mx = Math.min(RING.marginX, vw * 0.27), mt = Math.min(RING.marginTop, vh * 0.18), mb = Math.min(RING.marginBottom, vh * 0.24);
    const reach = Math.min(Math.abs(dx) > 1e-6 ? (halfW - mx) / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? (halfH - (dy < 0 ? mt : mb)) / Math.abs(dy) : Infinity);
    const bob = still() ? 0 : RING.bob * Math.sin(ring.t * 6.5) * (loud ? 1.6 : 1);
    ringMode('arrow');
    place(arrow, 'translate(' + (halfW + dx * (reach + bob)).toFixed(1) + ' ' + (halfH + dy * (reach + bob)).toFixed(1) + ') rotate(' + ((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1) + ') scale(' + (loud ? RING.arrowLoud : RING.arrow) + ')');
  }

  // ---------------------------------------------------------------- the ring round a thing in the satchel
  function setSatchelRing(key) {
    key = typeof key === 'string' && key ? key : null;
    if (key === shown.satchelRing) return;
    shown.satchelRing = key;
    const screen = game.inventoryScreen;
    if (!screen || typeof screen.highlight !== 'function') return;
    try { screen.highlight(key); } catch (e) { /* the satchel draws its own rings; the story carries on without */ }
  }

  // ---------------------------------------------------------------- per frame
  function hideAll() {
    if (!goal.hidden) setGoal('', false);
    reveal(nudge, false, false); shown.nudge = '';
    reveal(thought, false, false); shown.thought = '';
    book.hidden = true; book.classList.remove('is-in');
    hideSteps(); setTallies(null, false); ringMode(''); setSatchelRing(null); trail.update(1, null, false);
  }

  function update(dt) {
    const st = game.story && game.story.state;
    if (!st || !('chapter' in st)) { hideAll(); return; }
    const mode = game.mode;
    const inGame = st.layer === 'game';
    const visible = inGame && SHOW.has(mode);
    const animate = seen;
    const playing = visible && GOAL_SHOW.has(mode);
    const card = inGame && CARD_OPEN.has(mode);

    // A card opening or closing moves the whole column (above the card, or back under the toasts): what
    // comes and goes with it does so at once, so nothing is seen fading in the wrong place.
    const flip = card !== shown.over;
    if (flip) { shown.over = card; goalBox.classList.toggle('is-over', card); }

    // the goal line and its nudge (the director sets a goal only while a chapter is being played)
    const wantGoal = playing && !card && st.goal ? st.goal : '';
    if (wantGoal !== shown.goal) setGoal(wantGoal, animate && !flip);
    if (wantGoal && st.goalDone && !shown.done) setDoneGoal(animate && !flip);
    const wantNudge = wantGoal && !st.goalDone && st.nudge ? st.nudge : '';
    if (wantNudge !== shown.nudge) {
      shown.nudge = wantNudge;
      if (wantNudge) nudge.textContent = wantNudge;
      reveal(nudge, !!wantNudge, animate && !flip);
    }

    // the step line: under the goal while you play, above the card while the satchel or a chest is open
    const line = st.stepLine && typeof st.stepLine === 'object' && st.stepLine.text ? st.stepLine : null;
    if (playing || card) setStep(line, st, animate);
    else hideSteps();
    moveSteps(dt);

    // the tallies of the fight
    setTallies(playing && !card && Array.isArray(st.tallies) && st.tallies.length ? st.tallies : null, animate);
    moveTallies(dt);

    // the crayon trail on the ground; the ring in the world, or the arrow that points to it (or along the trail)
    const free = inGame && mode === 'play' && !card && !st.thought;
    trail.update(dt, st.trail || null, free);
    const R = st.ring, T = trail.ahead;
    if ((R || T) && free) moveRing(R, T, dt, !!(line && line.pulse));
    else ringMode('');

    setSatchelRing(inGame ? st.satchelRing : null);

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
  return { update, trail, get el() { return book; }, get ending() { return false; } };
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
