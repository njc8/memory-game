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
import { osWindow, statusLine, shake } from './desktop-kit.js';
import { CHECK_SVG } from './desktop-art.js';
import { trackPress } from '../ui/press.js';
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

// ---------------------------------------------------------------- policy: scroll to the end, tick, accept
// A long policy in a pane: 25 short clauses. The wheel scrolls it (the browser's own scrolling), and so does
// the grey scrollbar beside it: drag the thumb, or click the track to page. The tick box refuses until the
// end has been reached; once ticked, Accept finishes it. "Read n%" counts up as you go.
function makePolicy(ctx) {
  const { el, body } = osWindow('dk-a-policy', A.POLICY_TITLE);
  const p = A.policyRound(ctx.round);
  const read = h('span.dk-a-read');
  const doc = h('div.dk-a-doc', null,
    h('h2.dk-a-doc-title', null, p.title),
    h('p.dk-a-doc-version', null, p.version),
    h('ol.dk-a-clauses', null, ...p.clauses.map(c => h('li', null, c))),
    h('p.dk-a-doc-end', null, 'End of policy.'));
  const thumb = h('i.dk-a-thumb');
  const track = h('div.dk-a-track', { 'aria-hidden': 'true' }, thumb);
  const box = h('i.dk-a-box', { 'aria-hidden': 'true' });
  const tick = h('button.dk-a-tick.is-off', { type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-disabled': 'true' }, box, h('span', null, A.POLICY_TICK));
  const accept = h('button.dk-btn.dk-a-policy-accept.is-off', { type: 'button', 'aria-disabled': 'true' }, A.POLICY_ACCEPT);
  const foot = h('div.dk-a-policy-foot', null, tick, accept);
  const status = statusLine();
  body.append(h('div.dk-tools', null, h('strong.dk-a-policy-name', null, p.code), h('span.dk-hint', null, p.name), read),
    h('div.dk-a-doc-wrap', null, doc, track), foot, status.el);
  status.say(A.POLICY_HINT, { keep: true });

  let reached = false, ticked = false, finished = false, drag = null, shownPct = -1;
  const max = () => Math.max(1, doc.scrollHeight - doc.clientHeight);
  // the thumb's size and place, and the percentage read, from where the pane is scrolled to
  function draw() {
    const th = track.clientHeight, sh = Math.max(1, doc.scrollHeight);
    const hgt = Math.max(30, Math.round(th * doc.clientHeight / sh));
    const k = Math.min(1, doc.scrollTop / max());
    thumb.style.height = hgt + 'px';
    thumb.style.transform = 'translateY(' + Math.round(k * (th - hgt)) + 'px)';
    const pct = Math.round(k * 100);
    if (pct !== shownPct) { shownPct = pct; read.textContent = A.policyRead(pct); }
    if (!reached && doc.scrollTop >= max() - 3) {
      reached = true;
      tick.classList.remove('is-off'); tick.setAttribute('aria-disabled', 'false');
      status.say(A.POLICY_END, { keep: true });
    }
  }
  doc.addEventListener('scroll', draw, { passive: true });
  // the first layout: the pane has its size only once the window is on the page
  requestAnimationFrame(() => requestAnimationFrame(draw));

  // drag the thumb: the pane follows the pointer, a pixel of track being a page's worth of pixels of text
  thumb.addEventListener('pointerdown', e => {
    if (drag || !ctx.inputOK() || e.button !== 0) return;
    e.preventDefault();
    ctx.play('office:click');
    const y0 = ctx.toLocal(e.clientX, e.clientY).y, from = doc.scrollTop;
    const scale = max() / Math.max(1, track.clientHeight - thumb.offsetHeight);
    thumb.classList.add('is-held');
    drag = trackPress(thumb, e, {
      move: ev => { if (ctx.inputOK()) doc.scrollTop = from + (ctx.toLocal(ev.clientX, ev.clientY).y - y0) * scale; },
      end: () => { drag = null; thumb.classList.remove('is-held'); },
    });
  });
  // click the track above or below the thumb: a page up or down
  track.addEventListener('pointerdown', e => {
    if (e.target !== track || drag || !ctx.inputOK() || e.button !== 0) return;
    ctx.play('office:click');
    const r = thumb.getBoundingClientRect();
    doc.scrollBy({ top: (e.clientY < r.top ? -1 : 1) * doc.clientHeight * 0.9, behavior: 'smooth' });
  });
  tick.addEventListener('click', () => {
    if (!ctx.inputOK() || finished) return;
    ctx.play('office:click');
    if (!reached) { status.say(A.POLICY_TICK_NO, { kind: 'no' }); shake(tick); setTimeout(() => { if (!reached) status.say(A.POLICY_HINT, { keep: true }); }, 2400); return; }
    ticked = !ticked;
    tick.setAttribute('aria-checked', String(ticked));
    box.innerHTML = ticked ? CHECK_SVG : '';
    accept.classList.toggle('is-off', !ticked); accept.classList.toggle('is-main', ticked);
    accept.setAttribute('aria-disabled', String(!ticked));
  });
  accept.addEventListener('click', () => {
    if (!ctx.inputOK() || finished) return;
    ctx.play('office:click');
    if (!ticked) { status.say(reached ? A.POLICY_ACCEPT_NO : A.POLICY_TICK_NO, { kind: 'no' }); shake(accept); return; }
    finished = true;
    tick.classList.add('is-done');
    status.say(A.POLICY_DONE, { keep: true });
    ctx.done(A.POLICY_DONE);
  });
  return {
    el, doc, thumb, track, tick, accept,
    get reached() { return reached; },
    get ticked() { return ticked; },
    cancel() { if (drag) drag.cancel(); },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- timesheet: ten cells of 4.0
// Monday to Friday, two rows. Click an empty cell and it is 4.0 hours; each day, each row and the week add up
// as you go, the week's total ticking up to 40.0. Submit waits for 40.0 and then sends it for approval.
function makeTimesheet(ctx) {
  const { el, body } = osWindow('dk-a-ts', A.TS_TITLE);
  const data = A.timesheetRound(ctx.round);
  const grid = h('div.dk-a-ts-grid', { role: 'grid', 'aria-label': A.TS_TITLE });
  const submit = h('button.dk-btn.dk-a-ts-submit.is-off', { type: 'button', 'aria-disabled': 'true' }, A.TS_SUBMIT);
  const status = statusLine();
  body.append(h('div.dk-tools', null, h('strong.dk-a-ts-week', null, data.week), h('span.dk-hint', null, A.TS_HINT)),
    grid, h('div.dk-a-ts-foot', null, h('span.dk-a-ts-need', null, A.tsRequired()), submit), status.el);

  const head = (text, cls = '') => h('span.dk-a-ts-h' + cls, null, text);
  grid.append(head(A.TS_CODE, '.is-code'), ...data.days.map(d => head(d)), head(A.TS_TOTAL, '.is-total'));
  const filled = A.TS_ROWS.map(() => data.days.map(() => false));
  const rowTotals = [], dayTotals = [], cells = [];
  A.TS_ROWS.forEach(([code, what], r) => {
    grid.append(h('span.dk-a-ts-code', null, h('b', null, code), h('span', null, what)));
    data.days.forEach((d, c) => {
      const cell = h('button.dk-a-ts-cell', { type: 'button', 'aria-label': code + ', ' + d }, '');
      cell.addEventListener('click', () => fill(r, c, cell));
      grid.append(cell);
      cells.push(cell);
    });
    const tot = h('span.dk-a-ts-sum', null, A.hours(0));
    rowTotals.push(tot);
    grid.append(tot);
  });
  grid.append(h('span.dk-a-ts-code.is-total', null, h('b', null, A.TS_TOTAL)));
  data.days.forEach(() => { const t = h('span.dk-a-ts-sum.is-day', null, A.hours(0)); dayTotals.push(t); grid.append(t); });
  const grand = h('strong.dk-a-ts-grand', null, A.hours(0));
  grid.append(grand);

  let total = 0, shown = 0, finished = false;
  const bump = n => { n.classList.remove('is-bump'); void n.offsetWidth; n.classList.add('is-bump'); };
  function fill(r, c, cell) {
    if (!ctx.inputOK() || finished || filled[r][c]) return;
    ctx.play('office:click');
    filled[r][c] = true;
    cell.textContent = A.hours(A.TS_HOURS);
    cell.classList.add('is-filled');
    total += A.TS_HOURS;
    rowTotals[r].textContent = A.hours(filled[r].filter(Boolean).length * A.TS_HOURS); bump(rowTotals[r]);
    dayTotals[c].textContent = A.hours(filled.reduce((n, row) => n + (row[c] ? A.TS_HOURS : 0), 0)); bump(dayTotals[c]);
    if (total >= A.TS_NEED) {
      grid.classList.add('is-full');
      submit.classList.remove('is-off'); submit.classList.add('is-main'); submit.setAttribute('aria-disabled', 'false');
    }
  }
  submit.addEventListener('click', () => {
    if (!ctx.inputOK() || finished) return;
    ctx.play('office:click');
    if (total < A.TS_NEED) { status.say(A.TS_SUBMIT_NO, { kind: 'no' }); shake(submit); return; }
    finished = true;
    grid.classList.add('is-sent');
    status.say(A.TS_DONE, { keep: true });
    ctx.done(A.TS_DONE);
  });
  return {
    el, cells, submit,
    // the week's total ticks up to what has been filled in, 16 hours a second
    update(dt) {
      if (shown === total) return;
      shown = Math.min(total, shown + dt * 16);
      grand.textContent = A.hours(Math.floor(shown * 10) / 10);
    },
    get total() { return total; },
    get shown() { return grand.textContent; },
    destroy() { status.stop(); },
  };
}

export const CHORES_A = {
  stamp: makeStamp,
  calendar: makeCalendar,
  policy: makePolicy,
  timesheet: makeTimesheet,
};
