// The parkour leaderboard end to end, through a real relay/server.js with a board (smoke.mjs --relay):
//   node tests/smoke.mjs --lane board --port 8164 --relay --query 'mode=parkour&level=peak' --eval tests/parkour-board.eval.js --out <dir>
// Other people's times go on the server first (plain HTTP, as their pages would). Then this page: its first card
// shows the level's board; a climb that ends with a real walk into the trophy brings the prize card with the
// name field; real keys type a name and Enter adds the time; the board comes back with your row picked out, and
// the server has it. Then a second, slower climb under the same name keeps the first time. Every check is PASS
// or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const until = async (fn, ms = 8000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const g = game, pk = g.parkour, run = pk.run, me = g.localPlayer, b = me.body, C = pk.course, level = pk.level;
const r1 = v => Math.round(v * 10) / 10;
const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
async function click(el) { const [x, y] = centre(el); await __input('move', x, y, 4); await __input('down'); await sleep(40); await __input('up'); await sleep(120); }
const btn = (root, text) => [...root.querySelectorAll('button')].find(x => x.textContent.trim() === text);
const face = (x, z) => { me.yaw = Math.atan2(-(x - b.pos.x), -(z - b.pos.z)); me.pitch = -0.1; };
const api = location.origin + '/relay/board';
const post = body => fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
for (const k of ['memory-game-board-seen-v1', 'memory-game-board-pending-v1', 'memory-game-name']) localStorage.removeItem(k);

check('board: this level, its own board key and ghost room', g.launch.level === level.key && g.config.parkour.room === level.room && g.config.parkour.bestKey === level.bestKey, { level: level.key, room: g.config.parkour.room });
const url = await pk.board.url;
check('board: found beside the relay on this server', url === api, url);

// ---- other people's times, then this page's first card shows them
const others = [['Ada', level.floor + 30.25], ['Bo', level.floor + 70], ['Cy', level.floor + 95.5]];
for (const [name, time] of others) await post({ level: level.key, name, time });
g.menus.showTitle({ canContinue: false, launch: g.launch });
const first = document.querySelector('#ui > .lh-menu .lh-card--level');
const shown = await until(() => first.querySelectorAll('.pk-board-row').length === 3 && first.querySelector('.pk-board').dataset.state === 'ok', 6000);
const rows = [...first.querySelectorAll('.pk-board-row')].map(r => r.textContent);
check('first card: the level, its difficulty, and its board with the others\' times fastest first', !!shown && first.textContent.includes(level.name) && first.textContent.includes(level.difficulty)
  && rows[0].startsWith('1Ada') && rows[2].startsWith('3Cy'), rows);
check('first card: the other climbs to go to', [...first.querySelectorAll('.lh-level--small')].map(x => x.dataset.level).sort().join() === ['island', 'peak', 'fair'].filter(k => k !== level.key).sort().join());
await sleep(500);
await shot('board-01-first-card');
await click(btn(first, 'Begin the climb'));
await until(() => g.mode === 'play', 3000);

// ---- a climb that ends with a real walk into the trophy: the prize card asks for a name
async function climbTo(seconds) {
  pk.restart();
  const s = C.path[C.path.length - 1], t = C.trophy;
  run.state = 'running'; run.time = seconds; run.checkpoint = C.checkpoints.length;     // as if climbed in `seconds`
  b.pos.x = (s.x0 + s.x1 + 1) / 2; b.pos.y = s.top; b.pos.z = (s.z0 + s.z1 + 1) / 2; b.vel.x = b.vel.y = b.vel.z = 0;
  face(t.x, t.z);
  await sleep(200);
  await __input('keydown', 'KeyW');
  const done = await until(() => run.state === 'done', 5000, 16);
  await __input('keyup', 'KeyW');
  const card = await until(() => g.mode === 'prize' && pk.ui.prizeCard, 5000);
  return { done, card, time: run.time };
}
const mine = level.floor + 50.04;
let { done, card, time: finished } = await climbTo(mine);
check('finish: a real walk into the trophy, not helped by a teleport', !!done && !run.assisted, { state: run.state, assisted: run.assisted });
const field = card && card.querySelector('.pk-entry-name');
check('prize card: a name field (empty: no name yet), "Add my time", and the board beside it', !!field && field.value === '' && !!btn(card, 'Add my time') && !!card.querySelector('.pk-board'));
await until(() => card.querySelectorAll('.pk-board-row').length === 3, 5000);
await sleep(600);
await shot('board-02-prize-card');

// an empty name is refused in words; then real keys type one, and Enter adds it
await click(btn(card, 'Add my time'));
check('prize card: no name, no time on the board', card.querySelector('.pk-entry-msg').textContent.includes('Write a name') && field.classList.contains('is-wrong'));
await click(field);
await __input('type', 'Sam R');
check('prize card: typing a name with R in it does not restart the climb', field.value === 'Sam R' && run.state === 'done' && g.mode === 'prize', { value: field.value, state: run.state });
await __input('keydown', 'Enter'); await __input('keyup', 'Enter');
const placed = await until(() => card.querySelector('.pk-entry.is-done') && card.querySelector('.pk-board-row.is-you'), 6000);
const msg = card.querySelector('.pk-entry-msg').textContent;
const youRow = card.querySelector('.pk-board-row.is-you');
check('prize card: added: "#2 of 4", and the board with your row picked out', !!placed && msg === 'You are #2 of 4 on the leaderboard.' && youRow.textContent.startsWith('2Sam R'), { msg, you: youRow && youRow.textContent });
check('prize card: the name is remembered for next time', localStorage.getItem('memory-game-name') === 'Sam R');
const server = await fetch(api + '?level=' + level.key + '&name=sam%20r').then(r => r.json());
check('server: has the time, to the hundredth', server.you && server.you.rank === 2 && Math.abs(server.you.time - Math.round(finished * 100) / 100) < 1e-9 && server.count === 4, server.you);
await sleep(500);
await shot('board-03-added');

// ---- a slower climb under the same name keeps the first time
await click(btn(card, 'Climb again'));
await until(() => g.mode === 'play', 2000);
({ done, card } = await climbTo(level.floor + 80));
const field2 = card.querySelector('.pk-entry-name');
check('second climb: the name is offered again', !!field2 && field2.value === 'Sam R', field2 && field2.value);
await click(btn(card, 'Add my time'));
await until(() => card.querySelector('.pk-entry.is-done'), 6000);
const msg2 = card.querySelector('.pk-entry-msg').textContent;
check('second climb: slower, so the board keeps the faster time', msg2.startsWith("Sam R's best on the leaderboard is still") && msg2.includes('(#2)'), msg2);
const after = await fetch(api + '?level=' + level.key).then(r => r.json());
check('server: still four climbers, one row for Sam R', after.count === 4 && after.entries.filter(e => e.name === 'Sam R').length === 1, after.entries.map(e => e.name));
await shot('board-04-slower');
await click(btn(card, 'Fly around'));

// ---- the story title's Parkour button: the three climbs, each with its difficulty, your best where you have one
{
  const nav = g.menus.navigate;
  let went = null;
  g.menus.navigate = u => { went = u; };
  g.menus.showTitle({ canContinue: false });
  const menu = document.querySelector('#ui > .lh-menu');
  await click(btn(menu, 'Parkour'));
  const climbs = [...menu.querySelectorAll('.lh-levels .lh-level')];
  check('title: three climbs with their difficulty, and your best on this one', climbs.length === 3 && climbs.every(x => x.querySelector('.lh-level-tag'))
    && !!menu.querySelector(`.lh-level[data-level="${level.key}"] .lh-level-best`), climbs.map(x => x.textContent));
  await sleep(600);
  await shot('board-05-title-climbs');
  await click(menu.querySelector('.lh-level[data-level="fair"]'));
  check('title: a climb goes to its own page', !!went && new URL(went).searchParams.get('level') === 'fair', went);
  g.menus.navigate = nav;
}

return { pass: log.filter(l => l.startsWith('PASS')).length, fail: log.filter(l => l.startsWith('FAIL')).length, log };
