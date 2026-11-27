// Block effects: paint chips flying off a block (burst), ink cracks spreading over the block being broken,
// the squash-and-stretch pop on place and shrink on break, and the ink outline around the targeted block.
import * as THREE from 'three';
import { BLOCKS } from '../world/blocks.js';
import { displayOut, palette } from './shared.js';
import { meshBlock } from './mesher.js';
import { geometryFromMesh } from './materials.js';
import { CHALK } from './palette.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutBack = p => { const q = p - 1; return 1 + 2.4 * q * q * q + 1.4 * q * q; };

// The box an effect wraps around a block: full cubes, or the small models' extents.
function boundsOf(id) {
  const r = BLOCKS[id] ? BLOCKS[id].render : 'cube';
  if (r === 'cross') return [0.25, 0, 0.25, 0.75, 0.62, 0.75];
  if (r === 'torch') return [0.38, 0, 0.38, 0.62, 0.82, 0.62];
  if (r === 'lantern') return [0.2, 0, 0.2, 0.8, 0.7, 0.8];
  if (r === 'sign') return [0.06, 0, 0.44, 0.94, 0.94, 0.56];
  return [0, 0, 0, 1, 1, 1];
}

const CRACK_FRAG = /* glsl */`
uniform float uProgress; uniform vec3 uInk; uniform float uSeed;
varying vec2 vUv; varying vec3 vN;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
void main(){
  float fs = dot(vN, vec3(1.0, 2.0, 3.0)) + 4.0;
  vec2 o = vec2(0.5) + (vec2(h(vec2(fs, 1.0)), h(vec2(fs, 2.0))) - 0.5) * 0.36;
  // a net of cracks (cell borders of a jittered grid) that spreads out from o
  vec2 g = vUv * 3.4; vec2 ip = floor(g); vec2 fp = fract(g); float d1 = 8.0; float d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 off = vec2(float(i), float(j));
    vec2 pt = off + 0.1 + 0.8 * vec2(h(ip + off + fs * 7.0), h(ip + off + 13.0 + fs)) - fp;
    float dd = dot(pt, pt);
    if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) { d2 = dd; }
  }
  float e = sqrt(d2) - sqrt(d1);
  float few = fwidth(e);
  float w = mix(0.016, 0.04, uProgress);
  float net = 1.0 - smoothstep(w, w + few * 1.5 + 0.01, e);
  // jagged spokes from the first blow
  vec2 r = vUv - o; float rad = length(r);
  float a = atan(r.y, r.x) / 6.28318 * 5.0 + h(vec2(fs, 3.0)) + sin(rad * 19.0 + fs) * 0.08;
  float sd = abs(fract(a) - 0.5) * rad * 1.2566;
  float fsd = fwidth(sd);
  float spoke = 1.0 - smoothstep(0.008 + uProgress * 0.012, 0.02 + uProgress * 0.012 + fsd * 1.5, sd);
  float reach = 0.08 + uProgress * 0.95;
  float m = max(spoke * (1.0 - smoothstep(reach - 0.12, reach, rad)), net * (1.0 - smoothstep(reach - 0.4, reach - 0.15, rad)) * 0.85);
  gl_FragColor = vec4(uInk, clamp(m, 0.0, 1.0) * 0.92);
}`;

// light: { darkAt(x, y, z) -> 0..1, caveAt(x, y, z) -> 0..1 }; paintAt(x, y, z) -> 0 sketch .. 1 painted
export function createEffects(game, scene, mats, chunks, light, paintAt = () => 1) {
  const tmpC = new THREE.Color(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  const inkLocal = new THREE.Vector3(), inkLin = new THREE.Color();
  // ink near a block: the palette's ink, turning to chalk where the block sits in darkness
  function localInk(x, y, z) {
    const dk = light.darkAt(x + 0.5, y + 0.5, z + 0.5);
    inkLocal.copy(palette.ink).lerp(CHALK, dk);
    inkLin.setRGB(inkLocal.x, inkLocal.y, inkLocal.z, THREE.SRGBColorSpace);
    return dk;
  }

  // ---------------------------------------------------------------- paint chips
  const PCAP = 160;
  const chipMat = displayOut(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), true);
  const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), chipMat, PCAP);
  chips.setColorAt(0, tmpC.set(1, 1, 1));
  chips.frustumCulled = false;
  chips.visible = false;
  scene.add(chips);
  const parts = [];
  for (let i = 0; i < PCAP; i++) parts.push({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, spin: new THREE.Euler(), w: new THREE.Vector3() });
  let head = 0, alive = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < PCAP; i++) chips.setMatrixAt(i, zero);

  function burst(x, y, z, blockId, count = 10) {
    const b = BLOCKS[blockId];
    if (!b || !b.colors) return;
    const c = b.colors, pick = [c.side, c.side, c.top, c.top, b.accent || c.side];
    const lit = light.caveAt(x + 0.5, y + 0.5, z + 0.5);
    // chips off a block that is still a sketch are pencil grey, like the block
    const grey = 1 - paintAt(x + 0.5, y + 0.5, z + 0.5);
    const small = b.render === 'cross' || b.render === 'torch' || b.render === 'sign';
    for (let k = 0; k < count; k++) {
      const i = head, p = parts[i];
      head = (head + 1) % PCAP;
      p.life = 1; p.max = 0.45 + Math.random() * 0.4; p.s = (small ? 0.04 : 0.06) + Math.random() * 0.08;
      p.p.set(x + 0.5 + (Math.random() - 0.5) * 0.9, y + (small ? 0.3 : 0.5) + (Math.random() - 0.3) * 0.8, z + 0.5 + (Math.random() - 0.5) * 0.9);
      p.v.set((Math.random() - 0.5) * 2.6, 1.2 + Math.random() * 2.4, (Math.random() - 0.5) * 2.6);
      p.spin.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      p.w.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      tmpC.set(pick[Math.floor(Math.random() * pick.length)]);
      if (grey > 0.01) { const l = 0.2126 * tmpC.r + 0.7152 * tmpC.g + 0.0722 * tmpC.b, k = grey * 0.85; tmpC.r += (l - tmpC.r) * k; tmpC.g += (l - tmpC.g) * k; tmpC.b += (l - tmpC.b) * k; }
      tmpC.multiplyScalar((0.9 + Math.random() * 0.2) * lit);
      chips.setColorAt(i, tmpC);
    }
    chips.instanceColor.needsUpdate = true;
    alive = true; chips.visible = true;
  }
  function updateChips(dt) {
    if (!alive) return;
    let any = false;
    for (let i = 0; i < PCAP; i++) {
      const p = parts[i];
      if (p.life <= 0) continue;
      p.life -= dt / p.max;
      if (p.life <= 0) { chips.setMatrixAt(i, zero); continue; }
      any = true;
      p.v.y -= 7 * dt;
      p.p.addScaledVector(p.v, dt);
      p.spin.x += p.w.x * dt; p.spin.y += p.w.y * dt; p.spin.z += p.w.z * dt;
      const s = p.life * p.s + 1e-4;
      tmpS.set(s, s * 0.45, s);
      tmpM.compose(p.p, tmpQ.setFromEuler(p.spin), tmpS);
      chips.setMatrixAt(i, tmpM);
    }
    chips.instanceMatrix.needsUpdate = true;
    alive = any; chips.visible = any;
  }

  // ---------------------------------------------------------------- cracks
  const crackU = { uProgress: { value: 0 }, uInk: { value: new THREE.Vector3() }, uSeed: { value: 0 } };
  const crack = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
    uniforms: crackU, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vUv; varying vec3 vN;\nvoid main(){ vUv = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: CRACK_FRAG,
  }));
  crack.visible = false; crack.renderOrder = 3;
  scene.add(crack);
  function placeBox(obj, x, y, z, grow) {
    const id = game.world.get(x, y, z), bb = boundsOf(id);
    obj.position.set(x + (bb[0] + bb[3]) / 2, y + (bb[1] + bb[4]) / 2, z + (bb[2] + bb[5]) / 2);
    obj.scale.set(bb[3] - bb[0] + grow, bb[4] - bb[1] + grow, bb[5] - bb[2] + grow);
  }
  function setBreaking(t) {
    if (!t || !(t.progress > 0)) { crack.visible = false; return; }
    crack.visible = true;
    placeBox(crack, t.x, t.y, t.z, 0.006);
    crackU.uProgress.value = clamp(t.progress, 0, 1);
    crackU.uSeed.value = ((t.x * 73856093) ^ (t.y * 19349663) ^ (t.z * 83492791)) % 1000 / 37;
    localInk(t.x, t.y, t.z);
    crackU.uInk.value.copy(inkLocal);
  }

  // ---------------------------------------------------------------- pops
  const pops = [];
  function popBlock(x, y, z, blockId, grow) {
    const b = BLOCKS[blockId];
    if (!b || b.render === 'none' || b.render === 'water') return;
    let sky = 0, blk = 0;
    const L = game.light;
    for (const [dx, dy, dz] of [[0, 0, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
      sky = Math.max(sky, L.getSky(x + dx, y + dy, z + dz)); blk = Math.max(blk, L.getBlock(x + dx, y + dy, z + dz));
    }
    const m = meshBlock(blockId, x, y, z, sky, blk);
    if (!m) return;
    const mesh = new THREE.Mesh(geometryFromMesh(m), mats[m.pass]);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.castShadow = m.pass === 'solid';
    mesh.receiveShadow = true;
    mesh.renderOrder = m.pass === 'glass' ? 2 : 0;
    if (grow) { mesh.scale.setScalar(0.001); chunks.hide(x, y, z); }
    scene.add(mesh);
    pops.push({ mesh, t: 0, grow, x, y, z });
  }
  function updatePops(dt) {
    for (let i = pops.length - 1; i >= 0; i--) {
      const o = pops[i];
      o.t += dt;
      const dur = o.grow ? 0.28 : 0.18, p = clamp(o.t / dur, 0, 1);
      if (o.grow) { const s = Math.max(0.001, easeOutBack(p)), q = Math.sin(Math.PI * p) * 0.14; o.mesh.scale.set(s * (1 + q), s * (1 - q), s * (1 + q)); }
      else o.mesh.scale.setScalar(Math.max(0.001, 1 - p * p));
      if (p >= 1) {
        scene.remove(o.mesh); o.mesh.geometry.dispose(); pops.splice(i, 1);
        if (o.grow) chunks.unhide(o.x, o.y, o.z);
      }
    }
  }

  // ---------------------------------------------------------------- highlight
  const hlMat = displayOut(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), false);
  const highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), hlMat);
  highlight.visible = false;
  scene.add(highlight);
  let hlKey = '';
  function setHighlight(t) {
    if (!t) { highlight.visible = false; hlKey = ''; return; }
    highlight.visible = true;
    const key = t.x + ',' + t.y + ',' + t.z + ',' + game.world.get(t.x, t.y, t.z);
    if (key !== hlKey) { hlKey = key; placeBox(highlight, t.x, t.y, t.z, 0.008); }
    localInk(t.x, t.y, t.z);
    hlMat.color.copy(inkLin);
  }

  function update(dt) {
    updateChips(dt);
    updatePops(dt);
    if (highlight.visible) {   // follow the palette (chalk at night) even while the target stays put
      const p = highlight.position;
      localInk(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
      hlMat.color.copy(inkLin);
    }
  }

  return { burst, setBreaking, popBlock, setHighlight, update, get popping() { return pops.length; } };
}
