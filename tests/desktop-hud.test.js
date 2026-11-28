// Lane D: the HUD at the office desk (src/ui/hud-words.js OFFICE_CONTROLS; the panel itself is proved in
// tests/desktop-smoke.eval.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CONTROLS } from '../src/ui/hud-words.js';

test('the office controls panel says exactly what the contract asks', () => {
  assert.deepEqual(OFFICE_CONTROLS.map(r => r.keys[0] + ': ' + r.action), ['Mouse: use the computer', 'Drag: look around']);
});
