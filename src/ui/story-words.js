// Words for the story's pages and the mode picker, plus the URL and input rules, kept pure (no DOM) so
// node can test them. The chapters' own words (goals, thoughts, nudges) live in src/story/chapters.js,
// with the rest of the story; the notebook itself has no words but its title.

// The notebook's twelve things, in display order (src/story/triggers.js ITEM_IDS, the contract with the story).
export const ITEM_IDS = [
  'punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
  'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing',
];

// After the ending, the v1 notebook comes back with a name (docs/STORY.md: "Things to do").
export const BOOK_TITLE = 'Things to do';

// ---------------------------------------------------------------- the mode picker and join form

export const ROOM_MAX = 8, NAME_MAX = 16, ENTITY_NAME_MAX = 20;

// Room codes are letters and digits, shown and sent in capitals.
export const cleanRoom = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_MAX);

// Player and creature names: one line, single spaces, no control characters, trimmed to length.
const cleanLine = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
export const cleanName = s => cleanLine(s, NAME_MAX);
export const cleanEntityName = s => cleanLine(s, ENTITY_NAME_MAX);

// The URL that boots a mode (docs/PHASE2.md): ?mode=story | host | join&room=ABCD&name=Sam | parkour&level=peak.
// `relay` and `debug` ride along from the current address so a gallery link keeps its relay.
export function modeHref(href, { mode = 'story', room, name, level } = {}) {
  const u = new URL(href);
  const parts = ['mode=' + encodeURIComponent(mode)];
  if (mode === 'join') {
    parts.push('room=' + encodeURIComponent(cleanRoom(room)));
    parts.push('name=' + encodeURIComponent(cleanName(name)));
  }
  if (mode === 'parkour' && level) parts.push('level=' + encodeURIComponent(String(level).toLowerCase().replace(/[^a-z0-9_-]/g, '')));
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
