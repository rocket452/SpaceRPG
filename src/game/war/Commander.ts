/** The computer that runs one of the two fleets: it mines, builds, researches and sends its ships to war. Both sides think alike. */
import type { ShipEntity } from '../../types';
import { rockGap } from './belts';
import { bearing, type Craft, gap, health, plate, roll, type Spot } from './craft';
import type { Site } from './Camps';
import { HERO } from './heroes';
import { Fleet } from './Fleet';
import { Gathering } from './gathering';
import { type Intent, intentsOf } from './intents';
import { WORKS } from './mason';
import { type Opening, OPENING } from './opening';
import { LEAD } from './rally';
import type { Moon, WarController } from './WarController';
import { CRAFT, CraftKind, FLEETS, HOME, isStation, otherSide, RALLY, ShipKind, Side, SITES, StationKind, WAR, YARDS } from './warData';

/** A station that somebody is on the way to build, or is building. */
export interface Job {
  kind: StationKind;
  at: Spot;
  moon: string | null;
  builder: ShipEntity;
  station: ShipEntity | null;
  /** So many times as fast as usual. */
  quick?: number;
}
interface Wish {
  what: 'craft' | 'guns' | 'armour';
  kind?: CraftKind;
  at?: Spot;
  moon?: string;
  cost: number;
}
/** What the commander is up to, for the player on the same side. */
export interface Plan {
  text: string;
  at: Spot | null;
  /** Something of ours is under attack. */
  alarm: boolean;
}

/** Seconds between the call to attack and the start, so that everybody can be there. */
export const MUSTER = 18;

/** Crystal is kept for the base, and for armed ships. */
export type Purse = 'base' | 'fleet';
/** Crystal that was spent, came back, or was brought in by the hero. */
export interface Entry {
  id: number;
  /** Below zero when it was spent. */
  amount: number;
  what: string;
  where?: string;
  /** Hero for what the player did. */
  from: Purse | 'hero';
  at: number;
}

/** Crystal and seconds for each level of the laboratory. */
const RESEARCH = [{ cost: 200, time: 40 }, { cost: 320, time: 50 }, { cost: 460, time: 60 }];
export const MINERS = 4;
/** Crystal for ships that lies about unused. */
const IDLE = 320;

export class Commander {
  /** Crystal for stations and miners, and for armed ships. */
  purse: Record<Purse, number> = { base: WAR.crystal, fleet: 0 };
  mined = 0;
  /** Crystal that comes in, in a minute. */
  rate = 0;
  /** The latest changes, the newest last. */
  readonly ledger: Entry[] = [];
  /** What it buys next, or why it does not. */
  saving: Record<Purse, { what: string; cost: number } | string> = { base: 'Nothing to build', fleet: 'No shipyard yet' };
  private counted = 0;
  /** Crystal that was stolen and is not on the list yet. */
  robbed = 0;
  private robbedAt = 0;
  private robbedFrom: ShipEntity | null = null;
  /** What the hero ordered, as long as there is not enough crystal for it. */
  kept: { what: string; cost: number } | null = null;
  guns = 0;
  armour = 0;
  research: { what: 'guns' | 'armour'; left: number; total: number } | null = null;
  jobs: Job[] = [];
  /** Ships at home, and those that were sent out. */
  readonly guard: Fleet;
  army: Fleet | null = null;
  raid: Fleet | null = null;
  /** Sent out against the guards of a moon. */
  clear: Fleet | null = null;
  /** The guards that are in the way of the next refinery. */
  clearing: Site | null = null;
  plan: Plan = { text: 'Setting up the base', at: null, alarm: false };
  /** Everything that it is up to, the most important first. */
  intents: Intent[] = [];
  /** The next attack, while the fleet still gathers. */
  muster: { target: ShipEntity; at: number } | null = null;
  /** The first order of the war. */
  opening: Opening | null = null;
  /** The moon that it is saving for. */
  claim: { moon: Moon; at: Spot } | null = null;
  built: Partial<Record<CraftKind, number>> = {};
  lost: Partial<Record<CraftKind, number>> = {};
  /** What this one likes better: more moons, more ships, or better ones. */
  readonly gathering: Gathering;
  readonly mood = { greed: roll(-1, 1), nerve: roll(-1, 1), craft: roll(-1, 1) };
  private thinkIn = Math.random();
  private raidAt = roll(190, 260);
  private rest = 0;
  threat: { at: ShipEntity; until: number } | null = null;
  /** What each yard is saving for. */
  private readonly next = new Map<string, ShipKind>();
  private told = 0;
  private readonly asked = new Set<string>();

  constructor(private readonly war: WarController, readonly side: Side, readonly income: number) {
    this.guard = new Fleet(war, side, 'guard', this.spot(RALLY));
    this.gathering = new Gathering(war, this);
  }

  /** A place seen from the command station, with the enemy ahead. */
  spot([left, ahead]: [number, number]): Spot {
    const { x, z } = HOME[this.side];
    const front = this.side === 'tide' ? 1 : -1;
    return { x: x + left * front, z: z + ahead * front };
  }
  get facing() {
    return this.side === 'tide' ? 0 : Math.PI;
  }
  private get own() {
    return this.war.crafts[this.side];
  }
  get gunsUp() {
    return 1 + WAR.guns * this.guns + this.forge;
  }
  get armourUp() {
    return 1 + WAR.armour * this.armour + this.forge;
  }
  /** What the Mason of this fleet adds to all hulls, shields and guns. */
  get forge() {
    const mason = this.war.heroesOf(this.side).find((h) => h.works);
    return mason ? WORKS.forge.base + WORKS.forge.level * (mason.level - 1) : 0;
  }
  /** Better hulls and shields for all that is there already. */
  refit() {
    this.own.forEach((s) => plate(s, this.armourUp));
  }
  all(kind: CraftKind): ShipEntity[] {
    return this.own.filter((s) => s.craft!.kind === kind);
  }
  ready(kind: CraftKind): ShipEntity[] {
    return this.own.filter((s) => s.craft!.kind === kind && s.craft!.built >= 1);
  }
  get armed(): ShipEntity[] {
    return this.own.filter((s) => !s.craft!.station && s.craft!.def.power > 0 && s.craft!.kind !== 'drone');
  }

  /** Miners bring it, and then the commander shares it out. Straight from a hero it can go to one purse. */
  earn(crystal: number, all?: Purse) {
    const got = crystal * this.income;
    this.mined += got;
    if (all) {
      this.purse[all] += got;
      return;
    }
    const minutes = this.war.time / 60;
    // First the base, then more and more ships
    const early = minutes < 2 ? 0.8 : minutes < 5 ? 0.58 : minutes < 10 ? 0.45 : 0.3;
    const share = this.threat ? 0.15 : Math.min(0.9, early + 0.08 * this.mood.greed);
    this.purse.base += got * share;
    this.purse.fleet += got * (1 - share);
  }

  get crystal(): number {
    return this.purse.base + this.purse.fleet;
  }
  /** Writes down what crystal was used for, and shows it where that happens. */
  note(amount: number, what: string, from: Entry['from'], at: Spot, where?: string) {
    const { war, side, ledger } = this;
    ledger.push({ id: (ledger[ledger.length - 1]?.id ?? 0) + 1, amount, what, where, from, at: war.time });
    if (ledger.length > 10) ledger.shift();
    if (side !== 'tide' || gap(at, war.player.ship.position) > 220) return;
    war.say({ x: at.x, y: 9, z: at.z }, `${amount < 0 ? '\u2212' : '+'}${Math.round(Math.abs(amount))} ${from === 'hero' && amount > 0 ? 'crystal' : what}`, 'loot', amount < 0 ? '#ffc861' : '#8ff7e0');
  }
  private spend(purse: Purse, cost: number, what: string, at: Spot, where?: string) {
    this.purse[purse] -= cost;
    this.note(-cost, what, purse, at, where);
  }
  private refund({ kind, at }: Job) {
    this.purse.base += CRAFT[kind].cost;
    this.note(CRAFT[kind].cost, `${CRAFT[kind].name} given up`, 'base', at);
  }

  /** The hero builds something. It comes first: until there is enough for it, nothing else is bought. */
  payFor(cost: number, what: string, at: Spot, where: string): boolean {
    if (this.crystal < cost) {
      this.kept ??= { what: `Your ${what.toLowerCase()}`, cost };
      return false;
    }
    this.kept = null;
    const base = Math.min(cost, this.purse.base);
    this.purse.base -= base;
    this.purse.fleet -= cost - base;
    this.note(-cost, what, 'hero', at, where);
    return true;
  }
  /** What has to wait, and how many seconds longer, if a hero spends this much right now. Nothing if it does not matter. */
  delayOf(cost: number): { what: string; seconds: number } | null {
    const { base, fleet } = this.purse;
    const pace = Math.max(1, this.rate / 60);
    const left = { base: base - Math.min(cost, base), fleet: fleet - Math.max(0, cost - base) };
    const late = (['fleet', 'base'] as const).map((purse) => {
      const next = this.saving[purse];
      if (typeof next === 'string' || next === this.kept) return null;
      const missing = (had: number) => Math.max(0, next.cost - had);
      return { what: next.what, seconds: Math.round((missing(left[purse]) - missing(this.purse[purse])) / (pace * 0.5)) };
    }).filter((l) => !!l && l.seconds >= 2);
    return late[0] ?? null;
  }
  /** A Magpie pulls crystal out of a refinery. Nobody loses more than they have. */
  rob(crystal: number, from: ShipEntity) {
    (['fleet', 'base'] as const).forEach((purse) => {
      const got = Math.min(crystal, Math.max(0, this.purse[purse]));
      this.purse[purse] -= got;
      crystal -= got;
      this.robbed += got;
    });
    this.robbedAt = this.war.time;
    this.robbedFrom = from;
  }
  /** Theft goes on the list once it is over. */
  private count() {
    if (!this.robbed || this.war.time - this.robbedAt < 1.5) return;
    this.note(-this.robbed, 'Stolen by the enemy', 'base', this.robbedFrom!.position, this.war.placeOf(this.robbedFrom!.position));
    this.robbed = 0;
  }
  /** The refinery of the opening is paid for at once, its builder already waits there. */
  claimEarly(moon: Moon, builder: ShipEntity, quick: number) {
    const at = this.besides(moon);
    this.spend('base', CRAFT.refinery.cost, CRAFT.refinery.name, builder.position, moon.def.name);
    this.jobs.push({ kind: 'refinery', at, moon: moon.def.id, builder, station: null, quick });
  }
  /** Somebody else builds the refinery of this moon. */
  leaveTo(moon: Moon) {
    this.jobs = this.jobs.filter((job) => {
      if (job.moon !== moon.def.id || job.station) return true;
      this.refund(job);
      return this.leave(job);
    });
  }

  update(dt: number) {
    // The station itself brings in a little, so that nobody is ever stuck without miners
    if (this.war.command[this.side]) this.earn(WAR.trickle * dt);
    this.count();
    this.work(dt);
    this.guard.update(dt);
    this.army?.update(dt);
    this.raid?.update(dt);
    this.clear?.update(dt);
    this.thinkIn -= dt;
    if (this.thinkIn > 0) return;
    this.thinkIn = 0.5;
    this.rate += ((this.mined - this.counted) * 120 - this.rate) * 0.02;
    this.counted = this.mined;
    if (!this.war.command[this.side]) return;
    this.opening?.update();
    this.watch();
    this.assignMiners();
    if (!this.war.heroesOf(this.side).some((h) => h.works?.order && !h.works.order.station)) this.kept = null;
    this.buy();
    if (this.kept) this.saving.fleet = 'Waits for you';
    else this.train();
    this.lead();
    this.gathering.update();
    this.explain();
  }

  // ---------------------------------------------------------------- Building

  /** What is under construction goes on. */
  private work(dt: number) {
    if (this.research && this.ready('lab').length) {
      this.research.left -= dt;
      if (this.research.left <= 0) {
        const { what } = this.research;
        this[what]++;
        if (what === 'armour') this.refit();
        this.war.tell(this.side, what === 'guns' ? `Our guns are at level ${this.guns + 1} now.` : `Our armour is at level ${this.armour + 1} now.`);
        this.research = null;
      }
    }
    this.own.forEach((yard) => {
      const { making, station, built } = yard.craft!;
      if (!making || !station || built < 1) return;
      making.left -= dt;
      if (making.left > 0) return;
      yard.craft!.making = null;
      this.launch(yard, making.kind as ShipKind);
    });
    this.jobs = this.jobs.filter((job) => this.construct(job, dt));
  }

  private launch(yard: ShipEntity, kind: ShipKind) {
    const out = yard.craft!.def.room + 5;
    const way = this.facing + roll(-0.7, 0.7);
    const at = { x: yard.position.x + Math.sin(way) * out, z: yard.position.z + Math.cos(way) * out };
    const ship = this.war.add(kind, this.side, at, way);
    this.built[kind] = (this.built[kind] ?? 0) + 1;
    if (kind === 'miner') ship.craft!.order = { do: 'mine' };
    else if (kind !== 'builder') this.guard.join(ship);
  }

  /** Returns false once the job is over. */
  private construct(job: Job, dt: number): boolean {
    const { builder, at, kind } = job;
    dt *= job.quick ?? 1;
    if (job.station?.isDestroyed) return this.leave(job);
    if (builder.isDestroyed) {
      if (!job.station) this.refund(job); // nothing was used yet
      return false; // an unfinished station waits for the next builder
    }
    if (this.opening?.holds(builder) || gap(builder.position, at) > CRAFT[kind].room + 13) return true;
    if (!job.station) {
      if (job.moon && this.war.moon(job.moon).refinery) {
        this.refund(job);
        return this.leave(job); // the others were faster
      }
      job.station = this.war.add(kind, this.side, at, this.facing);
      const { craft } = job.station;
      craft!.built = 0;
      craft!.moon = job.moon;
      job.station.hull = job.station.maxHull * 0.1;
      Object.values(job.station.shields).forEach((arc) => (arc.current = 0));
      if (job.moon) this.war.moon(job.moon).refinery = job.station;
    }
    const { station } = job;
    const craft = station.craft!;
    dt *= builder.craft!.haste;
    craft.built = Math.min(1, craft.built + dt / craft.def.time);
    station.hull = Math.min(station.maxHull, station.hull + (station.maxHull * 0.9 * dt) / craft.def.time);
    this.war.weld(builder, station);
    if (craft.built < 1) return true;
    Object.values(station.shields).forEach((arc) => (arc.current = arc.max));
    this.built[kind] = (this.built[kind] ?? 0) + 1;
    if (!job.quick) this.war.tell(this.side, kind === 'refinery' ? `The refinery at ${this.war.moon(craft.moon!).def.name} is working.` : `A ${craft.def.name.toLowerCase()} is ready.`);
    return this.leave(job);
  }

  private leave({ builder }: Job) {
    if (!builder.isDestroyed) builder.craft!.order = { do: 'wait', at: this.spot([roll(-30, 30), roll(38, 52)]) };
    return false;
  }

  jobOf(builder: ShipEntity): Job | undefined {
    return this.jobs.find((j) => j.builder === builder);
  }

  /** Every miner goes to a refinery that still has a moon with crystal and room for it. */
  private assignMiners() {
    const works = this.ready('refinery').filter((r) => this.war.moon(r.craft!.moon!).left > 0);
    const count = new Map(works.map((r) => [r, 0]));
    const free: Craft[] = [];
    this.all('miner').filter((s) => s.craft!.order.do === 'mine').forEach(({ craft }) => {
      if (craft!.works && count.has(craft!.works) && count.get(craft!.works)! < MINERS) count.set(craft!.works, count.get(craft!.works)! + 1);
      else free.push(craft!);
    });
    free.forEach((craft) => {
      const [best] = works.filter((r) => count.get(r)! < MINERS).sort((a, b) => count.get(a)! - count.get(b)!);
      craft.works = best ?? null;
      if (!best) return;
      count.set(best, count.get(best)! + 1);
      craft.step = craft.load ? 'back' : 'out';
    });
  }

  private number(kind: CraftKind): number {
    return this.all(kind).length + this.jobs.filter((j) => j.kind === kind && !j.station).length + this.own.filter((s) => s.craft!.making?.kind === kind).length;
  }

  /** The most important thing that the base lacks. */
  private wish(): Wish | null {
    const minutes = this.war.time / 60 + 0.5 * this.mood.greed;
    this.clearing = this.opening?.guards ?? null;
    const craft = (kind: CraftKind, at?: Spot, moon?: string): Wish => ({ what: 'craft', kind, at, moon, cost: CRAFT[kind].cost });
    const works = this.all('refinery').filter((r) => this.war.moon(r.craft!.moon!).left > 0);
    const mining = works.filter((r) => r.craft!.built > 0.6).length;
    if (this.number('builder') < 1) return craft('builder');
    if (this.number('miner') < Math.min(14, MINERS * mining)) return craft('miner');
    const site = (kind: keyof typeof SITES, most: number): Wish | null => {
      if (this.number(kind) >= most) return null;
      const at = SITES[kind].slice(0, kind === 'turret' ? undefined : most).map((s) => this.spot(s)).find((s) => this.isFree(s, CRAFT[kind].room));
      return at ? craft(kind, at) : null;
    };
    const claims = works.length + this.jobs.filter((j) => j.kind === 'refinery' && !j.station).length;
    const more = (most: number): Wish | null => {
      if (claims >= most) return null;
      const moon = this.nextMoon(true);
      const guards = moon && this.war.camps.guardsOf(moon);
      if (guards) this.clearing = guards; // first they have to go
      return moon && !guards ? craft('refinery', this.besides(moon), moon.def.id) : null;
    };
    // A turret at every refinery outside of the home base
    const outpost = (each: number): Wish | null => {
      for (const works of this.ready('refinery')) {
        if (gap(works.position, HOME[this.side]) < 180) continue; // the base looks after it
        const spots = [0.5, -0.5, 1.1].slice(0, each).map((turn) => {
          const way = bearing(works.position, HOME[otherSide(this.side)]) + turn;
          return { x: works.position.x + Math.sin(way) * 27, z: works.position.z + Math.cos(way) * 27 };
        });
        const near = this.all('turret').filter((t) => gap(t.position, works.position) < 45).length + this.jobs.filter((j) => j.kind === 'turret' && !j.station && gap(j.at, works.position) < 45).length;
        if (near >= each) continue;
        const at = spots.find((s) => this.isFree(s, 5));
        if (at) return craft('turret', at);
      }
      return null;
    };
    const study = (what: 'guns' | 'armour', level: number): Wish | null =>
      this[what] < level && !this.research && this.ready('lab').length ? { what, cost: RESEARCH[this[what]].cost } : null;
    const from = (minute: number, wish: () => Wish | null) => (minutes >= minute ? wish() : null);
    // More crystal than the yards can use: one yard more
    if (this.purse.fleet > IDLE && this.number('shipyard') + this.number('drydock') === this.ready('shipyard').length + this.ready('drydock').length) {
      const yard = site('shipyard', 2) ?? site('drydock', 1) ?? site('shipyard', 3) ?? site('drydock', 2);
      if (yard) return yard;
    }
    return site('shipyard', 1)
      ?? from(1.2, () => more(2))
      ?? from(2.4, () => outpost(1))
      ?? from(3.2 - 0.6 * this.mood.craft, () => site('lab', 1))
      ?? from(3.8, () => site('shipyard', 2))
      ?? from(4.2, () => study(this.mood.nerve > 0 ? 'guns' : 'armour', 1))
      ?? from(5, () => more(3))
      ?? from(5.4, () => site('drydock', 1))
      ?? from(4.5, () => (this.number('builder') < 2 ? craft('builder') : null))
      ?? from(6, () => study(this.mood.nerve > 0 ? 'armour' : 'guns', 1))
      ?? from(6.5, () => site('turret', 4))
      ?? from(8, () => outpost(2))
      ?? from(8, () => study('guns', 2))
      ?? from(9, () => study('armour', 2))
      ?? from(9.5, () => more(4))
      ?? from(10, () => site('drydock', 2))
      ?? from(11, () => site('shipyard', 3))
      ?? from(12, () => study('guns', 3))
      ?? from(12, () => site('turret', 6))
      ?? from(13, () => study('armour', 3));
  }

  /** Nothing stands or is planned there. A plan for `moon` does not count. */
  isFree(at: Spot, room: number, moon?: string): boolean {
    return rockGap(at.x, at.z) > room + 8 && SIDES_FREE(this.war.crafts.tide, at, room) && SIDES_FREE(this.war.crafts.cinder, at, room)
      && !this.jobs.some((j) => !(moon && j.moon === moon && !j.station) && gap(j.at, at) < CRAFT[j.kind].room + room);
  }

  /** The nearest moon that nobody mines, not behind the enemy. One without guards may be a little farther away.
   * `own`: one that the commander may take itself. */
  nextMoon(own = false): Moon | undefined {
    const [home, foe] = [HOME[this.side], HOME[otherSide(this.side)]];
    const late = this.war.time > 330;
    return this.war.moons
      .filter((m) => m.left > 200 && (!m.refinery || m.refinery.isDestroyed) && (!own || m !== this.opening?.reserved) && !this.jobs.some((j) => j.moon === m.def.id))
      .filter((m) => gap(m.def, home) < gap(m.def, foe) * (late ? 1.35 : 0.8))
      .filter((m) => this.war.might(otherSide(this.side), m.def, 120) < 60)
      .map((moon) => ({ moon, far: gap(moon.def, home) + (this.war.camps.guardsOf(moon) ? 230 : 0) }))
      .sort((a, b) => a.far - b.far)[0]?.moon;
  }

  /** Next to a moon, on the side of the home base. */
  private besides({ def }: Moon): Spot {
    const way = bearing(def, HOME[this.side]);
    const out = def.radius + 27;
    return { x: def.x + Math.sin(way) * out, z: def.z + Math.cos(way) * out };
  }

  private buy() {
    // Unfinished stations first
    const idle = this.all('builder').filter((b) => !this.jobOf(b));
    const open = this.own.find((s) => s.craft!.station && s.craft!.built < 1 && !this.jobs.some((j) => j.station === s) && !this.war.heroes.some((h) => h.works?.tends(s)));
    if (open && idle.length) {
      const builder = nearest(idle, open.position)!;
      this.jobs.push({ kind: open.craft!.kind as StationKind, at: { ...open.position }, moon: open.craft!.moon, builder, station: open });
      builder.craft!.order = { do: 'build' };
      return;
    }
    if (this.kept) {
      this.saving.base = this.kept;
      return;
    }
    const wish = this.wish();
    this.claim = wish?.kind === 'refinery' ? { moon: this.war.moon(wish.moon!), at: wish.at! } : null;
    if (wish?.kind && YARDS[wish.kind] && this.purse.fleet > IDLE) {
      const more = Math.max(0, Math.min(this.purse.fleet - IDLE / 2, wish.cost - this.purse.base));
      this.purse.fleet -= more;
      this.purse.base += more;
    }
    if (!wish) {
      this.purse.fleet += this.purse.base;
      this.purse.base = 0;
      this.saving.base = 'Nothing to build';
      return;
    }
    const what = wish.what === 'craft' ? CRAFT[wish.kind!].name : `${wish.what === 'guns' ? 'Guns' : 'Armour'} level ${this[wish.what] + 2}`;
    this.saving.base = { what, cost: wish.cost };
    if (this.purse.base < wish.cost) return;
    if (wish.what !== 'craft') {
      this.spend('base', wish.cost, what, this.ready('lab')[0].position);
      const { time } = RESEARCH[this[wish.what]];
      this.research = { what: wish.what, left: time, total: time };
      return;
    }
    const kind = wish.kind!;
    if (!isStation(kind)) {
      const yard = this.ready('command').find((s) => !s.craft!.making);
      if (yard) this.make(yard, kind, 'base');
      return;
    }
    const builder = nearest(idle, wish.at!);
    if (!builder) return;
    this.spend('base', wish.cost, what, builder.position, this.war.placeOf(wish.at!));
    this.jobs.push({ kind, at: wish.at!, moon: wish.moon ?? null, builder, station: null });
    builder.craft!.order = { do: 'build' };
    this.claim = null;
    if (kind === 'refinery') this.war.tell(this.side, `We expand to ${this.war.moon(wish.moon!).def.name}. A builder is on its way, keep it safe.`, true);
    else if (gap(wish.at!, HOME[this.side]) > 180) this.war.tell(this.side, `A ${what.toLowerCase()} will guard ${this.war.placeOf(wish.at!)}.`);
    else if (kind !== 'turret') this.war.tell(this.side, `Next at the base: a ${['', 'second ', 'third ', 'fourth '][this.number(kind) - 1] ?? ''}${what.toLowerCase()}.`);
  }

  private make(yard: ShipEntity, kind: ShipKind, purse: Purse) {
    const { cost, time, name } = CRAFT[kind];
    this.spend(purse, cost, name, yard.position);
    yard.craft!.making = { kind, left: time, total: time };
  }

  /** Every yard builds what the fleet needs. */
  private train() {
    if (this.armed.length + this.own.filter((s) => s.craft!.making && CRAFT[s.craft!.making.kind].power > 0).length >= WAR.ships) {
      this.saving.fleet = 'The fleet is full';
      return;
    }
    const yards = this.own.filter((s) => s.craft!.built >= 1 && s.craft!.kind !== 'command' && YARDS[s.craft!.kind]);
    this.saving.fleet = yards.length ? 'All yards are busy' : 'No shipyard yet';
    yards.forEach((yard) => {
      const { making, kind } = yard.craft!;
      if (making) return;
      const wanted = this.next.get(yard.id) ?? this.choose(YARDS[kind]!);
      this.next.set(yard.id, wanted);
      if (this.purse.fleet < CRAFT[wanted].cost) {
        if (typeof this.saving.fleet === 'string') this.saving.fleet = { what: CRAFT[wanted].name, cost: CRAFT[wanted].cost };
        return;
      }
      this.make(yard, wanted, 'fleet');
      this.next.delete(yard.id);
    });
  }

  /** What is good against the ships that the enemy has. */
  private choose(kinds: ShipKind[]): ShipKind {
    const theirs = this.war.crafts[otherSide(this.side)].filter((s) => !s.craft!.station && s.craft!.def.power);
    const share = (kind: ShipKind) => theirs.filter((s) => s.craft!.kind === kind).length / (theirs.length || 1);
    const { armed } = this;
    const airDamage = this.war.heroes.reduce((sum, h) => sum + (h.side !== this.side ? h.air?.damage ?? 0 : 0), 0);
    const escorts = Math.min(3, Math.floor(airDamage / 1800));
    if (kinds.includes('flak') && this.number('flak') < escorts && armed.length >= 3) return 'flak';
    const weight: Record<ShipKind, number> = {
      flak: 0,
      miner: 0, builder: 0, drone: 0, battleship: 1,
      frigate: 2.6 + 4 * share('bombard') + 2 * share('tender') + (this.war.time < 200 ? 3 : 0),
      cruiser: 3.4 + 4 * share('frigate') + this.mood.craft,
      bombard: 1.6 + 5 * share('battleship') + (this.war.time > 300 ? 1.4 : 0) + this.mood.nerve * 0.5,
      tender: this.all('tender').length < armed.length / 8 ? 1.8 : 0,
    };
    let left = Math.random() * kinds.reduce((sum, k) => sum + weight[k], 0);
    return kinds.find((k) => (left -= weight[k]) <= 0) ?? kinds[0];
  }

  // ---------------------------------------------------------------- War

  /** Whether anything of ours is under attack. */
  private watch() {
    const { time } = this.war;
    if (this.threat && (this.threat.until < time || this.threat.at.isDestroyed)) this.threat = null;
    const worth = (s: ShipEntity) => (s.craft!.kind === 'command' ? 3 : s.craft!.station ? 2 : 1);
    const [hit] = this.own
      .filter((s) => (s.craft!.station || s.craft!.kind === 'miner') && time - s.craft!.lastHit < 3)
      .sort((a, b) => worth(b) - worth(a));
    if (!hit) return;
    if (!this.threat || worth(hit) >= worth(this.threat.at)) this.threat = { at: hit, until: time + 7 };
  }

  private lead() {
    const { war, side } = this;
    const { time } = war;
    const minutes = time / 60;
    const foe = otherSide(side);
    [this.army, this.raid, this.clear].forEach((fleet) => {
      if (!fleet) return;
      if (fleet.mode === 'home' && gap(fleet.at, this.spot(RALLY)) < 60) {
        fleet.ships.forEach((s) => this.guard.join(s));
        fleet.ships = [];
      }
      if (fleet.ships.length) return;
      if (fleet === this.army) {
        this.army = null;
        this.rest = time + 14;
      } else if (fleet === this.raid) this.raid = null;
      else this.clear = null;
    });

    // Those at home stand up for everything that is ours, unless there is no hope
    const home = this.spot(RALLY);
    const { guard, threat } = this;
    if (threat) {
      const against = war.might(foe, threat.at.position, 150);
      const near = gap(threat.at.position, HOME[side]) < 230;
      if (near || guard.might > 0.7 * against) guard.go(threat.at.position, null);
      else guard.go(home, null);
      // The army turns round if the base itself is in danger and it is not about to win
      if (this.army && near && this.army.mode !== 'home' && against > guard.might * 1.2 + 200 && gap(this.army.at, HOME[foe]) > 300) this.army.goHome();
      if (this.clear && near && this.clear.mode !== 'home' && against > guard.might) this.clear.goHome();
    } else guard.go(home, null);

    this.clearMoon();
    const strong = 230 + 62 * minutes - 60 * this.mood.nerve;
    const against = war.fleetMight(foe);
    const full = this.armed.length >= WAR.ships - 2;
    // Later on a smaller fleet will do, above all while the enemy has hardly any ships left
    const enough = Math.min(strong, minutes > WAR.last ? 650 : minutes > WAR.weary ? 1000 : 1500);
    const chance = minutes > 9 && guard.might > 1.6 * against + 380;
    if (this.muster) {
      const { target, at } = this.muster;
      if (threat) {
        this.muster = null;
        war.tell(side, 'The attack has to wait. The base comes first.', true);
      } else if (target.isDestroyed) this.muster = null;
      else if (time >= at && !(time < at + LEAD.patience && war.heroesOf(side).some((h) => h.joining && gap(h.ship.position, guard.centre()) > HERO.rally.reach * 0.8))) {
        this.muster = null;
        this.send().attack(target);
        war.tell(side, `All ships, go. Our goal is the ${war.goalName(target)}.`, true);
      }
    } else if (!this.army && !this.gathering.busy && !threat && time > this.rest && minutes > 2.6 - MUSTER / 60
      && (chance || (guard.might > enough && (guard.might > 0.72 * against || full || minutes > WAR.weary)))) {
      // The Colossus is worth more than any station, if there are enough of them. It may be out since a while
      const { colossus } = war.camps;
      const target = colossus && guard.might > 1.35 * war.mightOf(colossus) ? colossus : this.target(guard.might);
      if (target) {
        this.muster = { target, at: time + MUSTER };
        war.heroesOf(side).forEach((h) => war.giveRally(h));
        war.call(side, target, MUSTER);
      }
    }

    // A few frigates after the miners
    if (!this.raid && !this.army && !this.muster && !this.gathering.busy && !threat && time > this.raidAt) {
      this.raidAt = time + roll(120, 190);
      const quick = guard.ships.filter((s) => s.craft!.kind === 'frigate').slice(0, 4);
      const [prey] = war.crafts[foe].filter((s) => s.craft!.kind === 'refinery' && war.might(foe, s.position, 110) < 1.3 * quick.reduce((sum, q) => sum + war.mightOf(q), 0))
        .sort((a, b) => war.might(foe, a.position, 100) - war.might(foe, b.position, 100));
      if (quick.length >= 3 && prey) {
        this.raid = new Fleet(war, side, 'raid', guard.centre());
        quick.forEach((s) => { guard.leave(s); this.raid!.join(s); });
        this.raid.attack(prey);
        war.tell(side, `Frigates, go after their miners at the ${war.describe(prey)}.`);
      }
    }
  }

  /** All ships at home set out as one fleet. */
  send(): Fleet {
    const { guard } = this;
    this.army = new Fleet(this.war, this.side, 'army', guard.centre());
    guard.ships.forEach((s) => this.army!.join(s));
    guard.ships = [];
    return this.army;
  }

  /** Sends as many ships as it takes against the guards of the moon that it wants. The hero may be there already. */
  private clearMoon() {
    const { war, side, guard, clearing } = this;
    if (!clearing?.mobs.length || this.clear || this.army || this.muster || this.gathering.busy || this.threat) return;
    // The first pirates are left to the hero, unless it is a Mason
    const first = clearing === this.opening?.guards;
    const escort = first && !!this.opening!.mason;
    if (first && war.time < (escort ? 3 : OPENING.patience)) return;
    const { def } = clearing;
    const help = war.heroesOf(side).filter((h) => gap(h.ship.position, def) < 120).reduce((sum, h) => sum + war.mightOf(h.ship), 0);
    const need = Math.max(30, 1.45 * war.camps.might(clearing) - 0.8 * help);
    if (!this.asked.has(def.id) && !first) {
      this.asked.add(def.id);
      war.tell(side, `We want to mine at ${war.moon(def.moon!).def.name}, but the moon is guarded. Clear it if you can.`, true);
    }
    if (!guard.ships.length || (guard.might < need && !escort)) return;
    this.clear = new Fleet(war, side, 'clear', guard.centre());
    let sent = 0;
    [...guard.ships].sort((a, b) => a.craft!.def.power - b.craft!.def.power).forEach((ship) => {
      if (sent > need * 1.25) return;
      sent += war.mightOf(ship);
      guard.leave(ship);
      this.clear!.join(ship);
    });
    this.clear.attack(clearing.mobs[0]);
    war.tell(side, `${this.clear.ships.length} ${this.clear.ships.length === 1 ? 'ship clears' : 'ships clear'} the guards at ${war.moon(def.moon!).def.name}. Then we can mine there.`, true);
  }

  /** What to attack: whatever is worth it and not too well defended. With enough ships, the command station itself. */
  target(might: number, from: Spot = this.guard.at): ShipEntity | null {
    const { war } = this;
    const foe = otherSide(this.side);
    const command = war.command[foe];
    if (!command) return null;
    const worth: Partial<Record<CraftKind, number>> = { refinery: 260, shipyard: 170, drydock: 210, lab: 120, turret: 60 };
    const minutes = war.time / 60;
    const bold = might > 1.9 * war.fleetMight(foe) + 420 || minutes > WAR.weary + 3;
    const list = war.crafts[foe].filter((s) => s.craft!.station).map((station) => {
      const { kind } = station.craft!;
      const guarded = war.stationMight(foe, station.position, 85);
      const value = kind === 'command' ? (bold ? 900 : -500) : worth[kind] ?? 0;
      return { station, score: value - 0.55 * gap(station.position, from) - (0.5 * guarded * 600) / Math.max(200, might) };
    });
    list.sort((a, b) => b.score - a.score);
    return list[0]?.station ?? null;
  }

  // ---------------------------------------------------------------- For the player

  private explain() {
    const { war, army, threat, raid, muster } = this;
    const { time } = war;
    this.intents = this.side === 'tide' ? intentsOf(war, this) : [];
    if (threat) {
      const what = war.describe(threat.at);
      this.plan = { text: threat.at.craft!.kind === 'command' ? 'Our command station is under attack' : `Our ${what} is under attack`, at: { ...threat.at.position }, alarm: true };
      if (time - this.told > 25) {
        this.told = time;
        war.tell(this.side, `The ${what} is under attack!`, true);
      }
      return;
    }
    if (muster) {
      this.plan = { text: `The fleet gathers for an attack on the ${war.goalName(muster.target)}`, at: this.guard.centre(), alarm: false };
    } else if (army?.prize) {
      const what = war.describe(army.prize);
      const text = army.mode === 'home' ? 'The fleet falls back' : army.mode === 'fight' ? `The fleet fights at the ${what}` : `The fleet is on its way to the ${what}`;
      this.plan = { text, at: { ...army.at }, alarm: false };
    } else if (army) this.plan = { text: 'The fleet falls back', at: { ...army.at }, alarm: false };
    else if (this.clear && this.clear.mode !== 'home') this.plan = { text: `A few ships clear the guards at ${war.placeOf(this.clear.prize?.position ?? this.clear.goal)}`, at: { ...this.clear.at }, alarm: false };
    else if (this.clearing && this.clearing === this.opening?.guards) this.plan = { text: `Clear the pirates at ${war.moon(this.clearing.def.moon!).def.name}`, at: { x: this.clearing.def.x, z: this.clearing.def.z }, alarm: false };
    else if (this.clearing) this.plan = { text: `The guards at ${war.moon(this.clearing.def.moon!).def.name} are in the way of our next refinery`, at: { x: this.clearing.def.x, z: this.clearing.def.z }, alarm: false };
    else if (raid?.prize && raid.mode !== 'home') this.plan = { text: `Frigates hunt miners at the ${war.describe(raid.prize)}`, at: { ...raid.at }, alarm: false };
    else {
      const { length } = this.guard.ships;
      this.plan = { text: length ? `The fleet gathers at home, ${length} ${length === 1 ? 'ship' : 'ships'} so far` : 'The base is being set up', at: this.spot(RALLY), alarm: false };
    }
  }

  /** The state of the war in one number: ships, stations and savings. */
  get worth() {
    return this.own.reduce((sum, s) => sum + s.craft!.def.cost * health(s) * s.craft!.built, 0) + this.purse.base + this.purse.fleet;
  }
  get name() {
    return FLEETS[this.side].commander;
  }
}

const SIDES_FREE = (list: ShipEntity[], at: Spot, room: number) => list.every((s) => !s.craft!.station || gap(s.position, at) > s.craft!.def.room + room);
const nearest = (list: ShipEntity[], at: Spot): ShipEntity | undefined => [...list].sort((a, b) => gap(a.position, at) - gap(b.position, at))[0];
