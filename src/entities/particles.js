// Entity particles in one Points draw call: torn paper scraps (deaths), fleece tufts (shearing) and soft ink dust
// (night monsters dissolving at dawn). Simulated on the CPU; only live particles are uploaded.
import * as THREE from 'three';
import { displayOut } from '../render/shared.js';

const N = 900;
const SCRAP = 0, DUST = 1, TUFT = 2;

const VERT = [
  'attribute vec3 aCol;',
  'attribute vec4 aMisc;',            // size (m), alpha, angle, kind
  'uniform float uScale;',
  'varying vec3 vCol; varying float vAlpha; varying float vAng; varying float vKind;',
  'void main() {',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mv;',
  '  gl_PointSize = clamp(aMisc.x * uScale / max(0.1, -mv.z), 1.0, 64.0);',
  '  vCol = aCol; vAlpha = aMisc.y; vAng = aMisc.z; vKind = aMisc.w;',
  '}',
].join('\n');

const FRAG = [
  '#include <common>',
  'varying vec3 vCol; varying float vAlpha; varying float vAng; varying float vKind;',
  'void main() {',
  '  vec2 q = gl_PointCoord - 0.5;',
  '  float c = cos(vAng), s = sin(vAng);',
  '  q = mat2(c, -s, s, c) * q;',
  '  vec3 col = vCol; float a = vAlpha;',
  '  if (vKind < 0.5) {',
  '    vec2 r = abs(q) / vec2(0.44, 0.27);',
  '    float edge = max(r.x, r.y) + 0.09 * sin(q.x * 37.0 + vAng * 5.0) * sin(q.y * 29.0 - vAng * 3.0);',
  '    if (edge > 1.0) discard;',
  '    col *= mix(1.0, 0.72, smoothstep(0.7, 1.0, edge));',
  '  } else if (vKind < 1.5) {',
  '    float d = length(q) * 2.0;',
  '    if (d > 1.0) discard;',
  '    a *= 1.0 - d * d;',
  '  } else {',
  '    float d = length(q) * 2.0 + 0.13 * sin(atan(q.y, q.x) * 5.0 + vAng * 2.0);',
  '    if (d > 1.0) discard;',
  '    a *= smoothstep(1.0, 0.72, d);',
  '    col *= mix(1.0, 0.86, smoothstep(0.35, 0.95, d));',
  '  }',
  '  gl_FragColor = vec4(col, a);',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

export function createParticles(scene, camera) {
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), misc = new Float32Array(N * 4);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N);
  const spin = new Float32Array(N), grav = new Float32Array(N), drag = new Float32Array(N), alpha0 = new Float32Array(N);
  let live = 0;

  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const aMisc = new THREE.BufferAttribute(misc, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aCol', aCol); geo.setAttribute('aMisc', aMisc);
  geo.setDrawRange(0, 0);
  const uScale = { value: 600 };
  const mat = displayOut(new THREE.ShaderMaterial({
    uniforms: { uScale }, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false,
  }), false);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  scene.add(points);

  const tmp = new THREE.Color();
  function add(kind, x, y, z, vx, vy, vz, hex, size, lifeS, g, d, a) {
    if (live >= N) return;
    const i = live++;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    tmp.set(hex);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    misc[i * 4] = size; misc[i * 4 + 1] = a; misc[i * 4 + 2] = Math.random() * 6.28; misc[i * 4 + 3] = kind;
    life[i] = 0; max[i] = lifeS; spin[i] = (Math.random() - 0.5) * 9; grav[i] = g; drag[i] = d; alpha0[i] = a;
  }

  function kill(i) {
    const j = --live;
    if (i === j) return;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = pos[j * 3 + k]; vel[i * 3 + k] = vel[j * 3 + k]; col[i * 3 + k] = col[j * 3 + k]; }
    for (let k = 0; k < 4; k++) misc[i * 4 + k] = misc[j * 4 + k];
    life[i] = life[j]; max[i] = max[j]; spin[i] = spin[j]; grav[i] = grav[j]; drag[i] = drag[j]; alpha0[i] = alpha0[j];
  }

  const R = Math.random;
  return {
    get live() { return live; },

    // Torn paper scraps bursting out of a body (deaths) in the creature's colours.
    puff(x, y, z, colours, n = 22, spread = 0.4) {
      for (let k = 0; k < n; k++) {
        const a = R() * 6.28, s = 1.2 + R() * 2.4;
        add(SCRAP, x + (R() - 0.5) * spread, y + (R() - 0.5) * spread, z + (R() - 0.5) * spread,
          Math.cos(a) * s, 1.8 + R() * 2.6, Math.sin(a) * s,
          colours[k % colours.length], 0.09 + R() * 0.08, 0.9 + R() * 0.8, 5.5, 2.4, 1);
      }
    },

    // Soft fleece tufts drifting down (shearing).
    tufts(x, y, z, hex, n = 12) {
      for (let k = 0; k < n; k++) {
        const a = R() * 6.28, s = 0.5 + R() * 1.3;
        add(TUFT, x + (R() - 0.5) * 0.6, y + R() * 0.3, z + (R() - 0.5) * 0.6,
          Math.cos(a) * s, 1.2 + R() * 1.4, Math.sin(a) * s, hex, 0.07 + R() * 0.06, 1.2 + R() * 0.9, 3.2, 2.8, 1);
      }
    },

    // Ink dust rising off a dissolving body: n motes spread through its box (w wide, h tall).
    dust(x, y, z, w, h, n = 4) {
      for (let k = 0; k < n; k++) {
        add(DUST, x + (R() - 0.5) * w * 2, y + R() * h, z + (R() - 0.5) * w * 2,
          (R() - 0.5) * 0.5, 0.35 + R() * 0.8, (R() - 0.5) * 0.5,
          R() < 0.7 ? '#2b2624' : '#4a4038', 0.05 + R() * 0.07, 1.1 + R() * 1.2, -0.4, 1.1, 0.75);
      }
    },

    update(dt, canvasHeight) {
      if (camera && canvasHeight) uScale.value = canvasHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (let i = live - 1; i >= 0; i--) {
        life[i] += dt;
        if (life[i] >= max[i]) { kill(i); continue; }
        const f = Math.exp(-drag[i] * dt);
        vel[i * 3] *= f; vel[i * 3 + 2] *= f;
        vel[i * 3 + 1] = vel[i * 3 + 1] * f - grav[i] * dt;
        if (misc[i * 4 + 3] !== DUST && vel[i * 3 + 1] < -1.4) vel[i * 3 + 1] = -1.4;   // paper and fleece flutter down
        const wob = misc[i * 4 + 3] !== DUST ? Math.sin(life[i] * 7 + i) * 0.6 * dt : 0;
        pos[i * 3] += vel[i * 3] * dt + wob; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        misc[i * 4 + 2] += spin[i] * dt;
        const t = life[i] / max[i];
        misc[i * 4 + 1] = alpha0[i] * (t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35);
      }
      geo.setDrawRange(0, live);
      if (live) { aPos.needsUpdate = true; aCol.needsUpdate = true; aMisc.needsUpdate = true; }
    },
  };
}
