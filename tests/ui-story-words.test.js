// Lane J: the story UI's words, the mode URLs and the input rules (pure). Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEM_IDS, WORK, workSubject, pinnedLine, inboxLabel, clockText, endingLines,
  cleanRoom, cleanName, cleanEntityName, modeHref, readLaunch, nameHeading,
} from '../src/ui/story-words.js';

const EM_DASH = '\u2014';

test('the play list ids match the story engine contract, in display order', () => {
  assert.deepEqual(ITEM_IDS, ['punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
    'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing']);
});

test('the work list cycles its subjects and pins one line per phase', () => {
  assert.equal(workSubject(0), WORK[0]);
  assert.equal(workSubject(WORK.length + 2), WORK[2]);
  assert.equal(workSubject(-1), WORK[WORK.length - 1]);
  assert.equal(new Set(WORK).size, WORK.length, 'no repeated subjects');
  assert.equal(pinnedLine('prologue'), 'Process the papers on your desk');
  assert.equal(pinnedLine('outside'), '');
  assert.equal(pinnedLine('balanced'), 'Finish the last papers on your desk');
  assert.equal(pinnedLine('done'), 'All caught up');
  assert.equal(inboxLabel(12), 'Inbox (12)');
  assert.equal(inboxLabel(-3), 'Inbox (0)');
});

test('inbox stamps follow the day: sunrise 6:00, noon, sunset 18:00, midnight', () => {
  assert.equal(clockText(0), '6:00');
  assert.equal(clockText(1 / 3), '12:00');
  assert.equal(clockText(2 / 3), '18:00');
  assert.equal(clockText(5 / 6), '0:00');
  assert.equal(clockText(0.33), '11:56');
});

test('the ending card names the day', () => {
  assert.deepEqual(endingLines(3), ['Day 3.', 'Done for today.']);
  assert.deepEqual(endingLines(0), ['Day 1.', 'Done for today.']);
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
  const all = [...WORK, pinnedLine('prologue'), pinnedLine('balanced'), pinnedLine('done'), ...endingLines(2), nameHeading('sheep'), nameHeading('x')];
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
