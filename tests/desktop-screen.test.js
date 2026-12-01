// Lane D: what the computer's screen says it is showing (src/office/desktop-screen.js). The sequences each
// arrival goes through in a real page are checked in tests/desktop-smoke.eval.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCREEN_MODES, screenModeOf, soakOrigin } from '../src/office/desktop-screen.js';

// The modes a run of states goes through, as desktop:screen would say them (only the changes).
const said = states => states.map(screenModeOf).filter((m, i, all) => i === 0 || m !== all[i - 1]);

test('four modes, and the grey desktop is the rest state', () => {
  assert.deepEqual(SCREEN_MODES, ['work', 'dot', 'dark', 'island']);
  assert.equal(screenModeOf(), 'work');
  assert.equal(screenModeOf({}), 'work');
  for (const island of [false, true]) for (const blackout of [false, true]) for (const dot of [false, true]) for (const hold of [false, true]) {
    assert.ok(SCREEN_MODES.includes(screenModeOf({ island, blackout, dot, hold })));
  }
});

test('the dot, the blackout, and the dark an arrival holds', () => {
  assert.equal(screenModeOf({ dot: true }), 'dot');
  assert.equal(screenModeOf({ blackout: true }), 'dark');
  assert.equal(screenModeOf({ hold: true }), 'dark');
  assert.equal(screenModeOf({ blackout: true, dot: true }), 'dark', 'every light in the building is out, the dot too');
  assert.equal(screenModeOf({ dot: true, hold: true }), 'dot', 'the first arrival holds the dark round its dot');
});

test('once a soak has started the screen is the island, whatever was on it', () => {
  for (const s of [{}, { dot: true }, { blackout: true }, { hold: true }, { dot: true, hold: true }]) assert.equal(screenModeOf({ ...s, island: true }), 'island');
});

test('each arrival says its modes in order, and closing the game says work again', () => {
  // 1. the first colour: the story's dot, the arrival holds the dark, the dot blooms, the dark is let go
  assert.deepEqual(said([{}, { dot: true }, { dot: true, hold: true }, { dot: true, hold: true, island: true }, { island: true }]), ['work', 'dot', 'island']);
  // 2. the painted page, 3. the spreadsheet, 5. the morning: straight from the grey desktop
  assert.deepEqual(said([{}, {}, { island: true }, { island: true }]), ['work', 'island']);
  // 4. the dark: the story's blackout, the dark the arrival holds after it, the paint, the soak
  assert.deepEqual(said([{}, { blackout: true }, { blackout: true, hold: true }, { hold: true }, { hold: true, island: true }, { island: true }]), ['work', 'dark', 'island']);
  // ... and with no blackout from the story the arrival goes dark by itself
  assert.deepEqual(said([{}, { hold: true }, { hold: true, island: true }, { island: true }]), ['work', 'dark', 'island']);
  // "Back to work.": the island until the colour has drained, then the grey desktop
  assert.deepEqual(said([{ island: true }, { island: true }, {}]), ['island', 'work']);
  // a blackout that comes and goes on the grey desktop
  assert.deepEqual(said([{}, { blackout: true }, {}]), ['work', 'dark', 'work']);
});

test('a soak starts where its map does: u from the left, v from the bottom', () => {
  assert.deepEqual(soakOrigin({ kind: 'bloom' }), { u: 0.5, v: 0.5 }, 'the dot in the middle');
  assert.deepEqual(soakOrigin(), { u: 0.5, v: 0.5 });
  const page = soakOrigin({ kind: 'bloom', x: 0.5, y: 0.52, w: 0.1, h: 0.08 });
  assert.ok(Math.abs(page.u - 0.5) < 1e-9 && Math.abs(page.v - 0.48) < 1e-9, 'the page sits a little below the middle');
  const grid = soakOrigin({ kind: 'bloom', x: 0.62, y: 0.3 });
  assert.ok(Math.abs(grid.u - 0.62) < 1e-9 && Math.abs(grid.v - 0.7) < 1e-9, 'a grid high on the screen is high in v');
  assert.deepEqual(soakOrigin({ kind: 'streaks' }), { u: 0.5, v: 1 }, 'paint runs down from the top edge');
  assert.deepEqual(soakOrigin({ kind: 'even' }), { u: 0.5, v: 0.5 });
  for (const spec of [{ x: -3, y: 9 }, { x: NaN, y: NaN }, { x: 2, y: -1 }]) { const o = soakOrigin(spec); assert.ok(o.u >= 0 && o.u <= 1 && o.v >= 0 && o.v <= 1, JSON.stringify(o)); }
});
