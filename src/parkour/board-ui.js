// The leaderboard as the cards show it (the parkour page's first card in src/ui/menus.js, and the prize card in
// ui.js), in the game's paper and crayon look (styles/parkour.css .pk-board): "Fastest climbers", then up to ten
// rows of rank, name and time, your own row picked out (and shown under the ten, after a gap, when you are
// further down), and a quiet line for how it stands: fetching, waking the server, nobody yet, out of reach.
//
// createBoardView({ title }) -> { el, loading(), show(view, { you }) }
//   view   what src/parkour/board.js gives (entries, count, you, source)
//   you    your name: your row is picked out even when the board does not know it is you
import { h } from '../ui/hud-dom.js';
import { CRAYON } from '../ui/story-crayon.js';
import { formatTime } from './run.js';
import { sameName } from './board-model.js';

export const BOARD_WORDS = {
  heading: 'Fastest climbers',
  loading: 'Fetching the times...',
  waking: 'Waking the leaderboard: it sleeps while nobody plays, and takes up to a minute.',
  empty: 'No times yet. Be the first!',
  away: 'The leaderboard is out of reach right now.',
  seen: 'The leaderboard is out of reach: these are the times this browser saw last.',
  count: n => (n === 1 ? 'One climber so far' : n + ' climbers so far'),
};
const WAKING_AFTER = 2500;      // ms of fetching before the line says the server is waking
// a crayon dot for the first three places (colour carried by a dot, never an edge)
const MEDALS = [CRAYON.yellow, CRAYON.stone, CRAYON.orange];

export function createBoardView({ title = BOARD_WORDS.heading } = {}) {
  const list = h('ol.pk-board-list');
  const line = h('p.pk-board-line', { 'aria-live': 'polite' });
  const el = h('section.pk-board', { 'aria-label': title }, h('h3.pk-board-title', null, title), list, line);
  let wakeTimer = 0;

  const row = (e, you) => h('li.pk-board-row' + (you ? '.is-you' : ''), null,
    h('span.pk-board-rank', null, e.rank <= 3 ? h('i.pk-board-medal', { style: 'background:' + MEDALS[e.rank - 1], 'aria-hidden': 'true' }) : null, String(e.rank)),
    h('span.pk-board-name', null, e.name),
    h('span.pk-board-time', null, formatTime(e.time)));

  function say(text) { line.textContent = text; line.hidden = !text; }

  function loading() {
    clearTimeout(wakeTimer);
    el.dataset.state = 'loading';
    if (!list.children.length) say(BOARD_WORDS.loading);
    wakeTimer = setTimeout(() => { if (el.dataset.state === 'loading') say(BOARD_WORDS.waking); }, WAKING_AFTER);
  }

  function show(view, { you = null } = {}) {
    clearTimeout(wakeTimer);
    const entries = (view && view.entries) || [];
    const mine = e => !!you && sameName(e.name, you);
    const kids = entries.map(e => row(e, mine(e)));
    const me = view && view.you;
    if (me && !entries.some(mine) && me.rank > entries.length) {
      kids.push(h('li.pk-board-row.pk-board-gap', { 'aria-hidden': 'true' }, h('span.pk-board-rank'), h('span.pk-board-name', null, '...'), h('span.pk-board-time')));
      kids.push(row(me, true));
    }
    list.replaceChildren(...kids);
    list.hidden = !kids.length;
    const source = view ? view.source : 'seen';
    el.dataset.state = source === 'seen' ? 'away' : 'ok';
    if (source === 'seen') say(entries.length ? BOARD_WORDS.seen : BOARD_WORDS.away);
    else if (!entries.length) say(BOARD_WORDS.empty);
    else say(view.count > entries.length ? BOARD_WORDS.count(view.count) : '');
  }

  list.hidden = true;
  say('');
  return { el, loading, show, get text() { return el.textContent; } };
}
