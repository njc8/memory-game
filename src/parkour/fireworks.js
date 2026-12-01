// Paint fireworks over the island when you reach the trophy: rockets rise from round the summit and burst into
// crayon-coloured sprays that fall and fade. Simulated in world space (so they stay put as you look about) and
// drawn as crayon strokes on a 2D canvas over the view through renderer.project(). Idle (nothing drawn, the
// canvas cleared once) whenever no firework is alive.
import { CRAYON } from '../ui/story-crayon.js';

export const COLOURS = [CRAYON.red, CRAYON.orange, CRAYON.yellow, CRAYON.leaf, CRAYON.blue, CRAYON.purple, CRAYON.pink, CRAYON.cyan];
const GRAVITY = 5, DRAG = 0.9;

export function createFireworks(game, canvas) {
  const g = canvas.getContext('2d');
  let parts = [], rockets = [], queue = [], drawn = false, clock = 0;

  function fit() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  // A show round `at` ({x, y, z}: the viewer's eye), mostly in front of a viewer looking along `yaw`: n bursts
  // over `seconds`, each a few metres above the eye, 12 to 26 metres out.
  function show(at, yaw, { n = 16, seconds = 7 } = {}) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (let i = 0; i < n; i++) {
      const front = i % 4 !== 3;
      const a = (front ? Math.atan2(fz, fx) : Math.random() * Math.PI * 2) + (Math.random() - 0.5) * (front ? 1.5 : 1);
      const r = 12 + Math.random() * 14, high = 3 + Math.random() * 7;
      queue.push({
        t: clock + (i < 3 ? i * 0.35 : (i / n) * seconds) + Math.random() * 0.2,
        from: { x: at.x + Math.cos(a) * r, y: at.y + high - 10.5, z: at.z + Math.sin(a) * r },
        up: 14,
        colour: COLOURS[i % COLOURS.length], colour2: COLOURS[(i * 3 + 2) % COLOURS.length],
      });
    }
    queue.sort((p, q) => p.t - q.t);
  }

  function burst(p, colour, colour2) {
    const n = 34 + Math.floor(Math.random() * 12), speed = 8 + Math.random() * 4;
    for (let k = 0; k < n; k++) {
      // even directions on a sphere, a little jitter
      const u = (k + 0.5) / n, phi = Math.acos(1 - 2 * u), th = k * 2.39996 + Math.random() * 0.3;
      const s = speed * (0.85 + Math.random() * 0.3);
      parts.push({
        p: { ...p }, last: { ...p },
        v: { x: Math.sin(phi) * Math.cos(th) * s, y: Math.cos(phi) * s + 2, z: Math.sin(phi) * Math.sin(th) * s },
        life: 1, fade: 0.45 + Math.random() * 0.3, colour: k % 4 === 0 ? colour2 : colour, w: 0.09 + Math.random() * 0.06,
      });
    }
    if (game.audio && game.audio.play) try { game.audio.play('ui:open'); } catch (e) { /* sound is optional */ }
  }

  function update(dt) {
    clock += dt;
    while (queue.length && queue[0].t <= clock) {
      const q = queue.shift();
      rockets.push({ p: { ...q.from }, last: { ...q.from }, v: { x: 0, y: q.up, z: 0 }, life: 0.9, colour: q.colour, colour2: q.colour2 });
    }
    for (const r of rockets) {
      r.last = { ...r.p };
      r.v.y -= GRAVITY * dt;
      r.p.x += r.v.x * dt; r.p.y += r.v.y * dt; r.p.z += r.v.z * dt;
      r.life -= dt;
      if (r.life <= 0) burst(r.p, r.colour, r.colour2);
    }
    rockets = rockets.filter(r => r.life > 0);
    const drag = Math.pow(DRAG, dt * 6);
    for (const q of parts) {
      q.last = { ...q.p };
      q.v.x *= drag; q.v.z *= drag; q.v.y = q.v.y * drag - GRAVITY * dt;
      q.p.x += q.v.x * dt; q.p.y += q.v.y * dt; q.p.z += q.v.z * dt;
      q.life -= dt * q.fade;
    }
    parts = parts.filter(q => q.life > 0);
    draw();
  }

  const proj = { x: 0, y: 0, z: 0 };
  function project(p) {
    proj.x = p.x; proj.y = p.y; proj.z = p.z;
    return game.renderer && game.renderer.project ? game.renderer.project(proj) : { visible: false };
  }
  // w is in metres: the stroke is as wide on screen as that would look from the camera, within reason
  function stroke(a, b, colour, w, alpha) {
    const cam = game.renderer && game.renderer.camera;
    if (cam) {
      const d = Math.hypot(b.x - cam.position.x, b.y - cam.position.y, b.z - cam.position.z) || 1;
      w = Math.max(1.6, Math.min(9, (w * canvas.height) / (d * 1.4)));
    }
    const A = project(a); if (!A.visible) return;
    const ax = A.x, ay = A.y;
    const B = project(b); if (!B.visible) return;
    g.globalAlpha = alpha; g.strokeStyle = colour; g.lineWidth = w;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(B.x, B.y); g.stroke();
    // the crayon's second, thinner pass a hair off the first
    g.globalAlpha = alpha * 0.5; g.lineWidth = w * 0.5;
    g.beginPath(); g.moveTo(ax + 1.2, ay - 0.8); g.lineTo(B.x + 1.2, B.y - 0.8); g.stroke();
  }

  function draw() {
    const any = parts.length || rockets.length;
    if (!any && !drawn) return;
    fit();
    g.clearRect(0, 0, canvas.width, canvas.height);
    drawn = !!any;
    if (!any) return;
    g.lineCap = 'round';
    for (const r of rockets) {
      const tail = { x: r.p.x - r.v.x * 0.12, y: r.p.y - r.v.y * 0.12, z: r.p.z - r.v.z * 0.12 };
      stroke(tail, r.p, r.colour, 0.09, 0.85);
    }
    for (const q of parts) {
      // a short streak along the way it flies, longer while it is fast
      const tail = { x: q.p.x - q.v.x * 0.14, y: q.p.y - q.v.y * 0.14, z: q.p.z - q.v.z * 0.14 };
      stroke(tail, q.p, q.colour, q.w, Math.min(1, q.life * 1.6) * 0.92);
    }
    g.globalAlpha = 1;
  }

  return {
    show, update,
    stop() { parts = []; rockets = []; queue = []; draw(); },
    get alive() { return parts.length + rockets.length + queue.length; },
  };
}
