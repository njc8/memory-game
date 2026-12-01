// The new chores, set B (phase 5, lane chores-b): survey, compress, notifications, training.
// Each is a task factory exactly like desktop-tasks.js's: (ctx) -> { el, update?(dt), key?(e), cancel?(), destroy?() },
// where ctx is { round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }.
// desktop-tasks.js makeTask() finds them here by name. The words are chores-b-words.js's, the looks
// styles/office-chores-b.css's (every class there is dk-b-).
//
// Mouse only: nothing here wants a key (W, A, S, D and Space stand you up). Every handler asks ctx.inputOK()
// first and every click plays office:click. The timers that gate the work (the compress bar, the training's
// greyed-out Next, the beat before the last notification) run on update(dt), so they stop with the game.
// Nothing follows the pointer, so nothing needs trackPress.
import { h } from '../ui/hud-dom.js';
import { osWindow, statusLine, shake, breakable } from './desktop-kit.js';
import { CHECK_SVG, ICON_SVG } from './desktop-art.js';
import * as B from './chores-b-words.js';

export { TODO_B, CHORES_B_NAMES } from './chores-b-words.js';

const svg = (inner, box = 24) => '<svg viewBox="0 0 ' + box + ' ' + box + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
const ease = k => k * k * (3 - 2 * k);
// One click on the computer: the sound, and the answer to whether it counts.
const clicked = ctx => { if (!ctx.inputOK()) return false; ctx.play('office:click'); return true; };
// A plain "done" panel: the tick and the flat words.
const donePanel = (cls, words, after) => h('div.dk-b-done.' + cls, { role: 'status' },
  h('i.dk-b-done-tick', { html: CHECK_SVG }), h('strong', null, words), after ? h('span', null, after) : null);

// ---------------------------------------------------------------- survey: page 1 of 2, five statements, 1 to 5
function makeSurvey(ctx) {
  const pages = B.surveyRound(ctx.round);
  const { el, body } = osWindow('dk-b-survey', B.SURVEY_TITLE);
  const pageNo = h('span.dk-b-page');
  const steps = h('span.dk-b-steps', { 'aria-hidden': 'true' }, pages.map(() => h('i')));
  const list = h('ol.dk-b-stmts');
  const go = h('button.dk-btn.is-main', { type: 'button' });
  const status = statusLine();
  const legend = h('div.dk-b-legend', null, h('span', null, '1 = ' + B.SURVEY_LOW), h('span', null, '5 = ' + B.SURVEY_HIGH));
  const foot = h('div.dk-b-foot', null, status.el, go);
  body.append(
    h('div.dk-b-survey-head', null,
      h('div.dk-b-survey-words', null, h('strong', null, B.SURVEY_HEAD), h('span', null, B.SURVEY_SUB)),
      h('div.dk-b-survey-where', null, pageNo, steps)),
    legend, list, foot);
  let page = 0, rows = [], finished = false;
  function row(text, i) {
    const opts = [1, 2, 3, 4, 5].map(v => h('button.dk-b-opt', { type: 'button', 'aria-pressed': 'false', 'aria-label': String(v) }, String(v)));
    const li = h('li.dk-b-stmt', { dataset: { i } }, h('span.dk-b-stmt-text', null, text), h('span.dk-b-scale', { role: 'group' }, opts));
    const r = { li, value: 0 };
    opts.forEach((b, k) => b.addEventListener('click', () => {
      if (finished || !clicked(ctx)) return;
      r.value = k + 1;
      for (const o of opts) o.setAttribute('aria-pressed', o === b ? 'true' : 'false');
      li.classList.remove('is-missing');
      li.classList.add('is-answered');
    }));
    return r;
  }
  function show(p) {
    page = p;
    rows = pages[p].map(row);
    list.replaceChildren(...rows.map(r => r.li));
    list.classList.remove('is-in'); void list.offsetWidth; list.classList.add('is-in');
    pageNo.textContent = B.surveyPage(p, pages.length);
    [...steps.children].forEach((s, i) => s.classList.toggle('is-on', i <= p));
    go.textContent = p < pages.length - 1 ? B.SURVEY_NEXT : B.SURVEY_SUBMIT;
  }
  show(0);
  go.addEventListener('click', () => {
    if (finished || !clicked(ctx)) return;
    const missing = rows.filter(r => !r.value);
    if (missing.length) {
      for (const r of missing) r.li.classList.add('is-missing');
      status.say(B.SURVEY_MISSING, { kind: 'no' });
      shake(missing[0].li);
      return;
    }
    status.say('');
    if (page < pages.length - 1) { show(page + 1); return; }
    finished = true;
    go.disabled = true;
    [...steps.children].forEach(s => s.classList.add('is-on'));
    status.stop();
    legend.remove(); foot.remove();
    list.replaceWith(donePanel('dk-b-survey-done', B.SURVEY_DONE, B.SURVEY_AFTER));
    ctx.done(B.SURVEY_DONE);
  });
  return {
    el,
    get page() { return page; },
    get rows() { return rows.map(r => r.li); },
    get go() { return go; },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- compress: get the attachment under 2 MB
// The thumbnail of the report's first page, drawn once; it only ever gets blurrier.
const REPORT_SVG = '<svg viewBox="0 0 60 78" aria-hidden="true">'
  + '<rect x="0.5" y="0.5" width="59" height="77" rx="2" fill="#fbfbfc" stroke="#9a9fa6"/>'
  + '<rect x="7" y="7" width="30" height="4" rx="1" fill="#4a4f57"/><rect x="7" y="14" width="20" height="2.4" rx="1" fill="#9a9fa6"/>'
  + '<path d="M7 50 H53" stroke="#9a9fa6" stroke-width="0.8"/>'
  + '<rect x="10" y="38" width="6" height="12" fill="#7d828a"/><rect x="19" y="31" width="6" height="19" fill="#5c6169"/><rect x="28" y="34" width="6" height="16" fill="#7d828a"/><rect x="37" y="25" width="6" height="25" fill="#4a4f57"/><rect x="46" y="29" width="6" height="21" fill="#7d828a"/>'
  + '<rect x="7" y="56" width="46" height="2.2" rx="1" fill="#b9bdc3"/><rect x="7" y="61" width="42" height="2.2" rx="1" fill="#b9bdc3"/><rect x="7" y="66" width="44" height="2.2" rx="1" fill="#b9bdc3"/><rect x="7" y="71" width="28" height="2.2" rx="1" fill="#b9bdc3"/>'
  + '</svg>';
function makeCompress(ctx) {
  const m = B.compressRound(ctx.round);
  const { el, body } = osWindow('dk-b-compress', B.COMPRESS_TITLE);
  const thumb = h('i.dk-b-thumb', { html: REPORT_SVG });
  const size = h('span.dk-b-size');
  const fill = h('i.dk-progress-fill');
  const bar = h('div.dk-progress.dk-b-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
  const card = h('div.dk-b-attach', null, thumb,
    h('div.dk-b-attach-words', null,
      h('strong.dk-b-file', null, breakable(m.file)),
      h('span.dk-b-size-line', null, size, h('span.dk-b-limit', null, B.COMPRESS_LIMIT)),
      bar));
  const squeeze = h('button.dk-btn', { type: 'button' }, B.COMPRESS_GO);
  const send = h('button.dk-btn.is-main', { type: 'button' }, B.COMPRESS_SEND);
  const status = statusLine();
  body.append(
    h('dl.dk-b-fields', null, h('dt', null, B.COMPRESS_TO), h('dd', null, m.to), h('dt', null, B.COMPRESS_SUBJECT), h('dd', null, m.subject)),
    h('p.dk-b-mail-text', null, m.body),
    card,
    h('div.dk-b-foot', null, status.el, squeeze, send));
  const sizes = m.sizes;
  let step = 0, shown = sizes[0], run = null, finished = false;
  const last = sizes.length - 1;
  function draw(mb) {
    shown = mb;
    size.textContent = B.compressSize(mb);
    card.classList.toggle('is-small', mb < 2);
  }
  // blurrier with every pass, and a little greyer
  function blur() {
    const k = step / last;
    thumb.style.filter = 'blur(' + (k * 2.6).toFixed(2) + 'px) contrast(' + (1 - k * 0.35).toFixed(2) + ')';
  }
  draw(sizes[0]);
  squeeze.addEventListener('click', () => {
    if (finished || run || !clicked(ctx)) return;
    const to = sizes[Math.min(step + 1, last)];
    run = { t: 0, from: shown, to };
    squeeze.disabled = true; squeeze.textContent = B.COMPRESS_BUSY;
    card.classList.add('is-busy');
    status.say('', { keep: true });
  });
  send.addEventListener('click', () => {
    if (finished || !clicked(ctx)) return;
    if (run) { shake(card); return; }
    if (shown >= 2) { status.say(B.COMPRESS_TOO_BIG, { kind: 'no' }); shake(card); return; }
    finished = true;
    squeeze.disabled = true; send.disabled = true;
    card.classList.add('is-sent');
    status.say(B.COMPRESS_DONE, { keep: true });
    ctx.done(B.COMPRESS_DONE);
  });
  return {
    el,
    update(dt) {
      if (!run) return;
      run.t += dt;
      const k = Math.min(1, run.t / B.COMPRESS_SECONDS), e = ease(k);
      fill.style.transform = 'scaleX(' + e.toFixed(4) + ')';
      bar.setAttribute('aria-valuenow', String(Math.round(e * 100)));
      draw(run.from + (run.to - run.from) * e);
      if (k < 1) return;
      const saved = run.from - run.to;
      run = null;
      step = Math.min(step + 1, last);
      draw(sizes[step]);
      blur();
      card.classList.remove('is-busy');
      fill.style.transform = 'scaleX(0)';
      squeeze.disabled = false; squeeze.textContent = B.COMPRESS_GO;
      if (sizes[step] < 2 && saved > 0) status.say(B.COMPRESS_READY, { keep: true });
      else status.say(B.compressSaved(saved), { keep: true });
    },
    get size() { return shown; },
    get busy() { return !!run; },
    get buttons() { return { squeeze, send }; },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- notifications: ten in a corner, and one more
const NOTE_ICON = {
  bell: svg('<path d="M6 16.5 V11 a6 6 0 0 1 12 0 V16.5 L19.5 18 H4.5 Z"/><path d="M10 20.5 a2 2 0 0 0 4 0"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5 V8 a4 4 0 0 1 8 0 V10.5"/>'),
  calendar: svg('<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10 H20 M8.5 3.5 V7 M15.5 3.5 V7"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11 V16.5"/><circle cx="12" cy="7.8" r="0.6" fill="currentColor"/>'),
  update: svg('<path d="M19 12 a7 7 0 1 1 -2.1 -5"/><path d="M17.5 3.5 V7.5 H13.5"/>'),
  mail: svg('<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 7 L12 13 L20 7"/>'),
  drive: svg('<rect x="3.5" y="9" width="17" height="9" rx="2"/><path d="M3.5 13.5 H20.5 M6.5 9 L9 5 H15 L17.5 9"/>'),
  person: svg('<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20 a7 7 0 0 1 14 0"/>'),
  chat: svg('<path d="M4.5 6 H19.5 V16 H10 L6 19.5 V16 H4.5 Z"/>'),
  cap: svg('<path d="M2.5 10 L12 5.5 L21.5 10 L12 14.5 Z"/><path d="M6.5 12 V16.5 C9 18.5 15 18.5 17.5 16.5 V12"/>'),
  door: svg('<path d="M6 20.5 V4 H18 V20.5"/><path d="M3.5 20.5 H20.5"/><circle cx="14.5" cy="12.5" r="0.7" fill="currentColor"/>'),
};
const APP_ICON = {
  Reminders: 'bell', System: 'bell', Security: 'lock', Calendar: 'calendar', Tips: 'info', Updates: 'update',
  Mail: 'mail', Drive: 'drive', Storage: 'drive', HR: 'person', Chat: 'chat', Learning: 'cap', Facilities: 'door',
};
const CLOSE_SVG = svg('<path d="M7.5 7.5 L16.5 16.5 M16.5 7.5 L7.5 16.5"/>');
const NOTES_SHOWN = 5;          // the rest wait in the stack under the fifth
const NOTE_LEAVE = 0.2;         // the card slides away, then the ones under it close up
function makeNotifications(ctx) {
  const queue = B.notesRound(ctx.round).map(n => ({ ...n }));
  const el = h('div.dk-b-notes', { role: 'region', 'aria-label': 'Notifications' });
  const list = h('ol.dk-b-note-list');
  const more = h('p.dk-b-notes-more');
  el.append(list, more);
  let lastSent = false, finished = false, beat = -1;
  const leaving = [];
  function card(n, delay) {
    const x = h('button.dk-b-note-x', { type: 'button', 'aria-label': B.NOTES_CLEAR, html: CLOSE_SVG });
    const li = h('li.dk-b-note.is-new', null,
      h('i.dk-b-note-icon', { html: NOTE_ICON[APP_ICON[n.app] || 'bell'] }),
      h('span.dk-b-note-app', null, n.app), h('time.dk-b-note-when', null, n.when), x,
      h('span.dk-b-note-text', null, n.text));
    if (delay) li.style.animationDelay = delay + 's';
    // the x answers on the press, so a quick hand never loses a click to the cards moving up
    x.addEventListener('pointerdown', e => {
      if (e.button !== 0 || finished || li.classList.contains('is-leaving') || !clicked(ctx)) return;
      clear(li);
    });
    li.addEventListener('click', e => {
      if (e.target.closest('.dk-b-note-x') || finished || li.classList.contains('is-leaving') || !clicked(ctx)) return;
      // the card itself does nothing: it nudges and shows where its x is
      shake(li);
      x.classList.remove('is-hint'); void x.offsetWidth; x.classList.add('is-hint');
    });
    return li;
  }
  const visible = () => [...list.children].filter(li => !li.classList.contains('is-leaving'));
  function drawMore() {
    const n = queue.length;
    list.classList.toggle('has-more', n > 0);
    more.textContent = n ? B.notesMore(n) : '';
  }
  function fill(delay = 0) {
    let i = 0;
    while (queue.length && visible().length < NOTES_SHOWN) list.append(card(queue.shift(), delay + 0.06 * i++));
    drawMore();
  }
  // Cleared: the card slides away out of the flow, the ones under it close up at once (moved back to where
  // they were, then let go), and the next one comes out of the stack.
  function clear(li) {
    const before = new Map([...list.children].filter(c => c !== li && !c.classList.contains('is-leaving')).map(c => [c, c.offsetTop]));
    li.style.top = li.offsetTop + 'px';
    li.classList.add('is-leaving');
    leaving.push({ li, t: 0 });
    for (const [c, top] of before) {
      const dy = top - c.offsetTop;
      if (!dy) continue;
      c.style.transition = 'none';
      c.style.transform = 'translateY(' + dy + 'px)';
    }
    void list.offsetHeight;
    for (const c of before.keys()) { c.style.transition = ''; c.style.transform = ''; }
    fill(0.08);
  }
  // Gone for good. When there are none left at all the last one is on its way; when that one goes, it is done.
  function gone(li) {
    li.remove();
    if (list.children.length || queue.length) return;
    if (!lastSent) { beat = B.NOTES_SECONDS; return; }
    finished = true;
    more.textContent = B.NOTES_DONE;
    more.classList.add('is-done');
    ctx.done(B.NOTES_DONE);
  }
  fill(0.1);
  return {
    el,
    update(dt) {
      for (let i = leaving.length - 1; i >= 0; i--) {
        const l = leaving[i];
        if ((l.t += dt) < NOTE_LEAVE) continue;
        leaving.splice(i, 1);
        gone(l.li);
      }
      if (beat >= 0 && (beat -= dt) < 0) {
        lastSent = true;
        const [app, text, when] = B.NOTES_LAST;
        list.append(card({ app, text, when }));
      }
    },
    get left() { return visible().length + queue.length + (lastSent ? 0 : 1); },
    get cards() { return visible(); },
    destroy() {},
  };
}

// ---------------------------------------------------------------- training: module 7 of 31, five slides, one question
const RING_R = 8, RING_C = 2 * Math.PI * RING_R;
function makeTraining(ctx) {
  const tr = B.trainRound(ctx.round);
  const total = tr.slides.length;
  const { el, body } = osWindow('dk-b-training', B.TRAIN_TITLE);
  const where = h('span.dk-b-train-where');
  const track = h('span.dk-b-train-track', { 'aria-hidden': 'true' }, Array.from({ length: total + 1 }, () => h('i')));
  const stage = h('div.dk-b-train-stage');
  const ring = h('i.dk-b-ring', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 20 20"><circle class="dk-b-ring-track" cx="10" cy="10" r="' + RING_R + '"/><circle class="dk-b-ring-run" cx="10" cy="10" r="' + RING_R + '" stroke-dasharray="' + RING_C.toFixed(2) + '"/></svg>' });
  const run = ring.querySelector('.dk-b-ring-run');
  const next = h('button.dk-btn.is-main', { type: 'button' }, B.TRAIN_NEXT);
  const status = statusLine();
  const foot = h('div.dk-b-foot', null, status.el, ring, next);
  body.append(h('div.dk-b-train-head', null, h('strong', null, B.TRAIN_MODULE), h('div.dk-b-train-sub', null, where, track)), stage, foot);
  let slide = 0, wait = 0, finished = false, quiz = false;
  function mark(i) { [...track.children].forEach((s, k) => s.classList.toggle('is-on', k <= i)); }
  function drawRing() {
    const k = Math.max(0, wait) / B.TRAIN_WAIT;
    run.style.strokeDashoffset = (RING_C * (1 - k)).toFixed(2);
    const ready = wait <= 0;
    next.classList.toggle('is-off', !ready);
    next.setAttribute('aria-disabled', ready ? 'false' : 'true');
    ring.classList.toggle('is-ready', ready);
  }
  function enter(node) {
    stage.replaceChildren(node);
    node.classList.add('is-in');
  }
  function show(i) {
    slide = i;
    const s = tr.slides[i];
    enter(h('div.dk-b-slide', null, h('h3', null, s.head), h('ul', null, s.bullets.map(b => h('li', null, b))), h('i.dk-b-slide-art', { 'aria-hidden': 'true', html: ICON_SVG.mail })));
    where.textContent = B.trainSlide(i, total);
    mark(i);
    wait = B.TRAIN_WAIT;
    drawRing();
  }
  function ask() {
    quiz = true;
    where.textContent = B.TRAIN_QUIZ;
    mark(total);
    ring.classList.add('is-gone');
    next.classList.add('is-gone');
    status.say(B.TRAIN_CHOOSE, { keep: true });
    const answers = tr.answers.map((a, i) => {
      const b = h('button.dk-b-answer', { type: 'button' }, h('i.dk-b-answer-dot'), h('span', null, a));
      b.addEventListener('click', () => {
        if (finished || b.classList.contains('is-wrong') || !clicked(ctx)) return;
        if (i !== tr.right) {
          b.classList.add('is-wrong');
          status.say(B.TRAIN_WRONG, { kind: 'no', keep: true });
          shake(b);
          return;
        }
        finished = true;
        b.classList.add('is-right');
        status.stop();
        foot.remove();
        enter(donePanel('dk-b-train-done', B.TRAIN_DONE, B.TRAIN_AFTER));
        where.textContent = '';
        ctx.done(B.TRAIN_DONE);
      });
      return b;
    });
    enter(h('div.dk-b-quiz', null, h('p.dk-b-question', null, tr.question), h('div.dk-b-answers', null, answers)));
  }
  next.addEventListener('click', () => {
    if (finished || quiz || !clicked(ctx)) return;
    if (wait > 0) { shake(ring); return; }
    if (slide < total - 1) show(slide + 1); else ask();
  });
  show(0);
  return {
    el,
    update(dt) {
      if (quiz || wait <= 0) return;
      wait -= dt;
      drawRing();
    },
    get slide() { return quiz ? total : slide; },
    get ready() { return !quiz && wait <= 0; },
    get answers() { return [...stage.querySelectorAll('.dk-b-answer')]; },
    get right() { return tr.right; },
    get next() { return next; },
    destroy() { status.stop(); },
  };
}

export const CHORES_B = {
  survey: makeSurvey,
  compress: makeCompress,
  notifications: makeNotifications,
  training: makeTraining,
};
