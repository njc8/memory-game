// src/net/presence.js with a fake socket and a fake clock: the framing, sending only on change, interpolation
// on the sender's timeline, timeouts, reconnecting with backoff, and staying quiet with no relay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPresence, encodeState, decodeState, RATE, KEEP_ALIVE, TIMEOUT, BACKOFF, MAX_FRAME } from '../src/net/presence.js';
import { sampleTrack } from '../src/entities/puppet.js';

// A transport in a box (the shape of src/net/transport.js connect): every connection the presence opens, what
// it sent, and hooks to talk back as the relay would.
function fakeNet() {
  const socks = [];
  const connect = (opts, on) => {
    const s = { opts, on, sent: [], closed: false, up: false,
      send(to, text) { if (!s.up || s.closed) return false; s.sent.push({ to, text }); return true; },
      close() { s.closed = true; } };
    socks.push(s);
    return s;
  };
  return {
    socks, connect,
    get last() { return socks[socks.length - 1]; },
    accept(s = socks[socks.length - 1], peer = 'p1') { s.up = true; s.on('joined', { peer, room: s.opts.room, peers: [] }); },
    drop(s = socks[socks.length - 1]) { s.up = false; s.on('closed', { reason: 'lost', code: 1006 }); },
    from(peer, data, s = socks[socks.length - 1]) { s.on('message', { from: peer, data }); },
    notice(type, peer, s = socks[socks.length - 1]) { s.on(type, { peer }); },
  };
}
const clock = () => { const c = { t: 1000 }; c.now = () => c.t; return c; };
const quiet = () => { const l = { warns: [] }; l.warn = m => l.warns.push(m); return l; };
const climber = (o = {}) => ({ name: 'Ada', x: 10, y: 30, z: 12, yaw: 0.5, pitch: -0.1, cp: 2, done: false, best: 71.3, ...o });
const bodyOf = m => JSON.parse(m.text);

test('a state goes on the wire small, rounded and back intact', () => {
  const s = climber({ x: 10.123456, yaw: 7, done: true, time: 64.27 });
  const text = encodeState(s, 5000.4);
  assert.ok(text.length < 200, text);
  const back = decodeState(text);
  assert.equal(back.name, 'Ada');
  assert.equal(back.x, 10.12);
  assert.ok(Math.abs(back.yaw - (7 - Math.PI * 2)) < 0.01, 'yaw wrapped into (-pi, pi]');
  assert.equal(back.cp, 2);
  assert.equal(back.done, true);
  assert.equal(back.best, 71.3);
  assert.equal(back.time, 64.3);
  assert.equal(back.t, 5000);
  // a finish time is only sent when done
  assert.equal(decodeState(encodeState(climber({ time: 50 }))).time, null);
});

test('nothing from the wire is trusted', () => {
  assert.equal(decodeState('not json'), null);
  assert.equal(decodeState(JSON.stringify({ v: 2, x: 1, y: 1, z: 1 })), null, 'another version');
  assert.equal(decodeState(JSON.stringify({ v: 1, x: 'a', y: 1, z: 1 })), null);
  assert.equal(decodeState(JSON.stringify({ v: 1, x: 1e9, y: 1, z: 1 })), null);
  assert.equal(decodeState('{"v":1,"x":1,"y":1,"z":1,"n":"' + 'x'.repeat(MAX_FRAME) + '"}'), null, 'too big');
  const s = decodeState(JSON.stringify({ v: 1, x: 1, y: 2, z: 3, n: ' Sam\u0000\n the  climber with a very long name indeed ', pt: 9, cp: 1e6, b: -4, d: 'yes' }));
  assert.equal(s.name, 'Sam the climber with a v');
  assert.equal(s.pitch, 1.6);
  assert.equal(s.cp, 99);
  assert.equal(s.best, null);
  assert.equal(s.done, false);
});

test('it asks the transport for a peer room, on the relay it was given', () => {
  const net = fakeNet();
  createPresence({ url: 'ws://h/relay', connect: net.connect, now: clock().now, log: quiet() });
  assert.deepEqual(net.last.opts, { relay: 'ws://h/relay', role: 'peer', room: 'PARKOUR' });
  createPresence({ url: 'loopback', room: 'OTHER', connect: net.connect, now: clock().now, log: quiet() });
  assert.deepEqual(net.last.opts, { relay: 'loopback', role: 'peer', room: 'OTHER' });
});

test('sends at about 10 Hz while moving, a keep-alive while still, and at once to a newcomer', () => {
  const net = fakeNet(), c = clock();
  const pr = createPresence({ url: 'ws://h/relay', name: 'Ada', connect: net.connect, now: c.now, log: quiet() });
  pr.update(0.016);
  assert.equal(net.last.sent.length, 0, 'nothing before the socket opens');
  net.accept();
  assert.equal(pr.status, 'open');
  assert.equal(pr.id, 'p1');
  let x = 10;
  // one second of running, 60 frames
  for (let i = 0; i < 60; i++) { x += 0.1; pr.send(climber({ x })); pr.update(1 / 60); c.t += 1000 / 60; }
  const n = net.last.sent.length;
  assert.ok(n >= 9 && n <= 11, 'about ten sends in a second of moving, got ' + n);
  assert.ok(net.last.sent.every(m => m.to === '*'), 'always to everyone else in the room');
  assert.equal(bodyOf(net.last.sent[0]).n, 'Ada');
  // standing still: only keep-alives
  const before = net.last.sent.length;
  for (let i = 0; i < 6 * 60; i++) { pr.send(climber({ x })); pr.update(1 / 60); c.t += 1000 / 60; }
  const still = net.last.sent.length - before;
  assert.ok(still >= 2 && still <= 4, 'a keep-alive every ' + KEEP_ALIVE + ' ms, got ' + still + ' in 6 s');
  // a newcomer: sent on the next frame, even standing still (once RATE has passed)
  const k = net.last.sent.length;
  net.notice('open', 'p9');
  c.t += RATE; pr.update(0.016);
  assert.equal(net.last.sent.length, k + 1);
  // the name a state brings is cleaned and kept
  pr.send(climber({ name: '  Bo\u0007b ' })); c.t += RATE; pr.update(0.016);
  assert.equal(bodyOf(net.last.sent.at(-1)).n, 'Bob');
});

test('peers come, move smoothly on their own timeline, and go', () => {
  const net = fakeNet(), c = clock();
  const pr = createPresence({ url: 'ws://h/relay', connect: net.connect, now: c.now, log: quiet() });
  net.accept();
  // Sam sends every 100 ms of his clock (which starts at 50 000), running +x at 5 m/s; the network delays each
  // frame by 20 to 90 ms, so arrivals are uneven
  const delays = [20, 90, 35, 60, 25, 85, 40, 20, 70, 30, 55, 20];
  const arrivals = [];
  for (let i = 0; i < delays.length; i++) arrivals.push({ at: 1000 + i * 100 + delays[i], sent: 50000 + i * 100, x: i * 0.5 });
  const out = {}, xs = [];
  let next = 0;
  for (let t = 1000; t <= 2300; t += 1000 / 60) {
    c.t = t;
    while (next < arrivals.length && arrivals[next].at <= t) {
      const a = arrivals[next++];
      net.from('p2', encodeState(climber({ name: 'Sam', x: a.x }), a.sent));
    }
    pr.update(1 / 60);
    const p = pr.peers.get('p2');
    if (p && sampleTrack(p.track, c.now() / 1000, out)) xs.push({ t, x: out.x });
  }
  const sam = pr.peers.get('p2');
  assert.equal(sam.name, 'Sam');
  assert.equal(sam.cp, 2);
  // once the track is going, every frame moves forward by about the same step: no jitter from the network
  const steps = [];
  for (let i = 1; i < xs.length; i++) if (xs[i].t > 1350 && xs[i].t < 2050) steps.push(xs[i].x - xs[i - 1].x);
  const want = 5 / 60;
  assert.ok(steps.length > 30, 'frames sampled: ' + steps.length);
  for (const s of steps) assert.ok(Math.abs(s - want) < want * 0.35, 'steady step ' + s.toFixed(4) + ' vs ' + want.toFixed(4));
  // the relay says p2 closed: gone at once
  net.notice('close', 'p2');
  assert.equal(pr.peers.has('p2'), false);
  // a peer that falls silent is dropped after TIMEOUT
  net.from('p3', encodeState(climber({ name: 'Kit' }), 1));
  c.t += TIMEOUT - 10; pr.update(0.016);
  assert.equal(pr.peers.has('p3'), true);
  c.t += 20; pr.update(0.016);
  assert.equal(pr.peers.has('p3'), false);
  // our own frames echoed back, and garbage, are ignored
  net.from('p1', encodeState(climber()));
  net.from('p4', '{"v":1}');
  net.from('p5', 'nonsense');
  assert.equal(pr.peers.size, 0);
  assert.ok(pr.stats.dropped >= 2);
});

test('reconnects with a doubling backoff, and starts gently again after a good connection', () => {
  const net = fakeNet(), c = clock(), log = quiet();
  const pr = createPresence({ url: 'ws://h/relay', connect: net.connect, now: c.now, log });
  // the relay is down: each attempt fails at once
  const gaps = [];
  let last = c.t;
  net.drop();
  for (let i = 0; i < 8; i++) {
    const n = net.socks.length;
    while (net.socks.length === n) { c.t += 50; pr.update(0.05); }
    gaps.push(c.t - last); last = c.t;
    net.drop();
  }
  assert.equal(pr.status, 'waiting');
  assert.ok(gaps[0] >= BACKOFF[0] * 0.8 && gaps[0] <= BACKOFF[0] * 1.2 + 50, 'first retry after about a second: ' + gaps[0]);
  assert.ok(gaps[2] > gaps[1] * 1.4, 'doubling: ' + gaps.join());
  assert.ok(gaps.at(-1) <= BACKOFF[1] * 1.2 + 50, 'capped: ' + gaps.at(-1));
  assert.equal(log.warns.length, 1, 'one quiet warning for a relay that is not there, not one per try');
  // it comes back: a long good connection, then a drop -> the next retry is quick again
  while (pr.status === 'waiting') { c.t += 100; pr.update(0.1); }
  net.accept();
  net.from('p2', encodeState(climber({ name: 'Sam' }), 1));
  assert.equal(pr.peers.size, 1);
  c.t += 20000; net.from('p2', encodeState(climber({ name: 'Sam' }), 20001)); pr.update(0.016);
  net.drop();
  assert.equal(pr.peers.size, 0, 'a lost connection forgets everyone (they come back with their next state)');
  const t0 = c.t, n = net.socks.length;
  while (net.socks.length === n) { c.t += 50; pr.update(0.05); }
  assert.ok(c.t - t0 <= BACKOFF[0] * 1.2 + 50, 'gentle again after a steady connection: ' + (c.t - t0));
  // a late close from an old socket changes nothing
  net.accept();
  net.socks[0].on('closed', { reason: 'lost' });
  assert.equal(pr.status, 'open');
  // close() is for good
  pr.close();
  assert.equal(pr.status, 'closed');
  assert.equal(net.last.closed, true);
  const k = net.socks.length;
  c.t += 120000; pr.update(0.016);
  assert.equal(net.socks.length, k, 'nothing reconnects after close()');
});

test('no relay: nothing is opened, sent or logged, and nothing throws', () => {
  let opened = 0;
  const log = quiet();
  const pr = createPresence({ url: null, connect: () => { opened++; return null; }, now: () => 0, log });
  assert.equal(pr.status, 'off');
  pr.send(climber());
  for (let i = 0; i < 100; i++) pr.update(0.016);
  pr.close();
  assert.equal(opened, 0);
  assert.equal(pr.peers.size, 0);
  assert.equal(log.warns.length, 0);
});

test('a socket that throws, or a send that throws, never reaches the game', () => {
  const c = clock(), log = quiet();
  const pr = createPresence({ url: 'ws://h/relay', connect: () => { throw new Error('blocked'); }, now: c.now, log });
  assert.equal(pr.status, 'waiting');
  for (let i = 0; i < 200; i++) { c.t += 100; pr.update(0.1); }
  assert.ok(log.warns.length <= 1);
  const net = fakeNet();
  const pr2 = createPresence({ url: 'ws://h/relay', connect: (o, on) => { const s = net.connect(o, on); s.send = () => { throw new Error('boom'); }; return s; }, now: c.now, log: quiet() });
  net.accept();
  pr2.send(climber());
  assert.doesNotThrow(() => { for (let i = 0; i < 10; i++) { c.t += 200; pr2.update(0.2); } });
});

test('the whole state stays well under 2 KB, whatever the name', () => {
  const text = '*\n' + encodeState(climber({ name: '\u{1F600}'.repeat(40), done: true, time: 359999, best: 359999 }), 1e12);
  assert.ok(Buffer.byteLength(text) < 400, Buffer.byteLength(text) + ' bytes');
});

// A room in a box joining two (or more) presences: what one sends, the others hear at once.
function fakeRoom() {
  const members = [];
  let next = 1;
  const connect = (opts, on) => {
    const m = { id: 'p' + next++, on, up: true };
    members.push(m);
    queueMicrotask(() => on('joined', { peer: m.id, room: opts.room, peers: [] }));
    return {
      send(to, text) { for (const o of members) if (o !== m && o.up) o.on('message', { from: m.id, data: text }); return true; },
      close() { m.up = false; },
    };
  };
  return { connect };
}

test('a climber who stops is drawn where they stopped, never coasting past it', async () => {
  const room = fakeRoom(), c = clock();
  const ada = createPresence({ url: 'ws://h/relay', name: 'Ada', connect: room.connect, now: c.now, log: quiet() });
  const sam = createPresence({ url: 'ws://h/relay', name: 'Sam', connect: room.connect, now: c.now, log: quiet() });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(ada.status, 'open');
  const out = {};
  let x = 0, maxX = -Infinity;
  // Sam stands, runs 2 m at 5 m/s, stops; then a 5 m jump (as a debug teleport or a short respawn) and stands
  const plan = t => (t < 500 ? 0 : t < 900 ? (t - 500) / 1000 * 5 : t < 3000 ? 2 : 7);
  for (let t = 0; t < 6000; t += 1000 / 60) {
    c.t = 1000 + t;
    x = plan(t);
    sam.send(climber({ name: 'Sam', x }));
    sam.update(1 / 60); ada.update(1 / 60);
    const p = [...ada.peers.values()][0];
    if (p && sampleTrack(p.track, c.now() / 1000, out)) {
      if (t > 900 && t < 3000) maxX = Math.max(maxX, out.x);
      if (t > 4500) assert.ok(Math.abs(out.x - 7) < 0.01, 'standing at the new place: ' + out.x);
    }
  }
  assert.ok(maxX <= 2.05, 'never past where Sam stopped: ' + maxX.toFixed(3));
  // and standing still costs only keep-alives
  const before = sam.stats.sent;
  for (let t = 0; t < 4000; t += 1000 / 60) { c.t += 1000 / 60; sam.send(climber({ name: 'Sam', x: 7 })); sam.update(1 / 60); }
  assert.ok(sam.stats.sent - before <= 2, 'still: ' + (sam.stats.sent - before));
});
