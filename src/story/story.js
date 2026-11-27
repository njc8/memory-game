// The story engine: the desk prologue, the two lists and the colour that comes back with play.
// docs/STORY.md is the design, docs/PHASE2.md ("Story engine (S)") the contract.
//
//   prologue  time frozen at flat noon (time.speed 0, t 0.33), colour 0. Each desk paper you break adds two
//             to the inbox and comes back a moment later. After 3 papers or 20 s a sheep bleats by the door.
//             Stepping out of the cabin starts time: phase outside.
//   outside   the play list ticks; each tick brings back 1/12 of the colour. The inbox refills (+1 every
//             40 s, +2 per desk paper) until 8 ticks: phase balanced.
//   balanced  the inbox stops refilling; each desk paper counts it down by 4. At 0: phase done.
//   done      any paper left on the desk lifts away, the desk stays clear and the game carries on; the
//             play list still ticks.
//
// createStory(game, places?) -> { update(dt), state, toJSON(), fromJSON(o), items }
// places is generate()'s result ({desk, cabin: {x0,z0,x1,z1}, flower, yard, papers}); defaults to
// game.places. Once the story is past the prologue, world.spawn is the yard in view of the cabin, so
// waking up never puts you back at the desk.
// Events: story:tick {id, ticks}, story:phase {phase, restored?}, story:inbox {count, restored?},
// and story:lure {x, y, z, entityId} when the prologue sheep bleats.
import { AIR, BLOCKS } from '../world/blocks.js';
import {
  ITEM_IDS, itemForKey, itemsForHarvest, houseCluster, prettyRow, onTower, onMountain, dugDown, farFrom,
  naturalSurface, createSunsetWatch, createNightWatch, createDiveWatch, paperId,
} from './triggers.js';

export { ITEM_IDS } from './triggers.js';

export const STORY = {
  prologueT: 0.33,          // flat office noon
  inboxStart: 12,           // docs/STORY.md: `Inbox (12)`
  inboxEvery: 40,           // seconds outside per new message
  paperAdds: 2,             // a desk paper broken before balance
  paperClears: 4,           // a desk paper broken once balanced
  balanceAt: 8,             // ticks
  refillDelay: 0.8,         // seconds before a broken desk paper comes back
  lureAfter: { seconds: 20, papers: 3 },
  lureEvery: 6,             // seconds between bleats
  lureNear: 10,             // an existing sheep this close to the flower will do
  flowerStamp: { r: 3, v: 1 },
  // The desk is painted faintly for good: in the colour-0 sketch the white paper stack is otherwise lost
  // against the white walls. Painted cells drop their pencil lines, so the stack reads as clean, tidy work.
  deskStamp: { r: 1.6, v: 0.55 },
};

// Modes where the world is running (main.js `live()` plus the name editor); anything else waits.
const IDLE_MODES = new Set(['boot', 'title', 'paused', 'dead']);

const freshItems = () => Object.fromEntries(ITEM_IDS.map(id => [id, { done: false, at: null }]));

export function createStory(game, places = game.places) {
  const { bus, world } = game;
  const P = places || {};
  const me = () => game.localPlayer;
  const isMe = id => !!me() && id === me().id;

  const state = { phase: 'prologue', items: freshItems(), ticks: 0, inbox: STORY.inboxStart, colour: 0 };

  // the cabin footprint, walls included; without one (a stub world) a 7 x 7 box around the spawn
  const sp = world.spawn || { x: world.sx / 2, z: world.sz / 2 };
  const cabin = P.cabin || { x0: Math.floor(sp.x) - 3, z0: Math.floor(sp.z) - 3, x1: Math.floor(sp.x) + 3, z1: Math.floor(sp.z) + 3 };
  const cabinCentre = { x: (cabin.x0 + cabin.x1 + 1) / 2, z: (cabin.z0 + cabin.z1 + 1) / 2 };
  const surface = game.surface || naturalSurface(world);

  const sunset = createSunsetWatch(), night = createNightWatch(), dive = createDiveWatch();
  let clock = 0, inboxTimer = 0, prologueTime = 0, prologuePapers = 0;
  let lured = false, lureTimer = 0, lureSheep = null;
  let pending = [];               // desk papers waiting to come back: {x, y, z, at}

  // ---------------------------------------------------------------- state changes
  // Wake up in the yard, facing the cabin, instead of at the desk.
  function spawnInYard() {
    const y = P.yard;
    if (!y || !Number.isFinite(y.x) || !Number.isFinite(y.y) || !Number.isFinite(y.z)) return;
    const x = Number.isInteger(y.x) ? y.x + 0.5 : y.x, z = Number.isInteger(y.z) ? y.z + 0.5 : y.z;
    const yaw = Number.isFinite(y.yaw) ? y.yaw : Math.atan2(-(cabinCentre.x - x), -(cabinCentre.z - z));
    world.spawn = { x, y: y.y, z, yaw };
  }
  function setPhase(phase) {
    if (state.phase === phase) return;
    state.phase = phase;
    if (phase !== 'prologue') { if (game.time) game.time.speed = 1; spawnInYard(); }
    if (phase === 'done') clearDesk(true);
    bus.emit('story:phase', { phase });
  }
  function setInbox(n) {
    n = Math.max(0, n | 0);
    if (n === state.inbox) return;
    state.inbox = n;
    bus.emit('story:inbox', { count: n });
  }
  function applyColour() {
    const r = game.renderer;
    if (r && typeof r.setColorLevel === 'function') {
      try { r.setColorLevel(state.colour); } catch (e) { console.error('[story] setColorLevel failed', e); }
    }
  }
  function tick(id) {
    const it = state.items[id];
    if (!it || it.done || state.phase === 'prologue') return false;
    it.done = true; it.at = Date.now();
    state.ticks = ITEM_IDS.filter(k => state.items[k].done).length;
    state.colour = Math.min(1, state.ticks / ITEM_IDS.length);
    applyColour();
    bus.emit('story:tick', { id, ticks: state.ticks });
    if (state.phase === 'outside' && state.ticks >= STORY.balanceAt) setPhase('balanced');
    return true;
  }
  const open = id => state.phase !== 'prologue' && !state.items[id].done;

  // ---------------------------------------------------------------- the desk
  function atDesk(x, y, z) {
    const d = P.desk;
    if (Array.isArray(P.papers) && P.papers.some(c => c.x === x && c.y === y && c.z === z)) return true;
    if (!d) return !Array.isArray(P.papers);
    return Math.abs(x - d.x) <= 2 && Math.abs(z - d.z) <= 2 && y >= d.y && y <= d.y + 8;
  }
  function paperBroken(e) {
    if (!isMe(e.by) || !atDesk(e.x, e.y, e.z)) return;
    if (state.phase === 'prologue') { prologuePapers++; setInbox(state.inbox + STORY.paperAdds); }
    else if (state.phase === 'outside') setInbox(state.inbox + STORY.paperAdds);
    else if (state.phase === 'balanced') {
      setInbox(state.inbox - STORY.paperClears);
      if (state.inbox === 0) setPhase('done');
    }
    if (state.phase !== 'done') pending.push({ x: e.x, y: e.y, z: e.z, at: clock + STORY.refillDelay });
  }
  const overlapsPlayer = (x, y, z) => {
    for (const p of game.players ? game.players.values() : []) {
      const b = p.body;
      if (!p.dead && x + 1 > b.pos.x - b.hw && x < b.pos.x + b.hw && z + 1 > b.pos.z - b.hw && z < b.pos.z + b.hw && y + 1 > b.pos.y && y < b.pos.y + b.h) return true;
    }
    return false;
  };
  // The desk's paper cells: where V1 stacked them, else any paper standing on or above the desk.
  function deskPapers() {
    if (Array.isArray(P.papers)) return P.papers;
    const d = P.desk, id = paperId(), out = [];
    if (!d || id < 0) return out;
    for (let x = d.x - 2; x <= d.x + 2; x++) for (let z = d.z - 2; z <= d.z + 2; z++) for (let y = d.y; y <= d.y + 8; y++) {
      if (world.get(x, y, z) === id) out.push({ x, y, z });
    }
    return out;
  }
  // Done for today: whatever paper is still on the desk lifts away, so the desk is clear.
  function clearDesk(show) {
    pending = [];
    const id = paperId();
    if (id < 0) return;
    const fx = show && game.renderer && game.renderer.effects;
    for (const c of deskPapers()) {
      if (world.get(c.x, c.y, c.z) !== id) continue;
      world.set(c.x, c.y, c.z, AIR, { by: 'story' });
      if (!fx) continue;
      try {
        if (fx.popBlock) fx.popBlock(c.x, c.y, c.z, id, false);
        if (fx.burst) fx.burst(c.x, c.y, c.z, id, 8);
      } catch (e) { /* cosmetic */ }
    }
  }
  function refillPapers() {
    if (!pending.length) return;
    const id = paperId();
    pending = pending.filter(r => {
      if (r.at > clock) return true;
      if (state.phase === 'done' || id < 0 || world.get(r.x, r.y, r.z) !== AIR) return false;
      if (overlapsPlayer(r.x, r.y, r.z)) { r.at = clock + 0.5; return true; }
      world.set(r.x, r.y, r.z, id, { by: 'story' });
      const fx = game.renderer && game.renderer.effects;
      if (fx && fx.popBlock) { try { fx.popBlock(r.x, r.y, r.z, id, true); } catch (e) { /* cosmetic */ } }
      return false;
    });
  }

  // ---------------------------------------------------------------- the prologue sheep
  function findLureSheep() {
    const ents = game.entities, f = P.flower;
    if (!ents || !ents.list) return null;
    if (lureSheep) { const e = ents.list.find(x => x.id === lureSheep && !x.dying && !x.gone); if (e) return e; }
    const cx = f ? f.x + 0.5 : cabinCentre.x, cz = f ? f.z + 0.5 : cabinCentre.z;
    let best = null, bd = STORY.lureNear;
    for (const e of ents.list) {
      if (e.type !== 'sheep' || e.dying || e.gone) continue;
      const d = Math.hypot(e.body.pos.x - cx, e.body.pos.z - cz);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best && ents.spawn) {
      // three blocks past the flower, away from the cabin, on dry ground
      const f0 = f || { x: Math.floor(cabin.x1) + 2, z: Math.floor(cabinCentre.z) };
      let dx = f0.x + 0.5 - cabinCentre.x, dz = f0.z + 0.5 - cabinCentre.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      for (const k of [3, 2, 4, 1]) {
        const x = Math.floor(f0.x + 0.5 + dx * k), z = Math.floor(f0.z + 0.5 + dz * k), g = world.topY(x, z);
        if (g < 0 || !BLOCKS[world.get(x, g, z)].solid) continue;
        try { best = ents.spawn('sheep', x + 0.5, g + 1, z + 0.5); } catch (e) { console.error('[story] could not spawn the sheep', e); }
        break;
      }
    }
    lureSheep = best ? best.id : null;
    return best;
  }
  function bleat() {
    const e = findLureSheep(), f = P.flower;
    const pos = e ? { x: e.body.pos.x, y: e.body.pos.y + 1, z: e.body.pos.z } : f ? { x: f.x + 0.5, y: f.y + 1, z: f.z + 0.5 } : null;
    if (!pos) return;
    if (game.audio && game.audio.play) game.audio.play('mob:sheep', pos);
    bus.emit('story:lure', { ...pos, entityId: e ? e.id : null });
  }
  function updatePrologue(dt) {
    if (game.time) game.time.speed = 0;
    prologueTime += dt;
    if (!lured && (prologueTime >= STORY.lureAfter.seconds || prologuePapers >= STORY.lureAfter.papers)) {
      lured = true; lureTimer = 0;
    }
    if (lured && (lureTimer -= dt) <= 0) { lureTimer = STORY.lureEvery; bleat(); }
    const p = me();
    if (p && !p.dead) {
      const x = Math.floor(p.body.pos.x), z = Math.floor(p.body.pos.z);
      if (x < cabin.x0 || x > cabin.x1 || z < cabin.z0 || z > cabin.z1) setPhase('outside');
    }
  }

  // ---------------------------------------------------------------- the play list, every frame
  function outdoors(p) {
    const L = game.light;
    if (!L || !L.getSky) return true;
    return L.getSky(Math.floor(p.body.pos.x), Math.floor(p.body.pos.y + 1.6), Math.floor(p.body.pos.z)) >= 10;
  }
  function checkFrame(dt) {
    const p = me();
    if (!p) return;
    const b = p.body, alive = !p.dead, time = game.time;
    if (time) {
      const gdt = dt * (time.speed || 0);
      if (sunset.step(gdt, { t: time.t, outdoors: alive && outdoors(p), alive, x: b.pos.x, z: b.pos.z }) && open('sunset')) tick('sunset');
      if (night.step({ t: time.t, phase: time.phase(), alive }) && open('first_night')) tick('first_night');
    }
    if (!alive) { dive.reset(); return; }
    if (dive.step(b) && open('high_dive')) tick('high_dive');
    if (open('dig_down') && dugDown(world, surface, b)) tick('dig_down');
    if (open('tower') && onTower(world, b)) tick('tower');
    if (open('mountain_top') && onMountain(world, b)) tick('mountain_top');
    if (open('get_lost') && farFrom(b.pos, cabinCentre)) tick('get_lost');
  }

  // ---------------------------------------------------------------- events
  const offs = [
    bus.on('item:unlocked', e => { if (isMe(e.id)) { const id = itemForKey(e.key); if (id && open(id)) tick(id); } }),
    bus.on('block:broken', e => {
      if (e.id === paperId() && paperId() >= 0) { paperBroken(e); return; }
      if (!isMe(e.by)) return;
      for (const id of itemsForHarvest(e.id, e.harvest)) if (open(id)) tick(id);
    }),
    bus.on('block:placed', e => {
      if (!isMe(e.by)) return;
      if (open('bad_house') && houseCluster(world, e.x, e.y, e.z)) tick('bad_house');
      if (open('pretty_thing') && prettyRow(world, e.x, e.y, e.z)) tick('pretty_thing');
    }),
    bus.on('entity:named', e => { if (e.type === 'sheep' && isMe(e.by) && open('name_sheep')) tick('name_sheep'); }),
  ];

  // ---------------------------------------------------------------- boot
  // A fresh story starts frozen at noon. main.js restored any saved time of day before this runs, so
  // keep it: fromJSON puts it back when the saved story is already past the prologue.
  const bootT = game.time ? game.time.t : 0;
  if (game.time) { game.time.speed = 0; game.time.t = STORY.prologueT; }
  applyColour();
  const mem = game.renderer && game.renderer.memory;
  if (mem && mem.stamp) {
    if (P.flower) mem.stamp(P.flower.x + 0.5, P.flower.z + 0.5, STORY.flowerStamp.r, STORY.flowerStamp.v, true);
    if (P.desk) mem.stamp(P.desk.x + 0.5, P.desk.z + 0.5, STORY.deskStamp.r, STORY.deskStamp.v, true);
  }

  const story = {
    state,
    items: ITEM_IDS,
    cabin, cabinCentre,

    update(dt) {
      if (IDLE_MODES.has(game.mode)) return;
      clock += dt;
      refillPapers();
      if (state.phase === 'prologue') { updatePrologue(dt); return; }
      if (state.phase === 'outside') {
        inboxTimer += dt;
        let n = state.inbox;
        while (inboxTimer >= STORY.inboxEvery) { inboxTimer -= STORY.inboxEvery; n++; }
        setInbox(n);
      }
      checkFrame(dt);
    },

    toJSON() {
      return {
        v: 1,
        phase: state.phase,
        items: JSON.parse(JSON.stringify(state.items)),
        ticks: state.ticks, inbox: state.inbox, colour: state.colour,
        track: {
          inboxTimer, prologueTime, prologuePapers, lured,
          sunset: sunset.toJSON(), night: night.toJSON(),
          pending: pending.map(r => [r.x, r.y, r.z]),
        },
      };
    },

    fromJSON(o) {
      if (!o || typeof o !== 'object') return false;
      let phase = ['prologue', 'outside', 'balanced', 'done'].includes(o.phase) ? o.phase : 'prologue';
      state.items = freshItems();
      for (const id of ITEM_IDS) {
        const it = o.items && o.items[id];
        if (it && it.done) state.items[id] = { done: true, at: it.at ?? null };
      }
      state.ticks = ITEM_IDS.filter(k => state.items[k].done).length;
      state.colour = Math.min(1, state.ticks / ITEM_IDS.length);
      state.inbox = Math.max(0, Number.isFinite(o.inbox) ? o.inbox | 0 : STORY.inboxStart);
      if (phase === 'outside' && state.ticks >= STORY.balanceAt) phase = 'balanced';
      state.phase = phase;
      const t = o.track || {};
      inboxTimer = +t.inboxTimer || 0; prologueTime = +t.prologueTime || 0; prologuePapers = t.prologuePapers | 0;
      lured = !!t.lured; lureTimer = 0; lureSheep = null;
      sunset.fromJSON(t.sunset); night.fromJSON(t.night); dive.reset();
      pending = Array.isArray(t.pending) ? t.pending.map(([x, y, z]) => ({ x, y, z, at: clock + STORY.refillDelay })) : [];
      if (game.time) {
        if (phase === 'prologue') { game.time.speed = 0; game.time.t = STORY.prologueT; }
        else { game.time.speed = 1; if (clock === 0) game.time.t = bootT; }
      }
      if (phase !== 'prologue') spawnInYard();
      if (phase === 'done') clearDesk(false);
      applyColour();
      bus.emit('story:phase', { phase, restored: true });
      bus.emit('story:inbox', { count: state.inbox, restored: true });
      return true;
    },

    // For tests and debugging: tick an item by hand (respects the same rules as a real trigger).
    tick: id => tick(id),
    dispose() { for (const off of offs) off(); },
  };
  return story;
}
