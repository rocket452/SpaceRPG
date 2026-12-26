/** Poses the common mobs, and draws their marks on the ground: what is about to hit, repair lines, and where to fly to. */
import * as THREE from 'three';
import { createLane, createSector, lightZone } from '../../../fx/zones';
import type { ShieldArcKey, ShipEntity } from '../../../types';
import { SpaceCombatEngine } from '../../spaceCombatEngine';
import { caughtBy, inRing } from '../mobAdvice';
import type { MobWorld } from '../mobAi';
import { POINTS } from '../parts';
import type { MobCast, MobState } from '../zoneShips';

const GOOD = 0x5ff0a8;
/** Length that a repair line is built with, it is stretched to fit. */
const LINE = 40;

/** Poses a mob's model. Returns false for ships that the usual code takes care of. */
export function poseMob(ship: ShipEntity, model: THREE.Group, { time, player }: MobWorld): boolean {
  if (!ship.mob) return false;
  const me = player.ship.position;
  const distance = Math.hypot(ship.position.x - me.x, ship.position.z - me.z);
  model.visible = !ship.isDestroyed && distance < 330;
  if (!model.visible) return true;
  const phase = ship.position.x === undefined ? 0 : (parseInt(ship.id.replace(/\D/g, ''), 10) % 97) * 1.7;
  const creature = ship.mob.def.creature;
  model.position.set(ship.position.x, creature ? Math.sin(time * 1.1 + phase) * 0.7 : Math.sin(time * 0.8 + phase) * 0.25, ship.position.z);
  model.rotation.y = ship.rotation.y;
  const turning = ((ship as { flightState?: { angularVelocity: number } }).flightState?.angularVelocity ?? 0);
  model.rotation.z = THREE.MathUtils.lerp(model.rotation.z, -turning * (ship.mob.def.siege ? 0.12 : 0.3), 0.1);
  model.scale.setScalar(Math.min(1, 0.05 + ship.mob.age * 1.6) * (ship.mob.loaded ? 1.18 : 1));
  if (ship.mob.def.siege) recoil(ship, ship.mob, model, time);
  if (ship.mob.def.swell) swell(ship.mob, model, time);
  else if (creature === false && ship.mob.def.mend) model.rotation.z = ship.mob.vent > 0 ? 0.45 + 0.08 * Math.sin(time * 9) : model.rotation.z;
  const sway = model.userData.sway as { value: number } | undefined;
  if (sway) sway.value = time * (ship.mob.mode === 'fight' ? 1.7 : 1) + phase;
  return true;
}

/** A Bell blows itself up before it bursts and trembles at the end, and hangs limp afterwards. */
function swell({ cast, vent }: MobState, model: THREE.Group, time: number) {
  const part = cast ? 1 - cast.left / cast.total : 0;
  const shiver = cast && cast.left < 1.5 ? 0.05 * Math.sin(time * 55) : 0;
  const limp = Math.min(1, vent / 0.8);
  model.scale.multiplyScalar(1 + 0.6 * part + shiver - 0.22 * limp);
  model.rotation.x = THREE.MathUtils.lerp(model.rotation.x, vent > 0 ? -0.9 : 0, 0.08);
  model.position.y -= 1.1 * limp;
}

/** The gun throws the ship back when it goes off, and shakes it just before. */
function recoil(ship: ShipEntity, mob: MobState, model: THREE.Group, time: number) {
  const { cast, def, vent } = mob;
  const since = cast?.again ? cast.total - cast.left : vent > 0 ? def.siege!.vent - vent : 9;
  const kick = Math.max(0, 1 - since / 0.7) ** 2;
  const strain = cast && cast.left < 1 ? (1 - cast.left) * 0.07 : 0;
  const back = kick * 2.2 + Math.sin(time * 70) * strain;
  model.position.x -= Math.sin(ship.rotation.y) * back;
  model.position.z -= Math.cos(ship.rotation.y) * back;
  model.rotation.x = -kick * 0.16;
}

/** Marked ground. Add its `group` to the scene. */
export class MobMarks {
  readonly group = new THREE.Group();
  private readonly marks = new Map<string, { mesh: THREE.Mesh; cast: MobCast }>();
  /** Ground in front of an open side: a gap in the shields, or behind a siege ship. */
  private readonly behind = createSector(6, 27, Math.PI / 4, Math.PI / 2, 0xffffff);
  private readonly lines = [0, 1].map(() => createLane(7, LINE, GOOD));

  constructor(private readonly world: MobWorld) {
    [this.behind, ...this.lines].forEach((mesh) => (mesh.rotation.order = 'YXZ'));
    this.group.add(this.behind, ...this.lines);
  }

  /** `gap` is the closest side of the target without a shield, if that matters for the player. */
  update(target: ShipEntity | undefined, gap: ShieldArcKey | null) {
    this.drawMarks();
    this.drawLines();
    this.drawBehind(target, gap);
  }

  /**
   * Shows where to be: in front of a gap in the shields of the target, where hits go into the hull and torpedoes knock out a part, or else
   * behind the siege ship that the player fights. Brighter while it cannot turn.
   */
  private drawBehind(target: ShipEntity | undefined, gap: ShieldArcKey | null) {
    const mob = target?.mob;
    const me = this.world.player.ship;
    const fighting = !!mob && !target!.isDestroyed && !me.isDestroyed && mob.mode === 'fight' && mob.prey === me.id;
    this.behind.visible = fighting && (!!mob.def.siege || !!gap);
    if (!this.behind.visible) return;
    const side = gap ?? 'back';
    this.behind.position.set(target!.position.x, -0.45, target!.position.z);
    this.behind.rotation.set(-Math.PI / 2, target!.rotation.y + POINTS[side] - Math.PI, 0);
    const there = SpaceCombatEngine.calculateShieldArcHit(target!.position, target!.rotation.y, me.position) === side;
    if (gap) return lightZone(this.behind, 0xffb52e, there ? 0.12 : 0.26, there ? 0.35 : 0.5, false);
    const stuck = !!mob!.cast || mob!.vent > 0;
    // It is a signpost: once the ship is there, only its outline stays
    lightZone(this.behind, there ? 0x5ff0a8 : 0x4fc3d9, there ? 0.07 : stuck ? 0.32 : 0.14, there ? 0.22 : stuck ? 0.42 : 0.18, false);
  }

  private drawMarks() {
    const current = new Set<string>();
    this.world.mobs.forEach((ship) => {
      const cast = ship.mob!.cast;
      if (!cast || ship.isDestroyed) return;
      current.add(ship.id);
      let mark = this.marks.get(ship.id);
      if (!mark || mark.cast !== cast) {
        if (mark) this.drop(ship.id);
        const colour = new THREE.Color(cast.color).getHex();
        const mesh = cast.shape === 'lane' ? createLane(cast.width, cast.length, colour) : createSector(0.4, cast.length, 0, Math.PI * 2, colour);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.set(-Math.PI / 2, cast.shape === 'lane' ? cast.angle + Math.PI : 0, 0);
        const middle = cast.shape === 'lane' ? cast.length / 2 : 0;
        mesh.position.set(cast.x + Math.sin(cast.angle) * middle, -0.3, cast.z + Math.cos(cast.angle) * middle);
        mark = { mesh, cast };
        this.marks.set(ship.id, mark);
        this.group.add(mesh);
      }
      const part = 1 - cast.left / cast.total;
      let colour = new THREE.Color(cast.color).getHex();
      if (ship.mob!.def.swell) {
        // This one moves. It turns green once it is a danger to the others only
        mark.mesh.position.set(cast.x, -0.3, cast.z);
        const me = this.world.player.ship;
        if (ship.mob!.prey === me.id && !inRing(ship, me) && caughtBy(this.world, ship)) colour = GOOD;
      }
      lightZone(mark.mesh, colour, 0.35 + 0.75 * part, 0.8 + 0.5 * part, true);
    });
    [...this.marks.keys()].forEach((id) => !current.has(id) && this.drop(id));
  }

  /** Repair lines that the player can cut. Green ground is where to fly, as behind a siege ship. */
  private drawLines() {
    const me = this.world.player.ship;
    const links = me.isDestroyed ? [] : this.world.mobs.filter((m) => !m.isDestroyed && m.mob!.link && m.mob!.prey === me.id);
    this.lines.forEach((mesh, i) => {
      const drone = links[i];
      mesh.visible = !!drone;
      if (!drone) return;
      const { position: a } = drone;
      const { position: b } = drone.mob!.link!.to;
      mesh.position.set((a.x + b.x) / 2, -0.35, (a.z + b.z) / 2);
      mesh.rotation.set(-Math.PI / 2, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI, 0);
      mesh.scale.y = Math.hypot(b.x - a.x, b.z - a.z) / LINE;
      lightZone(mesh, GOOD, 0.22, 0.5, true);
    });
  }

  private drop(id: string) {
    const { mesh } = this.marks.get(id)!;
    this.group.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    this.marks.delete(id);
  }
}
