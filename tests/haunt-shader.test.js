// Lane H: what the office's haunt added to the shared memory shader (src/render/materials.js) must leave
// the island exactly as it was. materials.js needs three.js, which node does not have, so this
// reads its source: the defaults are pinned as written, the shader lines are pinned as written, and the
// same arithmetic is done here in 32-bit floats to show that at those defaults nothing changes, bit for bit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/render/materials.js', import.meta.url), 'utf8');
const f = Math.fround;
// GLSL smoothstep, in single precision
const smoothstep = (e0, e1, x) => { const t = f(Math.min(1, Math.max(0, f(f(x - e0) / f(e1 - e0))))); return f(f(t * t) * f(3 - f(2 * t))); };

// the island: any height it has (and well beyond), any value of the noise, any amount of memory
const heights = [-64, 0, 0.5, 26, 31.37, 79.9, 255, 4096], noises = [0, 0.13, 0.5, 0.875, 1], mems = [0, 1 / 255, 0.3, 0.62, 0.999, 1];

test('uMemTop: the default is out of reach, so the island\'s map paints at any height, bit for bit', () => {
  assert.match(src, /uMemTop: \{ value: new THREE\.Vector2\(1e9, 2e9\) \}/, 'the default in createMemoryUniforms');
  assert.match(src, /uniform vec2 uMemTop;/);
  assert.ok(src.includes('float mem = texture2D(uMem, vWorld.xz / uWorld).r * (1.0 - smoothstep(uMemTop.x, uMemTop.y, vWorld.y + (n - 0.5) * 0.8));'), 'the one line that reads it');
  const x = f(1e9), y = f(2e9);
  for (const h of heights) for (const n of noises) {
    const k = f(1 - smoothstep(x, y, f(f(h) + f(f(n - 0.5) * f(0.8)))));
    assert.equal(k, 1, 'the factor is exactly 1 at height ' + h);
    for (const m of mems) assert.ok(Object.is(f(f(m) * k), f(m)), 'mem is unchanged at ' + m);
  }
});

test('uMemTop: in the office the map paints the desks and the lower walls and never the ceiling', () => {
  // as haunt.js sets it: full to 0.3 m over the desk top, gone by 0.8 m over it (floor 0, desk top 0.76)
  const x = f(0.76 + 0.3), y = f(0.76 + 0.8);
  const k = (h, n = 0.5) => 1 - smoothstep(x, y, f(f(h) + f(f(n - 0.5) * f(0.8))));
  assert.equal(k(0), 1, 'the carpet');
  assert.equal(k(0.76), 1, 'the desk top');
  for (const n of [0.2, 0.5, 0.8]) assert.equal(k(0.76, n), 1, 'the desk top wherever the noise stands: ' + n);
  assert.ok(k(1.3) > 0.2 && k(1.3) < 0.8, 'thinning on the wall a little over desk height: ' + k(1.3));
  assert.equal(k(1.8, 0.5), 0, 'none at head height');
  for (const n of noises) { assert.equal(k(2.2, n), 0, 'none on the upper wall'); assert.equal(k(3, n), 0, 'none on the ceiling'); }
});
