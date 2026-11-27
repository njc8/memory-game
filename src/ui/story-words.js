// Every word the story UI and the mode picker say, plus the URL and input rules, kept pure (no DOM)
// so node can test them. Lane J.
//
// The work list is the only place the story uses words: dry, specific, typed. The kid's notebook has none.
import { SUNSET } from '../core/time.js';

// The play list, in display order (the contract with lane S, docs/PHASE2.md).
export const ITEM_IDS = [
  'punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
  'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing',
];

// Subjects that arrive in the inbox, newest on top. They cycle; nobody reads past the third.
export const WORK = [
  'Re: Re: Fwd: quick sync',
  'Sort the stone by shade',
  'Update the spreadsheet',
  'Reminder: timesheet due today',
  'Fwd: per my last email',
  'Count the gravel again',
  'Can you hop on a quick call?',
  'Notes from the notes meeting',
  'Approve the plank budget',
  'Re: Re: Re: circling back',
  'Rename report_final_v2_FINAL',
  'Survey: how is the survey going',
  'Re: the paper stack',
  'Calendar: sync about the sync',
  'Please file these files',
  'Quarterly dirt review',
];
export const workSubject = n => WORK[((n % WORK.length) + WORK.length) % WORK.length];

// The one line that stays at the top of the work list, by story phase ('' for none).
export function pinnedLine(phase) {
  if (phase === 'prologue') return 'Process the papers on your desk';
  if (phase === 'balanced') return 'Finish the last papers on your desk';
  if (phase === 'done') return 'All caught up';
  return '';
}

export const inboxLabel = count => 'Inbox (' + Math.max(0, count | 0) + ')';

// A wall-clock time for game.time.t, as the inbox stamps it: sunrise 6:00, noon at t = 1/3,
// sunset 18:00 at SUNSET, then the night runs to the next 6:00. The frozen prologue reads 11:56.
export function clockText(t) {
  const x = ((Number(t) || 0) % 1 + 1) % 1;
  const hours = x < SUNSET ? 6 + (x / SUNSET) * 12 : 18 + ((x - SUNSET) / (1 - SUNSET)) * 12;
  const mins = Math.floor((hours % 24) * 60 + 1e-6) % 1440;
  return Math.floor(mins / 60) + ':' + String(mins % 60).padStart(2, '0');
}

// The quiet card when the work list reaches zero.
export const endingLines = day => ['Day ' + Math.max(1, day | 0) + '.', 'Done for today.'];

// ---------------------------------------------------------------- the mode picker and join form

export const ROOM_MAX = 8, NAME_MAX = 16, ENTITY_NAME_MAX = 20;

// Room codes are letters and digits, shown and sent in capitals.
export const cleanRoom = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_MAX);

// Player and creature names: one line, single spaces, no control characters, trimmed to length.
const cleanLine = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
export const cleanName = s => cleanLine(s, NAME_MAX);
export const cleanEntityName = s => cleanLine(s, ENTITY_NAME_MAX);

// The URL that boots a mode (docs/PHASE2.md): ?mode=story | host | join&room=ABCD&name=Sam.
// `relay` and `debug` ride along from the current address so a gallery link keeps its relay.
export function modeHref(href, { mode = 'story', room, name } = {}) {
  const u = new URL(href);
  const parts = ['mode=' + encodeURIComponent(mode)];
  if (mode === 'join') {
    parts.push('room=' + encodeURIComponent(cleanRoom(room)));
    parts.push('name=' + encodeURIComponent(cleanName(name)));
  }
  const relay = u.searchParams.get('relay');
  if (relay) parts.push('relay=' + encodeURIComponent(relay));
  if (u.searchParams.has('debug')) parts.push('debug');
  return u.origin + u.pathname + '?' + parts.join('&') + u.hash;
}

// What a URL asks for, for prefilling the join form from a shared link (?mode=join&room=ABCD).
// Where friends open the game, for the host's cards: this page's address, or, for a page opened on the
// host computer itself (localhost), the first network address the server reported (relay/server.js health
// `lan`). '' when there is none worth saying. loc: {hostname, host, pathname}.
export function shareAddress(loc, lan = []) {
  if (!loc || !loc.host) return '';
  let path = String(loc.pathname || '/').replace(/index\.html$/, '');
  if (path === '/') path = '';
  if (!/^(localhost|127(\.\d+){3}|\[::1\])$/i.test(loc.hostname)) return loc.host + path;
  for (const url of lan || []) {
    try { return new URL(url).host + path; } catch (e) { /* next */ }
  }
  return '';
}

export function readLaunch(search) {
  const q = new URLSearchParams(search || '');
  const m = q.get('mode');
  return {
    mode: m === 'host' || m === 'join' ? m : 'story',
    room: cleanRoom(q.get('room')),
    name: cleanName(q.get('name')),
  };
}

// The name editor's heading for a creature type.
const NAMEABLE = { sheep: 'sheep', pig: 'pig', cow: 'cow', chicken: 'chicken' };
export const nameHeading = type => (NAMEABLE[type] ? 'Name this ' + NAMEABLE[type] : 'Give it a name');
