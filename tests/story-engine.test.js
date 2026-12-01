// The story director end to end in node (src/story/story.js): a small island with a tree, an open yard with
// the kid's old chest on its grass, the kid's mine with rubble in its doorway, the two story chests and a
// meadow desk; fake
// lanes that record what the story asked of them (the room and its props, the haunt, the desktop, the
// camera, the walker, the office's words, the chest screen, the horde); the real bus, time, items,
// inventory, memories, authority, steps and chapter checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import { Events } from '../src/core/events.js';
import { createTime } from '../src/core/time.js';
import { makeBody } from '../src/player/physics.js';
import { createInventory } from '../src/items/inventory.js';
import { items } from '../src/items/items.js';
import { createMemories } from '../src/items/memories.js';
import { createAuthority } from '../src/core/authority.js';
import { configFor, parseLaunch } from '../src/config.js';
import { createStory, CHAPTERS, STORY } from '../src/story/story.js';
import { FIGHT } from '../src/story/fight.js';
import { currentStep } from '../src/story/steps.js';
import { housePlanAt } from '../src/world/gen-story.js';

const G = 20, ID = k => BLOCK[k].id;
const flush = () => new Promise(r => setImmediate(r));

// The kid's old chest, standing on the yard's grass north-west of the yard point (places.oldChest); there is
// no house on the island (chapter 3 builds your own).
const OLD = { x: 66, y: G + 1, z: 58 };
// The plan of the house chapter 3 has you build (places.housePlan, as gen-story.js draws it): a 4 x 4
// footprint at x 60..63, z 60..63 on the grass, its doorway in the east wall at (63, 62), facing the yard
// point; the room x 61..62, z 61..62.
const PLAN = housePlanAt(60, 60, G, [1, 0], 1, Object.fromEntries(Object.keys(BLOCK).map(k => [k, ID(k)])));
const MINE = {
  entrance: { x: 40, y: G + 1, z: 84 }, chest: { x: 40, y: G + 1, z: 90 },
  rubble: [{ x: 40, y: G + 1, z: 84 }, { x: 40, y: G + 2, z: 84 }],
};

function island() {
  const world = new World({ sx: 128, sy: 48, sz: 128, chunk: 16, sea: 2 });
  for (let z = 0; z < 128; z++) for (let x = 0; x < 128; x++) for (let y = 0; y <= G; y++) world.setRaw(x, y, z, y === G ? ID('grass') : ID('stone'));
  for (let y = G + 1; y <= G + 4; y++) world.setRaw(70, y, 52, ID('oak_log'));                 // the tree, north of the yard
  for (let z = 50; z <= 54; z++) for (let x = 68; x <= 72; x++) if (x !== 70 || z !== 52) world.setRaw(x, G + 4, z, ID('oak_leaves'));
  // the kid's old chest in the yard, with the torch
  world.setRaw(OLD.x, OLD.y, OLD.z, ID('chest'));
  world.setChest(OLD.x, OLD.y, OLD.z, ['torch'], true);
  // the kid's mine: rubble in the doorway, the chest with the diamond
  for (const c of MINE.rubble) world.setRaw(c.x, c.y, c.z, ID('cobblestone'));
  world.setRaw(MINE.chest.x, MINE.chest.y, MINE.chest.z, ID('chest'));
  world.setChest(MINE.chest.x, MINE.chest.y, MINE.chest.z, ['diamond'], true);
  world.recomputeTops();
  world.spawn = { x: 30.5, y: G + 1, z: 30.5, yaw: 0 };         // the generated spawn
  return world;
}

// The office floor of the fakes, in island coordinates: your desk near the front, the cooler in the back
// west corner, the printer against the back wall on the east side, the shredder on the west wall.
const SEAT = { x: 6, y: 2, z: 6, yaw: 0, pitch: -0.1 };
const SPOTS = { cooler: { x: 1.5, y: 1, z: 15.5 }, printer: { x: 16.5, y: 1, z: 15.5 }, shredder: { x: 1.5, y: 1, z: 4.5 } };

// `tasks: true` makes the fake desktop tell of its tasks as lane D's does (a task starts when it is asked
// for, and an errand ends when the story finishes it).
// `errand: false` leaves the room with no errand module (main.js's stand-in answers nothing).
// `plan: false` leaves the island with no plan of a house (places.housePlan).
function setup({ lanes = true, walker = true, haunt = true, ui = true, errand = true, tasks = false, never = [], throws = [], t = 0.3, plan = true } = {}) {
  const world = island();
  const places = {
    yard: { x: 70, y: G + 1, z: 64, yaw: 1.2 },
    oldChest: { ...OLD },
    ...(plan ? { housePlan: JSON.parse(JSON.stringify(PLAN)) } : {}),
    mine: { entrance: { ...MINE.entrance }, chest: { ...MINE.chest }, rubble: MINE.rubble.map(c => ({ ...c })) },
    meadowDesk: { x: 64, y: G + 1, z: 40, yaw: Math.PI / 2 },
  };
  const bus = new Events(), events = [];
  for (const name of ['story:chapter', 'story:step', 'story:goal', 'story:thought', 'story:layer', 'story:music', 'story:done', 'story:tick']) bus.on(name, e => events.push([name, e]));
  const body = makeBody({ halfWidth: 0.3, height: 1.8 });
  body.pos.x = 30.5; body.pos.y = G + 1; body.pos.z = 30.5; body.onGround = true;
  const me = {
    id: 'local', name: 'You', body, yaw: 0, pitch: 0, dead: false, unlocked: new Set(), inventory: createInventory(),
    health: 20, maxHealth: 20, lastHurt: -99, lastAttack: -9,
  };
  const rec = { calls: [], stamps: [], sounds: [], peel: [], effects: [] };
  const log = (...a) => rec.calls.push(a);
  const promise = name => (never.includes(name) ? new Promise(() => {}) : Promise.resolve());
  const guard = (name, fn) => (...a) => { if (throws.includes(name)) throw new Error('boom: ' + name); return fn(...a); };
  let clockS = 0;
  const game = {
    bus, world, mode: 'play', places, config: configFor(parseLaunch('')),
    clock: () => clockS, advance: dt => { clockS += dt; },
    time: createTime({ length: 450, start: t }),
    players: new Map([['local', me]]), localPlayer: me,
    items, createInventory,
    renderer: {
      setLayer: l => log('setLayer', l),
      memory: { stamp: (...a) => rec.stamps.push(a) },
      effects: { popBlock: (...a) => rec.effects.push(['pop', ...a]), burst: (...a) => rec.effects.push(['burst', ...a]) },
    },
    audio: { play: (name, o) => rec.sounds.push([name, o]) },
    light: { getSky: () => 15 },
    // lane E2's horde, recorded; nothing walks this island
    entities: { list: [], occupies: () => false, horde: opts => { log('horde', opts && JSON.parse(JSON.stringify(opts))); rec.horde = opts; return !!opts; } },
    // lane K's card: the satchel, or a chest (the tests open and close it by hand)
    inventoryScreen: { isOpen: false, isChestOpen: false, chestAt: null, highlight: key => log('highlight', key) },
  };
  game.authority = createAuthority(game);
  game.memories = createMemories(game);
  // what the story itself gave you (the safety nets), as memories.collect was asked
  { const collect = game.memories.collect.bind(game.memories); game.memories.collect = (p, keys, info) => { if (info && info.source === 'story') log('collect', keys, info.source); return collect(p, keys, info); }; }
  if (lanes) {
    game.office = {
      seat: { ...SEAT }, blinds: { x: 6, y: 3, z: 10 }, stand: { x: 6, y: 1, z: 7, yaw: 0 },
      monitor: { x: 6, y: 2.2, z: 5 }, spots: SPOTS,
      things: [
        { id: 'desk-2', kind: 'desk', x0: 9, y0: 1, z0: 4.5, x1: 11, y1: 2, z1: 5.5 },        // another desk (yours is not a thing)
        { id: 'cooler', kind: 'cooler', x0: 1, y0: 1, z0: 15, x1: 2, y1: 2.5, z1: 16 },
        { id: 'printer', kind: 'printer', x0: 16, y0: 1, z0: 15, x1: 17, y1: 2, z1: 16 },
        { id: 'shredder', kind: 'shredder', x0: 1, y0: 1, z0: 4, x1: 2, y1: 2, z1: 5 },
      ],
      setStage: guard('setStage', (n, o) => log('setStage', n, o)),
      props: {
        blindsGlow: v => { rec.glow = v; }, cupFlower: on => log('cupFlower', on), drips: v => { rec.drips = v; },
        lamp: on => log('lamp', on), peel: v => rec.peel.push(v), dawn: v => { rec.dawn = v; },
        lightsOut: sec => { log('lightsOut', sec); return promise('lightsOut'); },
        lightsOn: sec => { log('lightsOn', sec); return promise('lightsOn'); },
        blackout: on => log('blackout', on),
        monitors: (mode, opts) => { log('monitors', mode, opts); return promise('monitors'); },
      },
    };
    if (haunt) {
      game.office.haunt = {
        paint: { stamp: (...a) => log('paint.stamp', ...a), clear: () => log('paint.clear') },
        setStage: (n, o) => log('haunt.setStage', n, o),
        bleed: sec => { log('bleed', sec); return promise('bleed'); },
        pathTo: (to, sec) => { log('pathTo', { ...to }, sec); return promise('pathTo'); },
        clearPath: () => log('clearPath'),
        live: (on, eye) => (eye === undefined ? log('live', on) : log('live', on, eye)), leaves: rate => log('leaves', rate),
        pages: sec => { log('pages', sec); return promise('pages'); },
        grass: sec => { log('grass', sec); return promise('grass'); },
        sheep: action => { log('sheep', action); return promise('sheep'); },
        fireflies: v => { rec.fireflies = v; }, wallGlow: v => { rec.wallGlow = v; }, sunlight: v => { rec.sunlight = v; },
        rush: sec => { log('rush', sec); return promise('rush'); },
      };
    }
    if (errand) {
      // as lane errand's module does in short: the printer with "Print the report." up collects it (or, while the
      // director has it haunted, says so on the bus and nothing more), the shredder with "Shred the report." up
      // shreds it; anything else is not the errand's
      const E = game.office.errand = {
        haunted: false, prompt: '',
        use(e) {
          log('errand.use', e && e.kind, E.haunted);
          if (!e) return false;
          if (e.kind === 'printer' && rec.task === 'print') {
            if (E.haunted) { bus.emit('errand:haunt', { x: e.x, y: e.y, z: e.z }); return true; }
            return game.desktop.finishTask('print');
          }
          if (e.kind === 'shredder' && rec.task === 'shred') return game.desktop.finishTask('shred');
          return false;
        },
        reset() { log('errand.reset'); E.haunted = false; },
      };
    }
    game.desktop = {
      open: () => log('desktop.open'), close: () => log('desktop.close'),
      // (lane D puts the task on the screen away, without a word, when the window opens over it)
      showGameWindow: guard('showGameWindow', v => { log('show', v); rec.task = null; return promise('showGameWindow'); }),
      hideGameWindow: () => log('hide'),
      nextTask: name => { log('nextTask', name); rec.task = name; if (tasks) bus.emit('desktop:task', { name, done: false }); },
      // as lane D's: with a name, only if that task is the one that is up; says whether it did
      finishTask: name => {
        log('finishTask', name);
        const did = rec.task === name;
        if (did) {
          rec.task = null;
          if (tasks) bus.emit('desktop:task', { name, done: true });
          // lane D's taskAfter: the shredding follows the printing by itself (not something the story asked for)
          if (name === 'print') { rec.task = 'shred'; if (tasks) bus.emit('desktop:task', { name: 'shred', done: false }); }
        }
        return did;
      },
      setStage: n => log('desktop.setStage', n),
      autoClose: () => { log('autoClose'); return promise('autoClose'); },
      refuseClose: () => { log('refuseClose'); return promise('refuseClose'); },
      dot: on => log('dot', on), blackout: on => log('desktop.blackout', on),
      showBreak: () => log('showBreak'), hideBreak: () => log('hideBreak'),
    };
    if (walker) {
      game.walker = {
        posture: 'seated', pos: { x: SEAT.x, y: 1, z: SEAT.z },
        standUp() { log('standUp'); this.posture = 'standing'; this.pos = { ...game.office.stand }; bus.emit('office:posture', { posture: 'standing' }); return promise('standUp'); },
        sitDown() { log('sitDown'); this.posture = 'seated'; bus.emit('office:posture', { posture: 'seated' }); return promise('sitDown'); },
        lock: on => log('lock', on),
      };
    }
    if (ui) {
      rec.work = [];                  // the work line, every time it changed: [text, pulse]
      game.officeUi = {
        showOpening: lines => { log('showOpening', lines); return promise('showOpening'); },
        say: (text, sec) => log('say', text, sec), update() {},
        work: (text, o) => rec.work.push([text, !!(o && o.pulse)]),
      };
    }
    game.cinema = {
      seat: () => { log('seat'); return promise('seat'); }, stand: (sec, to) => { log('stand', sec, to); return promise('stand'); },
      look: (y, p, s) => { log('look', y, p); return promise('look'); }, lookAt: (at, s) => { log('lookAt', at); return promise('lookAt'); },
      dollyIntoMonitor: s => { log('dolly'); return promise('dollyIntoMonitor'); },
      pullOut: s => { log('pullOut'); return promise('pullOut'); },
      leanBack: s => { log('leanBack', s); return promise('leanBack'); },
      wipe: (kind, s) => { log('wipe', kind); return promise('wipe'); },
    };
  }
  const story = createStory(game);
  // the card as lane K's opens and closes it
  const card = game.inventoryScreen;
  const openSatchel = () => { card.isOpen = true; card.isChestOpen = false; card.chestAt = null; game.mode = 'inventory'; };
  const openChest = c => { card.isOpen = true; card.isChestOpen = true; card.chestAt = { x: c.x, y: c.y, z: c.z }; game.mode = 'inventory'; };
  const closeCard = () => { card.isOpen = false; card.isChestOpen = false; card.chestAt = null; game.mode = 'play'; };
  // stand somewhere on the island, on the ground
  const standAt = (x, z, y = G + 1) => { body.pos.x = x; body.pos.y = y; body.pos.z = z; body.vel.x = body.vel.y = body.vel.z = 0; };
  // remember a thing and hold it, as making it does
  const hold = key => { me.unlocked.add(key); me.inventory.set(0, key); me.inventory.selected = 0; };
  return { game, story, world, me, body, bus, events, rec, places, card, openSatchel, openChest, closeCard, standAt, hold, names: () => rec.calls.map(c => c[0]) };
}

// main.js in miniature: game time runs only in the game layer
async function run(s, seconds, dt = 1 / 20) {
  for (let t = 0; t < seconds; t += dt) {
    if (s.game.layer === 'game' && ['play', 'resuming', 'inventory'].includes(s.game.mode)) s.game.time.update(dt);
    s.story.update(dt);
    await flush();
  }
}
async function until(s, pred, max = 120, dt = 1 / 20) {
  for (let t = 0; t < max; t += dt) {
    if (pred()) return t;
    await run(s, dt, dt);
  }
  assert.fail('timed out waiting (' + max + ' s): chapter ' + s.story.state.chapter + ' step ' + s.story.state.step);
}
const step = s => s.story.state.step;
// Through the opening (a fresh story) to the first frame of the office stretch.
async function boot(s) {
  await until(s, () => step(s) === 'office', 40);
}
// The player gets up (as a W keydown does through lane C's walker) and walks somewhere on the floor.
function walkTo(s, at) {
  const w = s.game.walker;
  if (w.posture !== 'standing') { w.posture = 'standing'; s.bus.emit('office:posture', { posture: 'standing' }); }
  w.pos = { x: at.x, y: 1, z: at.z };
}
// ... and back into the chair (as clicking it does).
function sit(s) {
  const w = s.game.walker;
  if (w && w.posture !== 'seated') { w.posture = 'seated'; s.bus.emit('office:posture', { posture: 'seated' }); }
}
// `n` tasks finished at the desk, as lane D says so (an ordinary task of the round).
function doWork(s, n = 1) {
  for (let i = 0; i < n; i++) { if (s.rec.task && !['print', 'shred', 'sheet', 'sync'].includes(s.rec.task)) s.rec.task = null; s.bus.emit('desktop:task', { name: 'inbox', done: true }); }
}
// One frame of a player who does the work as the work line asks: a task every two seconds at the desk (the
// errands at their machines), up for the break and for the haunted printer, back in the chair otherwise.
// Staged tasks (the spreadsheet, Sync) are what the arrival happens in: they are left on the screen.
function worker(s, ch) {
  if (step(s) !== 'office') return;
  const w = s.game.walker;
  if (ch === 1 && calls(s, 'showBreak').length) { if (w) walkTo(s, SPOTS.cooler); return; }
  if (ch === 2 && s.rec.task === 'print') { if (w) walkTo(s, SPOTS.printer); return; }
  sit(s);
  const t = s.story.debug.clock;
  if (t - (s.rec.workAt ?? -1e9) < 2) return;
  s.rec.workAt = t;
  if (s.rec.task === 'print') use(s, 'printer');
  else if (s.rec.task === 'shred') use(s, 'shredder');
  else if (s.rec.task !== 'sheet' && s.rec.task !== 'sync') doWork(s, 1);
}
// The names in `want` appear in `names` in that order (other calls may come between them).
function inOrder(names, want, what = '') {
  let i = -1;
  for (const w of want) {
    const j = names.indexOf(w, i + 1);
    assert.ok(j >= 0, what + ' missing or out of order: ' + w + ' after ' + (want[want.indexOf(w) - 1] || 'the start') + ' in ' + names.join(' '));
    i = j;
  }
}
// A player at the desk for the whole story, frame by frame: does the work as the work line asks (worker()),
// and comes back to sit and press Play when a window is open. `sits: false`: gets up in every stretch and
// never sits down or presses anything (so can do no work: the stretch is ended by debug.office()).
// Chapter goals are met by the debug hook. Returns, per chapter, what the office part asked of the lanes and
// how long it took.
async function playThrough(s, { sits = true } = {}) {
  const parts = {};
  for (let ch = 1; ch <= 5; ch++) {
    await until(s, () => s.story.state.chapter === ch && step(s) === 'office', 80);
    const from = s.rec.calls.length, heard = s.rec.sounds.length, t0 = s.story.debug.clock;
    await until(s, () => {
      const w = s.game.walker;
      if (step(s) === 'office') {
        if (!sits) { if (w) walkTo(s, { x: 12, z: 10 }); s.story.debug.office(); }
        else worker(s, ch);
      }
      if (sits && s.story.debug.arrived) {
        if (w && w.posture === 'standing') { w.posture = 'seated'; s.bus.emit('office:posture', { posture: 'seated' }); }
        s.bus.emit('desktop:play', {});
      }
      return step(s) === 'play';
    }, 200);
    const made = s.rec.calls.slice(from);
    parts[ch] = { calls: made, names: made.map(c => c[0]), sounds: s.rec.sounds.slice(heard).map(c => c[0]), took: s.story.debug.clock - t0 };
    s.story.debug.goal();
  }
  await until(s, () => s.story.state.done, 80);
  return parts;
}
const use = (s, id) => { const t = s.game.office.things.find(q => q.id === id); s.bus.emit('office:use', { id, kind: t.kind, x: t.x0, y: t.y0, z: t.z0 }); };
const calls = (s, name) => s.rec.calls.filter(c => c[0] === name);
// From the office into the chapter: the window opens and the player clicks Play.
async function intoChapter(s) {
  s.story.debug.office();
  await until(s, () => step(s) === 'window');
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
}
async function outOfChapter(s, next) {
  await until(s, () => s.story.state.chapter === next && step(s) === 'office', 40);
}

test('a fresh story opens on black: the two lines, then the lights stutter on and the computer wakes', async () => {
  const s = setup();
  assert.equal(s.game.layer, 'office');
  assert.equal(s.story.state.chapter, 0);
  assert.ok('chapter' in s.story.state, 'the HUD hushes its own goal line when it sees a chapter');
  await run(s, 0.1);
  assert.equal(step(s), 'opening');
  assert.equal(s.story.state.chapter, 0, 'the story has not begun yet');
  assert.deepEqual(calls(s, 'showOpening'), [['showOpening', ['There is always one more thing to finish first.', 'I can\'t remember the last time I played.']]]);
  assert.deepEqual(calls(s, 'lock'), [['lock', true]], 'held in the chair');
  assert.deepEqual(calls(s, 'blackout')[0], ['blackout', true], 'the room is dark under the black: nothing lit, nothing humming');
  assert.ok(!s.names().includes('desktop.open'), 'the computer is still asleep');
  await boot(s);
  assert.equal(s.story.state.chapter, 1);
  assert.deepEqual(calls(s, 'lightsOn'), [['lightsOn', STORY.opening.lights]]);
  assert.equal(STORY.opening.lights, 2.5);
  assert.ok(s.story.debug.clock >= STORY.opening.dark + STORY.opening.after - 0.1 && STORY.opening.dark >= 0.5, 'a moment of dark floor before the first row strikes');
  assert.deepEqual(calls(s, 'lock'), [['lock', true], ['lock', false]], 'and let go when it is over');
  const n = s.names(), at = name => n.indexOf(name);
  assert.ok(at('showOpening') > at('lock') && at('lightsOn') > at('showOpening') && at('desktop.open') > at('lightsOn'), n.join(' '));
  assert.ok(at('blackout') < at('showOpening') && n.lastIndexOf('blackout') > at('lightsOn'), 'dark before the words, and never left dark after the lights');
  assert.deepEqual(calls(s, 'blackout').pop(), ['blackout', false]);
  assert.ok(n.indexOf('lock', at('lock') + 1) < at('desktop.open'), 'free to stand up by the time the computer is on');
  assert.deepEqual(calls(s, 'setStage')[0], ['setStage', 0, { instant: true }]);
  assert.ok(n.includes('seat'));
  const told = s.events.filter(([nm]) => nm === 'story:step' || nm === 'story:chapter').map(([nm, e]) => nm + ' ' + (e.step || e.chapter));
  assert.deepEqual(told.slice(0, 3), ['story:step opening', 'story:chapter 1', 'story:step office']);
  // the island waits in the yard, facing the tree
  assert.deepEqual([s.game.world.spawn.x, s.game.world.spawn.z], [70.5, 64.5]);
  const f = { x: -Math.sin(s.game.world.spawn.yaw), z: -Math.cos(s.game.world.spawn.yaw) };
  assert.ok(f.z < -0.9, 'looks north at the tree');
});

test('a restored save skips the opening; one from inside the opening plays it again', async () => {
  const fresh = setup();
  await run(fresh, 0.1);
  const early = JSON.parse(JSON.stringify(fresh.story.toJSON()));
  assert.equal(early.chapter, 0, 'the opening is before chapter 1');
  await boot(fresh);
  const later = JSON.parse(JSON.stringify(fresh.story.toJSON()));
  assert.equal(later.chapter, 1);

  const a = setup();
  assert.equal(a.story.fromJSON(later), true);
  await run(a, 0.2);
  assert.equal(step(a), 'office');
  assert.equal(calls(a, 'showOpening').length + calls(a, 'lightsOn').length + calls(a, 'lock').length, 0, 'straight to the desk');
  assert.ok(a.events.some(([n, e]) => n === 'story:chapter' && e.chapter === 1 && e.restored));

  const b = setup();
  assert.equal(b.story.fromJSON(early), true);
  await run(b, 0.2);
  assert.equal(step(b), 'opening');
  assert.equal(calls(b, 'showOpening').length, 1);
});

test('the opening never stalls: lines that never end, lights that never come on, no words at all', async () => {
  const a = setup({ never: ['showOpening', 'lightsOn'] });
  const took = await until(a, () => step(a) === 'office', 60);
  assert.ok(took <= STORY.opening.lines + STORY.opening.dark + STORY.opening.lights + 2 * STORY.slack + STORY.opening.after + 0.5, 'let go after ' + took.toFixed(1) + ' s');
  assert.deepEqual(calls(a, 'lock').pop(), ['lock', false]);

  const b = setup({ ui: false, walker: false, haunt: false });
  await until(b, () => step(b) === 'office', 5);
  assert.deepEqual(calls(b, 'lightsOn'), [['lightsOn', 2.5]]);

  const c = setup({ lanes: false });
  await until(c, () => step(c) === 'office', 5);
});

test('the opening waits with the game, and the debug hooks cut it short', async () => {
  const a = setup({ never: ['showOpening'] });
  await run(a, 0.1);
  a.game.mode = 'paused';
  await run(a, 60);
  assert.equal(step(a), 'opening', 'a pause holds it');
  a.game.mode = 'play';
  a.story.debug.skip();
  assert.equal(step(a), 'office');
  assert.deepEqual(calls(a, 'showOpening').pop(), ['showOpening', []], 'the black lifts at once');
  assert.deepEqual(calls(a, 'blackout'), [['blackout', true], ['blackout', false]], 'and the room is lit again');
  assert.deepEqual(calls(a, 'lock').pop(), ['lock', false]);

  const b = setup({ never: ['showOpening'] });
  await run(b, 0.1);
  b.story.debug.office();
  await until(b, () => step(b) === 'window', 1);

  const c = setup();
  c.story.debug.skip();                       // before the first frame: no opening at all
  await run(c, 0.1);
  assert.equal(step(c), 'office');
  assert.equal(calls(c, 'showOpening').length, 0);
});

test('stretch 1: three tasks, then the movement break; the first colour starts when you reach the cooler', async () => {
  const O = CHAPTERS[1].office;
  const s = setup();
  await boot(s);
  await run(s, 30, 1 / 4);
  assert.equal(calls(s, 'showBreak').length, 0, 'no break before the work');
  doWork(s, O.work - 1);
  await run(s, 5);
  assert.equal(calls(s, 'showBreak').length, 0, 'not one task short either');
  // the cooler before the break is only a cooler
  use(s, 'cooler');
  await run(s, 0.5);
  assert.equal(step(s), 'office');
  doWork(s, 1);
  await run(s, STORY.wantAfter - 0.2);
  assert.equal(calls(s, 'showBreak').length, 0, 'a moment after the last task ...');
  await run(s, 0.4);
  assert.equal(calls(s, 'showBreak').length, 1, '... the break');
  assert.equal(step(s), 'office');
  // up, and across the floor: not there yet
  walkTo(s, { x: 4, z: 12 });
  await run(s, 3);
  assert.equal(step(s), 'office');
  walkTo(s, { x: SPOTS.cooler.x + 1.2, z: SPOTS.cooler.z - 1.2 });      // within 2 m of the cooler
  await run(s, 0.2);
  assert.equal(step(s), 'window');
  assert.equal(calls(s, 'hideBreak').length, 0, 'the pop-up stays while the lights die');
  await until(s, () => calls(s, 'dot').length === 1, 20);
  assert.deepEqual(calls(s, 'hideBreak'), [['hideBreak']], 'and goes as your screen does');

  // using the cooler counts as being there, however the crosshair reached it
  const u = setup();
  await boot(u);
  doWork(u, O.work);
  await run(u, STORY.wantAfter + 0.2);
  walkTo(u, { x: SPOTS.cooler.x + 2.4, z: SPOTS.cooler.z });           // just out of the 2 m, in reach of a click
  await run(u, 0.5);
  assert.equal(step(u), 'office');
  use(u, 'cooler');
  await run(u, 0.1);
  assert.equal(step(u), 'window');
  assert.equal(calls(u, 'say').pop()[1], 'Lukewarm.');
});

test('stretch 1 waits on the work and the walk, never on a clock: no fallback in the chair', async () => {
  const O = CHAPTERS[1].office;
  // three minutes in the chair doing nothing: nothing happens
  const a = setup();
  await boot(a);
  await run(a, 180, 1 / 4);
  assert.equal(step(a), 'office');
  assert.equal(calls(a, 'showBreak').length, 0);
  // the work done, and three more minutes in the chair with the break up: it does not come for you there
  doWork(a, O.work);
  await run(a, 180, 1 / 4);
  assert.equal(calls(a, 'showBreak').length, 1);
  assert.equal(step(a), 'office', 'no arrival in the chair');
  // up and wandering, never near the cooler: nothing either
  walkTo(a, { x: 12, z: 8 });
  await run(a, 60, 1 / 4);
  assert.equal(step(a), 'office');
  walkTo(a, SPOTS.cooler);
  await run(a, 0.1);
  assert.equal(step(a), 'window');

  // at the cooler, using it, before the work is done: only "Lukewarm."
  const b = setup();
  await boot(b);
  walkTo(b, SPOTS.cooler);
  use(b, 'cooler');
  await run(b, 60, 1 / 4);
  assert.equal(step(b), 'office');
  // ... then the work (done standing, as far as this test cares): the break comes, and you are already there
  doWork(b, O.work);
  await until(b, () => step(b) === 'window', STORY.wantAfter + 0.5);

  // tasks finished outside a stretch (the opening, an arrival) are not this stretch's work
  const c = setup({ never: ['showOpening'] });
  await run(c, 0.5);
  assert.equal(step(c), 'opening');
  doWork(c, O.work);
  c.story.debug.skip();
  await run(c, 10);
  assert.equal(step(c), 'office');
  assert.equal(calls(c, 'showBreak').length, 0, 'the opening\'s tasks did not count');

  // no walker at all (nobody can stand): the cooler counts as reached the moment the break is up
  const d = setup({ walker: false });
  await boot(d);
  await run(d, 60, 1 / 4);
  assert.equal(step(d), 'office');
  doWork(d, O.work);
  await until(d, () => step(d) === 'window', STORY.wantAfter + 0.5);
});

test('the work line says what the work is right now, in every situation of the office, and only there', async () => {
  const s = setup({ tasks: true, never: ['showOpening'] });
  const line = () => (s.rec.work.length ? s.rec.work[s.rec.work.length - 1][0] : '');
  const pulse = () => (s.rec.work.length ? s.rec.work[s.rec.work.length - 1][1] : false);
  await run(s, 1);
  assert.equal(step(s), 'opening');
  assert.equal(s.rec.work.length, 0, 'nothing during the opening');
  s.story.debug.skip();
  await run(s, 0.1);
  assert.equal(step(s), 'office');
  // seated with a task on the computer: "Work: " and its line from the Today list
  s.bus.emit('desktop:task', { name: 'inbox', done: false });
  await run(s, 0.1);
  assert.equal(line(), 'Work: Mark 12 emails as read.');
  s.bus.emit('desktop:task', { name: 'stamp', done: false });
  await run(s, 0.1);
  assert.equal(line(), 'Work: Stamp 8 invoices APPROVED.');
  // between two tasks the line stays (no blink), and changes only when the next one is up
  const changes = s.rec.work.length;
  doWork(s, 1);
  await run(s, 1);
  assert.equal(s.rec.work.length, changes, 'the DOM is touched only on a change');
  // on your feet with nothing to do in the room
  walkTo(s, { x: 10, z: 10 });
  await run(s, 0.1);
  assert.equal(line(), 'Sit back down: click your chair.');
  sit(s);
  s.bus.emit('desktop:task', { name: 'files', done: false });
  await run(s, 0.1);
  assert.equal(line(), 'Work: Archive the FINAL files.');
  // the movement break, seated and then standing
  doWork(s, 2);
  await run(s, STORY.wantAfter + 0.2);
  assert.equal(line(), 'Stand up (W A S D) and walk to the water cooler.');
  walkTo(s, { x: 4, z: 12 });
  await run(s, 0.1);
  assert.equal(line(), 'Walk to the water cooler.');
  // it breathes after 25 s with no finished task (the last one was finished about 1.4 s ago)
  await run(s, STORY.workPulse - 3, 1 / 4);
  assert.equal(pulse(), false);
  await run(s, 2.5, 1 / 4);
  assert.equal(pulse(), true, 'after ' + STORY.workPulse + ' s');
  // the arrival: gone, and nothing while the window waits, through the dive and in the island
  walkTo(s, SPOTS.cooler);
  await run(s, 0.1);
  assert.equal(step(s), 'window');
  assert.deepEqual(s.rec.work[s.rec.work.length - 1], ['', false]);
  const gone = s.rec.work.length;
  await until(s, () => s.story.debug.arrived, 40);
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  await run(s, 1);
  assert.equal(s.rec.work.length, gone, 'nothing in the arrival, the dive or the island');

  // an errand that needs the room: its own prompt, seated or standing; '' gives the task's own line back
  const u = setup({ tasks: true });
  await boot(u);
  u.story.debug.goto(3);
  await run(u, 0.1);
  const last = () => u.rec.work[u.rec.work.length - 1][0];
  assert.equal(last(), 'Work: Print the report.', 'before Print is clicked, the task\'s own line');
  u.game.office.errand.prompt = 'Collect the report from the printer (back wall).';
  await run(u, 0.1);
  assert.equal(last(), 'Collect the report from the printer (back wall).');
  walkTo(u, { x: 12, z: 12 });
  await run(u, 0.1);
  assert.equal(last(), 'Collect the report from the printer (back wall).');
  u.game.office.errand.prompt = '';
  await run(u, 0.1);
  assert.equal(last(), 'Sit back down: click your chair.');
  // a staged task due while you stand: sit down first (and the spreadsheet comes once you do)
  sit(u);
  doWork(u, CHAPTERS[3].office.work);
  walkTo(u, { x: 12, z: 12 });
  await run(u, STORY.wantAfter + 0.5);
  assert.equal(last(), 'Sit back down: click your chair.');
  sit(u);
  await run(u, 0.1);
  assert.equal(last(), 'Work: Type 0 in column F.');
  // a pulse stops on the next finished task
  const v = setup({ tasks: true });
  await boot(v);
  v.story.debug.goto(4);
  v.bus.emit('desktop:task', { name: 'approve', done: false });
  await run(v, STORY.workPulse + 0.5, 1 / 4);
  assert.deepEqual(v.rec.work[v.rec.work.length - 1], ['Work: Approve a request.', true]);
  doWork(v, 1);
  await run(v, 0.1);
  assert.deepEqual(v.rec.work[v.rec.work.length - 1], ['Work: Approve a request.', false], 'a finished task stops it');
  assert.equal(v.story.debug.work.done, 1);
});

test('debug.office() still ends any stretch at once, work or not', async () => {
  for (let ch = 1; ch <= 5; ch++) {
    const s = setup();
    await boot(s);
    if (ch > 1) s.story.debug.goto(ch);
    await run(s, 0.5);
    s.story.debug.office();
    await run(s, 0.1);
    assert.equal(step(s), 'window', 'stretch ' + ch);
  }
});

test('arrival 1, the first colour, on your feet at the cooler: every call in order', async () => {
  const s = setup();
  await boot(s);
  doWork(s, CHAPTERS[1].office.work);
  await run(s, STORY.wantAfter + 0.5);
  const from = s.rec.calls.length;
  walkTo(s, SPOTS.cooler);
  await until(s, () => step(s) === 'window', 2);
  assert.ok(!s.rec.sounds.some(([n]) => n === 'story:first-colour'), 'no music yet: stillness first');
  await until(s, () => calls(s, 'show').length === 1, 30);
  s.bus.emit('desktop:opening', { variant: 'first' });           // lane D: the colour first shows
  assert.equal(s.rec.sounds.filter(([n]) => n === 'story:first-colour').length, 1, 'the lullaby starts as the colour shows');
  await until(s, () => s.story.debug.arrived, 30);
  const A = STORY.first;
  assert.deepEqual(s.rec.sounds.find(([n]) => n === 'office:hush'), ['office:hush', { seconds: A.hush }]);
  assert.ok(s.rec.sounds.findIndex(([n]) => n === 'office:hush') < s.rec.sounds.findIndex(([n]) => n === 'story:first-colour'));
  const seq = s.rec.calls.slice(from).filter(c => !/setStage/.test(c[0]));
  assert.deepEqual(seq, [
    ['lightsOut', 4],
    ['monitors', 'dot', undefined],
    ['hideBreak'],
    ['dot', true],
    ['monitors', 'off', { seconds: 2.5, order: 'far' }],
    ['live', true],
    ['show', 'first'],
    ['bleed', 3],
    ['pathTo', { x: SPOTS.cooler.x, z: SPOTS.cooler.z }, 3],
  ]);
  assert.ok(!calls(s, 'haunt.setStage').some(c => c[1] === 1), 'the room is not rested yet: it stays dark until you dive in');
  // walk back: leaves once you are within 4 m of the chair, the path goes when you sit, then Play
  assert.equal(calls(s, 'leaves').length, 0, 'not from across the room');
  walkTo(s, { x: SEAT.x + 3, z: SEAT.z + 2 });
  await run(s, 0.2);
  assert.deepEqual(calls(s, 'leaves'), [['leaves', 1]]);
  s.game.walker.posture = 'seated'; s.bus.emit('office:posture', { posture: 'seated' });
  await run(s, 0.2);
  assert.equal(calls(s, 'clearPath').length, 1);
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  const n = s.names();
  assert.ok(n.lastIndexOf('leaves') > n.indexOf('dolly'), 'the leaves stop once the island is all you see');
  assert.deepEqual(calls(s, 'leaves').pop(), ['leaves', 0]);
  assert.deepEqual(calls(s, 'live').pop(), ['live', false]);
});

test('stretch 3: the print errand first, three tasks in all, then the spreadsheet; the cells paint themselves a few seconds into it', async () => {
  const O = CHAPTERS[3].office;
  const s = setup({ tasks: true });
  await boot(s);
  s.story.debug.goto(3);
  await run(s, 0.1);
  assert.deepEqual(calls(s, 'nextTask'), [['nextTask', 'print']], 'the stretch starts with the print errand');
  assert.equal(s.game.office.errand.haunted, false, 'an ordinary errand: the printer prints');
  // print it, collect it at the printer (the desktop brings the shredding after it), shred it
  walkTo(s, SPOTS.printer);
  use(s, 'printer');
  assert.equal(s.rec.task, 'shred');
  walkTo(s, SPOTS.shredder);
  use(s, 'shredder');
  assert.deepEqual(calls(s, 'finishTask').map(c => c[1]), ['print', 'shred']);
  await run(s, 60, 1 / 4);
  assert.equal(calls(s, 'nextTask').length, 1, 'two of three: nothing more yet');
  assert.equal(step(s), 'office');
  // back in the chair, one more task: the spreadsheet a moment later
  sit(s);
  doWork(s, 1);
  await run(s, STORY.wantAfter + 0.1);
  assert.deepEqual(calls(s, 'nextTask').pop(), ['nextTask', 'sheet']);
  const t0 = s.story.debug.clock;
  await until(s, () => step(s) === 'window', O.into + 1);
  assert.ok(Math.abs(s.story.debug.clock - t0 - O.into) < 0.3, 'about ' + O.into + ' s into it');
  assert.deepEqual(s.rec.calls.filter(c => c[0] === 'desktop.setStage').map(c => c[1]).slice(-1), [2], 'the computer is as strange as the room');

  // on your feet when the work is done: the spreadsheet waits for you in the chair, and so does the arrival
  const u = setup({ tasks: true });
  await boot(u);
  u.story.debug.goto(3);
  await run(u, 0.1);
  doWork(u, O.work);
  walkTo(u, { x: 10, z: 10 });
  await run(u, 60, 1 / 4);
  assert.ok(!calls(u, 'nextTask').some(c => c[1] === 'sheet'), 'not lined up while you stand');
  assert.equal(step(u), 'office');
  sit(u);
  await run(u, 0.1);
  assert.deepEqual(calls(u, 'nextTask').pop(), ['nextTask', 'sheet']);
  // getting up again holds it: the cells colour themselves with you at the desk
  await run(u, O.into - 1);
  walkTo(u, { x: 10, z: 10 });
  await run(u, 30, 1 / 4);
  assert.equal(step(u), 'office');
  sit(u);
  await until(u, () => step(u) === 'window', 1.5);

  // the spreadsheet finished before the arrival came: it comes anyway, the counting goes on
  const v = setup({ tasks: true });
  await boot(v);
  v.story.debug.goto(3);
  doWork(v, O.work);
  await run(v, STORY.wantAfter + 0.5);
  assert.equal(v.rec.task, 'sheet');
  doWork(v, 1);                                                     // (as if lane D said "sheet: done")
  v.bus.emit('desktop:task', { name: 'inbox', done: false });
  await until(v, () => step(v) === 'window', O.into);
});

test('stretches 3, 4 and 5 wait on their work, however long you sit there', async () => {
  for (const ch of [3, 4, 5]) {
    const O = CHAPTERS[ch].office;
    const s = setup({ tasks: true });
    await boot(s);
    s.story.debug.goto(ch);
    await run(s, 180, 1 / 4);
    assert.equal(step(s), 'office', 'stretch ' + ch + ' after three idle minutes');
    assert.ok(!O.then || !calls(s, 'nextTask').some(c => c[1] === O.then));
    doWork(s, O.work - 1);
    await run(s, 60, 1 / 4);
    assert.equal(step(s), 'office', 'stretch ' + ch + ', one task short');
    doWork(s, 1);
    const t0 = s.story.debug.clock;
    await until(s, () => step(s) === 'window', 10);
    const took = s.story.debug.clock - t0;
    if (O.then) {
      assert.deepEqual(calls(s, 'nextTask').pop(), ['nextTask', O.then]);
      assert.ok(Math.abs(took - STORY.wantAfter - O.into) < 0.3, 'stretch ' + ch + ': ' + took.toFixed(2) + ' s after the last task');
    } else assert.ok(Math.abs(took - O.beat) < 0.2, 'the morning, a beat after the last task: ' + took.toFixed(2) + ' s');
  }
});

test('Play: into the monitor, flip to the island, paint in, and the goal is on screen', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  const n = s.names(), i = n.indexOf('dolly');
  assert.ok(i >= 0 && n.indexOf('setLayer', i) > i && n.indexOf('wipe', i) > n.indexOf('setLayer', i), n.join(' '));
  assert.equal(s.game.layer, 'game');
  assert.equal(s.story.state.layer, 'game');
  assert.equal(s.story.state.goal, 'Punch a tree.');
  assert.ok(Math.abs(s.body.pos.x - 70.5) < 1e-9 && Math.abs(s.body.pos.z - 64.5) < 1e-9, 'in the yard');
  assert.ok(Math.abs(s.game.time.t - 0.1) < 0.01, 'a morning');
});

test('the painted path runs from the player toward the tree, a few blocks ahead', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 5);
  s.rec.stamps.length = 0;
  await run(s, 1);
  const path = s.rec.stamps.filter(a => a[2] < 2);
  assert.ok(path.length > 10, 'path stamps: ' + path.length);
  for (const [x, z, r, v, permanent] of path) {
    assert.equal(permanent, false);
    assert.ok(z <= 64.5 + 0.01 && z >= 50, 'between the yard and the tree: ' + z);
    assert.ok(Math.abs(x - 70.5) <= 3, 'a straight walk north');
    assert.ok(v > 0.5 && v <= 1);
  }
  assert.ok(Math.min(...path.map(a => a[1])) < 64.5 - 2, 'ahead of the player, not under them');
  const goal = s.rec.stamps.find(a => a[2] >= 2);
  assert.deepEqual([goal[0], goal[1]], [70.5, 52.5], 'the tree itself is painted');
});

test('chapter 1 ends on a log: the thought once, back to work, the next office stretch', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  s.me.unlocked.add('oak_log');
  await until(s, () => s.story.state.thought === '...huh.', 5);
  assert.equal(s.story.state.goalDone, true);
  const thoughts = () => s.events.filter(([n]) => n === 'story:thought').length;
  const from = s.rec.calls.length;
  await outOfChapter(s, 2);
  assert.equal(thoughts(), 1, 'shown once');
  // out of the game first, the window still open with the island live on it; lean back into the chair; only
  // then the close, and the window and the live island put away; then the next stretch
  const tail = s.rec.calls.slice(from), n = tail.map(c => c[0]);
  inOrder(n, ['live', 'lock', 'setLayer', 'leanBack', 'autoClose', 'hide', 'live', 'lock', 'seat', 'desktop.open'], 'the way back to work:');
  assert.deepEqual(tail.filter(c => c[0] === 'lock').map(c => c[1]), [true, false], 'the chair is held from the flip until the window has closed');
  const flipAt = n.indexOf('setLayer'), closeAt = n.indexOf('autoClose');
  assert.deepEqual(tail[n.indexOf('live')], ['live', true], 'the island live on the screen before the flip');
  assert.deepEqual(tail[flipAt], ['setLayer', 'office']);
  assert.deepEqual(tail[n.indexOf('leanBack')], ['leanBack', STORY.leanBack]);
  assert.ok(!n.slice(0, closeAt).includes('hide'), 'the window is not taken away before it is closed');
  assert.deepEqual(tail[n.lastIndexOf('live')], ['live', false], 'and the live island goes with it');
  assert.ok(!n.includes('pullOut'), 'the lean back is the way back to the chair');
  assert.equal(s.game.layer, 'office');
  assert.equal(s.story.state.goal, '');
  assert.deepEqual(s.rec.calls.filter(c => c[0] === 'setStage').map(c => c[1]), [0, 0, 1, 1], 'the opening, stretch 1, arrival 1, stretch 2');
});

test('stretch 2: two tasks, then "Print the report."; the printer starts when you walk to it', async () => {
  const O = CHAPTERS[2].office;
  const s = setup({ tasks: true });
  await boot(s);
  s.story.debug.goto(2);
  doWork(s, O.work - 1);
  await run(s, 30, 1 / 4);
  assert.equal(calls(s, 'nextTask').length, 0, 'one task is not enough');
  assert.equal(s.game.office.errand.haunted, false);
  // the printer before its errand is only a printer
  use(s, 'printer');
  assert.equal(calls(s, 'say').pop()[1], 'Paper jam. There is no paper in it.');
  doWork(s, 1);
  await run(s, STORY.wantAfter + 0.2);
  assert.deepEqual(calls(s, 'nextTask'), [['nextTask', 'print']]);
  assert.equal(s.game.office.errand.haunted, true, 'the print errand of stretch 2 is the haunting');
  // the printer before you get there is nothing; within 2 m of it, it starts
  walkTo(s, { x: 10, z: 12 });
  await run(s, 3);
  assert.equal(step(s), 'office');
  walkTo(s, { x: SPOTS.printer.x - 1, z: SPOTS.printer.z - 1 });
  await run(s, 0.2);
  assert.equal(step(s), 'window');
  assert.equal(s.game.office.errand.haunted, false, 'once it has begun the printer is the arrival\'s');
  await until(s, () => s.story.debug.arrived, 40);
  // standing at the printer when the window opens: the way back to your chair is painted from there
  await run(s, 0.1);
  assert.deepEqual(calls(s, 'pathTo'), [['pathTo', { x: SPOTS.printer.x - 1, z: SPOTS.printer.z - 1 }, STORY.chairPath.grow]]);
  assert.equal(calls(s, 'leaves').length, 0, 'the leaves are the first colour\'s');

  // using the printer is being there: the errand says so on the bus (errand:haunt)
  const u = setup({ tasks: true });
  await boot(u);
  u.story.debug.goto(2);
  doWork(u, O.work);
  await run(u, STORY.wantAfter + 0.2);
  walkTo(u, { x: SPOTS.printer.x - 2.3, z: SPOTS.printer.z });
  await run(u, 0.5);
  assert.equal(step(u), 'office');
  use(u, 'printer');
  assert.deepEqual(calls(u, 'errand.use').pop(), ['errand.use', 'printer', true]);
  assert.equal(calls(u, 'finishTask').length, 0, 'the director never finishes an errand itself');
  assert.equal(calls(u, 'say').length, 0, 'the errand took the click: no "Paper jam."');
  await run(u, 0.1);
  assert.equal(step(u), 'window');
  assert.deepEqual(calls(u, 'finishTask'), [['finishTask', 'print']], 'arrival 2 ends the errand as it starts');
  assert.equal(u.game.office.errand.haunted, false);
  const n = u.names();
  assert.ok(n.lastIndexOf('errand.reset') > n.indexOf('finishTask'), 'and puts away what is left of it');
  // ... and the bus alone does it too (an errand module that says so without being asked through use())
  const v = setup({ tasks: true, errand: false });
  await boot(v);
  v.story.debug.goto(2);
  doWork(v, O.work);
  await run(v, STORY.wantAfter + 0.2);
  v.bus.emit('errand:haunt', { x: 16, y: 1, z: 15 });
  await run(v, 0.1);
  assert.equal(step(v), 'window');
});

test('stretch 2 waits for you at the printer: in the chair, three minutes on, nothing has happened', async () => {
  const s = setup({ tasks: true });
  await boot(s);
  s.story.debug.goto(2);
  await run(s, 180, 1 / 4);
  assert.equal(calls(s, 'nextTask').length, 0);
  doWork(s, CHAPTERS[2].office.work);
  await run(s, 180, 1 / 4);
  assert.deepEqual(calls(s, 'nextTask'), [['nextTask', 'print']]);
  assert.equal(step(s), 'office', '"Print the report." waits for you to go');
  // on your feet when the work is done: "Print the report." waits for you in the chair
  const u = setup({ tasks: true });
  await boot(u);
  u.story.debug.goto(2);
  doWork(u, CHAPTERS[2].office.work);
  walkTo(u, SPOTS.printer);
  await run(u, 30, 1 / 4);
  assert.equal(calls(u, 'nextTask').length, 0);
  assert.equal(step(u), 'office', 'at the printer before its errand: nothing');
  sit(u);
  await run(u, 0.1);
  assert.deepEqual(calls(u, 'nextTask'), [['nextTask', 'print']]);
  // no walker at all: nobody can walk there, so it comes as the errand is put up
  const v = setup({ tasks: true, walker: false });
  await boot(v);
  v.story.debug.goto(2);
  doWork(v, CHAPTERS[2].office.work);
  await until(v, () => step(v) === 'window', STORY.wantAfter + 0.5);
});

test('arrival 2, the printer: the pages, the wind, gold at the blinds and birds, then the page soaks into the window', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(2);
  const from = s.rec.calls.length, heard = s.rec.sounds.length;
  s.story.debug.office();
  await until(s, () => s.story.debug.arrived, 40);
  const seq = s.rec.calls.slice(from).filter(c => !/setStage/.test(c[0])).map(c => c.slice(0, 2));
  assert.deepEqual(seq, [['finishTask', 'print'], ['errand.reset'], ['live', true], ['pages', 8], ['show', 'pages']]);
  assert.deepEqual(s.rec.sounds.slice(heard).map(([n, o]) => [n, o && o.seconds]), [['office:wind', 8], ['story:birds', undefined], ['story:window', undefined]]);
  assert.equal(s.rec.glow, 1, 'the blinds blaze');
  assert.ok(!s.names().includes('lookAt'), 'nobody turns your head: you are on your feet, or free to look');
  await intoChapter(s);
  assert.equal(s.story.state.goal, 'Make planks, then a wooden pickaxe.');
  assert.deepEqual(s.rec.sounds.filter(([n]) => n === 'office:wind').pop(), ['office:wind', { seconds: STORY.dolly }], 'the dive is windy too');
});

test('chapter 2 ends with the pickaxe in your hand, not just remembered', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(2);
  await intoChapter(s);
  s.me.unlocked.add('oak_planks'); s.me.unlocked.add('wood_pickaxe');
  s.me.inventory.set(3, 'wood_pickaxe');
  await run(s, 2);
  assert.equal(step(s), 'play');
  s.me.inventory.selected = 3;
  await until(s, () => step(s) === 'thought', 2);
  await until(s, () => s.story.state.thought === 'I used to be good at this.', 5);
});

test('chapter 4 opens on two seconds of black, and then it is dusk on the island', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(4);
  const from = s.rec.calls.length, b0 = calls(s, 'blackout').length;
  s.story.debug.office();
  await until(s, () => calls(s, 'blackout').length === b0 + 1, 20);
  const t0 = s.story.debug.clock;
  await until(s, () => calls(s, 'blackout').length === b0 + 2, 5);
  assert.ok(Math.abs(s.story.debug.clock - t0 - STORY.dark.black) < 0.15, 'black for ' + (s.story.debug.clock - t0).toFixed(2) + ' s');
  await until(s, () => s.story.debug.arrived, 30);
  const seq = s.rec.calls.slice(from);
  assert.deepEqual(seq, [
    ['live', true], ['show', 'drips'],
    ['blackout', true], ['desktop.blackout', true],
    ['setStage', 4, { instant: true }],
    ['blackout', false], ['desktop.blackout', false],
  ], 'the room alone is at stage 4 before the black lifts, so its strip lights stay out');
  assert.deepEqual([s.rec.fireflies, s.rec.wallGlow, s.rec.drips], [1, 1, 1]);
  assert.equal(calls(s, 'lamp').length, 0, 'no flicker: everything goes at once');
  await intoChapter(s);
  assert.ok(Math.abs(s.game.time.t - CHAPTERS[4].time.t) < 0.01, 'just before sunset');
  assert.equal(s.story.state.goal, 'Make it through the night.');
});

test('chapter 5 and the ending: the chest, the window that will not close, the meadow at golden hour', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  assert.ok(s.rec.calls.some(c => c[0] === 'show' && c[1] === 'final'));
  assert.equal(s.story.state.goal, 'Go down into the cave and find something that shines.');
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 5);
  assert.deepEqual(s.story.debug.route.targets.map(t => t.z), [84, 90], 'by the mine entrance to the chest');
  // the kid's chest, broken open with the diamond still in it: the diamond is yours anyway
  s.standAt(40.5, 88.5);
  assert.equal(s.game.authority.breakBlock('local', 40, G + 1, 90), true);
  assert.deepEqual(s.rec.calls.find(c => c[0] === 'collect'), ['collect', ['diamond'], 'story']);
  await until(s, () => step(s) === 'thought', 2);
  assert.equal(s.story.state.thought, '', 'no words in chapter 5');
  await until(s, () => s.story.state.done, 60);
  const n = s.names(), r = n.indexOf('refuseClose');
  assert.ok(r > 0 && n.indexOf('pullOut', r) > r && n.lastIndexOf('stand') > n.indexOf('pullOut', r), n.slice(r).join(' '));
  assert.ok(!n.slice(r).includes('autoClose'), 'it never closes');
  assert.deepEqual(s.rec.calls.filter(c => c[0] === 'setStage').pop(), ['setStage', 5, { instant: true }]);
  assert.equal(s.rec.peel[0], 0);
  assert.equal(s.rec.peel[s.rec.peel.length - 1], 1);
  assert.ok(s.events.some(([nm, e]) => nm === 'story:music' && e.full === true));
  assert.equal(s.story.state.chapter, 6);
  assert.equal(s.story.state.step, 'free');
  assert.equal(s.game.layer, 'game');
  assert.ok(s.events.some(([nm]) => nm === 'story:done'));
  assert.ok(Math.abs(s.game.time.t - STORY.golden) < 0.01, 'golden hour');
  // in the chair behind the desk (the desk looks west, so the chair is east of it), looking where it looks
  assert.ok(Math.abs(s.body.pos.x - 65.5) < 1e-9 && Math.abs(s.body.pos.z - 40.5) < 1e-9, JSON.stringify(s.body.pos));
  assert.ok(Math.abs(s.me.yaw - Math.PI / 2) < 1e-9);
  // ... and up out of it to the side of the desk, out from behind the monitor: the cinema is given that spot,
  // and it is where you wake from now on
  const sp = s.game.world.spawn;
  assert.ok(Math.abs(sp.x - 65.5) < 1e-9 && Math.abs(sp.z - (40.5 - STORY.aside)) < 1e-9 && Math.abs(sp.yaw - Math.PI / 2) < 1e-9, JSON.stringify(sp));
  const stand = s.rec.calls.filter(c => c[0] === 'stand').pop();
  assert.ok(stand && stand[2] && Math.abs(stand[2].x - sp.x) < 1e-9 && Math.abs(stand[2].z - sp.z) < 1e-9, JSON.stringify(stand));
  // the meadow paints itself in as the walls go: permanent stamps growing out from the desk
  const big = s.rec.stamps.filter(a => a[4] === true);
  assert.ok(big.length > 5 && big[big.length - 1][2] >= STORY.meadow.to - 1e-9, 'stamps ' + big.length);
  assert.ok(Math.abs(s.game.time.speed - STORY.goldenSpeed) < 1e-9, 'the golden hour lingers');
});

test('the window\'s music: its tune the first time it appears, its first three notes each time after, once a window', async () => {
  const s = setup({ never: ['showGameWindow'] });      // a window that takes its time to open, as lane D's does
  await boot(s);
  s.story.debug.office();
  await until(s, () => step(s) === 'window');
  assert.ok(!s.rec.sounds.some(([n]) => n === 'story:first-colour'), 'not before the window appears');
  s.bus.emit('desktop:opening', { variant: 'first' });
  s.bus.emit('desktop:opening', { variant: 'first' });
  const first = s.rec.sounds.filter(([n]) => n === 'story:first-colour');
  assert.equal(first.length, 1);
  assert.equal(first[0][1].full, false);
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  s.story.debug.goal();
  await outOfChapter(s, 2);
  s.story.debug.office();
  await until(s, () => step(s) === 'window');
  s.bus.emit('desktop:opening', { variant: 'pages' });
  assert.equal(s.rec.sounds.filter(([n]) => n === 'story:window').length, 1);
  assert.equal(s.rec.sounds.filter(([n]) => n === 'story:first-colour').length, 1, 'the whole tune waits for the ending');
  await run(s, STORY.printer.glowAfter + 0.2);
  assert.ok(s.rec.sounds.some(([n]) => n === 'story:birds'), 'the birds start at the blinds');
});

test('chapter 5 opens on the morning after the night: the light comes back through the blinds and the birds start', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(5);
  await run(s, 0.1);
  const birds = s.rec.sounds.filter(([n]) => n === 'story:birds').length;
  s.story.debug.office();
  await until(s, () => s.rec.calls.some(c => c[0] === 'show' && c[1] === 'final'), 15);
  assert.ok(s.rec.dawn > 0.5 && s.rec.sunlight === s.rec.dawn, 'the light is well up, sun and blinds together, as the window starts to open');
  await until(s, () => s.story.debug.arrived, 15);
  assert.equal(s.rec.dawn, 1, 'the blinds glow in full by the time Play is there');
  assert.equal(s.rec.sunlight, 1, 'and real sunlight lies across the floor');
  assert.deepEqual(calls(s, 'sheep'), [['sheep', 'sleep']]);
  assert.deepEqual(calls(s, 'monitors'), [['monitors', 'island', { seconds: STORY.morning.monitors }]]);
  assert.ok(s.names().indexOf('monitors') < s.names().lastIndexOf('show'), 'every screen shows the island before the window opens on yours');
  assert.equal(s.rec.sounds.filter(([n]) => n === 'story:birds').length, birds + 1);
  assert.ok(s.rec.sounds.some(([n]) => n === 'story:window'), 'a window with no opening event still has its notes');
});

test('coming back into the island for chapter 5 you face the way into the old mine', async () => {
  const s = setup();
  const walk = [];
  for (let x = 70; x >= 40; x--) walk.push({ x, y: G + 1, z: 64 });
  for (let z = 65; z <= 89; z++) walk.push({ x: 40, y: G + 1, z });
  s.places.mine.route = walk;
  await boot(s);
  s.story.debug.goto(5);
  s.me.yaw = 0;                                                  // looking north
  await intoChapter(s);
  // back in the yard (70.5, 64.5): the walk's nearest step is x 70; eight on is x 62, west (a touch north)
  const fx = -Math.sin(s.me.yaw), fz = -Math.cos(s.me.yaw);
  assert.ok(fx < -0.9 && fz < 0, 'facing west along the walk: ' + fx.toFixed(2) + ', ' + fz.toFixed(2));
  assert.equal(s.me.pitch, STORY.aimPitch);
});

test('chapter 5 follows the walk lane W found into the mine, joining it from wherever you are', async () => {
  const s = setup();
  // W's walk: from the yard (70, 64) west along z 64 to x 40, then south down x 40 to the chest's door (z 89)
  const walk = [];
  for (let x = 70; x >= 40; x--) walk.push({ x, y: G + 1, z: 64 });
  for (let z = 65; z <= 89; z++) walk.push({ x: 40, y: G + 1, z });
  s.places.mine.route = walk;
  await boot(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 3);
  const r = s.story.route;
  assert.deepEqual(r[r.length - 1], { x: 40, y: G + 1, z: 89 }, 'ends in front of the chest');
  assert.ok(r.length >= walk.length - 1 && r.length <= walk.length + 1, 'it is W\'s walk: ' + r.length);
  // off the walk (16 blocks north of it): first a way back to it, then the rest of it
  s.body.pos.x = 55.5; s.body.pos.z = 48.5;
  await run(s, 0.1);                      // the story sees where you are before you leave the island
  s.story.debug.goto(5);
  await intoChapter(s);
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 3);
  const r2 = s.story.route, join = r2.findIndex(c => c.z === 64);
  assert.ok(join > 10, 'walks to the walk first');
  assert.deepEqual(r2[r2.length - 1], { x: 40, y: G + 1, z: 89 });
});

test('a save mid-chapter resumes at the start of that chapter, where you were in the island', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  s.body.pos.x = 80.5; s.body.pos.z = 40.5;
  await run(s, 0.5);
  s.me.unlocked.add('oak_log');
  s.bus.emit('item:unlocked', { id: 'local', key: 'oak_log', source: 'block' });
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  assert.equal(saved.v, 3);
  assert.deepEqual(Object.keys(saved.track).sort(), ['gamePos', 'home', 'night', 'sunset', 'tally']);
  assert.equal(saved.track.home, null, 'no house lit yet');
  assert.equal(saved.chapter, 3);
  assert.equal(saved.items.punch_tree.done, true);

  const t = setup();
  assert.equal(t.story.fromJSON(saved), true);
  assert.equal(t.story.state.chapter, 3);
  assert.equal(t.story.state.step, 'office');
  assert.equal(t.game.layer, 'office');
  await run(t, 0.1);
  assert.ok(t.events.some(([n, e]) => n === 'story:chapter' && e.chapter === 3 && e.restored));
  assert.deepEqual(t.rec.calls.find(c => c[0] === 'setStage'), ['setStage', 2, { instant: true }], 'the office as two arrivals left it');
  await intoChapter(t);
  assert.ok(Math.abs(t.body.pos.x - 80.5) < 1e-9 && Math.abs(t.body.pos.z - 40.5) < 1e-9, 'back where you were');
  assert.equal(t.story.state.items.punch_tree.done, true);

  // after the ending: free play straight away
  const u = setup();
  u.story.fromJSON({ ...saved, chapter: 6, done: true });
  assert.equal(u.story.state.step, 'free');
  assert.equal(u.story.state.done, true);
  assert.equal(u.game.layer, 'game');
  assert.equal(u.story.fromJSON({ v: 1, phase: 'outside' }), false, 'a v1 save starts the new story');
  // ... and so does a v2 one (the island has changed under it: the ruin, the rubble, the chests)
  const w = setup();
  assert.equal(w.story.fromJSON({ ...saved, v: 2 }), false);
  assert.equal(w.story.state.chapter, 0);
  await run(w, 0.1);
  assert.equal(step(w), 'opening', 'it plays from the start');
});

test('with no office, desktop or camera at all, the story still plays to the end', async () => {
  const s = setup({ lanes: false });
  await boot(s);
  for (let ch = 1; ch <= 5; ch++) {
    s.story.debug.office();
    await until(s, () => step(s) === 'play', 30);
    assert.equal(s.story.state.chapter, ch);
    s.story.debug.goal();
    await until(s, () => (ch < 5 ? s.story.state.chapter === ch + 1 : s.story.state.done), 40);
  }
  assert.equal(s.story.state.chapter, 6);
  assert.equal(s.game.layer, 'game');
});

test('back to work: the game stops at the flip, and nothing of the next stretch shows until the window has closed', async () => {
  // the lean back and the close never settle here: the story waits each one out to its limit, and meanwhile
  // the island's clock stands still and the office shows no work line, no task and no next chapter
  const s = setup({ tasks: true, never: ['leanBack', 'autoClose'] });
  await boot(s);
  await intoChapter(s);
  s.story.debug.goal();
  await until(s, () => step(s) === 'leave', 15);
  assert.equal(s.game.layer, 'office', 'out of the game at once');
  const t0 = s.game.time.t, tasks = calls(s, 'nextTask').length;
  const workShown = () => { const w = s.rec.work[s.rec.work.length - 1]; return !!w && !!w[0]; };
  let leaning = 0, closing = 0, seen = false;
  while (step(s) === 'leave') {
    if (calls(s, 'autoClose').length) closing++; else leaning++;
    if (workShown() || calls(s, 'nextTask').length !== tasks || s.story.state.chapter !== 1) seen = true;
    assert.equal(calls(s, 'hide').length, 0, 'the window stays open until its close is over');
    await run(s, 1 / 20);
  }
  assert.ok(!seen, 'no work line, no task and no next chapter on the way back');
  assert.ok(leaning >= (STORY.leanBack + STORY.slack) * 20 - 2, 'the lean back is waited out: ' + leaning + ' frames');
  assert.ok(closing >= (3 + STORY.slack) * 20 - 2, 'and then the close: ' + closing + ' frames');
  assert.equal(s.story.state.chapter, 2);
  assert.equal(s.game.time.t, t0, 'no island time passed on the way back');
});

test('cut off as you lean back, the window and the live island are put away and the next stretch begins', async () => {
  const s = setup({ never: ['leanBack'] });
  await boot(s);
  await intoChapter(s);
  s.story.debug.goal();
  await until(s, () => calls(s, 'leanBack').length > 0, 15);
  const from = s.rec.calls.length;
  s.story.debug.goto(2);
  await run(s, 0.2);
  const n = s.rec.calls.slice(from);
  assert.ok(n.some(c => c[0] === 'hide'), 'the window is taken away');
  assert.ok(n.some(c => c[0] === 'live' && c[1] === false), 'the island stops showing');
  assert.ok(n.some(c => c[0] === 'lock' && c[1] === false), 'the chair is let go');
  assert.equal(s.game.layer, 'office');
  assert.equal(step(s), 'office');
  assert.equal(calls(s, 'autoClose').length, 0, 'nothing is left to close it later');
});

test('a lane promise that never settles, or a call that throws, never stalls the story', async () => {
  const s = setup({ never: ['dollyIntoMonitor', 'autoClose', 'pullOut', 'leanBack'], throws: ['showGameWindow', 'setStage'] });
  await boot(s);
  await intoChapter(s);
  assert.equal(s.story.state.chapter, 1);
  s.story.debug.goal();
  await outOfChapter(s, 2);
  assert.equal(s.game.layer, 'office');
});

test('the story clock stops with the game: a pause holds a scene where it was', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  s.story.debug.goal();
  await until(s, () => step(s) === 'thought', 1);
  s.game.mode = 'paused';
  await run(s, 30);
  assert.equal(step(s), 'thought');
  s.game.mode = 'play';
  await until(s, () => step(s) === 'ending', STORY.wonder + 2);
});

test('Things to do keeps count all along: the log of chapter 1 is already ticked after the ending', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  s.bus.emit('block:broken', { x: 70, y: G + 1, z: 52, id: ID('oak_log'), by: 'local', harvest: true });
  assert.equal(s.story.state.items.punch_tree.done, true);
  assert.ok(s.events.some(([n, e]) => n === 'story:tick' && e.id === 'punch_tree'));
});

test('using a thing on the floor gets its one flat line, in the office\'s words', async () => {
  const s = setup();
  await boot(s);
  use(s, 'cooler');
  assert.deepEqual(calls(s, 'say').pop(), ['say', 'Lukewarm.', STORY.sayHold]);
  use(s, 'desk-2');
  assert.deepEqual(calls(s, 'say').pop().slice(1), ['Same as mine.', STORY.sayHold]);
  use(s, 'shredder');
  assert.deepEqual(calls(s, 'say').pop().slice(1), ['Nothing to shred.', STORY.sayHold]);
  const said = calls(s, 'say').length;
  s.bus.emit('office:use', { id: 'chair', kind: 'chair', x: 6, y: 1, z: 6 });
  s.bus.emit('office:use', { id: 'ghost', kind: 'nothing we know' });
  s.bus.emit('office:use', null);
  assert.equal(calls(s, 'say').length, said, 'the chair and anything unknown say nothing');
  assert.ok(STORY.sayHold > 2 && STORY.sayHold < 3.1, 'about 2.5 s');
});

test('using the printer or the shredder asks the errand first: it takes the click, or the thing says its line', async () => {
  const s = setup();
  await boot(s);
  use(s, 'printer');
  assert.deepEqual(calls(s, 'errand.use'), [['errand.use', 'printer', false]]);
  assert.equal(calls(s, 'finishTask').length, 0, 'the director never finishes an errand itself');
  assert.equal(calls(s, 'say').pop()[1], 'Paper jam. There is no paper in it.');
  use(s, 'shredder');
  assert.equal(calls(s, 'say').pop()[1], 'Nothing to shred.', 'no report to shred: it says so');
  // with "Shred the report." up, the errand shreds it and the director has nothing to say
  s.game.desktop.nextTask('shred');
  const said = calls(s, 'say').length;
  use(s, 'shredder');
  assert.equal(calls(s, 'say').length, said, 'the errand took it: no line');
  assert.deepEqual(calls(s, 'finishTask'), [['finishTask', 'shred']]);
  assert.equal(s.rec.task, null);
  use(s, 'shredder');
  assert.equal(calls(s, 'say').length, said + 1, 'and after that there is nothing to shred again');
  // everything goes through the errand, things it never takes included
  use(s, 'cooler');
  assert.equal(calls(s, 'errand.use').pop()[1], 'cooler');
  assert.equal(calls(s, 'say').pop()[1], 'Lukewarm.');
  // with no errand module at all, the flat lines are all there is
  const u = setup({ errand: false });
  await boot(u);
  u.game.desktop.nextTask('print');
  use(u, 'printer');
  assert.equal(calls(u, 'say').pop()[1], 'Paper jam. There is no paper in it.');
  assert.equal(calls(u, 'finishTask').length, 0);
});

test('the errand is reset whenever a stretch begins or a scene is cut off', async () => {
  const s = setup();
  await boot(s);
  const r0 = calls(s, 'errand.reset').length;
  assert.ok(r0 >= 1, 'the first stretch began with it');
  s.story.debug.goto(3);
  assert.equal(calls(s, 'errand.reset').length, r0 + 1);
  s.story.debug.arrival(4);
  assert.ok(calls(s, 'errand.reset').length >= r0 + 2);
});

test('a stage reaches the room, the computer and the haunt, always at once and never while you are in the room to see it', async () => {
  const s = setup();
  await boot(s);
  s.story.debug.goto(3);
  assert.deepEqual(calls(s, 'haunt.setStage').pop(), ['haunt.setStage', 2, { instant: true }]);
  assert.deepEqual(calls(s, 'setStage').pop(), ['setStage', 2, { instant: true }]);
  assert.deepEqual(calls(s, 'desktop.setStage').pop(), ['desktop.setStage', 2]);
  // the arrival is the change: nothing is rested while you are still in the room to see it snap
  s.story.debug.office();
  await until(s, () => s.story.debug.arrived, 40);
  await run(s, 1);
  assert.deepEqual(calls(s, 'haunt.setStage').pop(), ['haunt.setStage', 2, { instant: true }], 'what the arrival raised stays up');
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  assert.deepEqual(calls(s, 'haunt.setStage').pop(), ['haunt.setStage', 3, { instant: true }]);
  assert.deepEqual(calls(s, 'setStage').pop(), ['setStage', 3, { instant: true }]);
  assert.deepEqual(calls(s, 'desktop.setStage').pop(), ['desktop.setStage', 3]);
  const n = s.names();
  assert.ok(n.lastIndexOf('haunt.setStage') > n.lastIndexOf('setLayer') && n.lastIndexOf('haunt.setStage') < n.lastIndexOf('wipe'), 'rested under the paint, once the island is all you see');
});

test('a chapter always starts in the chair, even if you were on your feet', async () => {
  const s = setup();
  await boot(s);
  walkTo(s, SPOTS.printer);
  s.story.debug.goto(2);
  assert.equal(s.game.walker.posture, 'seated');
  const n = s.names();
  assert.ok(n.lastIndexOf('sitDown') > 0 && n.lastIndexOf('seat') > n.lastIndexOf('sitDown'), 'sat down, then the camera in the chair');
  // ... and never an extra sitDown for someone who is already sitting
  const sat = calls(s, 'sitDown').length;
  s.story.debug.goto(3);
  assert.equal(calls(s, 'sitDown').length, sat);
});

test('on your feet when the window opens: the way back to the chair is painted, and again if you wander', async () => {
  const s = setup();
  await boot(s);
  walkTo(s, SPOTS.cooler);
  s.story.debug.office();
  await until(s, () => calls(s, 'pathTo').length === 1, 30);
  assert.deepEqual(calls(s, 'pathTo')[0], ['pathTo', { x: SPOTS.cooler.x, z: SPOTS.cooler.z }, STORY.chairPath.grow], 'from the chair to your feet');
  // a step or two is not wandering
  walkTo(s, { x: SPOTS.cooler.x + 1, z: SPOTS.cooler.z });
  await run(s, 2);
  assert.equal(calls(s, 'pathTo').length, 1);
  // across the room is: the path follows you
  walkTo(s, { x: 12, z: 12 });
  await run(s, STORY.chairPath.every + 0.2);
  assert.deepEqual(calls(s, 'pathTo')[1], ['pathTo', { x: 12, z: 12 }, STORY.chairPath.again]);
  // sitting down takes it away; the story never has to seat you
  assert.equal(calls(s, 'clearPath').length, 0);
  s.game.walker.posture = 'seated'; s.bus.emit('office:posture', { posture: 'seated' });
  await run(s, 0.1);
  assert.equal(calls(s, 'clearPath').length, 1);
  assert.equal(step(s), 'window', 'Play is still yours to click');
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  assert.equal(calls(s, 'sitDown').length, 0);
  assert.equal(calls(s, 'clearPath').length, 1, 'taken away once');
});

test('you stand and never sit: after 15 s the story seats you, and only then the window pulls you in', async () => {
  const s = setup();
  await boot(s);
  walkTo(s, SPOTS.cooler);
  s.story.debug.office();
  await until(s, () => calls(s, 'pathTo').length === 1, 30);
  const t0 = s.story.debug.clock;
  await until(s, () => step(s) === 'enter' || step(s) === 'play', STORY.autoPlay + 2);
  assert.ok(s.story.debug.clock - t0 >= STORY.autoPlay - 0.2, 'not before ' + STORY.autoPlay + ' s');
  const n = s.names();
  assert.ok(n.includes('sitDown') && n.indexOf('dolly') > n.indexOf('sitDown'), 'seated before the dive: ' + n.slice(-8).join(' '));
  assert.ok(n.indexOf('clearPath') > n.indexOf('sitDown') && n.indexOf('clearPath') < n.indexOf('dolly'), 'and the path goes');
  assert.equal(s.game.walker.posture, 'seated');
  await until(s, () => step(s) === 'play', 30);
});

test('Play while you are somehow still standing: seated first, and a walker that never answers does not stall the dive', async () => {
  const s = setup({ never: ['sitDown'] });
  await boot(s);
  s.story.debug.office();
  await until(s, () => s.story.debug.arrived, 40);
  walkTo(s, { x: 9, z: 9 });
  await run(s, 0.2);
  s.story.debug.play();
  const took = await until(s, () => s.names().includes('dolly'), 30);
  assert.ok(s.names().indexOf('dolly') > s.names().indexOf('sitDown'));
  assert.ok(took <= STORY.sit + STORY.slack + 0.5, 'let go of the walker after ' + took.toFixed(1) + ' s');
  await until(s, () => step(s) === 'play', 30);
});

test('with no walker at all there is no path and no seating: the window opens and Play dives in', async () => {
  const s = setup({ walker: false });
  await boot(s);
  await intoChapter(s);
  assert.equal(calls(s, 'pathTo').length + calls(s, 'clearPath').length, 0);
  assert.equal(s.story.state.goal, 'Punch a tree.');
});

test('the whole office, in order: five stretches and five arrivals for a player who gets up when the work says so', async () => {
  const s = setup({ tasks: true });
  await boot(s);
  const p = await playThrough(s);
  // 1: the break, the walk to the cooler, the first colour, the walk back
  inOrder(p[1].names, ['showBreak', 'lightsOut', 'monitors', 'hideBreak', 'dot', 'monitors', 'live', 'show', 'bleed', 'pathTo',
    'clearPath', 'dolly', 'live', 'setStage', 'desktop.setStage', 'haunt.setStage', 'wipe'], 'office 1:');
  assert.deepEqual(p[1].calls.filter(c => c[0] === 'leaves'), [['leaves', 1], ['leaves', 0]]);
  assert.ok(p[1].names.indexOf('leaves') < p[1].names.indexOf('dolly') && p[1].names.lastIndexOf('leaves') > p[1].names.indexOf('dolly'), 'leaves from coming close until the island is all you see');
  assert.ok(!p[1].names.includes('sitDown') && !p[1].names.includes('nextTask'));
  // 2: two tasks, the print errand, the walk to the printer, the pages
  inOrder(p[2].names, ['nextTask', 'finishTask', 'live', 'pages', 'show', 'pathTo', 'clearPath', 'dolly', 'live', 'haunt.setStage'], 'office 2:');
  assert.deepEqual(p[2].calls.filter(c => c[0] === 'nextTask' || c[0] === 'finishTask'), [['nextTask', 'print'], ['finishTask', 'print']]);
  // 3: print and shred, a task, the spreadsheet, the sheep
  inOrder(p[3].names, ['nextTask', 'finishTask', 'finishTask', 'nextTask', 'live', 'show', 'sheep', 'grass', 'cupFlower', 'dolly', 'haunt.setStage'], 'office 3:');
  assert.deepEqual(p[3].calls.filter(c => c[0] === 'nextTask' || c[0] === 'finishTask'), [['nextTask', 'print'], ['finishTask', 'print'], ['finishTask', 'shred'], ['nextTask', 'sheet']]);
  // 4: three tasks, Sync, the dark
  inOrder(p[4].names, ['nextTask', 'live', 'show', 'blackout', 'desktop.blackout', 'setStage', 'blackout', 'desktop.blackout', 'dolly', 'haunt.setStage'], 'office 4:');
  assert.deepEqual(p[4].calls.filter(c => c[0] === 'nextTask'), [['nextTask', 'sync']]);
  // 5: two tasks, the morning
  inOrder(p[5].names, ['live', 'sheep', 'monitors', 'show', 'dolly', 'haunt.setStage'], 'office 5:');
  assert.deepEqual(p[5].calls.filter(c => c[0] === 'nextTask'), []);
  // each arrival opens its own window; the dive rests the room, the computer and the haunt at its stage
  for (let ch = 1; ch <= 5; ch++) {
    assert.deepEqual(p[ch].calls.filter(c => c[0] === 'show'), [['show', CHAPTERS[ch].window]]);
    for (const lane of ['setStage', 'desktop.setStage', 'haunt.setStage']) assert.equal(p[ch].calls.filter(c => c[0] === lane).pop()[1], ch, lane + ' after arrival ' + ch);
    assert.equal(p[ch].sounds.filter(n => n === 'office:wind').length, ch === 2 ? 2 : 1, 'the dive is windy; so are the pages');
  }
  // the haunt's stages, all the way, every one at once
  assert.deepEqual(calls(s, 'haunt.setStage').map(c => c[1] + (c[2].instant ? '!' : '')),
    ['0!', '0!', '1!', '1!', '2!', '2!', '3!', '3!', '4!', '4!', '5!', '5!'], 'the opening, then each stretch and each dive, then the ending');
  // pacing: with a task every 2 s, each stretch is its work, its arrival and Play (the fakes answer at once, so
  // these are the story's own waits; a real task takes 10 to 20 s, and the lanes' animations come on top)
  for (let ch = 1; ch <= 5; ch++) assert.ok(p[ch].took >= 2 * (CHAPTERS[ch].office.work - 1) && p[ch].took <= 40, 'office ' + ch + ' took ' + p[ch].took.toFixed(1) + ' s');
  assert.ok(p[5].took < p[3].took && p[5].took < p[4].took, 'the morning is the shortest');
  // the ending's office side: the island live on the monitors as the walls go, and the sheep walks out
  const n = s.names(), r = n.indexOf('refuseClose');
  inOrder(n.slice(r), ['refuseClose', 'setStage', 'live', 'pullOut', 'sheep', 'desktop.close', 'live', 'stand'], 'the ending:');
  assert.deepEqual(calls(s, 'sheep').map(c => c[1]), ['walk', 'sleep', 'leave']);
  assert.deepEqual(calls(s, 'live').pop().slice(0, 2), ['live', false]);
  // ... seen from the chair's own eye, not from where the island player stands (in the kid's mine)
  const ends = calls(s, 'live').filter(c => c[1] === true).pop();
  assert.deepEqual(ends[2], { x: SEAT.x, y: SEAT.y, z: SEAT.z, yaw: SEAT.yaw, pitch: SEAT.pitch });
  assert.ok(calls(s, 'live').filter(c => c[1] === true).slice(0, -1).every(c => c[2] === undefined), 'the arrivals show the island from where you are in it');
  assert.equal(s.story.state.chapter, 6);
});

test('a player who never works never gets Memory Game: three idle minutes in every stretch, and nothing comes', async () => {
  for (let ch = 1; ch <= 5; ch++) {
    const s = setup({ tasks: true });
    await boot(s);
    if (ch > 1) s.story.debug.goto(ch);
    await run(s, 180, 1 / 2);
    assert.equal(step(s), 'office', 'stretch ' + ch);
    assert.equal(calls(s, 'show').length + calls(s, 'showBreak').length, 0, 'stretch ' + ch);
  }
  // ... and walking the floor and using everything instead changes nothing
  const u = setup({ tasks: true });
  await boot(u);
  for (const id of ['cooler', 'printer', 'shredder', 'desk-2']) { walkTo(u, SPOTS[id] || { x: 10, z: 5 }); use(u, id); await run(u, 30, 1 / 2); }
  u.story.debug.goto(2);
  for (const id of ['printer', 'cooler']) { walkTo(u, SPOTS[id]); use(u, id); await run(u, 60, 1 / 2); }
  assert.equal(step(u), 'office');
  assert.equal(calls(u, 'show').length, 0);
});

test('the player stands and never sits: the story seats them before every dive, 15 s after each window opens', async () => {
  const s = setup({ tasks: true });
  await boot(s);
  const p = await playThrough(s, { sits: false });
  for (let ch = 1; ch <= 5; ch++) {
    const n = p[ch].names;
    inOrder(n, ['show', 'pathTo', 'sitDown', 'clearPath', 'dolly'], 'office ' + ch + ':');
    assert.equal(n.filter(x => x === 'sitDown').length, 1);
    assert.ok(p[ch].took >= STORY.autoPlay, 'the window waited its 15 s');
    assert.ok(p[ch].took <= 25 + STORY.autoPlay, 'office ' + ch + ' took ' + p[ch].took.toFixed(1) + ' s');
  }
  assert.equal(calls(s, 'standUp').length, 0, 'the story never stands you up');
  assert.equal(s.story.state.chapter, 6);
});

test('no walker at all, or no haunt at all: the whole story still plays, with the rest of the office', async () => {
  const a = setup({ tasks: true, walker: false });
  await boot(a);
  await playThrough(a);
  assert.deepEqual(calls(a, 'show').map(c => c[1]), ['first', 'pages', 'spreadsheet', 'drips', 'final']);
  assert.equal(calls(a, 'pathTo').length, 0);
  assert.deepEqual(calls(a, 'sheep').map(c => c[1]), ['walk', 'sleep', 'leave']);

  const b = setup({ tasks: true, haunt: false });
  await boot(b);
  const p = await playThrough(b);
  assert.deepEqual(calls(b, 'show').map(c => c[1]), ['first', 'pages', 'spreadsheet', 'drips', 'final']);
  assert.deepEqual(calls(b, 'lightsOut'), [['lightsOut', 4]]);
  assert.deepEqual(calls(b, 'blackout').map(c => c[1]), [true, false, true, false], 'the opening\'s dark, and arrival 4\'s');
  assert.ok(p[2].took < 40, 'with no pages to wait for, the printer part is short: ' + p[2].took.toFixed(1));
  assert.equal(b.story.state.chapter, 6);
});

test('a Promise that never settles in any of the new calls never stalls the office', async () => {
  const NEW = ['showOpening', 'lightsOn', 'lightsOut', 'monitors', 'bleed', 'pathTo', 'pages', 'grass', 'sheep', 'rush', 'sitDown', 'standUp'];
  // all at once, with the old ones, for a player who has to be seated every time
  const s = setup({ tasks: true, never: [...NEW, 'showGameWindow', 'dollyIntoMonitor', 'wipe', 'autoClose', 'pullOut', 'refuseClose', 'seat', 'stand'] });
  await boot(s);
  const p = await playThrough(s, { sits: false });
  assert.equal(s.story.state.chapter, 6);
  for (let ch = 1; ch <= 5; ch++) assert.ok(p[ch].took < 150, 'office ' + ch + ' took ' + p[ch].took.toFixed(1) + ' s');
  // and one at a time, where each is used: the arrival is over within its own length plus the slack
  const cases = [[1, 'lightsOut'], [1, 'monitors'], [1, 'bleed'], [1, 'pathTo'], [2, 'pages'], [3, 'grass'], [3, 'sheep'], [5, 'sheep'], [5, 'monitors']];
  assert.ok(cases.every(([, name]) => NEW.includes(name)));
  for (const [ch, name] of cases) {
    const k = setup({ never: [name] });
    await boot(k);
    k.story.debug.goto(ch);
    if (name === 'pathTo') walkTo(k, SPOTS.cooler);
    k.story.debug.office();
    const took = await until(k, () => k.story.debug.arrived, 60);
    assert.ok(took < 30, 'arrival ' + ch + ' with a ' + name + '() that never settles took ' + took.toFixed(1) + ' s');
  }
});

test('a save restored at each chapter starts in the chair, in the room as the arrivals before it left it, with the work to do again', async () => {
  for (let ch = 1; ch <= 5; ch++) {
    const s = setup({ tasks: true });
    assert.equal(s.story.fromJSON({ v: 3, chapter: ch, done: false, items: {}, track: {} }), true);
    s.game.walker.posture = 'standing';                       // wherever the page left you
    await run(s, 0.1);
    assert.equal(s.story.state.chapter, ch);
    assert.equal(step(s), 'office');
    assert.equal(s.game.walker.posture, 'seated');
    assert.deepEqual(calls(s, 'setStage'), [['setStage', ch - 1, { instant: true }]]);
    assert.deepEqual(calls(s, 'desktop.setStage'), [['desktop.setStage', ch - 1]]);
    assert.deepEqual(calls(s, 'haunt.setStage'), [['haunt.setStage', ch - 1, { instant: true }]]);
    assert.equal(calls(s, 'showOpening').length + calls(s, 'lightsOn').length, 0, 'no opening');
    assert.ok(s.names().includes('desktop.open') && s.names().includes('seat'));
    assert.ok(s.events.some(([n, e]) => n === 'story:chapter' && e.chapter === ch && e.restored === true));
    // its work starts again at nothing: one task short of it, after a while, nothing has come
    doWork(s, CHAPTERS[ch].office.work - 1);
    await run(s, 30, 1 / 4);
    assert.equal(calls(s, 'show').length, 0, 'stretch ' + ch + ': not without the work');
    // and with the work done its own arrival is the next thing to happen
    await until(s, () => { worker(s, ch); return s.story.debug.arrived; }, 90);
    assert.deepEqual(calls(s, 'show'), [['show', CHAPTERS[ch].window]]);
  }
});

test('debug.arrival(n) plays one arrival by itself from the chair, and says when it has played', async () => {
  const s = setup({ never: ['showOpening'] });
  await run(s, 0.1);                                           // even from inside the opening
  walkTo(s, SPOTS.printer);
  let told = null;
  s.story.debug.arrival(4).then(v => { told = v; });
  assert.equal(s.story.state.chapter, 4);
  assert.equal(step(s), 'window');
  assert.equal(s.game.walker.posture, 'seated');
  assert.deepEqual(calls(s, 'haunt.setStage').pop(), ['haunt.setStage', 3, { instant: true }]);
  assert.deepEqual(calls(s, 'showOpening').pop(), ['showOpening', []], 'the opening it cut off lifts its black');
  await until(s, () => told !== null, 40);
  assert.equal(told, true);
  assert.equal(s.story.debug.arrived, true);
  assert.deepEqual(calls(s, 'show'), [['show', 'drips']]);
  // another one cuts it off: the first is told so, its window is put away, and the room starts over
  let second = null;
  const first = s.story.debug.arrival(1);
  first.then(v => { second = v; });
  s.story.debug.arrival(2).then(() => {});
  await run(s, 0.1);
  assert.equal(second, false);
  assert.ok(calls(s, 'hide').length >= 1);
  assert.equal(s.story.state.chapter, 2);
  // out of range is the nearest arrival
  s.story.debug.arrival(99);
  assert.equal(s.story.state.chapter, 5);
  s.story.debug.arrival(-3);
  assert.equal(s.story.state.chapter, 1);
});

test('an arrival cut off mid-way leaves nothing behind: no stray rejection, no second scene playing on', async () => {
  const stray = [];
  const onStray = e => stray.push(e);
  process.on('unhandledRejection', onStray);
  try {
    // cut off while it holds Promises it has not yet come to wait for (the pages, the window, a tween)
    for (const [ch, never] of [[2, 'pages'], [3, 'showGameWindow'], [4, 'showGameWindow'], [5, 'monitors'], [1, 'lightsOut']]) {
      const s = setup({ never: [never] });
      await boot(s);
      s.story.debug.goto(ch);
      s.story.debug.office();
      await run(s, ch === 4 ? 6 : 3);
      assert.equal(step(s), 'window');
      s.story.debug.goto(ch === 5 ? 1 : ch + 1);
      await run(s, 12);
      for (let i = 0; i < 4; i++) await flush();
    }
    assert.deepEqual(stray, [], 'unhandled rejections: ' + stray.map(e => JSON.stringify(e)).join(' '));
    // two scenes asked for in the same breath: only the last one ever plays
    const s = setup();
    await boot(s);
    s.story.debug.arrival(1);
    s.story.debug.arrival(4);
    await until(s, () => s.story.debug.arrived, 40);
    assert.equal(calls(s, 'lightsOut').length, 0, 'the first colour never started');
    assert.deepEqual(calls(s, 'show'), [['show', 'drips']]);
    assert.ok(!s.rec.sounds.some(([n]) => n === 'office:hush'));
  } finally {
    process.off('unhandledRejection', onStray);
  }
});

// ---------------------------------------------------------------- part 2: the island's chapters
// What the story UI is given: the step line (id, count, pulse, done), the ring, the satchel ring.
const line = s => { const l = s.story.state.stepLine; return l ? l.id + (l.n !== null ? ' ' + l.n + '/' + l.of : '') + (l.done ? ' done' : '') + (l.pulse ? ' pulse' : '') : null; };
const ring = s => { const r = s.story.state.ring; return r ? [r.kind, r.x, r.y, r.z, r.r] : null; };

test('the help is there only while a chapter is played: no step line, ring or tallies in the office or on the way in', async () => {
  const s = setup();
  await boot(s);
  const st = s.story.state;
  assert.deepEqual([st.stepLine, st.ring, st.satchelRing, st.tallies, st.nudge], [null, null, null, null, '']);
  assert.equal(s.story.debug.facts, null);
  s.story.debug.office();
  await until(s, () => step(s) === 'window');
  assert.equal(st.stepLine, null);
  s.bus.emit('desktop:play', {});
  await until(s, () => step(s) === 'play', 30);
  await run(s, 0.1);
  assert.ok(st.stepLine && st.stepLine.text, 'from the first second of play');
  assert.equal(typeof s.story.debug.facts.has, 'function');
  s.story.debug.goal();
  await until(s, () => step(s) === 'thought', 2);
  assert.deepEqual([st.stepLine, st.ring, st.satchelRing], [null, null, null], 'gone with the goal (the UI ticks the last step off)');
  assert.equal(st.goalDone, true);
  await outOfChapter(s, 2);
  assert.equal(s.story.debug.facts, null);
});

test('chapter 1, step by step: walk to the tree, hold left click on its trunk, with the trunk circled all along', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  await run(s, 0.2);
  const st = s.story.state;
  // in the yard, twelve blocks south of the tree
  assert.equal(line(s), 'walk');
  assert.deepEqual([st.stepLine.text, st.stepLine.keys, st.stepLine.index, st.stepLine.total], ['Walk to the tree.', ['W'], 0, 2]);
  assert.deepEqual(ring(s), ['block', 70, G + 1, 52, 0], 'the trunk the painted path leads to');
  assert.equal(st.satchelRing, null);
  assert.equal(st.nudge, '', 'no nudges any more');
  // at the tree
  s.standAt(70.5, 52.5 + STORY.treeNear - 0.2);
  await run(s, 0.1);
  assert.equal(line(s), 'trunk');
  assert.equal(st.stepLine.text, 'Hold left click on its trunk.');
  assert.deepEqual(ring(s), ['block', 70, G + 1, 52, 0]);
  // a step back is not "away from the tree" until you are well clear of it
  s.standAt(70.5, 52.5 + STORY.treeNear + 0.8);
  await run(s, 0.1);
  assert.equal(line(s), 'trunk', 'slack at the edge');
  s.standAt(70.5, 52.5 + STORY.treeFar + 0.5);
  await run(s, 0.1);
  assert.equal(line(s), 'walk', 'the line follows what is true');
  // with a block in hand at the trunk: scroll to something that is not a block (the ring stays on the trunk)
  s.standAt(70.5, 54.5);
  s.hold('dirt');
  await run(s, 0.1);
  assert.equal(line(s), 'scroll');
  assert.deepEqual([st.stepLine.text, st.stepLine.instead, st.stepLine.index], ['Scroll to something that is not a block.', 'trunk', 1]);
  assert.deepEqual(ring(s), ['block', 70, G + 1, 52, 0]);
  s.me.inventory.set(0, null);
  await run(s, 0.1);
  assert.equal(line(s), 'trunk');
  // the log: the chapter ends, the hints go
  s.me.unlocked.add('oak_log');
  await until(s, () => step(s) === 'thought', 1);
  assert.equal(st.stepLine, null);
  assert.equal(st.ring, null);
});

test('a step that drags on breathes after its allowance, and starts over when the step changes', async () => {
  const s = setup();
  await boot(s);
  await intoChapter(s);
  await run(s, STORY.stepAllow.default - 1);
  assert.equal(line(s), 'walk');
  await run(s, 1.5);
  assert.equal(line(s), 'walk pulse', 'after ' + STORY.stepAllow.default + ' s');
  const held = s.story.state.stepLine;
  await run(s, 1);
  assert.equal(s.story.state.stepLine, held, 'the same object while nothing changes: the UI is not told again');
  s.standAt(70.5, 54.5);
  await run(s, 0.1);
  assert.equal(line(s), 'trunk', 'a new step starts fresh');
  await run(s, STORY.stepAllow.default + 0.5);
  assert.equal(line(s), 'trunk pulse');
  // a pause is not dragging on
  const t = setup();
  await boot(t);
  await intoChapter(t);
  await run(t, 10);
  t.game.mode = 'paused';
  await run(t, 60);
  t.game.mode = 'play';
  await run(t, 5);
  assert.equal(line(t), 'walk');
});

test('chapter 2, step by step: press E, click the planks, click the wooden pickaxe, each circled on the satchel\'s card', async () => {
  const s = setup();
  await boot(s);
  s.me.unlocked.add('birch_log');                         // what chapter 1 left you with
  s.story.debug.goto(2);
  await intoChapter(s);
  await run(s, 0.1);
  const st = s.story.state;
  assert.equal(line(s), 'satchel');
  assert.deepEqual([st.stepLine.text, st.stepLine.keys], ['Press E.', ['E']]);
  assert.deepEqual([st.ring, st.satchelRing], [null, null], 'nothing in the world to circle, and the satchel is shut');
  s.openSatchel();
  await run(s, 0.1);
  assert.equal(line(s), 'planks');
  assert.equal(st.satchelRing, 'birch_planks', 'the planks you can make, from the log you have');
  assert.equal(st.ring, null);
  // close it without making anything: back to "Press E."
  s.closeCard();
  await run(s, 0.1);
  assert.equal(line(s), 'satchel');
  assert.equal(st.satchelRing, null);
  s.openSatchel();
  s.me.unlocked.add('birch_planks');
  await run(s, 0.1);
  assert.equal(line(s), 'pickaxe');
  assert.equal(st.satchelRing, 'wood_pickaxe');
  // made: it comes to your hand, and that is the chapter
  s.hold('wood_pickaxe');
  await until(s, () => step(s) === 'thought', 1);
  assert.deepEqual([st.stepLine, st.satchelRing], [null, null]);
  await until(s, () => st.thought === 'I used to be good at this.', 5);
});

// What chapters 1 and 2 leave you with when chapter 3 begins, done as the game does it: a log gathered,
// planks made (which brings back all of woodworking at once: the sticks, the chest, the wooden tools, the
// sword), and the pickaxe picked out of what you remember into your hand.
function afterTwo(s) {
  s.game.memories.collect(s.me, ['oak_log'], { source: 'block' });
  assert.equal(s.game.authority.craft('local', 'oak_planks'), true);
  assert.ok(s.me.unlocked.has('wood_pickaxe') && s.me.unlocked.has('wood_sword'), 'woodworking is remembered whole');
  take(s, 'wood_pickaxe');
}
// Pick a remembered thing into your hand, as a click on it in the satchel does.
function take(s, key, slot = 0) {
  assert.equal(s.game.authority.setSlot('local', slot, key), true);
  s.game.authority.selectSlot('local', slot);
  assert.equal(s.me.inventory.held(), key);
}
// Chapter 3's house, built as a player builds it: every outline filled by a click (game.sketch.fill, as lane P's
// click hands it over), standing in the middle of the room, where every cell of the plan is within reach.
const ROOM = [62, 62];                                                       // feet at the corner of the room's four cells
const put = (s, c, key = 'oak_planks') => s.game.authority.placeBlock('local', c.x, c.y, c.z, key);
const fillAll = (s, cells = PLAN.cells) => { for (const c of cells) assert.equal(s.game.sketch.fill(c.x, c.y, c.z, 'local'), true, 'filled ' + [c.x, c.y, c.z]); };
const TORCH = { x: 61, y: G + 1, z: 61 };                                    // a corner of the room
const OUT = { x: 66, y: G + 1, z: 62 };                                      // out on the grass, east of the doorway
const at = (s, c) => s.world.get(c.x, c.y, c.z);

test('chapter 3, step by step: the pencil outlines counted as you fill them, the old chest, the torch, inside the room', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  await run(s, 0.2);
  const st = s.story.state, sk = s.game.sketch;
  assert.equal(st.goal, 'Build a little house of your own before dark, and light it.');
  // the plan is sketched in: every outline, only on the plan
  assert.ok(sk && sk.only === true, 'the sketch is up, and blocks go only on it');
  assert.deepEqual(sk.cells().map(c => [c.x, c.y, c.z, c.id]), PLAN.cells.map(c => [c.x, c.y, c.z, c.id]), 'every outline, bottom up');
  assert.ok(sk.has(60, G + 1, 60) && !sk.has(61, G + 1, 61) && !sk.has(63, G + 1, 62), 'a wall, not the room or the doorway');
  // you arrive turned toward the house, and the painted path leads to its doorway
  const f = { x: -Math.sin(s.me.yaw), z: -Math.cos(s.me.yaw) }, to = { x: PLAN.centre.x - s.me.body.pos.x, z: PLAN.centre.z - s.me.body.pos.z }, len = Math.hypot(to.x, to.z);
  assert.ok((f.x * to.x + f.z * to.z) / len > 0.999, 'facing the house');
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 5);
  assert.deepEqual(s.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[63, G + 1, 62]]);
  // click the outlines, counted, the nearest one circled
  assert.equal(line(s), 'build 0/38');
  assert.equal(st.stepLine.text, 'Click the pencil outlines to build your house.');
  assert.deepEqual(st.stepLine.keys, ['click']);
  assert.equal(st.satchelRing, null);
  s.standAt(65.5, 62.5);                                  // in front of the doorway, outside
  await run(s, 0.1);
  const r0 = s.story.state.ring;
  assert.deepEqual([r0.kind, r0.x, r0.y], ['cell', 63, G + 1], 'the nearest outline: in the east wall by the doorway, at your feet');
  assert.ok(r0.z === 61 || r0.z === 63);
  // a block put down anywhere but an outline is refused: the line breathes its sentence for a moment
  take(s, 'oak_planks');
  assert.equal(sk.allows(OUT.x, OUT.y, OUT.z, 'oak_planks'), false, 'out on the grass');
  assert.equal(sk.allows(61, G + 1, 61, 'oak_planks'), false, 'in the room');
  assert.equal(sk.allows(61, G + 1, 61, 'torch'), false, 'not even the torch, while there are outlines left');
  sk.refused(OUT.x, OUT.y, OUT.z, 'oak_planks');
  await run(s, 0.1);
  assert.equal(line(s), 'build 0/38 pulse');
  await run(s, STORY.refusePulse);
  assert.equal(line(s), 'build 0/38', 'only for a moment');
  // fill them: each with its own block from the plan, whatever is in hand, with a splash of paint
  s.hold('cobblestone');
  s.standAt(...ROOM);
  const stamps = s.rec.stamps.length;
  fillAll(s, PLAN.cells.slice(0, 12));
  for (const c of PLAN.cells.slice(0, 12)) assert.equal(at(s, c), c.id);
  assert.equal(at(s, { x: 60, y: G + 1, z: 60 }), ID('oak_log'), 'a log post at the corner');
  assert.equal(at(s, { x: 61, y: G + 1, z: 60 }), ID('oak_planks'), 'planks between');
  assert.ok(s.rec.stamps.slice(stamps).filter(a => a[2] === STORY.fillSplash && a[4] === true).length === 12, 'a lasting splash at each');
  assert.equal(s.rec.sounds.filter(x => x[0] === 'place').length, 12);
  assert.equal(sk.fill(60, G + 1, 60, 'local'), false, 'a filled cell is not an outline any more');
  assert.equal(sk.fill(OUT.x, OUT.y, OUT.z, 'local'), false, 'nor is the grass');
  await run(s, 0.1);
  assert.equal(line(s), 'build 12/38');
  assert.equal(sk.cells().length, 26);
  assert.ok(STORY.stepAllow['3:build'] > STORY.stepAllow.default, 'walking to the site takes a moment');
  fillAll(s, PLAN.cells.slice(12));
  await run(s, 0.1);
  assert.deepEqual(sk.cells(), [], 'no outline left');
  assert.equal(s.story.debug.plan.left, 0);
  // the old chest next, circled, and the path goes there
  assert.equal(line(s), 'chest');
  assert.equal(st.stepLine.text, 'The old chest in the yard has a torch: click it.');
  assert.deepEqual(ring(s), ['block', OLD.x, OLD.y, OLD.z, 0]);
  await until(s, () => s.story.debug.route && s.story.debug.route.ready && s.story.debug.route.targets[0].x === OLD.x, 5);
  assert.deepEqual(s.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[OLD.x, OLD.y, OLD.z]]);
  assert.equal(sk.allows(OUT.x, OUT.y, OUT.z, 'oak_planks'), false, 'still nowhere else');
  s.standAt(OLD.x + 0.5, OLD.z + 2.5);
  s.openChest(OLD);
  await run(s, 0.1);
  assert.equal(line(s), 'take');
  assert.equal(st.satchelRing, 'torch');
  s.closeCard();
  await run(s, 0.1);
  assert.equal(line(s), 'chest', 'shut it without the torch: open it again');
  s.openChest(OLD);
  assert.equal(s.game.authority.chestTake('local', OLD.x, OLD.y, OLD.z, 'torch'), true);
  assert.equal(s.me.inventory.held(), 'torch');
  s.closeCard();
  await run(s, 0.1);
  assert.equal(line(s), 'place');
  assert.equal(st.stepLine.text, 'Put the torch inside your house.');
  assert.deepEqual(ring(s), ['point', 62, G + 1, 62, STORY.placeRing], 'the middle of the room\'s floor');
  await until(s, () => s.story.debug.route && s.story.debug.route.ready && s.story.debug.route.targets[0].x === 63, 5);
  assert.deepEqual(s.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[63, G + 1, 62]], 'and the path back to the doorway');
  // the torch goes in the room and nowhere else
  assert.equal(sk.allows(OUT.x, OUT.y, OUT.z, 'torch'), false, 'not out on the grass');
  assert.equal(sk.allows(63, G + 1, 62, 'torch'), false, 'not in the doorway');
  assert.equal(sk.allows(61, G + 1, 61, 'oak_planks'), false, 'and nothing else in the room');
  assert.equal(sk.allows(61, G + 1, 61, 'torch'), true);
  assert.equal(sk.allows(62, G + 2, 62, 'torch'), true, 'anywhere in it');
  s.standAt(...ROOM);
  assert.equal(put(s, TORCH, 'torch'), true);
  await until(s, () => step(s) === 'thought', 1);
  assert.deepEqual(s.story.debug.home, TORCH, 'the torch\'s cell is home');
  assert.equal(s.game.sketch, null, 'the sketch goes with the chapter');
  assert.deepEqual([st.stepLine, st.ring, st.satchelRing], [null, null, null]);
  await until(s, () => st.thought === 'Mine.', 5);
  assert.equal(s.rec.calls.filter(c => c[0] === 'collect').length, 0, 'the story never had to hand anything over');
});

test('chapter 3 in any order: a block broken out of the house is an outline again, the torch first, the refusals', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  s.standAt(...ROOM);
  // a fill the authority refuses (you are standing in the cell) does nothing at all
  const wall = PLAN.cells.find(c => c.x === 61 && c.z === 60 && c.y === G + 1);
  s.standAt(61.5, 60.5);
  assert.equal(s.game.sketch.fill(wall.x, wall.y, wall.z, 'local'), false);
  assert.equal(at(s, wall), 0);
  s.standAt(...ROOM);
  fillAll(s);
  // the torch from the chest, then a wall block broken out: its outline is back, and so is the count
  s.standAt(OLD.x + 0.5, OLD.z + 2.5);
  assert.equal(s.game.authority.chestTake('local', OLD.x, OLD.y, OLD.z, 'torch'), true);
  s.standAt(...ROOM);
  assert.equal(s.game.authority.breakBlock('local', wall.x, wall.y, wall.z), true);
  await run(s, 0.1);
  assert.equal(line(s), 'build 37/38');
  assert.deepEqual(s.game.sketch.cells().map(c => [c.x, c.y, c.z]), [[wall.x, wall.y, wall.z]]);
  assert.deepEqual(ring(s), ['cell', wall.x, wall.y, wall.z, 0]);
  assert.equal(s.game.sketch.allows(61, G + 1, 61, 'torch'), false, 'the torch waits for the house');
  // the torch was put down in the room anyway (here by hand): the chapter waits for the outline
  assert.equal(put(s, TORCH, 'torch'), true);
  await run(s, 0.2);
  assert.equal(step(s), 'play');
  assert.equal(line(s), 'build 37/38');
  assert.equal(s.game.sketch.fill(wall.x, wall.y, wall.z, 'local'), true);
  await until(s, () => step(s) === 'thought', 1);
  assert.deepEqual(s.story.debug.home, TORCH);

  // a torch of yours out on the grass, or one the world had in the room, is not a lit house
  const b = setup();
  await boot(b);
  afterTwo(b);
  b.story.debug.goto(3);
  await intoChapter(b);
  b.standAt(...ROOM);
  fillAll(b);
  b.me.unlocked.add('torch');
  b.standAt(65.5, 62.5);
  assert.equal(put(b, OUT, 'torch'), true);
  b.world.setRaw(62, G + 1, 62, ID('torch'));                                // not yours
  b.bus.emit('block:placed', { x: 62, y: G + 1, z: 62, id: ID('torch'), by: 'someone else' });
  await run(b, 0.2);
  assert.equal(step(b), 'play');
  assert.equal(line(b), 'chest', 'the torch is still in the chest');
  // a lantern of your own in the room counts as a torch does
  b.me.unlocked.add('lantern');
  b.standAt(...ROOM);
  assert.equal(b.game.sketch.allows(61, G + 1, 62, 'lantern'), true);
  assert.equal(put(b, { x: 61, y: G + 1, z: 62 }, 'lantern'), true);
  await until(b, () => step(b) === 'thought', 1);
  assert.deepEqual(b.story.debug.home, { x: 61, y: G + 1, z: 62 });
});

test('a save in the middle of chapter 3 keeps the filled blocks, and the rest come back as outlines', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  s.standAt(...ROOM);
  fillAll(s, PLAN.cells.slice(0, 10));
  await run(s, 0.1);
  assert.equal(line(s), 'build 10/38');
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  assert.equal(saved.chapter, 3);
  // the world keeps what you placed (the save's edits); the story starts the chapter over
  s.story.debug.goto(3);
  assert.equal(s.game.sketch, null, 'no sketch in the office');
  await intoChapter(s);
  await run(s, 0.1);
  assert.equal(line(s), 'build 10/38', 'the filled blocks stay filled');
  assert.deepEqual(s.game.sketch.cells().map(c => [c.x, c.y, c.z]), PLAN.cells.slice(10).map(c => [c.x, c.y, c.z]), 'the rest are outlines again');
  // and a fresh story read from the save, in the same world
  const t = setup();
  for (const c of PLAN.cells.slice(0, 10)) t.world.set(c.x, c.y, c.z, c.id, { by: 'local' });
  assert.equal(t.story.fromJSON(saved), true);
  await run(t, 0.1);
  afterTwo(t);
  await intoChapter(t);
  await run(t, 0.1);
  assert.equal(line(t), 'build 10/38');
  assert.equal(t.game.sketch.cells().length, 28);
});

test('chapter 3: the afternoon holds at golden hour until your house is lit', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  await run(s, 240, 0.25);
  assert.ok(s.game.time.t < CHAPTERS[3].time.holdAt && s.game.time.t > 0.59, 'golden hour: ' + s.game.time.t);
  assert.equal(s.game.time.isNight(), false);
  assert.equal(step(s), 'play');
  assert.equal(line(s), 'build 0/38 pulse', 'and the line has been breathing a long while');
  s.story.debug.goal();                                  // the debug hook ends it whatever the steps say
  await until(s, () => step(s) === 'thought', 1);
  assert.equal(s.story.debug.home, null, 'a debug skip leaves no torch for a home');
});

test('the plan\'s own blocks for someone who has never cut oak: each handed over once, as it is first needed', async () => {
  const s = setup();
  await boot(s);
  s.game.memories.collect(s.me, ['birch_log'], { source: 'block' });
  assert.equal(s.game.authority.craft('local', 'birch_planks'), true);
  s.story.debug.goto(3);
  await intoChapter(s);
  await run(s, 0.1);
  assert.deepEqual(s.rec.calls.filter(c => c[0] === 'collect'), [], 'nothing at the start');
  s.standAt(...ROOM);
  fillAll(s);
  assert.deepEqual(s.rec.calls.filter(c => c[0] === 'collect'), [['collect', ['oak_log'], 'story'], ['collect', ['oak_planks'], 'story']]);
  for (const c of PLAN.cells) assert.equal(at(s, c), c.id);
});

test('the old chest broken with the torch still in it: the torch is yours anyway; broken after you took it, nothing more', async () => {
  const a = setup();
  await boot(a);
  afterTwo(a);
  a.story.debug.goto(3);
  await intoChapter(a);
  a.standAt(OLD.x + 0.5, OLD.z + 2.5);
  assert.equal(a.game.authority.breakBlock('local', OLD.x, OLD.y, OLD.z), true);
  assert.deepEqual(a.rec.calls.filter(c => c[0] === 'collect'), [['collect', ['torch'], 'story']]);
  assert.ok(a.me.unlocked.has('torch'));
  await run(a, 0.1);
  assert.equal(a.story.debug.facts.torchTaken, true);

  const b = setup();
  await boot(b);
  afterTwo(b);
  b.story.debug.goto(3);
  await intoChapter(b);
  b.standAt(OLD.x + 0.5, OLD.z + 2.5);
  assert.equal(b.game.authority.chestTake('local', OLD.x, OLD.y, OLD.z, 'torch'), true);
  assert.equal(b.game.authority.breakBlock('local', OLD.x, OLD.y, OLD.z), true);
  assert.equal(b.rec.calls.filter(c => c[0] === 'collect').length, 0);
});

// One monster goes down (lane E2's entity:died): `by` is the player's id only when their own hit beat it.
const down = (s, type, n = 1, by = 'local') => { for (let i = 0; i < n; i++) s.bus.emit('entity:died', { id: 'm' + Math.random(), type, by, x: 30, y: G + 1, z: 40 }); };
const tallies = s => (s.story.state.tallies ? s.story.state.tallies.map(t => t.n).join(' ') : null);
const hordes = s => calls(s, 'horde').map(c => (c[1] ? c[1].types.join('+') : 'off'));
test('every monster you beat yourself gives back exactly one heart, never past your most', async () => {
  const s = setup();
  await intoFight(s);
  const p = s.me;
  assert.equal(FIGHT.each, 5, 'five of each kind');
  p.health = 11;
  down(s, 'zombie');
  assert.equal(p.health, 13, 'one heart is two health');
  down(s, 'blot', 1, null);                               // it burst by itself
  down(s, 'spider', 1, 'someone else');
  down(s, 'sheep');                                       // not a monster
  assert.equal(p.health, 13, 'only your own monsters heal you');
  p.health = 19;
  down(s, 'skeleton');
  assert.equal(p.health, p.maxHealth, 'never past your most');
});

async function intoFight(s) {
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(4);
  await intoChapter(s);
  await run(s, 0.1);
}

test('chapter 4, the fight: the sword brings the horde, your own hits fill the tallies, a full kind stops coming', async () => {
  const s = setup();
  await intoFight(s);
  const st = s.story.state;
  // The sword has been remembered since the planks of chapter 2; what matters is having it in your hand.
  // (Which sentence shows until then is lane J's rule, src/story/steps.js; the director hands it on.)
  assert.equal(s.me.unlocked.has('wood_sword'), true);
  assert.equal(s.story.debug.facts.swordHeld, false);
  assert.equal(st.stepLine.id, currentStep(4, s.story.debug.facts).id);
  assert.equal(st.satchelRing, 'wood_sword', 'the sword is circled on the satchel\'s card until it has been in your hand');
  assert.deepEqual([st.ring, st.tallies], [null, null]);
  await run(s, 3);
  assert.equal(calls(s, 'horde').length, 0, 'nothing comes before the sword is in your hand');
  // picked out of the satchel: it is in your hand, and they come
  take(s, 'wood_sword');
  await run(s, 0.1);
  assert.deepEqual(calls(s, 'horde'), [['horde', { types: ['zombie', 'skeleton', 'spider', 'blot'], alive: FIGHT.alive, around: { x: 62, z: 62 }, ring: [9, 20], twoHits: true }]],
    'no torch of yours (a debug jump): round the middle of your house, every kind, two hits each');
  assert.equal(tallies(s), '0 0 0 0');
  assert.deepEqual(st.tallies.map(t => [t.type, t.of]), FIGHT.kinds.map(k => [k, FIGHT.each]));
  assert.equal(line(s), 'fight');
  assert.equal(st.stepLine.text, 'Hold the sword and left click the monsters.');
  assert.deepEqual([st.ring, st.satchelRing], [null, null], 'no ring during the fight');
  assert.equal(s.story.debug.facts.swordHeld, true);
  // scrolling away from the sword mid-fight does not bring the ring back
  s.game.authority.selectSlot('local', 5);
  await run(s, 0.1);
  assert.equal(s.story.debug.facts.swordHeld, false);
  assert.equal(st.satchelRing, null);
  s.game.authority.selectSlot('local', 0);
  await run(s, 0.1);
  // only a monster you beat yourself counts
  down(s, 'zombie');
  assert.equal(tallies(s), '1 0 0 0');
  down(s, 'blot', 1, null);                               // it burst by itself
  down(s, 'spider', 1, 'someone else');
  down(s, 'sheep');                                       // not one of the four
  assert.equal(tallies(s), '1 0 0 0');
  down(s, 'skeleton', 3); down(s, 'spider', 2); down(s, 'blot');
  assert.equal(tallies(s), '1 3 2 1');
  assert.equal(calls(s, 'horde').length, 1, 'the horde is not asked again for every stroke');
  // a kind whose tally is full stops coming
  down(s, 'zombie', FIGHT.each - 1);
  assert.equal(tallies(s), FIGHT.each + ' 3 2 1');
  assert.deepEqual(hordes(s), ['zombie+skeleton+spider+blot', 'skeleton+spider+blot']);
  down(s, 'zombie', 2);
  assert.equal(tallies(s), FIGHT.each + ' 3 2 1', 'a full tally takes no more strokes');
  down(s, 'blot', FIGHT.each - 1);
  assert.deepEqual(hordes(s).pop(), 'skeleton+spider');
  assert.equal(step(s), 'play');
});

test('the night does not end by itself: the moon holds until all four tallies are full, then the sun comes up fast', async () => {
  const s = setup();
  await intoFight(s);
  const T = s.game.time, c = CHAPTERS[4].time, st = s.story.state;
  s.hold('wood_sword');
  // dusk falls to deep night in about 25 s, and stays there
  const fell = await until(s, () => T.speed === 0, 60, 0.1);
  assert.ok(Math.abs(fell - c.fall) < 2, 'night fell in ' + fell.toFixed(1) + ' s');
  assert.ok(Math.abs(T.t - c.hold) < 0.01 && T.phase() === 'night');
  await run(s, 120, 0.25);
  assert.ok(Math.abs(T.t - c.hold) < 0.01, 'two minutes on, the moon has not moved');
  assert.equal(step(s), 'play');
  assert.equal(line(s), 'fight pulse', 'nothing beaten for a long while: the line breathes');
  down(s, 'zombie');
  await run(s, 0.1);
  assert.equal(line(s), 'fight', 'a stroke is getting somewhere');
  // you fall: nothing moves while you are gone, and you wake with the tallies as they were
  down(s, 'skeleton', 4);
  s.me.dead = true; s.game.mode = 'dead';
  await run(s, 20);
  s.me.dead = false; s.game.mode = 'play';
  await run(s, 0.5);
  assert.equal(tallies(s), '1 4 0 0');
  assert.equal(step(s), 'play');
  assert.equal(T.speed, 0);
  // the last strokes: the horde is called off and the sun comes up
  for (const k of FIGHT.kinds) down(s, k, FIGHT.each);
  assert.equal(tallies(s), '5 5 5 5');
  assert.equal(hordes(s).pop(), 'off');
  assert.equal(calls(s, 'horde').filter(h => h[1] === null).length, 1);
  await run(s, 0.1);
  assert.ok(T.speed > 4, 'the sky runs at ' + T.speed.toFixed(1));
  assert.equal(line(s), 'fight done', 'the last step stays, ticked, while the sun comes up');
  assert.equal(tallies(s), '5 5 5 5', 'and the four full tallies with it');
  const rose = await until(s, () => step(s) === 'thought', 30, 0.1);
  assert.ok(Math.abs(rose - c.rise) < 2, 'dawn came in ' + rose.toFixed(1) + ' s');
  assert.equal(T.phase(), 'dawn');
  assert.equal(st.stepLine, null);
  await until(s, () => st.thought === 'I wasn\'t scared of this before.', 5);
  assert.equal(tallies(s), '5 5 5 5', 'still there under the struck goal');
  // the sun keeps coming up through the thought, so whatever is left dissolves in the light
  await until(s, () => T.t < 0.5 && T.speed === 1, 10, 0.1);
  await outOfChapter(s, 5);
  assert.equal(st.tallies, null);
  assert.equal(T.speed, 1);
  assert.equal(calls(s, 'horde').filter(h => h[1] === null).length, 1, 'called off once');
});

test('the horde comes after 25 s whether the sword is in your hand or not', async () => {
  const s = setup();
  await intoFight(s);
  await run(s, STORY.fightLate - 1);
  assert.equal(calls(s, 'horde').length, 0);
  await run(s, 1.5);
  assert.equal(hordes(s).join(), 'zombie+skeleton+spider+blot');
  assert.equal(tallies(s), '0 0 0 0');
  assert.equal(s.story.debug.facts.swordHeld, false, 'still the pickaxe in your hand');
  assert.equal(s.me.inventory.held(), 'wood_pickaxe');
  // for someone who has never remembered a sword at all, the line asks for it (and still does at 25 s)
  const n = setup();
  await boot(n);
  n.story.debug.goto(4);
  await intoChapter(n);
  await run(n, 0.1);
  assert.equal(line(n), 'sword');
  assert.deepEqual([n.story.state.stepLine.text, n.story.state.stepLine.keys], ['Press E, then click the wooden sword.', ['E']]);
  assert.equal(n.story.state.satchelRing, 'wood_sword');
  await run(n, STORY.fightLate + 1);
  assert.equal(line(n), 'sword pulse');
  assert.equal(hordes(n).join(), 'zombie+skeleton+spider+blot');
  // falling at the very end: the chapter ends when you wake, in the morning
  for (const k of FIGHT.kinds) down(s, k, FIGHT.each);
  await until(s, () => s.game.time.t > 0.94, 30, 0.1);
  s.me.dead = true; s.game.mode = 'dead';
  await run(s, 5);
  assert.equal(step(s), 'play', 'nothing moves while you are gone');
  s.game.mode = 'play';
  await until(s, () => s.game.time.phase() === 'dawn' || s.game.time.t < 0.5, 20, 0.1);
  await run(s, 0.5);
  assert.equal(step(s), 'play', 'the sun is up, but you are still down');
  s.me.dead = false;
  await until(s, () => step(s) === 'thought', 3);
});

// Chapter 3 played for real: your house built on its plan and lit, then on into chapter 4.
async function litHome(s) {
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  s.standAt(...ROOM);
  fillAll(s);
  s.me.unlocked.add('torch');
  assert.equal(put(s, TORCH, 'torch'), true);
  await until(s, () => step(s) === 'thought', 1);
  await outOfChapter(s, 4);
  await intoChapter(s);
  await run(s, 0.1);
}
const AT_HOME = { x: TORCH.x + 0.5, z: TORCH.z + 0.5 };

test('the house you lit is the fight\'s refuge: the horde comes round it, and wandering off paints the way back to it', async () => {
  const s = setup();
  await litHome(s);
  assert.deepEqual(s.story.debug.home, TORCH);
  assert.equal(s.game.sketch, null, 'no outlines in the night');
  take(s, 'wood_sword');
  await run(s, 0.1);
  assert.deepEqual(calls(s, 'horde')[0][1].around, AT_HOME, 'round your house');
  s.standAt(66.5, 62.5);
  await run(s, 1);
  assert.equal(s.story.debug.route, null, 'by your house: no path');
  s.standAt(AT_HOME.x + STORY.houseCall + 6, AT_HOME.z);
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 5);
  assert.equal(s.story.debug.route.key, 'house');
  assert.deepEqual(s.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[TORCH.x, TORCH.y, TORCH.z]]);
  const path = s.story.route;
  assert.ok(path && path.length > 20, 'a walk back');
  const end = path[path.length - 1];
  assert.ok(Math.max(Math.abs(end.x - TORCH.x), Math.abs(end.z - TORCH.z)) <= 2, 'in at the doorway, to the torch: ' + JSON.stringify(end));
  s.standAt(66.5, 62.5);
  await run(s, 0.5);
  assert.equal(s.story.debug.route, null, 'back home: it goes');

  // with no torch of yours (a debug jump), the middle of your house's room is the refuge
  const t = setup();
  await intoFight(t);
  t.standAt(62 + STORY.houseCall + 6, 62);
  await until(t, () => t.story.debug.route && t.story.debug.route.ready, 5);
  assert.deepEqual(t.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[62, G + 1, 62]]);
  t.hold('wood_sword');
  await run(t, 0.1);
  assert.deepEqual(calls(t, 'horde')[0][1].around, { x: 62, z: 62 });
  // and on an island with no plan, the yard
  const u = setup({ plan: false });
  await intoFight(u);
  u.standAt(70.5 + STORY.houseCall + 6, 64.5);
  await until(u, () => u.story.debug.route && u.story.debug.route.ready, 5);
  assert.deepEqual(u.story.debug.route.targets.map(c => [c.x, c.y, c.z]), [[70, G + 1, 64]]);
});

test('your home is saved with the story: a save from the fight resumes round the same house', async () => {
  const s = setup();
  await litHome(s);
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  assert.equal(saved.v, 3, 'the save stays v3');
  assert.deepEqual(saved.track.home, TORCH);
  const t = setup();
  assert.equal(t.story.fromJSON(saved), true);
  assert.deepEqual(t.story.debug.home, TORCH);
  await run(t, 0.1);
  afterTwo(t);
  await intoChapter(t);
  t.hold('wood_sword');
  await run(t, 0.2);
  assert.deepEqual(calls(t, 'horde')[0][1].around, AT_HOME);
  // a damaged home in a save is no home
  const u = setup();
  assert.equal(u.story.fromJSON({ ...saved, track: { ...saved.track, home: { x: 'a', y: 1, z: 2 } } }), true);
  assert.equal(u.story.debug.home, null);
});

test('a save from the middle of the fight resumes chapter 4 with its strokes', async () => {
  const s = setup();
  await intoFight(s);
  s.hold('wood_sword');
  await run(s, 0.1);
  down(s, 'zombie', FIGHT.each); down(s, 'spider', 4);
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  assert.equal(saved.chapter, 4);
  assert.deepEqual(saved.track.tally, { zombie: 5, skeleton: 0, spider: 4, blot: 0 });

  const t = setup();
  assert.equal(t.story.fromJSON(saved), true);
  await run(t, 0.1);
  assert.equal(step(t), 'office', 'at the start of the chapter: its office stretch');
  afterTwo(t);
  await intoChapter(t);
  t.hold('wood_sword');
  await run(t, 0.2);
  assert.equal(tallies(t), '5 0 4 0');
  assert.equal(hordes(t).join(), 'skeleton+spider+blot', 'the zombies are done with');
  // a fresh story reaching chapter 4 starts from nothing, whatever an earlier fight left
  const u = setup();
  await intoFight(u);
  u.hold('wood_sword');
  await run(u, 0.1);
  down(u, 'blot', 3);
  u.story.debug.goal();
  await outOfChapter(u, 5);
  assert.equal(calls(u, 'horde').pop()[1], null, 'the debug hook calls the horde off');
  assert.equal(u.story.state.tallies, null);
  assert.equal(u.game.time.speed, 1);
  assert.deepEqual(u.story.toJSON().track.tally, { zombie: 0, skeleton: 0, spider: 0, blot: 3 }, 'the strokes stay in the save');
});

test('chapter 5, step by step: the red line to the cave, the rubble in the doorway, the old torches, the chest, the diamond', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  await run(s, 0.2);
  const st = s.story.state, facts = () => s.story.debug.facts;
  assert.equal(st.goal, 'Go down into the cave and find something that shines.');
  assert.equal(line(s), 'cave');
  assert.equal(st.stepLine.text, 'Follow the red line to the cave.');
  await until(s, () => s.story.debug.route && s.story.debug.route.ready, 5);
  await run(s, 0.1);
  // the crayon trail along the way, ending in front of the doorway; the way in circled, big (this island
  // has no cave mouth on record: the doorway's own step)
  assert.deepEqual(st.trail.cells, s.story.route.slice(0, st.trail.end + 1), 'the trail is the walk the painted path follows, to the doorway');
  const stop = st.trail.cells[st.trail.end];
  assert.ok(st.trail.end < s.story.route.length - 1 && Math.hypot(stop.x - MINE.entrance.x, stop.z - MINE.entrance.z) <= 3, 'it stops at the doorway: ' + JSON.stringify(stop));
  assert.deepEqual([st.ring && st.ring.kind, st.ring && st.ring.r, st.ring && st.ring.min], ['point', 2.2, 34]);
  assert.deepEqual([st.satchelRing, st.tallies], [null, null]);
  assert.deepEqual([facts().mineStage, facts().rubbleLeft], ['cave', 2]);
  // walking the meadow over the mine is not being at its doorway
  s.standAt(40.5, 82.5, G + 1 + STORY.mineLevel + 2);
  await run(s, 0.1);
  assert.equal(facts().mineStage, 'cave');
  // at the doorway: it has fallen in
  s.standAt(40.5, 81.5);
  await run(s, 0.1);
  assert.equal(line(s), 'rubble');
  assert.match(st.stepLine.text, /blocked: hold your pickaxe, then hold left click on the rubble\.$/);
  assert.deepEqual(ring(s), ['block', 40, G + 1, 84, 0], 'the lower block of rubble');
  assert.equal(st.trail, null, 'at the doorway the trail has done its work');
  // with a block in hand, breaking needs something else: the ring stays on the rubble
  s.hold('cobblestone');
  await run(s, 0.1);
  assert.equal(line(s), 'scroll');
  assert.equal(st.stepLine.instead, 'rubble');
  assert.deepEqual(ring(s), ['block', 40, G + 1, 84, 0]);
  s.hold('wood_pickaxe');
  assert.equal(s.game.authority.breakBlock('local', 40, G + 1, 84), true);
  await run(s, 0.1);
  assert.equal(line(s), 'rubble');
  assert.equal(facts().rubbleLeft, 1);
  assert.deepEqual(ring(s), ['block', 40, G + 2, 84, 0], 'the one that is left');
  // walk off again: the line does not go back to "follow the colour"
  s.standAt(70.5, 64.5);
  await run(s, 0.1);
  assert.equal(line(s), 'rubble');
  s.standAt(40.5, 81.5);
  assert.equal(s.game.authority.breakBlock('local', 40, G + 2, 84), true);
  await run(s, 0.1);
  assert.equal(line(s), 'torches');
  assert.equal(st.stepLine.text, 'Follow the old torches down.');
  assert.equal(st.ring, null);
  // by the chest
  s.standAt(40.5, 87.5);
  await run(s, 0.1);
  assert.equal(line(s), 'chest');
  assert.equal(st.stepLine.text, 'Open the old chest: click it.');
  assert.deepEqual(ring(s), ['block', MINE.chest.x, MINE.chest.y, MINE.chest.z, 0]);
  s.openChest(MINE.chest);
  await run(s, 0.1);
  assert.equal(line(s), 'take');
  assert.equal(st.stepLine.text, 'Take what is inside.');
  assert.equal(st.satchelRing, 'diamond');
  s.closeCard();
  await run(s, 0.1);
  assert.equal(line(s), 'chest', 'shut without it: open it again');
  s.openChest(MINE.chest);
  assert.equal(s.game.authority.chestTake('local', MINE.chest.x, MINE.chest.y, MINE.chest.z, 'diamond'), true);
  s.closeCard();
  await until(s, () => step(s) === 'thought', 1);
  assert.deepEqual([st.stepLine, st.ring, st.satchelRing], [null, null, null]);
  assert.equal(st.thought, '', 'no words in chapter 5');
  assert.equal(calls(s, 'collect').length, 0, 'taken, not handed over');
  // ... and broken afterwards the chest gives nothing more
  assert.equal(s.game.authority.breakBlock('local', MINE.chest.x, MINE.chest.y, MINE.chest.z), true);
  assert.equal(calls(s, 'collect').length, 0);
  await until(s, () => step(s) === 'ending', STORY.wonder + 2);
});

test('the rubble still stands when you reach the chest some other way: the line says break it only until the chest is open', async () => {
  const s = setup();
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  s.standAt(41.5, 88.5);                                 // dug round the doorway
  await run(s, 0.1);
  assert.equal(s.story.debug.facts.mineStage, 'rubble', 'the doorway is still shut');
  assert.equal(line(s), 'rubble');
  s.openChest(MINE.chest);
  await run(s, 0.1);
  assert.equal(line(s), 'take', 'the chest is open: take what is inside');
  assert.equal(s.story.state.satchelRing, 'diamond');
});

test('the island\'s help never breaks the story: no chest card, no horde, no old chest, no rubble', async () => {
  const s = setup({ lanes: false });
  s.game.inventoryScreen = null;
  delete s.game.entities.horde;
  delete s.places.oldChest;
  delete s.places.mine.rubble;
  await boot(s);
  for (let ch = 1; ch <= 5; ch++) {
    s.story.debug.office();
    await until(s, () => step(s) === 'play', 30);
    await run(s, 1);
    assert.equal(s.story.state.chapter, ch);
    assert.ok(s.story.state.stepLine && s.story.state.stepLine.text, 'chapter ' + ch + ' still says what to do');
    if (ch === 3) assert.equal(s.story.debug.facts.torchTaken, true, 'no chest to take the torch from');
    if (ch === 4) { await run(s, STORY.fightLate + 1); assert.deepEqual(s.story.state.tallies.map(t => t.n), [0, 0, 0, 0], 'the tallies are up even with no horde to send'); }
    if (ch === 5) assert.equal(s.story.debug.facts.rubbleLeft, 0);
    s.story.debug.goal();
    await until(s, () => (ch < 5 ? s.story.state.chapter === ch + 1 : s.story.state.done), 40);
  }
  assert.equal(s.story.state.chapter, 6);
  assert.deepEqual([s.story.state.stepLine, s.story.state.ring, s.story.state.satchelRing, s.story.state.tallies], [null, null, null, null]);

  // with no old chest at all the story hands the torch over, so chapter 3 can still end in your house
  const t = setup();
  delete t.places.oldChest;
  await boot(t);
  afterTwo(t);
  t.story.debug.goto(3);
  await intoChapter(t);
  await run(t, 0.5);
  assert.deepEqual(calls(t, 'collect'), [['collect', ['torch'], 'story']]);
  t.standAt(...ROOM);
  fillAll(t);
  await run(t, 0.1);
  assert.equal(line(t), 'place', 'straight from the house to the torch');
  assert.equal(put(t, TORCH, 'torch'), true);
  await until(t, () => step(t) === 'thought', 1);

  // with no plan at all: nothing is sketched, anything goes, and any light of yours ends chapter 3
  const u = setup({ plan: false });
  await boot(u);
  afterTwo(u);
  u.story.debug.goto(3);
  await intoChapter(u);
  await run(u, 0.2);
  assert.equal(u.game.sketch, null);
  assert.equal(line(u), 'chest', 'nothing to build: the old chest');
  u.standAt(OLD.x + 0.5, OLD.z + 2.5);
  assert.equal(u.game.authority.chestTake('local', OLD.x, OLD.y, OLD.z, 'torch'), true);
  assert.equal(put(u, { x: OLD.x, y: G + 1, z: OLD.z + 2 }, 'torch'), true);
  await until(u, () => step(u) === 'thought', 1);
});

test('a story chest nobody filled still gives its thing when it is broken, and a jump out of chapter 3 takes its help away', async () => {
  const s = setup();
  s.world.chests.delete(MINE.chest.x + ',' + MINE.chest.y + ',' + MINE.chest.z);       // the boot never filled it
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(3);
  await intoChapter(s);
  await run(s, 0.1);
  assert.ok(s.story.state.stepLine);
  s.story.debug.goto(5);
  assert.deepEqual([s.story.state.stepLine, s.story.state.ring, s.story.state.satchelRing], [null, null, null]);
  await intoChapter(s);
  s.standAt(40.5, 88.5);
  assert.equal(s.game.authority.breakBlock('local', MINE.chest.x, MINE.chest.y, MINE.chest.z), true);
  assert.deepEqual(calls(s, 'collect'), [['collect', ['diamond'], 'story']]);
  await until(s, () => step(s) === 'thought', 1);
});

// ---------------------------------------------------------------- the crayon trail
// Lane W's walk on the test island: from the yard (70, 64) west along z 64 to x 40, then south down x 40 to
// the doorway (z 84, its rubble) and on to the chest's door (z 89); the cave's mouth is at (40, 70).
function mineWalk(s) {
  const walk = [];
  for (let x = 70; x >= 40; x--) walk.push({ x, y: G + 1, z: 64 });
  for (let z = 65; z <= 89; z++) walk.push({ x: 40, y: G + 1, z });
  s.places.mine.route = walk;
  s.places.mine.mouth = { x: 40, y: G, z: 70 };          // (its y: the ground's top block there)
  return walk;
}
const walkAt = (walk, c) => walk.findIndex(w => w.x === c.x && w.z === c.z);

test('chapter 5: the red line runs along the walk to the doorway, the right cave\'s mouth is circled until you are nearly there', async () => {
  const s = setup();
  const walk = mineWalk(s);
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  await run(s, 0.2);
  const st = s.story.state;
  assert.ok(st.trail, 'drawn from the first second');
  assert.deepEqual(st.trail.cells, s.story.route.slice(0, st.trail.end + 1));
  assert.deepEqual(st.trail.cells[st.trail.end], { x: 40, y: G + 1, z: 83 }, 'it ends in front of the rubble');
  // the mouth's step of the walk, ringed big at about head height over it
  assert.deepEqual(st.ring, { x: 40.5, y: G + 1 + 1.1, z: 70.5, kind: 'point', r: 2.2, min: 34, sight: true });
  // a pit's mouth: the walk goes down into it, the ring stays over the hole at the meadow's height
  s.places.mine.mouth = { x: 40, y: G + 4, z: 70 };
  s.standAt(62.5, 64.5);
  await run(s, 3.5);
  assert.equal(st.ring.y, G + 5 + 1.1);
  s.places.mine.mouth = { x: 40, y: G, z: 70 };
  const id = st.trail.id;
  // walking along it: the same line, the same ring
  s.standAt(55.5, 64.5);
  await run(s, 1);
  assert.equal(st.trail.id, id, 'following it does not redraw it');
  assert.equal(st.ring.kind, 'point');
  // close to the mouth (still on the meadow, six blocks short of it along the walk): the ring moves on to
  // the doorway (the lower block of rubble)
  s.standAt(41.5, 64.5);
  await run(s, 0.5);
  assert.deepEqual(ring(s), ['block', 40, G + 1, 84, 0]);
  s.standAt(40.5, 68.5);
  await run(s, 0.5);
  assert.deepEqual(ring(s), ['block', 40, G + 1, 84, 0]);
  assert.equal(st.trail.id, id);
  // at the doorway the line is gone; the rubble is the step
  s.standAt(40.5, 81.5);
  await run(s, 0.1);
  assert.equal(line(s), 'rubble');
  assert.equal(st.trail, null);
  assert.ok(walk.length > 40);
});

test('stray a few blocks off the red line and it is found again from where you are', async () => {
  const s = setup();
  mineWalk(s);
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  await run(s, 0.2);
  const st = s.story.state, id = st.trail.id;
  s.standAt(60.5, 64.5 - STORY.path.offRoute - 1.5);
  await run(s, 0.6);
  assert.equal(st.trail.id, id, 'a moment off it is nothing');
  await until(s, () => st.trail && st.trail.id !== id, STORY.path.offFor + STORY.path.rerouteEvery + 2);
  const first = st.trail.cells[0];
  assert.ok(Math.hypot(first.x + 0.5 - 60.5, first.z + 0.5 - (64.5 - STORY.path.offRoute - 1.5)) <= 1.5, 'it starts at your feet: ' + JSON.stringify(first));
  assert.deepEqual(st.trail.cells[st.trail.end], { x: 40, y: G + 1, z: 83 }, 'and still ends at the doorway');
});

test('a house built across the old walk: the red line goes round it, out of its doorway, and you come back in facing that doorway', async () => {
  const s = setup();
  const walk = mineWalk(s);
  // your house stands on the walk (z 64): outer x 50..54, z 62..66, its doorway in the south wall
  const o = { x0: 50, z0: 62 };
  for (let y = G + 1; y <= G + 2; y++) for (let z = o.z0; z <= o.z0 + 4; z++) for (let x = o.x0; x <= o.x0 + 4; x++) {
    const edge = x === o.x0 || x === o.x0 + 4 || z === o.z0 || z === o.z0 + 4;
    if (edge && !(x === o.x0 + 2 && z === o.z0 + 4)) s.world.setRaw(x, y, z, ID('oak_planks'));
  }
  for (let z = o.z0; z <= o.z0 + 4; z++) for (let x = o.x0; x <= o.x0 + 4; x++) s.world.setRaw(x, G + 3, z, ID('oak_planks'));
  await boot(s);
  afterTwo(s);
  // you were inside it, by its east wall (the walk runs on through the wall beside you), when you last left
  // the island
  s.story.debug.goto(5);
  await intoChapter(s);
  s.standAt(53.5, 64.5);
  await run(s, 0.1);
  s.story.debug.goto(5);
  await intoChapter(s);
  assert.ok(Math.hypot(s.body.pos.x - 53.5, s.body.pos.z - 64.5) < 0.01, 'back in where you were');
  // facing the doorway (south), not the wall the old walk runs through (west)
  const fx = -Math.sin(s.me.yaw), fz = -Math.cos(s.me.yaw);
  assert.ok(fz > 0.5, 'facing out of the doorway: ' + fx.toFixed(2) + ', ' + fz.toFixed(2));
  await until(s, () => s.story.state.trail, 5);
  const cells = s.story.state.trail.cells;
  for (const c of cells) assert.ok(s.world.get(c.x, c.y, c.z) === 0 || walkAt(walk, c) >= walkAt(walk, { x: 40, z: 84 }), 'never through a wall: ' + JSON.stringify(c));
  assert.ok(cells.some(c => c.x === 52 && c.z === 66), 'out through the doorway');
  assert.ok(cells.every(c => !(c.x >= 50 && c.x <= 54 && c.z === 64 && (c.x === 50 || c.x === 54))), 'not through the east or west wall');
});

test('the red line in chapter 1 leads to the tree while you walk there, and in the night back to your house', async () => {
  const s = setup();
  await boot(s);
  await run(s, 0.1);
  await intoChapter(s);
  await until(s, () => s.story.state.trail, 5);
  const st = s.story.state;
  assert.equal(line(s), 'walk');
  const end = st.trail.cells[st.trail.end];
  assert.ok(Math.max(Math.abs(end.x - 70), Math.abs(end.z - 52)) <= 2, 'to the tree');
  s.standAt(70.5, 54.5);
  await run(s, 0.2);
  assert.equal(line(s), 'trunk');
  assert.equal(st.trail, null, 'at the tree: the ring, not the line');

  // chapter 4: far from your house the way back is drawn; home again, it goes; and never in the office
  const t = setup();
  await litHome(t);
  take(t, 'wood_sword');
  await run(t, 0.1);
  assert.equal(t.story.state.trail, null, 'by your house: no line');
  t.standAt(AT_HOME.x + STORY.houseCall + 6, AT_HOME.z);
  await until(t, () => t.story.state.trail, 5);
  assert.deepEqual(t.story.state.trail.cells, t.story.route);
  t.standAt(PLAN.door.x + 2.5, PLAN.door.z + 0.5);
  await run(t, 0.5);
  assert.equal(t.story.state.trail, null, 'home again');
  t.standAt(AT_HOME.x + STORY.houseCall + 6, AT_HOME.z);
  await until(t, () => t.story.state.trail, 5);
  t.story.debug.goal();
  await run(t, 0.1);
  assert.equal(t.story.state.trail, null, 'the chapter is over: gone');
  await outOfChapter(t, 5);
  assert.equal(t.story.state.trail, null, 'in the office: nothing');
});

test('a walk that could not be found all the way: the red line leaves out the stretch no one can walk', async () => {
  const s = setup();
  mineWalk(s);
  // a wall of stone across the walk the whole height of the island, between x 50 and 52 (no way round
  // within the search: the walk is cut)
  for (let z = 0; z < 128; z++) for (let y = G + 1; y < 48; y++) s.world.setRaw(51, y, z, ID('stone'));
  await boot(s);
  afterTwo(s);
  s.story.debug.goto(5);
  await intoChapter(s);
  s.standAt(60.5, 58.5);                     // off the walk, east of the wall
  await run(s, 0.1);
  s.story.debug.goto(5);
  await intoChapter(s);
  await until(s, () => s.story.state.trail, 30);
  const cells = s.story.state.trail.cells;
  for (const c of cells) assert.ok(s.world.get(c.x, c.y, c.z) === 0 && s.world.get(c.x, c.y + 1, c.z) === 0, 'nothing drawn in the wall: ' + JSON.stringify(c));
  assert.ok(cells.some(c => c.x < 51) && cells.some(c => c.x > 51), 'the line goes on beyond the wall, with the stretch through it left out');
});
