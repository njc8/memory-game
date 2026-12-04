// The parkour leaderboard on the server: one board per level (src/parkour/levels.js), kept in memory and in a
// file (relay/server.js gives it server/node.js fileStorage over --data), served over HTTP by relay/server.js
// at /relay/board. The rules (a name's best only, fastest first, the level's floor) are in
// src/parkour/board-model.js, shared with the pages.
//
//   GET  /relay/board                              -> { ok, levels: { <key>: { count, top: [row x3] } } }
//   GET  /relay/board?level=<key>[&limit=10][&name=Sam]
//                                                  -> { ok, level, count, entries: [row], you: row | null }
//   POST /relay/board  { level, name, time }       -> { ok, kept, level, count, entries, you }
//   POST /relay/board  { level, restore: [{name, time, at}] }   (a page giving back times the board lost)
//                                                  -> { ok, restored, level, count, entries, you: null }
//   a row is { rank, name, time, at }; errors are { ok: false, error } with 400 (bad-level, bad-name, bad-time,
//   too-fast, too-slow, bad-request), 403 (origin), 405, 413 (too-big) or 429 (slow-down).
// A page on another site may read and write only when relay/server.js would let it open a WebSocket (the
// `allow(origin, host)` it is given); CORS headers say so to the browser.
//
// createBoard({ storage, key, now, log, saveDelay }) -> board
//   storage   localStorage's getItem / setItem (fileStorage), or null to keep it in memory only
//   board.view(level, {limit, name}), board.submit({level, name, time}), board.restore(level, list),
//   board.summary(n), board.info(), board.save(), board.close() (writes what is not written yet)
// boardHttp(board, { allow, rate, burst, now }) -> (req, res) => void, for requests under BOARD_PATH
import { LEVELS, findLevel } from '../src/parkour/levels.js';
import { BOARD, checkEntry, addEntry, rankOf } from '../src/parkour/board-model.js';

export const BOARD_PATH = '/relay/board';
export const BOARD_KEY = 'memory-game-board-v1';
const MAX_BODY = 8192;          // bytes a POST may carry (a restore of 25 rows is about 2 KB)

export function createBoard({ storage = null, key = BOARD_KEY, now = Date.now, log = console.log, saveDelay = 2000 } = {}) {
  const say = (...a) => { if (log) log('[board]', ...a); };
  const lists = new Map(LEVELS.map(l => [l.key, []]));
  let timer = null, dirty = false;

  if (storage) {
    try {
      const saved = JSON.parse(storage.getItem(key) || 'null');
      let n = 0;
      for (const [level, list] of Object.entries((saved && saved.levels) || {})) {
        if (!lists.has(level) || !Array.isArray(list)) continue;
        let into = lists.get(level);
        for (const raw of list) { const c = checkEntry(raw, level); if (c.ok) { into = addEntry(into, c.entry).list; n++; } }
        lists.set(level, into);
      }
      if (n) say('remembered', n, 'times');
    } catch (e) { say('could not read the saved board:', e.message); }
  }

  function save() {
    clearTimeout(timer); timer = null;
    if (!storage || !dirty) return false;
    try {
      storage.setItem(key, JSON.stringify({ v: 1, at: now(), levels: Object.fromEntries(lists) }));
      dirty = false;
      return true;
    } catch (e) { say('could not write the board:', e.message); return false; }
  }
  function changed() {
    dirty = true;
    if (!storage || timer) return;
    timer = setTimeout(save, saveDelay);
    if (timer.unref) timer.unref();
  }

  const rows = (list, n) => list.slice(0, n).map((e, i) => ({ rank: i + 1, ...e }));
  function view(level, { limit = BOARD.show, name = null } = {}) {
    const lv = findLevel(level), list = lv ? lists.get(lv.key) : null;
    if (!list) return { ok: false, error: 'bad-level' };
    const n = Math.max(1, Math.min(BOARD.keep, Math.floor(Number(limit)) || BOARD.show));
    return { ok: true, level: lv.key, count: list.length, entries: rows(list, n), you: name ? rankOf(list, name) : null };
  }

  function submit(raw, { limit } = {}) {
    const lv = findLevel(raw && raw.level);
    if (!lv) return { ok: false, error: 'bad-level' };
    const c = checkEntry({ name: raw.name, time: raw.time, at: now() }, lv.key);
    if (!c.ok) return c;
    const r = addEntry(lists.get(lv.key), c.entry);
    lists.set(lv.key, r.list);
    if (r.kept) changed();
    return { ...view(lv.key, { limit, name: c.entry.name }), kept: r.kept };
  }

  // Times a page remembers and the board has lost: each is checked as a new one would be, keeps the time it was
  // set (never later than now), and counts only when it is a name's best.
  function restore(level, list, { limit } = {}) {
    const lv = findLevel(level);
    if (!lv) return { ok: false, error: 'bad-level' };
    if (!Array.isArray(list)) return { ok: false, error: 'bad-request' };
    let into = lists.get(lv.key), restored = 0;
    for (const raw of list.slice(0, BOARD.restoreMax)) {
      const at = Math.min(now(), Number(raw && raw.at) || now());
      const c = checkEntry({ name: raw && raw.name, time: raw && raw.time, at }, lv.key);
      if (!c.ok) continue;
      const r = addEntry(into, c.entry);
      into = r.list;
      if (r.kept) restored++;
    }
    lists.set(lv.key, into);
    if (restored) { changed(); say('restored', restored, 'times on', lv.key); }
    return { ...view(lv.key, { limit }), restored };
  }

  function summary(n = 3) {
    const levels = {};
    for (const [k, list] of lists) levels[k] = { count: list.length, top: rows(list, n) };
    return { ok: true, levels };
  }

  return {
    view, submit, restore, summary, save,
    info: () => Object.fromEntries([...lists].map(([k, l]) => [k, l.length])),
    close() { save(); },
  };
}

// ------------------------------------------------------------------------------------------------- HTTP
// The address a request came from: Render (and most hosts) put the caller first in X-Forwarded-For.
const callerOf = req => String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || '').trim();

export function boardHttp(board, { allow = () => true, rate = 12 / 60, burst = 6, now = Date.now, relayHeader = null } = {}) {
  const buckets = new Map();      // caller -> { tokens, at }: POSTs, `burst` at once and `rate` a second after that
  function take(who) {
    const t = now();
    let b = buckets.get(who);
    if (!b) {
      if (buckets.size > 5000) for (const [k, v] of buckets) if (t - v.at > 600000) buckets.delete(k);
      b = { tokens: burst, at: t };
      buckets.set(who, b);
    }
    b.tokens = Math.min(burst, b.tokens + (t - b.at) / 1000 * rate);
    b.at = t;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  return function handle(req, res) {
    const origin = req.headers.origin || null;
    const ok = allow(origin, req.headers.host);
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    if (relayHeader) head[relayHeader[0]] = relayHeader[1];
    if (origin && ok) { head['Access-Control-Allow-Origin'] = origin; head.Vary = 'Origin'; }
    const reply = (status, obj, more = {}) => {
      res.writeHead(status, { ...head, ...more });
      res.end(req.method === 'HEAD' || obj == null ? undefined : JSON.stringify(obj));
    };
    if (origin && !ok) return reply(403, { ok: false, error: 'origin' });
    if (req.method === 'OPTIONS') {
      return reply(204, null, { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
    }
    let url;
    try { url = new URL(req.url, 'http://x'); } catch (e) { return reply(400, { ok: false, error: 'bad-request' }); }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const level = url.searchParams.get('level');
      if (!level) return reply(200, board.summary());
      const v = board.view(level, { limit: url.searchParams.get('limit') || BOARD.show, name: url.searchParams.get('name') });
      return reply(v.ok ? 200 : 404, v);
    }
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'method' }, { Allow: 'GET, POST, OPTIONS' });
    if (!take(callerOf(req))) return reply(429, { ok: false, error: 'slow-down' }, { 'Retry-After': '10' });

    let size = 0, chunks = [], over = false;
    req.on('data', c => {
      if (over) return;
      size += c.length;
      if (size > MAX_BODY) { over = true; reply(413, { ok: false, error: 'too-big' }); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch (e) { body = null; }
      if (!body || typeof body !== 'object') return reply(400, { ok: false, error: 'bad-request' });
      const limit = body.limit || BOARD.show;
      const r = Array.isArray(body.restore) ? board.restore(body.level, body.restore, { limit }) : board.submit(body, { limit });
      reply(r.ok ? 200 : 400, r);
    });
    req.on('error', () => {});
  };
}
