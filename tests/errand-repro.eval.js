// Lane errand (phase 5): the errands as they were before this lane, played as a player would, for
//   node tests/smoke.mjs --lane errand5 --port 8144 --eval tests/errand-repro.eval.js --out <dir>
// Real keys and real mouse presses (smoke.mjs __input); drag-look, since a smoke page has no pointer lock.
// It records what the room does and says at each step (it checks nothing: it is the "before").
const notes = [];
const note = (what, v) => notes.push(what + (v !== undefined ? ' ' + JSON.stringify(v) : ''));
const g = game, w = g.walker, cin = g.cinema, O = g.office, cv = document.getElementById('game');
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => { const t0 = performance.now(); for (;;) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (performance.now() - t0 > ms) return null; await frame(); } };
const r2 = v => +Number(v).toFixed(2);
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
const onRoom = () => { for (const [x, y] of [[640, 400], [900, 520], [330, 200]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return [640, 400]; };
const click = async () => { const [x, y] = onRoom(); await __input('move', x, y); await __input('down'); await sleep(40); await __input('up'); await sleep(60); };
const heard = [];
for (const t of ['office:use', 'desktop:task', 'errand:haunt', 'errand:printed', 'errand:shredded', 'errand:sent']) g.bus.on(t, e => heard.push(t + ' ' + JSON.stringify(e && { name: e.name, kind: e.kind, done: e.done })));
const said = () => { const el = document.querySelector('.os-say'); return el && !el.hidden ? el.textContent : ''; };
const hudLabel = () => [...document.querySelectorAll('.lh-hud [class*="use"], .lh-hud [class*="label"]')].map(e => e.textContent).filter(Boolean);
const thingOf = kind => (O.things || []).find(t => t.kind === kind) || null;
const middle = t => ({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2 });
const B = O.bounds, HW = g.config.player.halfWidth;

// the floor as a quarter-metre grid, the furniture grown by the body's half width; a breadth-first way round it
const RES = 0.25, GROW = HW + 0.1;
const nx = Math.ceil((B.x1 - B.x0) / RES), nz = Math.ceil((B.z1 - B.z0) / RES);
const boxes = ((O.ground && O.ground.boxes) || []).filter(q => q.y0 < B.floorY + 1.8 && q.y1 > B.floorY + 0.01);
const pointOf = (ix, iz) => ({ x: B.x0 + (ix + 0.5) * RES, z: B.z0 + (iz + 0.5) * RES });
const open = new Uint8Array(nx * nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const { x, z } = pointOf(ix, iz);
  let ok = x >= B.x0 + GROW && x <= B.x1 - GROW && z >= B.z0 + GROW && z <= B.z1 - GROW;
  for (const q of boxes) if (ok && x > q.x0 - GROW && x < q.x1 + GROW && z > q.z0 - GROW && z < q.z1 + GROW) ok = false;
  open[iz * nx + ix] = ok ? 1 : 0;
}
const nearestOpen = (x, z) => { let best = -1, bd = Infinity; for (let i = 0; i < open.length; i++) { if (!open[i]) continue; const p = pointOf(i % nx, Math.floor(i / nx)), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i; } } return best; };
function routeTo(x, z) {
  const from = nearestOpen(w.pos.x, w.pos.z), to = nearestOpen(x, z);
  const prev = new Int32Array(open.length).fill(-1), queue = [from];
  prev[from] = from;
  for (let h = 0; h < queue.length && prev[to] < 0; h++) {
    const i = queue[h], ix = i % nx, iz = Math.floor(i / nx);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jz * nx + jx;
      if (!open[j] || prev[j] >= 0) continue;
      if (dx && dz && (!open[iz * nx + jx] || !open[jz * nx + ix])) continue;
      prev[j] = i; queue.push(j);
    }
  }
  if (prev[to] < 0) return null;
  const path = [];
  for (let i = to; i !== from; i = prev[i]) path.push(pointOf(i % nx, Math.floor(i / nx)));
  return path.reverse();
}
async function walkTo(x, z, stop = 1.2) {
  const path = routeTo(x, z);
  if (!path) return false;
  const t0 = performance.now();
  await __input('keydown', 'KeyW');
  for (const p of path) {
    while (Math.hypot(p.x - w.pos.x, p.z - w.pos.z) >= 0.18 && Math.hypot(x - w.pos.x, z - w.pos.z) >= stop) {
      w.yaw = Math.atan2(-(p.x - w.pos.x), -(p.z - w.pos.z)); w.pitch = 0;
      await frame();
      if (performance.now() - t0 > 30000) { await __input('keyup', 'KeyW'); return false; }
    }
    if (Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
  }
  await __input('keyup', 'KeyW');
  await sleep(250);
  return true;
}
// turn toward a thing at eye level (as a person walking up to it would), then look at it
async function arrive(t) {
  const m = middle(t);
  w.yaw = Math.atan2(-(m.x - w.pos.x), -(m.z - w.pos.z)); w.pitch = 0;
  await frame(); await frame();
  const level = w.target ? w.target.kind : null;
  await cin.lookAt(m, 0.35); await sleep(100);
  const dist = Math.hypot(m.x - w.pos.x, m.z - w.pos.z);
  // how far down the view must turn before the crosshair first meets it, from where you stand
  let firstPitch = null;
  for (let p = 0; p >= -1.2; p -= 0.02) {
    const d = { x: -Math.sin(w.yaw) * Math.cos(p), y: Math.sin(p), z: -Math.cos(w.yaw) * Math.cos(p) };
    const e = w.eye, q = t;
    // a ray-box test like walker.rayBox
    let t0 = 0, t1 = 2.5, ok = true;
    for (const ax of ['x', 'y', 'z']) {
      const lo = q[ax + '0'], hi = q[ax + '1'];
      if (Math.abs(d[ax]) < 1e-9) { if (e[ax] < lo || e[ax] > hi) ok = false; continue; }
      let a = (lo - e[ax]) / d[ax], b = (hi - e[ax]) / d[ax]; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false;
    }
    if (ok) { firstPitch = r2(p * 180 / Math.PI); break; }
  }
  return { levelTarget: level, target: w.target && w.target.kind, distance: r2(dist), pitchDeg: r2(w.pitch * 180 / Math.PI), firstPitchDeg: firstPitch, hud: hudLabel(), aim: document.querySelector('.lh-hud') && document.querySelector('.lh-hud').dataset.aim };
}

// ---------------------------------------------------------------- the office, the director held still
if (g.story.state.step === 'start' || g.story.state.step === 'opening') { await until(() => g.story.state.step === 'opening', 3000); g.story.debug.skip(); }
await until(() => g.story.state.step === 'office' && !w.locked && !cin.active, 8000);
const storyUpdate = g.story.update;
g.story.update = () => {};
await sleep(300);
note('errand module', { stub: !!(O.errand && O.errand.isStub), prompt: O.errand && O.errand.prompt, busy: O.errand && O.errand.busy });

// 1. the print errand on the computer
g.desktop.nextTask('print');
await sleep(900);
const win = g.desktop.debug.current && g.desktop.debug.current.el;
note('1. the print window', { text: win && win.textContent.replace(/\s+/g, ' ').trim(), buttons: win ? [...win.querySelectorAll('button')].map(b => b.textContent) : [] });
note('1. errand prompt with print up', O.errand && O.errand.prompt);
await shot('r01-print-window');

// 2. up, and to the printer
await key('KeyW');
await until(() => cin.afoot, 3000); await sleep(200);
await shot('r02-standing');
const printer = thingOf('printer'), shredder = thingOf('shredder');
await walkTo(middle(printer).x, middle(printer).z, 1.25);
await shot('r03-at-the-printer');
note('2. at the printer', await arrive(printer));
await shot('r04-printer-under-the-crosshair');
await click(); await sleep(400);
note('2. used the printer with the print errand up', { said: said(), task: g.desktop.task, heard: heard.splice(0) });
await shot('r05-used-the-printer');
await sleep(1600);
note('2. a moment later, still standing', { task: g.desktop.task, prompt: O.errand && O.errand.prompt });

// 3. to the shredder
await walkTo(middle(shredder).x, middle(shredder).z, 1.1);
note('3. at the shredder', await arrive(shredder));
await shot('r06-shredder-under-the-crosshair');
await click(); await sleep(400);
note('3. used the shredder', { said: said(), task: g.desktop.task, heard: heard.splice(0) });
await shot('r07-used-the-shredder');

// 4. back to the chair
const chair = thingOf('chair');
await walkTo(middle(chair).x, middle(chair).z, 1.0);
await arrive(chair); await click();
await until(() => w.posture === 'seated' && !cin.active, 5000); await sleep(1800);
note('4. seated again', { task: g.desktop.task, prompt: O.errand && O.errand.prompt });
await shot('r08-seated');

// 5. shred now that it is on the computer: up again, across the floor
if (g.desktop.task && g.desktop.task.name === 'shred') {
  await key('KeyW'); await until(() => cin.afoot, 3000);
  await walkTo(middle(shredder).x, middle(shredder).z, 1.1);
  await arrive(shredder); await click(); await sleep(400);
  note('5. used the shredder with shred up', { said: said(), task: g.desktop.task, heard: heard.splice(0) });
  await shot('r09-shredded');
  await walkTo(middle(chair).x, middle(chair).z, 1.0);
  await arrive(chair); await click();
  await until(() => w.posture === 'seated' && !cin.active, 5000);
}
g.story.update = storyUpdate;

// ---------------------------------------------------------------- 6. the live story at stretch 2
g.story.debug.goto(2);
await until(() => g.story.state.step === 'office' && !cin.active, 8000);
const t2 = performance.now();
const up = await until(() => g.desktop.task && g.desktop.task.name === 'print', 20000);
note('6. stretch 2: print came up after (s)', { up: !!up, seconds: r2((performance.now() - t2) / 1000), haunted: O.errand && O.errand.haunted });
await sleep(600);
await shot('r10-stretch2-print');
await key('KeyW'); await until(() => cin.afoot, 3000);
await walkTo(middle(printer).x, middle(printer).z, 1.25);
note('6. stretch 2 at the printer', await arrive(printer));
await click(); await sleep(500);
note('6. used it', { said: said(), step: g.story.state.step, heard: heard.splice(0) });
const arrived = await until(() => g.story.state.step !== 'office', 15000);
note('6. after', { step: g.story.state.step, arrived: !!arrived });
await sleep(2500);
await shot('r11-stretch2-arrival');
return notes;
