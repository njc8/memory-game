// The parkour leaderboard's rules, the pure part: the same in a page (src/parkour/board.js) and on the server
// (server/board.js), and node-tested (tests/parkour-board.test.js).
//
// One board per level (src/parkour/levels.js). An entry is { name, time, at }: a climber's name as they wrote
// it, their time in seconds (to the hundredth), and when it was set (ms since 1970). A board keeps each name's
// best time only (names match whatever their capitals: "sam" and "Sam" are one climber), fastest first; on a
// tie the earlier time ranks first. At most BOARD.keep entries a level: past that the slowest go.
//
//   checkEntry(raw, level) -> { ok: true, entry } | { ok: false, error }
//     error: 'bad-level' | 'bad-name' | 'bad-time' | 'too-fast' (under the level's floor) | 'too-slow'
//   addEntry(list, entry, keep)  -> { list, kept, you }   kept: the board now holds this time for the name;
//                                   you: { rank, name, time, at } (the name's row after the add, 1-based)
//   rankOf(list, name)           -> { rank, name, time, at } | null
//   restoreFrom(seen, fresh, n)  -> [entry]  what a page remembers that a board it just fetched has lost
//   boardName(raw), sameName(a, b), BOARD
import { levelOf, findLevel } from './levels.js';
import { NAME_MAX } from '../ui/story-words.js';

export const BOARD = {
  keep: 200,          // entries a level keeps (each a different climber)
  show: 10,           // rows a card shows
  seen: 20,           // rows a page remembers of each board it has seen (and can give back: restoreFrom)
  slowest: 3600,      // seconds: a time slower than an hour is not a climb
  restoreMax: 25,     // entries one restore may bring back
};

// A name for the board: one line, single spaces, no control or invisible characters, at most NAME_MAX.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;
export function boardName(raw) {
  if (raw == null) return '';
  const s = String(raw).replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, NAME_MAX).join('').trim();
}
const fold = n => boardName(n).toLocaleLowerCase('en');
export const sameName = (a, b) => fold(a) === fold(b);

const hundredths = t => Math.round(t * 100) / 100;
export const byTime = (a, b) => a.time - b.time || a.at - b.at || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// A raw entry from a page (or a file) -> a clean one for `level`, or why not.
export function checkEntry(raw, level) {
  const lv = findLevel(level);
  if (!lv) return { ok: false, error: 'bad-level' };
  const name = boardName(raw && raw.name);
  if (!name) return { ok: false, error: 'bad-name' };
  const time = Number(raw && raw.time);
  if (!Number.isFinite(time) || time <= 0) return { ok: false, error: 'bad-time' };
  if (time < lv.floor) return { ok: false, error: 'too-fast' };
  if (time > BOARD.slowest) return { ok: false, error: 'too-slow' };
  const at = Number(raw && raw.at);
  return { ok: true, entry: { name, time: hundredths(time), at: Number.isFinite(at) && at > 0 ? Math.round(at) : 0 } };
}

export function rankOf(list, name) {
  const i = list.findIndex(e => sameName(e.name, name));
  return i < 0 ? null : { rank: i + 1, ...list[i] };
}

// Keep the name's best: a faster time replaces theirs (and takes the name as written this time), a slower or
// equal one changes nothing. The list stays sorted and at most `keep` long.
export function addEntry(list, entry, keep = BOARD.keep) {
  const i = list.findIndex(e => sameName(e.name, entry.name));
  let next = list, kept = false;
  if (i < 0 || entry.time < list[i].time) {
    next = list.filter((_, k) => k !== i);
    next.push({ name: entry.name, time: entry.time, at: entry.at });
    next.sort(byTime);
    if (next.length > keep) next.length = keep;
    kept = next.some(e => sameName(e.name, entry.name) && e.time === entry.time);
  }
  return { list: next, kept, you: rankOf(next, entry.name) };
}

// What a page remembers of a board (`seen`, its last copy, fastest first) that a board it has just fetched
// (`fresh`: the first `shown` rows of it, fastest first, and `count` in all) does not have: a climber the fresh
// board lacks, or has slower than the remembered time, when that time would show among those rows. The server
// keeps its board in memory and on its disk; a free server can wake without its disk (README "The
// leaderboard"), and the pages that saw the board give it back this way. Never more than BOARD.restoreMax.
export function restoreFrom(seen, fresh, { shown = BOARD.seen, count = fresh.length, level = null } = {}) {
  if (!Array.isArray(seen) || !seen.length) return [];
  const lv = level ? levelOf(level) : null;
  const last = fresh.length ? fresh[fresh.length - 1].time : Infinity;
  const roomy = fresh.length < shown && count <= fresh.length;
  const out = [];
  for (const s of seen) {
    if (!s || !Number.isFinite(s.time) || !boardName(s.name)) continue;
    if (lv && s.time < lv.floor) continue;
    const f = fresh.find(e => sameName(e.name, s.name));
    if (f && f.time <= s.time) continue;
    if (!roomy && s.time >= last) continue;
    out.push({ name: boardName(s.name), time: s.time, at: Number(s.at) || 0 });
    if (out.length >= BOARD.restoreMax) break;
  }
  return out;
}
