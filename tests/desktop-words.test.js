// Lane D: the words on the grey computer (src/office/desktop-words.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/office/desktop-words.js';

const allStrings = () => {
  const out = [];
  const walk = v => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(Object.values(T).filter(v => typeof v !== 'function'));
  for (let r = 0; r < 6; r++) {
    walk(T.inboxRound(r, r)); walk(T.filesRound(r)); walk(T.restoreRound(r)); walk(T.approveRound(r));
    for (const n of [...T.TASKS, ...T.STAGED, ...T.ERRANDS]) out.push(T.todoLine(n, r));
    out.push(T.savedMore(r), T.todoMore(r), T.syncPercent(-r / 10));
  }
  return out;
};

test('no em dashes anywhere on the computer', () => {
  for (const s of allStrings()) assert.ok(!s.includes('—'), s);
});

test('the tasks come round in the spec order, and restoring follows archiving', () => {
  assert.deepEqual(T.TASKS, ['inbox', 'stamp', 'calendar', 'files', 'restore', 'policy', 'timesheet', 'approve', 'survey', 'compress', 'captcha', 'notifications', 'training']);
  for (const n of [...T.TASKS, ...T.STAGED, ...T.ERRANDS]) assert.ok(T.todoLine(n).length > 5, n);
  assert.equal(T.taskAfter('files'), 'restore');
  assert.equal(T.taskAfter('training'), 'inbox', 'the round never ends');
  assert.equal(T.taskAfter(null, null), 'inbox', 'the first task of the day');
});

test('the spreadsheet and Sync are asked for by name and never move the round', () => {
  assert.deepEqual(T.STAGED, ['sheet', 'sync']);
  for (const n of T.STAGED) { assert.ok(!T.TASKS.includes(n)); assert.ok(T.isTask(n) && !T.isErrand(n)); }
  assert.equal(T.taskAfter('sheet', 'policy'), 'timesheet', 'after the spreadsheet the round goes on from where it was');
  assert.equal(T.taskAfter('sync', 'survey'), 'compress');
});

test('the errands are asked for by name: shredding follows printing, then the round picks up where it stopped', () => {
  assert.deepEqual(T.ERRANDS, ['print', 'shred']);
  for (const n of T.ERRANDS) { assert.ok(!T.TASKS.includes(n), n + ' never comes round by itself'); assert.ok(T.isTask(n) && T.isErrand(n)); }
  assert.ok(T.isTask('inbox') && !T.isErrand('inbox') && !T.isTask('lunch'));
  // nothing in the round leads to an errand, so a desktop nobody is directing never waits on one
  let n = null;
  for (let i = 0; i < 30; i++) { n = T.taskAfter(n, n); assert.ok(!T.isErrand(n), n); }
  assert.equal(T.taskAfter('print', 'sheet'), 'shred');
  assert.equal(T.taskAfter('shred', 'calendar'), 'files');
  assert.equal(T.taskAfter('shred', null), 'inbox');
});

test('the errand windows say what to do and where, and the break says exactly what the spec says', () => {
  assert.equal(T.PRINT.head, 'Print the report.');
  assert.equal(T.SHRED.head, 'Shred the report.');
  // the print dialog (docs/PHASE5.md "The errand as it should feel"): the document, the printer, Copies 1,
  // a Print button, and where the job went once it is clicked
  assert.equal(T.PRINT.file, 'Q3_report_FINAL.pdf, 1 page');
  assert.equal(T.PRINT.where, 'PRN-04-B, back wall');
  assert.equal(T.PRINT.copies, '1');
  assert.equal(T.PRINT.button, 'Print');
  assert.equal(T.PRINT.sent, 'Sent to PRN-04-B. Collect it from the printer.');
  assert.equal(T.PRINT.done, 'Collected.');
  assert.equal(T.SHRED.done, 'Shredded.');
  assert.match(T.SHRED.where, /filing cabinets/);
  assert.ok(!('button' in T.SHRED), 'the shred request has nothing to click');
  for (const w of [T.PRINT, T.SHRED]) for (const v of Object.values(w)) assert.ok(!v.includes('\u2014'), 'no em dash: ' + v);
  assert.equal(T.BREAK.head, 'Mandatory movement break');
  assert.equal(T.BREAK.text, 'You have been seated for 4 hours. Walk to the water cooler and back.');
  assert.deepEqual(T.BREAK.keys, ['W', 'A', 'S', 'D']);
  assert.match(T.BREAK.no, /cannot be dismissed/);
});

test('the menu bar corner, and the one flat line every finished task gets', () => {
  assert.equal(T.MENU.clock, 'Tue 11:56');
  assert.ok(!('day' in T.MENU), 'no day counter: the office is a feeling, not a number of years');
  assert.equal(T.SAVED, 'Saved.');
  assert.equal(T.savedMore(T.TODO_MORE_STEP), '2 tasks added.');
  assert.equal(T.TODO_MORE_STEP, 2);
});

test('restore asks for exactly the files that round of archiving put away', () => {
  for (let r = 0; r < 5; r++) {
    const back = T.restoreRound(r);
    assert.deepEqual(back.finals, T.filesRound(r).finals);
    assert.equal(back.others.length, 2);
    assert.ok(back.others.every(n => !/FINAL/.test(n)), 'nothing else in Archive is called FINAL');
  }
  assert.match(T.RESTORE.ask, /restore the FINAL files from Archive/);
  assert.equal(T.todoLine('restore', 0), 'Restore the FINAL files');
  assert.equal(T.todoLine('restore', 1), 'Restore the FINAL_v3 files');
});

test('the inbox: twelve emails a round, the spec subjects first, and the stage adds one strange one', () => {
  const first = T.inboxRound(0, 0);
  assert.equal(first.length, T.INBOX_COUNT);
  const subjects = first.map(m => m.subject);
  for (const s of ['Re: Re: Fwd: quick sync', 'Please ignore previous email', 'Updated: Updated agenda']) assert.ok(subjects.includes(s), s);
  assert.notDeepEqual(T.inboxRound(1, 0).map(m => m.subject), subjects, 'rounds differ');
  const strange = T.inboxRound(0, 3).map(m => m.subject);
  assert.ok(strange.includes('There is a sheep in the car park'));
  assert.equal(strange.length, T.INBOX_COUNT);
  assert.equal(T.inboxHead(12), 'Inbox (12)');
  assert.equal(T.inboxHead(0), 'Inbox');
});

test('the files: the spec names first, then new versions every round', () => {
  assert.deepEqual(T.filesRound(0).finals, ['FINAL.doc', 'FINAL_v2.doc', 'FINAL_v2_REAL.doc']);
  const r1 = T.filesRound(1).finals;
  assert.equal(r1.length, 3);
  assert.ok(r1.every(n => n.startsWith('FINAL_v3')));
  assert.equal(T.filesRound(2).others.length, 2);
});

test('approve: three dialogs deep, each approving the one before', () => {
  for (let r = 0; r < 5; r++) {
    const a = T.approveRound(r);
    assert.equal(a.dialogs.length, 3);
    assert.match(a.dialogs[0].text, /approval/);
    assert.match(a.done, /^Approved\./);
  }
});

test('sync fills, goes backwards, then finishes', () => {
  const total = T.syncLength();
  assert.ok(total >= 10 && total <= 20, 'sync takes ' + total + ' s');
  let peak = 0, dipped = false, prev = 0;
  for (let t = 0; t < total; t += 0.05) {
    const s = T.syncAt(t);
    if (s.p > peak) peak = s.p;
    if (s.p < prev - 1e-6) dipped = true;
    prev = s.p;
  }
  assert.ok(peak > 0.9 && dipped, 'it goes backwards after nearly finishing');
  const end = T.syncAt(total + 0.01);
  assert.equal(end.done, true);
  assert.equal(end.p, 1);
  assert.equal(T.syncPercent(0.415), '42%');
});

test('the sync bar can be read below zero', () => {
  assert.equal(T.syncPercent(0), '0%');
  assert.equal(T.syncPercent(-0.004), '0%', 'never "-0%"');
  assert.equal(T.syncPercent(-0.126), '-13%');
  assert.equal(T.syncPercent(1.4), '100%');
  assert.ok(T.SYNC_BELOW_RATE > 0 && T.SYNC_BELOW_RATE < 0.2);
});

test('captcha: nine tiles, three or four spreadsheets, the same deal for the same round', () => {
  for (let r = 0; r < 8; r++) {
    const tiles = T.captchaRound(r, 0);
    assert.equal(tiles.length, 9);
    const yes = tiles.filter(k => T.TILES[k]).length;
    assert.ok(yes === 3 || yes === 4, 'round ' + r + ': ' + yes);
    assert.deepEqual(T.captchaRound(r, 0), tiles);
    for (const k of tiles) assert.ok(k in T.TILES, k);
  }
  assert.ok(T.captchaRound(0, 3).includes('sheep') || T.captchaRound(1, 3).includes('sheep') || T.captchaRound(2, 3).includes('sheep'));
});

test('the spreadsheet: column F starts empty, the other columns are full', () => {
  for (let r = 0; r < T.SHEET_ROWS; r++) {
    assert.equal(T.sheetValue(T.SHEET_F, r), '');
    for (let c = 0; c < T.SHEET_COLS; c++) if (c !== T.SHEET_F) assert.ok(T.sheetValue(c, r).length > 0, c + ',' + r);
  }
  assert.equal(T.colName(T.SHEET_F), 'F');
});

test('every spreadsheet value fits its cell: four characters, or a region name in column A', () => {
  for (let r = 0; r < T.SHEET_ROWS; r++) for (let c = 1; c < T.SHEET_COLS; c++) {
    const v = T.sheetValue(c, r);
    assert.ok(v.length <= 5 && (v.length <= 4 || v === '#REF!'), c + ',' + r + ' ' + v);
  }
});
