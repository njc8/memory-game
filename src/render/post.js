// The paper post pass: hand-drawn wobble, pigment pooling at colour edges, paper grain, and the edges of
// vision fading to paper. Ported from memory-walk.html. Reads the world render target, draws to the screen.
import * as THREE from 'three';

export function createPost(texture, time, reduceMotion) {
  const uniforms = {
    tCol: { value: texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: time,
    uPaper: { value: new THREE.Vector3(0.96, 0.92, 0.86) }, uWobble: { value: reduceMotion ? 0.0 : 1.0 },
  };
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv;\nvoid main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tCol; uniform vec2 uRes; uniform float uTime; uniform vec3 uPaper; uniform float uWobble;',
      'varying vec2 vUv;',
      'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
      'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'void main(){',
      '  float boil = floor(uTime * 2.0);',
      '  vec2 w = vec2(n2(vUv * vec2(13.0, 9.0) + boil * 1.7), n2(vUv * vec2(9.0, 13.0) + 31.0 + boil * 2.3)) - 0.5;',
      '  vec2 uv = vUv + w * uWobble * 2.4 / uRes;',
      '  vec3 c = texture2D(tCol, uv).rgb;',
      '  vec2 px = 1.6 / uRes;',
      '  vec3 b = (texture2D(tCol, uv + vec2(px.x, 0.0)).rgb + texture2D(tCol, uv - vec2(px.x, 0.0)).rgb + texture2D(tCol, uv + vec2(0.0, px.y)).rgb + texture2D(tCol, uv - vec2(0.0, px.y)).rgb) * 0.25;',
      '  float e = clamp(length(c - b) * 1.7, 0.0, 1.0);',
      '  c = mix(c, c * c * 1.05, e * 0.45);',
      '  vec2 fc = gl_FragCoord.xy;',
      '  float g = n2(fc * 0.9) * 0.5 + n2(fc * 0.21 + 7.0) * 0.32 + n2(fc * 0.045 + 3.0) * 0.18;',
      '  c *= 0.955 + 0.075 * g;',
      '  float r = length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0));',
      '  c = mix(c, uPaper, smoothstep(0.55, 1.05, r) * 0.5);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'].join('\n'),
  }));
  quad.frustumCulled = false;
  scene.add(quad);
  return { scene, camera, uniforms };
}
