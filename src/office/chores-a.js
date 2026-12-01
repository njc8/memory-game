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

// ---------------------------------------------------------------- calendar: accept 6 invitations
// The invitations down the left, the week on the right (Monday to Friday, 9:00 to 17:00), already a third
// grey with what was accepted long ago. Each invitation waits on the week as a dashed outline; Accept fills
// it in grey. Pointing at an invitation shows where it goes. Weekly weekly overlaps Sync: whichever of the two
// is accepted second says so, in its row, and is accepted all the same.
function makeCalendar(ctx) {
  const { el, body } = osWindow('dk-a-cal', A.CAL_TITLE);
  const data = A.calendarRound(ctx.round);
  const head = h('strong.dk-a-cal-head');
  const list = h('ol.dk-a-invites');
  const week = h('div.dk-a-week', { 'aria-hidden': 'true' });
  const status = statusLine();
  body.append(h('div.dk-tools', null, head, h('span.dk-hint', null, data.week)), h('div.dk-a-cal-main', null, list, week), status.el);

  // the week: day names along the top, the hours down the side, the meetings on it
  data.days.forEach((d, i) => week.append(h('span.dk-a-day', { style: '--d:' + i }, d)));
  for (let hr = A.CAL_FROM; hr < A.CAL_TO; hr++) week.append(h('span.dk-a-hour', { style: '--f:' + (hr - A.CAL_FROM) }, String(hr)));
  const block = (m, cls) => {
    const b = h('div.dk-a-block' + cls, { style: '--d:' + m.day + ';--f:' + (m.from - A.CAL_FROM) + ';--t:' + (m.to - A.CAL_FROM) }, h('span', null, m.title));
    if (m.to - m.from <= 0.5) b.classList.add('is-short');
    week.append(b);
    return b;
  };
  for (const m of data.booked) block(m, '.is-booked');

  let left = data.invites.length, finished = false;
  const accepted = [];
  const setHead = () => { head.textContent = A.calHead(left); };
  const rows = data.invites.map(m => {
    const b = block(m, '.is-invite');
    // the second of two meetings at the same time is drawn beside the first, over its right part
    if (data.invites.some(o => o !== m && A.overlaps(o, m) && data.invites.indexOf(o) < data.invites.indexOf(m))) b.classList.add('is-over');
    const btn = h('button.dk-btn.dk-a-accept', { type: 'button' }, A.CAL_ACCEPT);
    const note = h('span.dk-a-invite-note', null, m.organiser);
    const row = h('li.dk-a-invite', null,
      h('div.dk-a-invite-words', null, h('strong', null, m.title), h('span', null, m.when), note), btn);
    row.addEventListener('pointerenter', () => b.classList.add('is-hot'));
    row.addEventListener('pointerleave', () => b.classList.remove('is-hot'));
    btn.addEventListener('click', () => {
      if (!ctx.inputOK() || finished || row.classList.contains('is-accepted')) return;
      ctx.play('office:click');
      const clash = [...data.booked, ...accepted].find(o => A.overlaps(o, m));
      accepted.push(m);
      left--; setHead();
      row.classList.add('is-accepted');
      // the button goes, and the row's last line says what happened, across the whole row
      btn.remove();
      b.classList.remove('is-hot');
      b.classList.add('is-accepted');
      if (clash) { note.textContent = A.calConflict(clash.title); row.classList.add('is-clash'); status.say(A.calConflict(clash.title)); }
      else { note.textContent = A.CAL_ACCEPTED; status.say(A.calAccepted(m.title, m.when)); }
      if (left <= 0) { finished = true; status.say(A.CAL_DONE, { keep: true }); ctx.done(A.CAL_DONE); }
    });
    list.append(row);
    return row;
  });
  setHead();
  return {
    el,
    get left() { return left; },
    get buttons() { return rows.map(r => r.querySelector('.dk-a-accept')).filter(Boolean); },
    destroy() { status.stop(); },
  };
}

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
  calendar: makeCalendar,
  policy: ctx => placeholder(ctx, 'policy'),
  timesheet: ctx => placeholder(ctx, 'timesheet'),
};
