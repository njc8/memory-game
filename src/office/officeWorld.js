// Lane R (phase 4; lane O in phase 3): the office, the "real world" of story mode (docs/STORY.md,
// docs/PHASE4.md): one open-plan floor, twelve identical desks, nobody there.
//
// createOffice(game) -> office
//   world                    the room as a small voxel World (props.js), meshed with the island's mesher and
//                            drawn with the memory material in the renderer's office look (renderer.setLayer)
//   seat {x, y, z, yaw, pitch}                 the eye in your chair
//   monitor {x, y, z, w, h, normal, right, up, corners}   your screen's rectangle: its centre, size, the normal
//                            toward the chair, the in-plane axes, and corners bottom-left, bottom-right,
//                            top-right, top-left as seen from the chair
//   blinds {x, y, z}         the middle of the blinds on the back wall, behind you
//   bounds {x0, z0, x1, z1, floorY, ceilY}     the room's interior
//   desks [{i, row, col, mine, seat, monitor, top}]   all twelve (row 0 is the front row, col 0 the west end)
//   spots {...}              points worth turning to or walking to: screen, blinds, lamp, cup, keyboard,
//                            clock, door, chair, cooler, printer, tray (where the printer's pages come out),
//                            shredder, cabinets, gap (the floor just outside the back end of the gap behind
//                            the cabinets; gapInside is a step inside it), plant, board, farWall (the middle
//                            of the west wall at eye height), aisle (floor points from the printer's tray
//                            along the aisles to your chair)
//   things [{id, kind, x0, y0, z0, x1, y1, z1}]   what can be used, as boxes: door, clock, blinds, cooler,
//                            printer, shredder, desk (the eleven others: desk-<i>), cabinet (cabinet-<k>),
//                            plant, board, chair (yours)
//   ground {get(x, y, z), boxes}   what player/physics.js needs to walk a body here: get is a solid block id
//                            for anything that is not the room's inside (the window too), boxes are the
//                            furniture (desks with their computers, cabinets, cooler, printer, shredder,
//                            plant; chairs are not solid). Every box is at least 1.2 m tall, so a body with
//                            stepUp never climbs onto a low thing.
//   stand {x, y, z, yaw}     where your feet are when you get up from your chair: beside it, facing the desk
//   setStage(n, opts?)       0..5: the room as the arrivals so far left it (props.js STAGES). One step
//                            forward plays its change (the blinds glow, the flower grows, the lamp flickers
//                            out and the paint drips); any other jump, or opts.instant, sets it at once.
//                            Returns a Promise that resolves when the step has played. Stage 5 keeps stage
//                            4's room: its change is the peel, which props.peel drives.
//   props.blindsGlow(v)      0..1 warm light through the blinds (and leaves drifting in while it is strong)
//   props.cupFlower(on, o?)  the flower grows out of the pencil cup (o.instant to skip the growing)
//   props.drips(v)           0..1 paint running from under the screen onto the keyboard
//   props.lamp(on, o?)       on or off at once (the story flickers it); o.flicker: seconds of flickering out
//   props.dawn(v)            0..1 the morning after the night (chapter 5): the blinds glow in full again while
//                            the lamp stays out. setStage(n < 5) clears it; stage 5 keeps it
//   props.peel(t)            0..1 the walls and the ceiling roll up like paper, the floor sinks under the
//                            meadow; the island shows around the office (renderer.setReveal). At 1 the
//                            desk is left standing in the meadow (placeMeadowDesk)
//   playEnding(seconds)      the peel by itself, 0 to 1 (tests; the story drives props.peel); a Promise
//   placeMeadowDesk()        your desk, chair and computer (with the lamp, the cup and whatever paint is on
//                            them) join the island as a lit prop at places.meadowDesk; the office is gone.
//                            Also happens by itself when the peel ends or the story is found done (a save
//                            from after the ending)
//   meadowDesk {x, y, z, yaw, box}   the desk in island space (box: interaction's rayDesk shape)
//   hitMeadowDesk(o, d, max) where a ray meets the meadow desk: {distance, part} or null (after placing it)
//                            Once placed, the desk with its computer is a solid box in game.world.boxes.
//   update(dt)               every frame (main.js), cheap: animations and, when something changed, a rebuild
//
// The whole office stands in the island's own coordinates: your desk is on the meadow desk's cell
// (places.meadowDesk), the room's yaw that spot's yaw snapped to a quarter turn. In the office layer only
// the office is drawn, so nothing of the island shows until the walls peel; then the meadow is simply there.
// Everything the other lanes read (seat, monitor, blinds, bounds, desks, spots, things, ground, stand,
// meadowDesk) is in island coordinates; the room is axis-aligned there, so a box in the room is a box there.
import * as THREE from 'three';
import { meshChunk } from '../render/mesher.js';
import { displayOut, palette } from '../render/shared.js';
import * as O from './props.js';

const LIGHT_KEYS = { lamp: 1, window: 2 };
const easeBack = t => { const c = 1.6; t = Math.min(1, Math.max(0, t)); return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0));
// The lamp's flicker: toggle times as fractions of its duration (it starts by going dark).
const FLICKER = [0, 0.1, 0.17, 0.38, 0.44, 0.53, 0.69, 0.74, 0.79];

// A mesh whose arrays stay on the CPU (the peel bends them, light changes swap bytes in place).
class Slot {
  constructor(material, parent, { shadow = false, order = 0 } = {}) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    parent.add(this.mesh);
    this.cap = 0; this.icap = 0; this.base = null; this.bent = false;
  }
  alloc(nv, ni) {
    const g = this.mesh.geometry;
    this.cap = Math.max(nv, Math.ceil(this.cap * 1.5)); this.icap = Math.max(ni, Math.ceil(this.icap * 1.5));
    const c = this.cap, A = (arr, size, norm) => { const a = new THREE.BufferAttribute(arr, size, norm); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', A(new Float32Array(c * 3), 3, false));
    g.setAttribute('normal', A(new Int8Array(c * 4), 4, true));
    g.setAttribute('acol', A(new Uint8Array(c * 4), 4, true));
    g.setAttribute('aacc', A(new Uint8Array(c * 4), 4, true));
    g.setAttribute('aface', A(new Uint8Array(c * 4), 4, false));
    g.setAttribute('alight', A(new Uint8Array(c * 4), 4, true));
    g.setIndex(A(this.cap > 65535 ? new Uint32Array(this.icap) : new Uint16Array(this.icap), 1, false));
  }
  set(m) {
    this.base = m;
    this.bent = false;
    if (!m || !m.vertexCount) { this.mesh.visible = false; return; }
    if (m.vertexCount > this.cap || m.indexCount > this.icap || (m.vertexCount > 65535) !== (this.cap > 65535)) this.alloc(m.vertexCount, m.indexCount);
    const g = this.mesh.geometry, at = g.attributes;
    at.position.array.set(m.position); at.normal.array.set(m.normal); at.acol.array.set(m.color);
    at.aacc.array.set(m.accent); at.aface.array.set(m.face); at.alight.array.set(m.light);
    g.index.array.set(m.index);
    for (const k of ['position', 'normal', 'acol', 'aacc', 'aface', 'alight']) at[k].needsUpdate = true;
    g.index.needsUpdate = true;
    g.setDrawRange(0, m.indexCount);
    this.mesh.visible = true;
  }
  // new light (and colour) bytes for the same vertices
  relight(m) {
    if (!this.base || !m || m.vertexCount !== this.base.vertexCount) { this.set(m); return; }
    const at = this.mesh.geometry.attributes;
    at.alight.array.set(m.light); at.alight.needsUpdate = true;
    at.acol.array.set(m.color); at.acol.needsUpdate = true;
    this.base = { ...this.base, light: m.light, color: m.color };
  }
  // positions and normals from fn(p, n, outP, outN) over the base arrays
  bend(fn) {
    const b = this.base;
    if (!b) return;
    const at = this.mesh.geometry.attributes, P = at.position.array, N = at.normal.array;
    const p = [0, 0, 0], n = [0, 0, 0], op = [0, 0, 0], on = [0, 0, 0];
    for (let i = 0; i < b.vertexCount; i++) {
      p[0] = b.position[i * 3]; p[1] = b.position[i * 3 + 1]; p[2] = b.position[i * 3 + 2];
      n[0] = b.normal[i * 4] / 127; n[1] = b.normal[i * 4 + 1] / 127; n[2] = b.normal[i * 4 + 2] / 127;
      fn(p, n, op, on);
      P[i * 3] = op[0]; P[i * 3 + 1] = op[1]; P[i * 3 + 2] = op[2];
      N[i * 4] = Math.round(on[0] * 127); N[i * 4 + 1] = Math.round(on[1] * 127); N[i * 4 + 2] = Math.round(on[2] * 127);
    }
    at.position.needsUpdate = true; at.normal.needsUpdate = true;
    this.bent = true;
  }
  unbend() {
    if (!this.bent || !this.base) return;
    const at = this.mesh.geometry.attributes;
    at.position.array.set(this.base.position); at.normal.array.set(this.base.normal);
    at.position.needsUpdate = true; at.normal.needsUpdate = true;
    this.bent = false;
  }
}

// Additive watercolour light: the bars of light the blinds throw on the wall and the floor.
function stripeMaterial(time) {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: 0 }, uOpen: { value: 0 }, uTime: time, uCol: { value: new THREE.Vector3(1.0, 0.74, 0.36) }, uBars: { value: 9 }, uSlant: { value: 0.35 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW;\nvoid main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: [
      'uniform float uGlow; uniform float uOpen; uniform float uTime; uniform vec3 uCol; uniform float uBars; uniform float uSlant;',
      'varying vec2 vUv; varying vec3 vW;',
      'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
      'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'void main(){',
      '  float y = vUv.y + (vUv.x - 0.5) * uSlant + (n2(vW.xy * 3.1 + vW.z) - 0.5) * 0.02;',
      '  float f = fract(y * uBars);',
      '  float w = mix(0.2, 0.52, uOpen);',
      '  float bar = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(w, w + 0.09, f));',
      '  vec2 e = min(vUv, 1.0 - vUv);',
      '  float mask = smoothstep(0.0, 0.22, e.x) * smoothstep(0.0, 0.25, e.y);',
      '  float wc = 0.72 + 0.5 * n2(vW.xy * 1.7 + vW.zx * 0.9 + uTime * 0.03);',
      '  gl_FragColor = vec4(uCol * bar * mask * wc * uGlow, 1.0);',
      '}'].join('\n'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function halo(parent, at, size, tex) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  const mat = displayOut(new THREE.PointsMaterial({ size, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x000000 }), false);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 5;
  parent.add(pts);
  return pts;
}

export function createOffice(game) {
  const R = game.renderer || {};
  if (!R.officeScene) console.warn('[office] the renderer has no office layer: the office is built but not drawn');
  const scene = R.officeScene || new THREE.Scene();
  const mats = R.officeMaterials || { solid: new THREE.MeshBasicMaterial({ color: 0x888888 }) };
  const time = (R.officeUniforms && R.officeUniforms.uTime) || { value: 0 };

  // ---------------------------------------------------------------- where it stands
  const spot = (game.places && game.places.meadowDesk && Number.isFinite(game.places.meadowDesk.x)) ? game.places.meadowDesk : fallbackSpot(game.world);
  const place = O.placement(spot);
  const root = new THREE.Group();
  root.position.set(place.position.x, place.position.y, place.position.z);
  root.rotation.y = place.yaw;
  scene.add(root);
  const W = p => place.toWorld(p);

  // ---------------------------------------------------------------- the room and its light
  const world = O.buildOfficeWorld();
  const grids = new Map();
  function lit(key) {
    let g = grids.get(key);
    if (g) return g;
    const src = O.DESKS.map(d => O.monitorSource(d));
    for (let r = 0; r < O.STRIPS.z.length; r++) src.push(...O.stripSources(r));
    if (key & LIGHT_KEYS.lamp) src.push(O.LIGHTS.lamp);
    if (key & LIGHT_KEYS.window) src.push(...O.windowSources());
    const grid = O.officeLight(world, src);
    g = { grid, sample: O.lightSampler(world, grid), shell: meshChunk(world, grid, 0, 0).solid, cache: new Map() };
    grids.set(key, g);
    return g;
  }
  const split = O.splitShell(lit(1).shell);
  // what each panel carries with it when it peels
  const ATTACHED = {
    front: O.buildClock, back: O.buildSill, east: b => { O.buildDoor(b); O.buildBoard(b); },
    ceiling: b => { O.buildStripTrays(b); O.buildStripDiffusers(b, O.STRIPS.z.map(() => true)); },
  };
  function panelData(key, k) {
    const g = lit(key), id = 'panel:' + k;
    if (!g.cache.has(id)) {
      const b = O.createBuilder(g.sample);
      if (ATTACHED[k]) ATTACHED[k](b);
      // the shell's faces drawn at half a block (a room seen up close), and finer still to bend smoothly
      const sheet = O.subdivide(O.pickQuads(g.shell, split[k]), 2);
      g.cache.set(id, O.concatMeshes([k === 'floor' ? sheet : O.tessellate(sheet, 1, 4), b.finish()]));
    }
    return g.cache.get(id);
  }
  function furnitureData(key) {
    const g = lit(key);
    if (!g.cache.has('furniture')) {
      // every desk is built round props.js HOME and stood on its own column; only yours has the lamp and the cup
      const parts = O.DESKS.map(d => {
        const b = O.createBuilder((x, y, z) => g.sample(x + d.dx, y, z + d.dz));
        O.buildDesk(b); O.buildChair(b); O.buildComputer(b); O.buildPaper(b);
        if (d.mine) { O.buildLamp(b, !!(key & LIGHT_KEYS.lamp)); O.buildCup(b); }
        return O.translateMesh(b.finish(), d.dx, 0, d.dz);
      });
      const b = O.createBuilder(g.sample);
      O.buildCooler(b); O.buildPrinter(b); O.buildShredder(b); O.buildPlant(b);
      for (let k = 0; k < O.CABINETS.n; k++) O.buildCabinet(b, k);
      g.cache.set('furniture', O.concatMeshes([...parts, b.finish()]));
    }
    return g.cache.get('furniture');
  }

  // ---------------------------------------------------------------- meshes
  const backMat = displayOut(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide }), false);
  const panels = {};
  for (const k of O.PANEL_KEYS) {
    const s = new Slot(mats.solid, root);
    s.set(panelData(1, k));
    const back = new THREE.Mesh(s.mesh.geometry, backMat);
    back.frustumCulled = false; back.visible = false;
    root.add(back);
    panels[k] = { slot: s, back };
  }
  const furniture = new Slot(mats.solid, root);
  furniture.set(furnitureData(1));
  const blinds = new Slot(mats.solid, root), backdrop = new Slot(mats.solid, root), drips = new Slot(mats.solid, root), leavesSlot = new Slot(mats.solid, root);
  const flower = new Slot(mats.solid, root);
  { const b = O.createBuilder(); O.buildFlower(b); flower.set(b.finish()); }
  flower.mesh.position.set(O.CUP_RIM.x, O.CUP_RIM.y, O.CUP_RIM.z);
  flower.mesh.visible = false;
  drips.mesh.position.set(O.MINE.dx, 0, O.MINE.dz);      // built round HOME, like the desk they run down
  // light from the blinds: bars on the wall in front of you and on the floor behind you
  const stripeWall = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.3), stripeMaterial(time));
  stripeWall.position.set(O.SEAT.x + 0.1, O.ROOM.y1 - 0.68, O.ROOM.z0 + 0.006);
  const stripeFloor = new THREE.Mesh(new THREE.PlaneGeometry(O.BLINDS.x1 - O.BLINDS.x0 + 0.4, 3.0), stripeMaterial(time));
  stripeFloor.rotation.x = -Math.PI / 2;
  stripeFloor.position.set(O.SPOTS.blinds.x, O.FLOOR_Y + 0.004, O.ROOM.z1 - 1.6);
  stripeFloor.material.uniforms.uSlant.value = -0.2; stripeFloor.material.uniforms.uBars.value = 6;
  for (const m of [stripeWall, stripeFloor]) { m.renderOrder = 4; m.frustumCulled = false; m.visible = false; root.add(m); }
  const tex = typeof document !== 'undefined' ? radialTexture() : null;
  const bulb = O.lampBulb();
  const lampHalo = halo(root, bulb, 0.75, tex);
  const screenHalo = halo(root, [O.SCREEN.x, O.SCREEN.y, O.SCREEN.z - 0.08], 2.4, tex);
  const windowHalo = halo(root, [O.SPOTS.blinds.x, O.SPOTS.blinds.y, O.SPOTS.blinds.z - 0.25], 4.2, tex);

  // ---------------------------------------------------------------- state
  // night: 0..1, eases in while the lamp is out (the blinds' light dims with it: only the monitor glows)
  const S = { stage: 0, glow: 0, drips: 0, peel: 0, flowerOn: false, flowerT: 0, lampOn: true, lampLit: true, placed: false, night: 0, dawn: 0 };
  const shownGlow = () => S.glow * (1 - 0.6 * S.night * (1 - S.dawn));
  const built = { key: 1, glow: -1, drips: -1, peel: 0, leaves: false, revealed: false };
  const tweens = new Map();     // prop -> {from, to, delay, dur, t}
  let flicker = null;           // {t, dur} while the lamp is going out
  let stageRun = null;          // {t, dur, resolve, then}
  let leafTimer = 0.3, leafN = 0, clock = 0;
  const leaves = [];
  const hidden = [];            // island cells kept out of the room until the floor sinks there
  const rand = (() => { let a = 1234567; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

  // ---------------------------------------------------------------- props
  function blindsGlow(v) { tweens.delete('glow'); S.glow = clamp01(v); }
  function setDrips(v) { tweens.delete('drips'); S.drips = clamp01(v); }
  function dawn(v) { tweens.delete('dawn'); S.dawn = clamp01(v); }
  function peel(t) { tweens.delete('peel'); S.peel = clamp01(t); if (S.peel >= 1) placeMeadowDesk(); }
  function playEnding(seconds = 6) {
    if (S.placed) return Promise.resolve();
    tweens.set('peel', { from: S.peel, to: 1, delay: 0, dur: Math.max(0.01, seconds), t: 0 });
    if (stageRun) { const r = stageRun.resolve; stageRun = null; r(); }
    return new Promise(resolve => { stageRun = { t: 0, dur: seconds, resolve, then: placeMeadowDesk }; });
  }
  function cupFlower(on, o = {}) { S.flowerOn = !!on; if (o.instant) S.flowerT = S.flowerOn ? 1 : 0; }
  function lamp(on, o = {}) {
    S.lampOn = !!on;
    if (!S.lampOn && o.flicker > 0 && S.lampLit) { if (!flicker) flicker = { t: 0, dur: o.flicker }; return; }
    flicker = null; S.lampLit = S.lampOn;
  }

  function snapTo(n) {
    const st = O.STAGES[n];
    tweens.clear();
    S.glow = st.glow; S.drips = st.drips; S.peel = st.peel;
    cupFlower(st.flower, { instant: true });
    lamp(st.lamp, { instant: true });
    S.night = st.lamp ? 0 : 1;
    // a few leaves already lie behind the chair once the blinds have glowed (until the floor goes)
    leaves.length = 0;
    if (n >= 2 && n < 5) for (let k = 0; k < 3; k++) leaves.push(restingLeaf());
    if (st.peel >= 1) placeMeadowDesk();
  }

  function setStage(n, opts = {}) {
    n = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    if (stageRun) { const r = stageRun.resolve; stageRun = null; r(); }
    const step = n === S.stage + 1 && !opts.instant && !S.placed;
    S.stage = n;
    if (n < 5) { tweens.delete('dawn'); S.dawn = 0; }
    // the ending is next: let the island build behind the walls a little each frame, without the bits of
    // it that stand inside the room (they come back as the floor sinks)
    if (R.prepareReveal) R.prepareReveal(n >= 5 && !S.placed);
    if (n >= 5 && !S.placed && !built.revealed) { built.revealed = true; hideIsland(); }
    if (!step) { snapTo(n); return Promise.resolve(); }
    let dur = 0;
    for (const [prop, to, delay, d] of O.STAGE_MOVES[n]) {
      dur = Math.max(dur, delay + d);
      if (prop === 'lamp') { if (delay > 0) tweens.set('lamp', { to, delay, dur: d, t: 0 }); else lamp(!!to, { flicker: d }); }
      else if (prop === 'flower') { tweens.set('flower', { to, delay, dur: d, t: 0 }); }
      else tweens.set(prop, { from: S[prop], to, delay, dur: d, t: 0 });
    }
    return new Promise(resolve => {
      stageRun = { t: 0, dur, resolve, then: n === 5 ? placeMeadowDesk : null };
      if (dur === 0) { stageRun = null; resolve(); }
    });
  }

  // ---------------------------------------------------------------- leaves
  function newLeaf() {
    return {
      x: O.BLINDS.x0 + 0.5 + rand() * (O.BLINDS.x1 - O.BLINDS.x0 - 1.0), y: O.BLINDS.top - 0.1, z: O.BLINDS.z - 0.1,
      vy: -0.14, vz: -(0.1 + rand() * 0.08), amp: 0.14 + rand() * 0.16, freq: 0.9 + rand() * 0.5, ph: rand() * 6.28,
      yaw: rand() * 6.28, spin: (rand() - 0.5) * 1.6, tilt: 0, roll: 0, size: 0.09 + rand() * 0.04, col: leafN++, t: 0, landed: false, x0: 0,
    };
  }
  function restingLeaf() {
    const l = newLeaf();
    Object.assign(l, { x: O.BLINDS.x0 + 0.4 + rand() * (O.BLINDS.x1 - O.BLINDS.x0 - 0.8), z: O.ROOM.z1 - 2.6 + rand() * 1.9, y: O.FLOOR_Y + 0.004, landed: true });
    return l;
  }
  function stepLeaves(dt) {
    let moving = false;
    const strong = S.glow >= 0.6 && S.peel === 0 && !S.placed;
    if (strong) {
      leafTimer -= dt;
      const falling = leaves.filter(l => !l.landed).length, landed = leaves.length - falling;
      if (leafTimer <= 0 && falling < 2 && landed < 6) { const l = newLeaf(); l.x0 = l.x; leaves.push(l); leafTimer = 5 + rand() * 6; }
    }
    for (const l of leaves) {
      if (l.landed) continue;
      moving = true;
      l.t += dt;
      if (!l.x0) l.x0 = l.x;
      l.y += l.vy * dt; l.z = Math.max(O.ROOM.z1 - 2.8, l.z + l.vz * dt);
      l.x = l.x0 + Math.sin(l.t * l.freq + l.ph) * l.amp;
      l.vy = -(0.08 + 0.1 * (0.5 + 0.5 * Math.cos(l.t * l.freq * 2 + l.ph)));   // it hangs at the top of each swing
      l.tilt = Math.sin(l.t * l.freq + l.ph) * 0.7; l.roll = 0; l.yaw += l.spin * dt;
      if (l.y <= O.FLOOR_Y + 0.004) { l.y = O.FLOOR_Y + 0.004; l.tilt = 0; l.landed = true; }
    }
    return moving;
  }

  // ---------------------------------------------------------------- the meadow desk
  const deskCentre = W({ x: O.DESK_CELL.x, y: O.FLOOR_Y, z: 2.585 });
  const meadowDesk = { x: deskCentre.x, y: deskCentre.y, z: deskCentre.z, yaw: place.yaw, box: { width: 2.25, depth: 1.15, height: 1.56, ahead: 0 } };
  let meadow = null;
  // The desk (and the computer on it) is solid in the meadow: one box round both, too tall to step or jump
  // onto (physics.js world.boxes). The chair is left free, so you can never be stuck standing up from it.
  function deskBox() {
    const parts = O.FURNITURE_BOXES.filter(q => q.part === 'desk' || q.part === 'computer');
    const lo = { x: Infinity, y: Infinity, z: Infinity }, hi = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const q of parts) for (const c of [q.min, q.max]) {
      const w = place.toWorld({ x: c[0], y: c[1], z: c[2] });
      for (const k of ['x', 'y', 'z']) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); }
    }
    return { x0: lo.x, y0: lo.y, z0: lo.z, x1: hi.x, y1: hi.y, z1: hi.z, what: 'meadow desk' };
  }
  function placeMeadowDesk() {
    if (S.placed) return true;
    S.placed = true;
    S.peel = 1; tweens.delete('peel');
    const w = game.world;
    if (w) { if (!Array.isArray(w.boxes)) w.boxes = []; if (!w.boxes.some(q => q.what === 'meadow desk')) w.boxes.push(deskBox()); }
    const isle = R.scene;
    root.visible = false;
    for (const c of hidden) if (R.chunks) R.chunks.unhide(c.x, c.y, c.z);
    hidden.length = 0;
    if (R.setReveal && R.layer === 'office') R.setReveal(1);
    if (R.prepareReveal) R.prepareReveal(false);
    if (!isle || !R.materials) return true;
    // outdoors: open sky on every face, nothing glows but the screen, a little
    const g = new THREE.Group();
    g.position.copy(root.position); g.rotation.y = root.rotation.y;
    const b = O.createBuilder(() => [255, 0]);
    O.buildDesk(b); O.buildChair(b); O.buildComputer(b, O.M, O.GLOW.screenOut); O.buildLamp(b, false); O.buildCup(b); O.buildPaper(b);
    O.buildDrips(b, S.drips, true);
    const s = new Slot(R.materials.solid, g, { shadow: true });
    s.set(O.translateMesh(b.finish(), O.MINE.dx, 0, O.MINE.dz));
    if (S.flowerOn || S.flowerT > 0) {
      const bf = O.createBuilder(() => [255, 0]); O.buildFlower(bf, true);
      const f = new Slot(R.materials.solid, g, { shadow: true }); f.set(bf.finish());
      f.mesh.position.set(O.CUP_RIM.x, O.CUP_RIM.y, O.CUP_RIM.z);
    }
    isle.add(g);
    meadow = g;
    return true;
  }
  // A ray (island coordinates, d a unit vector) against the meadow desk's parts.
  function hitMeadowDesk(o, d, max = 6) {
    if (!S.placed) return null;
    const lo = place.toLocal(o), ld = { x: 0, y: 0, z: 0 };
    { const c = Math.cos(place.yaw), s = Math.sin(place.yaw); ld.x = c * d.x - s * d.z; ld.y = d.y; ld.z = s * d.x + c * d.z; }
    let best = null;
    for (const bx of O.FURNITURE_BOXES) {
      let t0 = 0, t1 = max;
      for (const [oo, dd, a, bb] of [[lo.x, ld.x, bx.min[0], bx.max[0]], [lo.y, ld.y, bx.min[1], bx.max[1]], [lo.z, ld.z, bx.min[2], bx.max[2]]]) {
        if (Math.abs(dd) < 1e-9) { if (oo < a || oo > bb) { t0 = Infinity; break; } continue; }
        let p = (a - oo) / dd, q = (bb - oo) / dd;
        if (p > q) { const t = p; p = q; q = t; }
        t0 = Math.max(t0, p); t1 = Math.min(t1, q);
        if (t0 > t1) { t0 = Infinity; break; }
      }
      if (t0 !== Infinity && (!best || t0 < best.distance)) best = { distance: t0, part: bx.part };
    }
    return best;
  }

  // ---------------------------------------------------------------- the reveal: island cells inside the room
  function hideIsland() {
    if (!R.chunks || !game.world) return;
    const gw = game.world, y0 = place.cell.y;
    for (let lz = O.ROOM.z0; lz < O.ROOM.z1; lz++) for (let lx = O.ROOM.x0; lx < O.ROOM.x1; lx++) {
      const c = W({ x: lx + 0.5, y: 0, z: lz + 0.5 }), x = Math.floor(c.x), z = Math.floor(c.z);
      for (let y = y0; y < y0 + (O.ROOM.y1 - O.ROOM.y0); y++) {
        if (!gw.get(x, y, z)) continue;
        R.chunks.hide(x, y, z);
        hidden.push({ x, y, z, th: O.floorThreshold(lx + 0.5, lz + 0.5) });
      }
    }
  }
  function showIsland(tauFloor) {
    for (let i = hidden.length - 1; i >= 0; i--) {
      if (hidden[i].th + 0.07 > tauFloor) continue;
      const c = hidden[i];
      R.chunks.unhide(c.x, c.y, c.z);
      hidden.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- applying the state
  function lightKey() { return (S.lampLit ? LIGHT_KEYS.lamp : 0) | (shownGlow() >= 0.5 && S.peel === 0 ? LIGHT_KEYS.window : 0); }
  function relight(key) {
    for (const k of O.PANEL_KEYS) { panels[k].slot.relight(panelData(key, k)); panels[k].tau = null; }
    furniture.relight(furnitureData(key));
    built.key = key;
    built.glow = -1; built.drips = -1;       // the props sample the new light
  }
  function rebuildGlow() {
    const g = lit(built.key), q = Math.round(shownGlow() * 64) / 64;
    const b = O.createBuilder(g.sample); O.buildBlinds(b, q); blinds.set(b.finish());
    const b2 = O.createBuilder(g.sample); O.buildBackdrop(b2, q); backdrop.set(b2.finish());
    built.glow = q;
    for (const m of [stripeWall, stripeFloor]) { m.material.uniforms.uGlow.value = q * 0.55; m.material.uniforms.uOpen.value = q; m.visible = q > 0.005 && S.peel === 0; }
    if (S.peel > 0) bendPanel('back', [blinds], true);
  }
  function rebuildDrips() {
    const q = Math.round(S.drips * 200) / 200;
    const b = O.createBuilder(); O.buildDrips(b, q); drips.set(b.finish());
    built.drips = q;
  }
  function rebuildLeaves() {
    const b = O.createBuilder(); O.buildLeaves(b, leaves); leavesSlot.set(b.finish());
    if (S.peel > 0) { const keep = panels.floor.tau; sinkFloor([leavesSlot], true); panels.floor.tau = keep; }
  }

  // Only what moved is bent again: a panel before its turn or already gone costs nothing.
  function bendPanel(k, extra = [], force = false) {
    const F = O.PANELS[k], tau = O.panelTime(k, S.peel), list = [panels[k].slot, ...extra];
    if (!force && panels[k].tau === tau) return;
    panels[k].tau = tau;
    for (const s of list) {
      if (tau <= 0) { s.unbend(); s.mesh.visible = !!s.base; continue; }
      if (tau < 1) s.bend((p, n, op, on) => O.peelVertex(F, tau, p, n, op, on, 0.012));
      s.mesh.visible = tau < 1 && !!s.base;
    }
    panels[k].back.visible = tau > 0 && tau < 1;
  }
  function sinkFloor(list, force = false) {
    const tau = O.panelTime('floor', S.peel), lift = S.peel > 0 ? 0.012 : 0, key = tau + ':' + lift;
    if (!force && panels.floor.tau === key) return tau;
    panels.floor.tau = key;
    for (const s of list) {
      if (lift === 0) s.unbend();
      else if (tau < 1) s.bend((p, n, op, on) => { op[0] = p[0]; op[2] = p[2]; op[1] = p[1] + lift - 0.09 * O.floorSink(p[0], p[2], tau); on[0] = n[0]; on[1] = n[1]; on[2] = n[2]; });
      s.mesh.visible = tau < 1 && !!s.base;
    }
    return tau;
  }
  function applyPeel() {
    for (const k of O.PANEL_KEYS) if (k !== 'floor') bendPanel(k, k === 'back' ? [blinds] : []);
    const tf = sinkFloor([panels.floor.slot, leavesSlot]);
    backdrop.mesh.visible = S.peel === 0 && !!backdrop.base;
    for (const m of [stripeWall, stripeFloor]) m.visible = m.visible && S.peel === 0;
    if (S.peel > 0 && !built.revealed) { built.revealed = true; hideIsland(); }
    if (built.revealed) showIsland(tf);
    built.peel = S.peel;
  }

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    dt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    clock += dt;
    // tweens (the stage being played)
    for (const [prop, tw] of tweens) {
      tw.t += dt;
      if (tw.t < tw.delay) continue;
      const k = tw.dur > 0 ? Math.min(1, (tw.t - tw.delay) / tw.dur) : 1;
      if (prop === 'lamp') { lamp(!!tw.to, { flicker: tw.dur }); tweens.delete(prop); continue; }
      if (prop === 'flower') { S.flowerOn = !!tw.to; tweens.delete(prop); continue; }
      S[prop] = tw.from + (tw.to - tw.from) * smooth(0, 1, k);
      if (k >= 1) tweens.delete(prop);
      if (prop === 'peel' && S.peel >= 1) placeMeadowDesk();
    }
    if (stageRun) {
      stageRun.t += dt;
      if (stageRun.t >= stageRun.dur && !tweens.size && !flicker) { const r = stageRun; stageRun = null; if (r.then) r.then(); r.resolve(); }
    }
    // the lamp's flicker, the flower's growing
    if (flicker) {
      flicker.t += dt;
      const f = flicker.t / flicker.dur;
      let on = false;
      for (let i = 0; i < FLICKER.length; i++) if (f >= FLICKER[i]) on = i % 2 === 1;
      S.lampLit = f < 1 ? on : false;
      if (f >= 1) flicker = null;
    }
    S.night += ((S.lampLit ? 0 : 1) - S.night) * Math.min(1, dt * 1.5);
    if (Math.abs(S.night - (S.lampLit ? 0 : 1)) < 0.004) S.night = S.lampLit ? 0 : 1;
    const ft = S.flowerT;
    S.flowerT = clamp01(S.flowerT + (S.flowerOn ? dt : -dt) / 1.6);
    // a story that is already over (its save came back after the ending) has the desk in the meadow
    if (!S.placed && game.story && game.story.state && game.story.state.done) placeMeadowDesk();
    if (S.placed) { if (R.setReveal && R.layer === 'office') R.setReveal(1); return; }

    const key = lightKey();
    if (key !== built.key) relight(key);
    if (Math.abs(Math.round(shownGlow() * 64) / 64 - built.glow) > 1e-6) rebuildGlow();
    if (Math.abs(Math.round(S.drips * 200) / 200 - built.drips) > 1e-6) rebuildDrips();
    const moving = stepLeaves(dt);
    if (moving || built.leaves !== leaves.length || (S.peel !== built.peel && leaves.length)) { rebuildLeaves(); built.leaves = moving ? -1 : leaves.length; }
    if (S.flowerT !== ft || flower.mesh.visible !== S.flowerT > 0) {
      const s = Math.max(0.001, easeBack(S.flowerT));
      flower.mesh.scale.set(s, s, s);
      flower.mesh.visible = S.flowerT > 0;
    }
    lampHalo.material.color.setRGB(0.85, 0.82, 0.76).multiplyScalar(S.lampLit ? 0.5 : 0);
    screenHalo.material.color.setRGB(0.55, 0.57, 0.6).multiplyScalar(S.lampLit ? 0.16 : 0.3);
    windowHalo.material.color.setRGB(1.0, 0.72, 0.36).multiplyScalar(S.peel > 0 ? 0 : 0.32 * shownGlow());
    if (R.setReveal) R.setReveal(S.peel);
    if (S.peel !== built.peel) applyPeel();
    backMat.color.setRGB(palette.paper.x, palette.paper.y, palette.paper.z, THREE.SRGBColorSpace);
  }

  // ---------------------------------------------------------------- first look
  relight(lightKey());
  rebuildGlow(); rebuildDrips(); rebuildLeaves();
  // compile every program the office can need now (a hidden object is skipped by the compiler)
  if (R.gl && R.gl.compileAsync && R.camera) {
    const all = [];
    root.traverse(o => { if (o !== root) { all.push([o, o.visible]); o.visible = true; } });
    const tmp = O.createBuilder(); O.buildDrips(tmp, 1); drips.set(tmp.finish());
    try { R.gl.compileAsync(scene, R.camera).catch(() => {}); } catch (e) { /* compiled on first use instead */ }
    for (const [o, v] of all) o.visible = v;
    rebuildDrips();
  }

  // ---------------------------------------------------------------- what the other lanes read (island space)
  const monitorRect = sc => {
    const c = W(sc), n = place.dirToWorld({ x: 0, y: 0, z: 1 }), r = place.dirToWorld({ x: 1, y: 0, z: 0 });
    const { w, h } = sc, corner = (a, b) => ({ x: c.x + r.x * a * w / 2, y: c.y + b * h / 2, z: c.z + r.z * a * w / 2 });
    return { x: c.x, y: c.y, z: c.z, w, h, normal: n, right: r, up: { x: 0, y: 1, z: 0 }, corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] };
  };
  const seatIn = d => { const s = O.seatOf(d), w = W(s); return { x: w.x, y: w.y, z: w.z, yaw: place.yaw + s.yaw, pitch: s.pitch }; };
  const boxW = q => O.boxToWorld(place, q);
  const inside = boxW({ x0: O.ROOM.x0, y0: O.ROOM.y0, z0: O.ROOM.z0, x1: O.ROOM.x1, y1: O.ROOM.y1, z1: O.ROOM.z1 });
  const standW = W(O.STAND);
  const office = {
    world, root, placement: place,
    seat: seatIn(O.MINE),
    monitor: monitorRect(O.SCREEN),
    blinds: W(O.SPOTS.blinds),
    bounds: { x0: inside.x0, z0: inside.z0, x1: inside.x1, z1: inside.z1, floorY: inside.y0, ceilY: inside.y1 },
    desks: O.DESKS.map(d => ({ i: d.i, row: d.row, col: d.col, mine: d.mine, seat: seatIn(d), monitor: monitorRect(O.screenOf(d)), top: W({ x: d.x, y: O.DESK_TOP, z: d.z }).y })),
    spots: { ...Object.fromEntries(Object.entries(O.SPOTS).map(([k, v]) => [k, W(v)])), aisle: O.AISLE.map(p => W(p)) },
    things: O.THINGS.map(boxW),
    ground: O.groundFor(place),
    stand: { x: standW.x, y: standW.y, z: standW.z, yaw: place.yaw + O.STAND.yaw },
    meadowDesk,
    setStage, update, placeMeadowDesk, hitMeadowDesk, playEnding,
    props: { blindsGlow, cupFlower, drips: setDrips, lamp, peel, dawn },
    get stage() { return S.stage; },
    get placed() { return S.placed; },
    get state() { return { stage: S.stage, glow: S.glow, flower: S.flowerT, lamp: S.lampLit, drips: S.drips, peel: S.peel, placed: S.placed, leaves: leaves.length, dawn: S.dawn }; },
    get meadowGroup() { return meadow; },
  };
  return office;
}

// No meadow desk in this world (a world from before lane W's spot): stand the office on the spawn.
function fallbackSpot(world) {
  const s = (world && world.spawn) || { x: 0, y: 1, z: 0, yaw: 0 };
  return { x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z), yaw: s.yaw || 0 };
}
