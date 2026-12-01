// Lane U: the HUD's wording rules (pure). Run with `node --test tests/`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK } from '../src/world/blocks.js';
import {
  CONTROLS, controlsFor, contextText, hintText, goalText, unlockText, groupText, phaseText, noteLabel, itemName, neededTier,
  officeUseLabel, OFFICE_THINGS,
} from '../src/ui/hud-words.js';

const EM_DASH = '\u2014';

test('the controls panel lists exactly the agreed rows, in order', () => {
  const rows = CONTROLS.map(r => r.keys.join(r.join ? ' ' + r.join + ' ' : ' ') + (r.tag ? ' (' + r.tag + ')' : '') + ' ' + r.action);
  assert.deepEqual(rows, [
    'W A S D walk', 'W W (double tap) sprint', 'Mouse look', 'Space jump / swim', 'Shift crouch',
    'Left click place the block you hold', 'Left click (hold) break (tool or empty hand)', 'Click (a chest) open it',
    'Right click write on a sign, name a sheep', '1-9 / scroll choose', 'E satchel and crafting', 'Esc pause',
  ]);
});

test('the clicks follow the story\'s rules: left click places, a chest opens on any click, right click is for signs and sheep', () => {
  // docs/STORY.md "Clicks, the satchel and chests": nothing the story asks for needs a right click
  const by = (key, tag) => CONTROLS.filter(r => r.keys[0] === key && (r.tag || '') === (tag || ''));
  assert.equal(by('Left click').length, 1);
  assert.match(by('Left click')[0].action, /^place/);
  assert.match(by('Left click', 'hold')[0].action, /^break .*tool.*empty hand/);
  assert.equal(by('Click', 'a chest')[0].action, 'open it');
  const right = by('Right click');
  assert.equal(right.length, 1);
  assert.ok(!/place|break/.test(right[0].action), 'the right click row says only what still needs it');
  assert.match(right[0].action, /sign/);
  assert.match(right[0].action, /sheep/);
  assert.equal(CONTROLS.length, 12, 'the panel has as many rows as it had');
  for (const r of CONTROLS) assert.ok(!(r.action + (r.tag || '')).includes(EM_DASH));
});

test('multiplayer adds flying to the panel: double tap Space, Shift to come down', () => {
  assert.equal(controlsFor(), CONTROLS);
  const rows = controlsFor({ creative: true }).map(r => r.keys.join(' ') + (r.tag ? ' (' + r.tag + ')' : '') + ' ' + r.action);
  assert.deepEqual(rows.slice(3, 6), ['Space jump / swim', 'Space (double tap) fly', 'Shift crouch / fly\u00a0down']);
  assert.equal(rows.length, CONTROLS.length + 1);
  // the click rules are the same in a shared world
  assert.deepEqual(rows.slice(6, 10), ['Left click place the block you hold', 'Left click (hold) break (tool or empty hand)', 'Click (a chest) open it', 'Right click write on a sign, name a sheep']);
});

test('context line: signs, animals, night monsters', () => {
  assert.equal(contextText(null), '');
  assert.equal(contextText({ kind: 'block', id: BLOCK.sign.id }), 'Right click: write on the sign (Shift + right click to place)');
  assert.equal(contextText({ kind: 'block', id: BLOCK.lantern.id }), '', 'a lantern is just a light');
  assert.equal(contextText({ kind: 'entity', entity: { type: 'sheep' } }), 'Left click: gently tap');
  assert.equal(contextText({ kind: 'entity', entity: { type: 'zombie' } }), 'Left click: fight back');
  assert.equal(contextText({ kind: 'entity', entity: { type: 'skeleton' } }), 'Left click: fight back');
  assert.equal(contextText({ kind: 'entity', entity: { type: 'player' } }), '');
});

test('context line: blocks the held tool cannot remember name the tool they need', () => {
  const wood = { type: 'pickaxe', tier: 1 }, stone = { type: 'pickaxe', tier: 2 }, iron = { type: 'pickaxe', tier: 3 };
  assert.equal(contextText({ kind: 'block', id: BLOCK.stone.id }, null), 'Needs a wooden pickaxe to remember');
  assert.equal(contextText({ kind: 'block', id: BLOCK.stone.id }, wood), '');
  assert.equal(contextText({ kind: 'block', id: BLOCK.iron_ore.id }, wood), 'Needs a stone pickaxe to remember');
  assert.equal(contextText({ kind: 'block', id: BLOCK.diamond_ore.id }, stone), 'Needs an iron pickaxe to remember');
  assert.equal(contextText({ kind: 'block', id: BLOCK.gold_ore.id }, stone), 'Needs an iron pickaxe to remember');
  assert.equal(contextText({ kind: 'block', id: BLOCK.diamond_ore.id }, iron), '');
  // gold tools mine fast but harvest only what wood can
  assert.equal(contextText({ kind: 'block', id: BLOCK.iron_ore.id }, { type: 'pickaxe', tier: 1, speed: 12 }), 'Needs a stone pickaxe to remember');
  assert.equal(contextText({ kind: 'block', id: BLOCK.oak_log.id }, null), '', 'logs come away by hand');
  assert.equal(contextText({ kind: 'block', id: BLOCK.dirt.id }, null), '');
  // lane P may hand us the needed tier directly
  assert.equal(contextText({ kind: 'block', id: BLOCK.gold_ore.id, needsTier: 3 }, null), 'Needs an iron pickaxe to remember');
  assert.equal(neededTier(BLOCK.deep_stone, null), 0, 'unbreakable blocks need nothing');
});

test('needs-tool hints say what to try next', () => {
  assert.equal(hintText({ key: 'needs-tool', blockId: BLOCK.stone.id }, null), 'Too hard to remember with bare hands. Try a wooden pickaxe.');
  assert.equal(hintText({ key: 'needs-tool', blockId: BLOCK.iron_ore.id }, { type: 'pickaxe', tier: 1 }), 'Too hard to remember with a wooden pickaxe. Try a stone pickaxe.');
  assert.equal(hintText({ key: 'needs-tool', blockId: BLOCK.gold_ore.id }, { type: 'axe', tier: 3 }), 'Too hard to remember with an iron axe. Try an iron pickaxe.');
  assert.equal(hintText({ key: 'needs-tool', blockId: BLOCK.iron_ore.id }, { type: 'pickaxe', tier: 1, speed: 12 }, 'Golden Pickaxe'), 'Too hard to remember with a golden pickaxe. Try a stone pickaxe.');
  assert.equal(hintText({ key: 'needs-tool', blockId: BLOCK.diamond_ore.id }, null), 'Too hard to remember with bare hands. Try an iron pickaxe.');
  assert.equal(hintText({ key: 'whatever', text: 'A plain sentence.' }), 'A plain sentence.');
  assert.equal(hintText({ key: 'unknown' }), '');
});

test('first-minute goals step from trees to planks to stone, then stop', () => {
  const u = new Set();
  assert.equal(goalText(u), 'Hold left click on a tree');
  u.add('birch_log');
  assert.equal(goalText(u), 'Press E and craft planks');
  u.add('birch_planks');
  assert.equal(goalText(u), 'Make a wooden pickaxe and mine some stone');
  u.add('cobblestone');
  assert.equal(goalText(u), '');
});

test('toasts merge bursts and speak the memory language', () => {
  assert.equal(unlockText(['Oak Log']), 'You remember: Oak Log');
  assert.equal(unlockText(['Grass', 'Soil']), 'You remember: Grass and Soil');
  assert.equal(unlockText(['Coal', 'Sand', 'Torch']), 'You remember: Coal, Sand and Torch');
  assert.equal(unlockText(['A', 'B', 'C', 'D']), 'You remember: A, B and 2 more');
  assert.deepEqual(groupText('Woodworking'), { text: 'You remember woodworking', sub: 'Open your satchel (E) to take them.' });
  assert.equal(phaseText('day', 3), 'Day 3');
  assert.equal(phaseText('dusk', 3), 'The light is going. Night things wake up after dark.');
  assert.equal(phaseText('night', 3), '');
  assert.equal(phaseText('dusk', 3, { creative: true }), 'The light is going.', 'no night things in multiplayer');
});

test('note labels and item names', () => {
  assert.equal(noteLabel({ text: 'x', by: 'You' }, 'You'), 'written by you');
  assert.equal(noteLabel({ text: 'x', by: 'Ada' }, 'You'), 'written by Ada');
  assert.equal(itemName('oak_log', null), 'Oak Log');
  assert.equal(itemName('wood_pickaxe', { get: k => (k === 'wood_pickaxe' ? { name: 'Wooden Pickaxe' } : null) }), 'Wooden Pickaxe');
  assert.equal(itemName('mystery_thing', null), 'Mystery thing');
});

test('nothing the HUD says uses an em dash or talks about lanterns', () => {
  const all = [
    ...controlsFor({ creative: true }).map(r => r.action),
    goalText(new Set()), groupText('x').sub, phaseText('dusk', 1),
    hintText({ key: 'needs-tool', blockId: BLOCK.stone.id }, null),
    contextText({ kind: 'block', id: BLOCK.sign.id }), noteLabel({ text: 'x', by: 'Ada' }, 'You'),
  ];
  for (const s of all) { assert.ok(!s.includes(EM_DASH), s); assert.ok(!/lantern/i.test(s), s); }
});

test('in the office the label under the crosshair says what a click does: the errand\'s action, sit down, or the thing\'s name (phase 5)', () => {
  assert.equal(officeUseLabel({ kind: 'chair' }), 'Sit down');
  assert.equal(officeUseLabel({ kind: 'printer' }), 'Printer');
  assert.equal(officeUseLabel({ kind: 'printer' }, 'Collect the printout'), 'Collect the printout');
  assert.equal(officeUseLabel({ kind: 'shredder' }, 'Shred the report'), 'Shred the report');
  assert.equal(officeUseLabel(null), '');
  assert.equal(officeUseLabel({ kind: 'toString' }), '', 'only the office\'s own kinds');
  // every kind of thing in the room has its words (lane R's THINGS)
  for (const k of ['door', 'clock', 'blinds', 'cooler', 'printer', 'shredder', 'desk', 'cabinet', 'plant', 'board', 'chair']) assert.ok(OFFICE_THINGS[k], k);
  for (const v of Object.values(OFFICE_THINGS)) { assert.ok(!v.includes('\u2014')); assert.ok(v.length <= 20, v); }
});
