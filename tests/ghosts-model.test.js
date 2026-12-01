// The ghosts' pure part (src/parkour/ghost-model.js) and the choices ghosts.js makes before drawing anything:
// the figure, the walk and the fades, the words, who else made it, your name, and where the relay is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { MODELS } from '../src/entities/models.js';
import { GHOST, figureArrays, linearRgb, newGhost, stepGhost, nameAlpha, nameScale, othersText, createFinishers, finishLine, FINISHED } from '../src/parkour/ghost-model.js';

// ghosts.js imports three.js by its bare name (the browser's import map): point it at the vendored copy
const canHook = typeof nodeModule.registerHooks === 'function';
let G = null;
if (canHook) {
  const three = new URL('../vendor/three.module.js', import.meta.url).href;
  nodeModule.registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: three, shortCircuit: true } : next(spec, ctx)) });
  G = await import('../src/parkour/ghosts.js');
}
const needsHook = { skip: canHook ? false : 'this node cannot map the bare "three" import (needs module.registerHooks)' };

test('the ghost is the game\'s own player figure, every face wound outward', () => {
  const F = figureArrays();
  const boxes = MODELS.player.boxes;
  assert.equal(F.pos.length / 3, boxes.length * 24);
  assert.equal(F.idx.length / 3, boxes.length * 12);
  // every triangle faces along its normal (front faces outside), so the depth pass keeps the outer skin
  for (let t = 0; t < F.idx.length; t += 3) {
    const [a, b, c] = [F.idx[t], F.idx[t + 1], F.idx[t + 2]].map(i => [F.pos[i * 3], F.pos[i * 3 + 1], F.pos[i * 3 + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const i = F.idx[t];
    assert.ok(n[0] * F.nrm[i * 3] + n[1] * F.nrm[i * 3 + 1] + n[2] * F.nrm[i * 3 + 2] > 0, 'triangle ' + t / 3 + ' faces inward');
  }
  // feet on the ground, head at a person's height, facing -Z (the eyes are on the -Z side)
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < F.pos.length; i += 3) { minY = Math.min(minY, F.pos[i]); maxY = Math.max(maxY, F.pos[i]); }
  assert.ok(Math.abs(minY) < 1e-6 && maxY > 1.8 && maxY < 1.95, minY + '..' + maxY);
  // the parts the walk turns, and the scarf that takes the dye
  const parts = new Set(F.part);
  for (const p of [0, 1, 2, 3, 6, 7]) assert.ok(parts.has(p), 'part ' + p);
  assert.ok(F.dye.some(d => d === 1) && F.dye.some(d => d === 0));
  assert.deepEqual(F.pivots[1], MODELS.player.pivots[1]);
  assert.equal(F.pivots.length, 9);
  // colours are linear, as three.js's colour management makes them
  const [r] = linearRgb('#ffffff'), [k] = linearRgb('#000000'), [m] = linearRgb('#808080');
  assert.equal(r, 1); assert.equal(k, 0); assert.ok(Math.abs(m - 0.2158) < 0.001);
});

test('a ghost fades in, walks with its pace, never strides across a teleport, and fades out', () => {
  const g = newGhost('p2'), eye = { x: 0, y: 30, z: -20 };
  const at = x => ({ x, y: 28, z: 0, yaw: 0, pitch: 0.3 });
  stepGhost(g, at(0), 1 / 60, eye);
  assert.ok(g.alpha > 0 && g.alpha < 0.1, 'appears gently: ' + g.alpha);
  let x = 0;
  for (let i = 0; i < 60; i++) { x += 4.3 / 60; stepGhost(g, at(x), 1 / 60, eye); }
  assert.equal(g.alpha, 1, 'fully there after ' + GHOST.fadeIn + ' s');
  assert.ok(g.speed > 4 && g.speed < 4.6, 'walking pace read from its movement: ' + g.speed);
  assert.ok(g.amp > 0.6, 'legs swing: ' + g.amp);
  assert.ok(g.head > 0.25, 'head follows the look up');
  // standing still: the swing settles
  for (let i = 0; i < 60; i++) stepGhost(g, at(x), 1 / 60, eye);
  assert.ok(g.amp < 0.05);
  // back to a checkpoint 30 m away: no running stride for that
  stepGhost(g, at(x + 30), 1 / 60, eye);
  assert.ok(g.speed < 0.1, 'a teleport is not a sprint: ' + g.speed);
  // it left: fades over fadeOut, at its last place
  g.gone = true;
  for (let i = 0; i < Math.ceil(GHOST.fadeOut * 60) + 1; i++) stepGhost(g, null, 1 / 60, eye);
  assert.equal(g.fade, 0);
  assert.equal(g.alpha, 0);
});

test('a ghost walking into your view fades out instead of filling it', () => {
  const g = newGhost('p2');
  for (let i = 0; i < 60; i++) stepGhost(g, { x: 5, y: 0, z: 0, yaw: 0, pitch: 0 }, 1 / 60, { x: 0, y: 1, z: 0 });
  assert.equal(g.alpha, 1);
  stepGhost(g, { x: 0.3, y: 0, z: 0, yaw: 0, pitch: 0 }, 1 / 60, { x: 0, y: 1, z: 0 });
  assert.equal(g.alpha, 0, 'inside your own body it does not show');
  stepGhost(g, { x: 1.4, y: 0, z: 0, yaw: 0, pitch: 0 }, 1 / 60, { x: 0, y: 1, z: 0 });
  assert.ok(g.alpha > 0.2 && g.alpha < 0.8, 'half there at arm\'s length: ' + g.alpha);
});

test('names fade with distance and shrink a little', () => {
  assert.equal(nameAlpha(3), 1);
  assert.equal(nameAlpha(GHOST.names[0]), 1);
  assert.ok(nameAlpha(28) > 0.2 && nameAlpha(28) < 0.8);
  assert.equal(nameAlpha(GHOST.names[1] + 1), 0);
  assert.equal(nameScale(0), 1);
  assert.ok(nameScale(40) >= 17 / 30 - 1e-9 && nameScale(10) < 1);
});

test('the words under the clock', () => {
  assert.equal(othersText(0), '');
  assert.equal(othersText(1), '1 other climbing');
  assert.equal(othersText(3), '3 others climbing');
  assert.ok(!/\u2014/.test(othersText(2) + FINISHED.heading + FINISHED.more(2) + FINISHED.noTime));
});

test('who else made it: only finishes you saw happen, best time kept, fastest first', () => {
  const F = createFinishers();
  const peers = new Map();
  const put = (id, name, done, time = null) => peers.set(id, { name, done, time });
  put('a', 'Ada', true, 60);                 // already at the top when you came: not "while you were here"
  put('b', 'Bo', false);
  put('c', 'Cy', false);
  assert.equal(F.see(peers), false);
  assert.equal(F.list.length, 0);
  put('b', 'Bo', true, 75.2);
  assert.equal(F.see(peers), true);
  assert.deepEqual(F.list.map(f => f.name), ['Bo']);
  put('c', 'Cy', true, null);                // sent no time
  F.see(peers);
  put('b', 'Bo', false); F.see(peers);       // climbs again
  put('b', 'Bo', true, 58.1); F.see(peers);  // faster: kept
  put('b', 'Bo', false); F.see(peers);
  put('b', 'Bo', true, 90); F.see(peers);    // slower: the best stays
  assert.deepEqual(F.list.map(f => [f.name, f.time]), [['Bo', 58.1], ['Cy', null]]);
  assert.equal(finishLine(F.list[0]), '0:58.1');
  assert.equal(finishLine(F.list[1]), FINISHED.noTime);
  // someone who left and comes back already done finished while away
  peers.delete('a'); F.see(peers);
  put('a', 'Ada', true, 50); assert.equal(F.see(peers), false);
  const v = F.version;
  F.see(peers);
  assert.equal(F.version, v, 'nothing new, nothing redrawn');
});

test('your name: the URL\'s, else Multiplayer\'s, else a plain one', needsHook, () => {
  const store = v => ({ getItem: k => (k === G.NAME_KEY ? v : null) });
  assert.equal(G.climberName({ launch: { name: ' Sam ' } }, store('Ada')), 'Sam');
  assert.equal(G.climberName({ launch: { name: null } }, store('Ada')), 'Ada');
  assert.equal(G.climberName({ launch: {} }, store(null)), G.NO_NAME);
  assert.equal(G.climberName({}, { getItem() { throw new Error('blocked'); } }), G.NO_NAME);
  assert.equal(G.NAME_KEY, 'memory-game-name');
});

test('the relay: the URL\'s, else this server\'s own, else config.net.relay, else none (and never a throw)', needsHook, async () => {
  globalThis.location = { protocol: 'http:', host: 'localhost:8151', href: 'http://localhost:8151/?mode=parkour' };
  try {
    assert.equal(await G.findRelay({ config: { net: { relay: null } } }, async () => true), 'ws://localhost:8151/relay');
    assert.equal(await G.findRelay({ config: { net: { relay: null } } }, async () => false), null);
    assert.equal(await G.findRelay({ config: { net: { relay: 'wss://far.example/relay' } } }, async () => false), 'wss://far.example/relay');
    assert.equal(await G.findRelay({ config: {} }, async () => { throw new Error('offline'); }), null);
    // the URL's &relay= wins, with no probe at all
    let asked = 0;
    const probe = async () => { asked++; return true; };
    assert.equal(await G.findRelay({ launch: { relay: 'loopback' }, config: {} }, probe), 'loopback');
    assert.equal(await G.findRelay({ launch: { relay: 'relay.example.org' }, config: {} }, probe), 'ws://relay.example.org/relay');
    assert.equal(asked, 0);
  } finally { delete globalThis.location; }
});
