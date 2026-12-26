/** Regression checks for instance buffers and visibility. Run with bun scripts/render-check.ts. */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { InstancePool } from '../src/fx/shared';
import { Shields } from '../src/fx/Shields';
import { buildPilotShip } from '../src/game/zone/zoneShips';
import { ZONE_SHIPS } from '../src/game/zone/zoneData';
import { ZoneScenery } from '../src/game/zone/view/ZoneScenery';
import { buildCraft } from '../src/game/war/craft';
import type { ShieldImpactEffect } from '../src/types';

const pool = new InstancePool(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 4, ['data'], 0);
const count = () => (pool.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;

for (const burst of [1, 2, 3, 8]) {
  for (let i = 0; i < burst; i++) pool.data[pool.next()] = i;
  pool.commit();
  assert.equal(count(), burst === 1 ? 1 : burst === 2 ? 3 : 4);
}
pool.clear();
assert.equal(count(), 0);
assert.equal(pool.next(), 0);
pool.commit();
assert.equal(count(), 1);
pool.dispose();

// Rotate back and forth. Positions and colours must stay paired when an instance changes slots.
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 10000);
const view = new THREE.Frustum();
const project = new THREE.Matrix4();
const scenery = new ZoneScenery([]);
const fields = scenery.group.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && !o.frustumCulled);
assert.equal(fields.length, 4);
const read = (mesh: THREE.InstancedMesh) => Array.from({ length: mesh.count }, (_, i) => {
  const transform = new THREE.Matrix4(), tint = new THREE.Color();
  mesh.getMatrixAt(i, transform);
  mesh.getColorAt(i, tint);
  return { transform, tint };
});
const all = fields.map(read);
for (const yaw of [0, 0.5, Math.PI, -1, 0]) {
  camera.rotation.y = yaw;
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  scenery.cull(view);
  fields.forEach((mesh, i) => {
    const bounds = mesh.geometry.boundingSphere!;
    const expected = all[i].filter(({ transform }) => view.intersectsSphere(bounds.clone().applyMatrix4(transform)));
    assert.deepEqual(read(mesh), expected);
    assert.equal(mesh.visible, expected.length > 0);
  });
}

// Hidden shields still track damage, so returning into view can't replay a collapse.
const ship = buildPilotShip('test', 'Test', ZONE_SHIPS[0], true);
const models = new Map([[ship.id, new THREE.Group()]]);
const shields = new Shields({ value: 0 });
let collapses = 0;
const frame = (z: number) => {
  ship.position.z = z;
  shields.update(1 / 60, [ship], [], () => collapses++, () => {});
  shields.draw(view, models);
  return shields.pool.mesh.visible;
};
assert.equal(frame(-50), true);
ship.shields.front.current = 0;
assert.equal(frame(50), false);
assert.equal(frame(-50), true);
models.get(ship.id)!.visible = false;
assert.equal(frame(-50), false);
assert.equal(collapses, 1);
models.get(ship.id)!.visible = true;

// The ships of a fleet only show their shields while they are hit, or if the player picked them.
const craft = buildCraft('craft', 'cruiser', 'tide', { x: 0, z: -50 }, 0, 1);
craft.craft!.built = 1;
models.set(craft.id, new THREE.Group());
const watch = (seconds: number, hits: ShieldImpactEffect[] = []) => {
  for (let t = 0; t < seconds; t += 1 / 60) shields.update(1 / 60, [craft], hits, () => {}, () => {});
  shields.draw(view, models);
  return shields.pool.mesh.visible;
};
assert.equal(watch(1), false);
assert.equal(watch(0.5, [{ id: 'hit', shipId: craft.id, arc: 'front', position: { x: 0, y: 0, z: -46 } } as ShieldImpactEffect]), true);
assert.equal(watch(9), false);
shields.chosen = craft.id;
assert.equal(watch(1), true);
shields.pool.dispose();
console.log('Particle counts, scenery culling and shields passed.');
