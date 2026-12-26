import * as THREE from 'three';
import { rockGap } from '../belts';
import { bearing, gap } from '../craft';
import { MOON_DEPTH } from '../WarController';
import type { Hangar } from '../osprey';

function aircraft() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,1.7, -1.5,0,-1.2, 0,0.45,-0.6,
    0,0,1.7, 0,0.45,-0.6, 1.5,0,-1.2,
    -1.5,0,-1.2, 1.5,0,-1.2, 0,0.45,-0.6,
    0,0,1.7, 1.5,0,-1.2, -1.5,0,-1.2,
  ], 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** How high the rocks of the belts reach. */
const ROCK = 17;

/** A single batch for four flights of up to six aircraft each. */
export class AirView {
  readonly group = new THREE.Group();
  private planes = new THREE.InstancedMesh(aircraft(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, emissive: 0x193341 }), 24);
  private traces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 48);
  private lane = new THREE.Mesh(new THREE.BoxGeometry(26, 0.08, 50),
    new THREE.MeshBasicMaterial({ color: 0xffba42, opacity: 0.18, transparent: true, depthWrite: false }));
  private pose = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private air: Hangar) {
    this.planes.frustumCulled = this.traces.frustumCulled = false;
    this.group.add(this.planes, this.traces, this.lane);
  }

  update() {
    const { air, pose, planes, traces, lane } = this;
    const ship = air.hero.ship;
    const mark = air.flights.find((f) => f.bombing && f.left > 0);
    lane.visible = !!mark;
    if (mark) {
      lane.position.set(mark.mark.x, -1, mark.mark.z);
      lane.rotation.y = mark.heading;
    }
    planes.count = traces.count = 0;
    for (const f of air.flights) for (const [i, p] of f.planes.entries()) {
      if (p.home || p.hp <= 0 || p.delay > 0) continue;
      const height = 0.9 + Math.min(1, gap(ship.position, p) / 12) * (3 + i * 0.38);
      // Climb above the surface on routes across a moon or a belt.
      let y = height + ROCK * THREE.MathUtils.smoothstep(-rockGap(p.x, p.z), -14, 6);
      for (const { def: moon } of air.war.moons) {
        const d = gap(p, moon);
        if (d < moon.radius) y = Math.max(y, Math.sqrt(moon.radius ** 2 - d ** 2) - MOON_DEPTH + height);
      }
      const hue = p.hp < 12 ? 0xff5030 : f.bombing ? 0xffb443 : f.reserve ? 0xc9a1ff : 0x87ffff;
      pose.position.set(p.x, y, p.z);
      pose.rotation.set(0, p.heading, 0);
      pose.scale.setScalar(f.bombing ? 1.15 : 0.82);
      pose.updateMatrix();
      planes.setColorAt(planes.count, this.color.set(hue));
      planes.setMatrixAt(planes.count++, pose.matrix);
      pose.translateZ(-2);
      pose.scale.set(0.16, 0.16, 2.6);
      pose.updateMatrix();
      traces.setColorAt(traces.count, this.color.set(hue));
      traces.setMatrixAt(traces.count++, pose.matrix);
      if (p.flash > 0) {
        const end = f.target.position;
        const d = gap(p, end);
        pose.position.set((p.x + end.x) / 2, y / 2, (p.z + end.z) / 2);
        pose.rotation.set(Math.atan2(y, d), bearing(p, end), 0, 'YXZ');
        pose.scale.set(0.09, 0.09, Math.hypot(d, y));
        pose.updateMatrix();
        traces.setColorAt(traces.count, this.color.set(0xfff5ad));
        traces.setMatrixAt(traces.count++, pose.matrix);
      }
    }
    for (const batch of [planes, traces]) {
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
  }
}
