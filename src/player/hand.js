// The first-person arm (a squared-off forearm and a blocky fist) and whatever it holds, drawn in
// game.renderer.handScene on top of the world. It bobs with the walk, sways with the view, swings on
// break / place / attack, dips to change items, breathes when idle, and is lit like the world around
// the player: the prototype's time-of-day light, darkened in caves, warmed by nearby lanterns.
import * as THREE from 'three';
import { buildArm, buildHeld, bendForearm, ARM } from './hand-models.js';

// The fist sits at a fixed place on screen whatever the window's shape: ANCHOR is where the point it
// turns about lands in normalised screen coordinates (x right, y up), at DEPTH in front of the hand
// camera. It is drawn at SCALE of the prototype's size so it never crowds the hotbar.
const ANCHOR = [0.63, -0.8], DEPTH = 0.5, SCALE = 0.75;
export const REST_ROT = [-0.12, -0.42, 0.18];
const SWING_TIME = 0.24;        // seconds; mining ticks come every 0.22 s so the swings run together
const DIP_SPEED = 4;            // the item-change dip runs 1 -> 0 at this rate per second
const SHOWN_IN = new Set(['play', 'inventory', 'note', 'resuming']);

// The prototype's light keys (afternoon, golden hour, dusk, night), placed by game.time.look().
const KEYS = [
  { t: 0, sun: '#fff3df', sunI: 2.7, hs: '#e3ecf7', hg: '#a49b85', hI: 1.55 },
  { t: 0.4, sun: '#ffd29c', sunI: 3.0, hs: '#f1dfc6', hg: '#8c7a66', hI: 1.4 },
  { t: 0.7, sun: '#ff9f78', sunI: 1.3, hs: '#aa9cc2', hg: '#4f4352', hI: 1.0 },
  { t: 1, sun: '#a9bdf0', sunI: 0.9, hs: '#55679f', hg: '#272b42', hI: 1.05 },
].map(k => Object.assign(k, { sunC: new THREE.Color(k.sun), hsC: new THREE.Color(k.hs), hgC: new THREE.Color(k.hg) }));
const LAMP = new THREE.Color('#ffc98a');
const NIGHT = KEYS[KEYS.length - 1];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// Swing shape: a fast stroke out and a slower return. ease(u) = 1 - (1 - u)^2, height = sin(pi * ease).
const swingEase = u => 1 - (1 - u) * (1 - u);
const swingHeight = u => Math.sin(Math.PI * swingEase(u));
const risingAt = h => 1 - Math.sqrt(1 - Math.asin(clamp(h, 0, 1)) / Math.PI);
// How far the hand turns from REST_ROT at swing height s (0..1), written into `out` as [x, y, z]: a tool
// chops harder than a block or a bare fist. `follow` (-1..1) is the little sideways follow-through.
export function swingTurn(out, s, follow, isTool) {
  out[0] = -s * (isTool ? 0.8 : 0.45); out[1] = s * 0.2 + follow * 0.04; out[2] = s * (isTool ? 0.32 : 0.15);
  return out;
}

export function createHand(game) {
  const R = game.renderer;
  const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  const glow = new THREE.PointLight(0xffc46b, 0, 0.5, 2);     // a held torch or lantern lights the arm
  const rig = new THREE.Group(), hand = new THREE.Group(), slot = new THREE.Group();
  const arm = buildArm();
  rig.add(hand); hand.add(arm.group); hand.add(slot); hand.add(glow);
  rig.scale.setScalar(SCALE); rig.rotation.set(...REST_ROT);
  R.handScene.add(hemi, sun, rig);

  const models = new Map();
  let wantKey, shownKey = null, shown = null, glowPower = 0;
  let dip = 0, swingU = 1, swinging = false, clock = 0, light = 1, warm = 0;
  const sway = { x: 0, y: 0 };
  const stillMotion = { bobPhase: 0, amount: 0, landKick: 0, sprint: 0 };
  const sunDir = new THREE.Vector3(), camInv = new THREE.Quaternion();
  const turn = [0, 0, 0], partQ = new THREE.Quaternion(), partE = new THREE.Euler();

  function model(key) {
    if (!key) return null;
    if (!models.has(key)) {
      let m = null;
      try { m = buildHeld(game, key); } catch (e) { console.error('[hand] could not build a model for ' + key, e); }
      models.set(key, m);
    }
    return models.get(key);
  }

  function show(key) {
    shownKey = key;
    slot.clear();
    shown = model(key);
    glow.removeFromParent();
    glowPower = 0;
    if (!shown) { hand.add(glow); return; }
    shown.group.position.set(...shown.pose.pos);
    shown.group.rotation.set(...shown.pose.rot);
    slot.add(shown.group);
    if (shown.light) { glow.color.set(shown.light.color); glow.position.set(...shown.light.at); shown.group.add(glow); glowPower = shown.light.power; }
    else hand.add(glow);
  }

  // Change what the hand holds: it dips out of view, the item changes at the bottom, it rises again.
  function setHeld(key, instant = false) {
    key = key || null;
    if (key === wantKey) return;
    wantKey = key;
    if (instant) { dip = 0; show(key); return; }
    if (dip === 0) dip = 1;
    else if (dip < 0.5) dip = 1 - dip;            // already rising: go back down from the same height
  }

  function swing() {
    swingU = swinging ? risingAt(swingHeight(swingU)) : 0;
    swinging = true;
  }

  const heldOf = p => (p && p.inventory ? p.inventory.slots[p.inventory.selected] || null : null);
  const sync = e => { const p = game.localPlayer; if (p && (!e || e.id === p.id)) setHeld(heldOf(p)); };
  if (game.bus) { game.bus.on('inventory:selected', sync); game.bus.on('inventory:changed', sync); }
  setHeld(heldOf(game.localPlayer), true);

  function lightUp(dt, p) {
    const time = game.time;
    const look = time && time.look ? time.look() : 0;
    let i = 0;
    while (i < KEYS.length - 2 && look > KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1], f = smooth((look - a.t) / (b.t - a.t));
    hemi.color.lerpColors(a.hsC, b.hsC, f);
    hemi.groundColor.lerpColors(a.hgC, b.hgC, f);
    sun.color.lerpColors(a.sunC, b.sunC, f);

    // How lit the player's eye is compared with open sky right now (1 outdoors, low in a cave).
    const cam = R.camera, e = cam.position;
    let here = 1, sky = 1, skyLight = 15, blockLight = 0;
    try {
      if (R.lightAt) { here = R.lightAt(e.x, e.y, e.z); sky = R.lightAt(e.x, game.world.sy + 2, e.z); }
      if (game.light && game.light.getSky) {
        const x = Math.floor(e.x), y = Math.floor(e.y), z = Math.floor(e.z);
        skyLight = game.light.getSky(x, y, z); blockLight = game.light.getBlock(x, y, z);
      }
    } catch (err) { /* a light lane mid-rewrite must not take the hand down */ }
    const night = time && time.nightAmount ? time.nightAmount() : 0;
    const k = 1 - Math.exp(-5 * dt);
    light += (clamp(sky > 0.02 ? here / sky : here, 0.2, 1.15) - light) * k;
    warm += ((blockLight / 15) * (1 - (skyLight / 15) * (1 - night)) - warm) * k;

    // The world draws darkness as indigo paper, so a dark arm turns indigo rather than black.
    const dark = clamp((0.6 - light) / 0.4, 0, 1) * 0.75;
    hemi.color.lerp(NIGHT.hsC, dark); hemi.groundColor.lerp(NIGHT.hgC, dark);
    // A torch or lantern in the hand warms the whole arm in the dark. Its own point light only reaches
    // the faces turned towards the flame, and a square fist turns most of itself away from it.
    const carried = Math.min(1, glowPower) * Math.max(night, dark / 0.75) * 0.5;
    hemi.color.lerp(LAMP, clamp(warm + carried, 0, 0.8));
    hemi.groundColor.lerp(LAMP, carried * 0.6);
    hemi.intensity = (a.hI + (b.hI - a.hI) * f) * 1.1 * light + (warm + carried) * 0.9;
    sun.intensity = (a.sunI + (b.sunI - a.sunI) * f) * 0.8 * light * (skyLight / 15) ** 2;
    glow.intensity = glowPower * 0.11 * (0.94 + 0.06 * Math.sin(clock * 7.3));

    if (time && time.sunDirection) {
      time.sunDirection(sunDir);
      camInv.copy(cam.quaternion).invert();
      sun.position.copy(sunDir).applyQuaternion(camInv);
    }
  }

  function update(dt) {
    const p = game.localPlayer;
    clock += dt;
    rig.visible = !!p && !p.dead && SHOWN_IN.has(game.mode);
    if (!rig.visible) return;

    const key = heldOf(p);
    if (key !== wantKey) setHeld(key);
    if (dip > 0) dip = Math.max(0, dip - dt * DIP_SPEED);
    if (wantKey !== shownKey && dip <= 0.5) show(wantKey);
    if (swinging) { swingU += dt / SWING_TIME; if (swingU >= 1) { swingU = 1; swinging = false; } }

    const m = (game.controller && game.controller.motion) || stillMotion;
    const bobScale = reduceMotion ? 0.3 : 1;
    const amt = Math.min(1, m.amount || 0) * bobScale, ph = m.bobPhase || 0;
    const s = swinging ? swingHeight(swingU) : 0, follow = swinging ? Math.sin(2 * Math.PI * swingEase(swingU)) : 0;
    const isTool = !!(shown && shown.tool);
    const ld = game.input && game.input.lookDelta;
    const kSway = 1 - Math.exp(-10 * dt);
    sway.x += (clamp(ld ? -ld.x * 0.00016 : 0, -0.025, 0.025) - sway.x) * kSway;
    sway.y += (clamp(ld ? ld.y * 0.00016 : 0, -0.02, 0.02) - sway.y) * kSway;
    const breathe = Math.sin(clock * 1.3);
    const sprint = m.sprint || 0, land = Math.min(1, m.landKick || 0);

    const hc = R.handCamera, halfH = DEPTH * Math.tan(((hc && hc.fov) || 70) * Math.PI / 360);
    const aspect = clamp((hc && hc.aspect) || 1.6, 1.2, 2.4);
    const k = SCALE;
    rig.position.set(
      ANCHOR[0] * halfH * aspect + (Math.cos(ph) * 0.012 * amt + sway.x - s * 0.05) * k,
      ANCHOR[1] * halfH + (Math.abs(Math.sin(ph)) * 0.014 * amt - Math.sin(dip * Math.PI) * 0.12 + breathe * 0.004 + sway.y
        - land * 0.035 - sprint * 0.012 + s * 0.015) * k,
      -DEPTH - s * 0.07 * k,
    );
    swingTurn(turn, s, follow, isTool);
    turn[0] += breathe * 0.01 - sprint * 0.06;
    rig.rotation.set(REST_ROT[0] + turn[0], REST_ROT[1] + turn[1], REST_ROT[2] + turn[2]);
    // The forearm takes only part of that turn (the wrist bends), so it keeps pointing down at an elbow
    // that is off screen instead of swinging up into the view.
    const f = ARM.follow;
    partQ.setFromEuler(partE.set(REST_ROT[0] + turn[0] * f, REST_ROT[1] + turn[1] * f, REST_ROT[2] + turn[2] * f));
    bendForearm(arm.forearm.quaternion, rig.quaternion, partQ);
    lightUp(dt, p);
  }

  // `debug` is for smoke scripts: the rig, the forearm and the current item group, to check poses, and the
  // clock that drives the idle breath and the torch flicker, so a script can put the hand in the same pose
  // every run.
  const debug = { rig, slot, forearm: arm.forearm, get item() { return shown; }, set clock(v) { clock = v; } };
  return { update, setHeld: key => setHeld(key), swing, get held() { return shownKey; }, debug };
}
