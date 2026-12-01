// The creature drawings as data: every box is well formed, sits on a part the shader knows, turns about a
// pivot where it turns at all, and stays near the body box its type collides with (lane E2's TYPES).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, TILES, cornersOf } from '../src/entities/models.js';
import { TYPES } from '../src/entities/types.js';
import { SKIN } from '../src/player/hand-blocktex.js';

// How far a drawing may leave its body box: a cow's head and a spider's legs reach out sideways, horns and
// a tilted head stand a little proud, a dragged foot dips a hair into the ground.
const SIDE = 0.65, ABOVE = 0.25, BELOW = 0.05;

const boundsOf = boxes => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (const c of cornersOf(b)) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); }
  return { lo, hi };
};
const lowest = b => Math.min(...cornersOf(b).map(c => c[1]));

test('every model is well formed', () => {
  for (const [type, M] of Object.entries(MODELS)) {
    assert.ok(Number.isInteger(M.armMode) && M.armMode >= 0 && M.armMode <= 4, type + ': arm mode');
    assert.ok(M.outline > 0 && M.outline < 0.08, type + ': outline thickness');
    assert.ok(M.boxes.length > 0, type + ': has boxes');
    for (const b of M.boxes) {
      const where = type + ' box at ' + JSON.stringify(b.c);
      assert.ok(Number.isInteger(b.p) && b.p >= 0 && b.p <= 8, where + ': part ' + b.p);
      assert.ok(b.s.length === 3 && b.s.every(v => Number.isFinite(v) && v > 0), where + ': size');
      assert.ok(b.c.length === 3 && b.c.every(Number.isFinite), where + ': centre');
      assert.match(b.col, /^#[0-9a-f]{6}$/i, where + ': colour');
      assert.ok(Number.isInteger(b.tile) && b.tile >= 0 && b.tile < TILES, where + ': tile ' + b.tile);
      assert.ok(b.olw > 0 && b.olw <= 1, where + ': outline weight');
      if (b.rot) assert.ok(b.rot.length === 3 && b.rot.every(Number.isFinite), where + ': rotation');
    }
  }
});

test('a part that turns has a pivot to turn about', () => {
  for (const [type, M] of Object.entries(MODELS)) {
    for (const b of M.boxes) {
      const leg = b.p >= 2 && b.p <= 5, arm = b.p === 6 || b.p === 7;
      // a spider's legs slide their feet; arms hang still in arm mode 4
      const turns = b.p === 1 || b.p === 8 || (leg && !M.gait) || (arm && !M.gait && M.armMode < 4);
      if (turns) assert.ok(M.pivots[b.p] && M.pivots[b.p].length === 3 && M.pivots[b.p].every(Number.isFinite), type + ': part ' + b.p + ' needs a pivot');
    }
  }
});

test('every drawing stays near the body box of its type', () => {
  for (const [type, M] of Object.entries(MODELS)) {
    const T = TYPES[type];
    assert.ok(T, type + ': has a body box in TYPES');
    if (T.kind === 'projectile') continue;           // an arrow is centred on its middle
    const { lo, hi } = boundsOf(M.boxes);
    const say = type + ' ' + JSON.stringify({ lo: lo.map(v => +v.toFixed(2)), hi: hi.map(v => +v.toFixed(2)), hw: T.hw, h: T.h });
    assert.ok(lo[0] >= -T.hw - SIDE && hi[0] <= T.hw + SIDE, say + ': too wide');
    assert.ok(lo[2] >= -T.hw - SIDE && hi[2] <= T.hw + SIDE, say + ': too long');
    assert.ok(lo[1] >= -BELOW, say + ': below the ground');
    assert.ok(hi[1] <= T.h + ABOVE, say + ': too tall');
    assert.ok(hi[1] >= T.h * 0.7, say + ': much shorter than the box you hit');
    // the parts that never move (the body) are what a click should land on
    const core = boundsOf(M.boxes.filter(b => b.p === 0 || b.p === 8));
    assert.ok(core.lo[0] >= -T.hw - 0.12 && core.hi[0] <= T.hw + 0.12, say + ': the body is wider than its box');
  }
});

test('the night creatures all have a drawing', () => {
  for (const type of ['zombie', 'skeleton', 'spider', 'blot']) assert.ok(MODELS[type], type);
  for (const type of Object.keys(TYPES)) assert.ok(MODELS[type], 'TYPES.' + type + ' has no model');
});

test('the spider has eight legs in two alternating sets', () => {
  const M = MODELS.spider, G = M.gait;
  assert.ok(G && G.hip < G.knee && G.knee < G.foot && G.stride > 0 && G.lift > 0 && G.drop > 0 && G.fling > 0, 'gait numbers');
  // the two sets the shader steps in opposite phase
  const SET = { 2: 'a', 5: 'a', 7: 'a', 3: 'b', 4: 'b', 6: 'b' };
  const feet = M.boxes.filter(b => b.p >= 2 && b.p <= 7 && lowest(b) < 0.06)
    .map(b => { const tip = cornersOf(b).reduce((m, c) => (c[1] < m[1] ? c : m)); return { set: SET[b.p], x: tip[0], z: tip[2] }; });
  assert.equal(feet.length, 8, 'eight feet on the ground');
  for (const side of [-1, 1]) {
    const row = feet.filter(f => Math.sign(f.x) === side).sort((a, b) => a.z - b.z);
    assert.equal(row.length, 4, 'four legs a side');
    for (let i = 1; i < 4; i++) assert.notEqual(row[i].set, row[i - 1].set, 'neighbours on a side step in turn');
    for (const f of row) assert.ok(Math.abs(f.x) <= G.foot + 0.05 && Math.abs(f.x) > G.knee, 'a foot lies beyond the knee, within the gait reach');
  }
  const left = feet.filter(f => f.x < 0).sort((a, b) => a.z - b.z), right = feet.filter(f => f.x > 0).sort((a, b) => a.z - b.z);
  for (let i = 0; i < 4; i++) assert.notEqual(left[i].set, right[i].set, 'partners across the body step in turn');
  // every leg rises to a knee above the body's back before it comes down
  const knees = M.boxes.filter(b => b.p >= 2 && b.p <= 7 && !b.rot);
  assert.equal(knees.length, 8);
  for (const k of knees) assert.ok(k.c[1] > G.hipY + 0.2, 'knee above the hip');
  // low and wide
  const { lo, hi } = boundsOf(M.boxes);
  assert.ok(hi[0] - lo[0] > 2 * (hi[1] - lo[1]), 'wider than twice its height');
});

test('the blot is a body on four short legs that can swell', () => {
  const M = MODELS.blot;
  assert.ok(M.swell >= 1.4 && M.swell <= 1.6, 'swells to about one and a half times');
  assert.ok(M.wobble > 0, 'wobbles');
  assert.ok(M.pivots[8], 'swells about a point');
  for (const p of [2, 3, 4, 5]) {
    const legs = M.boxes.filter(b => b.p === p);
    assert.equal(legs.length, 1, 'one leg on part ' + p);
    assert.ok(legs[0].s[1] <= 0.35, 'a short leg');
  }
  assert.equal(M.boxes.filter(b => b.p === 1).length, 0, 'no head, so no face');
  assert.ok(M.boxes.filter(b => b.p === 8).length >= 4, 'the body is the part that swells');
  // swollen, it still stands on the ground rather than sinking through it
  const body = boundsOf(M.boxes.filter(b => b.p === 8));
  assert.ok(M.pivots[8][1] - (M.pivots[8][1] - body.lo[1]) * M.swell >= 0, 'the swollen body stays above the ground');
});

test('the skeleton has ribs with air between them and a bow; the zombie limps with a tilted head', () => {
  const S = MODELS.skeleton;
  const ribs = S.boxes.filter(b => b.p === 0 && !b.rot && b.s[1] <= 0.07 && b.s[0] > 0.3 && b.c[2] < 0).sort((a, b) => a.c[1] - b.c[1]);
  assert.ok(ribs.length >= 3, 'at least three ribs');
  // top of one rib to the bottom of the next, less the ink outline on both
  const edge = b => b.s[1] / 2 + S.outline * b.olw;
  for (let i = 1; i < ribs.length; i++) assert.ok(ribs[i].c[1] - ribs[i - 1].c[1] - edge(ribs[i]) - edge(ribs[i - 1]) > 0.05, 'a gap you can see through between ribs, outline included');
  assert.equal(S.armMode, 3, 'the archer arm mode');
  const bow = boundsOf(S.boxes.filter(b => b.p === 6 && b.c[0] < -0.33));
  assert.ok(bow.hi[2] - bow.lo[2] > 1, 'a bow over a metre long in the left hand');

  const Z = MODELS.zombie;
  assert.equal(Z.armMode, 1, 'arms held out in front');
  assert.ok(Z.limp > 0 && Z.lurch > 0, 'an uneven shuffle');
  const skull = Z.boxes.filter(b => b.p === 1).sort((a, b) => b.s[0] * b.s[1] * b.s[2] - a.s[0] * a.s[1] * a.s[2])[0];
  assert.ok(skull.rot && Math.abs(skull.rot[2]) > 0.15, 'the head is tilted');
  assert.ok(Z.pivots[6][1] !== Z.pivots[7][1], 'one shoulder lower than the other');
});

test('a friend has bare fists in the skin of your own first-person arm', () => {
  const P = MODELS.player;
  for (const part of [6, 7]) {
    const arm = P.boxes.filter(b => b.p === part).sort((a, b) => lowest(a) - lowest(b));
    const fist = arm[0], sleeve = arm[arm.length - 1];
    assert.equal(fist.col.toLowerCase(), SKIN.toLowerCase(), 'the fist is the colour lane N paints the first-person arm');
    assert.equal(fist.dye, 0, 'a bare hand is not dyed like the scarf');
    assert.equal(fist.tile, 0, 'nor knitted');
    assert.ok(fist.ol, 'and it keeps its ink outline');
    assert.ok(fist.s[0] >= sleeve.s[0] && fist.s[2] >= sleeve.s[2], 'a fist as wide as the sleeve it comes out of');
    assert.notEqual(sleeve.col.toLowerCase(), SKIN.toLowerCase(), 'the coat sleeve stays');
  }
  assert.ok(P.boxes.some(b => b.p === 0 && b.dye === 1 && b.tile === 3), 'the knitted scarf stays, in the player\'s colour');
});

test('cornersOf follows a rotation', () => {
  const c = cornersOf({ s: [2, 0.2, 0.2], c: [0, 1, 0], rot: [0, 0, Math.PI / 2] });
  const ys = c.map(p => p[1]);
  assert.ok(Math.abs(Math.max(...ys) - 2) < 1e-9 && Math.abs(Math.min(...ys)) < 1e-9, 'a bar turned upright spans its length in y');
});
