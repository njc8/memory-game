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
import { CHECK_SVG } from './desktop-art.js';
import * as B from './chores-b-words.js';

export { TODO_B, CHORES_B_NAMES } from './chores-b-words.js';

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

// PLACEHOLDERS for the chores still to come: a plain window whose one button finishes the task.
function placeholder(ctx, name) {
  const { el, body } = osWindow('dk-chore-stub', B.TODO_B[name]);
  const btn = h('button.dk-btn', { type: 'button' }, 'Done');
  btn.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); ctx.done('Done.'); });
  body.append(h('p', null, B.TODO_B[name] + '.'), btn);
  return { el };
}

export const CHORES_B = {
  survey: makeSurvey,
  compress: makeCompress,
  notifications: ctx => placeholder(ctx, 'notifications'),
  training: ctx => placeholder(ctx, 'training'),
};
