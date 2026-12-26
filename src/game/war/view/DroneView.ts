import * as THREE from 'three';
import { BAYS, buildDrone } from '../../aegisModel';
import { Aegis, DRONES } from '../aegis';
import { rockGap } from '../belts';
import { bearing, gap } from '../craft';
import type { Hero } from '../heroes';
import { MOON_DEPTH } from '../WarController';
import type { WarController } from '../WarController';

/** A drone lies in its bay for every charge, and the next one grows while it is built. */
export function poseBays({ tricks }: Hero, model: THREE.Group) {
  if (!(tricks instanceof Aegis)) return;
  const bays = (model.userData.bays ??= BAYS.map((_, i) => model.getObjectByName(`bay${i}`))) as (THREE.Object3D | undefined)[];
  // The one in the middle goes first
  [1, 0, 2].forEach((bay, i) => {
    const part = Math.min(1, tricks.stock - (DRONES.charges - 1 - i));
    const drone = bays[bay];
    if (!drone) return;
    drone.visible = part > 0.08;
    drone.scale.setScalar(part >= 0.999 ? 1 : 0.25 + 0.55 * part);
  });
}

/** How high the rocks of the belts reach. */
const ROCK = 17;
const LONG = 1;

/** The drones of an Aegis, their lasers, and for the player a thin line ahead of each that shows where its torpedo would go. */
export class DroneView {
  readonly group = new THREE.Group();
  private readonly parts: THREE.InstancedMesh[];
  private readonly beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, LONG), new THREE.MeshBasicMaterial({ color: 0xffffff }), DRONES.most);
  private readonly lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, LONG).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), DRONES.most);
  private readonly pose = new THREE.Object3D();
  private readonly tint = new THREE.Color();

  constructor(private readonly war: WarController, private readonly hero: Hero) {
    this.parts = (buildDrone(1.55).children as THREE.Mesh[]).map((part) => new THREE.InstancedMesh(part.geometry, part.material, DRONES.most));
    [...this.parts, this.beams, this.lines].forEach((mesh) => {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });
    this.pose.rotation.order = 'YXZ';
  }

  update() {
    const { war, hero, parts, beams, lines, pose, tint } = this;
    const { drones, specialLeft } = hero.tricks as Aegis;
    const mine = hero === war.player;
    let shots = 0;
    drones.forEach((d, i) => {
      // Up from the deck, and above the rocks and moons in its way
      const low = 1 + Math.min(1, gap(hero.ship.position, d) / 10) * 1.3;
      let y = low + ROCK * THREE.MathUtils.smoothstep(-rockGap(d.x, d.z), -14, 6);
      for (const { def } of war.moons) {
        const far = gap(d, def);
        if (far < def.radius) y = Math.max(y, Math.sqrt(def.radius ** 2 - far ** 2) - MOON_DEPTH + low);
      }
      pose.position.set(d.x, y + Math.sin(war.time * 2 + i * 1.7) * 0.12, d.z);
      pose.rotation.set(0, d.heading, 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      // Damaged ones turn amber, then red. Enemy ones are always red
      const left = d.hp / d.most;
      tint.set(hero.side === 'cinder' ? 0xff7a66 : left > 0.66 ? 0xffffff : left > 0.33 ? 0xffc04d : 0xff5a45);
      parts.forEach((mesh) => {
        mesh.setMatrixAt(i, pose.matrix);
        mesh.setColorAt(i, tint);
      });
      if (mine) {
        const far = Math.max(0.1, d.far - 2.5);
        pose.position.set(d.x + Math.sin(d.heading) * (2.5 + far / 2), -0.3, d.z + Math.cos(d.heading) * (2.5 + far / 2));
        pose.scale.set(d.open ? 0.6 : 0.32, 1, d.job === 'fight' ? far : 0);
        pose.updateMatrix();
        lines.setMatrixAt(i, pose.matrix);
        lines.setColorAt(i, tint.set(0x5be58c).multiplyScalar((d.open ? 0.75 : d.mark ? 0.34 : 0.16) * (specialLeft ? 0.35 : 1)));
      }
      if (d.flash > 0 && d.shot) {
        const far = gap(d, d.shot);
        pose.position.set((d.x + d.shot.x) / 2, y / 2 + 0.3, (d.z + d.shot.z) / 2);
        pose.rotation.set(Math.atan2(y - 0.6, far), bearing(d, d.shot), 0);
        pose.scale.set(0.1, 0.1, Math.hypot(far, y));
        pose.updateMatrix();
        beams.setMatrixAt(shots, pose.matrix);
        beams.setColorAt(shots++, tint.set(hero.side === 'cinder' ? 0xff9a7a : 0x9ff4ff));
      }
    });
    parts.forEach((mesh) => (mesh.count = drones.length));
    lines.count = mine ? drones.length : 0;
    beams.count = shots;
    [...parts, lines, beams].forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }
}
