// The new chores, set A (phase 5, lane chores-a): stamp, calendar, policy, timesheet.
// Each is a task factory exactly like desktop-tasks.js's: (ctx) -> { el, update?(dt), key?(e), cancel?(), destroy?() },
// where ctx is { round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }.
// desktop-tasks.js makeTask() finds them here by name. The words are chores-a-words.js's, the looks
// styles/office-chores-a.css's (every class dk-a-, sizes there too).
//
// Every one is mouse only (W, A, S, D and Space stand you up at the desk), checks ctx.inputOK() before any
// input, clicks with 'office:click', and calls ctx.done(message) exactly once. Each takes 10 to 20 seconds
// and nothing in it can go wrong for long; ctx.round changes the details, never the length.
import { h } from '../ui/hud-dom.js';
import { osWindow, statusLine } from './desktop-kit.js';
import * as A from './chores-a-words.js';

export { TODO_A, CHORES_A_NAMES } from './chores-a-words.js';

// A number between a and b, for the little differences each stamp and each invoice on the pile gets.
const between = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- stamp: 8 invoices, APPROVED
// A stack of invoices on the left, the Approved tray on the right. Click the invoice on top: the stamp lands
// at a slightly different angle each time, the invoice slides onto the pile. A stamped invoice stops taking
// the pointer at once, so the next click is already on the next invoice: no waiting for anything to settle.
function makeStamp(ctx) {
  const { el, body } = osWindow('dk-a-stamp', A.STAMP_TITLE);
  const count = h('strong.dk-a-count');
  const pileCount = h('span.dk-a-tray-count');
  const desk = h('div.dk-a-desk');
  const tray = h('div.dk-a-tray', null, h('span.dk-a-tray-name', null, A.STAMP_PILE), pileCount);
  const status = statusLine();
  desk.append(tray);
  body.append(h('div.dk-tools', null, count, h('span.dk-hint', null, A.STAMP_HINT)), desk, status.el);

  const invoices = A.stampRound(ctx.round);
  let stamped = 0, finished = false;
  const setCount = () => { count.textContent = A.stampCount(stamped); pileCount.textContent = A.stampPile(stamped); };
  // the stack: the first invoice on top, each one under it a little lower and to the right
  const cards = invoices.map((inv, i) => {
    const card = h('div.dk-a-inv', { dataset: { n: inv.number } },
      h('div.dk-a-inv-head', null, h('b', null, A.STAMP_INVOICE), h('span', null, inv.number)),
      h('div.dk-a-inv-from', null, inv.supplier),
      h('div.dk-a-inv-item', null, inv.item),
      h('dl.dk-a-inv-rows', null, h('dt', null, 'Amount'), h('dd.dk-a-inv-amount', null, inv.amount), h('dt', null, A.STAMP_DUE), h('dd', null, inv.due)),
      h('i.dk-a-inv-lines', { 'aria-hidden': 'true' }));
    card.style.setProperty('--x', (i * 1.6).toFixed(1) + 'px');
    card.style.setProperty('--y', (i * 1.9).toFixed(1) + 'px');
    card.style.setProperty('--rot', ((i % 3) - 1) * 0.6 + 'deg');
    card.style.zIndex = String(50 - i);
    card.addEventListener('click', () => stamp(card));
    desk.append(card);
    return card;
  });
  setCount();

  function stamp(card) {
    if (!ctx.inputOK() || finished || card !== cards[stamped]) return;
    ctx.play('office:click');
    const n = stamped++;
    // the stamp: a different angle and a little off centre every time, pressed in with a thud
    const mark = h('span.dk-a-mark', null, A.STAMP_WORD);
    // never quite level: 3 to 13 degrees, more often anticlockwise, as a hand brings a stamp down
    mark.style.setProperty('--a', ((Math.random() < 0.7 ? -1 : 1) * between(3, 13)).toFixed(1) + 'deg');
    mark.style.setProperty('--mx', between(-10, 10).toFixed(0) + 'px');
    mark.style.setProperty('--my', between(-12, 14).toFixed(0) + 'px');
    card.append(mark);
    card.classList.add('is-stamped');
    // then onto the pile, a little askew, on top of the ones before it
    setTimeout(() => {
      card.classList.add('is-filed');
      card.style.zIndex = String(100 + n);
      card.style.setProperty('--x', (PILE_X + between(-5, 5)).toFixed(1) + 'px');
      card.style.setProperty('--y', (PILE_Y + between(-4, 4) - n * 0.8).toFixed(1) + 'px');
      card.style.setProperty('--rot', between(-4, 4).toFixed(1) + 'deg');
      tray.classList.remove('is-bump'); void tray.offsetWidth; tray.classList.add('is-bump');
    }, 190);
    setCount();
    status.say(A.stampSaid(invoices[n].number));
    if (stamped >= cards.length) { finished = true; status.say(A.STAMP_DONE, { keep: true }); ctx.done(A.STAMP_DONE); }
  }
  return {
    el,
    get stamped() { return stamped; },
    get top() { return cards[stamped] || null; },
    destroy() { status.stop(); },
  };
}
// Where the pile is, from the stack (styles/office-chores-a.css: the tray's left minus the stack's left).
const PILE_X = 255, PILE_Y = 0;

// ---------------------------------------------------------------- placeholders until each chore lands
function placeholder(ctx, name) {
  const { el, body } = osWindow('dk-chore-stub', A.TODO_A[name]);
  const btn = h('button.dk-btn', { type: 'button' }, 'Done');
  btn.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); ctx.done('Done.'); });
  body.append(h('p', null, A.TODO_A[name] + '.'), btn);
  return { el };
}

export const CHORES_A = {
  stamp: makeStamp,
  calendar: ctx => placeholder(ctx, 'calendar'),
  policy: ctx => placeholder(ctx, 'policy'),
  timesheet: ctx => placeholder(ctx, 'timesheet'),
};
