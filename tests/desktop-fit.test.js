// Lane D: the math that fits the desktop page onto the projected monitor (src/office/desktop-fit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { monitorCorners, homography, apply, invert, cssMatrix, usable, moved, rectQuad, area } from '../src/office/desktop-fit.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const W = 960, H = 600;

test('homography sends the page corners onto the quad corners', () => {
  const quads = [
    [{ x: 100, y: 80 }, { x: 900, y: 120 }, { x: 860, y: 640 }, { x: 140, y: 600 }],       // perspective
    [{ x: 0, y: 0 }, { x: 1280, y: 0 }, { x: 1280, y: 800 }, { x: 0, y: 800 }],           // full viewport
    [{ x: 200, y: 100 }, { x: 680, y: 100 }, { x: 680, y: 400 }, { x: 200, y: 400 }],      // plain scale
  ];
  for (const q of quads) {
    const m = homography(W, H, q);
    const page = [[0, 0], [W, 0], [W, H], [0, H]];
    page.forEach(([x, y], i) => {
      const p = apply(m, x, y);
      assert.ok(near(p.x, q[i].x, 1e-6) && near(p.y, q[i].y, 1e-6), 'corner ' + i + ' ' + JSON.stringify(p));
    });
  }
});

test('the inverse maps screen points back onto the page', () => {
  const q = [{ x: 130, y: 70 }, { x: 910, y: 140 }, { x: 870, y: 660 }, { x: 160, y: 590 }];
  const m = homography(W, H, q), inv = invert(m);
  for (const [x, y] of [[0, 0], [480, 300], [W, H], [123.4, 567.8]]) {
    const s = apply(m, x, y), back = apply(inv, s.x, s.y);
    assert.ok(near(back.x, x, 1e-6) && near(back.y, y, 1e-6), JSON.stringify(back));
  }
});

test('cssMatrix is column-major with the homography in x, y and w', () => {
  const m = homography(W, H, rectQuad(1280, 800, W, H, { stretch: true }));
  const css = cssMatrix(m);
  assert.match(css, /^matrix3d\(/);
  const v = css.slice(9, -1).split(',').map(Number);
  assert.equal(v.length, 16);
  assert.ok(near(v[0], 1280 / W) && near(v[5], 800 / H));
  assert.equal(v[10], 1);
  assert.equal(v[15], 1);
});

test('monitorCorners: a screen facing +z reads left to right, top to bottom from in front', () => {
  const [tl, tr, br, bl] = monitorCorners({ x: 0, y: 1, z: 0, w: 1.6, h: 1, normal: { x: 0, y: 0, z: 1 } });
  assert.ok(near(tl.x, -0.8) && near(tl.y, 1.5) && near(tr.x, 0.8) && near(br.y, 0.5) && near(bl.x, -0.8));
  // facing +x: right is -z (looking along -x from in front)
  const c = monitorCorners({ x: 5, y: 2, z: 5, w: 2, h: 1, normal: { x: 1, y: 0, z: 0 } });
  assert.ok(near(c[0].z, 6) && near(c[1].z, 4), JSON.stringify(c));
  // the normal is turned toward the eye, so seen from the other side the page still reads left to right
  const flip = monitorCorners({ x: 0, y: 1, z: 0, w: 1.6, h: 1, normal: { x: 0, y: 0, z: -1 } }, { x: 0, y: 1, z: 3 });
  assert.ok(near(flip[0].x, -0.8) && near(flip[0].y, 1.5) && near(flip[1].x, 0.8), JSON.stringify(flip));
  // corners the rectangle carries (in any order) do not decide the page's order
  const withCorners = monitorCorners({ x: 0, y: 1, z: 0, w: 1.6, h: 1, normal: { x: 0, y: 0, z: 1 }, corners: [{ x: 9, y: 9, z: 9 }] }, { x: 0, y: 1, z: 2 });
  assert.ok(near(withCorners[0].x, -0.8) && near(withCorners[2].y, 0.5));
});

test('usable accepts a convex clockwise quad and refuses folded, mirrored or tiny ones', () => {
  assert.ok(usable([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }]));
  assert.ok(!usable([{ x: 0, y: 0 }, { x: 0, y: 60 }, { x: 100, y: 60 }, { x: 100, y: 0 }]), 'mirrored (seen from behind)');
  assert.ok(!usable([{ x: 0, y: 0 }, { x: 100, y: 60 }, { x: 100, y: 0 }, { x: 0, y: 60 }]), 'bow tie');
  assert.ok(!usable([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]), 'tiny');
});

test('rectQuad fits the page aspect inside the viewport, or stretches over it', () => {
  const q = rectQuad(1280, 800, W, H, { frac: 0.5 });
  assert.ok(near(q[1].x - q[0].x, 640) && near(q[3].y - q[0].y, 400));
  assert.ok(near(q[0].x, 320) && near(q[0].y, 200));
  assert.deepEqual(rectQuad(1280, 720, W, H, { stretch: true })[2], { x: 1280, y: 720 });
  assert.ok(near(area(q), 640 * 400));
});

test('moved reports the largest corner change', () => {
  const a = rectQuad(1280, 800, W, H), b = a.map(p => ({ x: p.x + 0.5, y: p.y - 2 }));
  assert.ok(near(moved(a, b), 2));
  assert.equal(moved(null, a), Infinity);
});

test('projectPoint matches a perspective camera: centre, edge, and behind the eye', async () => {
  const { projectPoint } = await import('../src/office/desktop-fit.js');
  const near = 0.1, far = 100, f = 1;                               // fov 90, aspect 1
  const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];    // camera at the origin looking down -z
  const proj = [f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const c = projectPoint(view, proj, { x: 0, y: 0, z: -1 }, 800, 600);
  assert.ok(Math.abs(c.x - 400) < 1e-9 && Math.abs(c.y - 300) < 1e-9 && c.visible);
  const r = projectPoint(view, proj, { x: 1, y: 1, z: -1 }, 800, 600);
  assert.ok(Math.abs(r.x - 800) < 1e-9 && Math.abs(r.y - 0) < 1e-9, JSON.stringify(r));
  assert.equal(projectPoint(view, proj, { x: 0, y: 0, z: 1 }, 800, 600).visible, false);
  // a camera moved to x = 2 sees the same point left of centre
  const moved = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -2, 0, 0, 1];
  assert.ok(projectPoint(moved, proj, { x: 0, y: 0, z: -4 }, 800, 600).x < 400);
});
