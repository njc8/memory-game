// The memory material skips the work a fragment does not show (src/render/materials.js MEM_MAIN). Its
// shader cannot be compiled in node, so this reads the source: derivatives (fwidth, dFdx, dFdy) taken inside
// a branch are undefined on the GPU, so every one must sit outside the skipping branches; and the switch the
// proof eval (tests/perf-look.eval.js) uses to work out everything must stay in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/render/materials.js', import.meta.url), 'utf8');
const block = name => {
  const at = src.indexOf('const ' + name + ' = /* glsl */`');
  assert.ok(at >= 0, name + ' is in materials.js');
  return src.slice(src.indexOf('`', at) + 1, src.indexOf('`;', at));
};

test('MEM_MAIN takes every derivative outside its branches', () => {
  const g = block('MEM_MAIN').replace(/\/\/.*$/gm, '');
  let depth = 0, found = 0;
  for (let i = 0; i < g.length; i++) {
    if (g[i] === '{') depth++;
    else if (g[i] === '}') depth--;
    else if (/^(fwidth|dFdx|dFdy)\(/.test(g.slice(i, i + 7))) {
      found++;
      assert.equal(depth, 1, 'a derivative at depth ' + depth + ': ' + g.slice(i, i + 30));
    }
  }
  assert.ok(found > 0, 'the ink lines read fwidth');
  assert.equal(depth, 0, 'braces balance');
});

test('MEM_MAIN skips only through MEM_NEED, which defaults to the condition itself', () => {
  assert.match(block('FRAG_PARS'), /#ifndef MEM_NEED\n#define MEM_NEED\(c\) \(c\)\n#endif/);
  const g = block('MEM_MAIN');
  assert.match(g, /bool needPaint = MEM_NEED\(/);
  assert.match(g, /bool needLines = MEM_NEED\(/);
  assert.match(g, /if \(needPaint\) \{/);
  assert.match(g, /if \(needLines\) \{/);
  // water and glass always draw their lines (their colour and alpha read them)
  assert.match(g, /#if defined\(IS_WATER\) \|\| defined\(IS_GLASS\)\n  bool needLines = true;/);
});
