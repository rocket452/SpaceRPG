/**
 * The third party of the war: small camps in the passes of the belts, guards at the moons that are still free, and the Colossus at the
 * Great Glass. They fight by the rules of Haven Reach (zone/mobAi.ts) against ships of both sides that come close or shoot
 * at them, and never go near a base, a station or a miner. The camps are the same for both halves of the map.
 */
import { soundManager } from '../../audio/soundManager';
import type { Asteroid, ShieldArcKey, ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { burstBell } from '../zone/bells';
import type { FloatKind } from '../zone/HuntingZoneController';
import { unlink } from '../zone/menders';
import { backfire, fight, graze, inside, type MobWorld, type Prey, steer } from '../zone/mobAi';
import { Pack } from '../zone/packs';
import { type Advice, advice, alert, incoming, SIDE_NAMES } from '../zone/mobAdvice';
import { isDown, knockOut, nearestGap, type Part, PART_TUNING, runParts, wholeParts } from '../zone/parts';
import { type Camp, type MobDef, MOBS, ZONE_TUNING } from '../zone/zoneData';
import { buildMob } from '../zone/zoneShips';
import { FANG_CAMPS } from './twinFangs';
import { walled } from './belts';
import { type CampDef, CAMPS_OF_WAR, COLOSSUS, COLOSSUS_DEF, RANK, WILD, type WildKind } from './campData';
import { flyColossus } from './colossus';
import { bearing, buildCraftState, gap, roll, type Spot } from './craft';
import { worthFor } from './rewards';
import type { Moon, WarController } from './WarController';
import { type Side, SIDES_OF_WAR, WAR } from './warData';

export interface Site {
  def: CampDef;
  /** What the mobs know about their home. */
  camp: Camp;
  mobs: ShipEntity[];
  /** When it is there again. */
  back: number;
}

const { mob: GROWTH } = ZONE_TUNING;
export const defOf = (kind: WildKind): MobDef => (kind === 'colossus' ? COLOSSUS_DEF : MOBS[kind]);

export class Camps implements MobWorld {
  readonly sites: Site[];
  readonly mobs: ShipEntity[] = [];
  /** Everybody that they could be after: heroes, and ships of the fleets that fight. */
  pilots: Prey[] = [];
  /** Camps that each side cleared. */
  readonly taken: Record<Side, number> = { tide: 0, cinder: 0 };
  /** The side that destroyed the Colossus is stronger for a while. */
  light: { side: Side; until: number } | null = null;
  /** What each side has done to the Colossus that is out, and how often it stole one that the others had worked on. */
  toll: Record<Side, number> = { tide: 0, cinder: 0 };
  readonly past: { at: number; side: Side; toll: Record<Side, number>; stolen: boolean }[] = [];
  private readonly known = new Map<string, Prey>();
  private readonly packs = new Map<Camp, Pack>();
  private engine!: SpaceCombatEngine;
  private slow = 0;
  private serial = 0;
  private warned = false;
  private told = false;

  constructor(private readonly war: WarController) {
    this.sites = (war.twinFangs ? FANG_CAMPS : CAMPS_OF_WAR).map((def) => ({
      def, mobs: [], back: def.kind === 'great' ? COLOSSUS.first : def.kind === 'rare' ? WILD.rare : 0,
      camp: { id: def.id, x: def.x, z: def.z, spread: def.kind === 'great' ? 6 : 15, levels: [def.level, def.level], mobs: [], respawn: 0 },
    }));
  }
  get time() {
    return this.war.time;
  }
  get player(): Prey {
    return this.preyFor(this.war.player.ship);
  }
  aside = (from: Spot, heading: number, far: number) => this.war.pastMoons(from, heading, far, 8);
  get rocks(): Asteroid[] {
    return this.war.rocks;
  }

  // ---------------------------------------------------------------- Looking around

  private preyFor(ship: ShipEntity): Prey {
    let prey = this.known.get(ship.id);
    if (prey?.ship !== ship) this.known.set(ship.id, (prey = { ship, safe: false }));
    return prey!;
  }
  pilotById(id: string | null | undefined): Prey | undefined {
    const prey = id ? this.known.get(id) : undefined;
    return prey?.ship.isDestroyed ? undefined : prey;
  }
  packOf(camp: Camp): Pack {
    if (!this.packs.has(camp)) this.packs.set(camp, new Pack(this));
    return this.packs.get(camp)!;
  }
  mobsIn(at: Spot, radius: number): ShipEntity[] {
    return this.mobs.filter((m) => !m.isDestroyed && gap(m.position, at) < radius);
  }
  /** Mobs around a spot: all of them, or only those that are after somebody of this side. */
  near(side: Side, at: Spot, reach: number, which: 'all' | 'roused'): ShipEntity[] {
    return this.mobs.filter((m) => {
      if (m.isDestroyed || m.mob!.mode === 'return' || gap(m.position, at) >= reach) return false;
      if (which === 'all') return true;
      const prey = m.mob!.mode === 'fight' && this.pilotById(m.mob!.prey);
      return !!prey && this.war.sideOf(prey.ship) === side;
    });
  }
  siteOf(ship: ShipEntity): Site {
    return this.sites.find((s) => s.camp === ship.mob!.camp)!;
  }
  might(site: Site): number {
    return site.mobs.reduce((sum, m) => sum + this.war.mightOf(m), 0);
  }
  /** Whoever keeps the fleets away from a moon. */
  guardsOf(moon: Moon): Site | null {
    return this.sites.find((s) => s.def.moon === moon.def.id && s.mobs.length > 0) ?? null;
  }
  /** The guards that are in the way of the player's fleet. */
  get clearing(): Site | null {
    return this.war.commanders.tide.clearing;
  }
  get colossus(): ShipEntity | null {
    return this.den.mobs[0] ?? null;
  }
  private get den(): Site {
    return this.sites.find((s) => s.def.kind === 'great')!;
  }
  /** Where the Colossus is, or comes out. */
  get lair(): Spot {
    return this.colossus?.position ?? this.den.def;
  }
  /** Seconds until it wakes, 0 while it is out. */
  get due(): number {
    return this.colossus ? 0 : Math.max(0, this.den.back - this.time);
  }
  shining(side: Side): boolean {
    return this.light?.side === side;
  }
  /** The side without a shield that is closest to the player. */
  gapOf(ship: ShipEntity): ShieldArcKey | null {
    const from = bearing(ship.position, this.war.player.ship.position) - ship.rotation.y;
    if (ship.mob!.def !== COLOSSUS_DEF) return nearestGap(ship, from);
    return ship.mob!.vent > 0 ? null : nearestGap(ship, from, (_, side) => ship.shields[side].current <= 0);
  }
  /** What the player can do about one of them. */
  advice(ship: ShipEntity): Advice | null {
    const { ship: me } = this.war.player;
    if (ship.mob!.def !== COLOSSUS_DEF) return advice(ship, me, this.gapOf(ship), false);
    const { mode, vent, cast } = ship.mob!;
    if (mode !== 'fight') return null;
    if (vent > 0) return { good: true, text: 'Its plates are open: hit it now' };
    if (cast) return { good: false, text: cast.shape === 'circle' ? 'It draws in light. Fly away from it' : 'It is about to fire down a lane' };
    const side = this.gapOf(ship);
    if (!side) return { good: false, text: 'Break one plate, then keep that side in front of your guns' };
    if (side === SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, me.position)) return { good: true, text: 'Open side: hits go into the hull' };
    return { good: false, text: `Its ${SIDE_NAMES[side]} side is open, get around to it` };
  }
  /** Attack runs that would hit the player. */
  incoming = () => incoming(this);
  /** What is about to hit the player, or a chance to take. */
  alert(): Advice | null {
    const { ship } = this.war.player;
    if (ship.isDestroyed) return null;
    const mark = this.mobs.find((m) => m.mob!.cast && !m.mob!.def.pack && !m.mob!.def.swell && inside(m.mob!.cast, ship.position, 3));
    if (mark) {
      const { name, left } = mark.mob!.cast!;
      return { good: false, text: `${name} in ${Math.max(0, left).toFixed(1)} s: fly out of the marked ground` };
    }
    return alert(this);
  }
  /** The way out of ground that is about to be hit, for heroes that a computer flies. */
  wayOut(at: Spot): number | null {
    const cast = this.mobs.map((m) => m.mob!.cast).find((c) => c && inside(c, at, 5));
    if (!cast) return null;
    if (cast.shape === 'circle') return bearing(cast, at);
    const side = Math.sign((at.x - cast.x) * Math.cos(cast.angle) - (at.z - cast.z) * Math.sin(cast.angle)) || 1;
    return cast.angle + (side * Math.PI) / 2;
  }

  // ---------------------------------------------------------------- Every step

  update(dt: number, engine: SpaceCombatEngine) {
    this.engine = engine;
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      this.muster();
      this.sites.forEach((site) => this.keep(site));
      if (this.light && this.light.until < this.time) this.light = null;
    }
    this.sites.forEach(({ camp, mobs }) => {
      const pack = mobs.filter((m) => m.mob!.def.pack && m.mob!.mode === 'fight');
      if (pack.length || this.packs.has(camp)) this.packOf(camp).think(dt, pack);
    });
    [...this.mobs].forEach((ship) => !ship.isDestroyed && this.run(ship, dt));
  }

  /** Who is out there for them to see. */
  private muster() {
    const heroes = this.war.heroes.filter((h) => !h.ship.isDestroyed).map((hero) => {
      const prey = this.preyFor(hero.ship);
      prey.safe = hero.docked || hero.slip > 0;
      return prey;
    });
    const fleets = SIDES_OF_WAR.flatMap((side) => this.war.crafts[side].filter((s) => !s.craft!.station && s.craft!.def.power > 0).map((s) => this.preyFor(s)));
    this.pilots = [...heroes, ...fleets];
    if (this.known.size > 160) [...this.known.values()].forEach(({ ship }) => ship.isDestroyed && !this.war.heroOf(ship) && this.known.delete(ship.id));
  }

  /** A camp comes back after a while, but not under somebody's nose, and guards only to a moon that nobody took. */
  private keep(site: Site) {
    const { def } = site;
    if (def.kind === 'great' && !site.mobs.length && !this.warned && this.time > site.back - COLOSSUS.warn) {
      this.warned = true;
      this.war.announce('The Glass Colossus wakes', `It comes out at the Great Glass in ${COLOSSUS.warn} seconds`, COLOSSUS.color);
    }
    if (site.mobs.length || this.time < site.back) return;
    if (def.moon) {
      const moon = this.war.moon(def.moon);
      if (moon.refinery || !moon.left || SIDES_OF_WAR.some((s) => this.war.commanders[s].jobs.some((j) => j.moon === def.moon && !this.war.commanders[s].opening?.holds(j.builder)))) {
        site.back = this.time + WILD.back.guard;
        return;
      }
    }
    if (def.kind !== 'great' && this.time > 5 && this.pilots.some((p) => gap(p.ship.position, def) < WILD.clear)) return;
    this.settle(site);
  }

  private settle(site: Site) {
    const { def, camp } = site;
    const level = def.level + Math.min(WILD.most, Math.floor(this.time / 60 / WILD.grow));
    camp.levels = [level, level];
    this.packs.delete(camp);
    def.mobs.forEach((kind, i) => {
      const way = (i / def.mobs.length) * Math.PI * 2 + 0.6;
      const out = def.mobs.length > 1 ? 11 : 0;
      const home = { x: def.x + Math.sin(way) * out, z: def.z + Math.cos(way) * out };
      // The kind only matters for the loot of Haven Reach
      const ship = buildMob(`wild_${def.id}_${++this.serial}`, kind === 'colossus' ? 'hauler' : kind, camp, home, defOf(kind));
      const { power, size, room } = RANK[kind];
      const { name, xp, mass = 700, speed, turn, tip } = defOf(kind);
      const worth = Math.round(xp * WILD.worth * (1 + GROWTH.xp * (level - 1)));
      ship.team = 'wild';
      ship.craft = buildCraftState('wild', 'wild', home, {
        name, plural: `${name}s`, size, cost: worth, time: 0, hull: ship.maxHull, sides: { front: 0, port: 0, starboard: 0, back: 0 }, speed, turn, mass, guns: [],
        power: power * (1 + 0.15 * (level - 1)), xp: worth, room, tip,
      });
      ship.mob!.age = this.time > 5 ? 0 : 99;
      this.mobs.push(ship);
      site.mobs.push(ship);
      this.war.meet(ship);
      if (this.time > 5) this.war.flash({ kind: 'warpIn', position: { ...ship.position }, color: ship.mob!.def.creature ? '#7df0e0' : '#ffb27a' });
    });
    if (def.kind === 'rare' && !this.told) {
      this.told = true;
      this.war.announce('Relic Keepers are out there', 'Two packs at the far ends of the map guard relics that no shop has', WILD.color);
    }
    if (def.kind === 'great') {
      this.warned = false;
      this.toll = { tide: 0, cinder: 0 };
      this.war.announce('The Glass Colossus', 'It is at the Great Glass. The last hit wins its light for a whole fleet', COLOSSUS.color);
    }
  }

  private run(ship: ShipEntity, dt: number) {
    const mob = ship.mob!;
    const { def } = mob;
    mob.age += dt;
    mob.timer -= dt;
    ship.craft!.age = mob.age;
    runParts(ship, dt);

    const craft = ship.craft!;
    if (craft.muted > 0) {
      craft.muted -= dt;
      // The Colossus only gets slower
      if (craft.def.size !== 'large') {
        ship.targetSpeed = ship.targetAngularVelocity = 0;
        return;
      }
    }
    if (mob.mode === 'idle') {
      const close = this.pilots.some((p) => gap(p.ship.position, ship.position) < WILD.asleep);
      if (!close) {
        ship.targetSpeed = ship.targetAngularVelocity = 0;
        return;
      }
      graze(this, ship, mob);
      if (!def.hostile || mob.age < 3) return;
      const seen = this.pilots.find((p) => {
        const hero = this.war.heroOf(p.ship);
        // Nobody catches a ship in the middle of a jump
        if (p.safe || p.ship.isDestroyed || hero?.jump.running) return false;
        return gap(p.ship.position, ship.position) < def.aggro * (hero || this.wanted(p.ship, ship) ? 1 : WILD.fleetNotice) && !walled(ship.position, p.ship.position);
      });
      if (seen) this.provoke(ship, seen, 1);
      return;
    }

    if (mob.mode === 'return') {
      steer(this, ship, mob.home, def.speed * 1.8);
      ship.shipClass.maxSpeed = def.speed * 1.8;
      ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * 0.25 * dt);
      if (gap(ship.position, mob.home) > 9) return;
      Object.values(ship.shields).forEach((a) => (a.current = a.max));
      ship.hull = ship.maxHull;
      Object.assign(mob, { mode: 'idle', timer: 2 });
      return;
    }

    // In a fight: after the ship that hurt it most
    let prey: Prey | undefined;
    let most = -1;
    mob.threat.forEach((threat, id) => {
      const p = this.pilotById(id);
      if (!p || p.safe || threat <= most || gap(p.ship.position, ship.position) > WILD.sight) return;
      [prey, most] = [p, threat];
    });
    if (!prey || gap(ship.position, mob.home) > WILD.leash * (this.time - mob.hurtAt < 6 ? WILD.grudge : 1)) {
      Object.assign(mob, { mode: 'return', prey: null, cast: null, run: null, link: null, vent: 0, parts: wholeParts() });
      mob.threat.clear();
      this.war.lostSight(ship);
      return;
    }
    mob.prey = prey.ship.id;
    ship.shipClass.maxSpeed = def.speed;
    const power = 1 + GROWTH.damage * (mob.level - 1);
    if (def === COLOSSUS_DEF) flyColossus(this, dt, this.engine, ship, prey, power);
    else fight(this, dt, this.engine, ship, prey, power);
    if (isDown(ship, 'engines')) ship.targetSpeed = ship.targetAngularVelocity = 0;
  }

  /** The fleet of a ship came for this very camp. */
  private wanted(ship: ShipEntity, mob: ShipEntity): boolean {
    return this.war.fleetOf.get(ship)?.prize?.mob?.camp === mob.mob!.camp;
  }

  // ---------------------------------------------------------------- What they do

  provoke(ship: ShipEntity, by: Prey, amount: number) {
    const mob = ship.mob!;
    mob.threat.set(by.ship.id, (mob.threat.get(by.ship.id) ?? 0) + Math.max(1, amount));
    if (mob.mode !== 'idle') return;
    Object.assign(mob, { mode: 'fight', prey: by.ship.id, attackIn: roll(0.5, 1.4), castIn: mob.def.siege ? roll(0.6, 1.4) : roll(1.8, 3.2) });
    if (!mob.def.hostile) return; // grazing herds do not stand up for each other
    this.siteOf(ship).mobs.forEach((mate) => mate !== ship && mate.mob!.mode === 'idle' && mate.mob!.def.hostile && this.provoke(mate, by, 1));
  }

  shoot(engine: SpaceCombatEngine, from: ShipEntity, to: ShipEntity, damage: number, color: string, pulses: number) {
    if (isDown(from, 'weapons') || walled(from.position, to.position)) return;
    for (let i = 0; i < pulses; i++) {
      engine.projectiles.push({
        id: `wild_shot_${++this.serial}`, ownerId: from.id, targetId: to.id, weaponType: 'mob_pulse' as never,
        position: { ...from.position }, velocity: { x: 0, y: 0, z: 0 }, damage: (damage * roll(0.88, 1.12)) / pulses,
        isTorpedo: false, isPulse: true, launchDelay: i * 0.12, hasLaunched: false, color, lifetime: 1.2,
      });
    }
  }

  smash(_engine: SpaceCombatEngine, from: ShipEntity, { ship }: Prey, damage: number) {
    this.war.bash(from, ship, damage * (ship.craft ? WILD.onFleet : 1), from.mob!.def.cripples);
  }

  scorch(engine: SpaceCombatEngine, ship: ShipEntity, by: Prey, amount: number) {
    ship.hull -= amount;
    this.provoke(ship, by, amount);
    engine.createImpactSparks(ship.position, '#ff7ab8', 14, 'energy');
    if (by === this.player) this.say(ship.position, `${Math.round(amount)}`, 'crit');
    if (ship.hull <= 0) this.lost(ship, by.ship);
  }

  say(at: { x: number; y?: number; z: number }, text: string, kind: FloatKind, color?: string) {
    this.war.say(at, text, kind, color);
  }

  // ---------------------------------------------------------------- What is done to them

  /** How much more or less a hit from this side does to one of them. Nothing while it flies back home. */
  soft(ship: ShipEntity, side: ShieldArcKey): number {
    const { mode, def, vent } = ship.mob!;
    if (mode === 'return') return 0;
    const open = def.siege ? side === 'back' : vent > 0;
    return (open ? def.weak ?? 1 : 1) * (isDown(ship, 'shields') ? PART_TUNING.bare : 1);
  }

  /** It was hit. */
  felt(ship: ShipEntity, by: ShipEntity, got: { shield: number; hull: number; side: ShieldArcKey }) {
    const mob = ship.mob!;
    if (mob.mode === 'return') return;
    mob.hurtAt = this.time;
    if (mob.def === COLOSSUS_DEF && !by.mob) this.toll[this.war.sideOf(by)] += got.shield + got.hull;
    if (!by.craft?.station) this.provoke(ship, this.preyFor(by), got.shield + got.hull);
    if (!mob.cast || !mob.def.siege) return;
    if (got.side !== 'front') mob.cast.hurt += got.hull;
    if (mob.cast.hurt >= ship.maxHull * mob.def.siege.breaks) backfire(this, this.engine, ship, this.preyFor(by));
  }

  /** A torpedo knocks something out. Creatures have nothing that could break. */
  cripple(ship: ShipEntity, part: Part): boolean {
    const mob = ship.mob!;
    if (!mob.def.parts || mob.mode === 'return') return false;
    knockOut(ship, part);
    if (part === 'engines' && mob.run) this.packOf(mob.camp).stopRun(ship);
    if (part === 'engines' && mob.def.pack) mob.cast = null; // nobody rams without engines
    if (part === 'weapons' && mob.link) unlink(ship, mob.def.mend!.rest);
    return true;
  }

  /** One of them is gone, and whoever helped is paid. */
  lost(ship: ShipEntity, by: ShipEntity) {
    if (ship.isDestroyed) return;
    const mob = ship.mob!;
    const site = this.siteOf(ship);
    ship.hull = 0;
    ship.isDestroyed = true;
    this.mobs.splice(this.mobs.indexOf(ship), 1);
    site.mobs = site.mobs.filter((m) => m !== ship);
    this.war.part(ship);
    Object.assign(mob, { mode: 'dead', vent: 0, run: null, link: null });
    if (mob.cast && mob.def.swell) burstBell(this, this.engine, ship, null);
    mob.cast = null;
    if (mob.def.pack?.leads && site.mobs.some((m) => m.mob!.def.pack && m.mob!.mode === 'fight')) {
      this.packOf(mob.camp).scatter(this.engine);
      if (mob.prey === this.war.player.ship.id) {
        soundManager.playInterrupted();
        this.say({ ...this.war.player.ship.position, y: 4 }, 'Pack scattered!', 'crit', '#8fe9ff');
      }
    }
    const side = this.war.sideOf(by);
    this.reward(ship, side, by);
    if (!site.mobs.length) this.cleared(site, side);
  }

  private reward(ship: ShipEntity, side: Side, by: ShipEntity) {
    const { xp, cost } = ship.craft!.def;
    const great = this.siteOf(ship).def.kind === 'great';
    this.war.heroesOf(side).forEach((hero) => {
      const last = hero.ship === by;
      const helped = last || this.time - (ship.craft!.hurtBy.get(hero.ship.id) ?? -99) < WAR.assist;
      if (!helped && !great && gap(hero.ship.position, ship.position) > WAR.xpReach) return;
      this.war.teach(hero, Math.round(xp * (great ? 1 : worthFor(hero, ship.mob!.level))), ship.position);
      this.war.pay(hero, Math.round(cost * (last ? 1 : helped ? WILD.helped : WILD.near) * (helped ? 1 + hero.effects.loot : 1)), ship.position);
      if (!last) return;
      hero.hunted++;
      this.war.downed(hero, true);
    });
  }

  private cleared(site: Site, side: Side) {
    const { def } = site;
    this.taken[side]++;
    if (def.kind === 'great') {
      site.back = this.time + COLOSSUS.again;
      const { time, name } = COLOSSUS.light;
      this.light = { side, until: this.time + time };
      const ours = side === 'tide';
      const { tide, cinder } = this.toll;
      const stolen = (side === 'tide' ? tide : cinder) < COLOSSUS.stolen * (tide + cinder);
      this.past.push({ at: this.time, side, toll: this.toll, stolen });
      this.war.announce(stolen ? (ours ? `You stole the ${name}` : `They stole the ${name}`) : ours ? `Your fleet has the ${name}` : `The enemy has the ${name}`,
        ours ? 'All your ships hit harder and take less damage for a while' : 'For a while their ships hit harder. Fight with your fleet around you', ours ? '#8ff7e0' : '#ff9d86');
      return;
    }
    site.back = this.time + WILD.back[def.kind];
    if (def.kind === 'rare') this.war.heroesOf(side).filter((h) => gap(h.ship.position, def) < WAR.xpReach + 40).forEach((h) => this.war.grant(h));
    if (def.moon && this.war.moon(def.moon) !== this.war.commanders[side].opening?.moon) this.war.tell(side, `${this.war.moon(def.moon).def.name} is free. We can build there now.`);
  }
}
