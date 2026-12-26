import * as THREE from 'three';
import { SpaceCombatEngine } from '../../spaceCombatEngine';
import { ShipModelBuilder } from '../../shipModelBuilder';
import type { ShipEntity } from '../../../types';
import type { MapView } from '../../mapView';
import { createLane, createSector, lightZone } from '../../../fx/zones';
import { HuntingZoneController, threatColor } from '../HuntingZoneController';
import { POINTS } from '../parts';
import type { MobCast, MobState } from '../zoneShips';
import { ZoneLabels } from './ZoneLabels';
import { ZoneScenery } from './ZoneScenery';
import { zoneFog, ZoneSky } from './ZoneSky';

const PODS = 40;
/** Fires of a wake that are drawn at once. A boost of the fastest ship leaves fewer. */
const FIRES = 48;
const GOOD = 0x5ff0a8;
/** Length that a repair line is built with, it is stretched to fit. */
const LINE = 40;

/** Discs on the ground that are bright in the middle and fade out to their rim. */
function fireMesh(): THREE.InstancedMesh {
  const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const shade = new Float32Array(disc.attributes.position.count * 3).fill(0);
  shade.fill(1, 0, 3);
  disc.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const mesh = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), FIRES);
  mesh.frustumCulled = false;
  mesh.setColorAt(0, new THREE.Color());
  mesh.renderOrder = 1;
  mesh.count = 0;
  return mesh;
}

/** Draws what only the hunting zone has: its scenery, marked ground, loot, target ring and names. */
export class ZoneView implements MapView {
  private readonly group = new THREE.Group();
  private readonly sky = new ZoneSky();
  private readonly scenery: ZoneScenery;
  private readonly labels = new ZoneLabels();
  private readonly marks = new Map<string, { mesh: THREE.Mesh; cast: MobCast }>();
  private readonly pods: THREE.InstancedMesh;
  private readonly fires = fireMesh();
  private readonly ring: THREE.Mesh;
  /** Ground in front of an open side: a gap in the shields, or behind a siege ship. */
  private readonly behind: THREE.Mesh;
  private readonly lines = [0, 1].map(() => createLane(7, LINE, GOOD));
  private readonly lamp = new THREE.HemisphereLight(0x9fd6e6, 0x31506a, 1.5);
  private readonly before: { fog: THREE.Scene['fog'] };
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private yaw = 0;
  private started = false;
  hovered: string | null = null;

  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly container: HTMLElement, private readonly zone: HuntingZoneController, engine: SpaceCombatEngine) {
    this.scenery = new ZoneScenery(engine.asteroids, !!zone.trial);
    this.pods = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial(), PODS);
    this.pods.frustumCulled = false;
    this.pods.setColorAt(0, new THREE.Color());
    this.ring = createSector(4, 4.7, 0, Math.PI * 2, 0xffffff);
    this.ring.rotation.x = -Math.PI / 2;
    this.behind = createSector(6, 27, Math.PI / 4, Math.PI / 2, 0xffffff);
    this.behind.rotation.order = 'YXZ';
    this.lines.forEach((mesh) => (mesh.rotation.order = 'YXZ'));
    this.group.add(this.sky.group, this.scenery.group, this.pods, this.fires, this.ring, this.behind, this.lamp, ...this.lines);
    scene.add(this.group);
    this.before = { fog: scene.fog };
    scene.fog = zoneFog();
    container.appendChild(this.labels.canvas);
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.fog = this.before.fog;
    this.labels.canvas.remove();
    this.sky.dispose();
    this.group.traverse((child) => {
      if (child instanceof THREE.InstancedMesh) child.dispose();
      if (child instanceof THREE.Mesh || child instanceof THREE.Points || child instanceof THREE.Line) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
    this.marks.clear();
  }

  pick(x: number, y: number): string | null {
    return this.labels.pick(x, y);
  }

  /** Poses a mob's model. Returns false for ships that the usual code takes care of. */
  pose(ship: ShipEntity, model: THREE.Group): boolean {
    if (!ship.mob) return false;
    const me = this.zone.player.ship.position;
    const distance = Math.hypot(ship.position.x - me.x, ship.position.z - me.z);
    model.visible = !ship.isDestroyed && distance < 330;
    if (!model.visible) return true;
    const time = this.zone.time;
    const phase = ship.position.x === undefined ? 0 : (parseInt(ship.id.replace(/\D/g, ''), 10) % 97) * 1.7;
    const creature = ship.mob.def.creature;
    model.position.set(ship.position.x, creature ? Math.sin(time * 1.1 + phase) * 0.7 : Math.sin(time * 0.8 + phase) * 0.25, ship.position.z);
    model.rotation.y = ship.rotation.y;
    const turning = ((ship as { flightState?: { angularVelocity: number } }).flightState?.angularVelocity ?? 0);
    model.rotation.z = THREE.MathUtils.lerp(model.rotation.z, -turning * (ship.mob.def.siege ? 0.12 : 0.3), 0.1);
    model.scale.setScalar(Math.min(1, 0.05 + ship.mob.age * 1.6) * (ship.mob.loaded ? 1.18 : 1));
    if (ship.mob.def.siege) this.recoil(ship, ship.mob, model);
    if (ship.mob.def.swell) this.swell(ship.mob, model);
    else if (creature === false && ship.mob.def.mend) model.rotation.z = ship.mob.vent > 0 ? 0.45 + 0.08 * Math.sin(time * 9) : model.rotation.z;
    const sway = model.userData.sway as { value: number } | undefined;
    if (sway) sway.value = time * (ship.mob.mode === 'fight' ? 1.7 : 1) + phase;
    return true;
  }

  /** A Bell blows itself up before it bursts and trembles at the end, and hangs limp afterwards. */
  private swell({ cast, vent }: MobState, model: THREE.Group) {
    const part = cast ? 1 - cast.left / cast.total : 0;
    const shiver = cast && cast.left < 1.5 ? 0.05 * Math.sin(this.zone.time * 55) : 0;
    const limp = Math.min(1, vent / 0.8);
    model.scale.multiplyScalar(1 + 0.6 * part + shiver - 0.22 * limp);
    model.rotation.x = THREE.MathUtils.lerp(model.rotation.x, vent > 0 ? -0.9 : 0, 0.08);
    model.position.y -= 1.1 * limp;
  }

  /** The gun throws the ship back when it goes off, and shakes it just before. */
  private recoil(ship: ShipEntity, mob: MobState, model: THREE.Group) {
    const { cast, def, vent } = mob;
    const since = cast?.again ? cast.total - cast.left : vent > 0 ? def.siege!.vent - vent : 9;
    const kick = Math.max(0, 1 - since / 0.7) ** 2;
    const strain = cast && cast.left < 1 ? (1 - cast.left) * 0.07 : 0;
    const back = kick * 2.2 + Math.sin(this.zone.time * 70) * strain;
    model.position.x -= Math.sin(ship.rotation.y) * back;
    model.position.z -= Math.cos(ship.rotation.y) * back;
    model.rotation.x = -kick * 0.16;
  }

  /**
   * Shows where to be: in front of a gap in the shields of the target, where hits go into the hull and torpedoes knock out a part, or else
   * behind the siege ship that the player fights. Brighter while it cannot turn.
   */
  private drawBehind(target: ShipEntity | undefined) {
    const mob = target?.mob;
    const me = this.zone.player.ship;
    const fighting = !!mob && !target!.isDestroyed && !me.isDestroyed && mob.mode === 'fight' && mob.prey === me.id;
    const gap = fighting ? this.zone.gapOf(target!) : null;
    this.behind.visible = fighting && (!!mob.def.siege || !!gap);
    if (!this.behind.visible) return;
    const side = gap ?? 'back';
    this.behind.position.set(target!.position.x, -0.45, target!.position.z);
    this.behind.rotation.set(-Math.PI / 2, target!.rotation.y + POINTS[side] - Math.PI, 0);
    const there = this.zone.sideTo(target!) === side;
    if (gap) return lightZone(this.behind, 0xffb52e, there ? 0.12 : 0.26, there ? 0.35 : 0.5, false);
    const stuck = !!mob!.cast || mob!.vent > 0;
    // It is a signpost: once the ship is there, only its outline stays
    lightZone(this.behind, there ? 0x5ff0a8 : 0x4fc3d9, there ? 0.07 : stuck ? 0.32 : 0.14, there ? 0.22 : stuck ? 0.42 : 0.18, false);
  }

  cull(view: THREE.Frustum) {
    this.scenery.cull(view);
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    const { zone } = this;
    const me = zone.player.ship;
    this.sky.update(dt, camera.position, me.position);
    this.scenery.update(zone.time, zone.player.safe);
    this.drawMarks();
    this.drawLines();
    this.drawPods();
    this.drawFires();

    const target = zone.mobById(me.targetId) ?? zone.pilotById(me.targetId)?.ship;
    this.drawBehind(target);
    this.ring.visible = !!target && !target.isDestroyed;
    if (target) {
      const size = (ShipModelBuilder.getShieldRadius(target.shipClass.modelType) + 1.4) / 4.35;
      this.ring.position.set(target.position.x, -0.4, target.position.z);
      this.ring.scale.setScalar(size * (1 + 0.04 * Math.sin(zone.time * 5)));
      const color = target.mob ? threatColor(target.mob.level, zone.progress.level) : '#7fd4ff';
      // Bright once a shot would hit it, amber when it would do extra damage
      const aimed = zone.guns().filter((g) => g.ready && !g.held && g.mark === target);
      const open = aimed.some((g) => g.open);
      lightZone(this.ring, open ? 0xffb52e : new THREE.Color(color).getHex(), aimed.length ? 0.55 : 0.1, aimed.length ? 1.2 : 0.5, false);
    }
    this.labels.update(dt, camera, zone, this.hovered);
  }

  /** Behind the ship and a little above it. `orbit` is what the player turned the view by. */
  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number) {
    const { ship } = this.zone.player;
    const turn = Math.atan2(Math.sin(ship.rotation.y - this.yaw), Math.cos(ship.rotation.y - this.yaw));
    this.yaw += this.started ? turn * (1 - Math.exp(-2.4 * dt)) : turn;
    const yaw = this.yaw + orbit.theta;
    const distance = 50 * zoom;
    const pitch = THREE.MathUtils.clamp(orbit.phi + 0.17, 0.12, 1.5);
    const speed = Math.min(1, Math.abs(ship.speed) / 45);
    const reach = distance * (1 + 0.1 * speed);
    const goal = new THREE.Vector3(
      ship.position.x - Math.sin(yaw) * Math.cos(pitch) * reach,
      Math.sin(pitch) * reach,
      ship.position.z - Math.cos(yaw) * Math.cos(pitch) * reach
    );
    if (this.started && camera.position.distanceTo(goal) < 160) camera.position.lerp(goal, 1 - Math.exp(-9 * dt));
    else camera.position.copy(goal);
    this.started = true;
    // Looks past the ship, so that there is more to see ahead of it
    const ahead = Math.min(11, 0.2 * distance);
    camera.lookAt(ship.position.x + Math.sin(yaw) * ahead, 1, ship.position.z + Math.cos(yaw) * ahead);
  }

  private drawMarks() {
    const current = new Set<string>();
    this.zone.mobs.forEach((ship) => {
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
        if (ship.mob!.prey === this.zone.player.ship.id && !this.zone.inRing(ship) && this.zone.caughtBy(ship)) colour = GOOD;
      }
      lightZone(mark.mesh, colour, 0.35 + 0.75 * part, 0.8 + 0.5 * part, true);
    });
    [...this.marks.keys()].forEach((id) => !current.has(id) && this.drop(id));
  }

  /** Repair lines that the player can cut. Green ground is where to fly, as behind a siege ship. */
  private drawLines() {
    const me = this.zone.player.ship;
    const links = me.isDestroyed ? [] : this.zone.mobs.filter((m) => !m.isDestroyed && m.mob!.link && m.mob!.prey === me.id);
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

  /** What an Ember drive left behind: two glowing discs that flicker against each other, and go out at the end. */
  private drawFires() {
    const { modules: { fires, fit }, time } = this.zone;
    const { wide = 1, time: lasts = 1 } = fit.engine.wake ?? {};
    const count = Math.min(FIRES / 2, fires.length);
    for (let i = 0; i < count; i++) {
      const { x, z, age } = fires[fires.length - 1 - i];
      const light = Math.min(1, age * 4) * Math.min(1, (lasts - age) / 2);
      [0, 1].forEach((layer) => {
        const beat = 0.5 + 0.5 * Math.sin(time * (layer ? 7 : 4.6) + x * 0.7 + z);
        const size = wide * (layer ? 0.42 + 0.12 * beat : 0.92 + 0.08 * beat);
        this.matrix.makeScale(size, 1, size).setPosition(x, -0.5 + layer * 0.1, z);
        this.fires.setMatrixAt(i * 2 + layer, this.matrix);
        this.fires.setColorAt(i * 2 + layer, this.tint.set(layer ? '#ffb347' : '#ff5a1c').multiplyScalar(light * (layer ? 0.6 + 0.5 * beat : 0.34 + 0.12 * beat)));
      });
    }
    this.fires.count = count * 2;
    this.fires.instanceMatrix.needsUpdate = true;
    if (this.fires.instanceColor) this.fires.instanceColor.needsUpdate = true;
  }

  private drawPods() {
    const { loot, time } = this.zone;
    const count = Math.min(PODS, loot.length);
    for (let i = 0; i < count; i++) {
      const pod = loot[i];
      const size = (pod.weapon ? 1.7 : pod.gear ? 1.25 : 0.8) * Math.min(1, pod.age * 3);
      this.matrix.makeRotationY(time * 2 + i).scale(new THREE.Vector3(size, size * 1.4, size)).setPosition(pod.x, 0.4 + Math.sin(time * 3 + i) * 0.35, pod.z);
      this.pods.setMatrixAt(i, this.matrix);
      this.pods.setColorAt(i, this.tint.set(pod.gear || pod.weapon ? pod.color : '#ffd98a').multiplyScalar(1.5));
    }
    this.pods.count = count;
    this.pods.instanceMatrix.needsUpdate = true;
    if (this.pods.instanceColor) this.pods.instanceColor.needsUpdate = true;
  }
}
