// Entity particles in one Points draw call: torn paper scraps (deaths), fleece tufts (shearing), soft ink dust
// (night monsters dissolving at dawn) and the blot's burst (ink drops that fly out, fall, and lie on the
// ground for a few seconds). Simulated on the CPU; only live particles are uploaded.
import * as THREE from 'three';
import { displayOut, palette } from '../render/shared.js';

const N = 1600;
const SCRAP = 0, DUST = 1, TUFT = 2, DROP = 3, SPECK = 4;
const INK = ['#1b1820', '#221f29', '#15131a', '#2b2733'];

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
  'uniform vec3 uRim;',                // the world's ink: brown by day, pale chalk at night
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
  '  } else if (vKind < 2.5) {',
  '    float d = length(q) * 2.0 + 0.13 * sin(atan(q.y, q.x) * 5.0 + vAng * 2.0);',
  '    if (d > 1.0) discard;',
  '    a *= smoothstep(1.0, 0.72, d);',
  '    col *= mix(1.0, 0.86, smoothstep(0.35, 0.95, d));',
  '  } else if (vKind < 3.5) {',
  // an ink drop in the air: a round blot with a ragged rim, outlined like the blot it came from
  '    float t = atan(q.y, q.x);',
  '    float d = length(q) * 2.0 + 0.1 * sin(t * 3.0 + vAng * 2.0) + 0.08 * sin(t * 5.0 - vAng * 3.0);',
  '    if (d > 0.9) discard;',
  '    col = mix(col, uRim, smoothstep(0.68, 0.8, d) * 0.75);',
  '  } else {',
  // ink on the ground: a blot seen from the side, so it is drawn flat
  '    vec2 r = q / vec2(0.5, 0.2);',
  '    float t = atan(r.y, r.x);',
  '    float d = length(r) + 0.1 * sin(t * 3.0 + vAng * 31.0) + 0.06 * sin(t * 7.0 + vAng * 17.0);',
  '    if (d > 0.9) discard;',
  '    col = mix(col, uRim, smoothstep(0.68, 0.84, d) * 0.6);',
  '  }',
  '  gl_FragColor = vec4(col, a);',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

// opts.solidAt(x, y, z) -> bool lets ink land on the ground; without it drops just fall and fade.
export function createParticles(scene, camera, opts = {}) {
  const solidAt = typeof opts.solidAt === 'function' ? opts.solidAt : null;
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
  const uScale = { value: 600 }, uRim = { value: palette.inkColor.clone() };
  const mat = displayOut(new THREE.ShaderMaterial({
    uniforms: { uScale, uRim }, vertexShader: VERT, fragmentShader: FRAG,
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

  // A drop that has come down on a block lies there as a flat blot and dries away.
  function land(i, top) {
    const size = misc[i * 4] * (1.5 + R());
    // a point sprite faces the eye, so its middle is lifted enough for its lower half to clear the ground
    pos[i * 3 + 1] = top + size * 0.2;
    vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0;
    misc[i * 4] = size; misc[i * 4 + 1] = 0.9; misc[i * 4 + 2] = (R() - 0.5) * 0.3; misc[i * 4 + 3] = SPECK;
    life[i] = 0; max[i] = 2.6 + R() * 2.6; spin[i] = 0; grav[i] = 0; drag[i] = 0; alpha0[i] = 0.9;
  }

  return {
    get live() { return live; },

    // Torn paper scraps bursting out of a body (deaths) in the creature's colours (dark ink if it has none).
    puff(x, y, z, colours, n = 22, spread = 0.4) {
      if (!colours || !colours.length) colours = INK;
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

    // The blot's burst: ink thrown outward from (x, y, z), the middle of its body. The drops fall, and where
    // they land they lie on the ground for a few seconds. Nothing here gives off light.
    burst(x, y, z, n = 64) {
      for (let k = 0; k < n; k++) {
        const a = R() * 6.28, big = k % 6 === 0, near = k % 4 === 1;
        const s = big ? 1.2 + R() * 2.6 : near ? 0.4 + R() * 1.6 : 2.6 + R() * 6.2;
        add(DROP, x + Math.cos(a) * 0.3, y - 0.2 + R() * 0.55, z + Math.sin(a) * 0.3,
          Math.cos(a) * s, big ? 2.6 + R() * 2.6 : 1.2 + R() * 6.2, Math.sin(a) * s,
          INK[k % INK.length], big ? 0.19 + R() * 0.11 : 0.07 + R() * 0.09, 4, 17, 0.35, 1);
      }
      // a fine spray that hangs for a moment
      for (let k = 0; k < 20; k++) {
        const a = R() * 6.28, s = 0.6 + R() * 2.4;
        add(DUST, x + Math.cos(a) * 0.35, y - 0.25 + R() * 0.7, z + Math.sin(a) * 0.35,
          Math.cos(a) * s, 0.4 + R() * 1.6, Math.sin(a) * s, INK[k % INK.length], 0.12 + R() * 0.16, 0.45 + R() * 0.5, 2, 2.6, 0.55);
      }
    },

    update(dt, canvasHeight) {
      if (camera && canvasHeight) uScale.value = canvasHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      uRim.value.copy(palette.inkColor);
      for (let i = live - 1; i >= 0; i--) {
        life[i] += dt;
        if (life[i] >= max[i]) { kill(i); continue; }
        const kind = misc[i * 4 + 3], light = kind === SCRAP || kind === TUFT;
        const f = Math.exp(-drag[i] * dt);
        vel[i * 3] *= f; vel[i * 3 + 2] *= f;
        vel[i * 3 + 1] = vel[i * 3 + 1] * f - grav[i] * dt;
        if (light && vel[i * 3 + 1] < -1.4) vel[i * 3 + 1] = -1.4;   // paper and fleece flutter down
        const wob = light ? Math.sin(life[i] * 7 + i) * 0.6 * dt : 0;
        pos[i * 3] += vel[i * 3] * dt + wob; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (kind === DROP && solidAt && solidAt(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])) {
          // on top of a block it stays as ink on the ground; against a wall or a ceiling it is gone
          const top = Math.floor(pos[i * 3 + 1]) + 1;
          if (vel[i * 3 + 1] < 0 && !solidAt(pos[i * 3], top + 0.01, pos[i * 3 + 2])) land(i, top);
          else { kill(i); continue; }
        }
        misc[i * 4 + 2] += spin[i] * dt;
        const t = life[i] / max[i];
        misc[i * 4 + 1] = alpha0[i] * (t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35);
      }
      geo.setDrawRange(0, live);
      if (live) { aPos.needsUpdate = true; aCol.needsUpdate = true; aMisc.needsUpdate = true; }
    },
  };
}
