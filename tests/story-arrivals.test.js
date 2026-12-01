// The five arrivals by themselves (src/story/arrivals.js): each one played against a recording context, so
// the choreography can be read as a list of calls. The director around them (the clock, the guards, the
// stretches, Play) is tests/story-engine.test.js's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVALS } from '../src/story/arrivals.js';
import { CHAPTERS, STORY } from '../src/story/chapters.js';

const SEAT = { x: 6, y: 2, z: 6, yaw: 0, pitch: -0.1 };
const LANES = {
  desktop: ['showGameWindow', 'hideGameWindow', 'dot', 'blackout', 'showBreak', 'hideBreak', 'nextTask', 'finishTask', 'setStage'],
  cinema: ['look', 'lookAt', 'seat'],
  props: ['blindsGlow', 'cupFlower', 'drips', 'lamp', 'dawn', 'lightsOut', 'lightsOn', 'blackout', 'monitors'],
  haunt: ['bleed', 'pathTo', 'clearPath', 'live', 'leaves', 'pages', 'grass', 'sheep', 'fireflies', 'wallGlow', 'sunlight', 'rush', 'setStage'],
  walker: ['sitDown', 'standUp', 'lock'],
  audio: ['play'],
  ui: ['say', 'showOpening'],
  office: ['setStage'],
  errand: ['use', 'reset'],
};

// A context like the director's, with nothing behind it: waits and tweens pass at once (their seconds are
// added up), lane calls are recorded as ['lane.method', ...args] and resolve at once. `without` names lanes
// that are not there at all.
function context({ without = [], feet = null } = {}) {
  const log = [], held = new Map(), near = [], heard = new Map();
  let waited = 0;
  // a bus like the game's: on() returns the way to stop listening
  const bus = {
    on(name, fn) { if (!heard.has(name)) heard.set(name, new Set()); heard.get(name).add(fn); return () => heard.get(name).delete(fn); },
    emit(name, e) { for (const fn of [...(heard.get(name) || [])]) fn(e); },
    listeners: name => (heard.get(name) ? heard.get(name).size : 0),
  };
  const rec = (...a) => { log.push(a); };
  const lanes = {};
  for (const [name, methods] of Object.entries(LANES)) {
    if (without.includes(name)) { lanes[name] = null; continue; }
    const o = name === 'office' ? { seat: { ...SEAT }, blinds: { x: 6, y: 3, z: 10 } } : {};
    for (const m of methods) o[m] = (...a) => { rec(name + '.' + m, ...a); return Promise.resolve(); };
    lanes[name] = o;
  }
  const get = name => () => lanes[name];
  const c = {
    STORY, state: { chapter: 1, step: 'window' }, bus,
    cue: async (g, name, args = []) => { const o = g(); if (!o || typeof o[name] !== 'function') return false; await o[name](...args); return true; },
    poke: (g, name, ...args) => { const o = g(); return o && typeof o[name] === 'function' ? o[name](...args) : undefined; },
    wait: async (seconds, pred) => { waited += pred && pred() ? 0 : seconds; },
    tween: async (fn, from, to, seconds) => { fn(from); fn(to); },
    hold: (key, undo) => { held.set(key, undo); },
    release: key => { held.delete(key); },
    putAway: key => { const u = held.get(key); if (u) { held.delete(key); u(); } },
    office: get('office'), desktop: get('desktop'), cinema: get('cinema'), props: get('props'),
    haunt: get('haunt'), walker: get('walker'), audio: get('audio'), ui: get('ui'), errand: get('errand'),
    standing: () => !!feet, feet: () => feet,
    followPath: seconds => rec('followPath', seconds),
    whenNearChair: (r, fn) => { rec('whenNearChair', r); near.push(fn); },
  };
  return {
    c, log, held, lanes, bus,
    get waited() { return waited; },
    names: () => log.map(a => a[0]),
    of: name => log.filter(a => a[0] === name),
    comeNear: () => { for (const fn of near.splice(0)) fn(); },
    play: n => ARRIVALS[n](c, CHAPTERS[n].window),
  };
}
const before = (k, a, b) => {
  const n = k.names(), i = n.indexOf(a), j = n.indexOf(b);
  assert.ok(i >= 0 && j > i, a + ' before ' + b + ': ' + n.join(' '));
};

test('there is an arrival for each chapter, and each opens the window lane D calls by its name', async () => {
  assert.equal(ARRIVALS.length, 6);
  assert.equal(ARRIVALS[0], null);
  for (let n = 1; n <= 5; n++) {
    const k = context();
    await k.play(n);
    assert.deepEqual(k.of('desktop.showGameWindow'), [['desktop.showGameWindow', CHAPTERS[n].window]], 'arrival ' + n);
  }
});

test('arrival 1, the first colour: hush, the lights, a dot on every monitor, the bloom, the bleed, the path, the leaves', async () => {
  const k = context({ feet: { x: 1.5, y: 1, z: 15.5 } });
  k.c.hold('break', () => k.log.push(['the break is put away']));
  await k.play(1);
  const A = STORY.first;
  assert.deepEqual(k.log, [
    ['audio.play', 'office:hush', { seconds: A.hush }],
    ['props.lightsOut', 4],
    ['props.monitors', 'dot'],
    ['the break is put away'],                             // with the screen it was on
    ['desktop.dot', true],
    ['props.monitors', 'off', { seconds: 2.5, order: 'far' }],
    ['haunt.live', true],
    ['desktop.showGameWindow', 'first'],
    ['haunt.bleed', 3],
    ['followPath', 3],
    ['whenNearChair', 4],
  ]);
  // stillness first: nothing but the hush for a moment, and the whole thing is over in about a quarter of a minute
  const total = k.waited + A.lightsOut + A.othersOff;
  assert.ok(A.still >= 1, 'a full second of real silence');
  assert.ok(total > 12 && total < 22, 'arrival 1 takes ' + total.toFixed(1) + ' s before Play');
  // what it leaves up, for the director to put away: the live island; the dot has become the window
  assert.deepEqual([...k.held.keys()], ['live']);
  // leaves only once you are close; and they are put away with the scene
  assert.equal(k.of('haunt.leaves').length, 0);
  k.comeNear();
  assert.deepEqual(k.of('haunt.leaves'), [['haunt.leaves', 1]]);
  k.c.putAway('leaves');
  assert.deepEqual(k.of('haunt.leaves').pop(), ['haunt.leaves', 0]);
  k.c.putAway('live');
  assert.deepEqual(k.of('haunt.live').pop(), ['haunt.live', false]);
});

test('arrival 1 cut off while the dot is up: the dot is put away', async () => {
  const k = context();
  let stop = null;
  const waits = [];
  k.c.wait = seconds => { waits.push(seconds); return waits.length === 2 ? new Promise((_, reject) => { stop = reject; }) : Promise.resolve(); };
  const playing = k.play(1).catch(e => e);
  await new Promise(r => setImmediate(r));
  assert.deepEqual(k.of('desktop.dot'), [['desktop.dot', true]]);
  assert.ok(k.held.has('dot'));
  stop('cancelled');
  assert.equal(await playing, 'cancelled');
  k.c.putAway('dot');
  assert.deepEqual(k.of('desktop.dot').pop(), ['desktop.dot', false]);
  assert.equal(k.of('desktop.showGameWindow').length, 0);
});

test('arrival 2, the printer: the errand ends, the pages blow in a wind with no source, the blinds blaze, the last page opens the window', async () => {
  const k = context({ feet: { x: 16.5, y: 1, z: 15.5 } });
  await k.play(2);
  const A = STORY.printer;
  assert.deepEqual(k.log, [
    ['desktop.finishTask', 'print'],
    ['errand.reset'],                                      // no job, no page in your hand, no light: the room takes over
    ['haunt.live', true],
    ['audio.play', 'office:wind', { seconds: 8 }],
    ['haunt.pages', 8],
    ['audio.play', 'story:birds'],
    ['props.blindsGlow', 0],
    ['props.blindsGlow', 1],
    ['desktop.showGameWindow', 'pages'],
  ]);
  assert.ok(A.glowAfter < A.pages, 'the gold comes while the pages fly');
  assert.ok(!k.names().some(n => n.startsWith('cinema.')), 'no scripted look');
  assert.deepEqual([...k.held.keys()], ['live']);
});

test('arrival 2 waits for the last page before the window, however long the pages take', async () => {
  const k = context();
  let land = null;
  k.lanes.haunt.pages = sec => { k.log.push(['haunt.pages', sec]); return new Promise(r => { land = r; }); };
  const playing = k.play(2);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(k.of('desktop.showGameWindow').length, 0, 'not while the pages are still flying');
  assert.equal(k.of('props.blindsGlow').length, 2);
  land();
  await playing;
  before(k, 'haunt.pages', 'desktop.showGameWindow');
});

test('arrival 3, the sheep: the cells, the sheep setting out unseen, a bleat under the desk, grass, a flower in the cup', async () => {
  const k = context();
  await k.play(3);
  assert.deepEqual(k.log, [
    ['haunt.live', true],
    ['desktop.showGameWindow', 'spreadsheet'],
    ['haunt.sheep', 'walk'],                                                          // a long way to come
    ['audio.play', 'mob:sheep', { x: SEAT.x, y: SEAT.y + 0.3, z: SEAT.z - 0.7 }],     // under the desk, in front of the chair
    ['haunt.grass', 5],
    ['props.cupFlower', true],
  ]);
  const A = STORY.sheep;
  assert.ok(Math.abs(k.waited - (A.walkAfter + A.bleatAfter + A.grassAfter + A.flowerAfter)) < 1e-9);
  assert.ok(A.walkAfter < 1, 'the sheep sets out with the first cells');
  assert.ok(k.waited < 6, 'the room\'s part is done well before the window has grown');
});

test('arrival 3 is over when the window is open: a click on Play never waits for a sheep', async () => {
  // a sheep that never arrives does not hold it up
  const a = context();
  a.lanes.haunt.sheep = action => { a.log.push(['haunt.sheep', action]); return new Promise(() => {}); };
  await a.play(3);
  assert.deepEqual(a.of('haunt.sheep'), [['haunt.sheep', 'walk']]);
  // the window does
  const b = context();
  let open = null, over = false;
  b.lanes.desktop.showGameWindow = v => { b.log.push(['desktop.showGameWindow', v]); return new Promise(r => { open = r; }); };
  const playing = b.play(3).then(() => { over = true; });
  for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r));
  assert.equal(over, false, 'still waiting for the window');
  assert.equal(b.of('props.cupFlower').length, 1, 'with everything else already done');
  open();
  await playing;
});

test('arrival 4, the dark: the bar under zero, two seconds of black, then fireflies, the glowing wall and the drips', async () => {
  const k = context();
  const waits = [];
  const wait = k.c.wait;
  k.c.wait = async seconds => { waits.push([seconds, k.log.length]); return wait(seconds); };
  await k.play(4);
  assert.deepEqual(k.log, [
    ['haunt.live', true],
    ['desktop.showGameWindow', 'drips'],          // lane D: the Sync bar runs backwards, and keeps going
    ['props.blackout', true],
    ['desktop.blackout', true],
    ['office.setStage', 4, { instant: true }],    // under the black: the strip lights are gone for good
    ['props.blackout', false],
    ['desktop.blackout', false],
    ['haunt.fireflies', 1], ['haunt.wallGlow', 1],
    ['props.drips', 0], ['props.drips', 1],
  ]);
  assert.equal(k.bus.listeners('desktop:sync'), 0, 'it stops listening for the bar');
  // exactly two seconds between the black falling and lifting
  const black = waits.find(([, at]) => at === k.names().indexOf('desktop.blackout') + 1);
  assert.deepEqual(black && black[0], 2);
  assert.equal(STORY.dark.black, 2);
  assert.ok(!k.held.has('dark'), 'the black is put away by the arrival itself');
});

test('arrival 4 goes black a moment after the bar passes zero, or after a while if nobody says it has', async () => {
  // lane D says so: the wait for the bar ends there, then a second below zero
  const a = context();
  const waits = [];
  let said = null;
  a.c.wait = (seconds, pred) => {
    waits.push(seconds);
    if (pred && !said) return new Promise(resolve => { said = () => resolve(); });
    return Promise.resolve();
  };
  const playing = a.play(4);
  for (let i = 0; i < 3; i++) await new Promise(r => setImmediate(r));
  assert.equal(a.of('props.blackout').length, 0, 'not while the bar is still above zero');
  a.bus.emit('desktop:sync', { below: true });
  said();
  await playing;
  assert.deepEqual(waits.slice(0, 3), [STORY.dark.below, STORY.dark.under, STORY.dark.black]);
  // nobody says so (no lane D): black after the longest wait, with no extra beat
  const b = context({ without: ['desktop'] });
  const w2 = [];
  b.c.wait = async seconds => { w2.push(seconds); };
  await b.play(4);
  assert.deepEqual(w2, [STORY.dark.below, STORY.dark.black]);
  assert.deepEqual(b.of('props.blackout'), [['props.blackout', true], ['props.blackout', false]]);
});

test('arrival 4 cut off in the dark: the lights and the screen come back', async () => {
  const k = context();
  let stop = null, n = 0;
  k.c.wait = () => (++n === 2 ? new Promise((_, reject) => { stop = reject; }) : Promise.resolve());
  const playing = k.play(4).catch(e => e);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(k.log.slice(-2), [['props.blackout', true], ['desktop.blackout', true]]);
  stop('cancelled');
  await playing;
  k.c.putAway('dark');
  assert.deepEqual(k.log.slice(-2), [['props.blackout', false], ['desktop.blackout', false]]);
  assert.equal(k.of('office.setStage').length, 0, 'the room keeps the stage it had');
});

test('arrival 5, the morning: sunlight with the dawn, birds, the sheep asleep, the island on every monitor, the window', async () => {
  const k = context();
  await k.play(5);
  assert.deepEqual(k.log, [
    ['haunt.live', true],                                  // the other monitors show lane H's live island
    ['audio.play', 'story:birds'],
    ['haunt.sheep', 'sleep'],
    ['props.dawn', 0], ['haunt.sunlight', 0], ['props.dawn', 1], ['haunt.sunlight', 1],   // rising together
    ['props.monitors', 'island', { seconds: 3 }],
    ['desktop.showGameWindow', 'final'],
  ]);
  const A = STORY.morning;
  assert.ok(A.monitorsAfter < A.rise, 'the screens start to turn while the light is still coming');
  assert.ok(A.windowAfter < A.monitors, 'and the window starts on yours while the last of them turn');
  assert.ok(Math.abs(k.waited - (A.monitorsAfter + A.windowAfter)) < 1e-9 && k.waited < 3, 'a short arrival: the morning is 15 s all told');
});

test('arrival 5 is over only when the light is up, the screens have turned and the window is open', async () => {
  for (const slow of ['props.monitors', 'desktop.showGameWindow']) {
    const k = context();
    let arrive = null, over = false;
    const [lane, method] = slow.split('.');
    k.lanes[lane][method] = (...a) => { k.log.push([slow, ...a]); return new Promise(r => { arrive = r; }); };
    const playing = k.play(5).then(() => { over = true; });
    for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r));
    assert.equal(over, false, 'still waiting for ' + slow);
    assert.equal(k.of('desktop.showGameWindow').length, 1, 'the window was asked for without waiting for the screens');
    arrive();
    await playing;
  }
});

test('every arrival plays with no haunt, no walker, no room, or nothing at all', async () => {
  for (let n = 1; n <= 5; n++) {
    for (const without of [['haunt'], ['walker'], ['props', 'office'], ['audio', 'ui'], ['errand'], Object.keys(LANES)]) {
      const k = context({ without });
      await k.play(n);
      if (!without.includes('desktop')) assert.equal(k.of('desktop.showGameWindow').length, 1, 'arrival ' + n + ' without ' + without);
      else assert.equal(k.log.filter(a => /\./.test(a[0])).length, 0);
    }
  }
});
