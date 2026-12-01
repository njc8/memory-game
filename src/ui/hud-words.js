// Every sentence the HUD says, kept pure (no DOM) so node can test it. Lane U.
// Wording follows the Language table in docs/ARCHITECTURE.md: remember, satchel, lost the thread, wake up.
import { BLOCKS, BLOCK, breakInfo } from '../world/blocks.js';

// The controls panel, top to bottom. `tag` is a small note after the key chips ("hold", "double tap"), or the
// thing a click is on ("a chest").
// The clicks follow docs/STORY.md "Clicks, the satchel and chests": nothing the story asks for needs a right
// click (half the class is on trackpads). A left click places the block you hold; with a tool or an empty
// hand, holding it breaks; a click of either button opens a chest; the right click is left with signs and
// sheep. Q (empty the slot) and the middle click (pick block) still work; they gave up their rows so the
// panel is no longer than it was.
export const CONTROLS = [
  { keys: ['W', 'A', 'S', 'D'], action: 'walk' },
  { keys: ['W', 'W'], tag: 'double tap', action: 'sprint' },
  { keys: ['Mouse'], action: 'look' },
  { keys: ['Space'], action: 'jump / swim' },
  { keys: ['Shift'], action: 'crouch' },
  { keys: ['Left click'], action: 'place the block you hold' },
  { keys: ['Left click'], tag: 'hold', action: 'break (tool or empty hand)' },
  { keys: ['Click'], tag: 'a chest', action: 'open it' },
  { keys: ['Right click'], action: 'write on a sign, name a sheep' },
  { keys: ['1-9', 'scroll'], join: '/', action: 'choose' },
  { keys: ['E'], action: 'satchel and crafting' },
  { keys: ['Esc'], action: 'pause' },
];

// The panel in the office (story mode, layer 'office'). Seated, the pointer is free and the mouse is the
// cursor on the computer's screen. Standing, the controls are the island's: the office teaches them before
// the island needs them. `tag` here is the thing the click is on ("Click your chair: sit down").
export const OFFICE_CONTROLS = {
  seated: [
    { keys: ['Mouse'], action: 'use the computer' },
    { keys: ['W', 'A', 'S', 'D'], action: 'stand up' },
  ],
  standing: [
    { keys: ['W', 'A', 'S', 'D'], action: 'walk' },
    { keys: ['Mouse'], action: 'look' },
    { keys: ['Click'], action: 'use' },
    { keys: ['Click'], tag: 'your chair', action: 'sit down' },
  ],
};
// ... and seated while you cannot get up (the story holds you in the chair, the camera is being moved for you,
// or there is no walker at all): the panel does not offer what would not work.
OFFICE_CONTROLS.held = OFFICE_CONTROLS.seated.filter(r => r.action !== 'stand up');
export const officeControls = (posture, canStand = true) => (posture === 'standing' ? OFFICE_CONTROLS.standing
  : canStand ? OFFICE_CONTROLS.seated : OFFICE_CONTROLS.held);
// Under the crosshair in the office, on your feet: what a click on the thing there does. The chair sits you
// down; an errand says its own action when it has one (src/office/errand.js label(): "Collect the printout",
// "Shred the report"); anything else is only named, since using it gets one flat line and nothing more.
export const OFFICE_THINGS = {
  chair: 'Sit down', door: 'Door', clock: 'Clock', blinds: 'Blinds', cooler: 'Water cooler', printer: 'Printer',
  shredder: 'Shredder', desk: 'Desk', cabinet: 'Filing cabinet', plant: 'Plant', board: 'Noticeboard',
};
export function officeUseLabel(thing, errandLabel = '') {
  if (!thing || typeof thing.kind !== 'string') return '';
  if (typeof errandLabel === 'string' && errandLabel) return errandLabel;
  return Object.prototype.hasOwnProperty.call(OFFICE_THINGS, thing.kind) ? OFFICE_THINGS[thing.kind] : '';
}
// One row as the contract writes it: "W A S D: stand up", "Click your chair: sit down".
export const controlLine = r => r.keys.join(' ') + (r.tag ? ' ' + r.tag : '') + ': ' + r.action;

// The panel for this world's rules. Multiplayer (creative) flies: a double tap on Space, Shift to come down.
export function controlsFor({ creative = false } = {}) {
  if (!creative) return CONTROLS;
  const rows = [];
  for (const r of CONTROLS) {
    rows.push(r.keys[0] === 'Shift' ? { ...r, action: 'crouch / fly\u00a0down' } : r);   // "fly down" never splits
    // one Space chip with its tag keeps the key column as narrow as the sprint row's
    if (r.keys.length === 1 && r.keys[0] === 'Space') rows.push({ keys: ['Space'], tag: 'double tap', action: 'fly' });
  }
  return rows;
}

// By harvest tier (blocks.js): gold tools harvest like wood, so they never name a tier.
export const TIER_NAMES = ['bare hands', 'wooden', 'stone', 'iron', 'diamond'];
export const HOSTILE = new Set(['zombie', 'skeleton']);
export const ANIMALS = new Set(['sheep', 'pig', 'cow', 'chicken']);
const LOGS = ['oak_log', 'birch_log', 'pine_log'];
const PLANKS = ['oak_planks', 'birch_planks', 'pine_planks'];

const withArticle = word => (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
const toolPhrase = (tier, type) => withArticle(TIER_NAMES[tier] + ' ' + (type || 'pickaxe'));

// Readable name for any item key: the item registry first, then the block registry, then the key itself.
export function itemName(key, items) {
  if (!key) return '';
  try { const it = items && items.get && items.get(key); if (it && it.name) return it.name; } catch (e) { /* fall through */ }
  if (BLOCK[key]) return BLOCK[key].name;
  const s = String(key).replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// The tier a block needs that `tool` (from items.toolOf, or null) cannot give it; 0 when it can be remembered.
export function neededTier(block, tool) {
  if (!block || !block.breakable || !(block.tier > 0)) return 0;
  return breakInfo(block, tool || null).harvest ? 0 : block.tier;
}

// The one context line under the controls panel, from interaction.target
// (null, {kind: 'entity', entity} or {kind: 'block', x, y, z, id, needsTier}).
export function contextText(target, tool) {
  if (!target) return '';
  if (target.kind === 'entity') {
    const e = target.entity || {};
    if (HOSTILE.has(e.type) || e.hostile) return 'Left click: fight back';
    if (ANIMALS.has(e.type)) return 'Left click: gently tap';
    return '';
  }
  const block = BLOCKS[target.id];
  if (!block) return '';
  if (block.key === 'sign') return 'Right click: write on the sign (Shift + right click to place)';
  const tier = target.needsTier > 0 ? target.needsTier : neededTier(block, tool);
  if (tier > 0) return 'Needs ' + toolPhrase(tier, block.tool) + ' to remember';
  return '';
}

// Toast text for a `hint` event ({playerId, key, blockId?, text?}); '' when there is nothing to say.
// tool: items.toolOf(held) or null; heldName: the held item's name ("Golden Pickaxe"), if any.
export function hintText(hint, tool, heldName) {
  if (!hint) return '';
  if (hint.text) return String(hint.text);
  if (hint.key === 'needs-tool') {
    const block = BLOCKS[hint.blockId];
    const tier = block ? Math.max(1, block.tier || 1) : 1, type = (block && block.tool) || 'pickaxe';
    const now = !(tool && tool.tier > 0) ? 'bare hands' : heldName ? withArticle(String(heldName).toLowerCase()) : toolPhrase(tool.tier, tool.type);
    return 'Too hard to remember with ' + now + '. Try ' + toolPhrase(tier, type) + '.';
  }
  return '';
}

// First-minute guidance: the next small goal, or '' once the player has found their feet.
export const GOALS = [
  { text: 'Hold left click on a tree', done: has => LOGS.some(has) },
  { text: 'Press E and craft planks', done: has => PLANKS.some(has) },
  { text: 'Make a wooden pickaxe and mine some stone', done: has => has('cobblestone') },
];
export function goalText(unlocked) {
  const has = k => !!(unlocked && unlocked.has(k));
  for (const g of GOALS) if (!g.done(has)) return g.text;
  return '';
}

// One toast for a burst of remembered items (a grass block gives Grass and Soil at once).
export function unlockText(names) {
  if (!names.length) return '';
  if (names.length === 1) return 'You remember: ' + names[0];
  if (names.length === 2) return 'You remember: ' + names[0] + ' and ' + names[1];
  if (names.length === 3) return 'You remember: ' + names[0] + ', ' + names[1] + ' and ' + names[2];
  return 'You remember: ' + names[0] + ', ' + names[1] + ' and ' + (names.length - 2) + ' more';
}

export function groupText(name) {
  return { text: 'You remember ' + String(name || 'something new').toLowerCase(), sub: 'Open your satchel (E) to take them.' };
}

// creative: multiplayer, where nothing wakes up after dark.
export function phaseText(phase, day, { creative = false } = {}) {
  if (phase === 'day') return 'Day ' + day;
  if (phase === 'dusk') return creative ? 'The light is going.' : 'The light is going. Night things wake up after dark.';
  return '';
}

// Label under the words floating above a sign.
export function noteLabel(note, localName) {
  if (!note) return '';
  const by = note.by || 'someone';
  return 'written by ' + (by === localName || by === 'local' ? 'you' : by);
}
