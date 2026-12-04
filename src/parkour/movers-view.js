// The moving parts drawn (movers.js moves them): each mover is a group of block meshes in the renderer's own
// memory material (the mesher's one-block mesh, as the block-pop effect in src/render/effects.js makes them),
// so a piston head or a ride's car is painted and pencilled exactly like the blocks round it. Every frame the
// group is put where its box is. A post or a rail ({ block } look) is one block stretched over its box.
// Cost: one draw call per block of every mover (a course has a few dozen), and a position write per mover.
//
// createMoverView(game, set) -> { update(), dispose(), groups }
import * as THREE from 'three';
import { meshBlock } from '../render/mesher.js';
import { geometryFromMesh } from '../render/materials.js';
import { BLOCKS } from '../world/blocks.js';

export function createMoverView(game, set) {
  const scene = game.renderer && game.renderer.scene, mats = game.renderer && game.renderer.materials;
  if (!scene || !mats) return { update() {}, dispose() {}, groups: [] };
  const groups = [];
  const block = (id, x, y, z) => {
    const b = BLOCKS[id];
    if (!b || b.render === 'none') return null;
    const m = meshBlock(id, x, y, z, 15, 0);
    if (!m) return null;
    const mesh = new THREE.Mesh(geometryFromMesh(m), mats[m.pass] || mats.solid);
    mesh.castShadow = m.pass === 'solid';
    mesh.receiveShadow = true;
    mesh.renderOrder = m.pass === 'glass' ? 2 : 0;
    return mesh;
  };
  set.movers.forEach((m, i) => {
    const g = new THREE.Group(), r = m.box, look = m.look || {};
    g.name = 'parkour:mover:' + m.id;
    if (Array.isArray(look.cells) && look.cells.length) {
      for (const c of look.cells) {
        const mesh = block(c.id, Math.floor(r.x0 + c.x), Math.floor(r.y0 + c.y), Math.floor(r.z0 + c.z));
        if (!mesh) continue;
        mesh.position.set(r.x0 + c.x + 0.5, r.y0 + c.y + 0.5, r.z0 + c.z + 0.5);
        g.add(mesh);
      }
    } else if (look.block != null) {
      const mesh = block(look.block, Math.floor(r.x0), Math.floor(r.y0), Math.floor(r.z0));
      if (mesh) {
        mesh.scale.set(r.x1 - r.x0, r.y1 - r.y0, r.z1 - r.z0);
        mesh.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, (r.z0 + r.z1) / 2);
        g.add(mesh);
      }
    }
    scene.add(g);
    groups.push({ g, i, rest: r });
  });

  function update() {
    for (const o of groups) {
      const q = set.boxes[o.i];
      o.g.position.set(q.x0 - o.rest.x0, q.y0 - o.rest.y0, q.z0 - o.rest.z0);
    }
  }
  function dispose() {
    for (const o of groups) {
      o.g.traverse(c => { if (c.geometry) c.geometry.dispose(); });
      o.g.removeFromParent();
    }
    groups.length = 0;
  }
  update();
  return { update, dispose, groups };
}
