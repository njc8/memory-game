// Smoke eval for the title and the creature names (body of an async function: game, sleep, shot). The
// title's mode picker and join form, the host and join first cards, the room code on pause, the creature
// name card and a name floating above a sheep. Prints the URLs the buttons asked for and the per-frame
// cost of the story pages and the floating words.
//   node tests/smoke.mjs --lane J --port 8202 --out /private/tmp/claude-501/gallery-J/shots --eval tests/ui-story.eval.js
const out = { nav: [], checks: {}, cost: {} };
const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];
const click = el => { if (!el) throw new Error('nothing to click'); el.click(); };
const byText = (sel, text) => $$(sel).find(b => b.textContent.trim() === text);
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const toTitle = () => { const prev = game.mode; game.mode = 'title'; game.bus.emit('mode', { mode: 'title', prev }); };
game.menus.navigate = url => out.nav.push(url.replace(location.origin, ''));

// ---------------------------------------------------------------- title: the mode picker
toTitle();
game.menus.showTitle({ canContinue: false, launch: { mode: 'story' } });
await sleep(700);
await shot('j-01-title-picker');
out.checks.picker = $$('.lh-menu .lh-stack button').map(b => b.textContent);
click(byText('.lh-menu button', 'Multiplayer'));
await sleep(350);
await shot('j-02-title-multiplayer');
out.checks.multi = $$('.lh-menu .lh-stack > button').map(b => b.textContent);
click(byText('.lh-menu button', 'Host a world'));
click(byText('.lh-menu button', 'Join a world'));
await sleep(350);
click($('.lh-joinform button[type=submit]'));
await sleep(250);
out.checks.emptyJoin = { msg: $('.lh-joinform-msg').textContent, focused: document.activeElement && document.activeElement.id, nav: out.nav.length };
await shot('j-03-join-form-empty');
type($('#lh-room'), 'qz7p');
type($('#lh-name'), 'Sam');
await sleep(150);
await shot('j-04-join-form-filled');
click($('.lh-joinform button[type=submit]'));
click(byText('.lh-menu button', 'Back'));
await sleep(200);
click(byText('.lh-menu button', 'Back'));
await sleep(200);
out.checks.backToPicker = $$('.lh-menu .lh-stack button').map(b => b.textContent);

// a saved story: Story asks whether to return or start over
game.menus.showTitle({ canContinue: true, launch: { mode: 'story' } });
await sleep(300);
click(byText('.lh-menu button', 'Story'));
await sleep(300);
await shot('j-05-title-story-saved');
out.checks.storySaved = $$('.lh-menu .lh-stack > button').map(b => b.textContent);

// the first card of a hosted and a joined page
game.menus.showTitle({ canContinue: false, launch: { mode: 'host', room: 'QZ7P', name: 'Host' } });
await sleep(500);
await shot('j-06-launch-host');
out.checks.host = $('.lh-menu .lh-card').innerText.replace(/\s+/g, ' ');
click(byText('.lh-menu button', 'Back to the title'));
game.menus.showTitle({ canContinue: false, launch: { mode: 'join', room: 'QZ7P', name: 'Sam' } });
await sleep(500);
await shot('j-07-launch-join');
out.checks.join = $('.lh-menu .lh-card').innerText.replace(/\s+/g, ' ');

// the pause card of a hosted game shows its room code
const realNet = game.net;
game.net = { role: 'host', room: 'QZ7P', players: new Map(), status: 'open', update() {} };
game.menus.showPause();
await sleep(500);
await shot('j-08-pause-host');
out.checks.pause = $('.lh-menu .lh-card').innerText.replace(/\s+/g, ' ');
game.net = realNet;
game.menus.hideAll();
game.debugPlay();

// (the story's own pages, the goal line, the thought and Things to do, are proved by tests/story-ui.eval.js)
const realStory = game.story;
const me = game.localPlayer, keepT = game.time.t, keepSpeed = game.time.speed;
const keepCtl = game.controller.update;
const W = game.world, sp = W.spawn;

// per-frame cost of the story pages while idle in play
const timeIt = async (obj, key, ms) => {
  const f = obj[key], samples = [];
  obj[key] = function (...a) { const t0 = performance.now(); const r = f.apply(this, a); samples.push(performance.now() - t0); return r; };
  await sleep(ms);
  obj[key] = f;
  samples.sort((a, b) => a - b);
  return { median: +samples[samples.length >> 1].toFixed(3), p95: +samples[Math.floor(samples.length * 0.95)].toFixed(3), max: +samples[samples.length - 1].toFixed(3), n: samples.length };
};
out.checks.storyUi = !!(game.storyUi && !game.storyUi.isStub);
out.cost.storyUi = await timeIt(game.storyUi, 'update', 2000);

// ---------------------------------------------------------------- naming a sheep, and its name in the air
// Names float over the island: the story (v2 starts in the office) holds still while the island shows.
const storyUpdate = realStory && realStory.update;
if (realStory && !realStory.isStub) realStory.update = () => {};
const keepLayer = game.layer;
game.layer = 'game';
game.debugPlay();
// Out under the open sky (the story starts inside the cabin): a flat patch where a sheep 5 blocks ahead
// stands level with us, looking west.
let spot = null;
for (let d = 14; d < 90 && !spot; d += 3) for (const dz of [0, 9, -9, 18, -18]) {
  const x = Math.floor(sp.x) + d, z = Math.floor(sp.z) + dz, t0 = W.topY(x, z);
  let flat = t0 > W.sea;
  for (let i = 1; i <= 6 && flat; i++) flat = Math.abs(W.topY(x - i, z) - t0) <= 0;
  if (flat) { spot = { x, z, y: t0 + 1 }; break; }
}
out.checks.spot = spot;
Object.assign(me.body.pos, { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 });
me.yaw = Math.PI / 2; me.pitch = -0.08;
let sheep = game.entities.spawn('sheep', spot.x - 4.5, spot.y, spot.z + 0.5, { yaw: -0.4 });
if (sheep) sheep.puppet = true;
await sleep(500);
if (!game.authority.nameEntity) {
  out.checks.nameEntityStubbed = true;
  game.authority.nameEntity = (pid, id, name) => { const e = game.entities.list.find(x => x.id === id); if (!e) return false; e.name = name; game.bus.emit('entity:named', { id, type: e.type, name, by: pid }); return true; };
}
game.openOverlay('name');
out.checks.opened = game.notes.openNameEditor(sheep.id);
await sleep(400);
type($('.lh-name-input'), 'Dolly');
await sleep(200);
await shot('j-30-name-card');
click(byText('.lh-namer button', 'Name it'));
await sleep(150);
out.checks.named = sheep.name;
out.checks.modeAfterName = game.mode;
game.debugPlay();
await sleep(1200);
await shot('j-31-floating-name');
out.checks.nameShown = $$('.lh-name').some(n => +n.style.opacity > 0.5 && n.textContent === 'Dolly');
out.cost.notes = await timeIt(game.notes, 'update', 2000);
// Esc-style close through the overlay path, then the sign editor still works
game.openOverlay('name'); game.notes.openNameEditor(sheep.id); await sleep(100);
game.closeOverlay(); await sleep(100);
out.checks.closedByOverlay = !game.notes.isOpen;
game.debugPlay();

game.controller.update = keepCtl;
game.time.t = keepT; game.time.speed = keepSpeed;
game.story = realStory;
if (realStory && storyUpdate) realStory.update = storyUpdate;
game.layer = keepLayer;
return out;
