// Lane chores-b: the words of the new chores, set B (src/office/chores-b-words.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/office/chores-b-words.js';
import { todoLine } from '../src/office/desktop-words.js';

const allStrings = () => {
  const out = [];
  const walk = v => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(Object.values(B).filter(v => typeof v !== 'function'));
  for (let r = 0; r < 8; r++) {
    walk(B.surveyRound(r)); walk(B.compressRound(r)); walk(B.notesRound(r)); walk(B.trainRound(r));
    out.push(B.surveyPage(r, 2), B.trainSlide(r, 5), B.notesMore(r), B.compressSaved(r / 10), B.compressSize(r / 3));
  }
  return out;
};

test('no em dashes anywhere in set B', () => {
  const all = allStrings();
  assert.ok(all.length > 150);
  for (const s of all) assert.ok(!s.includes('\u2014'), s);
});

test('every chore has its Today line, and the desktop reads it', () => {
  assert.deepEqual(B.CHORES_B_NAMES, ['survey', 'compress', 'notifications', 'training']);
  assert.equal(B.TODO_B.survey, 'Answer the satisfaction survey');
  assert.equal(B.TODO_B.compress, 'Get the attachment under 2 MB');
  assert.equal(B.TODO_B.notifications, 'Clear your notifications');
  assert.equal(B.TODO_B.training, 'Finish mandatory training, module 7');
  for (const n of B.CHORES_B_NAMES) for (let r = 0; r < 4; r++) assert.equal(todoLine(n, r), B.TODO_B[n], n);
});

test('the compress sizes fall every time and end below 2 MB, in every round', () => {
  const first = B.compressRound(0).sizes;
  assert.deepEqual(first, [4.82, 3.91, 3.2, 2.64, 2.27, 2.06, 2.01, 2.0, 1.99], 'the spec list');
  for (let r = 0; r < 8; r++) {
    const s = B.compressRound(r).sizes;
    assert.equal(s.length, first.length, 'the same number of clicks every round');
    for (let i = 1; i < s.length; i++) {
      assert.ok(s[i] < s[i - 1], 'round ' + r + ' step ' + i + ' falls');
      if (i > 1) assert.ok(s[i - 1] - s[i] < s[i - 2] - s[i - 1] + 1e-9, 'round ' + r + ' step ' + i + ' saves less than the last');
    }
    assert.ok(s[s.length - 1] < 2, 'ends under 2 MB');
    assert.ok(s.slice(0, -1).every(v => v >= 2), 'only the last one is under 2 MB');
    assert.ok(s[0] > 4, 'starts well over');
  }
  assert.equal(B.compressSize(2), '2.00 MB');
  assert.equal(B.compressSaved(0.91), 'Compressed. Saved 0.91 MB.');
});

test('the survey has five statements, then three, and every round asks other ones', () => {
  for (let r = 0; r < 8; r++) {
    const [a, b] = B.surveyRound(r);
    assert.equal(a.length, 5); assert.equal(b.length, 3);
    assert.equal(new Set([...a, ...b]).size, 8, 'no statement twice in one survey');
  }
  const firsts = [0, 1, 2, 3].map(r => B.surveyRound(r)[0][0]);
  assert.equal(new Set(firsts).size, 4, 'rounds 0 to 3 open differently');
  assert.equal(B.surveyRound(0)[0][0], 'I feel informed about changes to how changes are communicated.');
});

test('ten notifications, newest first, other ones each round, and the last one is always the same', () => {
  for (let r = 0; r < 8; r++) {
    const n = B.notesRound(r);
    assert.equal(n.length, B.NOTES_COUNT);
    assert.equal(new Set(n.map(x => x.text)).size, 10, 'no notification twice');
    assert.equal(n[0].when, 'now');
    for (const x of n) assert.ok(x.app && x.text && x.when);
  }
  assert.equal(B.notesRound(0)[0].text, 'Reminder: you have 1 reminder');
  const sets = [0, 1, 2, 3].map(r => B.notesRound(r).map(x => x.text).join('|'));
  assert.equal(new Set(sets).size, 4);
  assert.equal(B.NOTES_LAST[1], 'You have cleared all notifications.');
});

test('training: five slides of a heading and two bullets, one question the slides answer, other ones each round', () => {
  for (let r = 0; r < 8; r++) {
    const t = B.trainRound(r);
    assert.equal(t.slides.length, B.TRAIN_SLIDES);
    for (const s of t.slides) { assert.ok(s.head); assert.equal(s.bullets.length, 2); }
    assert.equal(t.answers.length, 3);
    assert.ok(t.right >= 0 && t.right < 3);
  }
  const qs = [0, 1, 2, 3].map(r => B.trainRound(r));
  assert.equal(new Set(qs.map(t => t.question)).size, 4, 'four questions for rounds 0 to 3');
  assert.equal(new Set(qs.map(t => t.right)).size, 3, 'the right answer is not always in the same place');
  assert.equal(new Set(qs.map(t => t.slides[0].head)).size, 4, 'each round opens on another slide');
  // the question is about something on one of that round's slides
  const topic = { 0: 'Reply all', 1: 'Attachments', 2: 'Subject lines', 3: 'Out of office' };
  for (const r of [0, 1, 2, 3]) assert.ok(qs[r].slides.some(s => s.head === topic[r]), 'round ' + r);
  assert.ok(B.TRAIN_WAIT >= 1.5);
});
