import * as THREE from 'three';
import { createSector, lightZone } from '../../../fx/zones';
import { Kit } from '../../lowPolyKit';
import { WORKS } from '../mason';
import type { Moon, WarController } from '../WarController';

/** From this far away from the edge of a moon its seam is shown. */
const SHOWN = 210;

/** For a Mason: the bright seam of the nearest moon, and the ground from which the mining beam reaches it. */
export class SeamMark {
  readonly group = new THREE.Group();
  private moon: Moon | null = null;
  private crystals: THREE.Group | null = null;
  private ground: THREE.Mesh | null = null;
  private way = 0;
  /** 0 while it moves on, 1 when it is there. */
  private grown = 0;

  update(war: WarController, dt: number) {
    const works = war.player.works!;
    const { ship } = war.player;
    const far = (m: Moon) => Math.hypot(m.def.x - ship.position.x, m.def.z - ship.position.z) - m.rim;
    const [near] = war.moons.filter((m) => m.left > 0).sort((a, b) => far(a) - far(b));
    const moon = near && far(near) < SHOWN && !ship.isDestroyed ? near : null;
    if (moon !== this.moon) this.build(moon);
    this.group.visible = !!moon;
    if (!moon) return;
    const { way } = works.seamOf(moon);
    if (way !== this.way) {
      this.way = way;
      this.grown = 0;
    }
    this.grown = Math.min(1, this.grown + dt * 1.5);
    const { def, rim } = moon;
    this.crystals!.position.set(def.x + Math.sin(way) * (rim - 0.6), -1.6, def.z + Math.cos(way) * (rim - 0.6));
    this.crystals!.rotation.y = way;
    this.crystals!.scale.setScalar(this.grown * (1 + 0.04 * Math.sin(war.time * 3)));
    this.ground!.position.set(def.x, -0.6, def.z);
    this.ground!.rotation.set(-Math.PI / 2, 0, way - Math.PI);
    const inside = far(moon) < WORKS.reach && works.atSeam(moon);
    lightZone(this.ground!, new THREE.Color(def.color).getHex(), inside ? 0.09 : 0.045, inside ? 0.7 : 0.35, false);
  }

  private build(moon: Moon | null) {
    this.moon = moon;
    this.group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
    this.group.clear();
    if (!moon) return;
    const base = new THREE.Color(moon.def.color);
    const tint = (light: number) => base.clone().lerp(new THREE.Color('#ffffff'), light).getHex();
    const colours = [tint(0.85), tint(0.3), tint(0.55), tint(0.05)];
    const k = new Kit();
    ([[0, 0, 7.2, 1.15], [-2.6, 0.5, 5.2, 0.85], [2.7, -0.4, 5.6, 0.9], [-4.9, 0, 3.6, 0.65], [4.8, 0.3, 3.4, 0.6], [1.2, 2.6, 4.4, 0.7], [-1.4, 2.9, 3.6, 0.6]] as const)
      .forEach(([x, y, long, r]) => k.shard([x * 0.75, y - 0.5, -1.6], [x * 1.15, y * 1.5 + 0.8, long - 1.6], r, colours, 0.35, 0.65, 5, k.glow));
    this.crystals = k.finish('seam');
    this.ground = createSector(moon.rim + 3, moon.rim + WORKS.reach, Math.PI / 2 - WORKS.wide, WORKS.wide * 2, 0xffffff);
    this.group.add(this.crystals, this.ground);
  }
}
