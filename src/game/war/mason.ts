/** The Mason: a hero ship that helps its fleet with work instead of guns. It mines, carries crystal and builds, all with the one pool of its fleet. */
import { soundManager } from '../../audio/soundManager';
import type { ZoneShip } from '../zone/zoneData';
import { bearing, clamp, gap, plate, roll, type Spot, wrap } from './craft';
import type { Fleet } from './Fleet';
import type { Hero } from './heroes';
import type { Moon, WarController } from './WarController';
import { CRAFT, FLEETS, HOME, otherSide } from './warData';
import type { ShipClass, ShipEntity } from '../../types';

export const MASON: ZoneShip = {
  classId: 'works_mason', title: 'Mason', role: 'Builder',
  pitch: 'Mines crystal, builds turrets and refineries, and leaves the big fights to others.',
  hull: 400, shield: 80, ranges: 48,
  weapons: { mason_turret: { baseDamage: 22, cooldown: 3 }, mason_cutter: { baseDamage: 32, cooldown: 4.5 } },
  skill: { name: 'Mining beam', hint: 'Digs crystal out of a moon' },
  special: { ability: 'turret', name: 'Turret', hint: 'Builds a turret in front of you', cooldown: 5 },
};

/** The first number of each list is never used, the others belong to the ranks of an upgrade. */
export const WORKS = {
  /** Crystal that it can carry, and digs in a second. */
  hold: [0, 100, 135, 180, 235],
  dig: [0, 2.4, 3, 3.8, 4.8],
  /** Metres from the edge of the moon. */
  reach: 30,
  /** The bright seam of a moon gives this much more. Half its width in radians, and what it holds. */
  seam: 2.5, wide: 0.5, rich: 160,
  /** Metres from the edge of a station to unload, and crystal in a second. */
  dock: 12, unload: 60,
  /** Experience and credits for a crystal that was brought in, and experience for one that was built with. */
  xp: 0.65, pay: 0.55, built: 0.4,
  /** It has to stay this close to what it builds. */
  near: 45,
  turrets: [0, 3, 4, 5, 6],
  sturdy: [0, 1, 1.2, 1.4, 1.65],
  price: [0, 1, 0.88, 0.76],
  /** Times as fast as a builder. */
  speed: [0, 1.3, 1.6, 2],
  miners: [0, 0, 1, 2],
  /** Seconds until the builders of the fleet finish what it left behind. */
  left: 20,
  /** It can take in this share more than its hold has room for, and is this much slower once that is full too. */
  over: 0.5, heavy: 0.4,
  /** Crystal that goes straight from the hold into a yard or a laboratory: seconds that the work there is done sooner, for every 100. */
  rush: 10,
  /** For the first load from a refinery that it built, and credits once the refinery has paid for itself. */
  first: { xp: 40, pay: 60 }, repaid: 80,
  /** It is the only hero of its fleet and does not fight, so all hulls, shields and guns of the fleet are this much stronger: at level 1, and more with every level. */
  forge: { base: 0.05, level: 0.04 },
  /** Metres from which its stations notice a fleet that comes for them. */
  watch: 280,
  /** Share of the hull that it repairs in a second on stations close by. */
  mend: 0.012,
};

export type Work = 'turret' | 'refinery';
export interface BuildOrder {
  kind: Work;
  at: Spot;
  moon: Moon | null;
  cost: number;
  /** Nothing stands there until it is paid for. */
  station: ShipEntity | null;
  /** Seconds that nobody has worked on it. */
  left: number;
}
interface Seam { way: number; left: number }

export class Works {
  load = 0;
  /** The moon that it digs at. */
  digging: Moon | null = null;
  unloading = false;
  order: BuildOrder | null = null;
  wait = 0;
  /** Everything that it brought in, and built. */
  brought = 0;
  built = 0;
  private batch = 0;
  private beat = 0;
  private spark = 0;
  /** It takes in more than there is room for. */
  private greedy = false;
  /** The usual values of the ship, for when it is not too heavy. */
  private light: ShipClass | null = null;
  /** Seconds that the last load saved at a yard or a laboratory. */
  private saved = 0;
  private lookIn = 0;
  /** Enemies on their way to one of its stations. */
  alarm: { at: ShipEntity; ships: number; seconds: number; until: number } | null = null;
  private readonly warned = new WeakMap<Fleet, Set<string>>();
  private readonly seams = new Map<Moon, Seam>();

  constructor(private readonly war: WarController, private readonly hero: Hero) {}

  get hold(): number {
    return Math.round(WORKS.hold[this.hero.ranks.skill] * (1 + this.hero.effects.dig));
  }
  get full(): boolean {
    return this.load >= this.hold - 0.01;
  }
  /** The most that it can take in at all. */
  get brim(): number {
    return Math.round(this.hold * (1 + WORKS.over));
  }
  private get fleet() {
    return this.war.commanders[this.hero.side];
  }
  private get at(): Spot {
    return this.hero.ship.position;
  }
  /** What its buttons say, for the player only. */
  private say(text: string, bad = true) {
    if (this.hero !== this.war.player) return;
    this.war.say(this.at, text, 'note');
    if (bad) soundManager.playAlertBeep();
  }

  // ---------------------------------------------------------------- Mining

  /** The part of a moon that shines gives much more. It starts away from the refinery, and moves on once it is empty. */
  seamOf(moon: Moon): Seam {
    const known = this.seams.get(moon);
    if (known && known.left > 0) return known;
    const way = known ? known.way + roll(1.3, 2.3) * (Math.random() < 0.5 ? 1 : -1) : bearing(moon.def, HOME[this.hero.side]) + roll(1.5, 2.2) * (moon.def.x > 0 ? 1 : -1);
    const next = { way: wrap(way), left: WORKS.rich };
    this.seams.set(moon, next);
    return next;
  }
  /** The moon that the beam reaches from here. */
  moonNear(more = 0): Moon | null {
    const far = (m: Moon) => gap(m.def, this.at) - m.rim;
    return this.war.moons.filter((m) => m.left > 0 && far(m) < WORKS.reach + more).sort((a, b) => far(a) - far(b))[0] ?? null;
  }
  atSeam(moon: Moon): boolean {
    return Math.abs(wrap(bearing(moon.def, this.at) - this.seamOf(moon).way)) < WORKS.wide;
  }

  /** The mining beam goes on, or off. */
  mine(): boolean {
    if (this.hero.ship.isDestroyed) return false;
    if (this.digging) {
      this.digging = null;
      return true;
    }
    const moon = this.moonNear();
    if (this.load >= this.brim - 0.01) this.say('There is no more room at all');
    else if (!moon) this.say('Fly closer to a moon');
    else {
      this.greedy = this.full;
      this.digging = moon;
      this.beat = 0;
    }
    return !!this.digging;
  }

  private dig(dt: number, moon: Moon) {
    if (gap(moon.def, this.at) - moon.rim > WORKS.reach + 4) {
      this.digging = null;
      this.say('Too far from the moon');
      return;
    }
    const seam = this.seamOf(moon);
    const rich = this.atSeam(moon);
    const { ranks, effects } = this.hero;
    const most = this.greedy ? this.brim : this.hold;
    const got = Math.min(moon.left, most - this.load, WORKS.dig[ranks.skill] * (1 + effects.dig) * (rich ? WORKS.seam : 1) * dt);
    moon.left -= got;
    this.load += got;
    if (rich) seam.left -= got;
    this.beat -= dt;
    if (this.beat <= 0) {
      this.beat = 1.05;
      this.war.drill(this.hero.ship, moon, rich ? seam.way : undefined);
    }
    if (this.load < most - 0.01 && moon.left > 0) return;
    this.digging = null;
    if (this.full) this.say(this.greedy ? `Packed full: ${Math.round(this.load)} crystal` : `Hold full: ${Math.round(this.load)} crystal`, false);
    if (this.hero === this.war.player) soundManager.playPickup();
  }

  /** The station that takes the crystal from here: a refinery or the command station, or one that is at work and gets on faster with it. */
  dock(): ShipEntity | undefined {
    return this.war.crafts[this.hero.side].filter((s) => (s.craft!.kind === 'refinery' || s.craft!.kind === 'command' || this.works(s)) && s.craft!.built >= 1 && gap(s.position, this.at) < s.craft!.def.room + WORKS.dock)
      .sort((a, b) => Number(this.works(b)) - Number(this.works(a)))[0];
  }
  /** A yard that builds a ship, or a laboratory that works on something. */
  works(station: ShipEntity): boolean {
    const { kind, making } = station.craft!;
    return kind === 'shipyard' || kind === 'drydock' ? !!making : kind === 'lab' && !!this.fleet.research;
  }
  /** Crystal straight into a yard or a laboratory. */
  private hurry(dock: ShipEntity, crystal: number) {
    const job = dock.craft!.kind === 'lab' ? this.fleet.research : dock.craft!.making;
    if (!job || !this.works(dock)) return;
    const seconds = Math.min(Math.max(0, job.left - 0.1), (crystal / 100) * WORKS.rush);
    job.left -= seconds;
    this.saved += seconds;
  }

  private unload(dt: number) {
    const dock = this.load > 0 && !this.digging ? this.dock() : undefined;
    this.unloading = !!dock;
    if (dock) {
      const { kind } = dock.craft!;
      const got = Math.min(this.load, WORKS.unload * dt);
      this.load -= got;
      this.batch += got;
      this.brought += got;
      this.fleet.earn(got, kind === 'lab' ? 'base' : kind === 'shipyard' || kind === 'drydock' ? 'fleet' : undefined);
      this.hurry(dock, got);
      this.war.shipment(dock, got);
      this.spark -= dt;
      if (this.spark <= 0) {
        this.spark = 0.45;
        this.war.beam(this.hero.ship, dock, '#8ff7e0', 0.8, 0.6, 'repair');
      }
      if (this.load > 0.01) return;
      this.load = 0;
    }
    if (this.batch < 1) return;
    const [sum, { ship }] = [Math.round(this.batch), this.hero];
    this.batch = 0;
    if (this.saved >= 1) this.war.say({ ...ship.position, y: 5 }, `Done ${Math.round(this.saved)} s sooner`, 'heal');
    this.saved = 0;
    this.fleet.note(sum, 'Mined by you', 'hero', ship.position, this.war.placeOf(ship.position));
    this.war.teach(this.hero, Math.round(sum * WORKS.xp), ship.position);
    this.war.pay(this.hero, Math.round(sum * WORKS.pay), ship.position);
    if (this.hero === this.war.player) soundManager.playPickup();
  }

  // ---------------------------------------------------------------- Building

  priceOf(kind: Work): number {
    return kind === 'turret' ? CRAFT.turret.cost : Math.round((CRAFT.refinery.cost * WORKS.price[this.hero.ranks.rally]) / 5) * 5;
  }
  get turrets(): number {
    return this.war.crafts[this.hero.side].filter((s) => s.craft!.owner === this.hero.ship.id).length;
  }
  get mostTurrets(): number {
    return WORKS.turrets[this.hero.ranks.special];
  }

  /** Where it would stand, or why it cannot be built here. */
  siteFor(kind: Work): { at: Spot; moon: Moon | null } | string {
    const { war, at: here } = this;
    const { side, ship } = this.hero;
    const free = (at: Spot, moon?: Moon) => this.fleet.isFree(at, CRAFT[kind].room, moon?.def.id) && !war.rocksNear(at).some((r) => !r.cover && gap(r.position, at) < r.radius + CRAFT[kind].room);
    if (gap(here, HOME[otherSide(side)]) < 190) return 'Too close to the enemy base';
    if (kind === 'turret') {
      if (this.turrets >= this.mostTurrets) return `You have ${this.mostTurrets} turrets, the most you can keep`;
      const way = ship.rotation.y;
      const at = { x: here.x + Math.sin(way) * 16, z: here.z + Math.cos(way) * 16 };
      if (war.moons.some((m) => gap(m.def, at) < m.rim + 8) || !free(at)) return 'Something is in the way here';
      return { at, moon: null };
    }
    const far = (m: Moon) => gap(m.def, here) - m.rim;
    const [moon] = [...war.moons].sort((a, b) => far(a) - far(b));
    if (far(moon) > 62) return 'A refinery has to stand beside a moon';
    if (moon.refinery && !moon.refinery.isDestroyed) return `${moon.def.name} already has a refinery`;
    if (moon.left <= 200) return 'This moon has no crystal left';
    if (war.camps.guardsOf(moon)) return 'Its guards have to go first';
    const way = bearing(moon.def, here);
    const at = [0, 0.35, -0.35, 0.7, -0.7].map((turn) => ({ x: moon.def.x + Math.sin(way + turn) * (moon.def.radius + 27), z: moon.def.z + Math.cos(way + turn) * (moon.def.radius + 27) })).find((a) => free(a, moon));
    return at ? { at, moon } : 'Something is in the way here';
  }

  /** Orders a station, or calls off the one that is not paid for yet. */
  build(kind: Work): boolean {
    if (this.hero.ship.isDestroyed) return false;
    const { order } = this;
    if (order && !order.station && order.kind === kind) {
      this.order = this.fleet.kept = null;
      this.say(`${CRAFT[kind].name} called off`, false);
      return true;
    }
    if (order) {
      this.say(`The ${CRAFT[order.kind].name.toLowerCase()} comes first`);
      return false;
    }
    if (this.wait > 0) return false;
    const site = this.siteFor(kind);
    if (typeof site === 'string') {
      this.say(site);
      return false;
    }
    this.order = { kind, ...site, cost: this.priceOf(kind), station: null, left: 0 };
    this.pay(this.order);
    return true;
  }

  private pay(order: BuildOrder) {
    const { war, hero, fleet } = this;
    const { kind, moon, at, cost } = order;
    const lost = moon && ((moon.refinery && !moon.refinery.isDestroyed) || war.camps.guardsOf(moon));
    if (lost || !fleet.isFree(at, CRAFT[kind].room * 0.8, moon?.def.id)) {
      this.order = fleet.kept = null;
      this.say('Somebody else was faster here');
      return;
    }
    if (!fleet.payFor(cost, CRAFT[kind].name, at, war.placeOf(at))) return;
    if (moon) fleet.leaveTo(moon);
    const station = war.add(kind, hero.side, at, fleet.facing);
    const craft = station.craft!;
    craft.built = 0;
    craft.owner = kind === 'turret' ? hero.ship.id : null;
    craft.founder = kind === 'refinery' ? hero.ship.id : null;
    craft.moon = moon?.def.id ?? null;
    if (kind === 'turret') {
      const by = WORKS.sturdy[hero.ranks.special];
      const { front, port, back, starboard } = craft.def.sides;
      craft.def = { ...craft.def, hull: craft.def.hull * by, sides: { front: front * by, port: port * by, back: back * by, starboard: starboard * by } };
      plate(station, fleet.armourUp);
    }
    station.hull = station.maxHull * 0.1;
    Object.values(station.shields).forEach((arc) => (arc.current = 0));
    if (moon) moon.refinery = station;
    order.station = station;
    this.wait = this.hero.setup.special.cooldown;
    war.flash({ kind: 'warpIn', position: { x: at.x, y: 0, z: at.z }, color: FLEETS[hero.side].color });
  }

  /** Within reach of what it builds. */
  get close(): boolean {
    const { station } = this.order ?? {};
    return !!station && gap(station.position, this.at) < station.craft!.def.room + WORKS.near;
  }
  /** The builders of the fleet leave it alone. */
  tends = (station: ShipEntity) => this.order?.station === station;

  private construct(dt: number, order: BuildOrder) {
    const { station, kind, moon } = order;
    if (!station) return this.pay(order);
    if (station.isDestroyed) {
      this.order = null;
      return;
    }
    if (!this.close) {
      order.left += dt;
      if (order.left > WORKS.left) this.order = null;
      return;
    }
    order.left = 0;
    const { war, hero, fleet } = this;
    const craft = station.craft!;
    const part = (dt * WORKS.speed[kind === 'refinery' ? hero.ranks.rally : 1]) / craft.def.time;
    craft.built = Math.min(1, craft.built + part);
    station.hull = Math.min(station.maxHull, station.hull + station.maxHull * 0.9 * part);
    this.weld(station);
    if (craft.built < 1) return;
    Object.values(station.shields).forEach((arc) => (arc.current = arc.max));
    this.order = null;
    this.built++;
    fleet.built[kind] = (fleet.built[kind] ?? 0) + 1;
    war.tell(hero.side, moon ? `Your refinery at ${moon.def.name} is working. Miners are on their way.` : 'Your turret is ready.');
    war.teach(hero, Math.round(craft.def.cost * WORKS.built), station.position);
    if (moon) {
      const way = bearing(moon.def, station.position);
      for (let i = 0; i < WORKS.miners[hero.ranks.rally]; i++) {
        const out = moon.def.radius + 27 + craft.def.room + 6;
        war.add('miner', hero.side, { x: moon.def.x + Math.sin(way + 0.2 * (i - 0.5)) * out, z: moon.def.z + Math.cos(way + 0.2 * (i - 0.5)) * out }, way).craft!.order = { do: 'mine' };
      }
    }
    if (hero === war.player) soundManager.playContractDone();
  }

  /** The beam that builds and repairs. */
  private weld(station: ShipEntity) {
    if (this.war.time < this.spark) return;
    this.spark = this.war.time + 0.8;
    this.war.weldWith(this.hero.ship, station);
  }
  /** Stations close by get their hull back while there is nothing else to do. */
  private repair(dt: number) {
    if (this.digging || this.unloading) return;
    const [worn] = this.war.crafts[this.hero.side].filter((s) => s.craft!.station && s.craft!.built >= 1 && s.craft!.kind !== 'command' && s.hull < s.maxHull && gap(s.position, this.at) < s.craft!.def.room + WORKS.near)
      .sort((a, b) => a.hull / a.maxHull - b.hull / b.maxHull);
    if (!worn) return;
    worn.hull = Math.min(worn.maxHull, worn.hull + worn.maxHull * WORKS.mend * dt);
    this.weld(worn);
  }

  // ---------------------------------------------------------------- Every step

  /** A ship that carries too much is slow. */
  private weigh() {
    const { ship } = this.hero;
    this.light ??= ship.shipClass;
    const much = clamp((this.load - this.hold) / (this.brim - this.hold || 1), 0, 1);
    const top = Math.round(this.light.maxSpeed * (1 - WORKS.heavy * much) * 10) / 10;
    if (ship.shipClass.maxSpeed === top) return;
    // What the throttle is set to stays the same
    ship.targetSpeed *= top / ship.shipClass.maxSpeed;
    ship.shipClass = much ? { ...this.light, maxSpeed: top } : this.light;
  }

  /** The refineries that it built. */
  get founded(): ShipEntity[] {
    return this.war.crafts[this.hero.side].filter((s) => s.craft!.founder === this.hero.ship.id && s.craft!.built >= 1);
  }
  /** Looks out for fleets that come for one of its stations. */
  private watch() {
    const { war, hero } = this;
    if (this.alarm && (this.alarm.until < war.time || this.alarm.at.isDestroyed)) this.alarm = null;
    const { army, raid } = war.commanders[otherSide(hero.side)];
    const mine = war.crafts[hero.side].filter((s) => s.craft!.founder === hero.ship.id || s.craft!.owner === hero.ship.id);
    [army, raid].forEach((fleet) => {
      if (!fleet?.ships.length || fleet.mode === 'home' || fleet.post) return;
      const from = fleet.centre();
      const [at] = mine.filter((s) => gap(s.position, fleet.goal) < 110 && gap(s.position, from) < WORKS.watch).sort((a, b) => gap(a.position, from) - gap(b.position, from));
      if (!at) return;
      const seconds = Math.max(0, Math.round((gap(at.position, from) - 70) / Math.max(4, Math.min(...fleet.ships.map((s) => s.craft!.def.speed)) * 0.9)));
      const ships = fleet.ships.length;
      this.alarm = { at, ships, seconds, until: war.time + 1.5 };
      const known = this.warned.get(fleet) ?? new Set<string>();
      if (known.has(at.id) || seconds < 4) return;
      this.warned.set(fleet, known.add(at.id));
      if (hero !== war.player) return;
      war.show(`Raiders on their way to ${at.craft!.kind === 'refinery' ? 'your refinery' : 'your turrets'}`, `${ships} ${ships === 1 ? 'ship' : 'ships'} at ${war.placeOf(at.position)} in about ${seconds} seconds`, '#ff9d86', 6);
      war.tell(hero.side, `${ships} of their ships are heading for your ${war.describe(at)}.`, true);
      war.revision++;
    });
  }

  update(dt: number) {
    this.wait = Math.max(0, this.wait - dt);
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.5;
      this.watch();
    }
    this.weigh();
    if (this.digging) this.dig(dt, this.digging);
    this.unload(dt);
    if (this.order) this.construct(dt, this.order);
    else this.repair(dt);
  }
  /** The ship is gone, and what it carried with it. */
  lose() {
    this.load = this.batch = this.saved = 0;
    this.digging = null;
    this.unloading = false;
    if (this.order && !this.order.station) this.order = this.fleet.kept = null;
  }

  /** What it is doing, for the line above the guns. */
  status(): string | null {
    const { order, digging, load, hold } = this;
    const held = `${Math.floor(load)} of ${this.greedy && load > hold - 1 ? this.brim : hold}`;
    if (order && !order.station) return `The ${CRAFT[order.kind].name.toLowerCase()} waits for ${Math.max(1, Math.ceil(order.cost - this.fleet.crystal))} more crystal. ${order.kind === 'turret' ? 'Q' : 'R'} calls it off.`;
    if (order) return `${this.close ? 'Building the' : 'Come back to finish the'} ${CRAFT[order.kind].name.toLowerCase()}: ${Math.floor(order.station!.craft!.built * 100)}%`;
    if (digging) return `Mining ${digging.def.name}: ${held}${this.atSeam(digging) ? ', from the bright seam' : ''}`;
    if (this.unloading) {
      const dock = this.dock();
      return dock && this.works(dock) ? `Unloading at the ${dock.craft!.def.name.toLowerCase()}, its work is done sooner` : `Unloading: ${Math.ceil(load)} left`;
    }
    if (load > hold + 1) return `Overloaded: ${held}. The ship is slow until it unloads.`;
    if (this.full) return `The hold is full: ${held}. Unload it, or press E to overload the ship.`;
    return load >= 1 ? `${held} crystal in the hold` : null;
  }
}
