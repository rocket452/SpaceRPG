import * as THREE from 'three';
import { lightZone } from '../../../fx/zones';
import type { ShipEntity } from '../../../types';
import { SIDES } from '../../raid/crewData';
import { CENTRE, clamp, gap, polar } from '../../raid/space';
import { colour, ease, GROUND, RaidStage } from '../../raid/view/RaidStage';
import type { HollowSunRaid } from '../HollowSunRaid';
import { Power, POWERS, RAID } from '../sunData';
import { SunLabels } from './SunLabels';
import { buildMoon, CaldrithParts } from './sunModels';
import { SunSky } from './SunSky';

const COLOUR = Object.fromEntries(Object.entries(POWERS).map(([power, def]) => [power, colour(def.color)])) as Record<Power, number>;
/** Seconds that the machine shakes before it comes apart. The blast in CombatEffects takes as long. */
const BREAKUP = 2.4;

/** Draws what only the Hollow Sun raid has: the dial, moons, marked ground and the boss's moving parts. */
export class SunView extends RaidStage<HollowSunRaid> {
  private readonly sky = new SunSky();
  protected readonly labels = new SunLabels();
  private readonly lamp = new THREE.HemisphereLight(0xb9b4e0, 0x5a4660, 1.6);
  private readonly core = new THREE.PointLight(0xffb45c, 420, 0, 1.5);
  private readonly moons = [buildMoon(RAID.moon.radius, 0xb9b3c6, 0x6f6a85, 3), buildMoon(RAID.moon.radius, 0xc7a98f, 0x7d5c55, 8)];
  private readonly rise = [1, 0];
  private readonly solid = [1, 1];

  private readonly cone = this.sector(20, RAID.sunlance.reach, RAID.sunlance.half);
  private readonly marks = [0, 1].map(() => this.circle(RAID.cinder.radius));
  private readonly burns = Array.from({ length: 6 }, () => this.circle(RAID.cinder.burnRadius));
  private readonly star = this.circle(RAID.starfall.radius);
  private readonly starTimer = this.circle(RAID.starfall.radius);
  private readonly hands = [0, 1].map(() => this.lane(RAID.hands.width * 2, RAID.arena - 20));
  private readonly sweeps = [0, 1].map(() => this.sector(20, RAID.arena, 0.24));

  private readonly fold = [0, 0, 0, 0];
  private readonly glow = [0, 0, 0, 0];

  constructor(scene: THREE.Scene, container: HTMLElement, raid: HollowSunRaid) {
    super(scene, container, raid);
    this.core.position.set(0, 3, 0);
    this.group.add(this.sky.group, this.lamp, this.core, ...this.moons.map((m) => m.group));
    this.ready();
  }

  protected focus() {
    return CENTRE;
  }

  // ---------------------------------------------------------------- Ships

  protected poseEnemy(ship: ShipEntity, model: THREE.Group): boolean {
    const { raid } = this;
    if (ship === raid.boss) {
      this.poseBoss(model);
      return true;
    }
    const mote = raid.minions.find((m) => m.ship === ship);
    if (mote) {
      model.visible = mote.flying;
      model.position.set(ship.position.x, Math.sin(raid.time * 2.2 + mote.age) * 0.5, ship.position.z);
      model.rotation.y = raid.time * (mote.slow > 0 ? 0.6 : 2.2);
      model.scale.setScalar(Math.min(1, 0.05 + mote.age * 1.8) * 1.35);
      return true;
    }
    return false;
  }

  private poseBoss(model: THREE.Group) {
    const { raid, dt } = this;
    const parts = model.userData.parts as CaldrithParts;
    const won = raid.stage === 'won';
    const gone = won && raid.since > BREAKUP;
    const eclipse = raid.eclipse;
    const pulse = 0.5 + 0.5 * Math.sin(raid.time * 2.1);
    model.position.set(0, Math.sin(raid.time * 0.5) * 0.5, 0);
    model.rotation.y = raid.boss.rotation.y;
    if (won && !gone) {
      const shake = 0.35 + raid.since * 0.3;
      model.position.x += (Math.random() - 0.5) * shake;
      model.position.z += (Math.random() - 0.5) * shake;
    }
    model.rotation.z = raid.stagger > 0 ? Math.sin(raid.time * 17) * 0.02 * raid.stagger : 0;

    SIDES.forEach((side, i) => {
      const open = raid.faces[side].broken || !!eclipse || won;
      this.fold[i] += ((open ? 1 : 0) - this.fold[i]) * ease(open ? 7 : 3, dt);
      parts.faces[side].rotation.x = this.fold[i] * 0.92;
      parts.faces[side].visible = !gone;
      const cast = raid.casts.find((k) => k.side === side);
      const near = cast ? 1 - Math.max(0, cast.total - cast.age) / cast.total : 0;
      const light = raid.faces[side].broken || won ? 0.08 : cast ? 1.3 + 1.6 * near + 0.7 * Math.sin(raid.time * (8 + 12 * near)) : raid.mark === side ? 1.0 + 0.35 * pulse : 0.72;
      this.glow[i] += (light - this.glow[i]) * ease(12, dt);
      (parts.gems[side].material as THREE.MeshBasicMaterial).color.setScalar(this.glow[i]);
    });
    const spin = raid.stage === 'staging' || raid.stage === 'countdown' ? 0.12 : raid.stagger > 0 ? 0.05 : 0.35 + raid.phase * 0.35;
    parts.rings.forEach((ring, i) => {
      ring.rotation.x = Math.sin(raid.time * 0.31 + i * 2) * 0.35 + (i - 1) * 0.7;
      ring.rotation.y += spin * dt * (i % 2 ? -1 : 1) * (1 + i * 0.3);
      ring.position.y = 1;
      ring.visible = !gone;
    });
    parts.cage.visible = !gone;

    // The stolen sun: asleep, burning, bursting out in an eclipse, and free at the end
    const heat = raid.stage === 'staging' ? 0.45 : raid.stage === 'countdown' ? 0.6 + 0.3 * pulse : eclipse?.lit ? 2.6 : eclipse ? 1 + eclipse.age * 0.25 : raid.stagger > 0 ? 0.5 : 0.95 + 0.15 * pulse;
    this.freed = gone ? Math.min(1, (raid.since - BREAKUP) / 4) : 0;
    const rise = this.freed * this.freed * (3 - 2 * this.freed);
    const size = gone ? 1.1 + rise * 1.3 : eclipse?.lit ? 1.35 + 0.05 * Math.sin(raid.time * 13) : 1;
    parts.core.scale.setScalar(parts.core.scale.x + (size - parts.core.scale.x) * ease(5, dt));
    parts.core.position.y = parts.halo.position.y = 1 + rise * 26;
    parts.core.rotation.y += dt * 0.25;
    parts.halo.scale.setScalar(parts.core.scale.x * (1.04 + 0.05 * pulse + (eclipse?.lit ? 0.25 : 0)));
    const warm = gone ? 0.85 : won ? 1.6 : heat;
    (parts.core.material as THREE.MeshBasicMaterial).color.setRGB(1.35 * warm, 0.72 * warm, 0.2 * warm);
    (parts.halo.material as THREE.MeshBasicMaterial).color.setRGB(0.3 * warm, 0.12 * warm, 0.025 * warm);
    this.core.intensity += ((gone ? 900 + 2600 * rise : 420 * heat) - this.core.intensity) * ease(6, dt);
    this.core.position.y = 3 + rise * 26;
  }

  // ---------------------------------------------------------------- Ground

  protected draw(dt: number, camera: THREE.PerspectiveCamera) {
    this.sky.update(dt);
    this.sky.dawn.value = this.freed;
    this.lamp.intensity = 1.6 + 1.4 * this.freed;
    this.drawDial(dt);
    this.drawMoons(dt, camera);
    this.drawAttacks();
  }

  private drawDial(dt: number) {
    const { raid } = this;
    const { dial } = this.sky;
    const { eclipse } = raid;
    dial.uYaw.value = raid.boss.rotation.y;
    dial.uEdge.value = raid.edge;
    dial.uMark.value = raid.stage === 'fight' && raid.mark ? SIDES.indexOf(raid.mark) : -1;
    dial.uLight.value += ((eclipse?.lit ? 1 : 0) - dial.uLight.value) * ease(eclipse?.lit ? 8 : 4, dt);
    const warn = eclipse && !eclipse.lit ? 0.55 + 0.35 * Math.sin(raid.time * 6) : 0;
    dial.uWarn.value += (warn - dial.uWarn.value) * ease(10, dt);
    SIDES.forEach((side, i) => {
      const { current, max } = raid.boss.shields[side];
      const cast = raid.casts.some((k) => k.side === side);
      dial.uStrength.value.setComponent(i, raid.stage === 'won' ? 0 : current / max);
      dial.uOpen.value.setComponent(i, raid.stage === 'fight' ? this.fold[i] * (raid.faces[side].left < 2.5 ? 0.65 + 0.35 * Math.sin(raid.time * 12) : 1) : 0);
      dial.uCast.value.setComponent(i, cast ? 1 : 0);
    });
    const [a, b] = raid.moons;
    dial.uMoons.value.set(a.angle, a.state === 'whole' || a.state === 'cracking' ? 1 : 0, b.angle, b.state === 'whole' || b.state === 'cracking' ? 1 : 0);
  }

  private drawMoons(dt: number, camera: THREE.PerspectiveCamera) {
    const me = this.raid.player.ship.position;
    this.raid.moons.forEach((moon, i) => {
      const { group, cracks } = this.moons[i];
      const there = moon.state === 'whole' || moon.state === 'cracking';
      this.rise[i] += ((there ? 1 : 0) - this.rise[i]) * ease(1.4, dt);
      group.visible = moon.state !== 'gone' && this.rise[i] > 0.02;
      const at = this.raid.moonAt(moon);
      const shake = moon.state === 'cracking' ? 0.3 : 0;
      group.position.set(at.x + (Math.random() - 0.5) * shake, -60 * (1 - this.rise[i]) ** 2, at.z + (Math.random() - 0.5) * shake);
      group.rotation.y += dt * 0.05;
      // Glass while it is between the camera and the own ship
      const [dx, dz] = [me.x - camera.position.x, me.z - camera.position.z];
      const along = clamp(((at.x - camera.position.x) * dx + (at.z - camera.position.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const blocks = along < 0.98 && gap(at, { x: camera.position.x + dx * along, z: camera.position.z + dz * along }) < RAID.moon.radius + 6;
      this.solid[i] += ((blocks ? 0.14 : 1) - this.solid[i]) * ease(8, dt);
      ((group.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = this.solid[i];
      const seams = group.getObjectByName('cracks')!;
      seams.visible = moon.state === 'cracking';
      const heat = 0.8 + 0.9 * moon.timer + 0.4 * Math.sin(this.raid.time * 20);
      if (seams.visible) cracks.color.setRGB(1.6 * heat, 0.55 * heat, 0.15 * heat);
    });
  }

  private drawAttacks() {
    const { raid } = this;
    const { boss } = raid;
    const cast = (power: Power) => raid.casts.find((k) => k.power === power);
    const part = (k: { age: number; total: number }) => Math.min(1, k.age / k.total);

    const lance = cast('sunlance');
    this.cone.visible = !!lance;
    if (lance) {
      this.cone.rotation.y = boss.rotation.y;
      const next = lance.total + lance.hits * RAID.sunlance.gap - lance.age;
      const near = clamp(1 - next / RAID.sunlance.gap, 0, 1);
      lightZone(this.cone, COLOUR.sunlance, 0.2 + 0.7 * near, 0.6 + 0.5 * near, true);
    }

    const cinder = cast('cinder');
    this.marks.forEach((mesh, i) => {
      const c = cinder?.marks[i];
      mesh.visible = !!c;
      if (!c || !cinder) return;
      mesh.position.set(c.ship.position.x, GROUND, c.ship.position.z);
      lightZone(mesh, COLOUR.cinder, 0.25 + 0.7 * part(cinder), 0.7 + 0.5 * part(cinder), true);
    });

    this.burns.forEach((mesh, i) => {
      const burn = raid.burns[i];
      mesh.visible = !!burn;
      if (!burn) return;
      mesh.position.set(burn.x, GROUND - 0.1, burn.z);
      const strength = Math.min(1, burn.left / 1.5, (burn.total - burn.left) * 3);
      lightZone(mesh, 0xff4a1c, (0.42 + 0.1 * Math.sin(raid.time * 4 + burn.id)) * strength, 0.4 * strength, true);
    });

    const star = cast('starfall');
    this.star.visible = this.starTimer.visible = !!star;
    if (star) {
      const enough = raid.soakers(star) >= Math.min(RAID.starfall.need, raid.alive().length);
      this.star.position.set(star.spot.x, GROUND, star.spot.z);
      this.starTimer.position.set(star.spot.x, GROUND + 0.05, star.spot.z);
      this.starTimer.scale.setScalar(Math.max(0.02, 1 - part(star)));
      lightZone(this.star, enough ? 0x5dffa0 : COLOUR.starfall, 0.35 + 0.35 * part(star), 1, true);
      lightZone(this.starTimer, 0xffffff, 0.05, 0.7, false);
    }

    const hands = cast('hands');
    this.hands.forEach((mesh, i) => {
      const angle = (hands?.angle ?? 0) + i * Math.PI;
      const reach = raid.handReach(angle);
      mesh.visible = this.sweeps[i].visible = !!hands;
      if (!hands) return;
      const middle = polar(angle, 20 + (reach - 20) / 2);
      mesh.position.set(middle.x, GROUND, middle.z);
      mesh.rotation.y = angle + Math.PI;
      mesh.scale.y = (reach - 20) / (RAID.arena - 20);
      lightZone(mesh, COLOUR.hands, hands.acting ? 0.5 : 0.2 + 0.4 * part(hands), hands.acting ? 0.9 : 0.6, true);
      // The ground that a beam reaches next
      const sweep = this.sweeps[i];
      sweep.rotation.y = angle + hands.direction * 0.24;
      lightZone(sweep, COLOUR.hands, hands.acting ? 0.13 : 0.06 + 0.1 * part(hands), 0.05, false);
    });

    const wait = lance ? lance.total + lance.hits * RAID.sunlance.gap - lance.age : 9;
    this.drawBrace(wait, COLOUR.sunlance);
  }
}
