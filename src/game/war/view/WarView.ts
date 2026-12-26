import { KestrelView, poseKestrel } from './KestrelView';
import { Kestrel } from '../kestrel';
import { Aegis } from '../aegis';
import { AirView } from './AirView';
import { DroneView, poseBays } from './DroneView';
import * as THREE from 'three';
import { JumpGates } from '../../../fx/JumpGates';
import { createSector, lightZone } from '../../../fx/zones';
import type { ShipEntity } from '../../../types';
import { ChaseCamera } from '../../chaseCamera';
import type { MapView } from '../../mapView';
import { forHulls } from '../../gunOrder';
import { ShipModelBuilder } from '../../shipModelBuilder';
import { zoneFog, ZoneSky } from '../../zone/view/ZoneSky';
import { MobMarks, poseMob } from '../../zone/view/mobMarks';
import { WILD } from '../campData';
import { coreOf, type Craft, gap, gapTo, wrap } from '../craft';
import { HERO } from '../heroes';
import { followers, LEAD } from '../rally';
import { patientFor } from '../support';
import { missileOf } from '../missiles';
import { LOAD } from '../unitAi';
import type { WarController } from '../WarController';
import { CRAFT, type CraftKind, FLEETS, HOME, type Side } from '../warData';
import { poseColossus } from './colossusModel';
import { buildWarModel } from './warModels';
import { MissileGuide } from './MissileGuide';
import { SeamMark } from './SeamMark';
import { TrickMarks } from './TrickMarks';
import { Omen } from './Omen';
import { UltimateMarks } from './UltimateMarks';
import { WarLabels } from './WarLabels';
import { WarScenery } from './WarScenery';

const SIGHT = 340;
/** Blue and white bands, like ice. */
const ICE = { dark: '0.05, 0.10, 0.21', light: '0.30, 0.56, 0.74', pale: '0.86, 0.96, 1.0', rim: '0.42, 0.85, 1.05', rings: '0.36, 0.45, 0.60' };

/** Draws what only the war has: moons, belts and bases, stations that grow, the target ring and names. */
export class WarView implements MapView {
  hovered: string | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly spot = new THREE.Vector3();
  private readonly group = new THREE.Group();
  private readonly sky: ZoneSky;
  private readonly scenery: WarScenery;
  private readonly labels = new WarLabels();
  private readonly chase = new ChaseCamera();
  private readonly lamp = new THREE.HemisphereLight(0xb4d8ee, 0x2f4766, 1.5);
  private readonly ring = createSector(4, 4.7, 0, Math.PI * 2, 0xffffff);
  /** For a Solace: around the ship that it would repair now. */
  private readonly care = createSector(4.1, 4.7, 0, Math.PI * 2, 0xffffff);
  /** Around heroes who lead the ships near them. */
  private readonly rallies = [0, 1, 2].map(() => createSector(HERO.rally.reach - 0.8, HERO.rally.reach, 0, Math.PI * 2, 0xffffff));
  /** Ground that the wild ones marked, and where to be. */
  private readonly marks: MobMarks;
  private readonly tricks: TrickMarks;
  private readonly ultimates: UltimateMarks;
  private readonly omen: Omen;
  private readonly gates: JumpGates;
  /** Only for a Mason. */
  private readonly seam: SeamMark | null;
  private readonly kestrels: KestrelView[] = [];
  private readonly aircraft: AirView[] = [];
  private readonly drones: DroneView[] = [];
  /** Only for a ship with missiles that bend. */
  private readonly missiles?: MissileGuide;
  private readonly before: { fog: THREE.Scene['fog'] };

  constructor(private readonly scene: THREE.Scene, private readonly container: HTMLElement, private readonly war: WarController) {
    this.sky = new ZoneSky([
      ...war.moons.map(({ def }) => ({ x: def.x, z: def.z, radius: 130, color: def.color })),
      { ...HOME.tide, radius: 190, color: '#2fb7c9' }, { ...HOME.cinder, radius: 190, color: '#d2583a' },
    ], ICE);
    this.scenery = new WarScenery(war);
    this.marks = new MobMarks(war.camps);
    this.tricks = new TrickMarks(war);
    this.ultimates = new UltimateMarks(war);
    this.omen = new Omen(war);
    this.gates = new JumpGates(war.heroes.map((hero) => ({
      ship: hero.ship, jump: hero.jump, color: hero.side === 'tide' ? '#7fe6ff' : '#ff9a62', unseen: () => hero.side !== 'tide' && hero.slip > 0,
    })));
    this.group.add(this.tricks.group, this.ultimates.group, this.omen.group, this.gates.group);
    this.seam = war.player.works ? new SeamMark() : null;
    if (this.seam) this.group.add(this.seam.group);
    for (const hero of war.heroes) if (hero.tricks instanceof Kestrel) {
      const view = new KestrelView(hero);
      this.kestrels.push(view);
      this.group.add(view.group);
    }
    if (missileOf(war.player.ship)) this.group.add((this.missiles = new MissileGuide()).group);
    for (const hero of war.heroes) if (hero.air) {
      const view = new AirView(hero.air);
      this.aircraft.push(view);
      this.group.add(view.group);
    }
    for (const hero of war.heroes) if (hero.tricks instanceof Aegis) {
      const view = new DroneView(war, hero);
      this.drones.push(view);
      this.group.add(view.group);
    }
    [this.ring, this.care, ...this.rallies].forEach((mesh) => (mesh.rotation.x = -Math.PI / 2));
    this.group.add(this.sky.group, this.scenery.group, this.lamp, this.ring, this.care, ...this.rallies, this.marks.group);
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
      if (child instanceof THREE.Mesh || child instanceof THREE.Points) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
  }

  /** A name, or a station anywhere on its body. */
  pick(x: number, y: number): string | null {
    const named = this.labels.pick(x, y);
    if (named || !this.camera) return named;
    const { clientWidth, clientHeight } = this.container;
    this.ray.setFromCamera(new THREE.Vector2((x / clientWidth) * 2 - 1, 1 - (y / clientHeight) * 2), this.camera);
    let best: string | null = null;
    let nearest = SIGHT;
    this.war.all.forEach((s) => {
      if (!s.craft!.station || s.isDestroyed) return;
      const { x: atX, z: atZ } = s.position;
      const far = this.ray.ray.origin.distanceTo(this.spot.set(atX, 2, atZ));
      if (far > nearest || this.ray.ray.distanceToPoint(this.spot) > coreOf(s) * 0.85) return;
      [best, nearest] = [s.id, far];
    });
    return best;
  }
  cull(view: THREE.Frustum) {
    this.scenery.cull(view);
  }
  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number) {
    const { war } = this;
    const { ship } = war.player;
    const missile = war.watching ? missileOf(ship) : undefined;
    const target = missile && war.find(ship.targetId);
    this.chase.move(dt, camera, ship, orbit, zoom, target && target.team !== ship.team && gapTo(target, ship.position) < missile!.range + 15 ? target.position : undefined);
  }

  /** Poses the ships and stations of the fleets. Heroes are left to the usual code. */
  pose(ship: ShipEntity, model: THREE.Group): boolean {
    const { craft } = ship;
    if (!craft) {
      const hero = this.war.heroOf(ship);
      if (hero) poseKestrel(this.war, hero, model);
      if (hero) poseBays(hero, model);
      const heavy = hero && missileOf(ship) && model.getObjectByName('heavy');
      if (heavy) heavy.visible = !ship.weapons.some((w) => w.bends && forHulls(w) && w.currentCooldown > 0.4);
      return !!hero && this.tricks.fade(hero, model);
    }
    if (ship.mob) {
      poseMob(ship, model, this.war.camps);
      if (model.visible && craft.def.size === 'large') poseColossus(ship, model, this.war.time);
      return true;
    }
    model.visible = !ship.isDestroyed && gap(ship.position, this.war.player.ship.position) < SIGHT;
    if (!model.visible) return true;
    const { time } = this.war;
    const phase = (model.userData.phase ??= Math.random() * 6) as number;
    if (craft.station) {
      const grown = Math.min(1, craft.built);
      model.position.set(ship.position.x, -5 * (1 - grown), ship.position.z);
      model.scale.setScalar(0.4 + 0.6 * grown);
      model.rotation.y = ship.rotation.y + (craft.kind === 'command' ? time * 0.03 : 0);
      this.yard(craft, model);
    } else {
      const { angularVelocity = 0 } = (ship as { flightState?: { angularVelocity: number } }).flightState ?? {};
      model.position.set(ship.position.x, ship.position.y + Math.sin(time * 0.8 + phase) * 0.2, ship.position.z);
      model.rotation.y = ship.rotation.y;
      model.rotation.z = THREE.MathUtils.lerp(model.rotation.z, craft.stalled > 0 || craft.muted > 0 ? 0.3 * Math.sin(phase) : -angularVelocity * (craft.def.size === 'large' ? 0.14 : 0.3), 0.08);
      model.scale.setScalar(Math.min(1, 0.05 + craft.age * 1.2));
    }
    if (craft.kind === 'miner') {
      const cargo = (model.userData.cargo ??= model.getObjectByName('cargo')) as THREE.Object3D | undefined;
      if (cargo) {
        cargo.visible = craft.load > 0;
        cargo.scale.setScalar(0.35 + 0.65 * Math.min(1, craft.load / LOAD));
      }
    }
    if (craft.kind === 'turret') {
      const head = (model.userData.head ??= model.getObjectByName('head')) as THREE.Object3D | undefined;
      const { foe } = craft;
      const goal = foe && !foe.isDestroyed ? Math.atan2(foe.position.x - ship.position.x, foe.position.z - ship.position.z) - model.rotation.y : Math.sin(time * 0.2 + phase) * 0.8;
      if (head) head.rotation.y += wrap(goal - head.rotation.y) * 0.06;
    }
    return true;
  }

  /** A ship grows between the halls of a yard while it is being built. */
  private yard({ kind, side, making }: Craft, model: THREE.Group) {
    if (kind !== 'shipyard' && kind !== 'drydock') return;
    const shown = model.userData.making as { kind: CraftKind; ship: THREE.Group } | undefined;
    if (shown && shown.kind !== making?.kind) {
      model.remove(shown.ship);
      model.userData.making = undefined;
    }
    if (!making) return;
    const now = (model.userData.making ??= { kind: making.kind, ship: buildWarModel(CRAFT[making.kind].model, side as Side) }) as { kind: CraftKind; ship: THREE.Group };
    if (!now.ship.parent) model.add(now.ship);
    const part = 1 - making.left / making.total;
    now.ship.position.y = -1;
    now.ship.scale.set(0.3 + 0.7 * part, 0.3 + 0.7 * part, 0.15 + 0.85 * part);
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    const { war } = this;
    const me = war.player.ship;
    this.sky.update(dt, camera.position, me.position);
    this.scenery.update(war);
    this.seam?.update(war, dt);
    this.tricks.update(dt);
    this.ultimates.update(dt);
    this.omen.update(dt);
    this.gates.update(dt);
    this.camera = camera;
    this.kestrels.forEach(view => view.update());
    this.missiles?.update(war);
    this.aircraft.forEach((view) => view.update());
    this.drones.forEach((view) => view.update());

    const target = war.find(me.targetId);
    this.ring.visible = !!target;
    if (target) {
      const size = (ShipModelBuilder.getShieldRadius(target.shipClass.modelType) + 1.4) / 4.35;
      this.ring.position.set(target.position.x, -0.4, target.position.z);
      this.ring.scale.setScalar(size * (1 + 0.03 * Math.sin(war.time * 5)));
      // Bright once a shot would hit it, amber when it would go straight into the hull
      const aimed = war.guns().filter((g) => g.ready && !g.held && g.mark === target);
      const open = aimed.some((g) => g.open);
      const color = target.mob ? WILD.color : target.team === me.team ? FLEETS.tide.color : FLEETS.cinder.color;
      lightZone(this.ring, open ? 0xffb52e : new THREE.Color(color).getHex(), aimed.length ? 0.4 : 0.06, aimed.length ? 1.2 : 0.5, false);
    }
    const patient = war.player.setup.classId === 'sanctuary_support' && !me.isDestroyed ? patientFor(war, war.player) : null;
    this.care.visible = !!patient && patient !== me;
    if (patient && this.care.visible) {
      this.care.position.set(patient.position.x, -0.4, patient.position.z);
      this.care.scale.setScalar((ShipModelBuilder.getShieldRadius(patient.shipClass.modelType) + 1) / 4.35);
      const ready = war.skillWait() === 0;
      lightZone(this.care, 0x5ff0a8, ready ? 0.3 : 0.05, ready ? 1.1 : 0.4, false);
    }
    this.marks.update(target, target?.mob ? war.camps.gapOf(target) : null);
    this.rallies.forEach((mesh, i) => {
      const hero = war.heroes[i];
      // Faint while the player could lead the ships in it, bright while somebody does
      const ready = hero === war.player && !!hero.ranks.rally && !hero.works && !hero.rallyWait && !hero.docked && followers(war, hero).length >= LEAD.worth;
      mesh.visible = !!hero && (hero.rally > 0 || ready || (war.twinFangs && hero === war.player)) && !hero.ship.isDestroyed;
      if (!mesh.visible) return;
      mesh.position.set(hero.ship.position.x, -0.5, hero.ship.position.z);
      lightZone(mesh, new THREE.Color(FLEETS[hero.side].color).getHex(), hero.rally > 0 ? 0.05 : 0, hero.rally > 0 ? 0.6 * Math.min(1, hero.rally) : 0.13, false);
    });
    this.labels.update(dt, camera, war, this.hovered);
  }
}
