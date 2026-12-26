import * as THREE from 'three';
import { SpaceCombatEngine } from '../../spaceCombatEngine';
import { ShipModelBuilder } from '../../shipModelBuilder';
import type { ShipEntity } from '../../../types';
import { ChaseCamera } from '../../chaseCamera';
import type { MapView } from '../../mapView';
import { JumpGates } from '../../../fx/JumpGates';
import { createSector, lightZone } from '../../../fx/zones';
import { HuntingZoneController, threatColor } from '../HuntingZoneController';
import { MobMarks, poseMob } from './mobMarks';
import { ZoneLabels } from './ZoneLabels';
import { ZoneScenery } from './ZoneScenery';
import { zoneFog, ZoneSky } from './ZoneSky';

const PODS = 40;
/** Fires of a wake that are drawn at once. A boost of the fastest ship leaves fewer. */
const FIRES = 48;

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
  private readonly marks: MobMarks;
  private readonly gates: JumpGates;
  private readonly pods: THREE.InstancedMesh;
  private readonly fires = fireMesh();
  private readonly ring: THREE.Mesh;
  private readonly lamp = new THREE.HemisphereLight(0x9fd6e6, 0x31506a, 1.5);
  private readonly before: { fog: THREE.Scene['fog'] };
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly chase = new ChaseCamera();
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
    this.marks = new MobMarks(zone);
    this.gates = new JumpGates(zone.trial ? [] : zone.pilots.map(({ ship, jump }) => ({ ship, jump, color: '#7fe6ff' })));
    this.group.add(this.sky.group, this.scenery.group, this.pods, this.fires, this.ring, this.lamp, this.marks.group, this.gates.group);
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
  }

  pick(x: number, y: number): string | null {
    return this.labels.pick(x, y);
  }

  pose(ship: ShipEntity, model: THREE.Group): boolean {
    return poseMob(ship, model, this.zone);
  }

  cull(view: THREE.Frustum) {
    this.scenery.cull(view);
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    const { zone } = this;
    const me = zone.player.ship;
    this.sky.update(dt, camera.position, me.position);
    this.scenery.update(zone.time, zone.player.safe);
    this.gates.update(dt);
    this.drawPods();
    this.drawFires();

    const target = zone.mobById(me.targetId) ?? zone.pilotById(me.targetId)?.ship;
    this.marks.update(target, target?.mob ? zone.gapOf(target) : null);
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

  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number) {
    this.chase.move(dt, camera, this.zone.player.ship, orbit, zoom);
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
      const size = (pod.weapon ? 1.7 : pod.part ? 1.4 : 0.8) * Math.min(1, pod.age * 3);
      this.matrix.makeRotationY(time * 2 + i).scale(new THREE.Vector3(size, size * 1.4, size)).setPosition(pod.x, 0.4 + Math.sin(time * 3 + i) * 0.35, pod.z);
      this.pods.setMatrixAt(i, this.matrix);
      this.pods.setColorAt(i, this.tint.set(pod.part || pod.weapon ? pod.color : '#ffd98a').multiplyScalar(1.5));
    }
    this.pods.count = count;
    this.pods.instanceMatrix.needsUpdate = true;
    if (this.pods.instanceColor) this.pods.instanceColor.needsUpdate = true;
  }
}
