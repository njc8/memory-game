// Soft additive glow sprites around lanterns and torches within 40 blocks (prototype `glow` points).
// Strong at night and wherever the lamp sits in darkness, faint by day; a slow flicker each.
import * as THREE from 'three';
import { displayOut } from './shared.js';

const CAP = 96, RANGE = 40;

function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createGlow(scene, chunks, light) {
  const tex = radialTexture();
  const glowColor = new THREE.Color('#ffb35a');
  function layer(size) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAP * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CAP * 3), 3));
    geo.setDrawRange(0, 0);
    const mat = displayOut(new THREE.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), false);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 4;
    scene.add(pts);
    return { geo, pts, list: [] };
  }
  const lanterns = layer(3.2), torches = layer(2.1);
  let version = -1, lastX = 1e9, lastZ = 1e9, t = 0;

  function gather(cam) {
    const near = [[], []];
    chunks.forEachLight((x, y, z, type) => {
      const d = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2;
      if (d < RANGE * RANGE) near[type === 1 ? 0 : 1].push({ x, y, z, d, dark: light.skyDarkAt(x, y + 0.5, z), seed: (x * 12.9898 + z * 78.233) % 6.28 });
    });
    [lanterns, torches].forEach((L, k) => {
      L.list = near[k].sort((a, b) => a.d - b.d).slice(0, CAP);
      const pos = L.geo.attributes.position;
      L.list.forEach((l, i) => pos.setXYZ(i, l.x, l.y, l.z));
      pos.needsUpdate = true;
      L.geo.setDrawRange(0, L.list.length);
    });
  }

  function update(dt, cam, lamp) {
    t += dt;
    if (chunks.lightsVersion !== version || Math.abs(cam.x - lastX) + Math.abs(cam.z - lastZ) > 3) {
      version = chunks.lightsVersion; lastX = cam.x; lastZ = cam.z;
      gather(cam);
    }
    [lanterns, torches].forEach((L, k) => {
      if (!L.list.length) return;
      const col = L.geo.attributes.color;
      L.list.forEach((l, i) => {
        const k2 = Math.max(lamp, l.dark) * (k ? 0.65 : 0.8) * (0.94 + 0.06 * Math.sin(t * 7.3 + l.seed));
        col.setXYZ(i, glowColor.r * k2, glowColor.g * k2, glowColor.b * k2);
      });
      col.needsUpdate = true;
    });
  }

  return { update, get count() { return lanterns.list.length + torches.list.length; } };
}
