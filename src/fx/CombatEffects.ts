import * as THREE from 'three';
import { soundManager } from '../audio/soundManager';
import { RAID_TUNING } from '../game/BossRaidModeController';
import { GROUND_TUNING } from '../game/burningGround';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';
import { ShipModelBuilder } from '../game/shipModelBuilder';
import type { BeamEffect, EffectEvent, ModelType, Projectile, ShipEntity } from '../types';
import { WAR_ENGINES } from '../game/war/view/warModels';
import { Glows } from './Glows';
import { Particles } from './Particles';
import { Ribbons } from './Ribbons';
import { approach, between, colourOf, Vec3Like } from './shared';
import { isLong, shieldForm, Shields } from './Shields';
import { Trails } from './Trails';
import { createEmbers, createLane, createSector, zoneTime } from './zones';

const WHITE = colourOf('#ffffff');
const FIRE = colourOf('#ff7a1c');
/** Sparks of a part that was knocked out. */
const SHORT = colourOf('#ffd98a');
const EMBER = colourOf('#ffb347');
const RED = colourOf('#ff3b30');
const GOLD = new THREE.Color(1.0, 0.47, 0.02);
const VIOLET = new THREE.Color(0.40, 0.13, 1.0);
const ALLY_ENGINE = colourOf('#4fd8ff');
const JUMP_LOST = colourOf('#ff5a44');
const ENEMY_ENGINE = colourOf('#ff8242');
const SHIELD = colourOf('#38bdf8');
const REPAIR = colourOf('#34e09a');
const HULL_BITS = ['#dfe8ea', '#9db9c2', '#17b0aa', '#f7c04a', '#3b5563'].map(colourOf);
const ROCK_BITS = ['#64748b', '#475569', '#8390a3'].map(colourOf);
const BOSS_BITS = ['#3a3357', '#1f1b30', '#57506f', '#a32035'].map(colourOf);

interface Engines {
  /** Nozzle positions in the ship's own space, nose along +Z. */
  nozzles: [number, number, number][];
  width: number;
}
const ENGINES: Partial<Record<ModelType, Engines>> = {
  interceptor: { nozzles: [[2.13, 0.57, -3.95], [-2.13, 0.57, -3.95], [0, 0.02, -1.75]], width: 0.42 },
  dreadnought: { nozzles: [[3.15, -0.1, -3.4], [-3.15, -0.1, -3.4], [0, 0.02, -4.5]], width: 0.62 },
  support: { nozzles: [[2.15, 0.5, -4.3], [-2.15, 0.5, -4.3]], width: 0.52 },
  magpie: { nozzles: [[1.12, -0.12, -4.2], [-1.12, -0.12, -4.2]], width: 0.58 },
  harrow: { nozzles: [[0.82, 0.43, -5.6], [-0.82, 0.43, -5.6], [0, 0, -4.55]], width: 0.5 },
  rampart: { nozzles: [[2.53, 0.57, -4.6], [-2.53, 0.57, -4.6], [2.53, -0.5, -4.25], [-2.53, -0.5, -4.25]], width: 0.55 },
  kestrel: { nozzles: [[1.68, 0, -4.45], [-1.68, 0, -4.45]], width: 0.56 },
  corona: { nozzles: [[0, 0.02, -2.76], [1.77, 0.05, -1.9], [-1.77, 0.05, -1.9]], width: 0.34 },
  skipjack: { nozzles: [[0, 0, -2.62]], width: 0.66 },
  halberd: { nozzles: [[2.6, -0.25, -4.6], [-2.6, -0.25, -4.6]], width: 0.52 },
  aegis: { nozzles: [[3.55, -0.2, -4.05], [-3.55, -0.2, -4.05], [0, -0.1, -4.2]], width: 0.5 },
  osprey: { nozzles: [[2.25, -0.3, -4.6], [-2.25, -0.3, -4.6]], width: 0.56 },
  mason: { nozzles: [[2.4, -0.45, -4.3], [-2.4, -0.45, -4.3]], width: 0.55 },
  raid_bulwark: { nozzles: [[3.2, 0.1, -5.1], [-3.2, 0.1, -5.1]], width: 0.6 },
  raid_vesper: { nozzles: [[0.85, 0.06, -5.2], [-0.85, 0.06, -5.2]], width: 0.42 },
  raid_javelin: { nozzles: [[1.47, -0.12, -4.1], [-1.47, -0.12, -4.1], [0, 0.02, -3.4]], width: 0.42 },
  micro_recon: { nozzles: [[0, 0, -1.2]], width: 0.3 },
  mob_skiff: { nozzles: [[0.02, 0.05, -1.9], [-0.8, 0, -1.55]], width: 0.34 },
  mob_leader: { nozzles: [[0, 0.08, -3.1], [0.75, 0.02, -2.9], [-0.75, 0.02, -2.9]], width: 0.36 },
  mob_hauler: { nozzles: [[0.75, 0, -3.6], [-0.75, 0, -3.6]], width: 0.5 },
  ...WAR_ENGINES,
};
/** Where the big gun of a siege ship ends. */
const MUZZLES: Partial<Record<ModelType, [number, number, number]>> = { mob_hauler: [0, 1.55, 5] };
const NO_ENGINES: ModelType[] = ['station', 'shield_generator', 'boss_leviathan', 'mob_ray', 'mob_mender', 'mob_jelly', 'mob_colossus', 'raid_mote', 'boss_caldrith', 'raid_echo', 'boss_ondrith',
  'war_command', 'war_refinery', 'war_shipyard', 'war_drydock', 'war_lab', 'war_turret'];

/** Below this speed, in m/s, a ship counts as stopped and its engines are dark. */
const STOPPED = 0.5;
/** Seconds that the boss breaks up before it blows apart. */
const BOSS_BREAKUP = 2.4;

interface Flash {
  at: Vec3Like;
  radius: number;
  colour: THREE.Color;
  strength: number;
  born: number;
  life: number;
  turn: number;
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const isAlpha = (ship: ShipEntity) => (ship.team || (ship.isPlayer ? 'alpha' : 'beta')) === 'alpha';

/** Turns what happens in the engine into light, sparks and fire. It only reads the engine. */
export class CombatEffects {
  private readonly time = { value: 0 };
  private readonly ribbons = new Ribbons(this.time);
  private readonly glows = new Glows(this.time);
  private readonly particles = new Particles(this.time);
  readonly shields = new Shields(this.time);
  private readonly trails = new Trails();
  private readonly lights: { light: THREE.PointLight; fade: number }[];
  private readonly objects: THREE.Object3D[];

  private flashes: Flash[] = [];
  private readonly knownShots = new Set<string>();
  private readonly knownBeams = new Set<string>();
  private readonly breakups = new Map<string, { until: number; next: number; ship: ShipEntity }>();
  private readonly seeds = new Map<string, number>();
  private readonly throttle = new Map<string, number>();
  private shake = 0;
  private readonly shakeOffset = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly spot2 = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(private readonly scene: THREE.Scene) {
    // A fixed number of lights: adding one later would make every hull shader compile again
    this.lights = [0, 1, 2].map(() => ({ light: new THREE.PointLight(0xffffff, 0, 140, 1.6), fade: 8 }));
    // Never drawn. They keep the shaders for marked ground loaded, which come and go during a battle.
    const spare = [createLane(1, 1, 0), createSector(0.5, 1, 0, 1, 0), createEmbers(1, 1, 0, 0)];
    spare.forEach((mesh) => (mesh.visible = false));
    this.objects = [
      ...spare,
      ...this.particles.meshes,
      this.ribbons.pool.mesh,
      this.glows.pool.mesh,
      this.shields.pool.mesh,
      this.trails.mesh,
      ...this.lights.map((l) => l.light),
    ];
    this.objects.forEach((object) => scene.add(object));
  }

  /** Forgets everything on screen. For a new battle. */
  reset() {
    this.particles.clear();
    this.shields.clear();
    this.trails.clear();
    this.flashes = [];
    this.knownShots.clear();
    this.knownBeams.clear();
    this.breakups.clear();
    this.throttle.clear();
    this.shake = 0;
    this.lights.forEach((l) => (l.light.intensity = 0));
  }

  dispose() {
    this.objects.forEach((object) => this.scene.remove(object));
    this.particles.dispose();
    this.ribbons.pool.dispose();
    this.glows.pool.dispose();
    this.shields.pool.dispose();
    this.trails.dispose();
  }

  /** A destroyed ship whose hull should still be drawn because it is breaking up. */
  isBreakingUp(shipId: string): boolean {
    return this.breakups.has(shipId);
  }

  /** Call after the ship models have moved. `models` holds them by ship id. */
  update(delta: number, engine: SpaceCombatEngine, models: Map<string, THREE.Group>) {
    const dt = Math.min(delta, 0.1);
    this.time.value += dt;
    zoneTime.value = this.time.value;
    this.ribbons.pool.begin();
    this.glows.pool.begin();
    this.lights.forEach((l) => (l.light.intensity -= l.light.intensity * approach(l.fade, dt)));

    const ships = [engine.player, ...engine.enemies];
    engine.effectEvents.splice(0).forEach((event) => this.play(event, ships, engine));
    this.drawEngines(dt, ships, models);
    this.drawMobs(dt, ships, models);
    this.drawDamage(dt, ships, models, engine);
    this.drawBeams(dt, engine, ships);
    this.drawProjectiles(dt, engine);
    this.drawPlasmaCharges(dt, ships);
    this.drawBossCharge(dt, engine);
    this.drawBurningGround(dt, engine, ships);
    this.drawMines(engine);
    this.drawBreakups();
    this.shields.chosen = engine.player.targetId;
    this.shields.update(
      dt,
      ships,
      engine.shieldImpacts,
      (ship, side) => this.shatter(ship, side),
      (ship, side) => this.shieldBack(ship, side)
    );
    this.drawFlashes();

    this.trails.update(dt);
    this.particles.flush();
    this.ribbons.pool.end();
    this.glows.pool.end();
    this.shake -= this.shake * approach(5.5, dt);
  }

  /** Moves the camera for a shaking frame. Undo it with `steady` once the frame is drawn. */
  shakeCamera(camera: THREE.Camera) {
    const t = this.time.value * 34;
    this.shakeOffset
      .set(Math.sin(t * 1.3) + Math.sin(t * 2.9), Math.sin(t * 1.7 + 2) + Math.sin(t * 3.3), Math.sin(t * 1.1 + 4))
      .multiplyScalar(Math.min(this.shake, 1.6) * 0.3);
    camera.position.add(this.shakeOffset);
  }

  steady(camera: THREE.Camera) {
    camera.position.sub(this.shakeOffset);
  }

  // ---------------------------------------------------------------- Building blocks

  private seedOf(id: string): number {
    let seed = this.seeds.get(id);
    if (seed === undefined) {
      if (this.seeds.size > 400) this.seeds.clear();
      seed = Math.random();
      this.seeds.set(id, seed);
    }
    return seed;
  }

  /** How many things to emit this frame at a steady rate per second. */
  private due(rate: number, dt: number): number {
    const exact = rate * dt;
    return Math.floor(exact) + (Math.random() < exact % 1 ? 1 : 0);
  }

  private flash(at: Vec3Like, radius: number, colour: THREE.Color, strength: number, life: number) {
    this.flashes.push({ at: { ...at }, radius, colour, strength, born: this.time.value, life, turn: Math.random() * 3 });
  }

  /** Lights up nearby hulls. The dimmest of the shared lights is used. */
  private illuminate(at: Vec3Like, colour: THREE.Color, intensity: number, fade: number) {
    const slot = this.lights.reduce((a, b) => (a.light.intensity <= b.light.intensity ? a : b));
    if (slot.light.intensity > intensity) return;
    slot.light.position.set(at.x, at.y + 3, at.z);
    slot.light.color.copy(colour);
    slot.light.intensity = intensity;
    slot.fade = fade;
  }

  private addShake(amount: number, at: Vec3Like, viewer: Vec3Like) {
    const distance = Math.hypot(at.x - viewer.x, at.z - viewer.z);
    this.shake = Math.max(this.shake, amount * Math.max(0, 1 - distance / 170));
  }

  /** Sparks in a cone around `out`, or in all directions without it. */
  private spray(at: Vec3Like, out: Vec3Like | null, colour: THREE.Color, count: number, speed: number, size: number, life: number) {
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const up = between(-1, 1);
      const flat = Math.sqrt(1 - up * up);
      const push = out ? 0.75 : 0;
      const v = speed * between(0.3, 1);
      this.particles.speck(
        'spark',
        at,
        (Math.cos(turn) * flat + (out ? out.x * push : 0)) * v,
        (up * 0.8 + (out ? out.y * push : 0)) * v,
        (Math.sin(turn) * flat + (out ? out.z * push : 0)) * v,
        colour,
        size * between(0.6, 1.3),
        life * between(0.5, 1.2),
        between(1.6, 3.2)
      );
    }
  }

  // ---------------------------------------------------------------- One-off events

  private play(event: EffectEvent, ships: ShipEntity[], engine: SpaceCombatEngine) {
    switch (event.kind) {
      case 'sparks':
        this.impact(event.position, colourOf(event.color), event.count, event.surface, ships);
        break;
      case 'mend':
        this.mend(event.position, colourOf(event.color));
        break;
      case 'explosion': {
        const ship = ships.find((s) => s.id === event.shipId);
        if (ship?.raidRole === 'boss') {
          this.breakups.set(ship.id, { until: this.time.value + BOSS_BREAKUP, next: 0, ship });
          this.addShake(0.8, event.position, engine.player.position);
          break;
        }
        const bits = event.rock ? ROCK_BITS : HULL_BITS;
        this.explode(event.position, event.size, event.rock ? EMBER : FIRE, bits, engine.player.position);
        break;
      }
      case 'mine':
        this.mineBlast(event.position, event.radius, engine.player.position);
        break;
      case 'burst':
        this.burst(ships.find((s) => s.id === event.shipId));
        break;
      case 'jumpCharge': {
        const ship = ships.find((s) => s.id === event.shipId);
        if (ship) this.gather(ship.position, 9 + 5 * event.share, ALLY_ENGINE, Math.round(5 + 13 * event.share), 0.09 + 0.05 * event.share);
        break;
      }
      case 'jumpBroken': {
        const ship = ships.find((s) => s.id === event.shipId);
        if (!ship) break;
        const { x, y, z } = ship.position;
        const way = { x: Math.sin(ship.rotation.y), y: 0.3, z: Math.cos(ship.rotation.y) };
        const at = { x: x + way.x * 16, y: y + 1, z: z + way.z * 16 };
        this.flash(at, 7, JUMP_LOST, 0.9, 0.3);
        this.spray(at, way, JUMP_LOST, 30, 20, 0.12, 0.7);
        break;
      }
      case 'healWave':
        this.particles.ring(event.position, 0, 1, 0, REPAIR, 3, event.radius, 3.5, 1.5, 0.8, true);
        this.particles.ring(event.position, 0, 1, 0, SHIELD, 2, event.radius * 0.7, 2.5, 1.2, 0.6, true, 0.15);
        this.flash(event.position, 10, REPAIR, 0.8, 0.5);
        this.illuminate(event.position, REPAIR, 400, 3);
        break;
      case 'bloom':
        this.bloom(event.position, colourOf(event.color), event.size);
        break;
      case 'strike':
        this.strike(event, engine.player.position);
        break;
      case 'warpIn': {
        const colour = colourOf(event.color);
        this.particles.ring(event.position, 0, 1, 0, colour, 6, 0.5, 0.5, 0.6, 0.9);
        this.flash(event.position, 6, colour, 0.8, 0.45);
        this.gather(event.position, 7, colour, 16, 0.1);
        break;
      }
      case 'levelUp':
        this.levelUp(ships.find((s) => s.id === event.shipId));
        break;
    }
  }

  /** Something soft comes apart: light and drifting motes, no wreckage. */
  private bloom(at: Vec3Like, colour: THREE.Color, size: number) {
    this.flash(at, size * 1.9, colour, 1.1, 0.35);
    this.particles.ring(at, between(-0.3, 0.3), 1, between(-0.3, 0.3), colour, size * 0.3, size * 2.4, size * 0.2, 0.7, 0.8);
    this.spray(at, null, colour, Math.round(12 + size * 3), size * 4, 0.1, 0.7);
    for (let i = 0; i < 16 + size * 4; i++) {
      const turn = Math.random() * Math.PI * 2;
      const v = size * between(0.3, 1.5);
      this.particles.speck('ember', at, Math.cos(turn) * v, between(-0.5, 1.2) * v * 0.6, Math.sin(turn) * v, colour, between(0.25, 0.65), between(0.9, 2.2), 1.2);
    }
  }

  /** An announced attack lands on the ground that was marked for it. */
  private strike(event: Extract<EffectEvent, { kind: 'strike' }>, viewer: Vec3Like) {
    const colour = colourOf(event.color);
    const { x, z } = event.position;
    if (event.shape === 'circle') {
      const at = { x, y: 0, z };
      this.flash(at, event.length * 0.9, colour, 1.3, 0.3);
      this.particles.ring(at, 0, 1, 0, colour, 2, event.length, event.length * 0.14, 0.5, 1.2);
      this.particles.ring(at, 0, 1, 0, EMBER, 1, event.length * 0.95, event.length * 0.07, 0.7, 0.8, false, 0.07);
      this.spray(at, null, colour, 46, event.length * 2.4, 0.13, 0.55);
      this.illuminate(at, colour, 900, 4);
      this.addShake(0.35, at, viewer);
      return;
    }
    const steps = Math.round(event.length / 7);
    for (let i = 0; i < steps; i++) {
      const far = ((i + 0.6) / steps) * event.length;
      const aside = between(-0.32, 0.32) * event.width;
      const at = {
        x: x + Math.sin(event.angle) * far + Math.cos(event.angle) * aside, y: between(-0.5, 0.8),
        z: z + Math.cos(event.angle) * far - Math.sin(event.angle) * aside,
      };
      const size = between(2.2, 3.6);
      this.flash(at, size * 2.6, colour, 1.3, 0.2 + i * 0.03);
      for (let n = 0; n < 4; n++) {
        this.particles.fire(at, between(-4, 4), between(0, 5), between(-4, 4), FIRE, size * between(0.4, 0.8), between(0.6, 1.3), 0.6, i * 0.035 + n * 0.03);
      }
      this.spray(at, { x: Math.sin(event.angle), y: 0.5, z: Math.cos(event.angle) }, EMBER, 9, 24, 0.12, 0.6);
    }
    const middle = { x: x + (Math.sin(event.angle) * event.length) / 2, y: 0, z: z + (Math.cos(event.angle) * event.length) / 2 };
    this.illuminate(middle, FIRE, 1100, 4);
    this.addShake(0.45, middle, viewer);
  }

  private levelUp(ship?: ShipEntity) {
    if (!ship) return;
    const at = ship.position;
    const gold = colourOf('#ffd76a');
    this.flash(at, 13, gold, 1.2, 0.7);
    this.illuminate(at, gold, 900, 2.2);
    for (let i = 0; i < 3; i++) this.particles.ring(at, 0, 1, 0, gold, 1.5, 16 + i * 7, 1.6 - i * 0.3, 1.1, 1.1 - i * 0.2, false, i * 0.16);
    for (let i = 0; i < 60; i++) {
      const turn = (i / 60) * Math.PI * 2 * 3;
      const r = 4 + (i % 7) * 0.45;
      this.particles.speck('ember', { x: at.x + Math.cos(turn) * r, y: at.y - 1, z: at.z + Math.sin(turn) * r },
        -Math.sin(turn) * 5, between(5, 12), Math.cos(turn) * 5, gold, between(0.2, 0.5), between(1, 1.9), 0.8, 1, (i / 60) * 0.5);
    }
  }

  private impact(at: Vec3Like, colour: THREE.Color, count: number, surface: 'energy' | 'hull' | 'rock', ships: ShipEntity[]) {
    // Sparks fly away from the ship that was hit
    let out: Vec3Like | null = null;
    let nearest = 26;
    ships.forEach((ship) => {
      const dx = at.x - ship.position.x;
      const dz = at.z - ship.position.z;
      const distance = Math.hypot(dx, dz);
      if (!ship.isDestroyed && distance > 0.5 && distance < nearest) {
        nearest = distance;
        out = { x: dx / distance, y: 0.15, z: dz / distance };
      }
    });

    const size = Math.sqrt(count);
    this.spray(at, out, colour, Math.round(count * 1.3), 9 + size * 5, 0.085, 0.55);
    this.flash(at, 0.8 + size * 0.6, colour, 0.8, 0.15 + size * 0.02);
    if (count >= 14) this.illuminate(at, colour, count * 7, 9);
    if (surface === 'energy') return;

    // Solid matter: fire and pieces
    const bits = surface === 'rock' ? ROCK_BITS : HULL_BITS;
    for (let i = 0; i < Math.ceil(count / 6); i++) {
      const v = between(3, 12);
      const side = between(-1.2, 1.2);
      const dir = out ?? { x: between(-1, 1), y: 0.2, z: between(-1, 1) };
      this.particles.chunk(at, (dir.x + dir.z * side) * v, between(-3, 6), (dir.z - dir.x * side) * v, pick(bits), between(0.14, 0.4), between(0.7, 1.6));
    }
    for (let i = 0; i < Math.ceil(count / 9); i++) {
      this.particles.fire(at, between(-4, 4), between(0, 4), between(-4, 4), FIRE, between(0.7, 1.5), between(0.4, 0.8), 0.55, i * 0.04);
    }
  }

  private mend(at: Vec3Like, colour: THREE.Color) {
    for (let i = 0; i < 14; i++) {
      const turn = Math.random() * Math.PI * 2;
      const r = between(1, 5);
      this.particles.speck(
        'cross',
        { x: at.x + Math.cos(turn) * r, y: at.y + between(-1, 1.5), z: at.z + Math.sin(turn) * r },
        0, between(3, 7), 0, colour, between(0.22, 0.5), between(0.8, 1.5), 1, 0.9, Math.random() * 0.4
      );
    }
    this.particles.ring(at, 0, 1, 0, colour, 7, 2, 0.9, 0.6, 0.7);
  }

  private explode(at: Vec3Like, size: number, colour: THREE.Color, bits: THREE.Color[], viewer: Vec3Like) {
    const big = Math.min(size / 7, 3.2);
    this.flash(at, size * 2.6, EMBER, 1.5, 0.26);
    this.flash(at, size * 1.3, WHITE, 1.3, 0.14);
    this.illuminate(at, EMBER, 1300 * big, 3.6);
    this.addShake(0.55 * big, at, viewer);
    this.particles.ring(at, between(-0.2, 0.2), 1, between(-0.2, 0.2), EMBER, size * 0.4, size * 5.2, size * 0.36, 0.95, 0.8);
    this.particles.ring(at, between(-1, 1), 0.4, between(-1, 1), colour, size * 0.3, size * 3, size * 0.22, 0.6, 0.45, false, 0.06);

    // The fireball: a cluster that goes off in quick succession and cools to smoke
    const balls = Math.round(14 + big * 6);
    for (let i = 0; i < balls; i++) {
      const turn = Math.random() * Math.PI * 2;
      const r = size * between(0.2, 0.95) * (i === 0 ? 0 : 1);
      const spot = { x: at.x + Math.cos(turn) * r, y: at.y + between(-0.6, 0.8) * r, z: at.z + Math.sin(turn) * r };
      const v = size * between(0.2, 1.3);
      this.particles.fire(spot, Math.cos(turn) * v, between(-0.3, 0.6) * v, Math.sin(turn) * v, colour,
        size * (i < 4 ? between(0.45, 0.62) : between(0.18, 0.46)), between(0.9, 2.3), between(0.4, 0.62), i === 0 ? 0 : between(0, 0.3));
    }
    for (let i = 0; i < 10 + big * 9; i++) {
      const turn = Math.random() * Math.PI * 2;
      const v = size * between(0.7, 2.8);
      this.particles.chunk(at, Math.cos(turn) * v, between(-0.5, 0.6) * v, Math.sin(turn) * v, pick(bits), size * between(0.05, 0.15), between(1.6, 3.4));
    }
    this.spray(at, null, EMBER, Math.round(38 + big * 22), size * 9, 0.13, 1);
    for (let i = 0; i < 16 + big * 10; i++) {
      const v = size * between(0.4, 2);
      const turn = Math.random() * Math.PI * 2;
      this.particles.speck('ember', at, Math.cos(turn) * v, between(-0.6, 0.8) * v, Math.sin(turn) * v, Math.random() < 0.6 ? EMBER : FIRE,
        between(0.25, 0.6), between(1.4, 3.2), 1.1, 1, Math.random() * 0.2);
    }
  }

  private mineBlast(at: Vec3Like, radius: number, viewer: Vec3Like) {
    const blue = colourOf('#00d5ff');
    this.explode(at, Math.max(3, radius * 0.2), blue, BOSS_BITS, viewer);
    this.particles.ring(at, 0, 1, 0, blue, 1, radius, radius * 0.08, 0.75, 1.1);
    this.particles.ring(at, 0, 1, 0, SHIELD, 1, radius * 0.97, radius * 0.05, 1.1, 0.9, true, 0.08);
    for (let i = 0; i < 6; i++) {
      const turn = (i / 6) * Math.PI * 2 + Math.random();
      this.spray({ x: at.x + Math.cos(turn) * radius * 0.4, y: at.y, z: at.z + Math.sin(turn) * radius * 0.4 },
        { x: Math.cos(turn), y: 0, z: Math.sin(turn) }, blue, 8, radius, 0.12, 0.6);
    }
  }

  /** Vector Burst: the ship kicks off a ring of light. */
  private burst(ship?: ShipEntity) {
    if (!ship) return;
    const heading = ship.rotation.y;
    const back = { x: -Math.sin(heading), y: 0, z: -Math.cos(heading) };
    const at = { x: ship.position.x + back.x * 3, y: ship.position.y, z: ship.position.z + back.z * 3 };
    this.particles.ring(at, back.x, 0, back.z, ALLY_ENGINE, 1, 9, 0.9, 0.55, 1.4);
    this.particles.ring(at, back.x, 0, back.z, WHITE, 0.5, 5, 0.6, 0.4, 0.9, false, 0.07);
    this.flash(at, 6.5, ALLY_ENGINE, 1.1, 0.26);
    this.illuminate(at, ALLY_ENGINE, 500, 6);
    this.spray(at, back, ALLY_ENGINE, 34, 34, 0.1, 0.6);
    this.throttle.set(ship.id, 2.6);
  }

  // ---------------------------------------------------------------- Shields

  /** A spot on the bubble around a ship: turned from its nose, and tilted upwards. */
  private onShield(ship: ShipEntity, turned: number, tilt: number) {
    const [wide, high, long] = shieldForm(ship);
    const radius = ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
    const [x, y, z] = [Math.sin(turned) * Math.cos(tilt) * wide * radius, Math.sin(tilt) * high * radius, Math.cos(turned) * Math.cos(tilt) * long * radius];
    const [sin, cos] = [Math.sin(ship.rotation.y), Math.cos(ship.rotation.y)];
    return { x: ship.position.x + x * cos + z * sin, y: ship.position.y + y, z: ship.position.z + z * cos - x * sin };
  }

  private shatter(ship: ShipEntity, side: number) {
    if (this.breakups.has(ship.id)) return;
    // Pieces of a giant's shield do not have to be giant
    const size = isLong(ship) ? 15 : ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
    const tint = ship.twoTone ? (side % 2 ? VIOLET : GOLD) : RED;
    const middle = (side * Math.PI) / 2;
    const count = Math.round(20 + size * 1.6);
    for (let i = 0; i < count; i++) {
      const [turned, tilt] = [middle + between(-0.75, 0.75), between(-0.7, 0.8)];
      const way = turned + ship.rotation.y;
      const v = between(4, 13) + size * 0.3;
      this.particles.speck(
        'plate', this.onShield(ship, turned, tilt),
        Math.sin(way) * Math.cos(tilt) * v, Math.sin(tilt) * 0.62 * v + between(-2, 2), Math.cos(way) * Math.cos(tilt) * v,
        ship.twoTone || Math.random() < 0.7 ? tint : SHIELD, size * between(0.045, 0.1), between(0.7, 1.6), 1.7
      );
    }
    const at = this.onShield(ship, middle, 0);
    const way = middle + ship.rotation.y;
    this.flash(at, size * 0.8, tint, 0.9, 0.3);
    this.particles.ring(at, Math.sin(way), 0, Math.cos(way), tint, size * 0.3, size * 1.15, size * 0.07, 0.5, 0.6);
    this.illuminate(at, tint, size * 24, 5);
  }

  private shieldBack(ship: ShipEntity, side: number) {
    const size = isLong(ship) ? 15 : ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
    this.flash(this.onShield(ship, (side * Math.PI) / 2, 0), size * 0.8, ship.twoTone ? (side % 2 ? VIOLET : GOLD) : SHIELD, 0.8, 0.5);
  }

  // ---------------------------------------------------------------- Weapons

  private drawBeams(dt: number, engine: SpaceCombatEngine, ships: ShipEntity[]) {
    const current = new Set<string>();
    engine.beamEffects.forEach((beam) => {
      current.add(beam.id);
      const isNew = !this.knownBeams.has(beam.id);
      this.knownBeams.add(beam.id);
      this.drawBeam(dt, beam, isNew, ships, engine);
    });
    this.knownBeams.forEach((id) => {
      if (!current.has(id)) this.knownBeams.delete(id);
    });
  }

  private drawBeam(dt: number, beam: BeamEffect, isNew: boolean, ships: ShipEntity[], engine: SpaceCombatEngine) {
    const style = beam.style ?? 'phaser';
    const from = this.spot.set(beam.sourcePos.x, beam.sourcePos.y + 0.2, beam.sourcePos.z);
    const to = this.spot2.set(beam.targetPos.x, beam.targetPos.y + 0.2, beam.targetPos.z);
    const colour = colourOf(beam.color);
    const seed = this.seedOf(beam.id);
    const age = beam.maxDuration - beam.duration;
    const huge = style === 'obliteration';
    const friendly = style === 'repair' || style === 'shield';
    const size = beam.thickness || 1;

    const reach = Math.min(1, (age + 0.02) / (huge ? 0.12 : 0.09));
    const closing = Math.min(1, beam.duration / (huge ? 0.35 : 0.28));
    const kick = 1 + 0.7 * Math.exp(-age * 9);                    // strongest as it strikes
    const steadying = 0.92 + 0.08 * Math.sin(this.time.value * 47 + seed * 9);
    const strength = closing * (friendly ? 0.85 : kick * steadying);
    const width = (huge ? 1.35 : friendly ? 0.75 : 0.62 + 0.22 / size) * size * (0.35 + 0.65 * closing) * (friendly ? 1 : 0.85 + 0.15 * kick);
    this.ribbons.add(style, from, to, width, colour, strength, seed, reach);

    // Muzzle
    const spin = this.time.value * 2 + seed * 6;
    this.glows.add('flare', from, (huge ? 3.4 : 1.6) * Math.sqrt(size) * (0.8 + 0.5 * (kick - 1)), colour, strength * 0.7, spin, seed);
    if (isNew) {
      if (!friendly) this.particles.ring(from, to.x - from.x, 0, to.z - from.z, colour, 0.3, 1.6 * size, 0.35 * size, 0.25, 0.9);
      this.illuminate(from, colour, huge ? 1500 : friendly ? 50 : 80 * size, huge ? 1.6 : 4);
    }
    if (reach < 1) return;

    // Where it lands
    const flicker = 0.75 + 0.5 * Math.random();
    this.glows.add('flare', to, (huge ? 3.2 : 1.9) * Math.sqrt(size) * flicker, colour, strength * 0.85, -spin, seed);
    if (friendly) {
      for (let i = this.due(26, dt); i > 0; i--) {
        const turn = Math.random() * Math.PI * 2;
        const r = between(1.5, 5.5);
        this.particles.speck('cross', { x: to.x + Math.cos(turn) * r, y: to.y + between(-1, 1), z: to.z + Math.sin(turn) * r },
          0, between(2, 5), 0, colour, between(0.16, 0.36), between(0.6, 1.2), 1, 0.8);
      }
      return;
    }
    this.glows.add('soft', to, (huge ? 5 : 2.4) * Math.sqrt(size), colour, strength * 0.45, 0, seed);
    const back = { x: from.x - to.x, y: 0, z: from.z - to.z };
    const length = Math.hypot(back.x, back.z) || 1;
    back.x /= length;
    back.z /= length;
    this.spray(to, back, colour, this.due(huge ? 190 : 34 * size, dt), huge ? 46 : 20, huge ? 0.16 : 0.08, huge ? 0.7 : 0.45);

    const target = ships.find((s) => s.id === beam.targetId);
    if (!huge) {
      // An unshielded hull burns where the beam cuts it
      const burns = target && !engine.shieldImpacts.some((impact) => impact.beamId === beam.id);
      if (burns) {
        for (let i = this.due(9, dt); i > 0; i--) {
          this.particles.fire(to, back.x * 4 + between(-2, 2), between(1, 4), back.z * 4 + between(-2, 2), FIRE, between(0.4, 0.9), between(0.4, 0.8), 0.6);
        }
      }
      return;
    }
    this.addShake(1.1 * closing, to, engine.player.position);
    this.illuminate(to, colour, 700 * closing, 5);
    // The blast splits around whatever stopped it
    for (let i = this.due(9, dt); i > 0; i--) {
      this.particles.ring(to, back.x, between(-0.2, 0.2), back.z, colour, 2, between(9, 15), 1.3, 0.45, 0.9);
    }
    for (let i = 0; i < 4; i++) {
      const turn = seed * 9 + i * 1.57 + Math.floor(this.time.value * 18) * 2.4;
      const r = 8 + 4 * Math.sin(turn * 3);
      const end = {
        x: to.x - back.x * r * 0.7 + back.z * Math.cos(turn) * r,
        y: to.y + Math.sin(turn) * r * 0.6,
        z: to.z - back.z * r * 0.7 - back.x * Math.cos(turn) * r,
      };
      this.ribbons.add('arc', to, end, 1.5, colour, closing * 1.2, seed + i);
    }
  }

  private drawProjectiles(dt: number, engine: SpaceCombatEngine) {
    const current = new Set<string>();
    engine.projectiles.forEach((shot) => {
      const waiting = !shot.hasLaunched && (shot.launchDelay ?? 0) > 0;
      const speed = Math.hypot(shot.velocity.x, shot.velocity.z);
      if (waiting || speed < 0.01) return;
      current.add(shot.id);
      const colour = colourOf(shot.color);
      if (!this.knownShots.has(shot.id)) {
        this.knownShots.add(shot.id);
        this.muzzle(shot, colour, speed);
      }
      const ux = shot.velocity.x / speed;
      const uz = shot.velocity.z / speed;
      if (shot.isPulse) this.drawBolt(shot, colour, ux, uz);
      else this.drawTorpedo(dt, shot, colour, ux, uz);
    });
    this.knownShots.forEach((id) => {
      if (!current.has(id)) this.knownShots.delete(id);
    });
  }

  private muzzle(shot: Projectile, colour: THREE.Color, speed: number) {
    const size = shot.isPulse ? 1 : 1.5 * (shot.scale ?? 1);
    const dir = { x: shot.velocity.x / speed, y: 0, z: shot.velocity.z / speed };
    this.flash(shot.position, 1.9 * size, colour, 0.9, 0.13 + 0.05 * size);
    this.spray(shot.position, dir, colour, shot.isPulse ? 5 : 16, 18 + 6 * size, 0.08, 0.35);
    if (shot.isPulse) return;
    this.particles.ring(shot.position, dir.x, 0, dir.z, colour, 0.6, 3 * size, 0.5 * size, 0.4, 1.1);
    this.illuminate(shot.position, colour, 200 * size, 6);
  }

  private drawBolt(shot: Projectile, colour: THREE.Color, ux: number, uz: number) {
    const { x, y, z } = shot.position;
    const seed = this.seedOf(shot.id);
    this.ribbons.add('bolt', { x: x - ux * 6.5, y, z: z - uz * 6.5 }, { x: x + ux * 0.6, y, z: z + uz * 0.6 }, 0.62, colour, 1.25, seed);
    this.glows.add('soft', shot.position, 1.7, colour, 0.55, 0, seed);
  }

  private drawTorpedo(dt: number, shot: Projectile, colour: THREE.Color, ux: number, uz: number) {
    const { x, y, z } = shot.position;
    const seed = this.seedOf(shot.id);
    const scale = shot.scale ?? 1;
    const charge = (scale - 1) / 1.5;
    const radius = 1.25 * scale;
    this.glows.add('plasma', shot.position, radius * (1 + 0.05 * Math.sin(this.time.value * 30 + seed * 8)), colour, 1.15, 0, seed, charge * 0.4);
    this.glows.add('soft', shot.position, radius * 2.4, colour, 0.22, 0, seed);
    this.ribbons.add('flame', { x: x - ux * radius * 0.2, y, z: z - uz * radius * 0.2 }, { x: x - ux * radius * 6, y, z: z - uz * radius * 6 }, radius * 0.72, colour, 0.8, seed);
    for (let i = this.due(26 + 40 * charge, dt); i > 0; i--) {
      this.particles.speck('ember', { x: x + between(-0.4, 0.4) * radius, y: y + between(-0.4, 0.4) * radius, z: z + between(-0.4, 0.4) * radius },
        -ux * 5 + between(-3, 3), between(-2.5, 2.5), -uz * 5 + between(-3, 3), colour, between(0.2, 0.5) * Math.sqrt(scale), between(0.4, 1), 1.4);
    }
    if (charge > 0.45) this.crackle(shot.position, radius * 0.6, radius * 1.5, colour, seed, 2);
  }

  /** Lightning that leaps off a ball. */
  private crackle(at: Vec3Like, inner: number, outer: number, colour: THREE.Color, seed: number, count: number, strength = 1) {
    const beat = Math.floor(this.time.value * 16);
    for (let i = 0; i < count; i++) {
      const a = Math.sin(beat * 12.9 + i * 78.2 + seed * 40) * 43758.5;
      const b = Math.sin(beat * 39.3 + i * 11.1 + seed * 90) * 24634.6;
      const turn = (a - Math.floor(a)) * Math.PI * 2;
      const tilt = ((b - Math.floor(b)) - 0.5) * 2.4;
      const out = { x: Math.cos(turn) * Math.cos(tilt), y: Math.sin(tilt), z: Math.sin(turn) * Math.cos(tilt) };
      this.ribbons.add('arc',
        { x: at.x + out.x * inner, y: at.y + out.y * inner, z: at.z + out.z * inner },
        { x: at.x + out.x * outer, y: at.y + out.y * outer, z: at.z + out.z * outer },
        outer * 0.24, colour, strength, seed + i * 0.13);
    }
  }

  /** Streaks that are sucked into a point. */
  private gather(at: Vec3Like, radius: number, colour: THREE.Color, count: number, size: number) {
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const tilt = between(-0.9, 0.9);
      const r = radius * between(0.6, 1);
      const life = between(0.3, 0.55);
      const out = { x: Math.cos(turn) * Math.cos(tilt) * r, y: Math.sin(tilt) * r, z: Math.sin(turn) * Math.cos(tilt) * r };
      const v = -1 / life;
      this.particles.speck('spark', { x: at.x + out.x, y: at.y + out.y, z: at.z + out.z }, out.x * v, out.y * v, out.z * v, colour, size, life, 0.05);
    }
  }

  private drawPlasmaCharges(dt: number, ships: ShipEntity[]) {
    ships.forEach((ship) => {
      const charge = ship.plasmaCharge;
      if (!charge?.isCharging || ship.isDestroyed) return;
      const part = Math.min(1, charge.chargeTime / charge.maxChargeTime);
      const danger = charge.chargeTime > charge.maxChargeTime;
      const colour = danger ? RED : colourOf(part >= 0.5 ? '#f59e0b' : '#00f0ff');
      const heading = ship.rotation.y;
      const ahead = ShipModelBuilder.getHullRadius(ship.shipClass.modelType) + 1.6 + part;
      const at = { x: ship.position.x + Math.sin(heading) * ahead, y: ship.position.y + 0.1, z: ship.position.z + Math.cos(heading) * ahead };
      const tremble = danger ? 1 + 0.25 * Math.random() : 1 + 0.05 * Math.sin(this.time.value * 28);
      const radius = (0.5 + 2.1 * part) * tremble;
      const seed = this.seedOf(ship.id);
      this.glows.add('plasma', at, radius, colour, 0.8 + 0.5 * part, 0, seed, part * 0.4);
      this.glows.add('soft', at, radius * 2.6, colour, 0.15 + 0.15 * part, 0, seed);
      this.gather(at, 4 + 5 * part, colour, this.due(30 + 60 * part, dt), 0.06 + 0.04 * part);
      this.crackle(at, radius * 0.5, radius * 1.7, colour, seed, danger ? 5 : Math.round(part * 3));
      this.illuminate(at, colour, 25 + 60 * part, 10);
    });
  }

  // ---------------------------------------------------------------- Boss raid

  private drawBossCharge(dt: number, engine: SpaceCombatEngine) {
    const raid = engine.bossRaidController;
    if (!raid?.isBossRaidActive || raid.targetedAttack.state !== 'charging') return;
    const attack = raid.targetedAttack;
    const boss = raid.bossShip;
    const progress = 1 - Math.max(0, attack.chargeTimer) / attack.maxChargeTime;
    const colour = attack.isIntercepted ? REPAIR : RED;
    const seed = 0.4;

    // The beam leaves the side of the boss that faces its target
    const aim = Math.atan2(attack.interceptPoint.x - boss.position.x, attack.interceptPoint.z - boss.position.z);
    const muzzle = { x: boss.position.x + Math.sin(aim) * 15, y: boss.position.y + 0.8, z: boss.position.z + Math.cos(aim) * 15 };
    const end = { x: attack.interceptPoint.x, y: attack.interceptPoint.y + 0.4, z: attack.interceptPoint.z };

    this.ribbons.add('telegraph', muzzle, end, 1.6 + 1.4 * (1 - progress), colour, 0.75 + 0.4 * progress, seed, 1, progress);
    const radius = 1.5 + 5 * progress * progress + 1.2 * progress;
    this.glows.add('plasma', muzzle, radius * (1 + 0.06 * Math.sin(this.time.value * (12 + 30 * progress))), RED, 0.8 + 0.6 * progress, 0, seed, progress * 0.4);
    this.glows.add('flare', muzzle, radius * (1.6 + progress), RED, 0.2 + 0.4 * progress, this.time.value * 0.7, seed);
    this.gather(muzzle, 12 + 12 * progress, RED, this.due(40 + 130 * progress, dt), 0.12 + 0.08 * progress);
    this.crackle(muzzle, radius * 0.5, radius * 1.9, RED, seed, 2 + Math.round(progress * 5), 1 + progress * 0.4);
    this.illuminate(muzzle, RED, 150 + 700 * progress, 10);
    this.glows.add('soft', end, 2.5 + 2 * progress, colour, 0.5 + 0.4 * Math.sin(this.time.value * (6 + 22 * progress)), 0, seed);
    if (progress > 0.75) this.addShake((progress - 0.75) * 0.9, muzzle, engine.player.position);
  }

  /** A few embers over the ground that the beam set on fire, and flames on the ships that fly through it. */
  private drawBurningGround(dt: number, engine: SpaceCombatEngine, ships: ShipEntity[]) {
    const raid = engine.bossRaidController;
    if (!raid) return;
    raid.ground.lanes.forEach((lane) => {
      if (lane.age < GROUND_TUNING.delay) return;
      const [sin, cos] = [Math.sin(lane.bearing), Math.cos(lane.bearing)];
      const somewhere = () => {
        const along = between(lane.from, lane.to);
        const across = between(-0.9, 0.9) * GROUND_TUNING.halfWidth;
        return { x: raid.bossAnchor.x + sin * along + cos * across, y: 0.3, z: raid.bossAnchor.z + cos * along - sin * across };
      };
      for (let i = this.due(7, dt); i > 0; i--) {
        this.particles.speck('ember', somewhere(), between(-1, 1), between(2, 5), between(-1, 1), EMBER, between(0.12, 0.3), between(0.9, 1.8), 0.6);
      }
      for (let i = this.due(3, dt); i > 0; i--) {
        this.particles.fire(somewhere(), 0, between(1.5, 3.5), 0, FIRE, between(0.5, 1.1), between(0.7, 1.2), 0.7);
      }
    });
    ships.forEach((ship) => {
      if (ship.isDestroyed || ship.team !== engine.player.team || !raid.ground.isBurning(ship.position)) return;
      const size = ShipModelBuilder.getHullRadius(ship.shipClass.modelType);
      for (let i = this.due(16, dt); i > 0; i--) {
        const at = { x: ship.position.x + between(-0.7, 0.7) * size, y: ship.position.y - 0.1 * size, z: ship.position.z + between(-0.7, 0.7) * size };
        this.particles.fire(at, between(-1, 1), between(4, 8), between(-1, 1), FIRE, between(0.4, 0.9), between(0.4, 0.8), 0.75);
      }
    });
    // Its thrusters push the bow one way and the stern the other
    const { bossShip, turnRate } = raid;
    if (Math.abs(turnRate) < 0.01 || bossShip.isDestroyed) return;
    const strength = Math.min(1, Math.abs(turnRate) / RAID_TUNING.turn.speed);
    const [ahead, left] = [{ x: Math.sin(raid.bossHeading), z: Math.cos(raid.bossHeading) }, { x: Math.cos(raid.bossHeading), z: -Math.sin(raid.bossHeading) }];
    [1, -1].forEach((end) => {
      const side = -end * Math.sign(turnRate);
      const spot = (out: number) => ({ x: bossShip.position.x + ahead.x * 13 * end + left.x * side * out, y: 1, z: bossShip.position.z + ahead.z * 13 * end + left.z * side * out });
      this.ribbons.add('flame', spot(6), spot(6 + 9 * strength), 2.2 * strength, EMBER, 0.9 * strength, 0.3 + end * 0.2);
      this.glows.add('soft', spot(6.5), 3.5, EMBER, 0.6 * strength, 0, 0.5);
    });
  }

  /** The boss burns from stem to stern before it goes up. */
  private drawBreakups() {
    this.breakups.forEach((breakup, id) => {
      const { ship } = breakup;
      const now = this.time.value;
      if (now >= breakup.until) {
        this.breakups.delete(id);
        this.explode(ship.position, 24, FIRE, BOSS_BITS, ship.position);
        this.explode({ x: ship.position.x + 6, y: 2, z: ship.position.z - 5 }, 13, EMBER, BOSS_BITS, ship.position);
        this.particles.ring(ship.position, 0, 1, 0, EMBER, 6, 150, 6, 1.7, 0.9);
        this.particles.ring(ship.position, 0.25, 1, 0.1, RED, 4, 95, 7, 1.3, 0.8, false, 0.12);
        this.shake = 1.6;
        soundManager.playGiantExplosion();
        return;
      }
      if (now < breakup.next) return;
      breakup.next = now + between(0.09, 0.24);
      soundManager.playBreakup();
      const turn = Math.random() * Math.PI * 2;
      const r = between(2, 13);
      const at = { x: ship.position.x + Math.cos(turn) * r, y: ship.position.y + between(0, 4), z: ship.position.z + Math.sin(turn) * r };
      const size = between(1.6, 3.6);
      this.flash(at, size * 3.4, EMBER, 1.8, 0.25);
      this.illuminate(at, FIRE, 900, 5);
      for (let i = 0; i < 4; i++) {
        this.particles.fire(at, between(-5, 5), between(1, 7), between(-5, 5), FIRE, size * between(0.5, 1), between(0.7, 1.4), 0.6, i * 0.05);
      }
      this.spray(at, { x: Math.cos(turn), y: 0.5, z: Math.sin(turn) }, EMBER, 18, 32, 0.13, 0.8);
      this.particles.chunk(at, Math.cos(turn) * 14, between(2, 9), Math.sin(turn) * 14, pick(BOSS_BITS), between(0.5, 1.2), 2.4);
      this.shake = Math.max(this.shake, 0.45);
    });
  }

  // ---------------------------------------------------------------- Ships

  private drawEngines(dt: number, ships: ShipEntity[], models: Map<string, THREE.Group>) {
    ships.forEach((ship) => {
      const model = models.get(ship.id);
      const type = ship.shipClass.modelType;
      if (ship.isDestroyed || !model?.visible || NO_ENGINES.includes(type)) return;
      model.updateWorldMatrix(false, false);

      const wanted = Math.abs(ship.speed) < STOPPED ? 0 : Math.min(1.25, Math.abs(ship.speed) / (ship.shipClass.maxSpeed || 1));
      const before = this.throttle.get(ship.id) ?? wanted;
      const throttle = before + (wanted - before) * approach(before > wanted ? 2.6 : 7, dt);
      this.throttle.set(ship.id, throttle);
      // Nothing burns while the ship stands still
      const lit = THREE.MathUtils.smoothstep(throttle, 0.01, 0.14);
      const flame = this.flameOf(model);
      if (flame) flame.value = lit;
      if (lit === 0) return;

      const hull = ShipModelBuilder.getHullRadius(type);
      const engines = ENGINES[type] ?? { nozzles: [[0, 0, -hull * 0.7]] as [number, number, number][], width: hull * 0.12 };
      const colour = ship.engineColour ? colourOf(ship.engineColour) : isAlpha(ship) ? ALLY_ENGINE : ENEMY_ENGINE;
      const seed = this.seedOf(ship.id);
      engines.nozzles.forEach(([x, y, z], n) => {
        const from = this.spot.set(x, y, z).applyMatrix4(model.matrixWorld);
        const length = engines.width * (1.5 * lit + 9 * throttle);
        const to = this.spot2.set(x, y, z - length).applyMatrix4(model.matrixWorld);
        this.ribbons.add('flame', from, to, engines.width * (0.75 + 0.35 * Math.min(throttle, 1.4)), colour, lit * (0.35 + 0.85 * Math.min(throttle, 1.4)), seed + n * 0.3);
        this.glows.add('soft', from, engines.width * (1.6 + 1.6 * throttle), colour, lit * (0.25 + 0.35 * throttle), 0, seed);
        const outer = engines.nozzles.length < 3 || n < 2;
        if (outer && throttle > 0.06 && !ship.craft && (!ship.mob || ship.mob.run)) this.trails.feed(`${ship.id}:${n}`, this.spot.set(x, y, z - engines.width).applyMatrix4(model.matrixWorld), colour, engines.width * 0.8, Math.min(0.75, throttle * 0.7), dt);
      });
    });
  }

  /** The size of the flames that are part of a ship's model (see lowPolyKit), if it has any. */
  private flameOf(model: THREE.Group): { value: number } | null {
    if (model.userData.flame === undefined) {
      model.userData.flame = null;
      model.traverse((child) => { model.userData.flame ??= child.userData.thrust ?? null; });
    }
    return model.userData.flame;
  }

  /** Light gathers in a big gun while it charges, and heat pours out of engines that are burnt out. */
  private drawMobs(dt: number, ships: ShipEntity[], models: Map<string, THREE.Group>) {
    ships.forEach((ship) => {
      const { mob } = ship;
      const model = models.get(ship.id);
      const type = ship.shipClass.modelType;
      const muzzle = MUZZLES[type];
      if (ship.isDestroyed || !model?.visible || (!mob && !ship.craft?.stalled)) return;
      const seed = this.seedOf(ship.id);
      // Knocked-out parts crackle: engines at the stern, weapons at the bow
      const crackle = (x: number, y: number, z: number) => {
        for (let i = this.due(9, dt); i > 0; i--) {
          const at = this.spot.set(x, y, z).applyMatrix4(model.matrixWorld);
          this.particles.speck('ember', { x: at.x, y: at.y, z: at.z }, between(-4, 4), between(1, 6), between(-4, 4), SHORT, between(0.12, 0.26), between(0.3, 0.7), 1.4);
        }
      };
      if (!mob || mob.parts.down.engines > 0) ENGINES[type]?.nozzles.forEach(([x, y, z]) => crackle(x, y, z));
      if (!mob) return;
      if (mob.parts.down.weapons > 0) crackle(...(muzzle ?? [0, 0.6, 0.6 * ShipModelBuilder.getHullRadius(type)]));
      if (mob.cast && muzzle) {
        const part = 1 - mob.cast.left / mob.cast.total;
        const at = this.spot.set(...muzzle).applyMatrix4(model.matrixWorld);
        this.glows.add('soft', at, 1.5 + 5 * part, EMBER, 0.35 + 0.75 * part, 0, seed);
        this.glows.add('flare', at, 1 + 6 * part * part, EMBER, 0.3 + 0.9 * part * part, this.time.value * 0.6, seed);
      } else if (mob.vent > 0 && ENGINES[type]) {
        const big = ENGINES[type]!.width / 0.5;
        const heat = Math.min(1, mob.vent / 1.5);
        ENGINES[type]!.nozzles.forEach(([x, y, z], n) => {
          const from = this.spot.set(x, y, z).applyMatrix4(model.matrixWorld);
          const to = this.spot2.set(x * 1.5, y, z - 5.5 * heat * big).applyMatrix4(model.matrixWorld);
          this.ribbons.add('flame', from, to, 1.1 * heat * big, EMBER, 0.75 * heat, seed + n * 0.3);
          this.glows.add('soft', from, 3.4 * heat * big, FIRE, 0.6 * heat, 0, seed);
          for (let i = this.due(5, dt); i > 0; i--) {
            const back = 9 * heat;
            this.particles.speck('ember', { x: from.x, y: from.y, z: from.z }, -Math.sin(ship.rotation.y) * back + between(-2, 2), between(0, 2.5), -Math.cos(ship.rotation.y) * back + between(-2, 2), EMBER, between(0.12, 0.3), between(0.5, 1.1), 1.2);
          }
        });
      }
    });
  }

  private drawDamage(dt: number, ships: ShipEntity[], models: Map<string, THREE.Group>, engine: SpaceCombatEngine) {
    const burning = engine.bossRaidController?.fire?.shipId;
    ships.forEach((ship) => {
      if (ship.isDestroyed || !models.has(ship.id)) return;
      const size = ShipModelBuilder.getHullRadius(ship.shipClass.modelType);
      const somewhere = () => ({
        x: ship.position.x + between(-0.45, 0.45) * size,
        y: ship.position.y + 0.12 * size,
        z: ship.position.z + between(-0.45, 0.45) * size,
      });
      const share = ship.hull / ship.maxHull;

      if (ship.id === burning) {
        for (let i = this.due(26, dt); i > 0; i--) {
          this.particles.fire(somewhere(), between(-1.5, 1.5), between(5, 11), between(-1.5, 1.5), FIRE, between(0.5, 1.25), between(0.5, 1.1), 0.75);
        }
        for (let i = this.due(30, dt); i > 0; i--) {
          this.particles.speck('ember', somewhere(), between(-3, 3), between(6, 15), between(-3, 3), EMBER, between(0.15, 0.4), between(0.6, 1.5), 0.9);
        }
        this.glows.add('soft', { x: ship.position.x, y: ship.position.y + 1.5, z: ship.position.z }, size * 1.7, FIRE, 0.4 + 0.12 * Math.sin(this.time.value * 21));
        this.illuminate({ x: ship.position.x, y: ship.position.y + 2, z: ship.position.z }, FIRE, 90, 10);
      } else if (share < 0.35 && (ship.mob || ship.craft ? !ship.mob?.def.creature && models.get(ship.id)!.visible && (ship.craft?.built ?? 1) >= 1 : !ship.isMinion)) {
        // Badly damaged: smoke, small fires and short circuits
        const bad = 1 - share / 0.35;
        for (let i = this.due(3 + 7 * bad, dt); i > 0; i--) {
          this.particles.fire(somewhere(), between(-1, 1), between(2, 5), between(-1, 1), FIRE, between(0.05, 0.11) * size, between(0.8, 1.6), 0.35);
        }
        if (Math.random() < dt * (0.8 + 2 * bad)) this.spray(somewhere(), { x: 0, y: 1, z: 0 }, EMBER, 9, 15, 0.08, 0.6);
      }
      if ((ship.hazardActiveTimer ?? 0) > 0) {
        for (let i = this.due(16, dt); i > 0; i--) {
          this.particles.speck('cross', somewhere(), 0, between(2, 5), 0, REPAIR, between(0.18, 0.4), between(0.7, 1.3), 1, 0.8);
        }
      }
    });

    // Generators hum, and arc as they weaken
    engine.bossRaidController?.generators.forEach((generator) => {
      const { ship } = generator;
      if (ship.isDestroyed) return;
      const at = { x: ship.position.x, y: ship.position.y + 1, z: ship.position.z };
      const seed = this.seedOf(ship.id);
      const hurt = 1 - ship.hull / ship.maxHull;
      const cyan = colourOf('#67e8f9');
      this.glows.add('soft', at, 5 + Math.sin(this.time.value * 3 + seed * 6), cyan, 0.35, 0, seed);
      if (hurt > 0.02) this.crackle(at, 1, 4.6, hurt > 0.6 ? RED : cyan, seed, 1 + Math.round(hurt * 5));
    });
  }

  private drawMines(engine: SpaceCombatEngine) {
    engine.ordnances.forEach((mine) => {
      const seed = this.seedOf(mine.id);
      const colour = colourOf(mine.isArmed ? '#00d5ff' : '#ffab2e');
      const beat = mine.isArmed ? 0.7 + 0.3 * Math.sin(this.time.value * 5 + seed * 6) : +(Math.sin(this.time.value * 20) > 0);
      this.glows.add('soft', mine.position, 5.5, colour, 0.35 + 0.35 * beat, 0, seed);
      this.glows.add('flare', mine.position, 4.2, colour, 0.5 * beat, this.time.value * 0.8, seed);
      if (mine.isArmed) this.crackle(mine.position, 1.6, 3.6, colour, seed, 2, 0.7);
    });
  }

  private drawFlashes() {
    this.flashes = this.flashes.filter((flash) => this.time.value - flash.born < flash.life);
    this.flashes.forEach((flash) => {
      const left = 1 - (this.time.value - flash.born) / flash.life;
      this.tint.copy(flash.colour).lerp(WHITE, 0.4 * left);
      this.glows.add('flare', flash.at, flash.radius * (1.15 - 0.4 * left), this.tint, flash.strength * left * left, flash.turn);
      this.glows.add('soft', flash.at, flash.radius * 0.8, flash.colour, flash.strength * left * 0.7);
    });
  }
}

