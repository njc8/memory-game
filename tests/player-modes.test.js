import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, MODES, OLD_MODES, parseLaunch, configFor, flyRules, isMulti } from '../src/config.js';
import { LEVELS } from '../src/parkour/levels.js';

test('parseLaunch: story by default, multiplayer and parkour from the URL, unknown modes fall back to story', () => {
  assert.deepEqual(parseLaunch(''), { mode: 'story', name: null, relay: null, level: null });
  assert.deepEqual(parseLaunch('?debug'), { mode: 'story', name: null, relay: null, level: null });
  assert.deepEqual(MODES, ['story', 'multiplayer', 'parkour']);
  assert.deepEqual(parseLaunch('?mode=Multiplayer&name=%20Sam%20&relay=wss://x.example/relay'),
    { mode: 'multiplayer', name: 'Sam', relay: 'wss://x.example/relay', level: null });
  assert.equal(parseLaunch('?mode=creative').mode, 'story');
  assert.equal(parseLaunch('?mode=story&relay=wss://x').relay, null, 'story never reaches the server');
  assert.deepEqual(MODES.filter(isMulti), ['multiplayer']);
});

test('parseLaunch: old links to host or join a room open the shared world, keeping the name', () => {
  assert.deepEqual(parseLaunch('?mode=host'), { mode: 'multiplayer', name: null, relay: null, level: null });
  assert.deepEqual(parseLaunch('?mode=HOST&name=Ada'), { mode: 'multiplayer', name: 'Ada', relay: null, level: null });
  assert.deepEqual(parseLaunch('?mode=join&room=ABCD&name=Sam&relay=loopback'), { mode: 'multiplayer', name: 'Sam', relay: 'loopback', level: null });
  assert.deepEqual(OLD_MODES, { host: 'multiplayer', join: 'multiplayer' });
});

test('story rules: survival, night monsters, the story save', () => {
  const c = configFor(parseLaunch('?mode=story'));
  assert.equal(c.creative, null);
  assert.equal(c.mobs.hostileCap, 10);
  assert.equal(c.mobs.passiveCap, 24);
  assert.equal(c.save.key, 'memory-game-save-v4');
  assert.equal(c.server, false);
  assert.equal(CONFIG.launch.mode, 'story', 'node has no URL, so CONFIG is story');
  assert.equal(CONFIG.creative, null);
});

test('multiplayer rules: creative, no night monsters, no fighting unless the server says so, a fixed seed, and only the server saves', () => {
  const page = configFor(parseLaunch('?mode=multiplayer&name=Sam'));
  const server = configFor(parseLaunch('?mode=multiplayer'), { server: true });
  for (const c of [page, server]) {
    assert.ok(c.creative && c.creative.rememberAll);
    assert.equal(c.creative.pvp, false, 'strangers share the world');
    assert.equal(c.creative.breakTime, 0.12);
    assert.equal(c.mobs.hostileCap, 0);
    assert.ok(Number.isInteger(c.creative.seed));
  }
  assert.equal(page.creative.seed, server.creative.seed, 'a page builds the server\'s world before connecting');
  assert.equal(server.server, true);
  assert.equal(page.server, false);
  assert.equal(server.mobs.passiveCap, 24, 'the server keeps the animals');
  assert.equal(page.mobs.passiveCap, 0, 'a page spawns nothing itself');
  assert.equal(server.save.key, 'memory-game-world-v1');
  assert.equal(page.save.key, null, 'a page never saves the shared world');
  assert.notEqual(server.creative, page.creative, 'each config gets its own rules object');
});

test('parseLaunch: parkour is its own mode and reads a relay (for its ghosts) and a level, never a room', () => {
  assert.ok(MODES.includes('parkour'));
  assert.deepEqual(parseLaunch('?mode=parkour'), { mode: 'parkour', name: null, relay: null, level: 'island' });
  assert.deepEqual(parseLaunch('?mode=Parkour&room=ABCD&relay=wss://x.example/relay&name=Ada&level=Peak'),
    { mode: 'parkour', name: 'Ada', relay: 'wss://x.example/relay', level: 'peak' });
  assert.equal(parseLaunch('?mode=parkour&level=nowhere').level, 'island', 'an unknown level is the default one');
  assert.equal(parseLaunch('?mode=parkour&level=').level, 'island');
  assert.equal(parseLaunch('?mode=story&level=peak').level, null, 'a level means something only to parkour');
  assert.equal(parseLaunch('?mode=multiplayer&level=peak').level, null);
});

test('parkour rules per level: its course, its own best-time key and its own ghost room', () => {
  const seen = new Set();
  for (const lv of LEVELS) {
    const c = configFor(parseLaunch('?mode=parkour&level=' + lv.key));
    assert.equal(c.parkour.level, lv.key);
    assert.equal(c.parkour.bestKey, lv.bestKey);
    assert.equal(c.parkour.room, lv.room);
    assert.ok(/^[A-Z0-9_-]{1,24}$/.test(lv.room), 'a peer room name: ' + lv.room);
    for (const k of [lv.bestKey, lv.room]) { assert.ok(!seen.has(k), 'each level keeps its own ' + k); seen.add(k); }
  }
  const island = configFor(parseLaunch('?mode=parkour')).parkour;
  assert.deepEqual([island.level, island.bestKey, island.room], ['island', 'memory-game-parkour-v1', 'PARKOUR'],
    'the island keeps the best and the room it had before there were levels');
});

test('parkour rules: no multiplayer, no monsters or herds, no world save, a fixed afternoon, its own best-time key', () => {
  const c = configFor(parseLaunch('?mode=parkour'));
  assert.equal(c.creative, null, 'no flying until the prize');
  assert.ok(c.parkour && Number.isInteger(c.parkour.seed));
  assert.equal(c.parkour.bestKey, 'memory-game-parkour-v1');
  assert.equal(c.mobs.hostileCap, 0);
  assert.equal(c.mobs.passiveCap, 0, 'only the sheep laid down at the start');
  assert.equal(c.save.key, null, 'parkour keeps no world');
  assert.equal(c.day.start, c.parkour.time);
  assert.ok(c.parkour.time > 0.4 && c.parkour.time < 0.55, 'a warm afternoon');
  assert.ok(Math.abs(configFor(parseLaunch('?mode=parkour&level=fair')).parkour.time - 0.665) < 1e-9, 'the fair is at dusk');
  assert.equal(configFor(parseLaunch('?mode=parkour&level=fair')).day.start, 0.665);
  assert.deepEqual(c.player, configFor(parseLaunch('')).player, 'the same movement as every other mode');
  for (const m of ['', '?mode=multiplayer', '?mode=join&room=ABCD&name=Sam']) assert.equal(configFor(parseLaunch(m)).parkour, null);
  assert.equal(configFor(parseLaunch('')).day.start, 0.3, 'story still starts its day as before');
});

test('flyRules: the numbers multiplayer flies with, shared with the parkour wings', () => {
  const host = configFor(parseLaunch('?mode=multiplayer'));
  const fly = flyRules();
  for (const k of Object.keys(fly)) assert.equal(host.creative[k], fly[k], k);
  assert.equal(fly.fly, 10.9);
  assert.notEqual(flyRules(), flyRules(), 'a new object each time');
});
