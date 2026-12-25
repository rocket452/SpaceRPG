import * as THREE from 'three';
import { createLane, createSector, lightZone } from '../../../fx/zones';
import type { ShipEntity } from '../../../types';
import type { MapView } from '../../mapView';
import { SKILL } from '../crewData';
import type { RaidBattle } from '../RaidBattle';
import { bearing, clamp, gap, polar, Spot, wrap } from '../space';
import type { CrewLabels } from './CrewLabels';

/** Height of marked ground, just below the ships. */
export const GROUND = -0.6;
const FULL = Math.PI * 2;
export const colour = (css: string) => new THREE.Color(css).getHex();
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** What the view of every raid does the same way: the mouse, the camera, the crew's ships and what they put on the ground. */
export abstract class RaidStage<R extends RaidBattle<any, any> = RaidBattle<any, any>> implements MapView {
  hovered: string | null = null;
  readonly ownClicks = true;
  /** Keeps the boss in sight. Otherwise the camera stays behind the ship's nose. */
  lockOn = true;
  /** The nose follows the mouse without holding its right button. */
  alwaysSteer = false;
  /** Bearing on the screen that a gamepad's right stick points at. */
  stick: number | null = null;

  protected readonly group = new THREE.Group();
  protected abstract readonly labels: CrewLabels;
  protected dt = 1 / 60;
  /** How far the end after a victory has come, from 0 to 1. */
  protected freed = 0;

  private readonly dome = new THREE.Group();
  private readonly wall = new THREE.Group();
  private readonly aim = this.lane(1.5, SKILL.spear.reach);
  /** Around the own ship. A raid may draw a ring of its own instead. */
  protected plainRing = true;
  private readonly ownRing = this.sector(5.2, 5.6, Math.PI);
  private readonly nose = this.sector(5.9, 7.2, 0.16);
  private readonly friendRing = this.sector(6.2, 6.8, Math.PI);
  private readonly braceRing = this.sector(0.965, 1, Math.PI);

  private readonly before: { fog: THREE.Scene['fog'] };
  private readonly pointer = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  private steering = false;
  private orbiting = false;
  protected yaw = 0;
  /** Radians per second that the camera turns at most. */
  protected turnLimit = 9;
  private started = false;

  constructor(private readonly scene: THREE.Scene, private readonly container: HTMLElement, protected readonly raid: R) {
    this.buildDome();
    this.buildWall();
    this.group.add(this.dome, this.wall);
    scene.add(this.group);
    this.before = { fog: scene.fog };
    scene.fog = null;
    raid.view = this;
  }

  /** Call at the end of the constructor, when the labels are there. */
  protected ready() {
    this.container.appendChild(this.labels.canvas);
  }

  /** What the camera looks at while it is locked on. */
  protected abstract focus(): Spot;
  /** Poses the boss and small enemies. */
  protected abstract poseEnemy(ship: ShipEntity, model: THREE.Group): boolean;
  /** Everything that only this raid has. */
  protected abstract draw(dt: number, camera: THREE.PerspectiveCamera): void;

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
    const { raid, dt } = this;
    const c = raid.crew.find((f) => f.ship === ship);
    if (!c) return this.poseEnemy(ship, model);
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
    model.rotation.z += (clamp(-c.yawRate * 0.4 - (side / c.flight.top) * 0.34, -0.62, 0.62) - model.rotation.z) * ease(9, dt);
    model.rotation.x += (clamp((ahead / c.flight.top) * 0.09, -0.09, 0.09) - model.rotation.x) * ease(7, dt);
    const stretch = c.dash.left > 0 ? 1.25 : 1;
    const size = model.scale.x + (1.12 - model.scale.x) * ease(6, dt);
    model.scale.set(size, size, model.scale.z + (1.12 * stretch - model.scale.z) * ease(16, dt));
    return true;
  }

  // ---------------------------------------------------------------- Ground

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.dt = dt;
    this.steer(camera);
    this.draw(dt, camera);
    this.drawHelp();
    this.drawOwn();
    this.labels.update(dt, camera, this.raid, this.hovered);
  }

  /** The healer's dome and the tank's wall. */
  private drawHelp() {
    const { raid } = this;
    this.dome.visible = !!raid.dome;
    if (raid.dome) {
      this.dome.position.set(raid.dome.x, GROUND, raid.dome.z);
      const size = Math.min(1, (SKILL.sanctuary.time - raid.dome.left) * 4) * Math.min(1, raid.dome.left * 3);
      this.dome.scale.setScalar(Math.max(0.01, size));
      this.dome.rotation.y += this.dt * 0.15;
    }
    this.wall.visible = !!raid.wall;
    if (raid.wall) {
      this.wall.position.set(raid.wall.x, 0, raid.wall.z);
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
    this.nose.visible = up;
    this.ownRing.visible = up && this.plainRing;
    this.ownRing.position.set(x, GROUND, z);
    this.nose.position.set(x, GROUND, z);
    this.nose.rotation.y = ship.rotation.y;
    lightZone(this.ownRing, 0x9fe8ff, 0.05, 0.42, false);
    lightZone(this.nose, 0xd8f8ff, 0.9, 0.7, false);

    // The reach of the Spear stays in sight, but it only lights up when the boss can be hurt
    this.aim.visible = up && kit.role === 'dps' && raid.stage !== 'won' && raid.stage !== 'lost';
    if (this.aim.visible) {
      const useful = raid.exposed && raid.stage === 'fight';
      const middle = polar(ship.rotation.y, 6 + SKILL.spear.reach / 2);
      this.aim.position.set(x + middle.x, GROUND, z + middle.z);
      this.aim.rotation.y = ship.rotation.y + Math.PI;
      const lined = useful && raid.linedUp(ship.position, ship.rotation.y);
      const ready = useful && charge >= SKILL.spear.least;
      lightZone(this.aim, lined ? 0x8ff0ff : 0x6d8796, ready ? 0.12 + (charge / 100) * (lined ? 0.4 : 0.15) : 0.05, ready && lined ? 0.4 : 0.12, ready && lined);
    }

    const friend = kit.role === 'healer' ? raid.patient(raid.player) : null;
    this.friendRing.visible = up && !!friend && friend !== raid.player;
    if (friend) {
      this.friendRing.position.set(friend.ship.position.x, GROUND, friend.ship.position.z);
      lightZone(this.friendRing, 0x5ef0c0, 0.2, 0.8, false);
    }
  }

  /** A ring that closes in on the tank and touches the ship when a big hit lands. It turns white when it is time to brace. */
  protected drawBrace(wait: number, tint: number) {
    const { raid } = this;
    const { ship, kit, down } = raid.player;
    this.braceRing.visible = down === null && kit.role === 'tank' && raid.focus === raid.player && wait < 1.35;
    if (!this.braceRing.visible) return;
    this.braceRing.position.set(ship.position.x, GROUND, ship.position.z);
    this.braceRing.scale.setScalar(6.5 + 17 * Math.max(0, wait));
    lightZone(this.braceRing, wait < SKILL.brace.perfect ? 0xfff0b8 : tint, 0.5, wait < SKILL.brace.perfect ? 1.4 : 0.6, false);
  }

  // ---------------------------------------------------------------- Camera

  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number) {
    const { raid } = this;
    const { ship } = raid.player;
    // While the own ship is lost, the camera watches the rest of the crew
    const eye = raid.player.down === null ? ship.position : (raid.focus?.ship.position ?? ship.position);
    const target = this.focus();
    const out = gap(eye, target);
    const goalYaw = this.lockOn && out > 4 ? bearing(eye, target) : ship.rotation.y;
    if (raid.stage === 'won') this.yaw += dt * 0.05;
    else if (!this.started) this.yaw = goalYaw;
    else {
      // Never faster than this, or the view would whip around when the boss passes close by
      const most = this.turnLimit * dt;
      this.yaw += clamp(wrap(goalYaw - this.yaw) * ease(this.lockOn ? 7 : 4, dt), -most, most);
    }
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

  protected flat(mesh: THREE.Mesh) {
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = GROUND;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }

  protected circle(radius: number) {
    return this.flat(createSector(0.3, radius, 0, FULL, 0xffffff));
  }

  /** Points along +Z until it is turned around the vertical. */
  protected sector(inner: number, outer: number, half: number) {
    return this.flat(createSector(inner, outer, -Math.PI / 2 - half, half * 2, 0xffffff));
  }

  protected lane(width: number, length: number) {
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
export function veil(tint: number, strength: number): THREE.ShaderMaterial {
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
