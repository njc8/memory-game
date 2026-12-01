// Lane errand (phase 5): src/office/errand.js, the room's half of "Print the report." and "Shred the report.",
// against a stand-in desktop that keeps tasks the way desktop.js does (name, done, sent; finishTask by name;
// nextTask). docs/PHASE5.md "The errand as it should feel", steps 1 to 8, and the interface table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createErrand, WORDS, TIMES } from '../src/office/errand.js';
import { Events } from '../src/core/events.js';

function world() {
  const bus = new Events();
  const heard = [];
  for (const n of ['errand:sent', 'errand:whir', 'errand:printed', 'errand:feed', 'errand:shredded', 'errand:blink', 'errand:haunt', 'desktop:task']) bus.on(n, e => heard.push([n, e]));
  const said = [];
  const props = { calls: [], job: false, where: 'none', k: 0, jobLight(on) { this.job = on; this.calls.push(['job', on]); }, printout(w, k) { this.where = w; this.k = k; this.calls.push(['page', w, k]); } };
  // the computer: one task at a time, as desktop.js keeps them
  let cur = null;
  const desktop = {
    get task() { return cur ? { name: cur.name, round: 0, done: cur.done, sent: cur.sent } : null; },
    nextTask(name) { cur = { name, done: false, sent: false }; bus.emit('desktop:task', { name, done: false }); return cur; },
    finishTask(name) { if (!cur || cur.done || (name && cur.name !== name)) return false; cur.done = true; bus.emit('desktop:task', { name: cur.name, done: true }); return true; },
    clickPrint() { if (cur && cur.name === 'print' && !cur.done && !cur.sent) { cur.sent = true; bus.emit('desktop:print', {}); } },
  };
  const game = {
    bus, layer: 'office', desktop,
    walker: { posture: 'seated' },
    cinema: { drivesCamera: false },
    story: { state: { step: 'office' } },
    officeUi: { say(t) { said.push(t); } },
    office: { props, spots: { printer: { x: 17, y: 1.7, z: 15 }, tray: { x: 17, y: 1.6, z: 14.9 }, shredder: { x: 2.3, y: 1.5, z: 4.4 } } },
  };
  const errand = createErrand(game);
  game.office.errand = errand;
  const run = (seconds, dt = 1 / 60) => { for (let t = 0; t < seconds - 1e-9; t += dt) errand.update(dt); };
  const use = kind => { const e = { id: kind, kind, x: 1, y: 1, z: 1 }; const took = errand.use(e); return { took, e }; };
  const names = () => heard.map(h => h[0]);
  return { game, bus, heard, said, props, desktop, errand, run, use, names };
}

test('nothing to do: no prompt, not busy, and every use is left to the director', () => {
  const w = world();
  assert.equal(w.errand.prompt, '');
  assert.equal(w.errand.busy, false);
  for (const kind of ['printer', 'shredder', 'cooler', 'door', 'desk']) assert.equal(w.use(kind).took, false, kind);
  w.run(1);
  assert.equal(w.props.job, false);
  assert.equal(w.props.where, 'none');
});

test('the whole errand: Print, the blinking light, collect, carry, shred, back to the chair', () => {
  const w = world();
  // 1. the print dialog is up: the work line shows the task's own line, and the printer has nothing yet
  w.desktop.nextTask('print');
  w.run(0.2);
  assert.equal(w.errand.prompt, '', 'before Print, the task\'s own line');
  assert.equal(w.errand.busy, true);
  assert.equal(w.errand.state.mode, 'dialog');
  w.game.walker.posture = 'standing';
  let u = w.use('printer');
  assert.ok(u.took && u.e.taken, 'the errand takes the printer');
  assert.deepEqual(w.said, [WORDS.notSent]);
  assert.equal(w.errand.label({ kind: 'printer' }), '', 'nothing to collect yet');
  assert.equal(w.use('shredder').took, false, 'the shredder with nothing: the director\'s "Nothing to shred."');
  // Print
  w.game.walker.posture = 'seated';
  w.desktop.clickPrint();
  assert.deepEqual(w.names().filter(n => n.startsWith('errand')), ['errand:sent']);
  assert.equal(w.errand.prompt, WORDS.collect);
  assert.equal(WORDS.collect, 'Collect the report from the printer (back wall).');
  // 2. the light blinks while the job waits (lit at once, then on and off), ticking each time it comes on
  w.run(1 / 60);
  assert.equal(w.props.job, true, 'lit as soon as Print is clicked');
  const flips = [];
  let last = w.props.job;
  for (let i = 0; i < 60 * 3.6; i++) { w.errand.update(1 / 60); if (w.props.job !== last) { last = w.props.job; flips.push(last); } }
  assert.ok(flips.length >= 5 && flips.length <= 7, 'about three blinks in 3.6 s: ' + flips.length);
  assert.equal(w.names().filter(n => n === 'errand:blink').length, 4, 'one tick each time it comes on');
  // sitting with the job waiting: the prompt still asks
  assert.equal(w.errand.prompt, WORDS.collect);
  // 3. on your feet at the printer: the HUD's label says what a click does
  w.game.walker.posture = 'standing';
  assert.equal(w.errand.label({ kind: 'printer' }), 'Collect the printout');
  assert.equal(w.errand.label({ kind: 'shredder' }), '');
  assert.equal(w.use('shredder').took, true, 'the shredder while the report is at the printer');
  assert.equal(w.said.at(-1), WORDS.atPrinter);
  // 4. collect: a whir of about a second, the page slides into the tray, then it is in your hand
  u = w.use('printer');
  assert.ok(u.took);
  assert.ok(w.names().includes('errand:whir'));
  w.run(0.3);
  assert.equal(w.props.job, true, 'the light holds steady while it runs');
  assert.equal(w.errand.hand, false);
  assert.equal(w.use('printer').took, true, 'a second click while it runs is taken, and says nothing');
  assert.equal(w.said.length, 2);
  w.run(0.5);
  assert.equal(w.props.where, 'tray');
  assert.ok(w.props.k > 0 && w.props.k <= 1, 'sliding out');
  w.run(TIMES.whir + TIMES.lift);
  assert.equal(w.errand.hand, true, 'in your hand');
  assert.equal(w.props.job, false, 'the light is out');
  const tasks = w.heard.filter(h => h[0] === 'desktop:task').map(h => h[1].name + (h[1].done ? ' done' : ''));
  assert.deepEqual(tasks, ['print', 'print done', 'shred'], 'the print task is finished and Shred the report. is up at once');
  assert.equal(w.heard.find(h => h[0] === 'errand:printed')[1].from, 'printer');
  assert.equal(w.errand.prompt, WORDS.shred);
  assert.equal(WORDS.shred, 'Take the report to the shredder (by the filing cabinets).');
  assert.equal(w.errand.busy, true);
  // the page comes up into view at the bottom right
  w.run(TIMES.raise + 0.05);
  assert.equal(w.props.where, 'hand');
  assert.equal(w.props.k, 1);
  // the printer again: nothing else
  assert.equal(w.use('printer').took, true);
  assert.equal(w.said.at(-1), WORDS.nothingElse);
  // 5. the shredder: the page feeds down into the slot, a grind, gone
  assert.equal(w.errand.label({ kind: 'shredder' }), 'Shred the report');
  u = w.use('shredder');
  assert.ok(u.took && u.e.taken, 'taken, so the empty grind is left out');
  assert.ok(w.names().includes('errand:feed'));
  w.run(0.1);
  assert.equal(w.props.where, 'shred', 'the page is at the shredder, not in your hand');
  w.run(TIMES.feed);
  assert.equal(w.errand.hand, false);
  assert.ok(w.names().includes('errand:shredded'));
  assert.deepEqual(w.heard.filter(h => h[0] === 'desktop:task').map(h => h[1].name + (h[1].done ? ' done' : '')).slice(-1), ['shred done']);
  assert.equal(w.props.where, 'none');
  // 6. the way back
  assert.equal(w.errand.prompt, WORDS.sit);
  assert.equal(WORDS.sit, 'Sit back down: click your chair.');
  assert.equal(w.errand.busy, false);
  assert.equal(w.use('shredder').took, false, 'the shredder again: the director\'s flat line');
  w.game.walker.posture = 'seated';
  w.run(0.1);
  assert.equal(w.errand.prompt, '', 'seated: nothing left of it');
  // no em dash in anything the errand says
  for (const v of Object.values(WORDS)) assert.ok(!v.includes('\u2014'), v);
});

test('sitting down with the page keeps it: hidden in the chair, the shred task still open, the prompt still asking', () => {
  const w = world();
  w.desktop.nextTask('print'); w.desktop.clickPrint();
  w.game.walker.posture = 'standing';
  w.use('printer'); w.run(TIMES.whir + TIMES.lift + TIMES.raise + 0.1);
  assert.equal(w.props.where, 'hand');
  w.game.walker.posture = 'seated';
  w.run(TIMES.raise + 0.05);
  assert.equal(w.props.where, 'none', 'not drawn in the chair');
  assert.equal(w.errand.hand, true);
  assert.equal(w.errand.prompt, WORDS.shred);
  assert.equal(w.desktop.task.name, 'shred');
  assert.equal(w.desktop.task.done, false);
  // up again: the page comes back up into view
  w.game.walker.posture = 'standing';
  w.run(0.05);
  assert.equal(w.props.where, 'hand');
  assert.ok(w.props.k > 0 && w.props.k < 1, 'rising');
  // the view is the cinema's (getting up, sitting down), an arrival, or the island: not drawn
  w.run(1);
  for (const [k, v] of [['cinema', { drivesCamera: true }], ['story', { state: { step: 'window' } }], ['layer', 'game']]) {
    const was = w.game[k];
    w.game[k] = v; w.run(TIMES.raise + 0.05);
    assert.equal(w.props.where, 'none', k);
    w.game[k] = was; w.run(TIMES.raise + 0.05);
    assert.equal(w.props.where, 'hand', k + ' back');
  }
});

test('haunted (stretch 2): using the printer is the haunting and nothing else, whether or not Print was clicked', () => {
  for (const clicked of [false, true]) {
    const w = world();
    w.desktop.nextTask('print');
    if (clicked) w.desktop.clickPrint();
    w.errand.haunted = true;
    w.game.walker.posture = 'standing';
    w.run(0.1);
    const u = w.use('printer');
    assert.ok(u.took);
    const haunts = w.heard.filter(h => h[0] === 'errand:haunt');
    assert.equal(haunts.length, 1);
    assert.deepEqual(haunts[0][1], { x: 1, y: 1, z: 1 }, 'where the printer was used');
    assert.deepEqual(w.said, [], 'no line');
    assert.ok(!w.names().includes('errand:whir'), 'no whir, no page');
    w.run(2);
    assert.equal(w.errand.hand, false);
    assert.equal(w.desktop.task.done, false, 'the print task is the arrival\'s to end');
    // arrival 2 ends the print task and resets the errand: nothing is left in the room
    w.desktop.finishTask('print'); w.errand.reset(); w.run(0.1);
    assert.equal(w.errand.haunted, false);
    assert.equal(w.props.job, false);
    assert.equal(w.props.where, 'none');
    assert.equal(w.errand.prompt, '');
  }
});

test('reset drops the page and the job; a shred task left open finds its page in the tray, so the work can always be done', () => {
  const w = world();
  w.desktop.nextTask('print'); w.desktop.clickPrint();
  w.game.walker.posture = 'standing';
  w.use('printer'); w.run(TIMES.whir + TIMES.lift + 0.5);
  assert.equal(w.errand.hand, true);
  w.errand.reset(); w.run(0.1);
  assert.equal(w.errand.hand, false);
  assert.equal(w.desktop.task.name, 'shred');
  assert.equal(w.errand.state.mode, 'tray');
  assert.equal(w.props.where, 'tray', 'the printout lies in the tray');
  assert.equal(w.props.job, false, 'no job: no light');
  assert.equal(w.errand.prompt, WORDS.collect);
  assert.equal(w.errand.label({ kind: 'printer' }), 'Collect the printout');
  w.use('printer'); w.run(TIMES.lift + 0.05);
  assert.equal(w.errand.hand, true);
  assert.equal(w.heard.filter(h => h[0] === 'errand:printed').at(-1)[1].from, 'tray');
  w.use('shredder'); w.run(TIMES.feed + 0.05);
  assert.equal(w.desktop.task.done, true);
  assert.equal(w.desktop.task.name, 'shred');
  // a reset halfway through the whir: no page, the print job still open on the computer and still sent
  const v = world();
  v.desktop.nextTask('print'); v.desktop.clickPrint(); v.game.walker.posture = 'standing';
  v.use('printer'); v.run(0.4); v.errand.reset(); v.run(0.1);
  assert.equal(v.errand.hand, false);
  assert.equal(v.errand.state.mode, 'waiting', 'the job is still on the computer, so it waits at the printer');
});

test('the shredder before the desktop has put Shred the report. up still finishes it', () => {
  const w = world();
  w.desktop.nextTask('print'); w.desktop.clickPrint(); w.game.walker.posture = 'standing';
  w.use('printer'); w.run(TIMES.whir + TIMES.lift + 0.05);
  // something put the print task back on its way out (as if the desktop had not opened shred yet)
  w.desktop.nextTask('print'); w.desktop.finishTask('print');
  assert.equal(w.errand.state.mode, 'carrying');
  w.use('shredder'); w.run(TIMES.feed + 0.05);
  assert.equal(w.desktop.task.name, 'shred');
  assert.equal(w.desktop.task.done, true);
});

test('update is cheap: a minute of frames with a job waiting takes a few milliseconds', () => {
  const w = world();
  w.desktop.nextTask('print'); w.desktop.clickPrint();
  const t0 = performance.now();
  w.run(60);
  const ms = performance.now() - t0;
  assert.ok(ms < 40, ms.toFixed(2) + ' ms for 3600 frames');
  assert.ok(w.props.calls.length < 120, 'the room is only told when something changes: ' + w.props.calls.length);
});
