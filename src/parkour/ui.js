// What the parkour mode shows on screen, in the game's paper and crayon look (styles/parkour.css): the clock at
// the top centre, the "How to play" panel for the climb, the crayon note at a checkpoint, the paper wipe after
// a fall, and the prize card at the top. The HUD's own hearts, hotbar, dial and controls panel are hidden by
// the body class `is-parkour` (styles/parkour.css), so lane U's hud.js stays as it is.
// Cost: update() touches the DOM only when the shown text changes (the clock's tenths) or a note, the wipe or
// the card is moving.
// Other climbers (ghosts.js): their names float in `ghostLayer` (under the clock), setOthers(n) writes
// "3 others climbing" under the clock, and setFinishers(list) the prize card's "who else made it" list.
// The leaderboard (board.js, board-ui.js): the prize card asks for your name, puts your time on the level's board
// with "Add my time", and shows the board beside the card's words, your row picked out.
import { h, uiRoot, play } from '../ui/hud-dom.js';
import { CRAYON, crayonStroke, svgPath, star, blob, seeded } from '../ui/story-crayon.js';
import { formatTime } from './run.js';
import { othersText, FINISHED, finishLine } from './ghost-model.js';
import { createBoardView } from './board-ui.js';
import { boardName } from './board-model.js';
import { NAME_MAX } from '../ui/story-words.js';
import { levelOf } from './levels.js';

export const WORDS = {
  checkpoint: (n, of) => 'Checkpoint ' + n + ' of ' + of,
  best: t => (t == null ? 'No best yet' : 'Best ' + formatTime(t)),
  made: 'You made it to the top!',
  time: 'Your time',
  bestLabel: 'Best',
  newBest: 'A new best!',
  prize: 'Your prize: wings. Double tap Space to fly.',
  again: 'Climb again',
  fly: 'Fly around',
  wings: 'Wings: double tap Space to fly',
  boardOn: name => 'Fastest on ' + name,
  yourName: 'Your name for the leaderboard',
  add: 'Add my time',
  adding: 'Adding...',
  noName: 'Write a name for the leaderboard.',
  placed: (rank, count) => (rank === 1 ? 'You are the fastest of ' + count + '!' : 'You are #' + rank + ' of ' + count + ' on the leaderboard.'),
  slower: (name, time, rank) => name + "'s best on the leaderboard is still " + formatTime(time) + ' (#' + rank + ').',
  pending: 'The leaderboard is out of reach. Your time is kept here and goes on it as soon as it can.',
  refused: { 'too-fast': 'That is quicker than this climb allows, so it stays off the leaderboard.', other: 'The leaderboard would not take that time.' },
  helped: 'A teleport helped this climb, so it stays off the leaderboard.',
};

// The keys of the climb, for the panel (a row: keys, a small tag, what it does).
export const KEYS = [
  { keys: ['W', 'A', 'S', 'D'], action: 'Walk' },
  { keys: ['W'], tag: 'twice', action: 'Sprint (keep W held)' },
  { keys: ['Space'], action: 'Jump, swim up' },
  { keys: ['Shift'], action: 'Crouch: never walk off an edge' },
  { keys: ['R'], action: 'Back to your checkpoint; again for the one before' },
  { keys: ['Esc'], action: 'Pause' },
];
// One crayon per checkpoint, for its note and its splash.
export const CP_COLOURS = [CRAYON.red, CRAYON.orange, CRAYON.leaf, CRAYON.blue, CRAYON.purple, CRAYON.pink, CRAYON.yellow];

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
// A crayon line as SVG: the main pass and its thinner second pass.
function crayonPaths(pts, { seed = 1, w = 3, colour = 'currentColor', closed = false, amp = 0.7 } = {}) {
  const [a, b] = crayonStroke(pts, { seed, w, closed, amp, step: 2 }).points;
  return [
    svg('path', { d: svgPath(a), fill: 'none', stroke: colour, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    svg('path', { d: svgPath(b), fill: 'none', stroke: colour, 'stroke-width': w * 0.55, 'stroke-linecap': 'round', opacity: 0.6 }),
  ];
}

// A crayon gold star, scribbled in and outlined.
export function goldStar(seed = 7) {
  const s = svg('svg', { viewBox: '0 0 60 60', class: 'pk-star', 'aria-hidden': 'true' });
  const pts = star(30, 31, 26, 11.5);
  s.append(svg('path', { d: svgPath(pts) + 'Z', fill: CRAYON.yellow, opacity: 0.55 }));
  const r = seeded(seed), zig = [];
  for (let y = 9; y < 54; y += 4.2) zig.push([8 + r() * 4, y], [52 - r() * 4, y + 2.1]);
  const clip = svg('clipPath', { id: 'pk-star-clip-' + seed });
  clip.append(svg('path', { d: svgPath(pts) + 'Z' }));
  const g = svg('g', { 'clip-path': 'url(#pk-star-clip-' + seed + ')' });
  g.append(...crayonPaths(zig, { seed: seed + 1, w: 3.4, colour: CRAYON.yellow, amp: 0.4 }));
  s.append(clip, g, ...crayonPaths(pts, { seed: seed + 2, w: 2.6, colour: CRAYON.orange, closed: true, amp: 0.5 }));
  return s;
}

export function createParkourUi(game) {
  const root = h('div.pk-hud', { hidden: true });
  // the clock
  const time = h('div.pk-time', { role: 'timer', 'aria-live': 'off' }, '0:00.0');
  const cpLine = h('span.pk-cp'), bestLine = h('span.pk-best');
  const wingsLine = h('div.pk-wings', { hidden: true }, WORDS.wings);
  const othersLine = h('div.pk-others', { hidden: true });
  const clock = h('div.pk-clock', null, time, h('div.pk-sub', null, cpLine, bestLine), othersLine, wingsLine);
  const ghostLayer = h('div.pk-ghost-names', { 'aria-hidden': 'true' });
  // the panel (lane U's look, our own keys)
  const keyCell = row => h('span.lh-keycell', null, row.keys.map(k => h('kbd.lh-kbd', null, k)), row.tag ? h('small.lh-tag', null, row.tag) : null);
  const panel = h('aside.lh-panel.pk-panel', { 'aria-label': 'How to play' },
    h('h2.lh-panel-title', null, 'How to climb'),
    h('ul.lh-keys', null, [...KEYS, ...(levelOf(game.config.parkour && game.config.parkour.level).hints || [])]
      .map(r => h('li', null, keyCell(r), h('span.lh-act', null, r.action)))));
  // the checkpoint note, its splash and underline
  const note = h('div.pk-note', { hidden: true, 'aria-live': 'polite' });
  // the paper wipe: a sheet wider than the view with torn edges, slid across
  const wipe = h('div.pk-wipe', { hidden: true, 'aria-hidden': 'true' });
  {
    const r = seeded(31), pts = [];
    for (let y = 0; y <= 100; y += 4) pts.push(`${(r() * 3).toFixed(1)}% ${y}%`);
    for (let y = 100; y >= 0; y -= 4) pts.push(`${(97 + r() * 3).toFixed(1)}% ${y}%`);
    wipe.style.clipPath = 'polygon(' + pts.join(',') + ')';
  }
  const fw = h('canvas.pk-fireworks', { 'aria-hidden': 'true' });
  root.append(fw, ghostLayer, clock, note, panel, wipe);
  uiRoot().append(root);
  document.body.classList.add('is-parkour');

  let shownTime = '', shownSub = '', noteLife = 0, wipeT = -1, wipeLen = 0.5;

  function setClock(run) {
    const t = formatTime(run.time);
    if (t !== shownTime) { shownTime = t; time.textContent = t; }
    const sub = run.checkpoint + '|' + run.of + '|' + run.best;
    if (sub !== shownSub) {
      shownSub = sub;
      cpLine.textContent = WORDS.checkpoint(run.checkpoint, run.of);
      bestLine.textContent = WORDS.best(run.best);
    }
    root.dataset.state = run.state;
  }

  // "Checkpoint 3 of 7" in crayon, on a splash of its colour, underlined as it appears.
  function showNote(n, of, life) {
    const colour = CP_COLOURS[(n - 1) % CP_COLOURS.length];
    const art = svg('svg', { viewBox: '0 0 360 90', class: 'pk-note-art', 'aria-hidden': 'true' });
    const r = seeded(100 + n);
    art.append(svg('path', { d: svgPath(blob(180, 44, 150, 34, 0.18, r)) + 'Z', fill: colour, opacity: 0.22 }));
    for (let k = 0; k < 7; k++) {
      const a = r() * Math.PI * 2, d = 140 + r() * 34;
      art.append(svg('circle', { cx: (180 + Math.cos(a) * d).toFixed(1), cy: (44 + Math.sin(a) * d * 0.32).toFixed(1), r: (2 + r() * 4).toFixed(1), fill: colour, opacity: 0.5 }));
    }
    const line = crayonPaths([[64, 72], [140, 75], [220, 71], [298, 74]], { seed: 200 + n, w: 4.2, colour });
    line.forEach(p => p.classList.add('pk-underline'));
    art.append(...line);
    note.replaceChildren(art, h('span.pk-note-text', null, WORDS.checkpoint(n, of)));
    note.hidden = false;
    note.classList.remove('is-in'); void note.offsetWidth; note.classList.add('is-in');
    noteLife = life;
  }

  function startWipe(len) { wipeT = 0; wipeLen = len; wipe.hidden = false; wipe.style.transform = 'translateX(-130%)'; }

  // The prize card, on its own overlay in the menus' look. buttons: {again, fly} callbacks.
  let card = null, finishers = [], finishedBox = null;
  // Who else reached the top while you were here, with their times when they sent them.
  function finishedList() {
    if (!finishers.length) return null;
    const MAX = 5, rows = finishers.slice(0, MAX).map(f =>
      h('li.pk-finished-row', null, h('span.pk-finished-name', null, f.name), h('span.pk-finished-time', null, finishLine(f))));
    if (finishers.length > MAX) rows.push(h('li.pk-finished-row.pk-finished-more', null, FINISHED.more(finishers.length - MAX)));
    return [h('h3.pk-finished-title', null, FINISHED.heading), h('ul.pk-finished-list', null, rows)];
  }
  function setFinishers(list) {
    finishers = Array.isArray(list) ? list : [];
    if (!finishedBox) return;
    const kids = finishedList();
    finishedBox.hidden = !kids;
    finishedBox.replaceChildren(...(kids || []));
  }
  function setOthers(n) {
    const text = othersText(n);
    othersLine.hidden = !text;
    othersLine.textContent = text;
  }
  // on: { again, fly, board } - board (parkour.js): { level, name, open, seen(name), view(name), submit(name) }
  function showPrize({ time: t, best, newBest }, on) {
    hidePrize();
    const again = h('button.lh-go', { type: 'button', onclick: e => { e.stopPropagation(); play(game, 'ui:click'); on.again(); } }, WORDS.again);
    const fly = h('button.lh-ghost.lh-ghost--wide.pk-fly', { type: 'button', onclick: e => { e.stopPropagation(); play(game, 'ui:click'); on.fly(); } }, WORDS.fly);
    const bestCell = h('div.pk-stat.pk-stat--best', null, h('span.pk-stat-label', null, WORDS.bestLabel), h('strong.pk-stat-val', null, formatTime(best)),
      newBest ? h('span.pk-new', null, goldStar(), h('span', null, WORDS.newBest)) : null);
    const b = on.board || null;
    const entry = b ? boardEntry(b) : null;
    card = h('section.lh-menu.pk-prize', { role: 'dialog', 'aria-modal': 'true', 'aria-label': WORDS.made, dataset: { kind: 'prize' } },
      h('div.lh-card.pk-card' + (entry ? '.pk-card--board' : ''), null,
        h('div.pk-card-main', null,
          h('h2.lh-heading.pk-made', null, WORDS.made),
          h('div.pk-stats', null,
            h('div.pk-stat', null, h('span.pk-stat-label', null, WORDS.time), h('strong.pk-stat-val', null, formatTime(t))),
            bestCell),
          entry ? entry.form : null,
          finishedBox = h('div.pk-finished'),
          h('p.lh-lede.pk-prize-line', null, WORDS.prize),
          h('div.lh-btns.pk-btns', null, again, fly)),
        entry ? entry.view.el : null));
    setFinishers(finishers);
    card.addEventListener('mousedown', e => e.stopPropagation());
    uiRoot().append(card);
    if (entry) entry.start();
    // the name field takes the keys straight away (the card comes up after the fireworks, so W is long let go):
    // a finish is a name and Enter, or just Enter with the name from last time. Tab reaches the buttons.
    if (entry && entry.field) requestAnimationFrame(() => { if (entry.field.isConnected && !entry.field.disabled) { entry.field.focus({ preventScroll: true }); entry.field.select(); } });
    return card;
  }

  // The name field, "Add my time", what came of it, and the level's board beside them.
  function boardEntry(b) {
    const view = createBoardView({ title: WORDS.boardOn(b.level.name) });
    const msg = h('p.pk-entry-msg', { role: 'status', 'aria-live': 'polite' });
    let you = b.name || null, form, field = null;
    if (!b.open) {
      form = h('div.pk-entry.is-done', null, h('p.pk-entry-msg', null, WORDS.helped));
    } else {
      field = h('input.lh-input.pk-entry-name', {
        type: 'text', name: 'name', maxlength: String(NAME_MAX), placeholder: 'Sam', autocomplete: 'nickname', spellcheck: 'false',
        'aria-label': WORDS.yourName,
      });
      field.value = b.name || '';
      const add = h('button.pk-add', { type: 'submit' }, WORDS.add);
      form = h('form.pk-entry', { novalidate: true, autocomplete: 'off' },
        h('label.pk-entry-label', null, h('span.lh-label-text', null, WORDS.yourName)),
        h('div.pk-entry-row', null, field, add),
        msg);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        e.stopPropagation();
        const name = boardName(field.value);
        field.classList.toggle('is-wrong', !name);
        if (!name) { msg.textContent = WORDS.noName; field.focus({ preventScroll: true }); return; }
        play(game, 'ui:click');
        field.disabled = add.disabled = true;
        add.textContent = WORDS.adding;
        you = name;
        let r = null;
        try { r = await b.submit(name); } catch (err) { r = { ok: false, error: 'other' }; }
        if (!form.isConnected) return;
        if (r && r.ok) {
          const me = r.you || { rank: 0, time: 0 };
          msg.textContent = r.kept ? WORDS.placed(me.rank, r.count) : WORDS.slower(me.name || name, me.time, me.rank);
          form.classList.add('is-done');
          form.querySelector('.pk-entry-row').remove();
          if (r.kept) play(game, 'unlock');
          view.show({ ...r, source: 'server' }, { you: name });
        } else if (r && r.pending) {
          msg.textContent = WORDS.pending;
          form.classList.add('is-done');
          form.querySelector('.pk-entry-row').remove();
        } else {
          msg.textContent = WORDS.refused[r && r.error] || WORDS.refused.other;
          field.disabled = add.disabled = false;
          add.textContent = WORDS.add;
        }
      });
    }
    function start() {
      const seen = b.seen(you);
      if (seen) view.show(seen, { you });
      view.loading();
      Promise.resolve(b.view(you)).then(v => { if (view.el.isConnected && v && !form.classList.contains('is-done')) view.show(v, { you }); }).catch(() => {});
    }
    return { form, view, start, field };
  }
  function hidePrize() { if (card) { card.remove(); card = null; finishedBox = null; } }

  function update(dt, run, mode) {
    const shown = mode !== 'title' && mode !== 'boot';
    if (root.hidden === shown) root.hidden = !shown;
    root.dataset.mode = mode;
    setClock(run);
    if (noteLife > 0) { noteLife -= dt; if (noteLife <= 0) note.hidden = true; }
    // the wipe: in over the first 45%, held, out over the last 45%
    if (wipeT >= 0) {
      wipeT += dt;
      const k = wipeT / wipeLen, ease = x => x * x * (3 - 2 * x);
      const x = k < 0.45 ? -130 + 130 * ease(k / 0.45) : k < 0.55 ? 0 : 130 * ease(Math.min(1, (k - 0.55) / 0.45));
      wipe.style.transform = 'translateX(' + x.toFixed(1) + '%)';
      if (k >= 1) { wipeT = -1; wipe.hidden = true; }
    }
  }

  return {
    root, fireworksCanvas: fw, ghostLayer, setOthers, setFinishers, update, showNote, startWipe, showPrize, hidePrize,
    setWings(on) { wingsLine.hidden = !on; },
    get noteText() { return note.hidden ? '' : note.textContent; },
    get wiping() { return wipeT >= 0; },
    get prizeCard() { return card; },
    get boardText() { const el = card && card.querySelector('.pk-board'); return el ? el.textContent : ''; },
    get othersText() { return othersLine.hidden ? '' : othersLine.textContent; },
  };
}
