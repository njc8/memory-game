import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, MODES, parseLaunch, configFor, flyRules, isMulti } from '../src/config.js';

test('parseLaunch: story by default, host and join from the URL, unknown modes fall back to story', () => {
  assert.deepEqual(parseLaunch(''), { mode: 'story', room: null, name: null, relay: null });
  assert.deepEqual(parseLaunch('?debug'), { mode: 'story', room: null, name: null, relay: null });
  assert.equal(parseLaunch('?mode=HOST').mode, 'host');
  assert.deepEqual(parseLaunch('?mode=join&room=ABCD&name=%20Sam%20&relay=wss://x.example/relay'),
    { mode: 'join', room: 'ABCD', name: 'Sam', relay: 'wss://x.example/relay' });
  assert.equal(parseLaunch('?mode=creative').mode, 'story');
  assert.equal(parseLaunch('?mode=story&room=ABCD').room, null, 'story mode ignores a room');
  assert.equal(parseLaunch('?mode=join&room=').room, null);
});

test('story rules: survival, night monsters, the story save', () => {
  const c = configFor(parseLaunch('?mode=story'));
  assert.equal(c.creative, null);
  assert.equal(c.mobs.hostileCap, 10);
  assert.equal(c.mobs.passiveCap, 24);
  assert.equal(c.save.key, 'memory-game-save-v4');
  assert.equal(CONFIG.launch.mode, 'story', 'node has no URL, so CONFIG is story');
  assert.equal(CONFIG.creative, null);
});

test('multiplayer rules: creative, no night monsters, a fixed seed, separate saves', () => {
  const host = configFor(parseLaunch('?mode=host'));
  const join = configFor(parseLaunch('?mode=join&room=ABCD&name=Sam'));
  for (const c of [host, join]) {
    assert.ok(c.creative && c.creative.rememberAll && c.creative.pvp);
    assert.equal(c.creative.breakTime, 0.12);
    assert.equal(c.mobs.hostileCap, 0);
    assert.ok(Number.isInteger(c.creative.seed));
  }
  assert.equal(host.creative.seed, join.creative.seed, 'host and client build the same world');
  assert.equal(host.mobs.passiveCap, 24, 'the host keeps its animals');
  assert.equal(join.mobs.passiveCap, 0, 'a client spawns nothing itself');
  assert.equal(host.save.key, 'memory-game-host-v1');
  assert.notEqual(host.save.key, configFor(parseLaunch('')).save.key);
  assert.notEqual(host.creative, join.creative, 'each config gets its own rules object');
});

test('parseLaunch: parkour is its own mode, and only host and join read a room and a relay', () => {
  assert.ok(MODES.includes('parkour'));
  assert.deepEqual(parseLaunch('?mode=parkour'), { mode: 'parkour', room: null, name: null, relay: null });
  assert.deepEqual(parseLaunch('?mode=Parkour&room=ABCD&relay=wss://x.example/relay&name=Ada'),
    { mode: 'parkour', room: null, name: 'Ada', relay: null }, 'a parkour page ignores a room and a relay');
  assert.equal(parseLaunch('?mode=host&room=ABCD').room, 'ABCD');
  assert.equal(parseLaunch('?mode=story&relay=wss://x').relay, null);
  assert.deepEqual(MODES.filter(isMulti), ['host', 'join']);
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
  assert.deepEqual(c.player, configFor(parseLaunch('')).player, 'the same movement as every other mode');
  for (const m of ['', '?mode=host', '?mode=join&room=ABCD&name=Sam']) assert.equal(configFor(parseLaunch(m)).parkour, null);
  assert.equal(configFor(parseLaunch('')).day.start, 0.3, 'story still starts its day as before');
});

test('flyRules: the numbers multiplayer flies with, shared with the parkour wings', () => {
  const host = configFor(parseLaunch('?mode=host'));
  const fly = flyRules();
  for (const k of Object.keys(fly)) assert.equal(host.creative[k], fly[k], k);
  assert.equal(fly.fly, 10.9);
  assert.notEqual(flyRules(), flyRules(), 'a new object each time');
});
