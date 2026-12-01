// The new chores, set B (phase 5, lane chores-b): survey, compress, notifications, training.
  // Each is a task factory exactly like desktop-tasks.js's: (ctx) -> { el, update?(dt), key?(e), cancel?(), destroy?() },
  // where ctx is { round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }.
  // desktop-tasks.js makeTask() finds them here by name. The words are chores-b-words.js's, the looks
  // styles/office-chores-b.css's.
  //
  // PLACEHOLDERS until lane chores-b lands: a plain window whose one button finishes the task.
  import { h } from '../ui/hud-dom.js';
  import { osWindow } from './desktop-kit.js';
  import { TODO_B } from './chores-b-words.js';

  function placeholder(ctx, name) {
    const { el, body } = osWindow('dk-chore-stub', TODO_B[name]);
    const btn = h('button.dk-btn', { type: 'button' }, 'Done');
    btn.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); ctx.done('Done.'); });
    body.append(h('p', null, TODO_B[name] + '.'), btn);
    return { el };
  }

  export const CHORES_B = {
    survey: ctx => placeholder(ctx, 'survey'),
compress: ctx => placeholder(ctx, 'compress'),
notifications: ctx => placeholder(ctx, 'notifications'),
training: ctx => placeholder(ctx, 'training'),
  };
