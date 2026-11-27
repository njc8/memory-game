// The sky: a loose watercolour wash with clouds left as bare paper, a sun (or moon) disc and night stars.
// Ported from memory-walk.html. The dome follows the camera; the renderer writes the uniforms each frame.
import * as THREE from 'three';
import { GLSL_NOISE } from './shared.js';

export function createSky(paper, time) {
  const uniforms = {
    uPaper: { value: paper }, uWash: { value: new THREE.Vector3() }, uSunWash: { value: new THREE.Vector3() },
    uDisk: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uTime: time,
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir;\nvoid main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uPaper; uniform vec3 uWash; uniform vec3 uSunWash; uniform vec3 uDisk; uniform vec3 uSunDir; uniform float uNight; uniform float uTime;',
      'varying vec3 vDir;', GLSL_NOISE,
      'void main(){',
      '  vec3 d = normalize(vDir);',
      '  float n = mFbm(d * 3.2 + vec3(uTime * 0.004, 0.0, 0.0));',
      '  float wash = smoothstep(0.0, 0.62, d.y + (n - 0.5) * 0.5);',
      '  float cl = smoothstep(0.5, 0.66, mFbm(vec3(d.x * 2.2 + uTime * 0.006, d.y * 7.0, d.z * 2.2)));',
      '  wash *= 1.0 - cl * 0.9 * smoothstep(0.03, 0.25, d.y);',
      '  vec3 c = mix(uPaper, uWash, wash * 0.78);',
      '  float s = max(dot(d, normalize(uSunDir)), 0.0);',
      '  c = mix(c, uSunWash, pow(s, 5.0) * 0.65 * smoothstep(-0.12, 0.08, d.y));',
      '  c = mix(c, uDisk, smoothstep(0.9966, 0.9978, s) * 0.92);',
      '  float star = step(0.9962, mHash(floor(d * 260.0))) * uNight * smoothstep(0.05, 0.3, d.y);',
      '  c = mix(c, vec3(1.0, 0.97, 0.88), star * 0.85);',
      '  c = mix(c, uPaper, smoothstep(0.02, -0.12, d.y));',
      '  c *= 0.97 + 0.05 * mNoise(d * 90.0);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'].join('\n'),
  }));
  // Drawn after the opaque world (depth-tested, never writing depth): its noise only runs on the pixels
  // where the sky actually shows. The dome (radius 400) is always behind the world (view distance ~120).
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return { mesh, uniforms };
}
