// Smoke eval for lane J (body of an async function: game, sleep, shot). The title's mode picker and join
// form, the host and join first cards, the room code on pause, the story's two pages driven by a fake
// game.story and story:* events (refill, strike-through, ticks, night, balance, the ending card), the
// creature name card and a name floating above a sheep. Prints the URLs the buttons asked for and the
// per-frame cost of the story pages and the floating words.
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

// ---------------------------------------------------------------- the story pages, from a fake engine
const ui = game.storyUi;
out.checks.storyUi = !!(ui && !ui.isStub);
const realStory = game.story;
const st = { phase: 'prologue', items: {}, ticks: 0, inbox: 12, colour: 0 };
game.story = { state: st, update() {}, toJSON: () => st, fromJSON() {} };
const me = game.localPlayer, keepT = game.time.t, keepSpeed = game.time.speed;
game.time.speed = 0; game.time.t = 0.33;
const keepCtl = game.controller.update;
const W = game.world, sp = W.spawn;
await sleep(400);
await shot('j-10-prologue');
const bump = async n => { st.inbox += n; game.bus.emit('story:inbox', { count: st.inbox }); };
await bump(2); await sleep(180);
await shot('j-11-inbox-arriving');
await sleep(800); await bump(2); await sleep(900);
await shot('j-12-inbox-16');
out.checks.inboxText = $('.st-count').textContent;

st.phase = 'outside'; game.time.speed = 0;
game.bus.emit('story:phase', { phase: 'outside' });
await sleep(420);
await shot('j-13-strike-drawing');
await sleep(1800);
await shot('j-14-outside');
const tick = id => { st.items[id] = { done: true, at: game.clock() }; st.ticks++; st.colour = st.ticks / 12; game.bus.emit('story:tick', { id, ticks: st.ticks }); };
tick('punch_tree');
await sleep(200);
await shot('j-15-tick-drawing');
await sleep(600);
tick('name_sheep'); await sleep(500); tick('sunset'); await sleep(500); tick('diamonds'); await sleep(900);
await shot('j-16-four-ticks');
await bump(1); await sleep(800);
out.checks.outsideRows = $$('.st-row').length;

game.time.t = 0.82;
await sleep(1500);
await shot('j-17-night');
game.time.t = 0.33;
await sleep(1200);

for (const id of ['bad_house', 'first_night', 'dig_down', 'tower']) tick(id);
st.phase = 'balanced'; game.bus.emit('story:phase', { phase: 'balanced' });
await sleep(900);
await shot('j-18-balanced');
while (st.inbox > 0) { st.inbox = Math.max(0, st.inbox - 4); game.bus.emit('story:inbox', { count: st.inbox }); await sleep(250); }
st.phase = 'done'; game.bus.emit('story:phase', { phase: 'done' });
await sleep(600);
await shot('j-19-inbox-zero');
await sleep(2400);
await shot('j-20-ending-card');
out.checks.ending = $('.st-end') && !$('.st-end').hidden ? $('.st-end').innerText.replace(/\s+/g, ' ') : null;
await sleep(9000);
out.checks.endingGone = $('.st-end').hidden;
await shot('j-21-done');

// a fresh page loaded mid-story draws its state without animating (no strike being drawn, no card)
const { createStoryUi } = await import('/src/ui/story-ui.js');
out.checks.loadSnap = await (async () => {
  const ui2 = createStoryUi(game);
  ui2.update(0.016);
  const el = ui2.el, ok = el.classList.contains('is-out') && el.dataset.phase === 'done' && el.querySelectorAll('.st-item[data-done=true]').length === 8;
  el.remove();
  return ok;
})();

// per-frame cost while idle in play
const timeIt = async (obj, key, ms) => {
  const f = obj[key], samples = [];
  obj[key] = function (...a) { const t0 = performance.now(); const r = f.apply(this, a); samples.push(performance.now() - t0); return r; };
  await sleep(ms);
  obj[key] = f;
  samples.sort((a, b) => a - b);
  return { median: +samples[samples.length >> 1].toFixed(3), p95: +samples[Math.floor(samples.length * 0.95)].toFixed(3), max: +samples[samples.length - 1].toFixed(3), n: samples.length };
};
out.cost.storyUi = await timeIt(game.storyUi, 'update', 2000);

// ---------------------------------------------------------------- naming a sheep, and its name in the air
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
return out;
