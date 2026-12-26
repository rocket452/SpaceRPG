import * as THREE from 'three';
import { bearing, wrap } from '../craft';
import type { Hero } from '../heroes';
import { Kestrel, MISSILE } from '../kestrel';
import type { WarController } from '../WarController';

export function poseKestrel(war: WarController, hero: Hero, model: THREE.Group) {
  if (!(hero.tricks instanceof Kestrel)) return;
  const lines = model.getObjectByName('powerLines') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
  if (lines?.material.color && hero.ship.engineColour) lines.material.color.set(hero.ship.engineColour);
  const target = war.find(hero.ship.targetId);
  const way = target ? wrap(bearing(hero.ship.position, target.position) - hero.ship.rotation.y) : 0;
  for (const side of [1, -1]) {
    const turret = model.getObjectByName('pulse' + side);
    const centre = side * Math.PI / 3;
    if (turret) turret.rotation.y = Math.abs(wrap(way - centre)) < 105 * Math.PI / 180 ? way : centre;
  }
}

/** The aim line follows the bow. Once fired the missile holds the original bearing. */
export class KestrelView {
  readonly group = new THREE.Group();
  private guide = new THREE.Group();
  private shot = new THREE.Group();

  constructor(private hero: Hero) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, MISSILE.range),
      new THREE.MeshBasicMaterial({ color: 0xffdb78, transparent: true, opacity: 0.8 }));
    line.position.z = MISSILE.range / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(MISSILE.burst - 0.5, MISSILE.burst, 48),
      new THREE.MeshBasicMaterial({ color: 0xffad4f, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.z = MISSILE.range;
    this.guide.add(line, ring);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.72, 3, 8), new THREE.MeshBasicMaterial({ color: 0xfff7d7 }));
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.56, 6, 8), new THREE.MeshBasicMaterial({ color: 0xff7132 }));
    head.rotation.x = Math.PI / 2;
    plume.rotation.x = -Math.PI / 2;
    plume.position.z = -4;
    this.shot.add(head, plume);
    this.group.add(this.guide, this.shot);
  }

  update() {
    const { tricks, ship } = this.hero;
    if (!(tricks instanceof Kestrel)) return;
    this.guide.visible = tricks.aiming;
    this.guide.position.set(ship.position.x, 0.3, ship.position.z);
    this.guide.rotation.y = ship.rotation.y;
    const m = tricks.missile;
    this.shot.visible = !!m;
    if (m) {
      this.shot.position.set(m.x, 0.5, m.z);
      this.shot.rotation.y = m.way;
    }
  }
}
