// The new chores, set A (phase 5, lane chores-a): stamp, calendar, policy, timesheet.
  // Each is a task factory exactly like desktop-tasks.js's: (ctx) -> { el, update?(dt), key?(e), cancel?(), destroy?() },
  // where ctx is { round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }.
  // desktop-tasks.js makeTask() finds them here by name. The words are chores-a-words.js's, the looks
  // styles/office-chores-a.css's.
  //
  // PLACEHOLDERS until lane chores-a lands: a plain window whose one button finishes the task.
  import { h } from '../ui/hud-dom.js';
  import { osWindow } from './desktop-kit.js';
  import { TODO_A } from './chores-a-words.js';

  function placeholder(ctx, name) {
    const { el, body } = osWindow('dk-chore-stub', TODO_A[name]);
    const btn = h('button.dk-btn', { type: 'button' }, 'Done');
    btn.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); ctx.done('Done.'); });
    body.append(h('p', null, TODO_A[name] + '.'), btn);
    return { el };
  }

  export const CHORES_A = {
    stamp: ctx => placeholder(ctx, 'stamp'),
calendar: ctx => placeholder(ctx, 'calendar'),
policy: ctx => placeholder(ctx, 'policy'),
timesheet: ctx => placeholder(ctx, 'timesheet'),
  };
