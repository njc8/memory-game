// Lane D: the HUD in the office (src/ui/hud-words.js OFFICE_CONTROLS; the panel itself is proved in
// tests/desktop-smoke.eval.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CONTROLS, officeControls, controlLine } from '../src/ui/hud-words.js';

test('seated, the office controls panel says exactly what the contract asks', () => {
  assert.deepEqual(OFFICE_CONTROLS.seated.map(controlLine), ['Mouse: use the computer', 'W A S D: stand up']);
});

test('standing, it says the island\'s controls and how to sit down again', () => {
  assert.deepEqual(OFFICE_CONTROLS.standing.map(controlLine), ['W A S D: walk', 'Mouse: look', 'Click: use', 'Click your chair: sit down']);
});

test('the panel follows the posture, and anything that is not standing is seated', () => {
  assert.equal(officeControls('standing'), OFFICE_CONTROLS.standing);
  for (const p of ['seated', undefined, null, 'rising']) assert.equal(officeControls(p), OFFICE_CONTROLS.seated);
});

test('while you cannot get up, the panel does not say how to', () => {
  // the story has locked the chair (the opening), or the camera is being moved for you
  assert.deepEqual(officeControls('seated', false).map(controlLine), ['Mouse: use the computer']);
  assert.equal(officeControls('seated', true), OFFICE_CONTROLS.seated);
  assert.equal(officeControls('standing', false), OFFICE_CONTROLS.standing, 'on your feet nothing is held back');
});

test('every row has keys to draw and something they do', () => {
  for (const r of [...OFFICE_CONTROLS.seated, ...OFFICE_CONTROLS.standing]) {
    assert.ok(Array.isArray(r.keys) && r.keys.length > 0 && r.keys.every(k => typeof k === 'string' && k.length > 0));
    assert.ok(r.action.length > 2);
    assert.ok(!controlLine(r).includes('\u2014'));
  }
});
