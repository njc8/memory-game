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

test('given the view, usable also wants the quad on screen, not flung far outside it, and not edge-on', () => {
  const view = { w: 1280, h: 800, aspect: 1.6 };
  const rect = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  assert.ok(usable(rect(330, 170, 620, 390), view), 'the monitor from the chair');
  assert.ok(usable(rect(0, 0, 1280, 800), view), 'the whole view (the page over the live game)');
  assert.ok(usable(rect(-300, -200, 1880, 1200), view), 'bigger than the view (the dive into the screen)');
  assert.ok(usable(rect(1200, 300, 620, 390), view), 'half off the right edge is still in view');
  assert.ok(!usable(rect(1300, 300, 620, 390), view), 'wholly off the right edge');
  assert.ok(!usable(rect(300, -500, 620, 390), view), 'wholly above the view');
  // one side many thousands of pixels away: the monitor is almost in the plane of the eye
  assert.ok(!usable([{ x: 1100, y: 300 }, { x: 14000, y: -4000 }, { x: 14000, y: 5000 }, { x: 1100, y: 620 }], view), 'flung out');
  assert.ok(usable([{ x: 900, y: 300 }, { x: 3000, y: -200 }, { x: 3000, y: 1100 }, { x: 900, y: 620 }], view), 'a hard angle, but still drawable');
  // seen from the side, from across the room: a sliver
  assert.ok(!usable(rect(600, 300, 12, 200), view), 'edge-on');
  assert.ok(usable(rect(600, 300, 60, 200), view), 'steep, but readable as a screen');
  // without a view the old rule holds (tests, and callers that pin the quad themselves)
  assert.ok(usable(rect(1300, 300, 620, 390)));
});

test('a head turned as far as the chair allows hides the page before the screen\'s far side runs off to infinity', async () => {
  const { projectPoint, NEAR_EYE } = await import('../src/office/desktop-fit.js');
  const vw = 1280, vh = 800, f = 1 / Math.tan((35 * Math.PI) / 180), near = 0.05, far = 200;
  const proj = [f / (vw / vh), 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  // the eye at the origin, the monitor 0.75 m straight ahead of the chair; the head turns left by `deg`
  const monitor = { x: 0, y: 0, z: -0.75, w: 0.96, h: 0.6, normal: { x: 0, y: 0, z: 1 } };
  const quadAt = deg => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const view = [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
    const pts = monitorCorners(monitor, { x: 0, y: 0, z: 0 }).map(p => projectPoint(view, proj, p, vw, vh));
    return { pts, ok: pts.every(p => p.visible && p.w >= NEAR_EYE) && usable(pts, { w: vw, h: vh, aspect: 1.6 }) };
  };
  const ahead = quadAt(0);
  assert.ok(ahead.ok, 'straight ahead');
  assert.ok(Math.abs(ahead.pts[0].w - 0.75) < 1e-9, 'w is the depth in front of the eye');
  assert.ok(ahead.pts[0].x < 640 && ahead.pts[1].x > 640 && ahead.pts[0].y < 400 && ahead.pts[3].y > 400);
  assert.ok(quadAt(30).ok, 'a glance aside still shows the page');
  assert.ok(quadAt(-30).ok);
  // at 55 degrees (the limit of the seated look) the far corners are about 4 cm in front of the eye's plane
  const limit = quadAt(55);
  assert.ok(limit.pts.some(p => p.w > 0 && p.w < NEAR_EYE), 'the far side is all but in the plane of the eye');
  assert.ok(!limit.ok, 'so the page is hidden');
  assert.ok(!quadAt(-55).ok);
  assert.ok(!quadAt(120).ok, 'behind you');
  // and it never shows on a quad wider than a few views, at any angle on the way round
  for (let deg = 0; deg <= 180; deg += 1) {
    const q = quadAt(deg);
    if (!q.ok) continue;
    for (const p of q.pts) assert.ok(p.x > -2.5 * vw - 1 && p.x < 3.5 * vw + 1, deg + ' degrees: ' + p.x);
  }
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

test('the office panel keeps clear of the page: home when home is clear, else the first spot that is', async () => {
  const { clearSpot, spotBox, overlaps, bounds, PANEL_SPOTS } = await import('../src/office/desktop-fit.js');
  const view = { w: 1280, h: 800 }, panel = { w: 240, h: 140 };
  assert.equal(clearSpot(panel, view, null), 'left', 'no page to avoid');
  // from the chair the monitor is in the middle of the view: the panel stays home
  assert.equal(clearSpot(panel, view, { x0: 330, y0: 170, x1: 950, y1: 566 }), 'left');
  // standing beside the desk (lane S's screenshot): the monitor fills the lower left of the view
  const beside = { x0: 10, y0: 440, x1: 535, y1: 800 };
  assert.ok(overlaps(spotBox('left', panel, view), beside), 'home lies over the monitor corner');
  const moved = clearSpot(panel, view, beside);
  assert.equal(moved, 'left-top');
  assert.ok(!overlaps(spotBox(moved, panel, view), beside));
  // the monitor up the left side of the view: over to the right
  assert.equal(clearSpot(panel, view, { x0: 0, y0: 0, x1: 500, y1: 800 }), 'right');
  // the page over the whole view: nowhere to go, the panel yields
  assert.equal(clearSpot(panel, view, { x0: 0, y0: 0, x1: 1280, y1: 800 }), null);
  // every spot is inside the view, and whatever is chosen never touches the page
  for (const spot of PANEL_SPOTS) { const b = spotBox(spot, panel, view); assert.ok(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= view.w && b.y1 <= view.h, spot); }
  for (let x = -200; x < 1300; x += 97) for (let y = -200; y < 900; y += 83) {
    const page = { x0: x, y0: y, x1: x + 520, y1: y + 330 }, spot = clearSpot(panel, view, page);
    if (spot) assert.ok(!overlaps(spotBox(spot, panel, view), page), spot + ' over a page at ' + x + ',' + y);
  }
  assert.deepEqual(bounds([{ x: 5, y: 9 }, { x: 40, y: 2 }, { x: 44, y: 30 }, { x: 1, y: 28 }]), { x0: 1, y0: 2, x1: 44, y1: 30 });
});

test('the panel does not hop about: it stays where it moved to until home is well clear', async () => {
  const { clearSpot } = await import('../src/office/desktop-fit.js');
  const view = { w: 1280, h: 800 }, panel = { w: 240, h: 140 };
  const pageAt = top => ({ x0: 10, y0: top, x1: 535, y1: top + 360 });
  // the page's top edge drifts down past the bottom of the panel's home (470): home is clear at 481 if it is
  // already there, but coming back from the top wants a wider gap
  assert.equal(clearSpot(panel, view, pageAt(485), 'left'), 'left');
  assert.equal(clearSpot(panel, view, pageAt(485), 'left-top'), 'left-top');
  assert.equal(clearSpot(panel, view, pageAt(520), 'left-top'), 'left');
  // and it does not leave a spot that is still clear for one earlier in the list
  assert.equal(clearSpot(panel, view, { x0: 0, y0: 120, x1: 500, y1: 800 }, 'right'), 'right');
});
