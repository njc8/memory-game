// The parkour leaderboard from a page: reads and writes the server's boards (server/board.js, at /relay/board
// on the same server as the relay), and keeps what this browser needs when the server is out of reach.
// Node-tested with a fake fetch and storage (tests/parkour-board.test.js).
//
// createBoardClient({ url, fetch, storage, now, timeout }) -> board
//   url       the board's address (boardUrl(relay)), a Promise of it, 'local' (a board in this browser only:
//             the &relay=loopback tests), or null (no server: nothing to read, times wait in `pending`)
//   board.view(level, { name }) -> Promise<view>     the board for a level, fastest first
//   board.submit({ level, name, time }) -> Promise<result>
//   board.seen(level) -> view | null                 the last copy this browser saw, straight away
//   board.status -> 'idle' | 'loading' | 'ok' | 'offline' | 'none'
//   view    { level, entries: [{rank, name, time, at}], count, you: row | null, source, at }
//           source: 'server' (just now), 'local', or 'seen' (the server is out of reach: the last copy seen
//           here, `at` when it was fetched)
//   result  { ok: true, kept, you, entries, count, level }       on the board (kept: it is the name's best there)
//           { ok: false, pending: true, error: 'unreachable' }   kept here; sent the next time the board is read
//           { ok: false, error }                                 refused (too-fast, bad-name, ...: board-model.js)
//
// What it keeps in this browser (localStorage):
//   SEEN_KEY     the first BOARD.seen rows of each board it fetched. The server keeps its boards on its own
//                disk, which a free host can lose when it sleeps (README "The leaderboard"); whenever a fetched
//                board lacks times this copy has (board-model.js restoreFrom), the page gives them back.
//   PENDING_KEY  times that could not be sent: each name's best per level, sent before the next read.
//   LOCAL_KEY    the whole board, for url 'local' only.
import { BOARD, checkEntry, addEntry, rankOf, restoreFrom, sameName } from './board-model.js';

export const SEEN_KEY = 'memory-game-board-seen-v1';
export const PENDING_KEY = 'memory-game-board-pending-v1';
export const LOCAL_KEY = 'memory-game-board-local-v1';
export const TIMEOUT = 75000;       // ms: a free server takes up to a minute to wake, and holds the request meanwhile

// The relay's WebSocket address -> the board's HTTP address beside it (wss://host/relay -> https://host/relay/board).
export function boardUrl(relay) {
  if (relay === 'loopback') return 'local';
  if (!relay) return null;
  try {
    const u = new URL(String(relay));
    if (u.protocol === 'wss:') u.protocol = 'https:';
    else if (u.protocol === 'ws:') u.protocol = 'http:';
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    u.pathname = u.pathname.replace(/\/+$/, '') + '/board';
    u.search = ''; u.hash = '';
    return u.toString();
  } catch (e) { return null; }
}

const rows = list => list.map((e, i) => ({ rank: i + 1, name: e.name, time: e.time, at: e.at }));
const plain = list => (Array.isArray(list) ? list : []).map(e => ({ name: e.name, time: e.time, at: e.at }));

export function createBoardClient({ url = null, fetch: fetchFn = globalThis.fetch, storage = globalThis.localStorage, now = Date.now, timeout = TIMEOUT } = {}) {
  const read = k => { try { return JSON.parse((storage && storage.getItem(k)) || 'null'); } catch (e) { return null; } };
  const write = (k, v) => { try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch (e) { /* a convenience only */ } };
  const urlP = Promise.resolve(url).catch(() => null);
  let status = 'idle';

  // ---- this browser's copies
  const seenAll = () => read(SEEN_KEY) || {};
  function remember(level, view) {
    const all = seenAll();
    all[level] = { at: now(), count: view.count, entries: plain(view.entries).slice(0, BOARD.seen) };
    write(SEEN_KEY, all);
  }
  function seen(level, name = null) {
    const s = seenAll()[level];
    if (!s || !Array.isArray(s.entries)) return null;
    const entries = rows(s.entries);
    return { level, entries: entries.slice(0, BOARD.show), count: s.count ?? entries.length, you: name ? rankOf(entries, name) : null, source: 'seen', at: s.at };
  }
  const pendingAll = () => read(PENDING_KEY) || [];
  function hold(entry) {
    const list = pendingAll().filter(p => !(p.level === entry.level && sameName(p.name, entry.name) && p.time <= entry.time));
    if (!list.some(p => p.level === entry.level && sameName(p.name, entry.name))) list.push(entry);
    write(PENDING_KEY, list.slice(-50));
  }

  // ---- 'local': the whole board in this browser
  function localView(level, name, limit = BOARD.show) {
    const list = (read(LOCAL_KEY) || {})[level] || [];
    return { ok: true, level, count: list.length, entries: rows(list.slice(0, limit)), you: name ? rankOf(list, name) : null };
  }
  function localSubmit(raw) {
    const c = checkEntry({ ...raw, at: now() }, raw.level);
    if (!c.ok) return c;
    const all = read(LOCAL_KEY) || {};
    const r = addEntry(all[raw.level] || [], c.entry);
    all[raw.level] = r.list;
    write(LOCAL_KEY, all);
    return { ...localView(raw.level, c.entry.name), kept: r.kept };
  }

  // ---- the server
  async function call(base, { method = 'GET', query = null, body = null } = {}) {
    if (typeof fetchFn !== 'function') throw new Error('no fetch');
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, timeout);
    try {
      const u = new URL(base);
      for (const [k, v] of Object.entries(query || {})) if (v != null && v !== '') u.searchParams.set(k, String(v));
      const res = await fetchFn(u.toString(), {
        method, cache: 'no-store', signal: ctl ? ctl.signal : undefined,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      let out = null;
      try { out = await res.json(); } catch (e) { out = null; }
      // a refusal the board explained (400: too-fast, bad-name ...) is an answer; anything else is out of reach
      if (out && typeof out === 'object' && (res.ok || (res.status >= 400 && res.status < 500 && out.error))) return out;
      throw new Error('board answered ' + res.status);
    } finally { clearTimeout(timer); }
  }
  async function flush(base) {
    const list = pendingAll();
    if (!list.length) return;
    const left = [];
    for (const p of list) {
      try { await call(base, { method: 'POST', body: p }); }       // sent, or refused for good: either way it is done
      catch (e) { left.push(p); }
    }
    write(PENDING_KEY, left);
  }

  async function view(level, { name = null } = {}) {
    const base = await urlP;
    if (base === 'local') { status = 'ok'; return { ...localView(level, name), source: 'local', at: now() }; }
    if (!base) { status = 'none'; return seen(level, name) || { level, entries: [], count: 0, you: null, source: 'seen', at: 0 }; }
    status = 'loading';
    try {
      await flush(base);
      let v = await call(base, { query: { level, limit: BOARD.seen, name } });
      if (!v.ok) throw new Error(v.error || 'refused');
      const mine = seenAll()[level];
      const missing = restoreFrom(mine && mine.entries, v.entries, { shown: BOARD.seen, count: v.count, level });
      if (missing.length) {
        const r = await call(base, { method: 'POST', body: { level, restore: missing, limit: BOARD.seen } });
        if (r && r.ok) v = { ...r, you: name ? rankOf(r.entries, name) || v.you : null };
      }
      remember(level, v);
      status = 'ok';
      return { level, entries: v.entries.slice(0, BOARD.show), count: v.count, you: v.you || null, source: 'server', at: now() };
    } catch (e) {
      status = 'offline';
      return seen(level, name) || { level, entries: [], count: 0, you: null, source: 'seen', at: 0 };
    }
  }

  async function submit({ level, name, time }) {
    const base = await urlP;
    if (base === 'local') return localSubmit({ level, name, time });
    const c = checkEntry({ name, time }, level);
    if (!c.ok) return c;
    const entry = { level, name: c.entry.name, time: c.entry.time };
    if (!base) { hold(entry); status = 'none'; return { ok: false, pending: true, error: 'unreachable' }; }
    try {
      const r = await call(base, { method: 'POST', body: { ...entry, limit: BOARD.seen } });
      if (!r.ok) return { ok: false, error: r.error || 'refused' };
      remember(level, r);
      status = 'ok';
      return { ...r, entries: r.entries.slice(0, BOARD.show) };
    } catch (e) {
      hold(entry);
      status = 'offline';
      return { ok: false, pending: true, error: 'unreachable' };
    }
  }

  return { view, submit, seen, get status() { return status; }, get pending() { return pendingAll(); }, url: urlP };
}
