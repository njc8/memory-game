// Lane chores-a proof: the four chores of set A (stamp, calendar, policy, timesheet) done in the office with
// real (trusted) mouse input, for
//   node tests/smoke.mjs --lane chores-a5 --port 8142 --out /private/tmp/claude-501/gallery-chores-a5/<run> --eval tests/chores-a.eval.js
// Story mode (the default). The opening is skipped, the director frozen once the desktop is open (so no
// arrival interrupts), and each chore is lined up with game.desktop.nextTask(name). Every click is a real
// press at the centre of the element's client rect (the page is CSS-transformed onto the monitor; client
// rects account for that). Each chore must emit desktop:task {name, done: true} exactly once, even when
// clicked on after it is finished. It counts the clicks a chore needs and estimates how long a first-time
// player takes (the model is below; it must be 10 to 20 s). Screenshots half done and done.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const until = async (fn, ms = 8000) => { const t0 = performance.now(); for (;;) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (performance.now() - t0 > ms) return null; await sleep(40); } };
const S = game.story, D = game.desktop, W = game.walker;
const input = window.__input;
if (!S || !S.debug || !D || D.isStub || !input) { check('story, desktop and trusted input are loaded', false, { story: !!S, desktop: !!D, input: !!input }); return log; }

// ---------------------------------------------------------------- into the office, the director frozen
await until(() => S.state && (S.state.step === 'opening' || S.state.step === 'office'), 20000);
if (S.state.step === 'opening') { await sleep(400); S.debug.skip(); }
await until(() => S.state.step === 'office' && D.isOpen && !(W && W.locked) && !(game.cinema && game.cinema.active), 20000);
const keep = S.update;
S.update = () => {};
await sleep(1500);
check('seated at the open desktop in the office', D.isOpen && game.layer === 'office' && (!W || W.posture === 'seated') && !!D.rect, { open: D.isOpen, layer: game.layer, posture: W && W.posture, rect: !!D.rect });

const screenEl = D.debug.screen;
const tasks = [];
game.bus.on('desktop:task', e => tasks.push({ name: e.name, done: e.done, message: e.message, t: performance.now() }));
const doneOf = name => tasks.filter(e => e.name === name && e.done === true);

// ---------------------------------------------------------------- real input
let pointer = { x: 640, y: 400 }, clicks = 0, moves = [];
const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
// Is the element (or something inside it) what a press at its centre would hit?
const hits = el => { const c = centre(el); const at = document.elementFromPoint(c.x, c.y); return !!at && (at === el || el.contains(at)); };
async function click(el, label = '') {
  const c = centre(el);
  if (!hits(el)) check('the click on ' + (label || el.className) + ' reaches it', false, { at: c, hit: (document.elementFromPoint(c.x, c.y) || {}).className });
  moves.push(Math.hypot(c.x - pointer.x, c.y - pointer.y));
  await input('move', c.x, c.y, 3);
  await input('down');
  await sleep(35);
  await input('up');
  pointer = c; clicks++;
  await sleep(90);
}
// A drag with the button held from one point to another (screen pixels).
async function drag(from, to, steps = 12) {
  moves.push(Math.hypot(from.x - pointer.x, from.y - pointer.y));
  await input('move', from.x, from.y, 3);
  await input('down');
  for (let i = 1; i <= steps; i++) { await input('move', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await sleep(16); }
  await input('up');
  pointer = to; clicks++;
  await sleep(120);
}

// How long a first-time player takes. Looking the window over first; then each click costs more when the
// pointer has to travel to a new place than when it stays put (Fitts, roughly); plus whatever each chore
// asks you to read or wait for (given per chore). Seconds.
const LOOK = 2.5;
const clickCost = d => (d < 40 ? 0.45 : d < 150 ? 0.8 : 1.05);
const estimate = extra => +(LOOK + moves.reduce((s, d) => s + clickCost(d), 0) + extra).toFixed(1);

const results = {};
async function chore(name, run) {
  D.nextTask(name);
  await sleep(700);
  const t = D.debug.current;
  if (!t || t.name !== name) { check(name + ' opens', false, { current: t && t.name }); return; }
  if (t.el.classList.contains('dk-chore-stub')) { results[name] = 'placeholder'; return; }
  clicks = 0; moves = []; pointer = { ...pointer };
  const before = doneOf(name).length, t0 = performance.now();
  let extra = 0;
  try { extra = await run(t, t.el) || 0; } catch (e) { check(name + ' ran', false, String(e && e.stack || e)); }
  await sleep(500);
  const done = doneOf(name).slice(before);
  const est = estimate(extra);
  results[name] = { clicks, firstTimerSeconds: est, botSeconds: +((performance.now() - t0) / 1000).toFixed(1), message: done[0] && done[0].message };
  check(name + ': desktop:task {done: true} emitted exactly once', done.length === 1, { done: done.length, message: done[0] && done[0].message });
  check(name + ': a first-time player takes 10 to 20 s', est >= 10 && est <= 20, { clicks, est });
  // clicking about after it is done changes nothing
  for (const b of t.el.querySelectorAll('button, .dk-a-inv')) { try { b.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (e) { /* svg */ } }
  await sleep(100);
  check(name + ': clicks after it is done do not finish it again', doneOf(name).length - before === 1, { done: doneOf(name).length - before });
  await shot('a-' + name + '-2-done');
  await sleep(1600);
}

// ---------------------------------------------------------------- stamp
await chore('stamp', async (t, el) => {
  const stamped = () => t.stamped;
  for (let i = 0; i < 8; i++) {
    const top = t.top;
    if (!top) break;
    await click(top, 'invoice ' + (i + 1));
    if (i === 3) { await sleep(500); await shot('a-stamp-1-half'); }
  }
  await sleep(500);
  const marks = [...el.querySelectorAll('.dk-a-mark')];
  const angles = new Set(marks.map(m => m.style.getPropertyValue('--a')));
  check('stamp: 8 clicks stamp 8 invoices, each at its own angle', stamped() === 8 && marks.length === 8 && angles.size >= 6, { stamped: stamped(), marks: marks.length, angles: angles.size });
  const onPile = [...el.querySelectorAll('.dk-a-inv.is-filed')].length;
  check('stamp: every invoice is on the Approved pile', onPile === 8, { onPile });
  check('stamp: the count says 8 of 8', /8 of 8/.test(el.querySelector('.dk-a-count').textContent), el.querySelector('.dk-a-count').textContent);
  return 8 * 0.5;         // watching each stamp land and the invoice slide away before the next click
});

// ---------------------------------------------------------------- calendar
await chore('calendar', async (t, el) => {
  for (let i = 0; i < 6; i++) {
    const btn = el.querySelector('.dk-a-accept');
    if (!btn) break;
    await click(btn, 'Accept ' + (i + 1));
    if (i === 2) { await sleep(500); await shot('a-calendar-1-half'); }
  }
  await sleep(500);
  const rows = [...el.querySelectorAll('.dk-a-invite')];
  const clash = rows.filter(r => r.classList.contains('is-clash')).map(r => r.querySelector('.dk-a-invite-note').textContent);
  check('calendar: 6 Accepts accept all six', t.left === 0 && rows.every(r => r.classList.contains('is-accepted')), { left: t.left });
  check('calendar: the last one says it conflicts with Sync, and is accepted', clash.length === 1 && clash[0] === 'Conflicts with: Sync. Accepted.' && rows[5].classList.contains('is-clash'), clash);
  const filled = el.querySelectorAll('.dk-a-block.is-accepted').length, booked = el.querySelectorAll('.dk-a-block.is-booked').length;
  check('calendar: every invitation is filled in grey on the week', filled === 6, { filled, booked });
  return 6 * 0.8;         // reading each invitation, and looking across to see its block fill in on the week
});

// ---------------------------------------------------------------- policy
// A press that is not part of the plain path (a probe of what refuses): real, but not counted.
async function probe(el) { const c = centre(el); await input('move', c.x, c.y, 3); await input('down'); await sleep(35); await input('up'); pointer = c; await sleep(150); }
await chore('policy', async (t, el) => {
  await sleep(200);
  const said = () => el.querySelector('.dk-status').textContent;
  check('policy: the box starts disabled, and Accept too', t.tick.classList.contains('is-off') && t.accept.classList.contains('is-off') && /Scroll to the end/.test(said()), said());
  await probe(t.tick);
  check('policy: ticking before the end refuses, and says why', !t.ticked && said() === 'Scroll to the end of the policy first.', said());
  // the track below the thumb pages down
  const tr = t.track.getBoundingClientRect(), before = t.doc.scrollTop;
  await input('move', tr.left + tr.width / 2, tr.bottom - 8, 3); await input('down'); await sleep(35); await input('up');
  await sleep(600);
  check('policy: a click on the track pages down', t.doc.scrollTop > before + 100, { before, after: t.doc.scrollTop });
  // drag the thumb from where it is to the bottom of the track, a screenshot on the way
  const max = t.doc.scrollHeight - t.doc.clientHeight;
  const a = centre(t.thumb), endY = tr.bottom - 3;
  moves.push(Math.hypot(a.x - pointer.x, a.y - pointer.y)); clicks++;
  await input('move', a.x, a.y, 3); await input('down');
  for (let i = 1; i <= 10; i++) { await input('move', a.x, a.y + (endY - a.y) * 0.5 * i / 10); await sleep(16); }
  await sleep(250);
  const half = t.doc.scrollTop;
  await shot('a-policy-1-half');
  for (let i = 1; i <= 10; i++) { await input('move', a.x + (i % 2), a.y + (endY - a.y) * (0.5 + 0.5 * i / 10) + 30); await sleep(16); }
  await input('up');
  pointer = { x: a.x, y: endY };
  await sleep(300);
  const pct = el.querySelector('.dk-a-read').textContent;
  check('policy: dragging the thumb scrolls the pane, all the way to the end', half > before && t.doc.scrollTop >= max - 3 && t.reached && pct === 'Read 100%', { half, top: t.doc.scrollTop, max, pct });
  check('policy: the end opens the box', !t.tick.classList.contains('is-off') && said() === 'You have reached the end of the policy.', said());
  await click(t.tick, 'the tick box');
  check('policy: the box is ticked, Accept is ready', t.ticked && t.accept.classList.contains('is-main'));
  await click(t.accept, 'Accept');
  // a first-timer scrolls with the wheel rather than dragging: about 100 px a notch, a notch every 0.2 s, plus
  // a few seconds skimming the first clauses and noticing the box at the foot (no click for any of it)
  return +(max / 100 * 0.2 + 3).toFixed(1);
});

// ---------------------------------------------------------------- timesheet
await chore('timesheet', async (t, el) => {
  const said = () => el.querySelector('.dk-status').textContent;
  await probe(t.submit);
  check('timesheet: Submit refuses before 40.0, and says why', said() === 'Your timesheet must total 40.0 hours.', said());
  for (let i = 0; i < t.cells.length; i++) {
    await click(t.cells[i], 'cell ' + (i + 1));
    if (i === 4) { await sleep(400); await shot('a-timesheet-1-half'); }
  }
  await sleep(200);
  const ticking = t.shown;
  await sleep(900);
  check('timesheet: ten cells of 4.0, and the total ticks up to 40.0', t.total === 40 && t.shown === '40.0' && t.cells.every(c => c.textContent === '4.0'), { total: t.total, shown: t.shown, ticking });
  const sums = [...el.querySelectorAll('.dk-a-ts-sum')].map(n => n.textContent);
  check('timesheet: each row is 20.0 and each day 8.0', sums.join(' ') === '20.0 20.0 8.0 8.0 8.0 8.0 8.0', sums);
  check('timesheet: Submit is ready at 40.0', t.submit.classList.contains('is-main'));
  await click(t.submit, 'Submit');
  check('timesheet: it says Submitted for approval.', said() === 'Submitted for approval.', said());
  return 0;
});

S.update = keep;
return { results, log };
