import * as THREE from 'three';
import { createLane, createSector, lightZone } from '../../../fx/zones';
import type { ShipEntity } from '../../../types';
import type { MapView } from '../../mapView';
import type { HollowSunRaid } from '../HollowSunRaid';
import { POWERS, Power, RAID, SIDES, SKILL } from '../raidData';
import { bearing, CENTRE, clamp, gap, polar, wrap } from '../space';
import { buildMoon, CaldrithParts } from './raidModels';
import { RaidLabels } from './RaidLabels';
import { RaidSky } from './RaidSky';

const GROUND = -0.6;
const FULL = Math.PI * 2;
const colour = (css: string) => new THREE.Color(css).getHex();
const COLOUR = Object.fromEntries(Object.entries(POWERS).map(([power, def]) => [power, colour(def.color)])) as Record<Power, number>;
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Seconds that the machine shakes before it comes apart. The blast in CombatEffects takes as long. */
const BREAKUP = 2.4;

/** Draws what only the Hollow Sun raid has: the dial, moons, marked ground, the boss's moving parts and names. */
export class RaidView implements MapView {
  hovered: string | null = null;
  readonly ownClicks = true;
  /** Keeps Caldrith in sight. Otherwise the camera stays behind the ship's nose. */
  lockOn = true;
  /** The nose follows the mouse without holding its right button. */
  alwaysSteer = false;
  /** Bearing on the screen that a gamepad's right stick points at. */
  stick: number | null = null;

  private readonly group = new THREE.Group();
  private readonly sky = new RaidSky();
  private readonly labels = new RaidLabels();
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
  private readonly dome = new THREE.Group();
  private readonly wall = new THREE.Group();
  private readonly aim = this.lane(1.5, SKILL.spear.reach);
  private readonly ownRing = this.sector(5.2, 5.6, Math.PI);
  private readonly nose = this.sector(5.9, 7.2, 0.16);
  private readonly friendRing = this.sector(6.2, 6.8, Math.PI);
  private readonly braceRing = this.sector(0.965, 1, Math.PI);

  private readonly fold = [0, 0, 0, 0];
  private readonly glow = [0, 0, 0, 0];
  private readonly before: { fog: THREE.Scene['fog'] };
  private readonly pointer = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  private steering = false;
  private orbiting = false;
  private yaw = 0;
  private started = false;
  private freed = 0;

  constructor(private readonly scene: THREE.Scene, private readonly container: HTMLElement, private readonly raid: HollowSunRaid) {
    this.core.position.set(0, 3, 0);
    this.buildDome();
    this.buildWall();
    this.group.add(this.sky.group, this.lamp, this.core, ...this.moons.map((m) => m.group), this.dome, this.wall);
    scene.add(this.group);
    this.before = { fog: scene.fog };
    scene.fog = null;
    container.appendChild(this.labels.canvas);
    raid.view = this;
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.fog = this.before.fog;
    this.labels.canvas.remove();
    this.group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
    if (this.raid.view === this) this.raid.view = null;
  }

  // ---------------------------------------------------------------- Mouse

  pick(x: number, y: number): string | null {
    return this.labels.pick(x, y);
  }

  /** The left button uses the first ability at once, the right one turns the nose to the mouse. The middle one is for the camera. */
  press(button: number, x: number, y: number): boolean {
    this.point(x, y);
    if (button === 1) {
      this.orbiting = true;
      return false;
    }
    if (button === 2) this.steering = true;
    else if (button === 0) {
      const picked = this.pick(x, y);
      if (picked) this.raid.choose(picked);
      else this.raid.press(1);
    }
    return true;
  }

  release(button: number) {
    if (button === 1) this.orbiting = false;
    if (button === 2) this.steering = false;
  }

  point(x: number, y: number) {
    this.pointer.set((x / this.container.clientWidth) * 2 - 1, 1 - (y / this.container.clientHeight) * 2);
  }

  private steer(camera: THREE.PerspectiveCamera) {
    const { helm, player } = this.raid;
    helm.face = this.stick === null ? null : wrap(this.raid.viewYaw + this.stick);
    if (helm.face !== null) return;
    if (!(this.steering || this.alwaysSteer) || this.orbiting) return;
    this.ray.setFromCamera(this.pointer, camera);
    const on = this.ray.ray.intersectPlane(this.plane, this.hit);
    // Above the horizon there is no ground to point at, but the direction is clear all the same
    const { direction } = this.ray.ray;
    const target = on && on.distanceTo(camera.position) < 600 ? on : { x: player.ship.position.x + direction.x, z: player.ship.position.z + direction.z };
    if (gap(target, player.ship.position) > 0.5) helm.face = bearing(player.ship.position, target);
  }

  // ---------------------------------------------------------------- Ships

  pose(ship: ShipEntity, model: THREE.Group): boolean {
    const { raid } = this;
    const dt = this.dt;
    if (ship === raid.boss) {
      this.poseBoss(model);
      return true;
    }
    const mote = raid.motes.find((m) => m.ship === ship);
    if (mote) {
      model.visible = mote.flying;
      model.position.set(ship.position.x, Math.sin(raid.time * 2.2 + mote.age) * 0.5, ship.position.z);
      model.rotation.y = raid.time * (mote.slow > 0 ? 0.6 : 2.2);
      model.scale.setScalar(Math.min(1, 0.05 + mote.age * 1.8) * 1.35);
      return true;
    }
    const c = raid.crew.find((f) => f.ship === ship);
    if (!c) return false;
    model.visible = c.down === null;
    if (!model.visible) {
      model.scale.setScalar(0.1);
      return true;
    }
    const { x, z } = ship.position;
    const y = ship.rotation.y;
    model.position.set(x, Math.sin(raid.time * 1.3 + x * 0.02) * 0.2, z);
    model.rotation.y = y;
    // Leans into turns and slides
    const side = c.velocity.x * Math.cos(y) - c.velocity.z * Math.sin(y);
    const ahead = c.velocity.x * Math.sin(y) + c.velocity.z * Math.cos(y);
    model.rotation.z += (clamp(-c.yawRate * 0.16 - (side / c.kit.speed) * 0.34, -0.62, 0.62) - model.rotation.z) * ease(9, dt);
    model.rotation.x += (clamp((ahead / c.kit.speed) * 0.09, -0.09, 0.09) - model.rotation.x) * ease(7, dt);
    const stretch = c.dash.left > 0 ? 1.25 : 1;
    const size = model.scale.x + (1.12 - model.scale.x) * ease(6, dt);
    model.scale.set(size, size, model.scale.z + (1.12 * stretch - model.scale.z) * ease(16, dt));
    return true;
  }

  private dt = 1 / 60;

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

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.dt = dt;
    const { raid } = this;
    this.steer(camera);
    this.sky.update(dt);
    this.sky.dawn.value = this.freed;
    this.lamp.intensity = 1.6 + 1.4 * this.freed;
    this.drawDial(dt);
    this.drawMoons(dt, camera);
    this.drawAttacks();
    this.drawOwn();
    this.labels.update(dt, camera, raid, this.hovered);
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

    this.dome.visible = !!raid.dome;
    if (raid.dome) {
      this.dome.position.set(raid.dome.x, GROUND, raid.dome.z);
      const size = Math.min(1, (SKILL.sanctuary.time - raid.dome.left) * 4) * Math.min(1, raid.dome.left * 3);
      this.dome.scale.setScalar(Math.max(0.01, size));
      this.dome.rotation.y += this.dt * 0.15;
    }
    this.wall.visible = !!raid.wall;
    if (raid.wall) {
      this.wall.rotation.y = raid.wall.angle;
      const up = Math.min(1, (SKILL.rampart.time - raid.wall.left) * 5) * Math.min(1, raid.wall.left * 3);
      this.wall.scale.set(raid.wall.radius / 40, Math.max(0.01, up), raid.wall.radius / 40);
    }
  }

  /** What helps to fly the own ship: its nose, the line of the Spear, and when to brace. */
  private drawOwn() {
    const { raid } = this;
    const { ship, kit, down, charge } = raid.player;
    const { x, z } = ship.position;
    const up = down === null;
    this.ownRing.visible = this.nose.visible = up;
    this.ownRing.position.set(x, GROUND, z);
    this.nose.position.set(x, GROUND, z);
    this.nose.rotation.y = ship.rotation.y;
    lightZone(this.ownRing, 0x9fe8ff, 0.05, 0.42, false);
    lightZone(this.nose, 0xd8f8ff, 0.9, 0.7, false);

    this.aim.visible = up && kit.role === 'dps' && raid.stage === 'fight';
    if (this.aim.visible) {
      const middle = polar(ship.rotation.y, 6 + SKILL.spear.reach / 2);
      this.aim.position.set(x + middle.x, GROUND, z + middle.z);
      this.aim.rotation.y = ship.rotation.y + Math.PI;
      const lined = Math.abs(wrap(bearing(ship.position, CENTRE) - ship.rotation.y)) < SKILL.spear.half + Math.atan2(10, gap(ship.position, CENTRE)) * 0.6;
      const ready = charge >= SKILL.spear.least;
      lightZone(this.aim, lined ? 0x8ff0ff : 0x6d8796, ready ? 0.12 + (charge / 100) * (lined ? 0.4 : 0.15) : 0.05, ready && lined ? 0.4 : 0.12, ready && lined);
    }

    const friend = kit.role === 'healer' ? raid.patient(raid.player) : null;
    this.friendRing.visible = up && !!friend && friend !== raid.player;
    if (friend) {
      this.friendRing.position.set(friend.ship.position.x, GROUND, friend.ship.position.z);
      lightZone(this.friendRing, 0x5ef0c0, 0.2, 0.8, false);
    }

    // Closes in on the tank and touches the ship when the Sunlance lands
    const lance = raid.casts.find((k) => k.power === 'sunlance');
    const wait = lance ? lance.total + lance.hits * RAID.sunlance.gap - lance.age : 9;
    this.braceRing.visible = up && kit.role === 'tank' && raid.focus === raid.player && wait < 1.35;
    if (this.braceRing.visible) {
      this.braceRing.position.set(x, GROUND, z);
      this.braceRing.scale.setScalar(6.5 + 17 * Math.max(0, wait));
      lightZone(this.braceRing, wait < SKILL.brace.perfect ? 0xfff0b8 : COLOUR.sunlance, 0.5, wait < SKILL.brace.perfect ? 1.4 : 0.6, false);
    }
  }

  // ---------------------------------------------------------------- Camera

  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number) {
    const { raid } = this;
    const { ship } = raid.player;
    // While the own ship is lost, the camera watches the rest of the crew
    const eye = raid.player.down === null ? ship.position : (raid.focus?.ship.position ?? ship.position);
    const out = gap(eye, CENTRE);
    const goalYaw = this.lockOn && out > 4 ? bearing(eye, CENTRE) : ship.rotation.y;
    if (raid.stage === 'won') this.yaw += dt * 0.05;
    else this.yaw += this.started ? wrap(goalYaw - this.yaw) * ease(this.lockOn ? 7 : 4, dt) : wrap(goalYaw - this.yaw);
    const yaw = this.yaw + orbit.theta;
    raid.viewYaw = yaw;

    const distance = (raid.stage === 'won' ? 80 : 50) * zoom;
    const pitch = clamp(orbit.phi + 0.08, 0.12, 1.5);
    const goal = new THREE.Vector3(eye.x - Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance + 1, eye.z - Math.cos(yaw) * Math.cos(pitch) * distance);
    if (this.started && camera.position.distanceTo(goal) < 160) camera.position.lerp(goal, ease(raid.stage === 'won' ? 2 : 11, dt));
    else camera.position.copy(goal);
    this.started = true;
    const ahead = this.lockOn ? Math.min(17, out * 0.34) : 11;
    camera.lookAt(eye.x + Math.sin(yaw) * ahead, 1.5 + this.freed * 9, eye.z + Math.cos(yaw) * ahead);
  }

  // ---------------------------------------------------------------- Shapes

  private flat(mesh: THREE.Mesh) {
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = GROUND;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }

  private circle(radius: number) {
    return this.flat(createSector(0.3, radius, 0, FULL, 0xffffff));
  }

  /** Points along +Z until it is turned around the vertical. */
  private sector(inner: number, outer: number, half: number) {
    return this.flat(createSector(inner, outer, -Math.PI / 2 - half, half * 2, 0xffffff));
  }

  private lane(width: number, length: number) {
    return this.flat(createLane(width, length, 0xffffff));
  }

  private buildDome() {
    const { radius } = SKILL.sanctuary;
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 2), veil(0x5ef0c0, 0.16));
    const ring = createSector(0.4, radius, 0, FULL, 0x5ef0c0);
    ring.rotation.x = -Math.PI / 2;
    lightZone(ring, 0x5ef0c0, 0.3, 1, false);
    this.dome.add(shell, ring);
    this.dome.visible = false;
  }

  private buildWall() {
    const { half } = SKILL.rampart;
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 11, 14, 2, true, -half, half * 2), veil(0xffc65c, 0.3));
    const ground = createSector(40, 74, -Math.PI / 2 - half, half * 2, 0xffc65c);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND;
    lightZone(ground, 0xffc65c, 0.16, 0.45, false);
    this.wall.add(shield, ground);
    this.wall.visible = false;
  }
}

/** Faceted glass that is brightest where it is seen edge on. */
function veil(tint: number, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColour: { value: new THREE.Color(tint) }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `
      varying vec3 vAt;
      void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColour;
      uniform float uStrength;
      varying vec3 vAt;
      void main() {
        if (vAt.y < ${GROUND.toFixed(2)}) discard;
        vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
        float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vAt))), 2.0);
        gl_FragColor = vec4(uColour * (uStrength * 0.35 + uStrength * 2.2 * rim), 1.0);
      }`,
  });
}
