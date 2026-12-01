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
import { osWindow, statusLine, shake } from './desktop-kit.js';
import { CHECK_SVG } from './desktop-art.js';
import * as B from './chores-b-words.js';

export { TODO_B, CHORES_B_NAMES } from './chores-b-words.js';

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
  compress: ctx => placeholder(ctx, 'compress'),
  notifications: ctx => placeholder(ctx, 'notifications'),
  training: ctx => placeholder(ctx, 'training'),
};
