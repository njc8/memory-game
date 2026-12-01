// Multiplayer entry point. main.js creates it last, once the world, authority, creatures and renderer exist:
//
//   game.net = createNet(game, { role: 'host' | 'client', room, name, relay })
//
// Missing options come from config.launch (the URL: ?mode=host or ?mode=join&room=ABCD&name=Sam, optional
// &relay=wss://... or &relay=loopback). The net object:
//   role        'host' | 'client'
//   room        the four-letter code (the host's arrives when the relay opens the room)
//   id, name    this player's id on the wire ('host' or 'c3') and name (the host may add a number to a taken one)
//   players     [{id, name, me, host}] everyone in the room, the host first
//   status      'connecting' | 'joining' | 'open' | 'reconnecting' | 'closed' | 'error'
//   error       why it is not open: 'no-room' | 'full' | 'version' | 'replaced' | 'host-left' | 'lost' |
//               'unreachable' | 'world-mismatch' | 'bad-request' | null; `message` says it in words for the UI
//   ready       resolves (with the net) when the host's room is open, or when a client has the world;
//               a client's rejects with an Error whose `reason` is the error code
//   update(dt)  call every frame, whatever the page's mode (the host serves others while paused)
//   close()     leave or close the room
//   authority   a client's proxy, also put in game.authority
//   playerStates()  host: every player's state by name, for save.js
// Bus events: 'net:status' {status, error, message}, 'player:joined' {id, name}, 'player:left' {id, name}.
import { relayUrl, chooseRelay, hasOwnRelay } from './transport.js';
import { startHost, playerName } from './host.js';
import { startClient } from './client.js';

export { relayUrl, chooseRelay, hasOwnRelay };

export const MESSAGES = {
  'no-room': 'No one is sharing a memory with that code. Check the letters with the host.',
  'full': 'This memory is full right now.',
  'version': 'The host is playing a different version. Reload the page to catch up.',
  'replaced': 'This memory was opened in another tab.',
  'host-left': 'The host closed the memory.',
  'lost': 'The connection was lost. Trying again.',
  'unreachable': 'Could not reach the relay.',
  'world-mismatch': 'The host\'s world does not match this page. Reload the page.',
  'bad-request': 'The relay did not understand this page.',
  'closed': 'You left the memory.',
};

export function createNet(game, opts = {}) {
  const launch = (game.config && game.config.launch) || {};
  const role = opts.role === 'client' || opts.role === 'join' || (!opts.role && launch.mode === 'join') ? 'client' : 'host';
  const room = String(opts.room ?? launch.room ?? '').trim().toUpperCase() || null;
  const name = opts.name ?? launch.name ?? null;
  const asked = opts.relay ?? launch.relay ?? null;
  const url = asked && typeof asked === 'object' ? asked : relayUrl(asked);      // an object: relay/server.js's relay.local

  let resolveReady, rejectReady;
  const net = {
    role, room: role === 'client' ? room : null, id: null, name: null, players: [],
    status: 'connecting', error: null, message: '', authority: null,
    ready: new Promise((res, rej) => { resolveReady = res; rejectReady = rej; }),
    update() {}, close() {}, playerStates: () => ({}),
    setStatus(status, error = null) {
      const err = status === 'open' ? null : error;
      if (status === net.status && err === net.error) return;
      net.status = status; net.error = err;
      net.message = err ? MESSAGES[err] || 'Something went wrong with the connection.' : '';
      if (game.bus) game.bus.emit('net:status', { status, error: err, message: net.message });
    },
    resolveReady: v => resolveReady(v),
    rejectReady: reason => { const e = new Error(MESSAGES[reason] || reason); e.reason = reason; rejectReady(e); },
  };
  net.ready.catch(() => {});        // the failure is also in status/error; awaiting it is optional

  if (!url) {
    net.setStatus('error', 'unreachable');
    net.rejectReady('unreachable');
    return net;
  }
  if (role === 'client' && !room) {
    net.setStatus('error', 'no-room');
    net.rejectReady('no-room');
    return net;
  }

  const side = role === 'host'
    ? startHost(game, net, { url, room, name })
    : startClient(game, net, { url, room, name: playerName(name) });
  net.update = dt => { try { side.update(dt); } catch (e) { console.error('[net] update failed', e); } };
  net.close = () => side.close();
  if (side.playerStates) net.playerStates = () => side.playerStates();
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', () => net.close());
  return net;
}
