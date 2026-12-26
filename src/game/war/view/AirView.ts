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

/** Two wings including hangar upgrades and temporary reserve drones. */
export class AirView {
  readonly group = new THREE.Group();
  private planes = new THREE.InstancedMesh(aircraft(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, emissive: 0x193341 }), 24);
  private traces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 48);
  private ring = new THREE.Mesh(new THREE.RingGeometry(0.994, 1, 128),
    new THREE.MeshBasicMaterial({ color: 0x69e5ff, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }));
  private arrow = new THREE.Mesh(new THREE.ConeGeometry(6, 10, 3), new THREE.MeshBasicMaterial({ color: 0xffdf77 }));
  private lane = new THREE.Mesh(new THREE.BoxGeometry(12, 0.08, 65),
    new THREE.MeshBasicMaterial({ color: 0xffba42, opacity: 0.18, transparent: true, depthWrite: false }));
  private pose = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private air: Hangar) {
    this.planes.frustumCulled = this.traces.frustumCulled = false;
    this.ring.rotation.x = -Math.PI / 2;
    this.arrow.rotation.order = 'YXZ';
    this.arrow.rotation.x = Math.PI / 2;
    this.group.add(this.planes, this.traces, this.lane, this.arrow, this.ring);
  }

  update() {
    const { air, pose, planes, traces, lane } = this;
    const ship = air.hero.ship;
    const { aim, bravo } = air;
    const target = aim?.target ?? bravo.target;
    this.ring.visible = air.hero === air.war.player && !ship.isDestroyed && !!ship.targetId;
    this.ring.scale.setScalar(air.reach);
    this.ring.position.set(ship.position.x, -1, ship.position.z);
    this.arrow.visible = lane.visible = !!target && air.hero === air.war.player;
    if (target) {
      const way = aim?.heading ?? bravo.heading;
      lane.position.set(target.position.x, -1, target.position.z);
      this.arrow.position.copy(lane.position);
      this.arrow.rotation.y = lane.rotation.y = way;
      this.arrow.translateY(36);
      lane.material.opacity = aim ? 0.36 : 0.09;
    }
    planes.count = traces.count = 0;
    for (const f of air.flights) for (const [i, p] of f.planes.entries()) {
      if (p.state === 'lost' || p.state === 'docked') continue;
      const bombing = f === air.bravo;
      const height = 0.9 + Math.min(1, gap(ship.position, p) / 12) * (3 + i * 0.38);
      // Climb above the surface on routes across a moon or a belt.
      let y = height + ROCK * THREE.MathUtils.smoothstep(-rockGap(p.x, p.z), -14, 6);
      for (const { def: moon } of air.war.moons) {
        const d = gap(p, moon);
        if (d < moon.radius) y = Math.max(y, Math.sqrt(moon.radius ** 2 - d ** 2) - MOON_DEPTH + height);
      }
      const hue = air.hero.side === 'cinder' ? 0xff5948 : p.hp < 25 ? 0xff5030 : p.reserve ? 0xc9a1ff : bombing ? 0xffb443 : 0x87ffff;
      pose.position.set(p.x, y, p.z);
      pose.rotation.set(0, p.heading, 0);
      pose.scale.setScalar(bombing ? 1.15 : 0.82);
      pose.updateMatrix();
      planes.setColorAt(planes.count, this.color.set(hue));
      planes.setMatrixAt(planes.count++, pose.matrix);
      pose.translateZ(-2);
      pose.scale.set(0.16, 0.16, 2.6);
      pose.updateMatrix();
      traces.setColorAt(traces.count, this.color.set(hue));
      traces.setMatrixAt(traces.count++, pose.matrix);
      if (p.flash > 0 && p.shot) {
        const end = p.shot;
        const d = gap(p, end);
        pose.position.set((p.x + end.x) / 2, y / 2, (p.z + end.z) / 2);
        pose.rotation.set(Math.atan2(y, d), bearing(p, end), 0, 'YXZ');
        pose.scale.set(bombing ? 0.34 : 0.09, 0.09, Math.hypot(d, y));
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
