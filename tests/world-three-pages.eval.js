// Three players in the shared world that relay/server.js runs, in one headless Chrome. The world server is
// started on its own, a little late, so the first page meets a sleeping server:
//   (sleep 25; node relay/server.js --port 8150 --host 127.0.0.1 --data <dir>) &
//   node tests/smoke.mjs --lane world5 --port 8149 --out <dir> --eval tests/world-three-pages.eval.js
// This page is a plain static page (smoke's own server: like GitHub Pages, no relay of its own). Three pages
// in iframes reach the world with &relay=ws://127.0.0.1:8150/relay:
//   Ada and Bo come in by name from the title card (Multiplayer, the name, Enter), Cy by an old ?mode=join link;
//   Ada waits on "Waking the shared world..." until the server is up and then gets in by herself;
//   they build and see each other; Ada reloads and keeps her satchel; every page leaves, and a new one finds
//   the builds still there: the world went on with no browser hosting it.
// (The iframes share one localStorage, where three browsers would each have their own: the eval puts Ada's
// remembered name back before her reload, as her own browser would have it.)
const RELAY = 'ws://127.0.0.1:8150/relay';
const log = [];
const check = (name, ok, extra) => { log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); return ok; };
const until = async (fn, ms = 10000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = await fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const gameIn = f => (f.contentWindow && f.contentWindow.__game) || null;
const cardText = f => { const el = f.contentDocument && f.contentDocument.querySelector('.lh-menu'); return el && !el.hidden ? el.textContent : ''; };
const buttonIn = (f, text) => [...f.contentDocument.querySelectorAll('.lh-menu button')].find(b => b.textContent.trim() === text) || null;
const frames = [];
const place = (f, slot) => {
  f.style.cssText = slot === 'full' ? 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:#fff'
    : 'position:fixed;top:20px;left:' + (10 + slot * 425) + 'px;width:415px;height:300px;border:2px solid #4f3f35;z-index:1000;background:#fff';
};
function frame(query, slot) {
  const f = document.createElement('iframe');
  f.src = '/?debug&relay=' + encodeURIComponent(RELAY) + (query ? '&' + query : '');
  place(f, slot);
  document.body.appendChild(f);
  frames.push(f);
  return f;
}
// From the title card: Multiplayer, the name, Enter the shared world. Resolves the shared world's game.
async function enterByName(f, name, picture) {
  const title = await until(() => { const g = gameIn(f); return g && g.mode === 'title' && buttonIn(f, 'Multiplayer') && g; }, 40000);
  if (!title) return null;
  buttonIn(f, 'Multiplayer').click();
  const field = await until(() => f.contentDocument.querySelector('#lh-name'), 3000);
  if (!field) return null;
  field.value = name;
  if (picture) { await sleep(400); await shot(picture); }
  f.contentDocument.querySelector('.lh-joinform button[type=submit]').click();
  return until(() => { const g = gameIn(f); return g && g !== title && g.launch.mode === 'multiplayer' && g; }, 20000);
}
const keyOf = (g, id) => (g.items.itemOfBlock ? g.items.itemOfBlock(id) : String(id));
// Air cells at the player's feet 2 or 3 blocks off, on solid ground.
function cellsBy(g) {
  const p = g.localPlayer.body.pos, out = [];
  const fx = Math.floor(p.x), fy = Math.floor(p.y), fz = Math.floor(p.z);
  for (const [dx, dz] of [[0, -2], [2, 0], [-2, 0], [0, 2], [0, -3], [3, 0], [-3, 0], [0, 3], [2, 2], [-2, -2]]) {
    const x = fx + dx, z = fz + dz;
    if (g.world.get(x, fy, z) === 0 && g.world.get(x, fy + 1, z) === 0 && g.world.get(x, fy - 1, z) !== 0) out.push({ x, y: fy, z });
  }
  return out;
}

// ================================================================ a static page asks quietly whether it has a relay
const { hasOwnRelay } = await import('/src/net/transport.js');
check('static page: it has no relay of its own, and asking did not 404', (await hasOwnRelay()) === false
  && !performance.getEntriesByType('resource').some(r => r.responseStatus === 404), performance.getEntriesByType('resource').filter(r => r.responseStatus >= 400).map(r => r.name));

// ================================================================ Ada meets a sleeping server
const adaF = frame('', 'full');
let ada = await enterByName(adaF, 'Ada', 'three-00-name');
check('Ada: Multiplayer on the title card asks her name and opens the shared world', !!ada && ada.launch.mode === 'multiplayer' && !/name=/.test(adaF.contentWindow.location.search),
  ada ? { url: adaF.contentWindow.location.search } : null);
const waking = await until(() => gameIn(adaF) && gameIn(adaF).menus && gameIn(adaF).menus.current === 'waking', 15000);
check('Ada: the server is asleep, so the page says the shared world is waking', !!waking, { card: cardText(adaF), status: gameIn(adaF) && gameIn(adaF).net && gameIn(adaF).net.status });
if (waking) { await sleep(900); await shot('three-01-waking'); }
ada = await until(() => { const g = gameIn(adaF); return g && g.mode === 'title' && g.net.status === 'open' && g; }, 90000, 250);
check('Ada: gets in by herself once the server is up', !!ada, ada ? undefined : { card: cardText(adaF) });
if (!ada) { for (const f of frames) f.remove(); return log; }
check('Ada: named Ada, a client of room WORLD, never a host', ada.localPlayer.name === 'Ada' && ada.net.role === 'client' && ada.net.room === 'WORLD' && ada.net.name === 'Ada');
check('Ada: the first card says who she is', /The shared world/.test(cardText(adaF)) && /You are Ada/.test(cardText(adaF)), cardText(adaF));
await sleep(900);
await shot('three-02-ada-card');
place(adaF, 0);

// ================================================================ Bo by name, Cy by an old link
const boF = frame('', 1);
const bo = await enterByName(boF, 'Bo');
const boIn = bo && await until(() => bo.mode === 'title' && bo.net.status === 'open', 30000);
const cyF = frame('mode=join&room=ABCD&name=Cy', 2);
const cy = await until(() => { const g = gameIn(cyF); return g && g.mode === 'title' && g.net.status === 'open' && g; }, 40000);
check('Bo: comes in by name from the title card', !!boIn && bo.localPlayer.name === 'Bo');
check('Cy: an old ?mode=join&room= link lands in the same world', !!cy && cy.launch.mode === 'multiplayer' && cy.localPlayer.name === 'Cy');
if (!boIn || !cy) { for (const f of frames) f.remove(); return log; }
const all = [ada, bo, cy];
check('everyone: every page is a client; nobody hosts', all.every(g => g.net.role === 'client' && !g.net.players.some(p => p.host)));
check('everyone: each page lists all three', !!await until(() => all.every(g => g.net.players.map(p => p.name).sort().join() === 'Ada,Bo,Cy'), 5000), all.map(g => g.net.players.map(p => p.name)));
check('Ada: her card counts the others', !!await until(() => /2 other people are here/.test(cardText(adaF)), 3000), cardText(adaF));
for (const g of all) g.debugPlay();

// ================================================================ build and see each other
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
check('everyone: the same world', same(ada.world.data, bo.world.data) && same(bo.world.data, cy.world.data));
const seen = await until(() => all.every(g => all.filter(o => o !== g).every(o => { const m = g.entities.get('player:' + o.net.id); return m && Math.hypot(m.body.pos.x - o.localPlayer.body.pos.x, m.body.pos.z - o.localPlayer.body.pos.z) < 0.5; })), 6000);
check('everyone: sees the other two where they stand', !!seen);
ada.authority.setSlot('local', 0, 'gold_block'); ada.authority.selectSlot('local', 0);
const base = cellsBy(ada).find(c => ada.authority.placeBlock('local', c.x, c.y, c.z, 'gold_block'));
let tower = null;
if (base) {
  tower = base;
  await until(() => bo.world.get(base.x, base.y, base.z) === ada.world.get(base.x, base.y, base.z), 3000);
  ada.authority.placeBlock('local', base.x, base.y + 1, base.z, 'gold_block');
}
const gold = ada.items.blockOf('gold_block');
check('Ada builds: Bo and Cy see her gold', !!tower && !!await until(() => [bo, cy].every(g => g.world.get(tower.x, tower.y, tower.z) === gold && g.world.get(tower.x, tower.y + 1, tower.z) === gold), 4000), tower);
bo.authority.setSlot('local', 0, 'bricks'); bo.authority.selectSlot('local', 0);
const brick = cellsBy(bo).find(c => bo.authority.placeBlock('local', c.x, c.y, c.z, 'bricks'));
check('Bo builds: Ada and Cy see his brick', !!brick && !!await until(() => [ada, cy].every(g => g.world.get(brick.x, brick.y, brick.z) === bo.items.blockOf('bricks')), 4000), brick);
// Ada looks at Bo, for the picture
const bp = bo.localPlayer.body.pos, ap = ada.localPlayer.body.pos;
ada.localPlayer.yaw = Math.atan2(-(bp.x - ap.x), -(bp.z - ap.z)); ada.localPlayer.pitch = -0.1;
await sleep(800);
await shot('three-03-building');

// ================================================================ Ada reloads and keeps her satchel
ada.authority.setSlot('local', 6, 'bookshelf');
await sleep(500);                                                       // reaches the server
const t0 = bo.time.t;
adaF.contentWindow.localStorage.setItem('memory-game-name', 'Ada');      // her own browser's memory
adaF.contentWindow.location.reload();
const ada2 = await until(() => { const g = gameIn(adaF); return g && g !== ada && g.mode === 'title' && g.net.status === 'open' && g; }, 40000, 100);
check('Ada: back after a reload, as Ada', !!ada2 && ada2.localPlayer.name === 'Ada', ada2 && ada2.localPlayer.name);
check('Ada: keeps her satchel', !!ada2 && ada2.localPlayer.inventory.slots[6] === 'bookshelf' && ada2.localPlayer.inventory.slots[0] === 'gold_block',
  ada2 && ada2.localPlayer.inventory.slots.slice(0, 9));
check('Ada: and the world she left', !!ada2 && !!tower && ada2.world.get(tower.x, tower.y + 1, tower.z) === gold);
check('the world goes on while Ada is away: time runs for Bo with no browser hosting', bo.time.t > t0, { t0, t: bo.time.t });
if (ada2) { ada2.debugPlay(); await sleep(600); }
await shot('three-04-after-reload');

// ================================================================ everyone leaves; the world stays
for (const f of frames.splice(0)) f.remove();
await sleep(2500);
const dF = frame('mode=multiplayer&name=Dee', 'full');
const dee = await until(() => { const g = gameIn(dF); return g && g.mode === 'title' && g.net.status === 'open' && g; }, 40000);
check('Dee, alone later: the builds are still there, kept by the server', !!dee && !!tower && dee.world.get(tower.x, tower.y + 1, tower.z) === gold && dee.world.get(brick.x, brick.y, brick.z) === dee.items.blockOf('bricks'));
check('Dee: nobody else is here', !!dee && /Nobody else is here/.test(cardText(dF)), cardText(dF));
await sleep(900);
await shot('three-05-alone-later');
for (const f of frames.splice(0)) f.remove();
check('no request on these pages answered 404', !performance.getEntriesByType('resource').some(r => r.responseStatus === 404));
return log;
