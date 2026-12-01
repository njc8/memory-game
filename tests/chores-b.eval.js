// Lane chores-b proof: the four chores of set B (survey, compress, notifications, training) in the real office,
// done with real clicks, for
//   node tests/smoke.mjs --lane chores-b5 --port 8143 --eval tests/chores-b.eval.js --out <dir>
// Story mode (the default). The opening is skipped, then the director is frozen so no arrival interrupts.
// Each chore is opened with game.desktop.nextTask(name) and finished through its own buttons (smoke.mjs
// __input: trusted mouse events at the centre of each element's box on screen). Checks: desktop:task
// {name, done: true} exactly once, grey only, nothing clipped, it fits the app area. Reports the clicks and
// the chore's own waits, the bot's real time, and a first-timer's estimate (it must be 10 to 20 s).
// Screenshots per chore: half done and done, each at the real size on the monitor and close up.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const g = game, D = g.desktop;
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await frame();
  }
};
const r2 = v => +Number(v).toFixed(2);

// ---------------------------------------------------------------- into the office, the director frozen
await until(() => D && D.isOpen && g.story && g.story.state, 60000);
if (g.story.state.step === 'opening' || g.story.state.step === 'start') { await until(() => g.story.state.step === 'opening', 3000); g.story.debug.skip(); }
await until(() => g.story.state.step === 'office' && g.walker && !g.walker.locked && !(g.cinema && g.cinema.active), 20000);
const keep = g.story.update;
g.story.update = () => {};
await until(() => D.rect, 5000);
await sleep(600);
check('in the office, seated, the page drawn on the monitor', !!D.rect && g.walker.posture === 'seated', { rect: D.rect, posture: g.walker.posture });

const heard = [];
g.bus.on('desktop:task', e => heard.push({ ...e, t: performance.now() }));
const screen = D.debug.screen;
const apps = screen.querySelector('.dk-apps');

// ---------------------------------------------------------------- input
let clicks = 0, misses = [];
async function click(el, label) {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  if (!(hit && (hit === el || el.contains(hit)))) misses.push({ label, hit: hit && hit.className && String(hit.className.baseVal ?? hit.className) });
  await __input('move', x, y);
  await __input('down');
  await sleep(35);
  await __input('up');
  clicks++;
  await sleep(90);
}
// The page close up: pinned to most of the view for a second shot, then back on the monitor.
const W = screen.offsetWidth, H = screen.offsetHeight;
const close = (() => { const s = Math.min(1200 / W, 760 / H), w = W * s, h = H * s, x = (1280 - w) / 2, y = (800 - h) / 2; return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]; })();
async function shots(name) {
  await shot(name);
  D.setQuad(close); await frame(); await frame();
  await shot(name + '-close');
  D.setQuad(null); await frame(); await frame();
}

// ---------------------------------------------------------------- checks every chore gets
const rgbOf = s => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p.length >= 3 ? p : null; };
function colours(root) {
  const out = [];
  for (const n of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(n);
    for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderLeftColor', 'borderRightColor', 'borderBottomColor', 'fill', 'stroke']) {
      const p = rgbOf(cs[prop]);
      if (!p || (p.length > 3 && p[3] === 0)) continue;
      const spread = Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
      // the OS's own greys are cool ones (--dk-accent #4d535b, its hover #5b616a): a spread of 15 is still grey
      if (spread > 18) out.push({ cls: String(n.className.baseVal ?? n.className), prop, v: cs[prop] });
    }
  }
  return out;
}
function clipped(root) {
  const out = [];
  for (const n of [root, ...root.querySelectorAll('*')]) {
    if (!(n instanceof HTMLElement)) continue;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const hide = /hidden|clip|auto|scroll/;
    if (hide.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) out.push({ cls: n.className, sh: n.scrollHeight, ch: n.clientHeight });
    if (hide.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1 && !/ellipsis/.test(cs.textOverflow)) out.push({ cls: n.className, sw: n.scrollWidth, cw: n.clientWidth });
  }
  return out;
}
function fits(el) {
  // layout boxes on the page (the fit transform ignored)
  let x = 0, y = 0, n = el;
  while (n && n !== apps) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight, appW: apps.offsetWidth, appH: apps.offsetHeight, ok: x >= 0 && y >= 0 && x + el.offsetWidth <= apps.offsetWidth && y + el.offsetHeight <= apps.offsetHeight };
}
async function open(name) {
  D.nextTask(name);
  const t = await until(() => D.task && D.task.name === name && D.debug.current, 3000);
  await sleep(500);
  clicks = 0; misses = [];
  return t;
}
const timings = {};
function finished(name, t0, minClicks, waits, model) {
  const done = heard.filter(e => e.name === name && e.done === true);
  check(name + ': desktop:task {done: true} emitted exactly once', done.length === 1, done.map(e => e.message));
  check(name + ': every click landed on what it aimed at', misses.length === 0, misses);
  const real = done.length ? (done[0].t - t0) / 1000 : null;
  timings[name] = { clicks, minClicks, choreWaits: r2(waits), botSeconds: r2(real), firstTimer: r2(model) };
  check(name + ': a first-timer takes 10 to 20 s', model >= 10 && model <= 20, timings[name]);
}
// A first-timer: 3 s to take in the window, about 1 s to find and click each thing, and any wait the
// chore makes them sit through (plus 0.4 s to see it is over) when that is longer.
const AIM = 1.0, SEE = 0.4, LOOK = 3;
function common(name, el) {
  check(name + ': grey only', colours(el).length === 0, colours(el).slice(0, 6));
  check(name + ': nothing clipped', clipped(el).length === 0, clipped(el).slice(0, 6));
  const f = fits(el);
  check(name + ': fits the app area', f.ok, f);
}

// ---------------------------------------------------------------- survey
{
  const name = 'survey';
  const t = await open(name), t0 = performance.now() - 500;
  common(name, t.el);
  const pick = async (row, v) => click(row.querySelectorAll('.dk-b-opt')[v - 1], 'opt');
  const rows1 = t.rows;
  check('survey: page 1 of 2, five statements', t.page === 0 && rows1.length === 5 && t.el.querySelector('.dk-b-page').textContent === 'Page 1 of 2', rows1.map(r => r.textContent.slice(0, 40)));
  for (let i = 0; i < 4; i++) await pick(rows1[i], [4, 3, 5, 2][i]);
  await click(t.go, 'next too early');
  const status = t.el.querySelector('.dk-status').textContent;
  check('survey: Next with one left unanswered stays on page 1 and says so', t.page === 0 && /answer every/.test(status) && rows1[4].classList.contains('is-missing'), { page: t.page, status });
  await shots('survey-1-half');
  await pick(rows1[4], 3);
  check('survey: the picked answers show', rows1.every(r => r.querySelectorAll('[aria-pressed="true"]').length === 1));
  await click(t.go, 'next');
  check('survey: page 2 of 2, three statements, Submit', t.page === 1 && t.rows.length === 3 && t.go.textContent === 'Submit');
  for (const r of t.rows) await pick(r, 4);
  await click(t.go, 'submit');
  await sleep(350);
  await shots('survey-2-done');
  check('survey: the thank-you', /Thank you\. Your responses have been recorded\./.test(t.el.textContent));
  finished(name, t0, 10, 0, LOOK + 10 * AIM);
  common(name + ' (done)', t.el);
}

// ---------------------------------------------------------------- compress
{
  const name = 'compress';
  const t = await open(name), t0 = performance.now() - 500;
  common(name, t.el);
  const { squeeze, send } = t.buttons;
  const say = () => t.el.querySelector('.dk-status').textContent;
  check('compress: Q3_report_FINAL.pdf at 4.82 MB', /Q3_report_FINAL\.pdf/.test(t.el.textContent) && t.size === 4.82, t.size);
  await click(send, 'send too big');
  check('compress: Send refuses at 4.82 MB', /Attachments must be under 2 MB\./.test(say()), say());
  const seen = [];
  let waited = 0, model = LOOK + AIM;
  for (let i = 0; i < 8; i++) {
    await click(squeeze, 'compress ' + i);
    const w0 = performance.now();
    if (i === 3) await shots('compress-1-half');
    if (i === 0) check('compress: the bar runs while it compresses', t.busy && squeeze.disabled && t.el.querySelector('.dk-b-attach').classList.contains('is-busy'));
    await until(() => !t.busy, 4000);
    waited += (performance.now() - w0) / 1000;
    model += Math.max(AIM, 0.7 + SEE);
    seen.push(r2(t.size));
    if (i === 6) {
      await click(send, 'send at 2.00');
      check('compress: Send still refuses at exactly 2.00 MB', /under 2 MB/.test(say()) && !heard.some(e => e.name === name && e.done), say());
    }
  }
  check('compress: each Compress saves less than the last, down to 1.99', JSON.stringify(seen) === JSON.stringify([3.91, 3.2, 2.64, 2.27, 2.06, 2.01, 2.0, 1.99]), seen);
  check('compress: under 2 MB, ready to send', /Ready to send/.test(say()), say());
  const blur = t.el.querySelector('.dk-b-thumb').style.filter;
  check('compress: the thumbnail is blurred', /blur\(2\.6/.test(blur), blur);
  await click(send, 'send');
  model += AIM;
  await sleep(350);
  await shots('compress-2-done');
  check('compress: Sent.', /Sent\./.test(say()), say());
  finished(name, t0, 10, waited, model);
  common(name + ' (done)', t.el);
}

// ---------------------------------------------------------------- notifications
{
  const name = 'notifications';
  const t = await open(name), t0 = performance.now() - 500;
  common(name, t.el);
  check('notifications: ten waiting, five shown and the rest stacked', t.left === 11 && t.cards.length === 5 && /\+ 5 more/.test(t.el.textContent), { left: t.left, shown: t.cards.length });
  check('notifications: the spec ones', /Reminder: you have 1 reminder/.test(t.el.textContent) && /Your password expires in 89 days/.test(t.el.textContent));
  // a click on the card, not its x, does not clear it
  const first = t.cards[0];
  await click(first.querySelector('.dk-b-note-text'), 'card body');
  check('notifications: clicking the card itself clears nothing', t.left === 11 && t.cards[0] === first);
  let n = 0, waited = 0;
  while (t.cards.length) {
    await click(t.cards[0].querySelector('.dk-b-note-x'), 'x ' + n);
    n++;
    await until(() => !t.el.querySelector('.is-leaving'), 2000);
    await sleep(150);
    if (n === 4) await shots('notifications-1-half');
    if (!t.cards.length && t.left > 0) {
      const w0 = performance.now();
      check('notifications: the last one is on its way when the ten are gone', !heard.some(e => e.name === name && e.done));
      await until(() => t.cards.length, 3000);
      waited += (performance.now() - w0) / 1000;
      await sleep(350);
      check('notifications: "You have cleared all notifications." needs clearing too', /You have cleared all notifications\./.test(t.cards[0] && t.cards[0].textContent));
      await shots('notifications-2-last');
    }
  }
  await sleep(350);
  await shots('notifications-3-done');
  check('notifications: eleven x clicks', n === 11, n);
  finished(name, t0, 11, waited, LOOK + 11 * AIM + Math.max(0, waited - AIM));
}

// ---------------------------------------------------------------- training
{
  const name = 'training';
  const t = await open(name), t0 = performance.now() - 500;
  common(name, t.el);
  check('training: Module 7 of 31: Email etiquette (refresher), slide 1 of 5', /Module 7 of 31: Email etiquette \(refresher\)/.test(t.el.textContent) && /Slide 1 of 5/.test(t.el.textContent));
  await click(t.next, 'next too early');
  check('training: Next is greyed out at first and does not go on', t.slide === 0 && t.next.classList.contains('is-off'));
  let waited = 0, model = LOOK;
  for (let i = 0; i < 5; i++) {
    const w0 = performance.now();
    if (i === 2) { await sleep(600); await shots('training-1-half'); }
    await until(() => t.ready, 4000);
    waited += (performance.now() - w0) / 1000;
    model += Math.max(AIM, 1.5 + SEE);
    await click(t.next, 'next ' + i);
  }
  check('training: after five slides, one question with three answers', t.slide === 5 && t.answers.length === 3, t.answers.map(a => a.textContent));
  await sleep(300);
  await shots('training-2-quiz');
  const wrong = t.answers.findIndex((a, i) => i !== t.right);
  await click(t.answers[wrong], 'wrong answer');
  check('training: a wrong answer says so and stays', /Incorrect\. Try again\./.test(t.el.textContent) && t.answers[wrong].classList.contains('is-wrong') && !heard.some(e => e.name === name && e.done));
  await click(t.answers[t.right], 'right answer');
  model += 4 + AIM;           // reading the question and its answers, one click
  await sleep(350);
  await shots('training-3-done');
  check('training: Module complete. Module 8 is now available.', /Module complete\. Module 8 is now available\./.test(t.el.textContent));
  finished(name, t0, 6, waited, model);
  common(name + ' (done)', t.el);
}

// ---------------------------------------------------------------- the next round reads differently
{
  const before = D.task && D.task.round;
  const t = await open('survey');
  check('a second survey is round 1 and asks other statements', D.task.round === 1 && !/changes to how changes/.test(t.el.textContent), { round: D.task.round, before });
}

g.story.update = keep;
return { pass: log.filter(l => l.startsWith('PASS')).length, fail: log.filter(l => l.startsWith('FAIL')).length, timings, log };
