/**
 * Glass Moons: two computer commanders fight a whole war, and each has one hero ship on its side. The player flies one of them.
 * Between them live the wild ones, who belong to nobody, see Camps.ts.
 * Commander.ts runs a fleet, unitAi.ts flies its ships, captain.ts flies the enemy hero, heroes.ts and items.ts say what heroes can do.
 */
import { soundManager } from '../../audio/soundManager';
import type { Asteroid, EffectEvent, Projectile, ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { AsteroidObject } from '../Asteroid';
import { DirectionalShieldSystem } from '../DirectionalShieldSystem';
import { type AimedGun, aimGuns, FIRE_HINT } from '../gunnery';
import { around, setCourse } from '../helm';
import { runJump } from '../jumpDrive';
import type { OpenMap } from '../openMap';
import { noteHit, SIDES } from '../shieldRecharge';
import { ShipFlightController } from '../ShipFlightController';
import { ShipModelBuilder } from '../shipModelBuilder';
import { isGun, isHeal, whyNoGun } from '../shipGuns';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import type { FloatKind, FloatText } from '../zone/HuntingZoneController';
import { type Part, PART_NAMES, PART_TUNING, PARTS } from '../zone/parts';
import { Kestrel } from './kestrel';
import { Hangar } from './osprey';
import { COLOSSUS } from './campData';
import { FANG_MOONS } from './twinFangs';
import { awayFromRock, beltAt, nearRock, nextTurn, rockGap, walled } from './belts';
import { Camps } from './Camps';
import { Captain } from './captain';
import { Commander } from './Commander';
import { bearing, buildCraft, clamp, crosses, gap, gapTo, health, roll, type Spot, wrap } from './craft';
import type { Fleet } from './Fleet';
import { buildHero, HERO, type Hero, learn, SKILL, tune } from './heroes';
import { flyStraight, VOLLEY } from './aegis';
import { type Item, priceOf } from './items';
import { Siege } from './siege';
import { forHulls } from '../gunOrder';
import { MASON, WORKS, Works } from './mason';
import { bowOf, flyMissile, missileOf, salvo, sideAt, whyNoMissile } from './missiles';
import { Opening, OPENING } from './opening';
import { fleetToJoin, followers, LEAD, meetingPoint, rallyRest } from './rally';
import { countFoes, PASSIVE, passivePower, passiveShelter } from './passives';
import { Rampart, WALL } from './rampart';
import { nextRelic, RELIC, type Relic } from './relics';
import { bountyOn, prizeFor, REWARD } from './rewards';
import { HELP, lift, patientFor, repairShip, reward } from './support';
import { domeOver, drawBack, drawShelter, callUltimate, endUltimate, stepUltimate, ULTIMATE, ULTIMATES } from './ultimates';
import { makeRoom, muzzle, runCraft } from './unitAi';
import { FIGHTERS, tricksFor, warShipFor } from './warShips';
import {
  type CraftKind, FLEETS, type Gun, HOME, LEVELS, type LevelId, type MoonDef, MOONS, otherSide, RIVALS, type Side, SIDES_OF_WAR, TEAM, WAR,
} from './warData';

export interface Moon {
  def: MoonDef;
  /** Its radius where the ships fly. */
  rim: number;
  left: number;
  refinery: ShipEntity | null;
}
export interface Message { id: number; text: string; who: string; at: number; important: boolean }

/** Plasma is made for the Leviathan's armour, see the hunting zone. */
const PLASMA = 0.3;
const PLASMA_ON = { shield: 0.55, hull: 0.9 };
/** Stations are built to last, even against heroes. */
const ON_STATIONS = 0.6;
/** Moons sit below the ships. */
export const MOON_DEPTH = 13;

export class WarController implements OpenMap {
  time = 0;
  paused = false;
  readonly crafts: Record<Side, ShipEntity[]> = { tide: [], cinder: [] };
  readonly command: Record<Side, ShipEntity | null> = { tide: null, cinder: null };
  readonly commanders: Record<Side, Commander>;
  readonly moons: Moon[];
  readonly rocks: Asteroid[];
  readonly twinFangs: boolean;
  readonly rivals: Hero[];
  readonly flanker?: Hero;
  readonly heroes: Hero[];
  readonly camps: Camps;
  readonly siege: Siege;
  readonly fleetOf = new Map<ShipEntity, Fleet>();
  readonly floats: FloatText[] = [];
  readonly messages: Message[] = [];
  banner: { id: number; title: string; detail: string; color: string; until: number } | null = null;
  result: { won: boolean; minutes: number } | null = null;
  private worn = false;
  /** Grows with everything that the screens show. */
  revision = 0;
  viewYaw = 0;
  /** Why no gun reaches the target, or which key fires. */
  aim: string | null = null;
  readonly level: (typeof LEVELS)[number];

  private engine!: SpaceCombatEngine;
  private readonly me: Hero;
  private readonly captains: Captain[];
  private readonly byId = new Map<string, ShipEntity>();
  private readonly grid = new Map<string, Asteroid[]>();
  private readonly quiet = new Map<string, number>();
  /** Everything that ships have to fly around. */
  private bulky: { x: number; z: number; radius: number }[] = [];
  private serial = 0;
  private slow = 0;
  private aimless = 0;
  /** The camera keeps the target of a ship with missiles in view. */
  watching = true;
  private meetIn = 0;
  /** Where every shot was a step ago, for the walls. */
  private readonly flown = new WeakMap<Projectile, Spot>();
  private thrown = 0;
  private flung: { ship: ShipEntity; x: number; z: number; left: number }[] = [];
  private readonly exposed = new Map<string, { more: number; until: number }>();

  constructor(shipId: string, level: LevelId = 'even', { autopilot, rival, twinFangs = false }: { autopilot?: number; rival?: string; twinFangs?: boolean } = {}) {
    this.twinFangs = twinFangs;
    this.level = LEVELS.find((l) => l.id === level)!;
    this.commanders = { tide: new Commander(this, 'tide', twinFangs ? 1.12 : 1), cinder: new Commander(this, 'cinder', this.level.income) };
    this.moons = (twinFangs ? FANG_MOONS : MOONS).map((def) => ({ def, rim: Math.sqrt(def.radius ** 2 - MOON_DEPTH ** 2), left: def.crystal, refinery: null }));
    this.rocks = layoutRocks(this.moons);
    this.rocks.forEach((rock) => {
      const wide = Math.ceil((rock.radius + 40) / CELL);
      const [cx, cz] = [Math.floor(rock.position.x / CELL), Math.floor(rock.position.z / CELL)];
      for (let x = cx - wide; x <= cx + wide; x++) {
        for (let z = cz - wide; z <= cz + wide; z++) {
          if (Math.hypot(Math.max(0, Math.abs((x + 0.5) * CELL - rock.position.x) - CELL / 2), Math.max(0, Math.abs((z + 0.5) * CELL - rock.position.z) - CELL / 2)) > rock.radius + 40) continue;
          const key = `${x},${z}`;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key)!.push(rock);
        }
      }
    });

    const chosen = warShipFor(shipId);
    const setup = twinFangs && !FIGHTERS.includes(chosen) ? FIGHTERS[0] : chosen;
    const others = FIGHTERS.filter((s) => s !== setup);
    const leaders = twinFangs ? others.filter(s => s.classId !== 'raider_magpie') : others;
    const foe = rival ? warShipFor(rival) : leaders[Math.floor(Math.random() * leaders.length)];
    this.me = buildHero('player', setup.title, setup, 'tide', true);
    const enemy = buildHero('rival', RIVALS[foe.classId], foe, 'cinder', false);
    this.rivals = [enemy];
    if (twinFangs) {
      const fast = others.filter(s => s !== foe && ['vector_dragoon', 'raider_magpie', 'carrier_osprey'].includes(s.classId));
      const wing = fast[Math.floor(Math.random() * fast.length)];
      this.flanker = buildHero('flanker', RIVALS[wing.classId], wing, 'cinder', false);
      this.rivals.push(this.flanker);
    }
    this.heroes = [this.me, ...this.rivals];
    this.heroes.forEach((hero) => hero.setup === MASON && (hero.works = new Works(this, hero)));
    this.captains = this.rivals.map(h => new Captain(this, h, this.level.skill));
    if (autopilot !== undefined) this.captains.push(new Captain(this, this.me, autopilot));

    this.heroes.forEach((hero) => {
      hero.tricks = tricksFor(this, hero);
      if (hero.setup.classId === 'carrier_osprey') {
        hero.air = new Hangar(this, hero);
      }
      this.home(hero);
    });
    SIDES_OF_WAR.forEach((side) => this.setUp(side));
    this.camps = new Camps(this);
    this.siege = new Siege(this);
    SIDES_OF_WAR.forEach((side) => {
      const { moon } = (this.commanders[side].opening = new Opening(this, this.commanders[side]));
      const site = this.camps.sites.find((s) => s.def.moon === moon.def.id)!;
      this.commanders[side].opening!.begin(site);
      // The first fight is not far away
      this.heroes.filter((h) => h.side === side).forEach((hero, i) => {
        const { ship } = hero;
        const flank = hero === this.flanker;
        const destination = flank ? this.camps.sites.find(s => s.def.moon === 'onyx')! : site;
        const { at, way } = flank ? Opening.place(side, destination.def, 0, -8) : Opening.place(side, destination.def, i);
        Object.assign(ship.position, at);
        ship.rotation.y = way;
      });
    });
  }

  /** What both fleets have at the start. */
  private setUp(side: Side) {
    const commander = this.commanders[side];
    const { spot, facing } = { spot: (at: [number, number]) => commander.spot(at), facing: commander.facing };
    this.command[side] = this.add('command', side, HOME[side], facing);
    const [moon] = [...this.moons].sort((a, b) => gap(a.def, HOME[side]) - gap(b.def, HOME[side]));
    const way = bearing(moon.def, HOME[side]);
    const works = this.add('refinery', side, { x: moon.def.x + Math.sin(way) * (moon.def.radius + 27), z: moon.def.z + Math.cos(way) * (moon.def.radius + 27) }, facing);
    works.craft!.moon = moon.def.id;
    moon.refinery = works;
    ([[-34, 78], [34, 78]] as [number, number][]).forEach((at) => this.add('turret', side, spot(at), facing));
    for (let i = 0; i < 3; i++) this.add('miner', side, spot([30 + i * 9, 32]), facing).craft!.order = { do: 'mine' };
    this.add('builder', side, spot([-16, 44]), facing).craft!.order = { do: 'wait', at: spot([-14, 46]) };
    const frigates = 2 + (this.heroesOf(side).some((h) => h.works) ? OPENING.escort : 0);
    for (let i = 0; i < frigates; i++) commander.guard.join(this.add('frigate', side, spot([-10 + 20 * i, 118]), facing));
  }

  createEngine(): SpaceCombatEngine {
    const engine = new SpaceCombatEngine(this.me.ship, [...this.heroes.slice(1).map((h) => h.ship), ...this.all]);
    // The engine adds power controllers, which would change the speeds and damage set for the war
    [this.me.ship, ...engine.enemies].forEach((ship) => delete ship.powerController);
    engine.asteroids = this.rocks;
    engine.openMap = this;
    this.engine = engine;
    this.camps.update(0, engine);
    return engine;
  }

  // ---------------------------------------------------------------- Looking around

  get all(): ShipEntity[] {
    return [...this.crafts.tide, ...this.crafts.cinder];
  }
  get player(): Hero {
    return this.me;
  }
  get calm() {
    return this.me.calm;
  }
  moon(id: string): Moon {
    return this.moons.find((m) => m.def.id === id)!;
  }
  heroesOf(side: Side): Hero[] {
    return this.heroes.filter((h) => h.side === side && !h.ship.isDestroyed);
  }
  heroOf(ship: ShipEntity | string | null | undefined): Hero | undefined {
    const id = typeof ship === 'string' ? ship : ship?.id;
    return this.heroes.find((h) => h.ship.id === id);
  }
  find(id: string | null | undefined): ShipEntity | undefined {
    if (!id) return undefined;
    const ship = this.byId.get(id) ?? this.heroOf(id)?.ship;
    return ship?.isDestroyed ? undefined : ship;
  }
  /** For the controls: whoever the player could shoot at. */
  mobById(id: string | null): ShipEntity | undefined {
    const ship = this.find(id);
    return ship && ship.team !== this.me.ship.team ? ship : undefined;
  }
  /** Never ask this about the wild ones. */
  sideOf(ship: ShipEntity): Side {
    return ship.team === TEAM.tide ? 'tide' : 'cinder';
  }

  /** A hero right beside a belt is only seen from close by. */
  canSee(side: Side, foe: ShipEntity): boolean {
    if (foe.isDestroyed) return false;
    const hero = this.heroOf(foe);
    if (hero && hero.slip > 0) return false;
    return !hero?.hidden || [...this.crafts[side], ...this.heroesOf(side).map((h) => h.ship)].some((s) => !s.isDestroyed && gap(s.position, foe.position) < WAR.hidden);
  }
  /** Everybody of the other side around a spot that this side can see, and the wild ones: those that are after somebody of this side, or all. */
  foesNear(side: Side, at: Spot, reach: number, wild: 'roused' | 'all' = 'roused'): ShipEntity[] {
    const foe = otherSide(side);
    const close = (s: ShipEntity) => !s.isDestroyed && Math.abs(s.position.x - at.x) < reach + 34 && gapTo(s, at) < reach;
    const list = this.crafts[foe].filter(close);
    this.heroesOf(foe).forEach(({ ship }) => close(ship) && this.canSee(side, ship) && list.push(ship));
    list.push(...this.camps.near(side, at, reach, wild));
    // Nobody notices what is behind a belt
    return !nearRock(at.x, at.z, reach) ? list : list.filter((s) => !walled(at, s.position));
  }

  /** What a ship is worth in a fight. */
  mightOf(ship: ShipEntity): number {
    const { craft } = ship;
    if (ship.isDestroyed) return 0;
    if (craft) return craft.built < 1 ? 0 : craft.def.power * (0.35 + 0.65 * health(ship)) * (craft.side === 'wild' ? 1 : this.commanders[craft.side].gunsUp);
    const hero = this.heroOf(ship)!;
    return (hero.works ? 0.5 : 1) * (120 + 36 * hero.level) * (0.3 + 0.7 * health(ship));
  }
  might(side: Side, at: Spot, reach: number): number {
    const close = (s: ShipEntity) => gap(s.position, at) < reach;
    return this.crafts[side].filter(close).reduce((sum, s) => sum + this.mightOf(s), 0)
      + this.heroesOf(side).filter((h) => close(h.ship)).reduce((sum, h) => sum + this.mightOf(h.ship), 0);
  }
  /** All that a side has to fear around a spot: the other side, and wild ones as in `foesNear`. */
  danger(side: Side, at: Spot, reach: number, wild: 'roused' | 'all' = 'roused'): number {
    return this.might(otherSide(side), at, reach) + this.camps.near(side, at, reach, wild).reduce((sum, s) => sum + this.mightOf(s), 0);
  }
  stationMight(side: Side, at: Spot, reach: number): number {
    return this.crafts[side].filter((s) => s.craft!.station && gap(s.position, at) < reach).reduce((sum, s) => sum + this.mightOf(s), 0);
  }
  fleetMight(side: Side): number {
    return this.crafts[side].filter((s) => !s.craft!.station).reduce((sum, s) => sum + this.mightOf(s), 0);
  }

  /** The moon that a spot belongs to. */
  placeOf(at: Spot): string {
    const [near] = [...this.moons].sort((a, b) => gap(a.def, at) - gap(b.def, at));
    const home = SIDES_OF_WAR.find((s) => gap(HOME[s], at) < 190);
    if (home) return `${FLEETS[home].name} base`;
    if (gap(near.def, at) < 85) return near.def.name;
    return beltAt(at.x, at.z) ?? 'Open space';
  }
  /** What a commander calls it. */
  describe(ship: ShipEntity): string {
    const { kind, def, moon } = ship.craft!;
    if (kind === 'wild') return def.name;
    if (kind === 'refinery') return `refinery at ${this.moon(moon!).def.name}`;
    if (kind === 'turret' || kind === 'miner') {
      const [near] = this.moons.filter((m) => gap(m.def, ship.position) < 85);
      return near ? `${def.name.toLowerCase()} at ${near.def.name}` : def.name.toLowerCase();
    }
    return def.name.toLowerCase();
  }

  /** The same for the goal of an attack. */
  goalName(ship: ShipEntity): string {
    const name = this.describe(ship);
    return ship.craft!.kind === 'wild' || name.includes(' at ') ? name : `enemy ${name}`;
  }

  rocksNear({ x, z }: Spot): Asteroid[] {
    return this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? NONE;
  }
  /** A moon or a belt is in the way of a shot. */
  blocked(from: Spot, to: Spot): boolean {
    return walled(from, to) || this.moons.some(({ def, rim }) => crosses(from, to, def, rim - 2));
  }
  /** How far to turn aside so as not to run into a belt, a moon or a station. */
  pastMoons(from: Spot, heading: number, far: number, room: number): number {
    let goal: Spot = { x: from.x + Math.sin(heading) * far, z: from.z + Math.cos(heading) * far };
    let around = 0;
    const turn = nextTurn(from, goal);
    if (turn !== goal) {
      around = wrap(bearing(from, turn) - heading);
      [goal, heading, far] = [turn, heading + around, gap(from, turn)];
    }
    let aside = 0;
    let nearest = Math.min(140, far);
    this.bulky.forEach(({ x, z, radius }) => {
      const dx = x - from.x;
      const dz = z - from.z;
      if (Math.abs(dx) > 220 || Math.abs(dz) > 220) return;
      const ahead = dx * Math.sin(heading) + dz * Math.cos(heading);
      const side = dx * Math.cos(heading) - dz * Math.sin(heading);
      const wide = radius + room;
      if (Math.hypot(goal.x - x, goal.z - z) < wide) return; // that is where it is going
      if (ahead < 0 || ahead - wide > nearest || Math.abs(side) > wide) return;
      const away = Math.hypot(dx, dz);
      nearest = ahead - wide;
      const edge = Math.asin(Math.min(1, wide / Math.max(away, wide)));
      aside = -Math.sign(side || 1) * Math.max(0.05, edge - Math.abs(Math.atan2(side, ahead)) + 0.05);
    });
    return around + aside;
  }
  /** Nobody gets into the rock: it takes the speed towards it and leaves the rest. */
  keepOut(ship: ShipEntity, room: number) {
    const { x, z } = ship.position;
    if (!nearRock(x, z, room)) return;
    const inside = room - rockGap(x, z);
    const way = awayFromRock(x, z);
    ship.position.x += way.x * inside;
    ship.position.z += way.z * inside;
    const { linearVelocity: v } = ShipFlightController.getFlightState(ship);
    const into = v.x * way.x + v.z * way.z;
    if (into >= 0) return;
    v.x -= way.x * into;
    v.z -= way.z * into;
  }
  /** Which way leads to a goal, around the moons. */
  wayPast(from: Spot, to: Spot, room: number): number {
    const way = bearing(from, to);
    return way + this.pastMoons(from, way, gap(from, to), room);
  }
  bend = (heading: number, far: number): number => {
    const { ship } = this.me;
    return around(ship, this.rocksNear(ship.position), heading, far) || this.pastMoons(ship.position, heading, far, 9);
  };

  // ---------------------------------------------------------------- Ships come and go

  add(kind: CraftKind, side: Side, at: Spot, heading: number): ShipEntity {
    const ship = buildCraft(`${side}_${kind}_${++this.serial}`, kind, side, at, heading, this.commanders[side].armourUp);
    this.crafts[side].push(ship);
    this.byId.set(ship.id, ship);
    this.engine?.enemies.push(ship);
    return ship;
  }

  /** For the camps: one of them is there, or gone. */
  meet(ship: ShipEntity) {
    this.byId.set(ship.id, ship);
    if (this.engine && !this.engine.enemies.includes(ship)) this.engine.enemies.push(ship);
  }
  part(ship: ShipEntity) {
    const { creature, siege } = ship.mob!.def;
    this.byId.delete(ship.id);
    if (this.near(ship.position)) {
      this.noise(ship.position, 'boom', 0.09, () => this.engine.destroyMob(ship, creature && !ship.craft!.def.name.includes('Colossus')));
      if (siege) [-1, 1].forEach((way) => this.engine.emitEffect({ kind: 'explosion', size: 3.4, position: { x: ship.position.x + way * roll(2, 5), y: roll(0, 2), z: ship.position.z + roll(-4, 4) } }));
      if (ship.craft!.def.size === 'large') this.collapse(ship);
    }
    this.lostSight(ship);
  }
  /** Nobody can go on fighting it. */
  lostSight(ship: ShipEntity) {
    this.heroes.forEach((hero) => hero.ship.targetId === ship.id && this.nextTarget(hero));
  }

  /** A drone flies off when its time is over. */
  retire(ship: ShipEntity) {
    const side = this.sideOf(ship);
    ship.hull = 0;
    ship.isDestroyed = true;
    this.crafts[side] = this.crafts[side].filter((s) => s !== ship);
    this.byId.delete(ship.id);
    this.flash({ kind: 'bloom', position: { ...ship.position, y: 1 }, color: '#9fe8ff', size: 3 });
    this.lostSight(ship);
  }

  private lose(ship: ShipEntity, by?: Hero) {
    const craft = ship.craft!;
    const { kind, def, station } = craft;
    const side = this.sideOf(ship);
    ship.hull = 0;
    ship.isDestroyed = true;
    this.crafts[side] = this.crafts[side].filter((s) => s !== ship);
    this.byId.delete(ship.id);
    this.fleetOf.delete(ship);
    const commander = this.commanders[side];
    commander.lost[kind] = (commander.lost[kind] ?? 0) + 1;
    if (this.near(ship.position)) {
      if (station) this.collapse(ship);
      else this.noise(ship.position, 'boom', 0.09, () => this.engine.destroyMob(ship, false));
    }
    if (kind === 'refinery') {
      const moon = this.moon(craft.moon!);
      if (moon.refinery === ship) moon.refinery = null;
    }

    // Whoever was close by on the other side learns from it, and a hero who helped gets the bounty
    const share = craft.built < 1 ? 0.5 : 1;
    this.heroesOf(otherSide(side)).forEach((hero) => {
      const helped = hero === by || this.time - (craft.hurtBy.get(hero.ship.id) ?? -99) < WAR.assist;
      const close = helped || gap(hero.ship.position, ship.position) < WAR.xpReach;
      if (!close) return;
      // Whoever stands up for a station of their own learns more from it
      const guard = !station && this.crafts[hero.side].some((s) => s.craft!.station && gap(s.position, ship.position) < REWARD.defence.reach);
      this.teach(hero, Math.round(def.xp * share * (guard ? 1 + REWARD.defence.more : 1)), ship.position);
      this.pay(hero, Math.round(def.cost * share * (hero === by ? 0.4 : helped ? 0.28 : 0.1) * (helped ? 1 + hero.effects.loot : 1)), ship.position);
      if (hero === by) this.downed(hero);
    });
    if (station) {
      this.tell(side, `We lost the ${this.describe(ship)}.`, true);
      this.tell(otherSide(side), `The enemy ${this.describe(ship)} is gone.`);
    }
    if (kind === 'command') this.end(otherSide(side));
    this.lostSight(ship);
  }

  private collapse(ship: ShipEntity) {
    const { room } = ship.craft!.def;
    this.engine.destroyMob(ship, false);
    for (let i = 0; i < Math.round(room / 4); i++) {
      const way = Math.random() * Math.PI * 2;
      const out = room * Math.random() * 0.8;
      this.engine.emitEffect({ kind: 'explosion', size: room * roll(0.18, 0.4), position: { x: ship.position.x + Math.sin(way) * out, y: roll(-2, 5), z: ship.position.z + Math.cos(way) * out } });
    }
  }

  private end(winner: Side) {
    if (this.result) return;
    this.command[otherSide(winner)] = null;
    this.result = { won: winner === 'tide', minutes: this.time / 60 };
    this.revision++;
    if (this.result.won) soundManager.playContractDone();
    else soundManager.playHorn();
  }

  // ---------------------------------------------------------------- Damage

  /** Ships shoot: bolts and torpedoes fly, a beam is there at once. */
  discharge(from: ShipEntity, gun: Gun, foe: ShipEntity) {
    const craft = from.craft!;
    const side = this.sideOf(from);
    const { bolt, beam, torpedo } = FLEETS[side];
    const power = this.commanders[side].gunsUp * craft.lead * (gun.against?.[foe.craft?.def.size ?? 'medium'] ?? 1);
    const at = muzzle(from, foe.position);
    const near = this.near(from.position) || this.near(foe.position);
    if (gun.kind === 'beam') {
      const wall = this.wallBetween(side, at, foe.position);
      if (wall) {
        this.ray(from, at, wall.spot, beam, 1, 0.5, 'phaser');
        wall.by.take(gun.damage * power, wall.spot, from);
        return;
      }
      const impact = SpaceCombatEngine.getTargetImpactPoint(foe, { x: at.x, y: 0, z: at.z });
      const id = this.beam(from, foe, beam, craft.station ? 1.5 : craft.def.size === 'large' ? 1.3 : 0.9, 0.7, 'phaser');
      if (near) this.noise(from.position, 'beam', 0.16, () => soundManager.playPhaserBeam(beam));
      this.strike(from, foe, gun.damage * power, impact, id);
      return;
    }
    if (gun.kind === 'torpedo') {
      const way = bearing(from.position, foe.position);
      const speed = 23;
      const turn = from.rotation.y + clamp(wrap(way - from.rotation.y), -0.5, 0.5);
      this.engine.projectiles.push({
        ...this.shot(from, foe, at, turn, speed, torpedo), damage: gun.damage * power, isTorpedo: true, weaponType: 'photon_torpedo', homing: foe.craft?.station ? 1 : 0.32, lifetime: (gun.reach + 14) / speed, scale: 1.5,
      });
      if (near) this.noise(from.position, 'torpedo', 0.2, () => soundManager.playTorpedoLaunch());
      return;
    }
    const shots = gun.shots ?? 1;
    const speed = 78;
    const { x, z } = foe.craft?.station ? { x: 0, z: 0 } : ShipFlightController.getFlightState(foe).linearVelocity;
    for (let i = 0; i < shots; i++) {
      const start = { x: at.x + roll(-1, 1) * craft.def.room * 0.25, z: at.z + roll(-1, 1) * craft.def.room * 0.25 };
      const time = gap(start, foe.position) / speed + i * 0.1;
      const aim = { x: foe.position.x + x * time, z: foe.position.z + z * time };
      this.engine.projectiles.push({
        ...this.shot(from, foe, start, bearing(start, aim), speed, bolt), damage: (gun.damage * power) / shots, isTorpedo: false, isPulse: true, weaponType: 'phaser_beam', launchDelay: i * 0.1, lifetime: (gun.reach + 30) / speed + i * 0.1,
      });
    }
    if (near) this.noise(from.position, 'bolt', 0.11, () => soundManager.playPhaserBeam(bolt));
  }

  private shot(from: ShipEntity, foe: ShipEntity, at: Spot, way: number, speed: number, color: string) {
    return {
      id: `war_${++this.serial}`, ownerId: from.id, targetId: foe.id, position: { x: at.x, y: 0, z: at.z }, velocity: { x: Math.sin(way) * speed, y: 0, z: Math.cos(way) * speed },
      color, hasLaunched: false, own: true,
    } satisfies Partial<Projectile>;
  }

  /** The shots of the fleets. A bolt is meant for one ship, a torpedo hits whoever is in its way. */
  fly(shot: Projectile, dt: number): boolean {
    const target = this.find(shot.targetId);
    if (shot.bow) return this.flyBow(shot, dt, target);
    const by = shot.straight && this.heroOf(shot.ownerId);
    if (by) return flyStraight(this, shot, dt, by.side, (mark, from) => {
      const impact = SpaceCombatEngine.getTargetImpactPoint(mark, { ...from, y: 0 });
      this.engine.createImpactSparks(impact, shot.color, 10);
      this.hit(by, mark, shot.damage, 'drone_shot', impact, 0.4, undefined, from);
    });
    const v = shot.velocity;
    const from = { ...shot.position };
    if (shot.homing && target) {
      const speed = Math.hypot(v.x, v.z);
      const now = Math.atan2(v.x, v.z);
      const next = now + clamp(wrap(bearing(from, target.position) - now), -shot.homing * dt, shot.homing * dt);
      v.x = Math.sin(next) * speed;
      v.z = Math.cos(next) * speed;
    }
    shot.position.x += v.x * dt;
    shot.position.z += v.z * dt;
    const owner = this.byId.get(shot.ownerId);
    const side: Side = shot.ownerId.startsWith('tide') ? 'tide' : 'cinder';
    const marks = shot.isTorpedo ? this.foesNear(side, shot.position, 26) : target ? [target] : [];
    for (const mark of marks) {
      const model = mark.shipClass.modelType;
      const up = SIDES.some((s) => mark.shields[s].current > 0);
      const radius = (up ? ShipModelBuilder.getShieldRadius(model) : ShipModelBuilder.getHullRadius(model)) + (shot.isTorpedo ? 0.3 : 0.9);
      if (!crosses(from, shot.position, mark.position, radius)) continue;
      const shooter = owner ?? { ...mark, id: shot.ownerId, team: TEAM[side], craft: undefined, position: { ...from, x: from.x - v.x, z: from.z - v.z } };
      this.strike(shooter as ShipEntity, mark, shot.damage, SpaceCombatEngine.getTargetImpactPoint(mark, from), undefined, from);
      if (shot.isTorpedo && this.near(shot.position)) this.engine.emitEffect({ kind: 'bloom', position: { ...shot.position, y: 1 }, color: shot.color, size: 4.5 });
      return true;
    }
    if (nearRock(shot.position.x, shot.position.z, -1)) {
      this.fizzle(shot.position, null);
      return true;
    }
    return shot.isTorpedo && this.moons.some(({ def, rim }) => gap(def, shot.position) < rim - 2);
  }

  /** The missiles of a hero. They only hit the ship that they were meant for. */
  launch(shooter: ShipEntity, weapon: Weapon, damage: number, target: ShipEntity) {
    this.engine.projectiles.push(...salvo(shooter, weapon, target, damage, `war_${++this.serial}`));
  }
  /** A torpedo that a hero sends off without a target. It flies straight on, see `flyStraight`. */
  shoot(shot: Pick<Projectile, 'ownerId' | 'position' | 'velocity' | 'damage' | 'launchDelay' | 'lifetime'>) {
    this.engine.projectiles.push({ ...shot, id: `war_${++this.serial}`, targetId: null, weaponType: 'photon_torpedo', isTorpedo: true, hasLaunched: false, color: '#5be58c', scale: 0.7, own: true, straight: true });
  }
  private flyBow(shot: Projectile, dt: number, target: ShipEntity | undefined): boolean {
    if (!shot.hasLaunched && (shot.launchDelay = (shot.launchDelay ?? 0) - dt) > 0) return false;
    shot.hasLaunched = true;
    const hero = this.heroOf(shot.ownerId);
    const from = { ...shot.position };
    const there = flyMissile(shot, dt, hero?.ship.weapons.find((w) => w.type === shot.weaponType && w.bends)?.bends?.speed ?? 40, target);
    if (there && hero && target && !target.isDestroyed) {
      const impact = SpaceCombatEngine.getTargetImpactPoint(target, { ...from, y: 0 });
      this.engine.createImpactSparks(impact, shot.color, 10);
      this.hit(hero, target, shot.damage, shot.weaponType, impact, 0.4, undefined, from);
    } else if (there || (shot.bow!.at < 0.96 && this.blocked(from, shot.position))) this.fizzle(shot.position, null);
    else return false;
    return true;
  }

  // ---------------------------------------------------------------- Walls of light, and ships that are thrown about

  /** The wall of a Rampart that stops something from this side on its way. */
  stopMissile(hero: Hero, from: Spot, to: Spot, damage: number) {
    const wall = this.wallBetween(hero.side, from, to);
    if (!wall) return false;
    wall.by.take(damage * hero.damage, wall.spot, hero.ship);
    return true;
  }

  private wallBetween(side: Side | 'wild', from: Spot, to: Spot): { by: Rampart; spot: Spot } | null {
    for (const { tricks, side: own } of this.heroes) {
      const spot = own !== side && tricks instanceof Rampart && tricks.meets(from, to);
      if (spot) return { by: tricks as Rampart, spot };
    }
    return null;
  }
  /** Everything that flies into a belt or the wall of a Rampart ends there. */
  private stopShots() {
    this.engine.projectiles = this.engine.projectiles.filter((shot) => {
      if (shot.own || !shot.hasLaunched || !nearRock(shot.position.x, shot.position.z, -1)) return true;
      this.fizzle(shot.position, null);
      if (shot.isTorpedo && this.near(shot.position)) this.engine.emitEffect({ kind: 'bloom', position: { ...shot.position, y: 1 }, color: shot.color, size: 6 });
      return false;
    });
    if (!this.heroes.some((h) => h.tricks instanceof Rampart && h.tricks.wall)) return;
    this.engine.projectiles = this.engine.projectiles.filter((shot) => {
      const before = this.flown.get(shot);
      this.flown.set(shot, { x: shot.position.x, z: shot.position.z });
      if (!before) return true;
      const hero = this.heroOf(shot.ownerId);
      const side = hero?.side ?? (shot.ownerId.startsWith('tide') ? 'tide' : shot.ownerId.startsWith('cinder') ? 'cinder' : 'wild');
      const wall = this.wallBetween(side, before, shot.position);
      if (!wall) return true;
      const plasma = hero && shot.isTorpedo && !shot.straight;
      wall.by.take(shot.damage * (hero?.damage ?? 1) * (plasma ? PLASMA : 1), wall.spot, this.find(shot.ownerId));
      return false;
    });
  }
  fizzle(at: Spot, text: string | null) {
    if (!this.near(at)) return;
    this.engine.createImpactSparks({ x: at.x, y: 1, z: at.z }, '#8ff7e0', 7);
    this.noise(at, 'shield', 0.13, () => soundManager.playShieldHit());
    if (text && Math.random() < 0.5) this.say({ x: at.x, y: 3, z: at.z }, text, 'note');
  }
  /** Throws a ship this far. */
  fling(ship: ShipEntity, way: number, metres: number, seconds: number) {
    const heavy = ship.craft?.def.size === 'large' ? (ship.mob ? 0 : 0.5) : 1;
    const speed = (metres * heavy) / seconds;
    this.flung.push({ ship, x: Math.sin(way) * speed, z: Math.cos(way) * speed, left: seconds });
  }
  private flyOff(dt: number) {
    this.flung.forEach((f) => {
      const step = Math.min(dt, f.left);
      f.ship.position.x += f.x * step;
      f.ship.position.z += f.z * step;
      f.left -= dt;
    });
    this.flung = this.flung.filter((f) => f.left > 0 && !f.ship.isDestroyed);
  }
  /** Its engines are out for a moment. Wild ones only lose their footing. */
  stall(ship: ShipEntity, seconds: number) {
    if (ship.craft) {
      if (!ship.mob) ship.craft.stalled = Math.max(ship.craft.stalled, seconds);
    } else ShipFlightController.applyEngineInhibitor(ship, seconds);
  }
  /** Everybody hurts it more for a while. */
  expose(ship: ShipEntity, more: number, seconds: number) {
    this.exposed.set(ship.id, { more, until: this.time + seconds });
  }
  exposedBy(ship: ShipEntity): number {
    const { more = 0, until = 0 } = this.exposed.get(ship.id) ?? {};
    return until > this.time ? more : 0;
  }

  /** Damage from a ship or station of the fleets. */
  private strike(from: ShipEntity, target: ShipEntity, amount: number, impact: { x: number; y: number; z: number }, beamId?: string, origin: Spot = from.position) {
    if (target.isDestroyed) return;
    const hero = this.heroOf(target);
    if (hero) amount *= this.shelterOf(hero);
    if (from.mob && this.blockedFor(from, target, amount, beamId)) return;
    const got = this.wound(target, amount * roll(0.93, 1.07), origin, impact, { beamId, duration: beamId ? 0.7 : 0.4 });
    if (target.mob) this.camps.felt(target, from, got);
    if (hero) this.throwBack(hero, from, got.shield + got.hull);
    if (hero && target.hull <= 0) this.fall(hero, from);
    else if (target.mob && target.hull <= 0) this.camps.lost(target, from);
    else if (target.craft && target.hull <= 0) this.lose(target);
  }

  /** Reflective plating, and a Rampart that draws fire: a part of every hit goes back to where it came from. */
  private throwBack(hero: Hero, from: ShipEntity, dealt: number) {
    const share = hero.effects.reflect + drawBack(hero);
    const real = this.find(from.id);
    if (!share || dealt < 1 || !real || real.team === hero.ship.team || real.mob?.mode === 'return') return;
    const other = this.heroOf(real);
    if (other?.phased) return;
    const got = this.wound(real, dealt * share, hero.ship.position, SpaceCombatEngine.getTargetImpactPoint(real, hero.ship.position), {});
    hero.dealt += got.shield + got.hull;
    real.craft?.hurtBy.set(hero.ship.id, this.time);
    if (hero === this.me && this.time > this.thrown) {
      this.thrown = this.time + 0.5;
      this.say(real.position, `${Math.round(got.shield + got.hull)} thrown back`, 'note');
    }
    if (real.mob) this.camps.felt(real, hero.ship, got);
    if (real.hull > 0) return;
    if (other) this.fall(other, hero.ship);
    else if (real.mob) this.camps.lost(real, hero.ship);
    else this.lose(real, hero);
  }

  /** A wall in between takes a hit that is there at once. Whatever flies is stopped on its way. */
  private blockedFor(from: ShipEntity, target: ShipEntity, amount: number, beamId?: string): boolean {
    const wall = this.wallBetween(from.mob ? 'wild' : this.sideOf(from), from.position, target.position);
    if (!wall) return false;
    const beam = beamId && this.engine.beamEffects.find((b) => b.id === beamId);
    if (beam) Object.assign(beam, { targetId: undefined, targetPos: { x: wall.spot.x, y: 0, z: wall.spot.z }, direct: true });
    wall.by.take(amount, wall.spot, from);
    return true;
  }

  /** A big announced hit from one of the wild ones. It knocks a part out if it gets through the shield. */
  bash(from: ShipEntity, target: ShipEntity, damage: number, part?: Part) {
    const side = SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, from.position);
    if (this.blockedFor(from, target, damage)) return;
    this.strike(from, target, damage, SpaceCombatEngine.getTargetImpactPoint(target, from.position));
    const hero = this.heroOf(target);
    if (hero === this.me) this.say(target.position, `-${Math.round(damage)}`, 'hurt');
    if (!part || target.isDestroyed || target.shields[side].current > 0) return;
    if (target.craft) {
      if (part === 'engines') target.craft.stalled = PART_TUNING.ours.time;
      return;
    }
    hero!.hurt[part] = PART_TUNING.ours.time;
    target.subsystems[part] = PART_TUNING.ours[part];
    if (hero !== this.me) return;
    soundManager.playBreach();
    this.say({ ...target.position, y: 5 }, `${PART_NAMES[part]} hit!`, 'hurt');
  }

  private shelterOf(hero: Hero): number {
    if (hero.phased > 0) return 0;
    return (hero.tricks instanceof Kestrel ? hero.tricks.protection : 1)
      * (hero.tricks instanceof Rampart && hero.tricks.wall ? 1 - WALL.shelter : 1) * (hero.rally > 0 ? 1 - HERO.rally.shelter : 1) * (this.camps.shining(hero.side) ? 1 - COLOSSUS.light.shelter : 1)
      * passiveShelter(hero) * drawShelter(hero) * domeOver(this, hero.side, hero.ship.position);
  }

  /** Takes it off the side of the shield that was hit, and what is left over off the hull. Returns how much of each. */
  private wound(
    target: ShipEntity, amount: number, origin: Spot, impact: { x: number; y: number; z: number },
    { beamId, duration = 0.4, shield: onShield = 1, hull: onHull = 1 }: { beamId?: string; duration?: number; shield?: number; hull?: number }
  ): { shield: number; hull: number; side: ShieldArcKey } {
    const { craft } = target;
    const side = SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, { x: origin.x, y: 0, z: origin.z });
    amount *= 1 + this.exposedBy(target);
    if (craft) {
      craft.lastHit = this.time;
      amount *= craft.shelter * (craft.built < 1 ? 1.5 : 1) * (target.mob ? this.camps.soft(target, side) : 1);
      // The longer the war, the weaker the command stations
      if (craft.kind === 'command') amount *= this.siege.weakness;
    } else {
      const hero = this.heroOf(target);
      if (hero) hero.lastHit = this.time;
    }
    const arc = target.shields[side];
    noteHit(target, side);
    const near = this.near(target.position);
    let onto = 0;
    let rest = amount;
    if (arc.current > 0) {
      onto = Math.min(arc.current, amount * onShield);
      arc.current -= onto;
      rest = amount - onto / onShield;
      if (arc.current <= 0 && !craft) this.rescue(this.heroOf(target), side);
      if (near) {
        this.engine.shieldImpacts.push({ id: `shield_impact_${++this.serial}`, shipId: target.id, position: impact, arc: side, intensity: 1, duration, beamId });
        this.engine.createImpactSparks(impact, '#38bdf8', 6);
        this.noise(target.position, 'shield', 0.13, () => soundManager.playShieldHit());
      }
    }
    const base = craft?.kind === 'command';
    const hull = base ? this.siege.hold(target, rest * onHull) : rest * onHull;
    if (hull > 0) {
      target.hull -= hull;
      if (base) this.siege.struck(target);
      if (!craft) this.beat(this.heroOf(target));
      if (!craft) this.slip(this.heroOf(target));
      if (near) {
        this.engine.createImpactSparks(impact, '#ff9a3c', 7, 'hull');
        this.noise(target.position, 'hull', 0.13, () => soundManager.playHullImpact());
      }
    }
    return { shield: onto, hull: Math.max(0, hull), side };
  }

  /** The emergency capacitor: a side of the shield that collapses comes right back. */
  private rescue(hero: Hero | undefined, side: ShieldArcKey) {
    if (!hero?.effects.rescue || hero.rescueWait > 0) return;
    const { ship, effects } = hero;
    hero.rescueWait = effects.rescueWait;
    ship.shields[side].current = ship.shields[side].max * effects.rescue;
    this.flash({ kind: 'mend', position: { ...ship.position }, color: '#5cc8ff' });
    if (hero !== this.me) return;
    this.say({ ...ship.position, y: 4 }, 'Emergency capacitor', 'heal');
    soundManager.playAbilityUse();
  }
  /** The Glass Heart. */
  private beat(hero: Hero | undefined) {
    if (!hero?.effects.heart || hero.heartWait > 0) return;
    const { ship } = hero;
    if (ship.hull <= 0 || ship.hull > ship.maxHull * RELIC.low) return;
    hero.heartWait = RELIC.heartWait;
    ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * hero.effects.heart);
    this.flash({ kind: 'mend', position: { ...ship.position }, color: '#7dffb0' });
    if (hero === this.me) this.say({ ...ship.position, y: 4 }, 'Glass Heart', 'heal');
  }

  /** The phase drive: once the hull is hit, the ship is gone for a moment. */
  private slip(hero: Hero | undefined) {
    if (!hero?.effects.phase || hero.phaseWait > 0 || hero.ship.hull <= 0) return;
    const { ship, effects } = hero;
    hero.phaseWait = effects.phaseWait;
    hero.phased = effects.phase;
    this.flash({ kind: 'bloom', position: { ...ship.position, y: 1 }, color: '#b79cff', size: 7 });
    if (hero === this.me) this.say({ ...ship.position, y: 4 }, 'Phase drive', 'heal');
    this.heard(ship.position, () => soundManager.playAbilityUse());
  }
  /** Stall rounds: a hit on a bare hull stops the engines. */
  private stop(hero: Hero, target: ShipEntity) {
    const { craft, mob } = target;
    if (!hero.effects.stall || hero.stallWait > 0 || craft?.station) return;
    if (mob ? !this.camps.cripple(target, 'engines') : craft && craft.stalled > 0) return;
    hero.stallWait = hero.effects.stall;
    if (craft) craft.stalled = 5;
    else if (!mob) ShipFlightController.applyEngineInhibitor(target, 2.5);
    this.engine.emitEffect({ kind: 'sparks', position: { ...target.position }, color: '#ffc861', count: 22, surface: 'hull' });
    if (hero === this.me) this.say({ ...target.position, y: 4 }, 'Engines down', 'crit', '#ffc861');
  }

  /** Every shot of a hero passes through here. */
  interceptDamage(
    engine: SpaceCombatEngine, shooter: ShipEntity, target: ShipEntity, raw: number, weapon: string,
    at: { x: number; y: number; z: number } | undefined, duration: number, beamId?: string
  ): boolean {
    const hero = this.heroOf(shooter);
    if (hero) this.hit(hero, target, raw, weapon, at, duration, beamId, shooter.position);
    else if (shooter.mob) {
      this.strike(shooter, target, raw, at ?? SpaceCombatEngine.getTargetImpactPoint(target, shooter.position));
      if (target === this.me.ship) this.say(target.position, `-${Math.round(raw * this.shelterOf(this.me))}`, 'hurt');
    }
    return true;
  }

  /** Returns the damage that it did. */
  hit(
    hero: Hero, target: ShipEntity, raw: number, weapon: string, at?: { x: number; y: number; z: number }, duration = 0.4, beamId?: string, origin: Spot = hero.ship.position
  ): number {
    if (target.isDestroyed) return 0;
    const { craft, mob } = target;
    if (mob?.mode === 'return') {
      if (hero === this.me && Math.random() < 0.4) this.say(target.position, 'Evades', 'note');
      return 0;
    }
    const foe = this.heroOf(target);
    const mine = weapon === 'torpedo_photon';
    const { against } = hero.ship.weapons.find((w) => w.type === weapon && w.against) ?? {};
    const plasma = weapon.includes('torpedo') && !mine && !against;
    const big = craft?.def.size === 'large' || craft?.station;
    let [shield, hull] = [1, 1];
    if (plasma) ({ shield, hull } = PLASMA_ON);
    const battery = hero.tricks instanceof Kestrel && (weapon === 'heavy_cannon' || weapon === 'phaser_beam') ? hero.tricks : null;
    if (battery) [shield, hull] = weapon === 'heavy_cannon' ? [0.65, 1.4] : [1.15, 0.9];
    if (against) ({ shield, hull } = against);
    if (weapon === 'piercing_bomb') hull = 1.5;
    if (weapon === 'drone_shot') ({ shield, hull } = VOLLEY.on);
    let amount = raw * hero.damage * roll(0.95, 1.05) * (plasma ? PLASMA : 1);
    if (hero.surge > 0) amount *= 1 + SKILL.surge[hero.ranks.special];
    if (hero.rally > 0) amount *= 1 + HERO.rally.damage[hero.ranks.rally - 1];
    if (this.camps.shining(hero.side)) amount *= 1 + COLOSSUS.light.damage;
    if (craft?.station) amount *= ON_STATIONS;
    if (big) amount *= 1 + hero.effects.siege;
    amount *= passivePower(hero, target);
    if (hero.drawn && hero.drawn.until > this.time && hero.drawn.to !== target && !hero.drawn.to.isDestroyed) amount *= 0.5;
    if (foe) amount *= this.shelterOf(foe);
    if (hero.tricks) amount *= hero.tricks.power(target);
    if ((beamId || weapon === 'lance') && this.blockedFor(hero.ship, target, amount, beamId)) {
      hero.lastShot = this.time;
      return 0;
    }
    const impact = at ?? SpaceCombatEngine.getTargetImpactPoint(target, { ...origin, y: 0 });
    const got = this.wound(target, amount, origin, impact, { beamId, duration, shield, hull });
    const dealt = got.shield + got.hull;
    if (dealt > 0) battery?.lock(target);
    hero.lastShot = this.time;
    hero.dealt += dealt;
    craft?.hurtBy.set(hero.ship.id, this.time);
    if (hero === this.me) {
      this.say(target.position, `${Math.round(dealt)}`, got.hull > got.shield ? 'crit' : 'hit');
      if (mob?.def.sides && got.shield && !target.shields[got.side].current) this.opened(target);
    }
    if (mob) this.camps.felt(target, hero.ship, got);
    if (foe === this.me && dealt >= 1) this.say(target.position, `-${Math.round(dealt)}`, 'hurt');

    if (foe) this.throwBack(foe, hero.ship, dealt);
    if (hero.effects.twin && !ONCE.has(weapon) && dealt > 0) {
      const next = this.foesNear(hero.side, target.position, RELIC.twin).filter((s) => s !== target).sort((a, b) => gap(a.position, target.position) - gap(b.position, target.position))[0];
      if (next) {
        if (this.time > this.thrown) this.beam(target, next, '#ffe08a', 0.5, 0.35, 'phaser');
        this.hit(hero, next, raw * hero.effects.twin, 'twin');
      }
    }
    if (got.hull > 0 && target.hull > 0) this.stop(hero, target);
    if (against && weapon.includes('torpedo') && this.near(target.position)) {
      this.engine.emitEffect({ kind: 'bloom', position: { ...impact }, color: '#b6ffd0', size: got.hull > got.shield ? 7 : 3 });
    }
    if (plasma) {
      const burst = 11 + raw / 90;
      this.engine.emitEffect({ kind: 'bloom', position: { ...impact }, color: '#ffb84d', size: burst * 0.55 });
      for (const enemy of this.heroesOf(otherSide(hero.side))) {
        enemy.air?.blast(target.position, burst, raw * PLASMA * 0.5);
        enemy.tricks?.blast(target.position, burst, raw * PLASMA * 0.5);
      }
      this.foesNear(hero.side, target.position, burst).filter((s) => s !== target).forEach((s) => this.hit(hero, s, raw * PLASMA * 0.5, 'splash'));
    }
    if (hero.setup.classId === 'sanctuary_support' && weapon === 'phaser_beam') this.drain(hero, target, raw, dealt);
    if (target.isDestroyed || target.hull > 0) return dealt;
    if (mob) this.camps.lost(target, hero.ship);
    else if (craft) this.lose(target, hero);
    else if (foe) this.fall(foe, hero.ship);
    return dealt;
  }

  /** A side of a wild one is without its shield. */
  private opened(ship: ShipEntity) {
    if (this.me.ship.targetId !== ship.id) return;
    this.engine.emitEffect({ kind: 'sparks', position: { ...ship.position }, color: '#8fd8ff', count: 16, surface: 'energy' });
    soundManager.playFaceBreak();
  }

  private repair(hero: Hero, amount: number) {
    const { ship } = hero;
    const got = Math.min(ship.maxHull - ship.hull, amount);
    if (got <= 0) return;
    ship.hull += got;
    hero.back += got;
  }

  /** The beam of a Solace feeds its shields and jumps on to others. */
  private drain(hero: Hero, struck: ShipEntity, raw: number, dealt: number) {
    const restored = DirectionalShieldSystem.restoreShields(hero.ship, dealt * 0.3);
    if (restored < 1) this.repair(hero, dealt * 0.15);
    const done = new Set([struck.id]);
    let from = struck;
    for (let jump = 0; jump < 2; jump++) {
      const next = this.foesNear(hero.side, from.position, 26).filter((s) => !done.has(s.id)).sort((a, b) => gap(a.position, from.position) - gap(b.position, from.position))[0];
      if (!next) return;
      done.add(next.id);
      this.engine.beamEffects.push({
        id: `beam_chain_${++this.serial}`, targetId: next.id, sourcePos: { ...from.position }, targetPos: { ...next.position }, color: '#5ef0c0', thickness: 0.8, duration: 0.5, maxDuration: 0.5, style: 'siphon', direct: true,
      });
      this.hit(hero, next, raw * 0.6, 'chain');
      from = next;
    }
  }

  /** The engine destroys heroes only by their own plasma. */
  saves(ship: ShipEntity): boolean {
    return !!ship.craft;
  }

  private fall(hero: Hero, by: ShipEntity) {
    const { ship } = hero;
    if (ship.isDestroyed) return;
    ship.hull = 0;
    ship.isDestroyed = true;
    hero.gone = 0;
    hero.deaths++;
    hero.rally = hero.surge = hero.phased = 0;
    endUltimate(hero);
    hero.air?.lose();
    hero.works?.lose();
    hero.tricks?.lose();
    this.engine.emitEffect({ kind: 'explosion', position: { ...ship.position }, size: 8, shipId: ship.id });
    this.noise(ship.position, 'boom', 0, () => soundManager.playExplosion());
    const winners = this.heroesOf(otherSide(hero.side)).filter((h) => h.ship === by || gap(h.ship.position, ship.position) < WAR.xpReach);
    const bounty = bountyOn(hero);
    winners.forEach((h) => {
      const { xp, credits } = prizeFor(h, hero, h.ship === by);
      this.teach(h, xp, ship.position);
      this.pay(h, Math.round(credits * (1 + h.effects.loot)), ship.position);
      if (h.ship === by) this.downed(h);
      if (h === this.me && bounty) this.say({ ...ship.position, y: 7 }, 'Bounty', 'crit', '#ffd98a');
    });
    hero.streak = 0;
    this.heroes.forEach((h) => h.ship.targetId === ship.id && this.nextTarget(h));
    if (hero === this.me) this.show('Your ship was lost', 'You launch again from the command station', '#ff8d7a', 4);
    else if (hero.side === 'tide') this.tell('tide', `We lost the ship of ${ship.name}. Back in ${Math.round(this.respawnTime(hero))} seconds.`, true);
    else this.show(`${ship.name} was shot down`, `Back in ${Math.round(this.respawnTime(hero))} s`, '#8ff7e0', 4);
    this.revision++;
  }
  /** A hero destroyed a ship of the other side. */
  downed(hero: Hero, wild = false) {
    if (!wild) {
      hero.kills++;
      hero.streak++;
      if (hero.streak === REWARD.bounty.from && this.rivals.includes(hero)) this.tell('tide', `${hero.ship.name} is on a streak. There is a bounty on that ship now.`);
    }
    const { crown } = hero.effects;
    if (crown) {
      this.commanders[hero.side].earn(crown);
      this.commanders[hero.side].note(crown, 'Pirate Crown', 'hero', hero.ship.position, this.placeOf(hero.ship.position));
    }
    if (hero.setup.classId === 'raider_magpie' && hero.tricks && hero.ranks.passive) {
      const sooner = PASSIVE.quick.sooner[hero.ranks.passive];
      hero.tricks.skillLeft = Math.max(0, hero.tricks.skillLeft - sooner);
      hero.tricks.specialLeft = Math.max(0, hero.tricks.specialLeft - sooner);
    }
  }
  respawnTime = (hero: Hero) => HERO.respawn + HERO.respawnLevel * hero.level;

  // ---------------------------------------------------------------- Heroes

  private home(hero: Hero) {
    const spot = this.commanders[hero.side].spot([roll(-16, 16), 58]);
    const { ship } = hero;
    ship.position.x = spot.x;
    ship.position.z = spot.z;
    ship.rotation.y = this.commanders[hero.side].facing;
    ship.speed = ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    ship.waypoint = null;
    ShipFlightController.initFlightState(ship);
  }

  private rewardFor(hero: Hero, amount: number) {
    if (!this.twinFangs) return amount;
    // Two captains earn independently, even when fighting the same target.
    return Math.round(amount * (hero === this.me ? 1.25 : this.level.skill));
  }

  teach(hero: Hero, xp: number, at: Spot) {
    if (!xp || hero.level >= HERO.maxLevel) return;
    xp = Math.round(this.rewardFor(hero, xp) * (1 + hero.effects.learn));
    const led = hero.ranks.rally;
    const up = learn(hero, xp);
    if (up && hero.works) this.commanders[hero.side].refit();
    if (hero !== this.me) return;
    this.say({ x: at.x, y: 3, z: at.z }, `+${xp} XP`, 'xp');
    this.revision++;
    if (!up) return;
    soundManager.playLevelUp();
    this.engine.emitEffect({ kind: 'levelUp', shipId: hero.ship.id });
    const { hull, shield, damage } = HERO;
    const gain = (share: number) => `${Math.round(share * 100)}%`;
    const stats = `Hull +${gain(hull)}, shields +${gain(shield)}, damage +${gain(damage)}`;
    const forged = hero.works ? `Your whole fleet is ${gain(this.commanders[hero.side].forge)} stronger now` : stats;
    if (hero.setup.plain) this.show(`Level ${hero.level}`, hero.ranks.rally > led ? `${stats}. Your Rally is ${led ? 'stronger' : 'ready, on R'}` : stats, '#ffe08a', 4);
    else if (hero.level === HERO.ultimate[0]) {
      this.show(`Level ${hero.level}: ${ULTIMATES[hero.setup.classId].name}`, 'Your ultimate is open. Learn it with 9, then use it with F', '#ffc24a', 7);
      soundManager.playHorn();
    } else if (HERO.ultimate.includes(hero.level)) this.show(`Level ${hero.level}`, `${forged}. Your ultimate can grow with 9`, '#ffc24a', 5);
    else if (hero.ranks.rally > led) this.show(`Level ${hero.level}`, hero.works ? `${forged}. Your refineries are cheaper now` : `${stats}. Your Rally is ${led ? 'stronger' : 'ready, on R'}`, '#ffe08a', 5);
    else this.show(`Level ${hero.level}`, `${forged}. Pick an upgrade below`, '#ffe08a', 4);
  }
  pay(hero: Hero, credits: number, at: Spot) {
    if (!credits) return;
    credits = this.rewardFor(hero, credits);
    if (hero.setup.classId === 'raider_magpie') credits = Math.round(credits * (1 + PASSIVE.quick.pay[hero.ranks.passive]));
    hero.credits += credits;
    if (hero === this.me) this.say({ x: at.x, y: 0.5, z: at.z }, `+${credits} credits`, 'loot');
  }

  /** Crystal arrives at a refinery. If a hero built it, the first load is an occasion, and so is the day when it has paid for itself. */
  shipment(refinery: ShipEntity | null, crystal: number) {
    const craft = refinery?.craft;
    if (!craft || craft.kind !== 'refinery') return;
    const before = craft.earned;
    craft.earned += crystal;
    const hero = craft.founder ? this.heroes.find((h) => h.ship.id === craft.founder) : undefined;
    if (!hero) return;
    const { cost } = craft.def;
    const { name } = this.moon(craft.moon!).def;
    const { first, repaid } = WORKS;
    if (!before) {
      this.teach(hero, first.xp, refinery.position);
      this.pay(hero, first.pay, refinery.position);
      if (hero !== this.me) return;
      this.show(`First crystal from ${name}`, `After ${cost} crystal your refinery has paid for itself`, '#8ff7e0', 6);
      this.flash({ kind: 'levelUp', shipId: hero.ship.id });
      soundManager.playContractDone();
      this.revision++;
    } else if (before < cost && craft.earned >= cost) {
      this.pay(hero, repaid, refinery.position);
      if (hero !== this.me) return;
      this.tell(hero.side, `Your refinery at ${name} has paid for itself. The rest is profit.`, true);
    }
  }

  /** The shop is at the command station, and a lost ship is fitted out there. */
  canBuy(hero: Hero = this.me) {
    return hero.docked || hero.ship.isDestroyed;
  }
  buy(hero: Hero, item: Item): boolean {
    const price = priceOf(hero.items, item);
    if ((item.only && !item.only.includes(hero.setup.classId)) || price === null || hero.credits < price || !this.canBuy(hero)) return false;
    hero.credits -= price;
    const have = hero.items.find((o) => o.id === item.id);
    if (have) have.grade++;
    else hero.items.push({ id: item.id, grade: 1 });
    tune(hero);
    this.revision++;
    if (hero === this.me) soundManager.playPickup();
    return true;
  }
  /** Half of the price comes back. */
  sell(hero: Hero, item: Item): boolean {
    const have = hero.items.find((o) => o.id === item.id);
    if (!have || !this.canBuy(hero)) return false;
    hero.credits += this.worthOf(item, have.grade);
    hero.items = hero.items.filter((o) => o !== have);
    tune(hero);
    this.revision++;
    return true;
  }
  /** The Relic Keepers are gone, and everybody who helped finds something. */
  grant(hero: Hero): Relic | null {
    const relic = nextRelic(hero);
    if (!relic) return null;
    hero.relics.push(relic.id);
    if (!hero.relic) this.carry(hero, relic.id);
    if (hero === this.me) {
      this.show(relic.name, hero.relic === relic.id ? relic.text : `${relic.text}. Swap your relics in the shop`, '#c9a8ff', 8);
      soundManager.playLevelUp();
    }
    this.revision++;
    return relic;
  }
  /** A ship carries one relic at a time. */
  carry(hero: Hero, id: string) {
    hero.relic = id;
    tune(hero);
    this.revision++;
  }
  worthOf = (item: Item, grade: number) => Math.round(item.prices.slice(0, grade).reduce((a, b) => a + b, 0) / 2);

  private updateHero(dt: number, hero: Hero) {
    const { ship } = hero;
    if (hero.gone >= 0 && ship.isDestroyed) {
      hero.gone += dt;
      if (hero.gone > this.respawnTime(hero) && this.command[hero.side]) this.revive(hero);
      return;
    }
    if (ship.isDestroyed) return;
    hero.credits += WAR.wage * dt;
    hero.rallyWait = Math.max(0, hero.rallyWait - dt);
    hero.rally = Math.max(0, hero.rally - dt);
    hero.surge = Math.max(0, hero.surge - dt);
    hero.phased = Math.max(0, hero.phased - dt);
    hero.phaseWait = Math.max(0, hero.phaseWait - dt);
    hero.stallWait = Math.max(0, hero.stallWait - dt);
    hero.rescueWait = Math.max(0, hero.rescueWait - dt);
    hero.heartWait = Math.max(0, hero.heartWait - dt);
    if (!this.result) stepUltimate(this, hero, dt);
    if (!this.result) hero.air?.update(dt);
    if (!this.result) hero.works?.update(dt);
    if (!this.result) hero.tricks?.step(dt);
    PARTS.forEach((part) => {
      if (hero.hurt[part] <= 0) return;
      hero.hurt[part] = Math.max(0, hero.hurt[part] - dt);
      if (!hero.hurt[part]) ship.subsystems[part] = 100;
    });

    const out = Math.hypot(ship.position.x, ship.position.z);
    if (out > WAR.edge) {
      ship.position.x *= WAR.edge / out;
      ship.position.z *= WAR.edge / out;
    }
    const base = this.command[hero.side];
    const { docked } = hero;
    hero.docked = !!base && gap(ship.position, base.position) < WAR.dock;
    if (docked !== hero.docked) this.revision++;
    hero.hidden = nearRock(ship.position.x, ship.position.z, WAR.shadow) && this.time - hero.lastShot > 3;
    hero.calm = this.time - Math.max(hero.lastHit, hero.lastShot) > WAR.calmAfter;
    const share = hero.docked && this.time - hero.lastHit > 1.5 ? WAR.dockRepair : 0;
    ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * (share + hero.effects.repair) * dt);
    if (hero.docked || hero.calm) {
      const fill = (hero.docked ? WAR.dockRepair : WAR.calmShield) * dt;
      Object.values(ship.shields).forEach((arc) => (arc.current = Math.min(arc.max, arc.current + arc.max * fill)));
    }
    if (hero.joining && hero === this.me) {
      // Somebody took the controls
      if (!ship.waypoint && !hero.jump.running && this.meetIn < 0.35) hero.joining = false;
      else if ((this.meetIn -= dt) <= 0) {
        this.meetIn = 0.4;
        this.follow(hero);
      }
    }
    const charge = ship.plasmaCharge;
    if (charge) charge.chargeTime = Math.min(charge.chargeTime, charge.maxChargeTime);

    runJump(dt, this.engine, ship, hero.jump, {
      calm: hero.calm,
      close: () => this.armedNear(hero, WAR.wary),
      clear: (way) => !around(ship, this.rocksNear(ship.position), way, 60) && !this.pastMoons(ship.position, way, 60, 9),
      way: () => (ship.waypoint ? this.wayPast(ship.position, ship.waypoint, 10) : 0),
      heard: hero === this.me,
    });
  }

  private armedNear(hero: Hero, reach: number) {
    const { position, waypoint } = hero.ship;
    // A jump ends before the camp that it leads to, others are passed by
    return this.foesNear(hero.side, position, reach).some((s) => this.mightOf(s) > 0)
      || (!!waypoint && this.camps.sites.some((s) => s.mobs.length && gap(s.def, waypoint) < 55 && gap(s.def, position) < reach));
  }

  private revive(hero: Hero) {
    const { ship } = hero;
    PARTS.forEach((part) => (ship.subsystems[part] = 100));
    Object.assign(hero, { hurt: { engines: 0, weapons: 0, shields: 0 }, gone: 0, lastHit: -99, lastShot: -99, calm: true, docked: true });
    ship.isDestroyed = false;
    ship.concussion = 0;
    ship.targetId = null;
    ship.weapons.forEach((w) => (w.currentCooldown = 0));
    ship.abilities.forEach((a) => (a.currentCooldown = 0));
    if (ship.plasmaCharge) Object.assign(ship.plasmaCharge, { isCharging: false, chargeTime: 0 });
    tune(hero, true);
    this.home(hero);
    this.engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: FLEETS[hero.side].color });
    this.revision++;
  }

  // ---------------------------------------------------------------- Guns and abilities

  loaded = () => 1;
  wayIn = () => undefined;

  guns(hero: Hero = this.me): AimedGun[] {
    const { ship } = hero;
    // The wild ones are left alone until they are picked or attack
    const foes = this.foesNear(hero.side, ship.position, 100);
    const picked = this.find(ship.targetId);
    if (picked?.mob && picked.mob.mode !== 'return' && !foes.includes(picked)) foes.push(picked);
    const guns = aimGuns(ship, (weapon) => this.markFor(hero, weapon, foes), (mark, weapon) => (forHulls(weapon) ? !this.barred(mark, ship, weapon) : (weapon.against?.hull ?? 1) >= 1 && this.isOpen(mark, ship)));
    guns.forEach((g) => (g.held = !!g.mark && this.barred(g.mark, ship, g.weapon)));
    return guns;
  }
  /** A hit from here does more than usual, or goes right into the hull. */
  private isOpen(mark: ShipEntity, from: ShipEntity): boolean {
    if (!mark.mob || mark.mob.def.sides) return this.shieldTo(mark, from) <= 0;
    return !!mark.mob.def.weak && mark.mob.vent > 0;
  }
  /** Whether the shield on this side would stop a good part of a shot that is made for hulls. The last sparks of one do not count. */
  barred(mark: ShipEntity, from: ShipEntity, weapon: Weapon): boolean {
    return forHulls(weapon) && (weapon.bends ? mark.shields[this.struckSide(from, mark)].current : this.shieldTo(mark, from)) > weapon.baseDamage * (weapon.against?.shield ?? 1) * 0.3;
  }
  /** The side of a ship that this one hits from here: the one that it sees, or where its missiles come in. */
  struckSide(from: ShipEntity, mark: ShipEntity): ShieldArcKey {
    if (missileOf(from)) return sideAt(mark, bowOf(from.position, from.rotation.y, mark.position).hit);
    return SpaceCombatEngine.calculateShieldArcHit(mark.position, mark.rotation.y, from.position);
  }
  shieldTo(mark: ShipEntity, from: ShipEntity): number {
    return mark.shields[SpaceCombatEngine.calculateShieldArcHit(mark.position, mark.rotation.y, from.position)].current;
  }

  /** The target of a hero, if a gun reaches it from here. Nobody fires at anything else. */
  private markFor({ ship }: Hero, weapon: Weapon, foes: ShipEntity[]): ShipEntity | undefined {
    const target = this.find(ship.targetId);
    return target && target.team !== ship.team && foes.includes(target) && this.reaches(ship, weapon, target) ? target : undefined;
  }
  private reaches(ship: ShipEntity, weapon: Weapon, m: ShipEntity): boolean {
    if (weapon.bends) return !whyNoMissile(this, ship, m);
    return !!SpaceCombatEngine.aimAt(ship, weapon, m, weapon.range - 1) && !walled(ship.position, m.position);
  }
  /** Whom a hero would pick out of these, because a gun points there already. */
  inSights({ ship }: Hero, foes: ShipEntity[]): ShipEntity | undefined {
    const guns = ship.weapons.filter((w) => !isHeal(w));
    const rank = (m: ShipEntity) => (m.craft && !m.craft.def.power ? 60 : 0) + (m.craft?.station ? 25 : 0) + gap(m.position, ship.position);
    return foes.filter((m) => guns.some((w) => this.reaches(ship, w, m))).sort((a, b) => rank(a) - rank(b))[0];
  }

  /**
   * One press of a fire key, the same rules as in Haven Reach: every gun that points at the target. Without a target the press picks
   * one, and only fires if that one is in the fight and in the sights already.
   */
  fire(engine: SpaceCombatEngine, which?: number) {
    const { ship } = this.me;
    if (ship.isDestroyed || !this.guns()[which ?? 0]) return;
    if (!this.mobById(ship.targetId)) {
      const near = this.inSights(this.me, this.foesNear('tide', ship.position, 100));
      if (!near) return this.cycle(engine);
      ship.targetId = near.id;
    }
    const guns = this.guns();
    const chosen = which === undefined ? guns.filter((g) => !g.held) : guns.slice(which, which + 1);
    const saved = guns.findIndex((g) => g.held && g.ready);
    if (which === undefined && !chosen.some((g) => g.mark) && saved >= 0) return this.say(ship.position, `A shield is in the way. ${saved + 1} fires anyway`, 'note');
    const fired = engine.trigger.press(engine, ship, chosen);
    if (fired || chosen.some((g) => g.mark)) return;
    this.aimless = 1;
    if (guns.some((g) => g.mark)) this.say(ship.position, 'Not in its arc', 'note');
  }

  /** Tab: the next enemy, the nearest first. */
  cycle(_engine: SpaceCombatEngine) {
    const { ship } = this.me;
    const near = this.foesNear('tide', ship.position, Math.max(170, this.me.air?.reach ?? 0), 'all');
    if (!near.length) {
      ship.targetId = null;
      return;
    }
    const rank = (s: ShipEntity) => gap(s.position, ship.position) + (s.craft?.station && !s.craft.def.power ? 45 : 0) + (s.mob?.mode === 'idle' ? 35 : 0)
      + 30 * Math.min(1, Math.abs(wrap(bearing(ship.position, s.position) - ship.rotation.y)) / 2);
    const list = near.sort((a, b) => rank(a) - rank(b)).slice(0, 7);
    ship.targetId = list[(list.findIndex((s) => s.id === ship.targetId) + 1) % list.length].id;
  }
  clearTarget() {
    this.me.ship.targetId = null;
  }
  /** A click on a ship picks it, and every further click on an enemy fires at it. */
  select(engine: SpaceCombatEngine, id: string) {
    const again = this.me.ship.targetId === id;
    this.me.ship.targetId = id;
    if (again && this.mobById(id)) this.fire(engine);
  }
  private nextTarget(hero: Hero) {
    const { ship } = hero;
    const near = this.foesNear(hero.side, ship.position, 75).filter((s) => !s.craft?.station || s.craft.def.power);
    ship.targetId = near.sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0]?.id ?? null;
  }

  charge(engine: SpaceCombatEngine, hero: Hero = this.me) {
    if (this.skillWait(hero) === 0) engine.startPlasmaCharge(hero.ship);
  }
  /** The skill on E for ships that do not charge plasma. */
  useSkill(engine: SpaceCombatEngine, hero: Hero = this.me): boolean {
    const { ship, setup, ranks } = hero;
    if (ship.isDestroyed) return false;
    if (hero.air) return hero.air.launch('fighters');
    if (hero.works) return hero.works.mine();
    if (hero.tricks) return hero.tricks.skill();
    if (setup.classId === 'vanguard_brawler') {
      if (!engine.useAbility(ship, 'distribute_shields')) return false;
      const most = SIDES.reduce((sum, s) => sum + ship.shields[s].max, 0);
      const restored = DirectionalShieldSystem.restoreShields(ship, most * SKILL.heal[ranks.skill]);
      engine.emitEffect({ kind: 'mend', position: { ...ship.position }, color: '#38bdf8' });
      if (hero === this.me && restored > 1) this.say(ship.position, `+${Math.round(restored)}`, 'heal');
      return true;
    }
    if (setup.classId !== 'sanctuary_support' || this.skillWait(hero) > 0) return false;
    const patient = patientFor(this, hero);
    if (!patient && hero === this.me) this.say(ship.position, 'Nobody close to you needs repairs', 'note');
    return !!patient && this.mend(engine, hero, patient);
  }
  mend(engine: SpaceCombatEngine, hero: Hero, patient: ShipEntity): boolean {
    const whole = (s: ShipEntity) => s.hull + SIDES.reduce((sum, k) => sum + s.shields[k].current, 0);
    const before = whole(patient);
    let used = false;
    hero.ship.weapons.forEach((w, i) => {
      if (!isHeal(w) || !engine.fireWeapon(hero.ship, i, patient)) return;
      used = true;
      const more = patient.craft ? w.baseDamage * (HELP.mend - 1) : 0;
      repairShip(patient, w.isHealShield ? more : 0, w.isHealShield ? 0 : more);
    });
    if (!used) return false;
    const gain = Math.round(whole(patient) - before);
    if (patient.craft) {
      lift(patient, hero.ranks.skill, HELP.mendTime);
      reward(this, hero, gain);
    }
    if (gain > 0 && (hero === this.me || patient === this.me.ship)) this.say(patient.position, `+${gain}`, 'heal');
    return used;
  }
  private skillParts({ ship, setup }: Hero): { currentCooldown: number; cooldown: number }[] {
    if (setup.classId === 'vanguard_brawler') return ship.abilities.filter((a) => a.id === 'distribute_shields');
    return ship.weapons.filter((w) => !isGun(w));
  }
  skillWait = (hero: Hero = this.me): number => hero.air ? 0 : hero.tricks?.skillLeft ?? Math.max(0, ...this.skillParts(hero).map((w) => w.currentCooldown));
  skillTotal = (hero: Hero = this.me): number => hero.air ? 1 : hero.tricks?.skillTotal ?? Math.max(0, ...this.skillParts(hero).map((w) => w.cooldown));
  private specialOf = (hero: Hero) => hero.ship.abilities.find((a) => a.id === hero.setup.special.ability);
  specialWait = (hero: Hero = this.me): number => hero.air ? 0 : hero.works?.wait ?? hero.tricks?.specialLeft ?? this.specialOf(hero)?.currentCooldown ?? 0;
  specialTotal = (hero: Hero = this.me): number => hero.works ? hero.setup.special.cooldown : hero.air ? 1 : hero.tricks?.specialTotal ?? this.specialOf(hero)?.cooldown ?? 0;

  useSpecial(engine: SpaceCombatEngine, hero: Hero = this.me): boolean {
    const { ship, setup, ranks } = hero;
    if (ship.isDestroyed || setup.plain || this.specialWait(hero) > 0) return false;
    if (hero.air) return hero.air.launch('bombers');
    if (hero.works) return hero.works.build('turret');
    if (hero.tricks) return hero.tricks.special();
    const rank = ranks.special;
    if (setup.classId === 'sanctuary_support') {
      const wave = this.specialOf(hero)!;
      wave.currentCooldown = wave.cooldown;
      this.wave(hero, rank);
      return true;
    }
    if (!engine.useAbility(ship, setup.special.ability)) return false;
    if (setup.classId === 'vector_dragoon') hero.surge = 5;
    else Object.assign(engine.ordnances[engine.ordnances.length - 1], { damage: SKILL.mine[rank], hazardRadius: SKILL.mineReach[rank], armingTimer: 0.8 });
    return true;
  }
  /** Repairs everybody around a Solace. */
  private wave(hero: Hero, rank: number) {
    const { ship, side } = hero;
    const power = SKILL.wave[rank] * (1 + 0.12 * (hero.level - 1));
    let gain = 0;
    this.engine.listen(ship.position);
    soundManager.playAbilityUse();
    this.engine.emitEffect({ kind: 'healWave', position: { ...ship.position }, radius: 70 });
    [...this.heroesOf(side).map((h) => h.ship), ...this.crafts[side].filter((s) => !s.craft!.station)].forEach((s) => {
      if (gap(s.position, ship.position) > 70) return;
      const share = s.craft ? HELP.wave : 1;
      const got = repairShip(s, 200 * power * share, 90 * power * share);
      if (s.craft) gain += got;
      lift(s, rank, HELP.waveTime);
      this.engine.emitEffect({ kind: 'mend', position: { ...s.position }, color: '#34d399' });
    });
    if (hero === this.me && gain >= 1) this.say(ship.position, `+${Math.round(gain)} for your fleet`, 'heal');
    reward(this, hero, gain);
  }

  /** F. */
  useUltimate = (hero: Hero = this.me): boolean => callUltimate(this, hero);

  /** The call that makes a hero the leader of the ships around it. */
  callRally(hero: Hero = this.me): boolean {
    if (hero.works) return hero.works.build('refinery');
    const rank = hero.ranks.rally;
    const { ship } = hero;
    if (!rank || hero.rallyWait > 0 || ship.isDestroyed) return false;
    const ships = followers(this, hero);
    if (!ships.length) {
      // It would be lost on nobody
      if (hero === this.me) {
        this.say(ship.position, 'No warship is close enough. J flies you to the fleet', 'note');
        soundManager.playAlertBeep();
      }
      return false;
    }
    hero.rally = HERO.rally.time[rank - 1];
    hero.rallied++;
    hero.rallyWait = hero.rallyFull = rallyRest(hero, ships.length);
    this.engine.listen(ship.position);
    soundManager.playHorn();
    this.engine.emitEffect({ kind: 'healWave', position: { ...ship.position }, radius: HERO.rally.reach });
    this.lead();
    ships.forEach((s) => {
      this.beam(ship, s, FLEETS[hero.side].color, 0.7, 1.1, 'repair');
      this.engine.emitEffect({ kind: 'mend', position: { ...s.position }, color: FLEETS[hero.side].color });
    });
    if (hero === this.me) {
      const mark = this.find(ship.targetId);
      const count = `${ships.length} ${ships.length === 1 ? 'warship follows' : 'warships follow'} you`;
      if (ships.length < LEAD.worth) this.say(ship.position, count, 'note');
      else this.show(count, mark && mark.team !== ship.team ? `All of them go for the ${mark.craft ? this.describe(mark) : 'enemy hero'}` : 'Pick a target, and all of them go for it', FLEETS.tide.color, 3);
      this.revision++;
    }
    return true;
  }
  rallyTotal = (hero: Hero = this.me) => hero.rallyFull || HERO.rally.cooldown * (1 - hero.effects.cool);
  /** Everybody has it for the first big attack, whatever their level is. */
  giveRally(hero: Hero) {
    if (hero.works || hero.ranks.rally) return;
    hero.ranks.rally = 1;
    hero.rallyWait = 0;
    if (hero !== this.me) return;
    this.tell(hero.side, 'You lead this attack, Captain. Come to the fleet, and press R once the ships are around you.', true);
    this.show('You lead the attack', 'J flies you to the fleet, R is your Rally', '#ffd05c', 6);
    soundManager.playHorn();
    this.revision++;
  }

  /** Flies to the fleet, and stays with it until somebody takes the controls. */
  join(hero: Hero = this.me) {
    const { plan, opening, muster, army } = this.commanders[hero.side];
    // An attack that is called comes before the first order
    const guards = muster || army ? null : opening?.guards;
    // Right in front of the pirates, not in the middle of them
    const back = guards ? bearing(guards.def, hero.ship.position) : 0;
    const at = guards ? { x: guards.def.x + Math.sin(back) * 30, z: guards.def.z + Math.cos(back) * 30 } : null;
    hero.joining = !at && !!fleetToJoin(this, hero.side);
    if (hero.joining) this.follow(hero);
    else if (at ?? plan.at) setCourse(hero.ship, (at ?? plan.at)!.x, (at ?? plan.at)!.z);
  }
  /** The course to a fleet that keeps moving is set anew all the time. */
  private follow(hero: Hero) {
    const fleet = fleetToJoin(this, hero.side);
    if (!fleet) return void (hero.joining = false);
    const to = meetingPoint(this, hero, fleet);
    if (gap(to, hero.ship.position) > 9) setCourse(hero.ship, to.x, to.z);
    if (gap(fleet.centre(), hero.ship.position) < 60 && fleet.mode === 'fight') hero.joining = false;
  }
  /** Not inside of a moon. */
  besideMoons(at: Spot): Spot {
    const spot = { ...at };
    this.moons.forEach(({ def, rim }) => {
      const far = gap(def, spot);
      if (far >= rim + 14) return;
      const way = far > 0.1 ? bearing(def, spot) : 0;
      spot.x = def.x + Math.sin(way) * (rim + 14);
      spot.z = def.z + Math.cos(way) * (rim + 14);
    });
    return spot;
  }

  /** What heroes give to the ships around them. */
  private lead(every = 0) {
    SIDES_OF_WAR.forEach((side) => {
      const all = this.heroesOf(side);
      const heroes = all.filter((h) => h.rally > 0 || h.effects.banner);
      const having = (classId: string) => all.find((h) => h.setup.classId === classId && h.ranks.passive);
      const [guard, healer, chief] = [having('guard_rampart'), having('sanctuary_support'), having('works_mason')];
      const near = (h: Hero | undefined, ship: ShipEntity, reach: number) => !!h && gap(h.ship.position, ship.position) < reach;
      all.forEach((h) => {
        countFoes(this, h);
        if (healer && h !== healer && near(healer, h.ship, PASSIVE.hands.reach)) this.repair(h, h.ship.maxHull * PASSIVE.hands.hull[healer.ranks.passive] * every);
      });
      const walls = this.heroesOf(side).filter((h) => h.tricks instanceof Rampart && h.tricks.wall);
      this.crafts[side].forEach((ship) => {
        const craft = ship.craft!;
        craft.lead = craft.shelter = craft.haste = 1;
        if (this.camps.shining(side)) [craft.lead, craft.shelter] = [1 + COLOSSUS.light.damage, 1 - COLOSSUS.light.shelter];
        // The solo captain can hold one front, but must choose which one.
        if (this.twinFangs && side === 'tide' && !craft.station && !this.me.ship.isDestroyed &&
            gap(this.me.ship.position, ship.position) <= HERO.rally.reach) {
          craft.lead += 0.25;
          craft.shelter = Math.min(craft.shelter, 0.85);
        }
        if (craft.liftFor > 0) {
          craft.lead += craft.lift;
          craft.shelter = Math.min(craft.shelter, 1 - HELP.shelter);
        }
        if (walls.some((h) => gap(h.ship.position, ship.position) < WALL.near)) craft.shelter = Math.min(craft.shelter, 1 - WALL.shelter);
        heroes.forEach((h) => {
          if (gap(h.ship.position, ship.position) > HERO.rally.reach) return;
          craft.lead += h.effects.banner + (h.rally > 0 ? HERO.rally.damage[h.ranks.rally - 1] : 0);
          if (h.rally > 0) craft.shelter = Math.min(craft.shelter, 1 - HERO.rally.shelter);
          if (h.effects.guard) craft.shelter *= 1 - h.effects.guard;
        });
        craft.lead += this.siege.leadFor(ship);
        craft.shelter = Math.min(craft.shelter, domeOver(this, side, ship.position));
        if (craft.station) return;
        if (guard && craft.def.power && near(guard, ship, PASSIVE.shared.reach)) craft.shelter *= 1 - PASSIVE.shared.shelter[guard.ranks.passive];
        if (healer && near(healer, ship, PASSIVE.hands.reach)) ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * PASSIVE.hands.hull[healer.ranks.passive] * every);
        if (chief && near(chief, ship, PASSIVE.foreman.reach)) craft.haste = 1 + PASSIVE.foreman.work[chief.ranks.passive];
      });
    });
  }

  // ---------------------------------------------------------------- Every step

  update(dt: number, engine: SpaceCombatEngine) {
    if (this.paused) return;
    this.time += dt;
    this.heroes.forEach((hero) => {
      // Only their own plasma can destroy heroes without the war knowing
      if (hero.ship.isDestroyed && hero.gone === 0) hero.gone = 0.001;
      this.updateHero(dt, hero);
    });
    if (!this.result) this.captains.forEach((c) => c.update(dt, engine));
    if (!this.result) SIDES_OF_WAR.forEach((side) => this.commanders[side].update(dt));
    this.all.forEach((ship) => {
      ship.craft!.liftFor = Math.max(0, ship.craft!.liftFor - dt);
      if (!ship.isDestroyed) runCraft(this, ship, dt);
    });
    this.camps.update(dt, engine);
    if (!this.result) this.siege.update(dt);
    this.flyOff(dt);
    this.stopShots();
    makeRoom(this, dt);
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      this.lead(0.25);
      if (this.time > WAR.last * 60 && !this.result) this.wearOut(0.25);
      this.look();
      this.bulky = [
        ...this.moons.map(({ def, rim }) => ({ x: def.x, z: def.z, radius: rim })),
        ...this.all.filter((s) => s.craft!.station).map((s) => ({ x: s.position.x, z: s.position.z, radius: s.craft!.def.room })),
      ];
      // Lost ships leave the list once their explosion has begun
      if (engine.enemies.some((s) => s.craft && s.isDestroyed)) engine.enemies = engine.enemies.filter((s) => !s.craft || !s.isDestroyed);
      if (this.me.back >= 6) {
        this.say({ ...this.me.ship.position, y: 2 }, `+${Math.round(this.me.back)}`, 'heal');
        this.me.back = 0;
      }
    }
    this.checkAim(dt, engine);
    if (this.banner && this.banner.until < this.time) this.banner = null;
  }

  /** No war lasts for ever: see WAR.wear. */
  private wearOut(dt: number) {
    if (!this.worn) {
      this.worn = true;
      this.show('The command stations are wearing out', 'The war ends soon, and the poorer side has less time', '#ffd27a', 7);
      soundManager.playHorn();
    }
    const { tide, cinder } = this.commanders;
    const poor: Side = tide.worth < cinder.worth ? 'tide' : 'cinder';
    [poor, otherSide(poor)].forEach((side) => {
      const station = this.command[side];
      if (!station || this.result) return;
      station.hull -= (station.maxHull * WAR.wear[side === poor ? 1 : 0] * dt) / 60;
      if (station.hull <= 0) this.lose(station);
    });
  }

  /** Who can see whom, for the map. */
  private look() {
    SIDES_OF_WAR.forEach((side) => {
      const eyes = [...this.crafts[side].map((s) => s.position), ...this.heroesOf(side).map((h) => h.ship.position)];
      for (const hero of this.heroesOf(side)) {
        if (hero.air) for (const p of hero.air.airborne()) eyes.push({ x: p.x, y: 0, z: p.z });
      }
      this.crafts[otherSide(side)].forEach((s) => (s.craft!.seen = eyes.some((e) => gap(e, s.position) < WAR.sight) || (s.craft!.station && s.craft!.seen)));
    });
  }
  /** The player's side sees the enemy hero. */
  rivalSeen({ ship } = this.rivals[0]): boolean {
    const scouted = this.me.air && [...this.me.air.airborne()].some((p) => gap(p, ship.position) < WAR.sight);
    return !ship.isDestroyed && this.canSee('tide', ship) && (scouted || [...this.crafts.tide, this.me.ship].some((s) => !s.isDestroyed && gap(s.position, ship.position) < WAR.sight));
  }

  private checkAim(dt: number, engine: SpaceCombatEngine) {
    const { ship } = this.me;
    const target = this.mobById(ship.targetId);
    if (this.me.air && target && gapTo(target, ship.position) > this.me.setup.ranges) {
      this.aim = gapTo(target, ship.position) > this.me.air.reach ? `Fly within ${this.me.air.reach} m to launch` : 'Drones in range · lasers out of range';
      return;
    }
    const close = target && gapTo(target, ship.position) < 95;
    const guns = this.guns().filter((g) => !g.held);
    // Guns only fire at the target, so it has to be one that is close
    const wrong = !close ? (this.foesNear('tide', ship.position, 60).length ? (target ? 'Your target is far away, Tab picks another' : 'Tab picks a target') : null)
      : guns.some((g) => g.mark) ? null : missileOf(ship) ? whyNoMissile(this, ship, target) : walled(ship.position, target.position) ? 'The belt is in the way' : whyNoGun(ship, target, guns.map((g) => g.weapon));
    this.aimless = wrong ? this.aimless + dt : 0;
    this.aim = wrong && this.aimless > 0.4 ? wrong : engine.trigger.unsure ? FIRE_HINT : null;
  }

  // ---------------------------------------------------------------- For the view

  private near(at: Spot): boolean {
    return gap(at, this.me.ship.position) < 300;
  }
  /** A sound at a spot, if the player can hear it there. */
  heard(at: Spot, play: () => void) {
    this.noise(at, 'trick', 0.05, play);
  }
  /** Many ships fire at once, so each kind of sound only comes every so often. */
  private noise(at: Spot, kind: string, every: number, play: () => void) {
    if ((this.quiet.get(kind) ?? -1) > this.time || gap(at, this.me.ship.position) > 170) return;
    this.quiet.set(kind, this.time + every);
    this.engine.listen(at);
    play();
  }
  beam(from: ShipEntity, to: ShipEntity, color: string, thickness: number, seconds: number, style: 'phaser' | 'repair' | 'siphon'): string | undefined {
    if (!this.near(from.position) && !this.near(to.position)) return undefined;
    const id = `war_beam_${++this.serial}`;
    this.engine.beamEffects.push({
      id, shooterId: from.id, targetId: to.id, sourcePos: { ...from.position }, targetPos: { ...to.position }, color, thickness, duration: seconds, maxDuration: seconds, style, direct: true,
    });
    return id;
  }
  /** A beam between two spots. */
  ray(by: ShipEntity, from: Spot, to: Spot, color: string, thickness: number, seconds: number, style: 'phaser' | 'obliteration' = 'obliteration') {
    if (!this.near(from) && !this.near(to)) return;
    this.engine.beamEffects.push({
      id: `war_ray_${++this.serial}`, shooterId: style === 'phaser' ? by.id : undefined, sourcePos: { x: from.x, y: 0, z: from.z }, targetPos: { x: to.x, y: 0, z: to.z }, color, thickness, duration: seconds, maxDuration: seconds, style, direct: true,
    });
  }
  /** A builder at work. */
  weld(builder: ShipEntity, station: ShipEntity) {
    const craft = builder.craft!;
    if (this.time < craft.wait || !this.near(station.position)) return;
    craft.wait = this.time + 0.9;
    this.weldWith(builder, station);
  }
  weldWith(builder: ShipEntity, station: ShipEntity) {
    if (!this.near(station.position)) return;
    const way = Math.random() * Math.PI * 2;
    const out = station.craft!.def.room * 0.5 * Math.random();
    const at = { x: station.position.x + Math.sin(way) * out, y: roll(0, 4), z: station.position.z + Math.cos(way) * out };
    this.engine.beamEffects.push({ id: `war_weld_${++this.serial}`, shooterId: builder.id, sourcePos: { ...builder.position }, targetPos: at, color: '#ffd98a', thickness: 0.5, duration: 0.7, maxDuration: 0.7, style: 'repair' });
    this.engine.createImpactSparks(at, '#ffd98a', 5);
  }
  /** A miner cuts crystal out of a moon. */
  drill(ship: ShipEntity, moon: Moon, seam?: number) {
    if (!this.near(ship.position)) return;
    const way = (seam ?? bearing(moon.def, ship.position)) + roll(-0.12, 0.12);
    const at = { x: moon.def.x + Math.sin(way) * moon.rim, y: -1.5, z: moon.def.z + Math.cos(way) * moon.rim };
    this.engine.beamEffects.push({ id: `war_drill_${++this.serial}`, shooterId: ship.id, sourcePos: { ...ship.position }, targetPos: at, color: moon.def.color, thickness: 0.45, duration: 1.2, maxDuration: 1.2, style: 'siphon' });
    this.engine.createImpactSparks(at, moon.def.color, 4);
  }

  say(at: { x: number; y?: number; z: number }, text: string, kind: FloatKind, color?: string) {
    this.floats.push({ x: at.x, y: at.y ?? 0, z: at.z, text, kind, color });
    if (this.floats.length > 50) this.floats.shift();
  }
  /** A message of a commander to its fleet. The player only hears their own. */
  tell(side: Side, text: string, important = false) {
    if (side !== 'tide') return;
    this.messages.push({ id: ++this.serial, text, who: FLEETS.tide.commander, at: this.time, important });
    if (this.messages.length > 5) this.messages.shift();
    if (important) soundManager.playAlertBeep();
    this.revision++;
  }
  /** A commander calls its ships together for an attack. */
  call(side: Side, target: ShipEntity, seconds: number) {
    if (side !== 'tide') return;
    this.tell(side, `We attack the ${this.goalName(target)} in ${seconds} seconds. Come to the fleet or meet us there.`);
    if (this.banner && this.banner.until > this.time) return;
    this.show('Your fleet is about to attack', `The goal is the ${this.goalName(target)}. Press J to join.`, '#ffd05c', 5);
    soundManager.playHorn();
  }
  /** News for both sides. */
  announce(title: string, detail: string, color: string) {
    this.show(title, detail, color, 6);
    soundManager.playHorn();
    this.revision++;
  }
  /** An effect, if anybody is close enough to see it. */
  flash(event: EffectEvent) {
    if (!('position' in event) || this.near(event.position as Spot)) this.engine.emitEffect(event);
  }
  show(title: string, detail: string, color: string, seconds: number) {
    this.banner = { id: ++this.serial, title, detail, color, until: this.time + seconds };
  }
}

/** Hits that are no shot of a gun, which a Twin Lens leaves alone. */
const ONCE = new Set(['twin', 'splash', 'chain', 'barrage', 'lance', 'shove', 'mirror', 'torpedo_photon']);
const CELL = 40;
const NONE: Asteroid[] = [];

/** What the shots of heroes stop at. The belts are no rocks but walls, see belts.ts. */
const layoutRocks = (moons: Moon[]): Asteroid[] =>
  moons.map(({ def, rim }) => Object.assign(new AsteroidObject(`moon_${def.id}`, { x: def.x, y: 0, z: def.z }, rim, 1e9), { smooth: true, cover: rim - 1 }) as Asteroid);
