/** The ship in the dock: the hull with its weapons, and where they can shoot. It only turns when somebody drags it. */
import * as THREE from 'three';
import { createSector } from '../../fx/zones';
import { A } from '../../game/auroraFleet';
import { Kit, type V } from '../../game/lowPolyKit';
import { ShipModelBuilder } from '../../game/shipModelBuilder';
import { mountWeapons } from '../../game/weaponModels';
import { arcOn, type Fitted, hullOf, toWeapon } from '../../game/zone/shipyard';
import { zoneShipFor } from '../../game/zone/zoneData';
import { classOf } from '../../game/zone/zoneShips';

/** Length of an arc here. In flight they are longer still, but then the ship would be too small to work on. */
const REACH = 12;
/** From how far away it is seen: all arcs are on the screen. */
const FAR = 48;

function dispose(object: THREE.Object3D) {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    (Array.isArray(child.material) ? child.material : [child.material]).forEach((m) => m.dispose());
  });
}

const PAD = 8.4;
/** A landing pad with lights around it. Dark, so that the ship stands out. */
function buildDock(): THREE.Group {
  const k = new Kit();
  const [plate, edge, deep] = [0x122734, 0x1a3645, 0x0b1922];
  const pad = Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * Math.PI * 2; return [Math.sin(a) * PAD, Math.cos(a) * PAD] as [number, number]; });
  k.disc([0, -2.6, 0], pad, [[0, 0.9], [-0.25, 1], [-0.7, 0.94]], (l, i) => (l === -1 ? deep : l < 0 ? deep : i % 3 ? plate : edge));
  k.lamps(pad.filter((_, i) => i % 3 === 1).map(([x, z]) => [x * 0.95, -2.68, z * 0.95] as V), 0.13, A.warm);
  return k.finish('dock');
}

/** Smaller hulls are seen from closer, with shorter arcs, so that there is room for their hardpoints. */
const sizeOf = (classId: string) => (classId === 'vector_dragoon' ? 0.72 : 1);

export class YardStage {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 120);
  private ship: THREE.Object3D | null = null;
  private readonly dock = buildDock();
  private readonly arcs = new THREE.Group();
  /** The hull, and what stands on it. */
  private classId = '';
  private built = '';
  private frame = 0;
  private readonly view = { yaw: Math.PI, pitch: 1.08, far: 1 };
  private readonly watch: ResizeObserver;
  private readonly clear: (() => void)[] = [];

  /** `place` is told where each hardpoint is on the screen, in pixels, whenever that changes, and on which side of the ship. */
  constructor(private readonly host: HTMLElement, private readonly place: (id: string, x: number, y: number, left: boolean) => void) {
    const { renderer, scene } = this;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block', cursor: 'grab', touchAction: 'none' });
    host.appendChild(renderer.domElement);
    scene.background = new THREE.Color(0x06131d);
    scene.add(new THREE.AmbientLight(0x9fb6cc, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.7);
    sun.position.set(6, 12, -4);
    const rim = new THREE.DirectionalLight(0x4fc3ff, 1.1);
    rim.position.set(-6, 2, 9);
    scene.add(sun, rim, this.dock, this.arcs);
    this.watch = new ResizeObserver(() => this.redraw());
    this.watch.observe(host);
    this.listen(renderer.domElement);
  }

  private listen(canvas: HTMLCanvasElement) {
    let from: { x: number; y: number } | null = null;
    const on = <K extends keyof HTMLElementEventMap>(type: K, act: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(type, act, { passive: false });
      this.clear.push(() => canvas.removeEventListener(type, act));
    };
    on('pointerdown', (e) => {
      from = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    on('pointermove', (e) => {
      if (!from) return;
      this.view.yaw -= (e.clientX - from.x) * 0.008;
      this.view.pitch = Math.min(1.5, Math.max(0.25, this.view.pitch + (e.clientY - from.y) * 0.006));
      from = { x: e.clientX, y: e.clientY };
      this.redraw();
    });
    const drop = () => { from = null; canvas.style.cursor = 'grab'; };
    on('pointerup', drop);
    on('pointercancel', drop);
    on('wheel', (e) => {
      e.preventDefault();
      this.view.far = Math.min(1.25, Math.max(0.35, this.view.far * (1 + Math.sign(e.deltaY) * 0.08)));
      this.redraw();
    });
  }

  show(classId: string, weapons: Fitted[], chosen: string) {
    this.classId = classId;
    const built = [classId, ...weapons.map(({ mount, weapon }) => `${mount.id}:${weapon.id}`)].join();
    if (this.built !== built) {
      if (this.ship) {
        this.scene.remove(this.ship);
        dispose(this.ship);
      }
      const setup = zoneShipFor(classId);
      const { modelType, faction } = classOf(setup);
      this.ship = ShipModelBuilder.createShipMesh(modelType, faction);
      mountWeapons(this.ship, weapons.map(({ mount, weapon }) => toWeapon(mount, weapon, setup.ranges)));
      this.ship.traverse((part) => { if (part.userData.thrust) part.userData.thrust.value = 0; }); // it is parked
      this.scene.add(this.ship);
      this.built = built;
    }
    const size = sizeOf(classId);
    this.dock.scale.set(size, 1, size);
    dispose(this.arcs);
    this.arcs.clear();
    weapons.forEach(({ mount, weapon }) => {
      const on = mount.id === chosen;
      const length = (arcOn(mount, weapon) * Math.PI) / 180;
      const round = length > 6.28; // a circle around everything else stays faint
      const arc = createSector(4.6 * size, (on ? REACH : REACH - 0.5) * size * (weapon.reach ?? 1), 1.5 * Math.PI + mount.facing - length / 2, length, new THREE.Color(weapon.color).getHex());
      const { uFill, uEdge } = (arc.material as THREE.ShaderMaterial).uniforms;
      uFill.value = on ? 0.5 : round ? 0 : 0.2;
      uEdge.value = on ? 0.9 : round ? 0.14 : 0.4;
      arc.rotation.x = -Math.PI / 2;
      arc.position.y = on ? -1.5 : -1.6;
      this.arcs.add(arc);
    });
    this.redraw();
  }

  private redraw() {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private draw() {
    const { renderer, camera, host, view, classId } = this;
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height || !classId) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const far = (view.far * FAR * sizeOf(classId)) / Math.min(1, camera.aspect * 0.92); // narrow windows see it from further away
    camera.position.set(Math.sin(view.yaw) * Math.cos(view.pitch) * far, Math.sin(view.pitch) * far, Math.cos(view.yaw) * Math.cos(view.pitch) * far);
    camera.lookAt(0, -0.6, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(this.scene, camera);
    hullOf(classId).mounts.forEach(({ id, at }) => {
      const spot = new THREE.Vector3(at[0], at[1] + 0.4, at[2]).project(camera);
      this.place(id, ((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height, spot.x < -0.02);
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.watch.disconnect();
    this.clear.forEach((undo) => undo());
    dispose(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
