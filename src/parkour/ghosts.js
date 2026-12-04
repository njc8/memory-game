// Other climbers on the course, as see-through ghosts (docs: the phase 5 "ghosts" lane). Everyone on the
// parkour page joins the relay's PARKOUR peer room (src/net/presence.js); each page sends where it is and how
// far it got, and draws everyone else here:
//   - the game's own player figure (MODELS.player) at 35% opacity, in their scarf colour (scarfFor(name)),
//     moved smoothly between their 10 Hz updates (puppet.js tracks on the sender's own timeline), legs and
//     arms swinging with their pace and the head following their look;
//   - their name above their head in the handwriting, smaller and fainter with distance and hidden behind
//     the course, with a crayon star once they reached the trophy;
//   - "3 others climbing" under your clock, and on your prize card who else made it while you were here.
// Ghosts are only drawn: no body, no collision, nothing a click or the crosshair can find (the parkour page
// never raycasts entities, and these are not entities at all).
//
// How they are drawn: ONE instanced mesh for every ghost, twice. A depth-only pass first, then the colour
// pass where the depth matches, so each ghost shows only its nearest surface (no limbs seen through the body)
// at one even opacity, never flickering with the sort. Both passes come after everything else in the scene
// (render order 50 and 51 in the transparent list), so a ghost never hides any of the course behind it.
// Cost: two draw calls for every ghost together (216 triangles a ghost); update() about 3 microseconds a ghost
// plus about 15 for its name while it is on screen (a style write as it moves): ~0.2 ms a frame for ten.
//
// createGhosts(game, { ui, run, connect, relay }) -> { update(dt), presence, finishers, count, close() }
//   relay: a Promise of the relay's address when the caller has already found it (findRelay), so the page
//   asks its server only once (parkour.js shares it with the leaderboard)
import * as THREE from 'three';
import { displayOut } from '../render/shared.js';
import { BLOCKS } from '../world/blocks.js';
import { raycastVoxels } from '../world/raycast.js';
import { sampleTrack, scarfFor, cleanName } from '../entities/puppet.js';
import { createPresence } from '../net/presence.js';
import { relayUrl, hasOwnRelay } from '../net/transport.js';
import { goldStar } from './ui.js';
import { GHOST, figureArrays, newGhost, stepGhost, nameAlpha, nameScale, createFinishers, linearRgb } from './ghost-model.js';

export const ROOM = 'PARKOUR';                   // the island's room; every level has its own (config.parkour.room)
export const NAME_KEY = 'memory-game-name';      // the name Multiplayer remembers (src/ui/menus.js)
export const NO_NAME = 'A climber';
let starSeq = 0;

// Your name on the course: the URL's &name=, else the one Multiplayer remembers, else a plain one.
export function climberName(game, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const fromUrl = cleanName(game.launch && game.launch.name);
  if (fromUrl) return fromUrl;
  let kept = '';
  try { kept = cleanName(storage && storage.getItem(NAME_KEY)); } catch (e) { kept = ''; }
  return kept || NO_NAME;
}

// Where the relay is: the URL's &relay= when it names one (as multiplayer reads it; 'loopback' for same-origin
// tests), else this server's own /relay when it has one (relay/server.js), else config.net.relay (a page on
// static hosting), else none: the course is climbed alone, quietly. Never throws.
export async function findRelay(game, own = hasOwnRelay) {
  try {
    const asked = game.launch && game.launch.relay;
    if (asked) return relayUrl(asked);
    if (await own()) return relayUrl(null);
    const fallback = game.config && game.config.net && game.config.net.relay;
    return fallback ? relayUrl(fallback) : null;
  } catch (e) { return null; }
}

// ------------------------------------------------------------------------------------------- shaders
const VERT_PARS = `
attribute float aPart;
attribute float aDye;
attribute vec4 iAnim;    // walk phase, swing (rad), head pitch, alpha
attribute vec3 iDye;     // scarf colour (linear)
uniform vec3 uPivot[9];
uniform vec3 uSun;
varying float vAlpha;
varying float vShade;
varying vec3 vDye;
varying float vDyeOn;
mat3 gRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
`;
const VERT_MAIN = `
vec3 transformed = position;
vec3 gN = normal;
int part = int(aPart + 0.5);
float ang = 0.0;
if (part == 1) ang = iAnim.z;
else if (part == 2 || part == 3) ang = sin(iAnim.x + (part == 3 ? 3.14159 : 0.0)) * iAnim.y;
else if (part == 6 || part == 7) ang = sin(iAnim.x + (part == 6 ? 3.14159 : 0.0)) * iAnim.y * 0.85;
if (ang != 0.0) {
  mat3 R = gRotX(ang);
  vec3 pv = uPivot[part];
  transformed = R * (transformed - pv) + pv;
  gN = R * gN;
}
vec3 wn = normalize(mat3(instanceMatrix) * gN);
vShade = 0.76 + 0.24 * max(dot(wn, uSun), 0.0) + 0.08 * wn.y;
vAlpha = iAnim.w;
vDye = iDye; vDyeOn = aDye;
`;
const FRAG_PARS = `
uniform float uOpacity;
varying float vAlpha;
varying float vShade;
varying vec3 vDye;
varying float vDyeOn;
`;
const FRAG_COLOUR = `
if (vAlpha < 0.01) discard;
if (vDyeOn > 0.5) diffuseColor.rgb *= vDye;
diffuseColor.rgb *= vShade;
diffuseColor.a = uOpacity * vAlpha;
`;
const FRAG_DEPTH = `
if (vAlpha < 0.01) discard;
`;

function ghostMaterial(uniforms, depth) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: false, transparent: true });
  if (depth) { m.colorWrite = false; m.depthWrite = true; }
  else { m.depthWrite = false; m.depthFunc = THREE.LessEqualDepth; }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (depth ? FRAG_DEPTH : FRAG_COLOUR));
  };
  m.customProgramCacheKey = () => 'parkour-ghost-' + (depth ? 'depth' : 'colour');
  return depth ? m : displayOut(m, true);
}

function buildMeshes(scene, cap) {
  const F = figureArrays();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(F.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(F.nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(F.col, 3));
  geo.setAttribute('aPart', new THREE.BufferAttribute(F.part, 1));
  geo.setAttribute('aDye', new THREE.BufferAttribute(F.dye, 1));
  geo.setIndex(new THREE.BufferAttribute(F.idx, 1));
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const dye = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iAnim', anim);
  geo.setAttribute('iDye', dye);
  const uniforms = {
    uPivot: { value: F.pivots.map(p => new THREE.Vector3(p[0], p[1], p[2])) },
    uSun: { value: new THREE.Vector3(0.5, 0.8, -0.3).normalize() },
    uOpacity: { value: GHOST.opacity },
  };
  const depth = new THREE.InstancedMesh(geo, ghostMaterial(uniforms, true), cap);
  const colour = new THREE.InstancedMesh(geo, ghostMaterial(uniforms, false), cap);
  colour.instanceMatrix = depth.instanceMatrix;
  depth.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  depth.renderOrder = 50; colour.renderOrder = 51;
  for (const m of [depth, colour]) {
    m.count = 0; m.visible = false; m.frustumCulled = false;
    m.castShadow = false; m.receiveShadow = false;
    m.raycast = () => {};                                // nothing ever picks a ghost
    m.name = 'parkour:ghosts';
    scene.add(m);
  }
  return { geo, anim, dye, depth, colour, triangles: F.idx.length / 3 };
}

export function createGhosts(game, { ui, run, connect, own, relay = null } = {}) {
  const scene = game.renderer && game.renderer.scene;
  const cap = GHOST.cap;
  const draw = scene ? buildMeshes(scene, cap) : null;
  const finishers = createFinishers();
  const ghosts = new Map();            // peer id -> ghost (newGhost) + label
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3(), out = {}, eye = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
  const opaque = id => { const b = BLOCKS[id]; return !!(b && b.opaque); };
  const name = climberName(game);
  const layer = ui && ui.ghostLayer;
  // what the ghosts cost: ms of update() per frame, smoothed (performance.now is coarse in a page: 0.1 ms,
  // so one frame alone says little; the average does)
  const stats = { ms: 0, frames: 0, drawn: 0 };
  const boxes = [];                    // this frame's names on screen so far: [left, top, right, bottom]
  let presence = null, closed = false, othersShown = -1, finishersShown = -1;

  // the relay: found once, quietly (no relay, no socket, no errors). Leaving the page closes the connection,
  // so the others see you go at once; a page brought back from the browser's back-forward cache joins again.
  let url = null;
  const join = () => { if (url && !closed) presence = createPresence({ url, room: (game.config.parkour && game.config.parkour.room) || ROOM, name, now: () => performance.now(), connect }); };
  (async () => {
    url = await (relay || findRelay(game, own));
    if (closed) return;
    if (!url) { console.warn('[parkour] no relay on this server: climbing alone, no ghosts'); return; }
    join();
    if (typeof window === 'undefined') return;
    window.addEventListener('pagehide', () => { if (presence) presence.close(); });
    window.addEventListener('pageshow', e => { if (e.persisted && presence && presence.status === 'closed') join(); });
  })();

  function label(g) {
    if (!layer || g.el) return;
    const text = document.createElement('span');
    text.className = 'pk-ghost-text';
    const dot = document.createElement('span');
    dot.className = 'pk-ghost-dot';
    const el = document.createElement('div');
    el.className = 'pk-ghost-name';
    el.style.opacity = '0';
    el.append(dot, text);
    layer.append(el);
    Object.assign(g, { el, text, dot, star: null, shownName: null, shownOp: -1, shownDone: null, shownScarf: null, seen: 1, nameOp: 0, look: ghosts.size % 6 });
  }
  function unlabel(g) { if (g.el) { g.el.remove(); g.el = null; } }

  // your state, for everyone else
  function mine() {
    const p = game.localPlayer;
    if (!p || !p.body || !run) return null;
    const b = p.body.pos, done = run.state === 'done';
    return { name, x: b.x, y: b.y, z: b.z, yaw: p.yaw || 0, pitch: p.pitch || 0, cp: run.checkpoint, done, best: run.best, time: done ? run.time : null };
  }

  function update(dt) {
    if (closed || !presence) return;
    const t0 = performance.now();
    presence.send(mine());
    presence.update(dt);
    const peers = presence.peers;
    finishers.see(peers);

    // who is drawn: every peer (the nearest `cap` of them when there are more), and the ones fading out
    for (const [id, p] of peers) {
      let g = ghosts.get(id);
      if (!g) { g = newGhost(id); ghosts.set(id, g); label(g); }
      g.gone = false;
      if (g.name !== p.name) { g.name = p.name || 'Someone'; g.scarf = scarfFor(g.name); g.dyeLin = linearRgb(g.scarf); }
      g.done = p.done;
    }
    for (const g of ghosts.values()) if (!peers.has(g.id)) g.gone = true;

    const cam = game.renderer && game.renderer.camera;
    if (cam) { eye.x = cam.position.x; eye.y = cam.position.y; eye.z = cam.position.z; }
    const now = performance.now() / 1000;
    let n = 0;
    // nearest first: the nearest `cap` are drawn, and a nearer name wins where two names would overlap
    const list = [...ghosts.values()];
    for (const g of list) g.dist = (g.x - eye.x) ** 2 + (g.y - eye.y) ** 2 + (g.z - eye.z) ** 2;
    list.sort((a, b) => a.dist - b.dist);
    boxes.length = 0;
    for (const g of list) {
      const p = peers.get(g.id);
      const s = p && sampleTrack(p.track, now, out) ? out : null;
      const a = stepGhost(g, s, dt, eye);
      g.at = now;                                        // when this place was sampled (s, the page's clock)
      if (g.gone && g.fade <= 0) { unlabel(g); ghosts.delete(g.id); continue; }
      const drawn = n < cap && a > 0.005;
      if (draw && drawn) {
        q.setFromAxisAngle(up, g.yaw);
        p3.set(g.x, g.y, g.z);
        m4.compose(p3, q, one);
        draw.depth.setMatrixAt(n, m4);
        draw.anim.setXYZW(n, g.phase, g.amp, g.head, a);
        const c = g.dyeLin || [1, 1, 1];
        draw.dye.setXYZ(n, c[0], c[1], c[2]);
        n++;
      }
      placeName(g, cam, drawn, dt);
    }
    if (draw) {
      draw.depth.count = draw.colour.count = n;
      draw.depth.visible = draw.colour.visible = n > 0;
      if (n) { draw.depth.instanceMatrix.needsUpdate = true; draw.anim.needsUpdate = true; draw.dye.needsUpdate = true; }
    }
    stats.drawn = n;
    if (ui && ui.setOthers && peers.size !== othersShown) { othersShown = peers.size; ui.setOthers(peers.size); }
    if (ui && ui.setFinishers && finishers.version !== finishersShown) { finishersShown = finishers.version; ui.setFinishers(finishers.list); }
    const ms = performance.now() - t0;
    stats.ms = stats.frames ? stats.ms * 0.95 + ms * 0.05 : ms;
    stats.frames++;
  }

  // A ghost's name over its head: faded with distance, hidden behind the course (checked a few times a second).
  function placeName(g, cam, drawn, dt) {
    if (!g.el) return;
    let want = 0;
    if (cam && drawn && game.renderer.project) {
      v.set(g.x, g.y + GHOST.lift, g.z);
      const d = Math.hypot(v.x - eye.x, v.y - eye.y, v.z - eye.z);
      const pr = game.renderer.project(v);
      if (pr.visible) {
        if (g.look++ % 6 === 0) {
          dir.x = v.x - eye.x; dir.y = v.y - eye.y; dir.z = v.z - eye.z;
          g.seen = raycastVoxels(game.world, eye, dir, Math.max(0, d - 0.6), opaque) ? 0 : 1;
        }
        want = nameAlpha(d) * g.seen * g.alpha;
        if (want > 0.005) {
          const sc = nameScale(d);
          // a name over a nearer one's place steps back to a whisper (names are placed nearest first)
          const w = (g.name.length * 13 + 28 + (g.done ? 24 : 0)) * sc, hgt = 30 * sc;
          const L = pr.x - w / 2, R = pr.x + w / 2, T = pr.y - hgt, B = pr.y;
          let over = false;
          for (const b of boxes) if (L < b[2] && R > b[0] && T < b[3] && B > b[1]) { over = true; break; }
          if (over) want *= 0.22;
          else if (want > 0.3) boxes.push([L, T, R, B]);
          const tx = 'translate3d(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px,0) translate(-50%,-100%) scale(' + sc.toFixed(3) + ')';
          if (tx !== g.shownTx) { g.shownTx = tx; g.el.style.transform = tx; }
        }
      }
    }
    g.nameOp += (want - g.nameOp) * Math.min(1, dt * 8);
    if (g.nameOp < 0.005) g.nameOp = 0;
    if (Math.abs(g.nameOp - g.shownOp) > 0.01 || (g.nameOp === 0 && g.shownOp !== 0)) { g.shownOp = g.nameOp; g.el.style.opacity = g.nameOp.toFixed(2); }
    if (g.shownName !== g.name) { g.shownName = g.name; g.text.textContent = g.name; }
    if (g.shownScarf !== g.scarf) { g.shownScarf = g.scarf; g.dot.style.background = g.scarf; }
    if (g.shownDone !== g.done) {
      g.shownDone = g.done;
      if (g.done && !g.star) { g.star = goldStar(1000 + (++starSeq)); g.el.prepend(g.star); }
      else if (!g.done && g.star) { g.star.remove(); g.star = null; }
      g.el.classList.toggle('is-done', g.done);
    }
  }

  function close() {
    closed = true;
    if (presence) presence.close();
    for (const g of ghosts.values()) unlabel(g);
    ghosts.clear();
    if (draw) { for (const m of [draw.depth, draw.colour]) { m.removeFromParent(); m.material.dispose(); } draw.geo.dispose(); }
  }

  return {
    update, close, finishers, stats, name,
    get presence() { return presence; },
    get count() { return presence ? presence.peers.size : 0; },
    get ghosts() { return ghosts; },
    get meshes() { return draw ? [draw.depth, draw.colour] : []; },
    get triangles() { return draw ? draw.triangles : 0; },
  };
}
