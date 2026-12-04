// The parkour leaderboard: its rules (src/parkour/board-model.js), the server's boards over real HTTP
// (server/board.js through relay/server.js), and a page's client (src/parkour/board.js) against that server,
// including a server that wakes without its board and the pages that give it back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, boardName, sameName, checkEntry, addEntry, rankOf, restoreFrom } from '../src/parkour/board-model.js';
import { createBoard, BOARD_PATH } from '../server/board.js';
import { createRelay } from '../relay/server.js';
import { createBoardClient, boardUrl, SEEN_KEY, PENDING_KEY } from '../src/parkour/board.js';
import { LEVELS, levelOf } from '../src/parkour/levels.js';

const ISLAND = levelOf('island');
const T = s => ISLAND.floor + s;          // a plausible time on the island
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, map: m }; };

// ------------------------------------------------------------------------------------------- the rules
test('names: one line, no invisible characters, at most 16, and capitals do not make a new climber', () => {
  assert.equal(boardName('  Sam   the\tClimber  '), 'Sam the Climber');
  assert.equal(boardName('A' + String.fromCharCode(0x200b) + 'da' + String.fromCharCode(0x202e)), 'A da');
  assert.equal(boardName('x'.repeat(40)).length, 16);
  assert.equal(boardName(null), '');
  assert.ok(sameName('sam', ' SAM '));
  assert.ok(!sameName('Sam', 'Sammy'));
});

test('checkEntry: a known level, a name, and a time between the level\'s floor and an hour', () => {
  assert.deepEqual(checkEntry({ name: 'Sam', time: T(10) }, 'nowhere'), { ok: false, error: 'bad-level' });
  assert.deepEqual(checkEntry({ name: '   ', time: T(10) }, 'island'), { ok: false, error: 'bad-name' });
  for (const t of [NaN, -1, 0, 'fast', null]) assert.equal(checkEntry({ name: 'Sam', time: t }, 'island').error, 'bad-time', String(t));
  assert.equal(checkEntry({ name: 'Sam', time: ISLAND.floor - 0.01 }, 'island').error, 'too-fast');
  assert.equal(checkEntry({ name: 'Sam', time: BOARD.slowest + 1 }, 'island').error, 'too-slow');
  const ok = checkEntry({ name: ' Sam ', time: T(12.3456), at: 5 }, 'island');
  assert.deepEqual(ok, { ok: true, entry: { name: 'Sam', time: Math.round(T(12.3456) * 100) / 100, at: 5 } });
});

test('addEntry: each name keeps its best, fastest first, earlier first on a tie, and the board has a size', () => {
  let list = [];
  const add = (name, time, at) => { const r = addEntry(list, { name, time, at }); list = r.list; return r; };
  assert.equal(add('Sam', 70, 1).kept, true);
  assert.equal(add('Ada', 60, 2).you.rank, 1);
  let r = add('sam', 80, 3);
  assert.equal(r.kept, false, 'slower: Sam keeps 70');
  assert.deepEqual(r.you, { rank: 2, name: 'Sam', time: 70, at: 1 });
  r = add('SAM', 50, 4);
  assert.equal(r.kept, true);
  assert.deepEqual(list.map(e => e.name), ['SAM', 'Ada'], 'one row per climber, the faster time and its spelling');
  add('Bo', 60, 1);
  assert.deepEqual(list.map(e => e.name), ['SAM', 'Bo', 'Ada'], 'Bo set 60 before Ada did');
  assert.deepEqual(rankOf(list, 'ada'), { rank: 3, name: 'Ada', time: 60, at: 2 });
  assert.equal(rankOf(list, 'Nobody'), null);
  let small = [];
  for (let i = 0; i < 5; i++) small = addEntry(small, { name: 'P' + i, time: 100 - i, at: i }, 3).list;
  assert.deepEqual(small.map(e => e.time), [96, 97, 98]);
  const late = addEntry(small, { name: 'Late', time: 99, at: 9 }, 3);
  assert.equal(late.kept, false, 'too slow for a full board');
  assert.equal(late.you, null);
});

test('restoreFrom: only what the fresh board lacks or has slower, and only times that would show', () => {
  const seen = [{ name: 'Ada', time: 40, at: 1 }, { name: 'Bo', time: 50, at: 2 }, { name: 'Cy', time: 60, at: 3 }];
  assert.deepEqual(restoreFrom(seen, [], { count: 0 }), seen, 'a board that woke empty gets everything back');
  assert.deepEqual(restoreFrom(seen, [{ name: 'ada', time: 40, at: 1 }], { count: 1 }).map(e => e.name), ['Bo', 'Cy']);
  assert.deepEqual(restoreFrom(seen, [{ name: 'Bo', time: 55, at: 9 }], { count: 1 }).map(e => e.name), ['Ada', 'Bo', 'Cy'], 'Bo was faster');
  const full = Array.from({ length: 3 }, (_, i) => ({ name: 'X' + i, time: 45 + i, at: 0 }));
  assert.deepEqual(restoreFrom(seen, full, { shown: 3, count: 50 }).map(e => e.name), ['Ada'], 'a full board: only what beats its last shown row');
  assert.deepEqual(restoreFrom([{ name: 'Fast', time: 1, at: 0 }], [], { level: 'island' }), [], 'never under the floor');
  assert.deepEqual(restoreFrom(null, []), []);
});

// ------------------------------------------------------------------------------------------- the server's board
test('createBoard: submit, view, summary, and the file it keeps (junk in it is left out)', () => {
  const storage = memory();
  let t = 1000;
  const b = createBoard({ storage, now: () => t, log: null, saveDelay: 10 });
  assert.equal(b.submit({ level: 'island', name: 'Sam', time: T(30) }).kept, true);
  t = 2000;
  const r = b.submit({ level: 'island', name: 'Ada', time: T(20) });
  assert.deepEqual(r.you, { rank: 1, name: 'Ada', time: T(20), at: 2000 });
  assert.equal(r.count, 2);
  assert.deepEqual(r.entries.map(e => [e.rank, e.name]), [[1, 'Ada'], [2, 'Sam']]);
  assert.equal(b.submit({ level: 'island', name: 'Sam', time: 1 }).error, 'too-fast');
  assert.equal(b.submit({ level: 'mars', name: 'Sam', time: T(5) }).error, 'bad-level');
  assert.equal(b.view('island', { limit: 1 }).entries.length, 1);
  assert.equal(b.view('island', { name: 'sam' }).you.rank, 2);
  const s = b.summary();
  assert.deepEqual(Object.keys(s.levels).sort(), LEVELS.map(l => l.key).sort());
  assert.equal(s.levels.island.count, 2);
  b.close();
  const saved = JSON.parse(storage.getItem('memory-game-board-v1'));
  saved.levels.island.push({ name: '', time: 50 }, { name: 'Cheat', time: 0.5 }, 'junk');
  saved.levels.nowhere = [{ name: 'X', time: 99 }];
  storage.setItem('memory-game-board-v1', JSON.stringify(saved));
  const again = createBoard({ storage, log: null });
  assert.deepEqual(again.view('island').entries.map(e => e.name), ['Ada', 'Sam'], 'the same board after a restart, without the junk');
  assert.deepEqual(again.info(), Object.fromEntries(LEVELS.map(l => [l.key, l.key === 'island' ? 2 : 0])));
});

test('createBoard: a restore brings back lost times as they were set, never from the future, at most 25 at once', () => {
  let t = 10000;
  const b = createBoard({ now: () => t, log: null });
  const list = [{ name: 'Old', time: T(10), at: 500 }, { name: 'Soon', time: T(11), at: 99999 }, { name: 'Bad', time: 1, at: 1 }];
  const r = b.restore('island', list);
  assert.equal(r.restored, 2);
  assert.deepEqual(r.entries.map(e => [e.name, e.at]), [['Old', 500], ['Soon', 10000]]);
  const many = Array.from({ length: 40 }, (_, i) => ({ name: 'P' + i, time: T(20 + i), at: 1 }));
  assert.equal(b.restore('island', many).restored, BOARD.restoreMax);
});

// ------------------------------------------------------------------------------------------- over HTTP
async function withRelay(fn, opts = {}) {
  const board = createBoard({ log: null, ...opts.board });
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null, board, origins: ['https://friend.example'], ...opts.relay });
  await relay.listen();
  const base = `http://127.0.0.1:${relay.port}${BOARD_PATH}`;
  try { await fn({ base, board, relay }); } finally { await relay.close(); }
}
const post = (base, body, headers = {}) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('HTTP: read a level, the summary, add a time, and refusals that say why', async () => {
  await withRelay(async ({ base }) => {
    let res = await post(base, { level: 'island', name: 'Sam', time: T(9) });
    let out = await res.json();
    assert.equal(res.status, 200);
    assert.equal(out.kept, true);
    assert.equal(out.you.rank, 1);
    res = await fetch(base + '?level=island&name=SAM');
    out = await res.json();
    assert.equal(out.you.name, 'Sam');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-memory-relay'), '/relay');
    out = await (await fetch(base)).json();
    assert.equal(out.levels.island.top[0].name, 'Sam');
    res = await fetch(base + '?level=nowhere');
    assert.equal(res.status, 404);
    res = await post(base, { level: 'island', name: 'Sam', time: 2 });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'too-fast');
    res = await post(base, '{not json');
    assert.equal((await res.json()).error, 'bad-request');
    res = await post(base, { level: 'island', name: 'x'.repeat(9000), time: T(5) });
    assert.equal(res.status, 413);
    res = await fetch(base, { method: 'PUT' });
    assert.equal(res.status, 405);
    const health = await (await fetch(base.replace(BOARD_PATH, '/relay/health'))).json();
    assert.equal(health.board.island, 1);
  });
});

test('HTTP: other sites only when the relay would take their WebSockets, with CORS for the browser', async () => {
  await withRelay(async ({ base }) => {
    let res = await fetch(base + '?level=island', { headers: { Origin: 'https://friend.example' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://friend.example');
    res = await fetch(base, { method: 'OPTIONS', headers: { Origin: 'https://friend.example', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(res.status, 204);
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
    res = await post(base, { level: 'island', name: 'Eve', time: T(5) }, { Origin: 'https://elsewhere.example' });
    assert.equal(res.status, 403);
    res = await fetch(base + '?level=island', { headers: { Origin: 'https://elsewhere.example' } });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});

test('HTTP: one caller may add only a few times at once', async () => {
  await withRelay(async ({ base }) => {
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push((await post(base, { level: 'island', name: 'Spam' + i, time: T(50 + i) })).status);
    assert.deepEqual(codes.slice(0, 6), [200, 200, 200, 200, 200, 200]);
    assert.ok(codes.slice(6).every(c => c === 429), codes.join(' '));
  });
});

test('HTTP: a relay without a board says so, and serves its pages as before', async () => {
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null });
  await relay.listen();
  try {
    const res = await fetch(`http://127.0.0.1:${relay.port}${BOARD_PATH}?level=island`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, 'no-board');
    assert.equal((await fetch(`http://127.0.0.1:${relay.port}/index.html`)).status, 200);
  } finally { await relay.close(); }
});

// ------------------------------------------------------------------------------------------- a page's client
test('boardUrl: beside the relay, over http(s)', () => {
  assert.equal(boardUrl('wss://memory-game-world.onrender.com/relay'), 'https://memory-game-world.onrender.com/relay/board');
  assert.equal(boardUrl('ws://127.0.0.1:8080/relay'), 'http://127.0.0.1:8080/relay/board');
  assert.equal(boardUrl('ws://127.0.0.1:8080/relay/'), 'http://127.0.0.1:8080/relay/board');
  assert.equal(boardUrl('loopback'), 'local');
  assert.equal(boardUrl(null), null);
  assert.equal(boardUrl('not a url'), null);
});

test('client: adds a time and reads the board back, remembering what it saw', async () => {
  await withRelay(async ({ base }) => {
    const storage = memory();
    const c = createBoardClient({ url: base, storage });
    const r = await c.submit({ level: 'island', name: 'Sam', time: T(7) });
    assert.equal(r.ok, true);
    assert.equal(r.kept, true);
    assert.equal(r.you.rank, 1);
    const v = await c.view('island', { name: 'sam' });
    assert.equal(v.source, 'server');
    assert.equal(v.you.rank, 1);
    assert.equal(c.status, 'ok');
    assert.equal(JSON.parse(storage.getItem(SEEN_KEY)).island.entries[0].name, 'Sam');
    assert.equal(c.seen('island', 'Sam').you.rank, 1);
    const refused = await c.submit({ level: 'island', name: 'Sam', time: 1 });
    assert.deepEqual(refused, { ok: false, error: 'too-fast' });
  });
});

test('client: out of reach, a time waits in this browser and goes on the board with the next read', async () => {
  const storage = memory();
  const away = createBoardClient({ url: 'http://127.0.0.1:9/relay/board', storage, timeout: 2000 });
  const r = await away.submit({ level: 'island', name: 'Ada', time: T(8) });
  assert.deepEqual(r, { ok: false, pending: true, error: 'unreachable' });
  assert.equal(away.pending.length, 1);
  const v = await away.view('island');
  assert.equal(v.source, 'seen');
  assert.equal(away.status, 'offline');
  await withRelay(async ({ base, board }) => {
    const back = createBoardClient({ url: base, storage });
    const seen = await back.view('island', { name: 'Ada' });
    assert.equal(seen.you.rank, 1, 'the waiting time went on first');
    assert.equal(board.view('island').count, 1);
    assert.equal(JSON.parse(storage.getItem(PENDING_KEY)).length, 0);
  });
});

test('client: a server that woke without its board gets it back from a page that saw it', async () => {
  const storage = memory();
  await withRelay(async ({ base }) => {
    const c = createBoardClient({ url: base, storage });
    for (const [n, s] of [['Ada', 5], ['Bo', 6], ['Cy', 7]]) await c.submit({ level: 'island', name: n, time: T(s) });
    await c.view('island');
  });
  // a new server: nothing on its disk
  await withRelay(async ({ base, board }) => {
    await post(base, { level: 'island', name: 'New', time: T(6.5) });
    const c = createBoardClient({ url: base, storage });
    const v = await c.view('island', { name: 'Cy' });
    assert.deepEqual(v.entries.map(e => e.name), ['Ada', 'Bo', 'New', 'Cy']);
    assert.equal(v.you.rank, 4);
    assert.equal(board.view('island').count, 4);
    const again = await c.view('island');
    assert.equal(again.count, 4, 'nothing restored twice');
  });
});

test('client: "local" keeps a whole board in this browser (the loopback tests), by the same rules', async () => {
  const storage = memory();
  const c = createBoardClient({ url: 'local', storage });
  assert.equal((await c.submit({ level: 'peak', name: 'Sam', time: 300 })).kept, true);
  assert.equal((await c.submit({ level: 'peak', name: 'sam', time: 400 })).kept, false);
  const v = await c.view('peak', { name: 'Sam' });
  assert.equal(v.source, 'local');
  assert.deepEqual(v.entries.map(e => [e.rank, e.name, e.time]), [[1, 'Sam', 300]]);
  const none = createBoardClient({ url: null, storage: memory() });
  assert.equal((await none.view('peak')).source, 'seen');
  assert.equal((await none.submit({ level: 'peak', name: 'Sam', time: 300 })).pending, true);
});
