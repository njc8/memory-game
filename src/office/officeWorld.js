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
//                            Returns a Promise that resolves when the step has played. From stage 4 the
//                            strip lights rest off and so do the other screens; at stage 5 those show the
//                            island. Stage 5 otherwise keeps stage 4's room: its change is the peel, which
//                            props.peel drives.
//   props.blindsGlow(v)      0..1 warm light through the blinds (and leaves drifting in while it is strong)
//   props.cupFlower(on, o?)  the flower grows out of the pencil cup (o.instant to skip the growing)
//   props.drips(v)           0..1 paint running from under the screen onto the keyboard
//   props.lamp(on, o?)       on or off at once (the story flickers it); o.flicker: seconds of flickering out
//   props.lightsOut(seconds) the strip-light rows go out one at a time, from the row farthest from your desk
//                            to the nearest, then your lamp. A Promise (after `seconds`; at once if nothing
//                            is lit). Emits office:clack {row, x, y, z, on: false} for each row and
//                            office:lights {lit, of} after each change (how many rows are lit, of how many)
//   props.lightsOn(seconds)  the opening: whatever is lit is cut, then the rows stutter on from the back of
//                            the room to the front, and your lamp last (if the stage has it). Ends a
//                            blackout. Same events (office:clack carries on: true). A Promise
//   props.monitors(mode, o?) the other eleven screens: 'inbox' (the rest: the same grey inbox, unread), 'off',
//                            'dot' (one small dot of colour on black) or 'island' (lane H's live view,
//                            office.haunt.texture; a painted stand-in until there is one). o.seconds: they
//                            change one by one over that long; o.order: 'random' (the default) or 'far'
//                            (the farthest from your desk first). A Promise. Never your own screen: that
//                            one mirrors the computer (below).
//   props.blackout(on)       every light and every glow in the room off at once, your own screen's too;
//                            false shows the room as its switches stand (what the stage has, unless the
//                            story changed it since). A stage set during a blackout is set at once.
//   props.jobLight(on)       the printer's job light lit or dark, with a small glow (src/office/errand.js
//                            blinks it while a print job waits to be collected)
//   props.printout(where, k) where the errand's page is: 'none', 'tray' (k 0 in the printer's slot .. 1 out in
//                            the tray), 'shred' (k 0 held over the shredder's slot .. 1 gone into it) or 'hand'
//                            (k 0 lowered out of view .. 1 held up at the bottom right of your view)
//   props.dawn(v)            0..1 the morning after the night (chapter 5): the blinds glow in full again while
//                            the lamp stays out. setStage(n < 5) clears it; stage 5 keeps it
//   props.peel(t)            0..1 the walls and the ceiling roll up like paper with what hangs on them, the
//                            floor sinks under the meadow from the walls inward, and the other desks and
//                            every fixture go down with it; the island shows around the office
//                            (renderer.setReveal). At 1 your desk is left standing in the meadow
//                            (placeMeadowDesk): desk, chair, computer, lamp, cup
//   playEnding(seconds)      the peel by itself, 0 to 1 (tests; the story drives props.peel); a Promise
//   placeMeadowDesk()        your desk, chair and computer (with the lamp, the cup and whatever paint is on
//                            them) join the island as a lit prop at places.meadowDesk; the office is gone.
//                            Also happens by itself when the peel ends or the story is found done (a save
//                            from after the ending)
//   meadowDesk {x, y, z, yaw, box}   the desk in island space (box: interaction's rayDesk shape)
//   hitMeadowDesk(o, d, max) where a ray meets the meadow desk: {distance, part} or null (after placing it)
//                            Once placed, the desk with its computer is a solid box in game.world.boxes.
//   state                    {stage, glow, flower, lamp, drips, peel, placed, leaves, dawn, rows, rowsOf, blackout,
//                            monitors: the eleven modes in desk order, screen: the computer's mode your
//                            own screen mirrors, hidden: island blocks still kept out of the room}
//
// Your own screen. Lane D's page is drawn on it only while you sit; its mesh here always mirrors what the
// computer is doing, so from across the room chairs and monitors in the way hide it properly. It listens to
// desktop:screen {mode} on game.bus (and reads game.desktop.screenMode on the first update): 'work' shows
// the inbox, 'dot' the dot, 'dark' and 'island' nothing (lane H's live quad sits just in front for the
// island). props.js OWN_SCREEN has the table; with no word from the computer it is 'work'.
//   update(dt)               every frame (main.js), cheap: animations and, when something changed, a rebuild
//
// Light. Every switch in the room (your lamp, your screen, the window, each row of strip lights, each other
// screen) has its own light field, flood-filled once (props.js officeLight). The light of any state of the
// switches is the brightest of the fields that are on, so each mesh keeps one byte per vertex per switch
// that reaches it and a change of state is a max over those: no mesh is rebuilt when a row goes out. The
// states seen are kept (a flicker only swaps bytes).
//
// The whole office stands in the island's own coordinates: your desk is on the meadow desk's cell
// (places.meadowDesk), the room's yaw that spot's yaw snapped to a quarter turn. In the office layer only
// the office is drawn, so nothing of the island shows until the walls peel; then the meadow is simply there.
// Everything the other lanes read (seat, monitor, blinds, bounds, desks, spots, things, ground, stand,
// meadowDesk) is in island coordinates; the room is axis-aligned there, so a box in the room is a box there.
import * as THREE from 'three';
import { meshChunk } from '../render/mesher.js';
import { BLOCKS } from '../world/blocks.js';
import { displayOut, palette } from '../render/shared.js';
import { createMemoryMaterial } from '../render/materials.js';
import * as O from './props.js';
import * as WORDS from './desktop-words.js';      // lane D's words, so every screen on the floor shows its inbox

// A mesh built with this light says which of its vertices take the room's light (block byte 255): painted
// and glowing things carry their own.
const PROBE = () => [0, 255];
const STATES_KEPT = 24;         // light states remembered per mesh
const OPEN_AIR = { open: true };   // how the island's cells inside the room are hidden (render/chunks.js)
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
  // the room's light: bytes[i] is the block-light byte of vertex i, for the vertices that take it (mask)
  light(bytes, mask) {
    const a = this.mesh.geometry.attributes.alight, L = a.array;
    for (let i = 0; i < bytes.length; i++) if (mask[i]) L[i * 4 + 1] = bytes[i];
    a.needsUpdate = true;
  }
  // every vertex down by depth[i], as far as tau is through its own turn (th[i] - 0.07 .. th[i] + 0.07);
  // lift raises the whole sheet
  drop(th, depth, tau, lift) {
    const b = this.base;
    if (!b) return;
    const a = this.mesh.geometry.attributes.position, P = a.array;
    for (let i = 0; i < b.vertexCount; i++) {
      const t = Math.min(1, Math.max(0, (tau - th[i] + 0.07) / 0.14));
      P[i * 3 + 1] = b.position[i * 3 + 1] + lift - depth[i] * t * t * (3 - 2 * t);
    }
    a.needsUpdate = true;
    this.bent = true;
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

// ---------------------------------------------------------------- the other eleven screens
export const MODES = { inbox: 0, off: 1, dot: 2, island: 3 };
const FADE = { inbox: 0.3, off: 0.12, dot: 0.2, island: 0.6 };      // seconds a screen takes to change to each
const SCREEN_FONT = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
const canvasTexture = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
// The same small grey inbox every other desk shows: twelve emails, all unread. Drawn once.
function inboxTexture() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 400;
  const g = c.getContext('2d');
  const menu = WORDS.MENU || { app: 'Workspace', menus: ['File', 'Edit', 'View', 'Window', 'Help'], clock: 'Tue 11:56' };
  const mail = typeof WORDS.inboxRound === 'function' ? WORDS.inboxRound(0, 0) : Array.from({ length: 12 }, (_, i) => ({ from: 'Facilities', subject: 'Reminder: this is a reminder', time: i < 2 ? '11:56' : 'Mon' }));
  const wall = g.createLinearGradient(0, 0, 0, c.height);
  wall.addColorStop(0, '#a6a9af'); wall.addColorStop(1, '#878a90');
  g.fillStyle = wall; g.fillRect(0, 0, c.width, c.height);
  g.textBaseline = 'middle';
  g.fillStyle = '#dfe2e6'; g.fillRect(0, 0, c.width, 20);
  g.fillStyle = '#202328'; g.font = '600 11px ' + SCREEN_FONT; g.fillText(menu.app, 10, 10.5);
  g.fillStyle = '#33373d'; g.font = '11px ' + SCREEN_FONT;
  let mx = 10 + g.measureText(menu.app).width + 16;
  for (const m of menu.menus || []) { g.fillText(m, mx, 10.5); mx += g.measureText(m).width + 14; }
  g.textAlign = 'right'; g.fillText((menu.day ? menu.day + '    ' : '') + (menu.clock || ''), c.width - 10, 10.5); g.textAlign = 'left';
  const x = 70, y = 40, w = 500, h = 336, row = 23;
  g.fillStyle = 'rgba(30, 34, 40, 0.2)'; g.fillRect(x + 3, y + 4, w, h);
  g.fillStyle = '#eef0f2'; g.fillRect(x, y, w, h);
  g.fillStyle = '#dfe2e6'; g.fillRect(x, y, w, 24);
  g.fillStyle = '#a9adb3'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + 14 + k * 14, y + 12, 4, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#202328'; g.font = '600 12px ' + SCREEN_FONT; g.textAlign = 'center';
  g.fillText(typeof WORDS.inboxHead === 'function' ? WORDS.inboxHead(mail.length) : 'Inbox (' + mail.length + ')', x + w / 2, y + 12.5); g.textAlign = 'left';
  mail.slice(0, 12).forEach((m, i) => {
    const ry = y + 34 + i * row;
    g.fillStyle = 'rgba(30, 34, 40, 0.13)'; g.fillRect(x + 12, ry + row - 1, w - 24, 1);
    g.fillStyle = '#4d535b'; g.beginPath(); g.arc(x + 22, ry + row / 2, 3.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#202328'; g.font = '600 11px ' + SCREEN_FONT;
    g.fillText(String(m.from || ''), x + 36, ry + row / 2 + 0.5, 110);
    g.fillText(String(m.subject || ''), x + 156, ry + row / 2 + 0.5, 270);
    g.fillStyle = '#7d828a'; g.font = '11px ' + SCREEN_FONT; g.textAlign = 'right';
    g.fillText(String(m.time || ''), x + w - 14, ry + row / 2 + 0.5); g.textAlign = 'left';
  });
  return canvasTexture(c);
}
// What 'island' shows until lane H's live view exists: a small painting of the meadow, the lake and a tree.
function islandStandIn() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 200;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 130);
  sky.addColorStop(0, '#bcd9ee'); sky.addColorStop(1, '#f3ead6');
  g.fillStyle = sky; g.fillRect(0, 0, 320, 200);
  g.fillStyle = '#f6d98a'; g.beginPath(); g.arc(246, 44, 17, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#a9c79a'; g.beginPath(); g.moveTo(0, 118); g.quadraticCurveTo(90, 70, 190, 112); g.quadraticCurveTo(260, 96, 320, 110); g.lineTo(320, 200); g.lineTo(0, 200); g.fill();
  g.fillStyle = '#7fb2d6'; g.beginPath(); g.ellipse(214, 142, 96, 18, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#8fbf6c'; g.beginPath(); g.moveTo(0, 150); g.quadraticCurveTo(120, 128, 320, 168); g.lineTo(320, 200); g.lineTo(0, 200); g.fill();
  g.fillStyle = '#8c6a4c'; g.fillRect(74, 96, 9, 54);
  g.fillStyle = '#6fa457'; for (const [dx, dy, r] of [[0, 0, 26], [-18, 10, 17], [19, 9, 18], [3, -16, 17]]) { g.beginPath(); g.arc(78 + dx, 84 + dy, r, 0, Math.PI * 2); g.fill(); }
  return canvasTexture(c);
}
// One quad a screen. aState: the mode it shows, the mode it is changing to, how far along (0..1). The colours
// are finished display colours (like lane H's view), so nothing here is lit by the room: a screen is a light.
function screensMaterial(inbox, island, aspect) {
  return new THREE.ShaderMaterial({
    uniforms: { uInbox: { value: inbox }, uIsland: { value: island }, uDecode: { value: 0 }, uLit: { value: 1 }, uAspect: { value: aspect } },
    vertexShader: 'attribute vec3 aState; varying vec2 vUv; varying vec3 vState;\nvoid main(){ vUv = uv; vState = aState; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D uInbox; uniform sampler2D uIsland; uniform float uDecode; uniform float uLit; uniform float uAspect;',
      'varying vec2 vUv; varying vec3 vState;',
      'const vec3 DEAD = vec3(0.094, 0.094, 0.102);',
      'vec3 enc(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }',
      'vec3 look(float m){',
      '  if (m < 0.5) return texture2D(uInbox, vUv).rgb;',
      '  if (m < 1.5) return DEAD;',
      '  if (m < 2.5) {',
      '    float d = length((vUv - 0.5) * vec2(uAspect, 1.0));',
      '    vec3 dotc = mix(vec3(1.0, 0.914, 0.69), vec3(0.953, 0.741, 0.333), smoothstep(0.0, 0.012, d));',
      '    float core = 1.0 - smoothstep(0.012, 0.017, d);',
      '    return mix(vec3(0.02, 0.024, 0.031) + vec3(1.0, 0.8, 0.47) * 0.4 * exp(-d * d / 0.0012), dotc, core);',
      '  }',
      '  vec3 t = texture2D(uIsland, vUv).rgb;',
      '  return uDecode > 0.5 ? enc(t) : t;',
      '}',
      'void main(){ gl_FragColor = vec4(mix(DEAD * 0.8, mix(look(vState.x), look(vState.y), vState.z), uLit), 1.0); }'].join('\n'),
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

  const emit = (name, e) => { try { if (game.bus) game.bus.emit(name, e); } catch (err) { /* a listener's trouble is not the room's */ } };

  // ---------------------------------------------------------------- the room and its light
  const world = O.buildOfficeWorld();
  const sampleField = O.createFieldSampler(world);
  const ROWS = O.STRIPS.z.length;
  const others = O.DESKS.filter(d => !d.mine);
  // every switch: the cells it lights from; its field and how far that reaches are worked out when first lit
  const SRC = [
    { key: 'lamp', cells: [O.LIGHTS.lamp] },
    { key: 'screen', cells: [O.monitorSource(O.MINE)] },
    { key: 'window', cells: O.windowSources() },
    ...O.STRIPS.z.map((z, r) => ({ key: 'row' + r, cells: O.stripSources(r) })),
    ...others.map(d => ({ key: 'mon' + d.i, cells: [O.monitorSource(d)] })),
  ];
  const BIT = {};
  SRC.forEach((src, k) => { src.bit = 1 << k; BIT[src.key] = src.bit; });
  function source(k) {
    const src = SRC[k];
    if (!src.field) { src.field = O.officeLight(world, src.cells).block; src.reach = O.fieldReach(world, src.field); }
    return src;
  }
  // the light of a state of the switches as a grid: for the few props rebuilt as they change
  const stateFields = new Map();
  function stateField(bits) {
    let f = stateFields.get(bits);
    if (!f) {
      const on = [];
      for (let k = 0; k < SRC.length; k++) if (bits & SRC[k].bit) on.push(source(k).field);
      f = O.maxField(on, world.data.length);
      if (stateFields.size >= STATES_KEPT) stateFields.delete(stateFields.keys().next().value);
      stateFields.set(bits, f);
    }
    return f;
  }
  let nowField = stateField(0);
  const pair = [0, 0];
  const sampleNow = (x, y, z) => { pair[1] = sampleField(nowField, x, y, z); return pair; };
  const sampleMine = (x, y, z) => sampleNow(x + O.MINE.dx, y, z + O.MINE.dz);   // for things built round HOME

  // Meshes that stand still and take the room's light: where each vertex samples it, which vertices take it,
  // and one array of bytes per switch that reaches the mesh.
  const litList = [];
  function addLit(slot, mesh) {
    slot.set(mesh);
    const n = mesh.vertexCount, pts = new Float32Array(n * 3), mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      mask[i] = mesh.light[i * 4 + 1] === 255 ? 1 : 0;
      for (let c = 0; c < 3; c++) pts[i * 3 + c] = mesh.position[i * 3 + c] + (mesh.normal[i * 4 + c] / 127) * 0.15;
    }
    litList.push({ slot, n, pts, mask, bytes: new Array(SRC.length), states: new Map() });
    return slot;
  }
  function sourceBytes(t, k) {
    let a = t.bytes[k];
    if (a !== undefined) return a;
    const src = source(k), r = src.reach, f = src.field, p = t.pts;
    a = null;
    for (let i = 0; i < t.n; i++) {
      if (!t.mask[i]) continue;
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1 || z < r.z0 || z > r.z1) continue;
      const v = sampleField(f, x, y, z);
      if (v) { if (!a) a = new Uint8Array(t.n); a[i] = v; }
    }
    return (t.bytes[k] = a);     // null: this switch does not reach this mesh
  }
  function lightTable(t, bits) {
    let out = t.states.get(bits);
    if (!out) {
      out = new Uint8Array(t.n);
      for (let k = 0; k < SRC.length; k++) {
        if (!(bits & SRC[k].bit)) continue;
        const a = sourceBytes(t, k);
        if (a) for (let i = 0; i < t.n; i++) if (a[i] > out[i]) out[i] = a[i];
      }
      if (t.states.size >= STATES_KEPT) t.states.delete(t.states.keys().next().value);
      t.states.set(bits, out);
    }
    t.slot.light(out, t.mask);
  }

  // ---------------------------------------------------------------- meshes
  const build = (fn, light = PROBE) => { const b = O.createBuilder(light); fn(b); return b.finish(); };
  // The shell is meshed once and cut into the six panels; each carries what hangs on it when it peels.
  const shell = meshChunk(world, O.officeLight(world, []), 0, 0).solid;
  const split = O.splitShell(shell);
  const ATTACHED = { front: O.buildClock, back: O.buildSill, east: b => { O.buildDoor(b); O.buildBoard(b); }, ceiling: O.buildStripTrays };
  function panelMesh(k) {
    // the shell's faces drawn at half a block (a room seen up close), and cut finer the way they roll
    const sheet = O.subdivide(O.pickQuads(shell, split[k]), 2), flat = k === 'floor' ? sheet : O.tessellate(sheet, 1, 4);
    for (let i = 0; i < flat.vertexCount; i++) { flat.light[i * 4] = 0; flat.light[i * 4 + 1] = 255; }   // all of it takes the room's light
    return O.concatMeshes([flat, ATTACHED[k] ? build(ATTACHED[k]) : null]);
  }
  const backMat = displayOut(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide }), false);
  const panels = {};
  for (const k of O.PANEL_KEYS) {
    const s = addLit(new Slot(mats.solid, root), panelMesh(k));
    const back = new THREE.Mesh(s.mesh.geometry, backMat);
    back.frustumCulled = false; back.visible = false;
    root.add(back);
    panels[k] = { slot: s, back };
  }
  // Every desk is built once round props.js HOME and stood on its own column. Yours also has the cup; its
  // lamp and its screen are their own meshes (they switch).
  const deskHome = build(b => { O.buildDesk(b); O.buildChair(b); O.buildComputer(b, O.M, null); O.buildPaper(b); });
  const mine = addLit(new Slot(mats.solid, root), O.translateMesh(O.concatMeshes([deskHome, build(O.buildCup)]), O.MINE.dx, 0, O.MINE.dz));
  const desks = others.map(d => ({ d, slot: addLit(new Slot(mats.solid, root), O.translateMesh(deskHome, d.dx, 0, d.dz)) }));
  const fixtures = [
    ['cooler', O.buildCooler], ['printer', O.buildPrinter], ['shredder', O.buildShredder], ['plant', O.buildPlant],
    ...Array.from({ length: O.CABINETS.n }, (_, k) => ['cabinet-' + k, b => O.buildCabinet(b, k)]),
  ].map(([what, fn]) => ({ what, slot: addLit(new Slot(mats.solid, root), build(fn)) }));
  // Every screen on the floor: one mesh, a quad a desk (the computers above are built without their screens).
  // The other eleven first, in desk order (props.monitors and the stages switch those), then your own, which
  // mirrors the computer.
  const screens = (() => {
    const quads = [...others, O.MINE];
    const n = quads.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), state = new Float32Array(n * 12), idx = new Uint16Array(n * 6);
    quads.forEach((d, k) => {
      const sc = O.screenOf(d), x0 = sc.x - sc.w / 2, x1 = sc.x + sc.w / 2, y0 = sc.y - sc.h / 2, y1 = sc.y + sc.h / 2;
      pos.set([x0, y0, sc.z, x1, y0, sc.z, x1, y1, sc.z, x0, y1, sc.z], k * 12);
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], k * 8);
      idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aState', new THREE.BufferAttribute(state, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const hasDom = typeof document !== 'undefined';
    const standIn = hasDom ? islandStandIn() : null;
    const mesh = new THREE.Mesh(geo, screensMaterial(hasDom ? inboxTexture() : null, standIn, O.SCREEN.w / O.SCREEN.h));
    mesh.frustumCulled = false;
    root.add(mesh);
    // each: the mode shown, the mode it is changing to, how far along, how fast
    const all = quads.map(d => ({ d, from: MODES.inbox, to: MODES.inbox, k: 1, rate: 1 }));
    return { mesh, geo, base: pos.slice(), standIn, all, list: all.slice(0, others.length), mine: all[others.length], dirty: true };
  })();
  // what goes down with the floor when the room peels: each other desk (its screen with it) and each fixture
  const solidOf = what => O.SOLIDS.find(q => q.what === what);
  const sinkers = [
    ...desks.map(({ d, slot }, k) => ({ slot, box: solidOf('desk-' + d.i), screen: k, y: 0, sink: null })),
    ...fixtures.map(f => ({ slot: f.slot, box: solidOf(f.what), screen: -1, y: 0, sink: null })),
  ];
  // what switches: your lamp, the rows' diffusers (they ride the ceiling when it peels)
  const lampSlot = new Slot(mats.solid, root), rowLights = new Slot(mats.solid, root);
  lampSlot.mesh.position.set(O.MINE.dx, 0, O.MINE.dz);
  const blinds = new Slot(mats.solid, root), backdrop = new Slot(mats.solid, root), drips = new Slot(mats.solid, root), leavesSlot = new Slot(mats.solid, root);
  const flower = new Slot(mats.solid, root);
  { const b = O.createBuilder(); O.buildFlower(b); flower.set(b.finish()); }
  flower.mesh.position.set(O.CUP_RIM.x, O.CUP_RIM.y, O.CUP_RIM.z);
  flower.mesh.visible = false;
  drips.mesh.position.set(O.MINE.dx, 0, O.MINE.dz);      // built round HOME, like the desk they run down
  // light from the blinds: bars on the wall in front of you and on the floor behind you
  const stripeWall = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.3), stripeMaterial(time));
  stripeWall.position.set(O.SEAT.x - 0.6, O.ROOM.y1 - 0.68, O.ROOM.z0 + 0.006);      // clear of the clock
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
  // The errand's things (phase 5, lane errand; src/office/errand.js drives them through props.jobLight and
  // props.printout): the printer's job light and its glow, the printout in the tray or going into the
  // shredder (in the room's frame), and the printout in your hand. That one is placed from the camera as it
  // is drawn (so it never lags the view by a frame) and drawn over the room with a material of its own that
  // shares the office's uniforms: held close to the eye, it can never be seen cutting into a wall or a desk.
  const jobLights = [false, true].map(on => { const sl = new Slot(mats.solid, root); sl.set(build(b => O.buildJobLight(b, on))); return sl; });
  jobLights[1].mesh.visible = false;
  const jobHalo = halo(root, [O.JOB_GLOW.x, O.JOB_GLOW.y, O.JOB_GLOW.z], 0.4, tex);
  const pageMesh = build(b => O.buildPrintout(b));
  const pageSlot = new Slot(mats.solid, root);
  pageSlot.set(pageMesh); pageSlot.mesh.visible = false; pageSlot.mesh.rotation.order = 'YXZ';
  const handMat = R.officeUniforms ? createMemoryMaterial(R.officeUniforms, 'solid') : null;
  if (handMat) { handMat.depthTest = false; handMat.depthWrite = false; }
  const handSlot = new Slot(handMat || mats.solid, scene, { order: 20 });
  handSlot.set(pageMesh); handSlot.mesh.visible = false; handSlot.mesh.receiveShadow = false; handSlot.mesh.matrixAutoUpdate = false;
  const handAt = new THREE.Matrix4();
  handSlot.mesh.onBeforeRender = (r, sc, cam) => { handSlot.mesh.matrixWorld.multiplyMatrices(cam.matrixWorld, handAt); };

  // ---------------------------------------------------------------- state
  // night: 0..1, eases in while the lamp is out (the blinds' light dims with it: only the monitor glows)
  // rows: which rows of strip lights are on; rowShown: which are lit this instant (a row stutters as it
  // strikes); blackout: everything dark whatever the switches say
  const S = {
    stage: 0, glow: 0, drips: 0, peel: 0, flowerOn: false, flowerT: 0, lampOn: true, lampLit: true, placed: false, night: 0, dawn: 0,
    rows: O.STRIPS.z.map(() => true), rowShown: O.STRIPS.z.map(() => true), blackout: false,
  };
  const shownGlow = () => (S.blackout ? 0 : S.glow * (1 - 0.6 * S.night * (1 - S.dawn)));
  const built = { bits: -1, lamp: null, rows: null, dark: null, glow: -1, drips: -1, peel: 0, leaves: false, revealed: false };
  let ownMode = 'work';         // what the computer says its screen is doing (props.js OWN_SCREEN)
  const tweens = new Map();     // prop -> {from, to, delay, dur, t}
  let flicker = null;           // {t, dur} while the lamp is going out
  let stageRun = null;          // {t, dur, resolve, then}
  let lightRun = null;          // {t, steps: [{at, fn}], i, dur, resolve} while the rows go out or come on
  let screenRun = null;         // {t, steps: [{at, k}], i, dur, mode, resolve} while the screens change one by one
  let announced = false;
  let leafTimer = 0.3, leafN = 0, clock = 0;
  const leaves = [];
  const kept = [];              // the island's blocks inside the room: {x, y, z, band, out} (out: out of sight now)
  let keptOut = 0;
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

  // ---------------------------------------------------------------- the strip lights
  const rowSpot = O.STRIPS.z.map(z => W({ x: (O.ROOM.x0 + O.ROOM.x1) / 2, y: O.ROOM.y1 - 0.08, z }));
  const litRows = () => S.rows.reduce((n, on) => n + (on ? 1 : 0), 0);
  const tellLights = () => emit('office:lights', { lit: S.blackout ? 0 : litRows(), of: ROWS });
  function switchRow(r, on) {
    S.rows[r] = S.rowShown[r] = on;
    emit('office:clack', { row: r, x: rowSpot[r].x, y: rowSpot[r].y, z: rowSpot[r].z, on });
    tellLights();
  }
  // the rows as a stage leaves them, at once and without a sound of their own
  function restRows(on) {
    cancelLights();
    const was = litRows();
    for (let r = 0; r < ROWS; r++) S.rows[r] = S.rowShown[r] = on;
    if (was !== litRows()) tellLights();
  }
  function cancelLights() {
    if (!lightRun) return;
    const r = lightRun;
    lightRun = null;
    for (let k = 0; k < ROWS; k++) S.rowShown[k] = S.rows[k];     // no row is left mid-stutter
    r.resolve();
  }
  function stepLights(dt) {
    const r = lightRun;
    if (!r) return;
    r.t += dt;
    while (r.i < r.steps.length && r.steps[r.i].at <= r.t + 1e-9) r.steps[r.i++].fn();
    if (lightRun === r && r.t >= r.dur && r.i >= r.steps.length) { lightRun = null; r.resolve(); }
  }
  // Timed switchings (props.js plans them); what is due at once happens now and is on screen before
  // anything else is drawn.
  function runLights(steps, dur) {
    return new Promise(resolve => {
      lightRun = { t: 0, steps, i: 0, dur, resolve };
      stepLights(0);
      applyLight();
    });
  }
  function rowsOut(seconds, lampToo) {
    cancelLights();
    const plan = O.lightsOutPlan(S.rows, lampToo && (S.lampOn || S.lampLit), seconds);
    if (!plan.length) return Promise.resolve();
    return runLights(plan.map(p => ({ at: p.at, fn: p.lamp ? () => lamp(false) : () => switchRow(p.row, false) })), Math.max(0, Number(seconds) || 0));
  }
  const lightsOut = (seconds = 4) => rowsOut(seconds, true);
  function lightsOn(seconds = 2.5) {
    cancelLights();
    const dark = S.blackout || litRows() > 0;
    S.blackout = false;
    for (let r = 0; r < ROWS; r++) S.rows[r] = S.rowShown[r] = false;
    lamp(false);
    if (dark) tellLights();
    const plan = O.lightsOnPlan(seconds, O.STAGES[S.stage].lamp);
    return runLights(plan.map(p => ({ at: p.at, fn: p.lamp ? () => lamp(true) : p.strike ? () => switchRow(p.row, true) : () => { S.rowShown[p.row] = p.shown; } })), Math.max(0, Number(seconds) || 0));
  }
  // ---------------------------------------------------------------- the screens
  const modeName = m => Object.keys(MODES).find(k => MODES[k] === m);
  function showOn(sc, mode) {
    const m = MODES[mode];
    if (sc.to === m) return;
    // from whatever it shows this instant (mid-change: whichever of the two is nearer)
    sc.from = sc.k >= 0.5 ? sc.to : sc.from;
    sc.to = m; sc.k = 0; sc.rate = 1 / FADE[mode];
    screens.dirty = true;
  }
  function cancelScreens() {
    if (!screenRun) return;
    const r = screenRun;
    screenRun = null;
    r.resolve();
  }
  // the screens as a stage leaves them: all of them, at once
  function restScreens(mode) {
    cancelScreens();
    for (const sc of screens.list) { sc.from = sc.to = MODES[mode]; sc.k = 1; }
    screens.dirty = true;
  }
  function monitors(mode, o = {}) {
    if (!(mode in MODES)) return Promise.resolve();
    cancelScreens();
    const seconds = Math.max(0, Number(o.seconds) || 0);
    const order = O.screenOrder(others, o.order === 'far' ? 'far' : 'random', rand).filter(k => screens.list[k].to !== MODES[mode]);
    if (!order.length) return Promise.resolve();
    if (!seconds) { for (const k of order) showOn(screens.list[k], mode); applyLight(); return Promise.resolve(); }
    const gap = seconds / order.length;
    return new Promise(resolve => {
      screenRun = { t: 0, steps: order.map((k, n) => ({ at: n * gap, k })), i: 0, dur: seconds, mode, resolve };
      stepScreens(0);
      applyLight();
    });
  }
  function stepScreens(dt) {
    const r = screenRun;
    if (r) {
      r.t += dt;
      while (r.i < r.steps.length && r.steps[r.i].at <= r.t + 1e-9) showOn(screens.list[r.steps[r.i++].k], r.mode);
      if (r.t >= r.dur && r.i >= r.steps.length) { screenRun = null; r.resolve(); }
    }
    // the fades, and lane H's live island once it exists
    let showsIsland = false;
    for (const sc of screens.all) {
      if (sc.k < 1) { sc.k = Math.min(1, sc.k + dt * sc.rate); screens.dirty = true; }
      if (sc.to === MODES.island || (sc.k < 1 && sc.from === MODES.island)) showsIsland = true;
    }
    const u = screens.mesh.material.uniforms;
    if (showsIsland) {
      const live = office.haunt && office.haunt.texture, tex = live && live.isTexture ? live : screens.standIn;
      if (u.uIsland.value !== tex) { u.uIsland.value = tex; u.uDecode.value = tex.colorSpace === THREE.SRGBColorSpace ? 1 : 0; }
    }
    u.uLit.value = S.blackout ? 0 : 1;
    if (screens.dirty) {
      const a = screens.geo.attributes.aState;
      screens.all.forEach((sc, k) => { for (let v = 0; v < 4; v++) a.setXYZ(k * 4 + v, sc.from, sc.to, sc.k); });
      a.needsUpdate = true;
      screens.dirty = false;
    }
  }
  // a screen lights its desk while it shows the inbox or the island
  const screenLit = sc => sc.to === MODES.inbox || sc.to === MODES.island;
  // Your own screen follows the computer, whatever the other eleven are doing.
  function mirrorComputer(mode) {
    const m = O.ownScreenMode(mode);
    if (m === ownMode) return;
    ownMode = m;
    showOn(screens.mine, O.ownScreen(m).look);
  }
  if (game.bus && typeof game.bus.on === 'function') game.bus.on('desktop:screen', e => mirrorComputer(e && e.mode));

  function blackout(on) {
    on = !!on;
    if (on === S.blackout) return;
    S.blackout = on;
    tellLights();
    applyLight();
  }

  // ---------------------------------------------------------------- the errand's things
  // props.jobLight(on): the printer's job light lit or dark (the errand blinks it). props.printout(where, k):
  // where the printout is: 'none'; 'tray' (k 0 in the slot .. 1 out in the tray); 'shred' (k 0 held over the
  // shredder's slot .. 1 gone into it); 'hand' (k 0 lowered out of view .. 1 held up at the bottom right).
  // Both only note what is asked; update() shows it, touching the meshes only when something changed.
  const PAGE_WHERE = new Set(['none', 'tray', 'shred', 'hand']);
  const errandS = { job: false, where: 'none', k: 0 };
  const errandShown = { job: null, halo: -1, where: null, k: -1 };
  function jobLight(on) { errandS.job = !!on; }
  function printout(where, k = 1) { errandS.where = PAGE_WHERE.has(where) ? where : 'none'; errandS.k = clamp01(k); }
  const handE = new THREE.Euler(0, 0, 0, 'XYZ'), handQ = new THREE.Quaternion(), handP = new THREE.Vector3(), handS = new THREE.Vector3();
  function showErrand() {
    const gone = S.placed || S.peel > 0 || S.blackout;   // the page and the light show their own tone: not in the dark
    const job = !gone && errandS.job;
    if (job !== errandShown.job) { errandShown.job = job; jobLights[0].mesh.visible = !job && !gone; jobLights[1].mesh.visible = job; }
    const haloLevel = job ? 0.5 : 0;
    if (haloLevel !== errandShown.halo) { errandShown.halo = haloLevel; jobHalo.material.color.setRGB(0.9, 0.9, 0.88).multiplyScalar(haloLevel); }
    if (gone && jobLights[0].mesh.visible) jobLights[0].mesh.visible = false;
    const where = gone ? 'none' : errandS.where, k = errandS.k;
    const world = where === 'tray' || (where === 'shred' && k < 1), hand = where === 'hand' && k > 0.001;
    if (where !== errandShown.where || k !== errandShown.k) {
      errandShown.where = where; errandShown.k = k;
      pageSlot.mesh.visible = world;
      handSlot.mesh.visible = hand;
      if (world) {
        const p = where === 'tray' ? O.trayPage(k) : O.shredPage(k);
        pageSlot.mesh.position.set(p.x, p.y, p.z);
        pageSlot.mesh.rotation.set(p.rx, p.ry, p.rz, 'YXZ');
      }
      if (hand) {
        const p = O.handPage(k);
        handQ.setFromEuler(handE.set(p.rx, p.ry, p.rz, 'XYZ'));
        handAt.compose(handP.set(p.x, p.y, p.z), handQ, handS.set(p.s, p.s, p.s));
      }
    }
  }

  function snapTo(n) {
    const st = O.STAGES[n];
    tweens.clear();
    S.glow = st.glow; S.drips = st.drips; S.peel = st.peel;
    cupFlower(st.flower, { instant: true });
    lamp(st.lamp, { instant: true });
    restRows(st.rows);
    restScreens(st.monitors);
    S.night = st.lamp ? 0 : 1;
    // a few leaves already lie behind the chair once the blinds have glowed (until the floor goes)
    leaves.length = 0;
    if (n >= 2 && n < 5) for (let k = 0; k < 3; k++) leaves.push(restingLeaf());
    if (st.peel >= 1) placeMeadowDesk();
  }

  function setStage(n, opts = {}) {
    n = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    if (stageRun) { const r = stageRun.resolve; stageRun = null; r(); }
    // a stage set in the dark is simply there when the dark lifts
    const step = n === S.stage + 1 && !opts.instant && !S.placed && !S.blackout;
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
      else if (prop === 'rows') { if (to) restRows(true); else rowsOut(d, false); }
      else if (prop === 'monitors') monitors(to, { seconds: d });
      else if (prop === 'flower') { tweens.set('flower', { to, delay, dur: d, t: 0 }); }
      else tweens.set(prop, { from: S[prop], to, delay, dur: d, t: 0 });
    }
    return new Promise(resolve => {
      stageRun = { t: 0, dur, resolve, then: null };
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
    for (const c of kept) if (c.out && R.chunks) R.chunks.unhide(c.x, c.y, c.z);
    kept.length = 0; keptOut = 0;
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

  // ---------------------------------------------------------------- the peel: the island under the room
  // The island's ground under the room, column by column: how many blocks below the floor it lies (0 where
  // it is level with the floor or higher). Read when the peel first needs it; with it, when and how far
  // each square of the floor and each thing standing on it goes down.
  const COLS_X = O.ROOM.x1 - O.ROOM.x0, COLS_Z = O.ROOM.z1 - O.ROOM.z0;
  const colOf = (x, z) => Math.min(COLS_Z - 1, Math.max(0, Math.floor(z - O.ROOM.z0))) * COLS_X + Math.min(COLS_X - 1, Math.max(0, Math.floor(x - O.ROOM.x0)));
  const open = id => !id || (BLOCKS[id] && BLOCKS[id].render === 'cross');      // air, or grass blades and flowers
  const islandCol = (lx, lz) => { const c = W({ x: lx + 0.5, y: 0, z: lz + 0.5 }); return [Math.floor(c.x), Math.floor(c.z)]; };
  let below = null, floorTh = null, floorDrop = null;
  function readGround() {
    if (below) return;
    below = new Float32Array(COLS_X * COLS_Z);
    const gw = game.world, fy = place.cell.y;
    if (gw && typeof gw.get === 'function') {
      for (let lz = O.ROOM.z0; lz < O.ROOM.z1; lz++) for (let lx = O.ROOM.x0; lx < O.ROOM.x1; lx++) {
        const [x, z] = islandCol(lx, lz);
        let y = fy - 1;
        while (y > 0 && open(gw.get(x, y, z))) y--;
        below[colOf(lx, lz)] = fy - 1 - y;
      }
    }
    // the floor goes a small square at a time: each square whole, when its own spot's turn comes
    const m = panels.floor.slot.base, n = m.vertexCount;
    floorTh = new Float32Array(n); floorDrop = new Float32Array(n);
    for (let q = 0; q < n; q += 4) {
      let cx = 0, cz = 0;
      for (let v = 0; v < 4; v++) { cx += m.position[(q + v) * 3] / 4; cz += m.position[(q + v) * 3 + 2] / 4; }
      const th = O.floorThreshold(cx, cz), d = O.floorDepth(below[colOf(cx, cz)]);
      for (let v = 0; v < 4; v++) { floorTh[q + v] = th; floorDrop[q + v] = d; }
    }
    // a desk or a fixture goes down as far as the lowest ground under it
    for (const sk of sinkers) {
      let b = 0;
      for (let z = Math.floor(sk.box.z0); z < sk.box.z1; z++) for (let x = Math.floor(sk.box.x0); x < sk.box.x1; x++) b = Math.max(b, below[colOf(x, z)]);
      sk.sink = O.sinkOf(sk.box, b);
    }
  }
  // The island's own blocks inside the room (a hillside, a tree) are kept out of sight until the floor is
  // about to go there. A column with anything inside the room is hidden all the way up: a hilltop or a
  // crown left floating over the room once the ceiling has rolled away would give the island away.
  // They are hidden as open air (chunks.hide's open): the hillside the room cuts is lit as the daylight it
  // stands in, not as the inside of a hill.
  function hideIsland() {
    if (!R.chunks || !game.world) return;
    const gw = game.world, y0 = place.cell.y, y1 = y0 + (O.ROOM.y1 - O.ROOM.y0);
    for (let lz = O.ROOM.z0; lz < O.ROOM.z1; lz++) for (let lx = O.ROOM.x0; lx < O.ROOM.x1; lx++) {
      const [x, z] = islandCol(lx, lz);
      let inRoom = false;
      for (let y = y0; y < y1 && !inRoom; y++) inRoom = !!gw.get(x, y, z);
      if (!inRoom) continue;
      const band = O.revealBand(lx + 0.5, lz + 0.5), top = Math.min(gw.sy - 1, gw.topY(x, z) + 1);
      for (let y = y0; y <= top; y++) {
        if (!gw.get(x, y, z)) continue;
        R.chunks.hide(x, y, z, OPEN_AIR);
        kept.push({ x, y, z, band, out: true });
        keptOut++;
      }
    }
  }
  // each block is in sight once the floor's turn has begun and reached its band (and out again if the peel
  // runs back): none of them before the floor starts to go
  function showIsland(tauFloor) {
    for (const c of kept) {
      const out = !(tauFloor > 0 && c.band <= tauFloor + 1e-9);
      if (out === c.out) continue;
      c.out = out;
      if (out) { R.chunks.hide(c.x, c.y, c.z, OPEN_AIR); keptOut++; } else { R.chunks.unhide(c.x, c.y, c.z); keptOut--; }
    }
  }

  // ---------------------------------------------------------------- applying the state
  function lightBits() {
    if (S.blackout) return 0;
    let b = O.ownScreen(ownMode).glow ? BIT.screen : 0;
    if (S.lampLit) b |= BIT.lamp;
    if (shownGlow() >= 0.5 && S.peel === 0) b |= BIT.window;
    for (let r = 0; r < ROWS; r++) if (S.rowShown[r]) b |= BIT['row' + r];
    for (const sc of screens.list) if (screenLit(sc)) b |= BIT['mon' + sc.d.i];
    return b;
  }
  // The lights as they stand now, on every mesh. Cheap when nothing changed.
  function applyLight() {
    const bits = lightBits();
    if (bits !== built.bits) {
      for (const t of litList) lightTable(t, bits);
      nowField = stateField(bits);
      built.bits = bits;
      built.lamp = built.rows = null; built.glow = -1;      // these sample the new light
    }
    const lampOn = S.lampLit && !S.blackout;
    if (lampOn !== built.lamp) { lampSlot.set(build(b => O.buildLamp(b, lampOn), sampleMine)); built.lamp = lampOn; }
    const rows = S.blackout ? 0 : S.rowShown.reduce((m, on, r) => m | (on ? 1 << r : 0), 0);
    if (rows !== built.rows) {
      rowLights.set(build(b => O.buildStripDiffusers(b, S.rowShown.map(on => on && !S.blackout)), sampleNow));
      built.rows = rows;
      if (S.peel > 0) bendPanel('ceiling', [rowLights], true);
    }
    // painted things glow by themselves: in a blackout they are simply not drawn
    if (S.blackout !== built.dark) {
      built.dark = S.blackout;
      drips.mesh.visible = !!drips.base && !S.blackout;
      leavesSlot.mesh.visible = !!leavesSlot.base && !S.blackout;
    }
  }
  function rebuildGlow() {
    const q = Math.round(shownGlow() * 64) / 64;
    blinds.set(build(b => O.buildBlinds(b, q), sampleNow));
    backdrop.set(build(b => O.buildBackdrop(b, q), sampleNow));
    built.glow = q;
    for (const m of [stripeWall, stripeFloor]) { m.material.uniforms.uGlow.value = q * 0.55; m.material.uniforms.uOpen.value = q; m.visible = q > 0.005 && S.peel === 0; }
    if (S.peel > 0) bendPanel('back', [blinds], true);
  }
  function rebuildDrips() {
    const q = Math.round(S.drips * 200) / 200;
    const b = O.createBuilder(); O.buildDrips(b, q); drips.set(b.finish());
    drips.mesh.visible = !!drips.base && !S.blackout;
    built.drips = q;
  }
  function rebuildLeaves() {
    const b = O.createBuilder(); O.buildLeaves(b, leaves); leavesSlot.set(b.finish());
    leavesSlot.mesh.visible = !!leavesSlot.base && !S.blackout;
    if (S.peel > 0) { readGround(); sinkLeaves(O.panelTime('floor', S.peel), 0.012); }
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
  function sinkLeaves(tau, lift) {
    const sl = leavesSlot;
    if (lift === 0) sl.unbend();
    else if (tau < 1) sl.bend((p, n, op, on) => { op[0] = p[0]; op[2] = p[2]; op[1] = p[1] + lift - O.floorDepth(below[colOf(p[0], p[2])]) * O.floorSink(p[0], p[2], tau); on[0] = n[0]; on[1] = n[1]; on[2] = n[2]; });
    sl.mesh.visible = tau < 1 && !!sl.base && !S.blackout;
  }
  // The floor, lifted a hair over the meadow while the room peels, then down a square at a time.
  function sinkFloor(force = false) {
    const tau = O.panelTime('floor', S.peel), lift = S.peel > 0 ? 0.012 : 0, key = tau + ':' + lift;
    if (!force && panels.floor.tau === key) return tau;
    panels.floor.tau = key;
    const fl = panels.floor.slot;
    if (lift === 0) fl.unbend();
    else if (tau < 1) fl.drop(floorTh, floorDrop, tau, lift);
    fl.mesh.visible = tau < 1 && !!fl.base;
    sinkLeaves(tau, lift);
    return tau;
  }
  // The other desks and the fixtures, each down in one piece, and the screens with their desks.
  function sinkThings(tau) {
    let screensMoved = false;
    for (const sk of sinkers) {
      const y = sk.sink ? -O.sunk(sk.sink, tau) : 0;
      if (y === sk.y) continue;
      sk.y = y;
      sk.slot.mesh.position.y = y;
      sk.slot.mesh.visible = !!sk.slot.base && !(sk.sink && tau >= sk.sink.to);
      if (sk.screen >= 0) screensMoved = true;
    }
    if (!screensMoved) return;
    const a = screens.geo.attributes.position;
    for (const sk of sinkers) if (sk.screen >= 0) for (let v = 0; v < 4; v++) a.array[(sk.screen * 4 + v) * 3 + 1] = screens.base[(sk.screen * 4 + v) * 3 + 1] + sk.y;
    a.needsUpdate = true;
  }
  function applyPeel() {
    if (S.peel > 0) readGround();
    for (const k of O.PANEL_KEYS) if (k !== 'floor') bendPanel(k, k === 'back' ? [blinds] : k === 'ceiling' ? [rowLights] : []);
    const tf = sinkFloor();
    sinkThings(tf);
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
    stepLights(dt);
    stepScreens(dt);
    if (!announced) {       // once everyone is there: the hum's first word, and what the computer is doing
      announced = true;
      tellLights();
      if (game.desktop && typeof game.desktop.screenMode === 'string') mirrorComputer(game.desktop.screenMode);
    }
    if (stageRun) {
      stageRun.t += dt;
      if (stageRun.t >= stageRun.dur && !tweens.size && !flicker && !lightRun && !screenRun) { const r = stageRun; stageRun = null; if (r.then) r.then(); r.resolve(); }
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
    showErrand();
    if (S.placed) { if (R.setReveal && R.layer === 'office') R.setReveal(1); return; }

    applyLight();
    if (Math.abs(Math.round(shownGlow() * 64) / 64 - built.glow) > 1e-6) rebuildGlow();
    if (Math.abs(Math.round(S.drips * 200) / 200 - built.drips) > 1e-6) rebuildDrips();
    const moving = stepLeaves(dt);
    if (moving || built.leaves !== leaves.length || (S.peel !== built.peel && leaves.length)) { rebuildLeaves(); built.leaves = moving ? -1 : leaves.length; }
    const flowerShown = S.flowerT > 0 && !S.blackout;
    if (S.flowerT !== ft || flower.mesh.visible !== flowerShown) {
      const s = Math.max(0.001, easeBack(S.flowerT));
      flower.mesh.scale.set(s, s, s);
      flower.mesh.visible = flowerShown;
    }
    // the halos: the lamp's while it is lit, your screen's while it glows, stronger the darker the room
    const lit = S.blackout ? 0 : 1, dim = S.lampLit || S.rowShown[0] ? 0.16 : 0.3;
    lampHalo.material.color.setRGB(0.85, 0.82, 0.76).multiplyScalar(S.lampLit ? 0.5 * lit : 0);
    screenHalo.material.color.setRGB(0.55, 0.57, 0.6).multiplyScalar(O.ownScreen(ownMode).glow ? dim * lit * (1 - S.peel) : 0);
    windowHalo.material.color.setRGB(1.0, 0.72, 0.36).multiplyScalar(S.peel > 0 ? 0 : 0.32 * shownGlow());
    if (R.setReveal) R.setReveal(S.peel);
    if (S.peel !== built.peel) applyPeel();
    backMat.color.setRGB(palette.paper.x, palette.paper.y, palette.paper.z, THREE.SRGBColorSpace);
  }

  // ---------------------------------------------------------------- first look
  applyLight();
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
    props: { blindsGlow, cupFlower, drips: setDrips, lamp, peel, dawn, lightsOut, lightsOn, blackout, monitors, jobLight, printout },
    get stage() { return S.stage; },
    get placed() { return S.placed; },
    get state() { return { stage: S.stage, glow: S.glow, flower: S.flowerT, lamp: S.lampLit, drips: S.drips, peel: S.peel, placed: S.placed, leaves: leaves.length, dawn: S.dawn, rows: litRows(), rowsOf: ROWS, blackout: S.blackout, monitors: screens.list.map(sc => modeName(sc.to)), screen: ownMode, hidden: keptOut }; },
    get meadowGroup() { return meadow; },
  };
  return office;
}

// No meadow desk in this world (a world from before lane W's spot): stand the office on the spawn.
function fallbackSpot(world) {
  const s = (world && world.spawn) || { x: 0, y: 1, z: 0, yaw: 0 };
  return { x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z), yaw: s.yaw || 0 };
}
