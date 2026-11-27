// Two players through the real relay, in one headless Chrome:
//   node tests/smoke.mjs --lane M1 --port 8205 --relay --query 'mode=host&name=Ada' --eval tests/net-two-pages.eval.js --out <dir>
// This page is the host (left half); a client page joins its room in an iframe (right half). Both talk to
// relay/server.js over WebSockets at /relay on the same origin, exactly as two laptops would.
// Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => { log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); return ok; };
const until = async (fn, ms = 10000, every = 25) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const keyOf = (g, id) => (g.items.itemOfBlock ? g.items.itemOfBlock(id) : String(id));
const B = (g, key) => g.items.blockOf(key);
function aim(g, tx, ty, tz) {
  const p = g.localPlayer, ex = p.body.pos.x, ey = p.body.pos.y + g.config.player.eye, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
function stand(g, x, z, yaw) {
  const p = g.localPlayer;
  p.body.pos.x = x + 0.5; p.body.pos.z = z + 0.5; p.body.pos.y = g.world.topY(x, z) + 1;
  p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
  p.yaw = yaw; p.pitch = -0.05;
}
const mouse = (win, target, type, button) => target.dispatchEvent(new win.MouseEvent(type, { button, buttons: button === 0 ? 1 : 2, bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
// Grass at the spawn's height with clear air above (topY skips tall grass and flowers, which would catch the aim).
const flatGround = (g, x, z) => {
  const y = g.world.topY(x, z);
  return y === g.world.topY(g.world.spawn.x | 0, g.world.spawn.z | 0) && keyOf(g, g.world.get(x, y, z)) === 'grass' && g.world.get(x, y + 1, z) === 0 && g.world.get(x, y + 2, z) === 0;
};

// ================================================================ the host (this page)
const host = game;
check('host: launch mode and the real net', host.launch && host.launch.mode === 'host' && host.net && !host.net.isStub && host.net.role === 'host');
await until(() => host.net.status === 'open', 8000);
const room = host.net.room;
check('host: the relay opened a room', host.net.status === 'open' && /^[A-Z]{4}$/.test(room || ''), { status: host.net.status, room, error: host.net.error });
check('host: named from the URL', host.localPlayer.name === 'Ada' && host.net.name === 'Ada');

// Host on the left half, the client page on the right half.
for (const id of ['game', 'ui']) { const el = document.getElementById(id); el.style.right = '50%'; el.style.width = '50%'; }
host.renderer.resize();
const frame = document.createElement('iframe');
frame.style.cssText = 'position:fixed;top:0;right:0;width:calc(50% - 4px);height:100%;border:0;z-index:10';
frame.src = '/?debug&mode=join&room=' + room + '&name=Sam';
const t0 = performance.now();
document.body.appendChild(frame);

// ================================================================ the client joins
let cg = await until(() => { const g = frame.contentWindow && frame.contentWindow.__game; return g && g.mode === 'title' && g; }, 30000, 50);
const joinMs = Math.round(performance.now() - t0);
check('client: boots and joins through the relay', !!cg && cg.net && cg.net.status === 'open', cg ? { status: cg.net.status, error: cg.net.error, joinMs } : 'no game');
if (!cg) return log;
const cw = frame.contentWindow;
check('client: same seed, named Sam, its own id', cg.seed === host.seed && cg.localPlayer.name === 'Sam' && cg.net.id === 'c1', { id: cg.net.id, name: cg.localPlayer.name });
check('client: the authority is the net proxy', cg.authority === cg.net.authority && cg.authority.damagePlayer('local', 5) === false);
check('both: same blocks after the welcome', same(cg.world.data, host.world.data));
check('both: same light after the bulk relight', same(cg.light.sky, host.light.sky) && same(cg.light.block, host.light.block));
check('both: the player list', await until(() => cg.net.players.length === 2 && host.net.players.length === 2) && cg.net.players.map(p => p.name).join() === 'Ada,Sam', cg.net.players);
check('host: holds Sam as a player with everything remembered', host.players.has('c1') && host.players.get('c1').unlocked.size === host.items.ITEMS.length);
check('client: never saves', cg.save.write(cg) === false);
host.debugPlay(); cg.debugPlay();

// Face each other, five steps apart on open grass near the spawn.
const sx = host.world.spawn.x | 0, sz = host.world.spawn.z | 0;
let spot = null;
for (let r = 0; r < 20 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) {
  const x = sx + dx, z = sz + r;
  let ok = true;
  for (let k = -1; k <= 6; k++) for (let w = -1; w <= 1; w++) if (!flatGround(host, x + w, z - k)) ok = false;
  if (ok) spot = { x, z };
}
check('a stretch of open grass to stand on', !!spot, spot);
if (!spot) return log;
stand(host, spot.x, spot.z, 0);                 // faces -z
stand(cg, spot.x, spot.z - 5, Math.PI);         // faces +z, toward the host
const y0 = host.world.topY(spot.x, spot.z);
check('host: sees Sam where Sam stands', await until(() => { const m = host.entities.get('player:c1'); return m && Math.abs(m.body.pos.z - cg.localPlayer.body.pos.z) < 0.3; }, 4000), host.entities.get('player:c1') && host.entities.get('player:c1').body.pos);
check('client: sees the host where the host stands', await until(() => { const m = cg.entities.get('player:host'); return m && Math.abs(m.body.pos.z - host.localPlayer.body.pos.z) < 0.3; }, 4000));
await sleep(600);
await shot('two-01-facing');

// ================================================================ building with the real mouse on the client
// The host's animals wander; clear the ones near this patch so none steps into the aim (the client follows).
for (const e of host.entities.list.slice()) if (e.type !== 'player' && Math.hypot(e.body.pos.x - spot.x, e.body.pos.z - spot.z) < 16) host.entities.remove(e.id);
await until(() => !cg.entities.list.some(e => e.type !== 'player' && Math.hypot(e.body.pos.x - spot.x, e.body.pos.z - spot.z) < 16), 2000);
const canvasC = cw.document.getElementById('game');
const hole = { x: spot.x, y: y0, z: spot.z - 3 };
aim(cg, hole.x + 0.5, hole.y + 0.98, hole.z + 0.5);
await sleep(80);
let tBreak = 0, tHost = 0;
mouse(cw, canvasC, 'mousedown', 0);
await until(() => { if (!tBreak && cg.world.get(hole.x, hole.y, hole.z) === 0) tBreak = performance.now(); if (tBreak && !tHost && host.world.get(hole.x, hole.y, hole.z) === 0) tHost = performance.now(); return tHost; }, 3000, 1);
mouse(cw, canvasC, 'mouseup', 0);
check('client: a held left click breaks the grass at once on its page', tBreak > 0);
check('host: the break reaches the host', tHost > 0, { lagMs: tHost && tBreak ? Math.round(tHost - tBreak) : null });
const brokenLag = tHost && tBreak ? Math.round(tHost - tBreak) : null;

cg.authority.setSlot('local', 0, 'stone_bricks');
cg.authority.selectSlot('local', 0);
const tower = { x: spot.x - 1, y: y0, z: spot.z - 2 };
aim(cg, tower.x + 0.5, tower.y + 0.98, tower.z + 0.5);
await sleep(80);
const aimed = cg.interaction.target;
check('client: aims at the top of the ground', aimed && aimed.kind === 'block' && aimed.x === tower.x && aimed.z === tower.z && aimed.py === tower.y + 1, aimed && { x: aimed.x, y: aimed.y, z: aimed.z, py: aimed.py });
mouse(cw, canvasC, 'mousedown', 2);
const placedHere = await until(() => cg.world.get(tower.x, tower.y + 1, tower.z) === B(cg, 'stone_bricks'), 300, 1);
mouse(cw, canvasC, 'mouseup', 2);
check('client: a right click places the brick at once', !!placedHere, keyOf(cg, cg.world.get(tower.x, tower.y + 1, tower.z)));
check('host: and the host has it', !!await until(() => host.world.get(tower.x, tower.y + 1, tower.z) === B(host, 'stone_bricks'), 3000));
for (let k = 1; k <= 3; k++) host.authority.placeBlock('local', spot.x + 1, y0 + k, spot.z - 2, 'wool_red');
check('client: the host\'s red column arrives', !!await until(() => cg.world.get(spot.x + 1, y0 + 3, spot.z - 2) === B(cg, 'wool_red'), 3000));
check('both: still the same world', await until(() => same(cg.world.data, host.world.data), 3000));

// ================================================================ a sign, a sheep and a little PvP
cg.authority.setSlot('local', 1, 'sign');
const signAt = { x: spot.x - 1, y: y0 + 1, z: spot.z - 3 };
check('client: places a sign', cg.authority.placeBlock('local', signAt.x, signAt.y, signAt.z, 'sign'));
await until(() => keyOf(host, host.world.get(signAt.x, signAt.y, signAt.z)) === 'sign', 3000);
check('client: writes on it', cg.authority.writeNote('local', signAt.x, signAt.y, signAt.z, 'meet at the pond'));
const nkey = signAt.x + ',' + signAt.y + ',' + signAt.z;
check('host: the words arrive, written by Sam', !!await until(() => { const n = host.world.notes.get(nkey); return n && n.text === 'meet at the pond' && n.by === 'Sam'; }, 3000), host.world.notes.get(nkey));
check('client: and come back to Sam\'s page', !!await until(() => cg.world.notes.get(nkey), 3000));

const sheep = host.entities.spawn('sheep', spot.x + 0.5 - 1.5, y0 + 1, spot.z - 2.5 + 0.5);
check('client: the host\'s sheep appears as a puppet', !!await until(() => { const e = cg.entities.get(sheep.id); return e && e.puppet; }, 3000));
check('client: names it', cg.authority.nameEntity('local', sheep.id, 'Woolbert') === true);
check('host: the name is the host\'s now', !!await until(() => sheep.name === 'Woolbert', 3000));
const heard = [];
const offNamed = cg.bus.on('entity:named', e => { if (e.id === sheep.id) heard.push(e); });
check('host: renames it', host.authority.nameEntity('local', sheep.id, 'Woolbert Two') === true);
await until(() => { const e = cg.entities.get(sheep.id); return e && e.name === 'Woolbert Two'; }, 3000);
await sleep(400);
check('client: hears the rename once, with its author', heard.length === 1 && heard[0].by === 'host' && cg.entities.get(sheep.id).name === 'Woolbert Two', heard);
if (offNamed) offNamed();
await sleep(700);
await shot('two-02-built-sign-sheep');

await until(() => host.clock() > (host.players.get('c1').protectedUntil || 0) && host.clock() > (host.localPlayer.protectedUntil || 0), 6000, 100);
const hp0 = host.localPlayer.health;
cg.authority.attackEntity('local', 'player:host');
check('PvP: Sam hits the host', !!await until(() => host.localPlayer.health === hp0 - 1, 3000), { before: hp0, after: host.localPlayer.health });
await sleep(450);
const vz = cg.localPlayer.body.vel.z;
host.authority.attackEntity('local', 'player:c1');
check('PvP: the host hits back and Sam feels it', !!await until(() => cg.localPlayer.health === 19, 3000), { health: cg.localPlayer.health });
check('PvP: Sam is shoved', cg.localPlayer.body.vel.z !== vz || cg.localPlayer.body.vel.y > 0);

// ================================================================ cost per frame, message sizes
const cost = { host: 0, client: 0, frames: 0 };
const hu = host.net.update, cu = cg.net.update;
host.net.update = dt => { const t = performance.now(); hu(dt); cost.host += performance.now() - t; cost.frames++; };
cg.net.update = dt => { const t = performance.now(); cu(dt); cost.client += performance.now() - t; };
await sleep(2000);
host.net.update = hu; cg.net.update = cu;
const playersBytes = JSON.stringify([{ t: 'players', list: host.net.players.map(() => ({ id: 'c12', name: 'Somebody', x: 128.25, y: 31, z: 128.75, yaw: 3.142, pitch: -0.05, held: 'stone_bricks', health: 20, dead: false, sneaking: false })) }]).length;
const entityBytes = JSON.stringify([{ t: 'entities', list: host.entities.snapshot() }]).length;
check('cost: net.update stays small per frame', cost.frames > 30 && cost.host / cost.frames < 0.5 && cost.client / cost.frames < 0.5,
  { frames: cost.frames, hostMs: +(cost.host / cost.frames).toFixed(3), clientMs: +(cost.client / Math.max(1, cost.frames)).toFixed(3) });

// ================================================================ Sam reloads and keeps the satchel
cg.authority.setSlot('local', 4, 'diamond_block');
await until(() => host.players.get('c1').inventory.slots[4] === 'diamond_block', 3000);
frame.remove();
check('host: sees Sam leave', !!await until(() => !host.players.has('c1') && !host.entities.get('player:c1'), 6000));
const frame2 = document.createElement('iframe');
frame2.style.cssText = frame.style.cssText;
frame2.src = '/?debug&mode=join&room=' + room + '&name=Sam';
document.body.appendChild(frame2);
cg = await until(() => { const g = frame2.contentWindow && frame2.contentWindow.__game; return g && g.mode === 'title' && g; }, 30000, 50);
check('client: comes back as Sam with the diamond block in slot 5', !!cg && cg.localPlayer.name === 'Sam' && cg.localPlayer.inventory.slots[4] === 'diamond_block', cg && cg.localPlayer.inventory.slots.slice(0, 9));
if (cg) {
  cg.debugPlay();
  check('client: the world it comes back to is the host\'s', same(cg.world.data, host.world.data) && !!cg.world.notes.get(nkey));
  await sleep(900);
  await shot('two-03-back-again');
}

return { log, fail: log.filter(l => l.startsWith('FAIL')).length, room, joinMs, breakLagMs: brokenLag, cost, playersBytesFor: { players: host.net.players.length, bytes: playersBytes }, entities: { count: host.entities.snapshot().length, bytes: entityBytes } };
