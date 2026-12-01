// What the local player does to the world: the hotbar, targeting, hold-to-break, placing, attacking,
// pick block, writing on signs, opening chests and filling sketched cells. Shared state changes only
// through game.authority. No three.js import, so node tests drive it with the real authority and world.
//
// The clicks are made for trackpads (docs/STORY.md "Clicks, the satchel and chests"): only writing on a sign
// and naming a sheep need a right click. Story mode and multiplayer follow the same rules.
//
//   Holding a block   Left or Right places it (repeats every 0.22 s while held). Left never breaks anything.
//   Holding a tool, any other thing, or nothing
//                     Left (hold) breaks the targeted block; progress += dt / breakTime(block, tool,
//                     config.creative). Right places nothing.
//                     A left press keeps the job it went down with. When the hand changes between a block and
//                     not a block while the button is held (the block you just broke lands in an empty hand),
//                     that press does nothing more: it never puts the block straight back.
//   A creature        Left (click) always hits it, whatever is held (other players only while PvP is on); with
//                     nothing in the crosshair it is a swipe at the air. Right: game.entities.interact (a sheep
//                     asks for a name).
//   A sign            Right writes on it. Left with a block in hand places against it, as Shift + Right does.
//                     Placing a sign opens its editor straight away.
//   A chest           A click of either button opens it: game.openChest(x, y, z), instead of placing or
//                     breaking. With a tool or an empty hand the left button can also break it, so there a
//                     click opens on letting go and only a press longer than 0.3 s starts to break: a click
//                     opens, a hold breaks. With Shift held, or while main.js has no game.openChest, a chest
//                     is an ordinary block (Shift + click places against it).
//   A sketched cell   Story mode: game.sketch is null or { has(x, y, z), fill(x, y, z, playerId) }. The first
//                     sketched cell the view ray passes through within reach, before any solid block or
//                     creature, is the target: interaction.target is { kind: 'sketch', x, y, z, dist } and it
//                     is outlined like a targeted block. A press of either button calls game.sketch.fill once
//                     (never again while held, at most one fill every 0.15 s) and does nothing else, even
//                     once the cell has become a block.
//                     While game.sketch.only is true (story chapter 3: the house is built only on its plan),
//                     a held block goes nowhere else: a placement into a cell that game.sketch.allows(x, y, z,
//                     itemKey) does not allow is refused before it reaches the authority (nothing is placed,
//                     no sound, no swing) and game.sketch.refused(x, y, z, itemKey) is told, at most once per
//                     placing repeat. Breaking, chests, signs and creatures are as ever. A sketch whose allows
//                     is missing allows nothing; one that throws is reported once and allows everything.
//   Middle            pick the targeted block into your hand, if remembered
//   1-9, wheel, Q     choose a hotbar slot; empty the selected slot (it stays remembered)
//
// Story mode: nothing here runs in the office layer or while a cinema move or wipe holds the player.
// After the ending the office desk stands in the meadow (places.meadowDesk): a left or right click on it
// opens its computer (game.desktop.openFree()) instead of breaking or placing, and it is never broken.
import { BLOCKS, breakInfo } from '../world/blocks.js';
import { raycastVoxels } from '../world/raycast.js';

const HIT_EVERY = 0.22;        // seconds between mining ticks (sound + swing)
const PLACE_EVERY = 0.22;      // seconds between placements while a button is held
const NEXT_BLOCK_DELAY = 0.15; // pause after breaking a block before the next one starts
const INSTANT = 0.05;          // blocks this quick (flowers, grass, torches) break on a single click
const CHEST_HOLD = 0.3;        // a left press on a chest up to this long is a click (it opens); a longer one breaks
const FILL_EVERY = 0.15;       // at most one sketched cell is filled this often
const SKETCHED = -1;           // what a sketched cell reads as along the view ray (never a block id)
const SIDES = ['left', 'right'];

const NOFX = { burst() {}, setBreaking() {}, popBlock() {}, setHighlight() {} };

// Unit view direction for a camera with rotation order 'YXZ' (pitch x, yaw y; roll does not matter).
export function viewDirection(pitch, yaw, out = { x: 0, y: 0, z: 0 }) {
  const cp = Math.cos(pitch);
  out.x = -Math.sin(yaw) * cp; out.y = Math.sin(pitch); out.z = -Math.cos(yaw) * cp;
  return out;
}

// Entities come first, but never through a wall: a block that is closer wins.
// `block` is the hit block's definition: grass and flowers (no collision, drawn as crossed planes) never hide
// a creature behind them, so you can hit or name the sheep grazing in the long grass.
// `sketchHit` is where the ray meets a sketched cell before any solid block (raycastSketch): it is the target
// unless a creature stands in front of it.
const seeThrough = b => !!(b && !b.solid && b.render === 'cross');
export function chooseTarget(entityHit, blockHit, block = null, sketchHit = null) {
  const creature = !!(entityHit && entityHit.entity);
  if (sketchHit && !(creature && entityHit.dist <= sketchHit.dist + 1e-6)) return 'sketch';
  if (creature && (!blockHit || entityHit.dist <= blockHit.dist + 1e-6 || seeThrough(block))) return 'entity';
  return blockHit ? 'block' : null;
}

// The first sketched cell (sketch.has(x, y, z)) the ray passes through within maxDist, as raycastVoxels
// reports a block, or null. A solid block stops the ray, and a cell that already holds one is not sketched
// any more; grass, flowers and torches do not stop it. The cell the eye is in never counts: standing in a
// gap in the wall must not hide the cells beyond it.
const isSolid = id => { const b = BLOCKS[id]; return !!(b && b.solid); };
export function raycastSketch(world, sketch, origin, dir, maxDist) {
  const ex = Math.floor(origin.x), ey = Math.floor(origin.y), ez = Math.floor(origin.z);
  const cells = {
    get(x, y, z) {
      const id = world.get(x, y, z);
      return !isSolid(id) && !(x === ex && y === ey && z === ez) && sketch.has(x, y, z) ? SKETCHED : id;
    },
  };
  const hit = raycastVoxels(cells, origin, dir, maxDist, id => id === SKETCHED || isSolid(id));
  return hit && hit.id === SKETCHED ? hit : null;
}

// The tool tier a block needs when the held tool cannot harvest (remember) it, else 0.
export function needsTierFor(block, tool) {
  if (!block || !block.breakable || !(block.tier > 0)) return 0;
  return breakInfo(block, tool).harvest ? 0 : block.tier;
}

// Seconds of holding to break a block. Creative caps every breakable block at creative.breakTime
// (blocks that are already quicker, like flowers, stay one-click).
export function breakTime(block, tool, creative = null) {
  const t = breakInfo(block, tool).time;
  return creative && Number.isFinite(t) ? Math.min(t, creative.breakTime) : t;
}

// The desk in the meadow, as a box standing on `spot` (feet level, facing spot.yaw): `width` across,
// `depth` along the facing, `height` up, with its centre `ahead` metres in front of the spot.
export const DESK_BOX = { width: 1.9, depth: 1.1, height: 1.5, ahead: 0 };

// Distance along a unit ray from `o` in direction `d` to where it enters the desk box, or null.
export function rayDesk(o, d, spot, maxDist, box = DESK_BOX) {
  const yaw = spot.yaw || 0, rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const cx = spot.x + fx * box.ahead, cz = spot.z + fz * box.ahead;
  const px = o.x - cx, pz = o.z - cz;
  // the ray in the box's own frame: u across, v up from the floor, w along the facing
  const ou = px * rx + pz * rz, ow = px * fx + pz * fz, ov = o.y - spot.y;
  const du = d.x * rx + d.z * rz, dw = d.x * fx + d.z * fz, dv = d.y;
  let t0 = 0, t1 = maxDist;
  for (const [oo, dd, lo, hi] of [[ou, du, -box.width / 2, box.width / 2], [ov, dv, 0, box.height], [ow, dw, -box.depth / 2, box.depth / 2]]) {
    if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return null; continue; }
    let a = (lo - oo) / dd, b = (hi - oo) / dd;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return t0;
}

export function createInteraction(game) {
  const cfg = game.config;
  const fx = () => (game.renderer && game.renderer.effects) || NOFX;
  const audio = (name, opts) => { const a = game.audio; if (a && a.play) a.play(name, opts); };
  const swing = () => { if (game.hand && game.hand.swing) game.hand.swing(); };
  const heldKey = p => (p.inventory && p.inventory.slots[p.inventory.selected]) || null;
  const toolOf = key => (key && game.items && game.items.toolOf ? game.items.toolOf(key) : null);
  const blockOf = key => (key && game.items ? game.items.blockOf(key) : null);   // the block a held thing places, or null
  const shiftHeld = inp => !!(inp.keys.ShiftLeft || inp.keys.ShiftRight);

  let dir = null;
  let breaking = null;                                  // { x, y, z, id, progress, tick }
  const crackFx = { x: 0, y: 0, z: 0, progress: 0 };    // reused object handed to effects.setBreaking
  let nextBlockDelay = 0, placeTimer = 0, highlightKey = '';
  // The left press in progress: a placing press or a breaking press, by what the hand held when it went down;
  // how long it has lasted; whether it ended this frame; and the chest it began on (letting go soon opens it).
  let leftDown = false, leftPlaces = false, leftFor = 0, leftUp = false, chestPress = null;
  // A press that landed on a sketched cell is spent: it does nothing else until that button is let go.
  const spent = { left: false, right: false };
  let fillWait = 0, sketchFailed = false, allowsFailed = false;

  const interaction = { target: null, desk: false, update, clear, get breaking() { return breaking; } };

  function stopBreaking() {
    if (!breaking) return;
    breaking = null;
    fx().setBreaking(null);
  }

  function setHighlight(t) {
    const key = !t || t.kind === 'entity' ? '' : t.x + ',' + t.y + ',' + t.z + ',' + (t.kind === 'block' ? t.id : t.kind);
    if (key === highlightKey) return;
    highlightKey = key;
    fx().setHighlight(key ? { x: t.x, y: t.y, z: t.z } : null);
  }

  function clear() {
    stopBreaking();
    interaction.target = null;
    interaction.desk = false;
    setHighlight(null);
    placeTimer = 0; nextBlockDelay = 0;
    leftDown = leftUp = false; leftFor = 0; chestPress = null;
    spent.left = spent.right = false;
  }
  if (game.bus) {
    game.bus.on('mode', ({ mode }) => { if (mode !== 'play') clear(); });
    game.bus.on('layer', () => clear());
  }

  // ---------------------------------------------------------------- the desk in the meadow (after the ending)
  const storyDone = () => { const st = game.story && game.story.state; return !!(st && st.done); };
  // Where the view ray meets the desk: the office's own pieces once it stands in the meadow (lane O), else
  // its box, else a desk-sized box on places.meadowDesk.
  function deskDistance(o, d, reach) {
    const office = game.office;
    if (office && typeof office.hitMeadowDesk === 'function') {
      const h = office.hitMeadowDesk(o, d, reach);
      return h && Number.isFinite(h.distance) ? h.distance : null;
    }
    const m = office && office.meadowDesk && Number.isFinite(office.meadowDesk.x) ? office.meadowDesk : null;
    if (m) return rayDesk(o, d, m, reach, m.box || DESK_BOX);
    const spot = game.places && game.places.meadowDesk;
    return spot && Number.isFinite(spot.x) ? rayDesk(o, d, spot, reach) : null;
  }
  function aimsAtDesk() {
    const cam = game.renderer && game.renderer.camera;
    if (!cam || !dir || !storyDone()) return false;
    const spot = (game.office && game.office.meadowDesk) || (game.places && game.places.meadowDesk) || null;
    const t = deskDistance(cam.position, dir, cfg.player.reach);
    if (t === null) return false;
    const tg = interaction.target;
    // the desk is nearer than the block or creature in the crosshair, or that block is part of the desk
    if (!tg || !(tg.dist < t - 1e-3)) return true;
    return tg.kind === 'block' && !!spot && rayDesk({ x: tg.x + 0.5, y: tg.y + 0.5, z: tg.z + 0.5 }, { x: 0, y: 1, z: 0 }, spot, 0, spot.box || DESK_BOX) !== null;
  }
  function useDesk(inp) {
    stopBreaking();
    interaction.target = null;
    interaction.desk = true;
    setHighlight(null);
    if (!inp.clicked('left') && !inp.clicked('right')) return;
    const d = game.desktop;
    if (d && typeof d.openFree === 'function') {
      try { d.openFree(); } catch (e) { console.error('[interaction] desktop.openFree() threw', e); }
    }
  }

  // ---------------------------------------------------------------- targeting
  // Where the view ray meets a sketched cell, while the story has some (lane S sets game.sketch). A broken
  // `has` must not stop the player playing: it is reported once and the cells are ignored.
  function sketchHit(origin) {
    const sk = game.sketch;
    if (!sk || typeof sk.has !== 'function') return null;
    try { return raycastSketch(game.world, sk, origin, dir, cfg.player.reach); }
    catch (e) {
      if (!sketchFailed) { sketchFailed = true; console.error('[interaction] sketch.has() threw', e); }
      return null;
    }
  }

  function retarget(p) {
    const cam = game.renderer && game.renderer.camera;
    if (!cam) { interaction.target = null; return; }
    if (!dir) dir = cam.position.clone ? cam.position.clone() : { x: 0, y: 0, z: 0 };   // a Vector3 in the browser
    viewDirection(cam.rotation.x, cam.rotation.y, dir);
    const origin = cam.position;
    const ents = game.entities;
    const eHit = ents && ents.raycast ? ents.raycast(origin, dir, cfg.combat.reach) : null;
    const bHit = raycastVoxels(game.world, origin, dir, cfg.player.reach);
    const sHit = sketchHit(origin);
    const kind = chooseTarget(eHit, bHit, bHit ? BLOCKS[bHit.id] : null, sHit);
    const prev = interaction.target;
    let t = null;
    if (kind === 'entity') {
      t = prev && prev.kind === 'entity' && prev.entity === eHit.entity ? prev : { kind: 'entity', entity: eHit.entity };
      t.dist = eHit.dist;
    } else if (kind === 'block') {
      const block = BLOCKS[bHit.id];
      const same = prev && prev.kind === 'block' && prev.x === bHit.x && prev.y === bHit.y && prev.z === bHit.z &&
        prev.id === bHit.id && prev.px === bHit.px && prev.py === bHit.py && prev.pz === bHit.pz;
      t = same ? prev : {
        kind: 'block', x: bHit.x, y: bHit.y, z: bHit.z, id: bHit.id, face: bHit.face,
        px: bHit.px, py: bHit.py, pz: bHit.pz, needsTier: 0, tool: block.tool,
      };
      t.needsTier = cfg.creative ? 0 : needsTierFor(block, toolOf(heldKey(p)));   // creative remembers everything
      t.dist = bHit.dist;
    } else if (kind === 'sketch') {
      t = prev && prev.kind === 'sketch' && prev.x === sHit.x && prev.y === sHit.y && prev.z === sHit.z ? prev : { kind: 'sketch', x: sHit.x, y: sHit.y, z: sHit.z };
      t.dist = sHit.dist;
    }
    interaction.target = t;
    setHighlight(t);
  }

  // ---------------------------------------------------------------- hotbar
  function hotbar(p, inp) {
    const A = game.authority;
    for (let i = 0; i < 9; i++) {
      if (inp.pressed('Digit' + (i + 1)) || inp.pressed('Numpad' + (i + 1))) A.selectSlot(p.id, i);
    }
    if (inp.wheel) A.selectSlot(p.id, p.inventory.selected + inp.wheel);
    if (inp.pressed('KeyQ') && heldKey(p)) A.setSlot(p.id, p.inventory.selected, null);
  }

  // ---------------------------------------------------------------- sketched cells (story mode)
  // The story fills the cell (with the block in the hand, or planks) and draws its splash; here the press is
  // only handed over, with a swing of the hand, and marked spent so the same hold neither breaks nor builds.
  function fill(p, inp) {
    const t = interaction.target, sk = game.sketch;
    if (!t || t.kind !== 'sketch') return;
    for (const b of SIDES) {
      if (!inp.clicked(b)) continue;
      spent[b] = true;
      if (fillWait > 0 || !sk || typeof sk.fill !== 'function') continue;
      fillWait = FILL_EVERY;
      try { sk.fill(t.x, t.y, t.z, p.id); } catch (e) { console.error('[interaction] sketch.fill() threw', e); }
      swing();
    }
  }

  // While the story builds only on its plan (game.sketch.only), may the held thing go into this cell?
  function mayPlace(x, y, z, key) {
    const sk = game.sketch;
    if (!sk || !sk.only) return true;
    let ok = false;
    try { ok = typeof sk.allows === 'function' && sk.allows(x, y, z, key) === true; }
    catch (e) {
      if (!allowsFailed) { allowsFailed = true; console.error('[interaction] sketch.allows() threw', e); }
      return true;
    }
    if (!ok && typeof sk.refused === 'function') {
      try { sk.refused(x, y, z, key); } catch (e) { console.error('[interaction] sketch.refused() threw', e); }
    }
    return ok;
  }

  // ---------------------------------------------------------------- chests
  // A chest opens on a click once main.js knows how (lane C's game.openChest). Shift makes it a block again.
  const opens = (block, inp) => block.key === 'chest' && typeof game.openChest === 'function' && !shiftHeld(inp);
  function openChest(t) {
    try { game.openChest(t.x, t.y, t.z); } catch (e) { console.error('[interaction] openChest() threw', e); }
  }

  // ---------------------------------------------------------------- breaking
  // `placing`: the hand holds a block, so the left button puts it down (see use) and never breaks.
  function mine(p, inp, dt, placing) {
    const held = leftDown && !spent.left && !leftPlaces && !placing;
    const t = interaction.target;
    // On a chest that opens, this button means two things: a click opens it (decided when the button is let
    // go, on the chest the press began on) and only a longer hold breaks it.
    const chest = t && t.kind === 'block' && opens(BLOCKS[t.id], inp) ? t : null;
    if (held && inp.clicked('left')) chestPress = chest;
    if (!held) {
      const c = chestPress;
      chestPress = null;
      if (leftUp && c && chest && c.x === chest.x && c.y === chest.y && c.z === chest.z && leftFor <= CHEST_HOLD) openChest(chest);
      nextBlockDelay = 0; stopBreaking(); return;
    }
    if (!t || t.kind !== 'block') { stopBreaking(); return; }
    if (chest && leftFor <= CHEST_HOLD) { stopBreaking(); return; }   // not yet: this may still be a click
    if (breaking && (breaking.x !== t.x || breaking.y !== t.y || breaking.z !== t.z || breaking.id !== t.id)) stopBreaking();
    if (nextBlockDelay > 0) { nextBlockDelay -= dt; return; }

    const time = breakTime(BLOCKS[t.id], toolOf(heldKey(p)), cfg.creative);
    if (!breaking) breaking = { x: t.x, y: t.y, z: t.z, id: t.id, progress: 0, tick: 0 };
    breaking.tick -= dt;
    if (breaking.tick <= 0) {
      breaking.tick += HIT_EVERY;
      if (breaking.tick <= 0) breaking.tick = HIT_EVERY;
      audio('hit', { block: t.id });
      swing();
    }
    if (!Number.isFinite(time)) return;                 // unbreakable: the mitten still taps at it
    breaking.progress += time <= INSTANT ? 1 : dt / time;
    if (breaking.progress < 1) {
      crackFx.x = t.x; crackFx.y = t.y; crackFx.z = t.z; crackFx.progress = breaking.progress;
      fx().setBreaking(crackFx);
      return;
    }
    const { x, y, z, id } = breaking;
    stopBreaking();
    nextBlockDelay = NEXT_BLOCK_DELAY;
    if (game.authority.breakBlock(p.id, x, y, z)) {
      const e = fx();
      e.popBlock(x, y, z, id, false);
      e.burst(x, y, z, id, 14);
      audio('break', { block: id });
    }
    retarget(p);
  }

  // ---------------------------------------------------------------- attacking
  const pvp = () => !!(cfg.creative && cfg.creative.pvp);
  function attack(p, inp) {
    if (!inp.clicked('left') || spent.left) return;
    const t = interaction.target;
    if (t && t.kind === 'entity' && (t.entity.type !== 'player' || pvp())) {
      game.authority.attackEntity(p.id, t.entity.id);
      swing(); audio('swing');
    } else if (!t || t.kind === 'entity') {
      swing(); audio('swing');                          // a swipe at the air (or at a friend, with PvP off)
    }
  }

  // ---------------------------------------------------------------- placing, opening chests, writing on signs
  const write = (x, y, z) => {
    if (game.openOverlay && game.openOverlay('note') && game.notes && game.notes.openEditor) game.notes.openEditor(x, y, z);
  };

  // `key` is the held thing and `blockId` the block it places (null for a tool, any other thing or nothing).
  // A held block goes down on a left press too: the same path and the same repeat as the right button.
  function use(p, inp, dt, key, blockId) {
    const right = !spent.right && (inp.buttons.right || inp.clicked('right')), rightClick = right && inp.clicked('right');
    const left = leftDown && !spent.left && leftPlaces && blockId != null, leftClick = left && inp.clicked('left');
    if (!right && !left) { placeTimer = 0; return; }
    if (rightClick || leftClick) placeTimer = 0;
    placeTimer -= dt;
    if (placeTimer > 0) return;
    placeTimer = PLACE_EVERY;

    const t = interaction.target;
    if (t && t.kind === 'entity') {                       // a left click on a creature is a hit (see attack)
      const ents = game.entities;
      if (rightClick && ents && ents.interact) ents.interact(t.entity.id, p.id);
      return;
    }
    if (!t || t.kind !== 'block') return;
    const hit = BLOCKS[t.id];
    if (opens(hit, inp)) {                                // a press that cannot break opens the chest at once
      if (rightClick || leftClick) openChest(t);
      return;
    }
    if (hit.key === 'sign' && right && !shiftHeld(inp)) { // writing stays on the right button
      if (rightClick) write(t.x, t.y, t.z);
      return;
    }
    if (blockId == null) return;
    // Tall grass gives way to the new block instead of the block landing in front of it.
    const [x, y, z] = hit.replaceable ? [t.x, t.y, t.z] : [t.px, t.py, t.pz];
    if (!mayPlace(x, y, z, key)) return;
    if (!game.authority.placeBlock(p.id, x, y, z, key)) return;
    const e = fx();
    e.popBlock(x, y, z, blockId, true);
    e.burst(x, y, z, blockId, 6);
    audio('place', { block: blockId, y });
    swing();
    retarget(p);
    if (BLOCKS[blockId].key === 'sign') write(x, y, z);
  }

  // ---------------------------------------------------------------- pick block
  function pick(p, inp) {
    const t = interaction.target;
    if (!inp.clicked('middle') || !t || t.kind !== 'block' || !game.items) return;
    const key = game.items.itemOfBlock(t.id);
    if (!key || !p.unlocked.has(key)) return;
    const A = game.authority, slots = p.inventory.slots, sel = p.inventory.selected;
    const at = slots.indexOf(key);
    if (at >= 0 && at < 9) { A.selectSlot(p.id, at); return; }
    // Out of the satchel: swap with what is in the hand so nothing is ever duplicated.
    if (at >= 9) A.setSlot(p.id, at, slots[sel] || null);
    A.setSlot(p.id, sel, key);
  }

  // Once a frame: is the left button down, which job did this press go down with, and how long has it lasted;
  // and a spent press is over once its button is up or goes down again.
  function track(inp, dt, placing) {
    for (const b of SIDES) if (inp.clicked(b) || !inp.buttons[b]) spent[b] = false;
    if (fillWait > 0) fillWait -= dt;
    const down = inp.buttons.left || inp.clicked('left');
    leftUp = leftDown && !down;
    if (down && (inp.clicked('left') || !leftDown)) { leftPlaces = placing; leftFor = 0; }
    else if (down) leftFor += dt;
    leftDown = down;
  }

  function update(dt) {
    const p = game.localPlayer, inp = game.input;
    if (!p || !inp || p.dead) { clear(); return; }
    if ((game.layer && game.layer !== 'game') || (game.cinema && game.cinema.active)) { clear(); return; }
    hotbar(p, inp);
    retarget(p);
    const key = heldKey(p), blockId = blockOf(key);
    track(inp, dt, blockId != null);
    if (aimsAtDesk()) { useDesk(inp); return; }
    interaction.desk = false;
    fill(p, inp);
    mine(p, inp, dt, blockId != null);
    attack(p, inp);
    use(p, inp, dt, key, blockId);
    pick(p, inp);
  }

  return interaction;
}
