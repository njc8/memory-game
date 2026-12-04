// The story pages' words, the mode URLs and the input rules (pure). Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEM_IDS, BOOK_TITLE, cleanRoom, cleanName, cleanEntityName, modeHref, readLaunch, nameHeading,
} from '../src/ui/story-words.js';
import { ITEM_IDS as ENGINE_IDS } from '../src/story/triggers.js';

const EM_DASH = '\u2014';

test('the notebook ids match the story engine, in display order, under one title', () => {
  assert.deepEqual(ITEM_IDS, ['punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
    'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing']);
  assert.deepEqual(ITEM_IDS, ENGINE_IDS);
  assert.equal(BOOK_TITLE, 'Things to do');
});

test('room codes and names are cleaned before they reach a URL', () => {
  assert.equal(cleanRoom(' ab-cd 12 '), 'ABCD12');
  assert.equal(cleanRoom('abcdefghijk'), 'ABCDEFGH');
  assert.equal(cleanRoom(null), '');
  assert.equal(cleanName('  Sam \n  the\tgreat  '), 'Sam the great');
  assert.equal(cleanName('x'.repeat(40)).length, 16);
  assert.equal(cleanEntityName('  Dolly  '), 'Dolly');
  assert.equal(cleanEntityName('a'.repeat(30)).length, 20);
});

test('mode URLs match docs/PHASE2.md and keep relay and debug', () => {
  const base = 'http://127.0.0.1:8202/';
  assert.equal(modeHref(base, { mode: 'story' }), base + '?mode=story');
  assert.equal(modeHref(base + '?debug', { mode: 'parkour', level: 'Peak' }), base + '?mode=parkour&level=peak&debug');
  assert.equal(modeHref(base + '?mode=parkour&level=peak', { mode: 'parkour' }), base + '?mode=parkour', 'no level: the default one');
  assert.equal(modeHref(base, { mode: 'story', level: 'peak' }), base + '?mode=story', 'a level only for parkour');
  assert.equal(modeHref(base + '?mode=story', { mode: 'host' }), base + '?mode=host');
  assert.equal(modeHref(base, { mode: 'join', room: 'abcd', name: 'Sam' }), base + '?mode=join&room=ABCD&name=Sam');
  assert.equal(modeHref(base + '?debug&relay=wss%3A%2F%2Fr.example%2Frelay', { mode: 'join', room: 'QZ7P', name: 'Ana Li' }),
    base + '?mode=join&room=QZ7P&name=Ana%20Li&relay=wss%3A%2F%2Fr.example%2Frelay&debug');
  assert.equal(modeHref(base + 'index.html?mode=join&room=OLD&name=Old', { mode: 'story' }), base + 'index.html?mode=story');
});

test('a shared link prefills the join form', () => {
  assert.deepEqual(readLaunch('?mode=join&room=abcd'), { mode: 'join', room: 'ABCD', name: '' });
  assert.deepEqual(readLaunch(''), { mode: 'story', room: '', name: '' });
  assert.deepEqual(readLaunch('?mode=weird'), { mode: 'story', room: '', name: '' });
});

test('the name editor speaks to the creature', () => {
  assert.equal(nameHeading('sheep'), 'Name this sheep');
  assert.equal(nameHeading('zombie'), 'Give it a name');
});

test('no em dash anywhere the player reads', () => {
  const all = [BOOK_TITLE, nameHeading('sheep'), nameHeading('x')];
  for (const s of all) assert.ok(!s.includes(EM_DASH), s);
});

test('the host tells friends where to open the game', async () => {
  const { shareAddress } = await import('../src/ui/story-words.js');
  const lan = ['http://192.168.1.20:8080/', 'http://10.0.0.5:8080/'];
  assert.equal(shareAddress({ hostname: 'localhost', host: 'localhost:8080', pathname: '/' }, lan), '192.168.1.20:8080', 'localhost means nothing to anyone else');
  assert.equal(shareAddress({ hostname: '127.0.0.1', host: '127.0.0.1:8080', pathname: '/index.html' }, lan), '192.168.1.20:8080');
  assert.equal(shareAddress({ hostname: 'localhost', host: 'localhost:8080', pathname: '/' }, []), '', 'no network: say nothing');
  assert.equal(shareAddress({ hostname: '192.168.1.20', host: '192.168.1.20:8080', pathname: '/' }, []), '192.168.1.20:8080');
  assert.equal(shareAddress({ hostname: 'someone.github.io', host: 'someone.github.io', pathname: '/memory-game/' }), 'someone.github.io/memory-game/');
});
