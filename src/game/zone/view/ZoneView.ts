import * as THREE from 'three';
import type { SpaceCombatEngine } from '../../spaceCombatEngine';
import { ShipModelBuilder } from '../../shipModelBuilder';
import type { ShipEntity } from '../../../types';
import type { MapView } from '../../mapView';
import { createLane, createSector, lightZone } from '../../../fx/zones';
import { HuntingZoneController, threatColor } from '../HuntingZoneController';
import type { MobCast } from '../zoneShips';
import { ZoneLabels } from './ZoneLabels';
import { ZoneScenery } from './ZoneScenery';
import { zoneFog, ZoneSky } from './ZoneSky';

const PODS = 40;

/** Draws what only the hunting zone has: its scenery, marked ground, loot, target ring and names. */
export class ZoneView implements MapView {
  private readonly group = new THREE.Group();
  private readonly sky = new ZoneSky();
  private readonly scenery: ZoneScenery;
  private readonly labels = new ZoneLabels();
  private readonly marks = new Map<string, { mesh: THREE.Mesh; cast: MobCast }>();
  private readonly pods: THREE.InstancedMesh;
  private readonly ring: THREE.Mesh;
  private readonly lamp = new THREE.HemisphereLight(0x9fd6e6, 0x31506a, 1.5);
  private readonly before: { fog: THREE.Scene['fog'] };
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private yaw = 0;
  private started = false;
  hovered: string | null = null;

  private readonly pointer = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  private steering = false;

  constructor(private readonly scene: THREE.Scene, private readonly container: HTMLElement, private readonly zone: HuntingZoneController, engine: SpaceCombatEngine) {
    this.scenery = new ZoneScenery(engine.asteroids);
    this.pods = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial(), PODS);
    this.pods.frustumCulled = false;
    this.pods.setColorAt(0, new THREE.Color());
    this.ring = createSector(4, 4.7, 0, Math.PI * 2, 0xffffff);
    this.ring.rotation.x = -Math.PI / 2;
    this.group.add(this.sky.group, this.scenery.group, this.pods, this.ring, this.lamp);
    scene.add(this.group);
    this.before = { fog: scene.fog };
    scene.fog = zoneFog();
    container.appendChild(this.labels.canvas);
  }

  dispose() {
    this.zone.nose = null;
    this.scene.remove(this.group);
    this.scene.fog = this.before.fog;
    this.labels.canvas.remove();
    this.sky.dispose();
    this.group.traverse((child) => {
      if (child instanceof THREE.InstancedMesh) child.dispose();
      if (child instanceof THREE.Mesh || child instanceof THREE.Points) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
    this.marks.clear();
  }

  pick(x: number, y: number): string | null {
    return this.labels.pick(x, y);
  }

  /** The right button turns the nose to the mouse for as long as it is held. */
  press(button: number, x: number, y: number): boolean {
    this.point(x, y);
    if (button !== 2) return false;
    this.steering = true;
    return true;
  }

  release(button: number) {
    if (button === 2) this.steering = false;
  }

  point(x: number, y: number) {
    this.pointer.set((x / this.container.clientWidth) * 2 - 1, 1 - (y / this.container.clientHeight) * 2);
  }

  private steer(camera: THREE.PerspectiveCamera) {
    const { zone } = this;
    if (!this.steering) {
      zone.nose = null;
      return;
    }
    this.ray.setFromCamera(this.pointer, camera);
    const { position } = zone.player.ship;
    const { ray } = this.ray;
    // Above the horizon there is no ground to point at, but the direction is clear all the same
    const on = ray.intersectPlane(this.plane, this.hit);
    const near = on && on.distanceTo(camera.position) < 600;
    const [x, z] = near ? [on.x - position.x, on.z - position.z] : [ray.direction.x, ray.direction.z];
    if (Math.hypot(x, z) > (near ? 3 : 0)) zone.nose = Math.atan2(x, z);
  }

  clickGround(x: number, z: number) {
    this.zone.flyTo(x, z);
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
    model.rotation.z = THREE.MathUtils.lerp(model.rotation.z, -turning * (ship.mob.kind === 'hauler' ? 0.12 : 0.3), 0.1);
    model.scale.setScalar(Math.min(1, 0.05 + ship.mob.age * 1.6));
    const sway = model.userData.sway as { value: number } | undefined;
    if (sway) sway.value = time * (ship.mob.mode === 'fight' ? 1.7 : 1) + phase;
    return true;
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    const { zone } = this;
    const me = zone.player.ship;
    this.steer(camera);
    this.sky.update(dt, camera.position, me.position);
    this.scenery.update(zone.time, zone.player.safe);
    this.drawMarks();
    this.drawPods();

    const target = zone.mobById(me.targetId) ?? zone.pilotById(me.targetId)?.ship;
    this.ring.visible = !!target && !target.isDestroyed;
    if (target) {
      const size = (ShipModelBuilder.getShieldRadius(target.shipClass.modelType) + 1.4) / 4.35;
      this.ring.position.set(target.position.x, -0.4, target.position.z);
      this.ring.scale.setScalar(size * (1 + 0.04 * Math.sin(zone.time * 5)));
      const color = target.mob ? threatColor(target.mob.level, zone.progress.level) : '#7fd4ff';
      lightZone(this.ring, new THREE.Color(color).getHex(), 0.35, 1, false);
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
      lightZone(mark.mesh, new THREE.Color(cast.color).getHex(), 0.35 + 0.75 * part, 0.8 + 0.5 * part, true);
    });
    [...this.marks.keys()].forEach((id) => !current.has(id) && this.drop(id));
  }

  private drop(id: string) {
    const { mesh } = this.marks.get(id)!;
    this.group.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    this.marks.delete(id);
  }

  private drawPods() {
    const { loot, time } = this.zone;
    const count = Math.min(PODS, loot.length);
    for (let i = 0; i < count; i++) {
      const pod = loot[i];
      const size = (pod.gear ? 1.25 : 0.8) * Math.min(1, pod.age * 3);
      this.matrix.makeRotationY(time * 2 + i).scale(new THREE.Vector3(size, size * 1.4, size)).setPosition(pod.x, 0.4 + Math.sin(time * 3 + i) * 0.35, pod.z);
      this.pods.setMatrixAt(i, this.matrix);
      this.pods.setColorAt(i, this.tint.set(pod.gear ? pod.color : '#ffd98a').multiplyScalar(1.5));
    }
    this.pods.count = count;
    this.pods.instanceMatrix.needsUpdate = true;
    if (this.pods.instanceColor) this.pods.instanceColor.needsUpdate = true;
  }
}
