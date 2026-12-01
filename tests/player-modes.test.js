import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, parseLaunch, configFor } from '../src/config.js';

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
