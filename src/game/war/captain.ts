/** Flies a hero for the computer, by the same rules as the player: it earns, levels, shops, fights and runs away. */
import type { ShipEntity, ShieldArcKey } from '../../types';
import { around, pointNose, steerTo } from '../helm';
import { saveSide } from '../shieldRecharge';
import { forHulls } from '../gunOrder';
import { isHeal } from '../shipGuns';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { wayLength } from './belts';
import { bearing, gap, gapTo, health, type Spot, wrap } from './craft';
import type { Site } from './Camps';
import { canRaise, type Hero, raise, type Track } from './heroes';
import { type Item, itemById, priceOf } from './items';
import { Magpie } from './magpie';
import { aimMissiles, missileOf } from './missiles';
import { fleeTricks, flyRobber, flyTricks, wayHome } from './trickPilots';
import { LEAD } from './rally';
import { outOfShells, wantsUltimate } from './ultimates';
import type { WarController } from './WarController';
import { HOME, otherSide } from './warData';

/** What each ship buys, in this order. */
const LISTS: Record<string, string[]> = {
  tactical_kestrel: ['optics', 'loader', 'bank', 'plating'],
  carrier_osprey: ['hangars', 'matrix', 'optics', 'fabricator'],
  drone_tender: ['optics', 'fabricator', 'network', 'plating'],
  vanguard_brawler: ['bank', 'optics', 'mirror', 'plating'],
  vector_dragoon: ['optics', 'core', 'loader', 'rescue'],
  sanctuary_support: ['banner', 'optics', 'plating', 'core'],
  raider_magpie: ['optics', 'loot', 'dig', 'plating'],
  siege_harrow: ['siege', 'optics', 'phase', 'bank'],
  guard_rampart: ['bank', 'banner', 'mirror', 'plating'],
  sunring_corona: ['optics', 'loader', 'phase', 'plating'],
  trial_halberd: ['optics', 'loader', 'bank', 'plating'],
  twin_pivot: ['optics', 'loader', 'bank', 'plating'],
};
/** Where its points go. An ultimate always comes first. */
const ORDER: Record<string, Track[]> = {
  tactical_kestrel: ['passive', 'skill', 'special'],
  carrier_osprey: ['skill', 'passive', 'special'],
  drone_tender: ['special', 'passive', 'skill'],
  vanguard_brawler: ['passive', 'skill', 'special'], vector_dragoon: ['skill', 'passive', 'special'], sanctuary_support: ['passive', 'special', 'skill'],
  raider_magpie: ['passive', 'special', 'skill'], siege_harrow: ['skill', 'passive', 'special'], guard_rampart: ['skill', 'passive', 'special'],
};
const ESCAPES = new Set(['vector_dragoon', 'raider_magpie', 'vanguard_brawler', 'guard_rampart']);
/** Until this level or time it stays with the camps and out of the attacks of its fleet. */
const GROWN = { level: 5, minutes: 8 };
/** This close to the enemy base it needs its fleet. */
const DEEP = 215;
/** From this level a Magpie goes after refineries. */
const RAIDS = 3;

type Aim = 'shop' | 'army' | 'defend' | 'hunt' | 'raid' | 'camp' | 'haul';

export class Captain {
  private aim: Aim = 'army';
  private site: Site | null = null;
  private goal: Spot;
  private thinkIn = 0;
  private fireIn = 0;
  private fleeing = false;
  private turn: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  private turnIn = 6;
  private lookIn = 0;
  private robbing = false;
  /** On its way out again after a pass, for ships that also shoot behind them. */
  private past = false;
  /** How far it turns away from its target to bend its missiles. */
  private swing = 0;
  private readonly shares: number[] = [];
  /** Seconds of a duel with the other hero, and how long it has had enough of that. */
  private duel = 0;
  private bored = 0;

  /** `skill` from 0 to 1: how fast it fires, how well it turns its shields, and how early it leaves a fight. */
  constructor(private readonly war: WarController, readonly hero: Hero, readonly skill: number) {
    this.goal = { ...hero.ship.position };
  }

  private get home(): Spot {
    return HOME[this.hero.side];
  }

  update(dt: number, engine: SpaceCombatEngine) {
    const { hero, war } = this;
    const { ship } = hero;
    if (ship.isDestroyed) {
      this.fleeing = false;
      return;
    }
    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.thinkIn = 0.7;
      this.improve();
      this.think();
    }
    if (hero.drawn && (hero.drawn.until < war.time || hero.drawn.to.isDestroyed)) hero.drawn = null;
    const left = health(ship);
    // A Magpie does not stay for a long fight
    const bold = (hero.tricks instanceof Magpie ? 0.36 : 0.24) + 0.14 * this.skill;
    const wild = this.aim === 'camp' ? 'all' : 'roused';
    const around = war.foesNear(hero.side, ship.position, 95, wild);
    const danger = war.danger(hero.side, ship.position, 85, wild);
    const friends = war.might(hero.side, ship.position, 95);
    if (!this.fleeing && (left < bold || (left < 0.55 && danger > 2.2 * friends))) this.fleeing = true;
    // Nobody dies for a base that the fleet cannot take
    if (!this.fleeing && danger > 1.4 * friends && gap(ship.position, HOME[otherSide(hero.side)]) < DEEP) this.fleeing = true;
    if (this.fleeing && left > 0.9 && gap(ship.position, HOME[otherSide(hero.side)]) > DEEP + 60) this.fleeing = false;

    // On the run, and on its way with crystal, it aims at whoever it can hit without turning
    this.lookIn -= dt;
    if (this.lookIn <= 0 && (this.fleeing || this.aim === 'haul' || this.robbing)) {
      this.lookIn = 0.6;
      ship.targetId = war.inSights(hero, around)?.id ?? ship.targetId;
    }
    this.shootAt(dt, engine, around);
    if (this.fleeing) return this.flee(dt, engine, around);
    this.bored = Math.max(0, this.bored - dt);
    if (this.aim === 'haul') return void steerTo(ship, this.goal, { bend: this.bend });
    const robbing = this.aim === 'hunt' && flyRobber(war, hero, this.goal, danger);
    this.robbing = !!robbing;
    if (robbing) {
      ship.waypoint = null;
      pointNose(ship, robbing.heading);
      ship.targetSpeed = ship.shipClass.maxSpeed * robbing.pace;
      return;
    }
    const foe = this.pick(around);
    // Two heroes can keep each other busy for ever, but there is a war to win
    this.duel = foe && !foe.craft ? this.duel + dt : Math.max(0, this.duel - dt * 0.5);
    if (this.duel > 28 && foe && health(foe) > 0.5) [this.duel, this.bored] = [0, 30];
    ship.targetId = foe?.id ?? null;
    if (foe && this.aim !== 'shop') {
      ship.waypoint = null;
      this.fight(dt, engine, foe, danger, friends);
    } else {
      if (hero.setup.classId === 'sanctuary_support' && Math.random() < dt && war.skillWait(hero) === 0) war.useSkill(engine, hero);
      this.travel(this.goal);
    }
  }

  // ---------------------------------------------------------------- What to do next

  private wants(): { item: Item; price: number } | null {
    const { hero } = this;
    for (const grade of [1, 2, 3]) {
      for (const id of LISTS[hero.setup.classId]) {
        const have = hero.items.find((o) => o.id === id)?.grade ?? 0;
        if (have >= grade) continue;
        const item = itemById(id);
        const price = priceOf(hero.items, item);
        return price === null ? null : { item, price };
      }
    }
    return null;
  }

  private improve() {
    const { hero, war } = this;
    if (hero.points > 0) {
      const order = ORDER[hero.setup.classId];
      const track = canRaise(hero, 'ultimate') ? 'ultimate' : [...order].filter((t) => canRaise(hero, t)).sort((a, b) => hero.ranks[a] - hero.ranks[b] || order.indexOf(a) - order.indexOf(b))[0];
      if (track) raise(hero, track);
    }
    for (let next = this.wants(); next && war.canBuy(hero) && hero.credits >= next.price; next = this.wants()) war.buy(hero, next.item);
  }

  private think() {
    const { hero, war } = this;
    const { side, ship } = hero;
    const commander = war.commanders[side];
    const next = this.wants();
    const rich = !!next && hero.credits >= next.price * (hero.level > 5 ? 1.5 : 1.05);
    const calm = !war.foesNear(side, ship.position, 90).length;
    if (this.aim === 'shop' && !hero.docked && (rich || health(ship) < 0.85)) return;
    if ((rich || health(ship) < 0.6) && (calm || (next && hero.credits > next.price * 2.5))) {
      this.aim = 'shop';
      this.goal = commander.spot([0, 48]);
      return;
    }
    const { plan, army, raid, guard } = commander;
    if (plan.alarm && plan.at) {
      this.aim = 'defend';
      this.goal = plan.at;
      return;
    }
    const home = wayHome(war, hero);
    if (home) {
      this.aim = 'haul';
      this.goal = home;
      return;
    }
    // A young hero earns experience and credits at the camps, the war can wait
    const raider = hero.setup.classId === 'raider_magpie';
    const grown = hero.level >= GROWN.level || war.time > GROWN.minutes * 60;
    // A raider goes out earlier, for a relic of its own and then for crystal
    if (raider && hero !== war.flanker && (grown || hero.level >= RAIDS) && ((!hero.relic && this.toCamp(true)) || this.hunt())) return;
    if (!grown && this.toCamp()) return;
    if (hero === war.flanker && hero.level >= 2) {
      if (this.hunt()) return;
      if (raid && raid.mode !== 'home') {
        this.aim = 'raid';
        this.goal = raid.centre();
        return;
      }
    }
    if (grown && army && army.mode !== 'home') {
      this.aim = 'army';
      this.goal = army.centre();
      return;
    }
    if (grown && commander.muster) {
      this.aim = 'army';
      this.goal = guard.centre();
      return;
    }
    const { clear } = commander;
    if (clear && clear.mode !== 'home') {
      this.site = commander.clearing;
      this.aim = 'camp';
      this.goal = clear.prize?.position ?? clear.centre();
      return;
    }
    if (grown && raid && raid.mode !== 'home') {
      this.aim = 'raid';
      this.goal = raid.centre();
      return;
    }
    // On its own: a camp, or whatever is badly guarded, a refinery and its miners first
    if (this.toCamp()) return;
    if (grown && this.hunt()) return;
    this.aim = 'army';
    this.goal = guard.at;
  }

  /** After a refinery that is badly guarded, or a station that is not finished. */
  private hunt(): boolean {
    const { hero, war } = this;
    const { ship, side } = hero;
    const foe = otherSide(side);
    // A Magpie that can hide dares more
    const might = war.mightOf(ship) * (hero.tricks instanceof Magpie ? (hero.tricks.specialLeft < 12 ? 2.4 : 1.2) : 1);
    const [prey] = war.crafts[foe].filter((s) => (s.craft!.kind === 'refinery' || s.craft!.built < 1) && gap(s.position, HOME[foe]) > DEEP)
      .map((s) => ({ s, guards: war.might(foe, s.position, 110) }))
      .filter(({ guards }) => guards < might * (0.9 + 0.5 * this.skill))
      .sort((a, b) => a.guards - b.guards || gap(a.s.position, ship.position) - gap(b.s.position, ship.position));
    if (!prey) return false;
    this.aim = 'hunt';
    this.goal = prey.s.position;
    return true;
  }

  private toCamp(rare = false): boolean {
    this.site = this.camp(rare);
    if (!this.site) return false;
    this.aim = 'camp';
    this.goal = this.site.mobs[0].position;
    return true;
  }
  /** The best camp to clear alone. The one that its commander wants gone counts as closer. */
  private camp(rare: boolean): Site | null {
    const { hero, war, skill } = this;
    const { ship, side } = hero;
    const { camps, commanders } = war;
    if (health(ship) < 0.55) return null;
    const might = war.mightOf(ship) * (0.8 + 0.5 * skill);
    const helped = (site: Site) => war.might(side, site.def, 90) - (gap(ship.position, site.def) < 90 ? war.mightOf(ship) : 0);
    const priority = hero === war.flanker ? camps.sites.find(s => s.def.moon === 'onyx') : commanders[side].clearing;
    const far = (site: Site) => wayLength(ship.position, site.def) - (site.def.kind === 'rare' && !hero.relic ? 130 : 0) - (site === priority ? 260 : 0) - (site === this.site ? 60 : 0);
    return camps.sites
      .filter((s) => s.mobs.length && (!rare || s.def.kind === 'rare') && gap(s.def, HOME[otherSide(side)]) > 260 && far(s) < 420)
      .filter((s) => camps.might(s) < might + helped(s) && war.might(otherSide(side), s.def, 120) < might)
      .sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  /** Whom to fight: those that are weak and close, but no fight that cannot be won. */
  private pick(near: ShipEntity[]): ShipEntity | undefined {
    const { hero, war } = this;
    const { ship } = hero;
    if (hero.drawn) return hero.drawn.to;
    const others = war.might(hero.side, ship.position, 110);
    const against = war.danger(hero.side, ship.position, 90, this.aim === 'camp' ? 'all' : 'roused');
    if (against > others * 1.9 && against > 200) return undefined;
    const rank = (s: ShipEntity) => gap(s.position, ship.position) - 30 * (1 - health(s)) - (s.id === ship.targetId ? 16 : 0)
      - (!s.craft ? 14 : s.craft.kind === 'miner' && !against ? 25 : 0) + (s.craft?.station ? (s.craft.def.power ? 12 : 30) : 0);
    return near.filter((s) => s.craft || !this.bored).filter((s) => s.mob?.mode !== 'idle' || this.site?.mobs.includes(s)).filter((s) => gap(s.position, this.goal) < 170 || s.id === ship.targetId || !s.craft).sort((a, b) => rank(a) - rank(b))[0];
  }

  // ---------------------------------------------------------------- Flying and shooting

  private bend = (heading: number, far: number) =>
    around(this.hero.ship, this.war.rocksNear(this.hero.ship.position), heading, far) || this.war.pastMoons(this.hero.ship.position, heading, far, 10);

  private travel(to: Spot) {
    const { ship } = this.hero;
    const far = gap(ship.position, to);
    if (far < 26) {
      ship.waypoint = null;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      return;
    }
    // A long way is a course, which the jump drive follows
    if (!ship.waypoint || gap(ship.waypoint, to) > 35) ship.waypoint = { x: to.x, z: to.z };
    steerTo(ship, ship.waypoint, { bend: this.bend });
  }

  private flee(dt: number, engine: SpaceCombatEngine, near: ShipEntity[]) {
    const { hero, war, skill } = this;
    const { ship, setup } = hero;
    const hunted = near.some((s) => war.mightOf(s) > 0);
    // The last way out, for those whose ultimate helps with that
    if (hunted && ESCAPES.has(setup.classId) && hero.ranks.ultimate && !hero.ult.wait && Math.random() < dt * (0.5 + skill)) war.useUltimate(hero);
    if (hero.tricks) fleeTricks(war, hero, hunted);
    else if (setup.classId !== 'vector_dragoon' && war.skillWait(hero) === 0) war.useSkill(engine, hero);
    if (hunted && !hero.tricks) {
      const way = bearing(ship.position, this.home);
      const ahead = Math.abs(wrap(way - ship.rotation.y)) < 0.6;
      (ship as ShipEntity & { aiVectorDirection?: { x: number; z: number } }).aiVectorDirection = { x: 0, z: 1 };
      if (war.specialWait(hero) === 0 && (ahead || setup.classId !== 'vector_dragoon')) war.useSpecial(engine, hero);
    }
    this.travel(war.commanders[hero.side].spot([0, 40]));
  }

  private fight(dt: number, engine: SpaceCombatEngine, foe: ShipEntity, danger: number, friends: number) {
    const { hero, war, skill } = this;
    const { ship, setup } = hero;
    const top = ship.shipClass.maxSpeed;
    const far = gapTo(foe, ship.position);
    const way = bearing(ship.position, foe.position);
    const near = war.foesNear(hero.side, ship.position, 34).length;
    const missiles = missileOf(ship);
    this.turnIn -= dt * (missiles ? 3 : 1);
    if (this.turnIn <= 0) {
      this.turnIn = 3 + Math.random() * 3;
      this.turn = this.better();
      if (missiles) this.swing = aimMissiles(war, ship, foe, far);
    }
    const left = health(ship);
    const course = flyTricks(war, hero, { foe, far, way, danger, friends, turn: this.turn, skill });
    if (hero.tricks || setup.plain) {
      // Its abilities are dealt with, or it has none
    } else if (setup.classId === 'vanguard_brawler') {
      if (left < 0.75 && war.skillWait(hero) === 0) war.useSkill(engine, hero);
      if (near >= 2 && war.specialWait(hero) === 0) war.useSpecial(engine, hero);
    } else if (setup.classId === 'sanctuary_support') {
      if (war.skillWait(hero) === 0) war.useSkill(engine, hero);
      const hurt = war.crafts[hero.side].filter((s) => !s.craft!.station && gap(s.position, ship.position) < 65 && health(s) < 0.7).length;
      if (war.specialWait(hero) === 0 && (left < 0.6 || hurt >= 2)) war.useSpecial(engine, hero);
    } else if (hero.air) {
      hero.air.pilot();
    } else {
      const charge = ship.plasmaCharge!;
      const aimed = Math.abs(wrap(way - ship.rotation.y)) < 0.35;
      if (!charge.isCharging && war.skillWait(hero) === 0 && far < 44) engine.startPlasmaCharge(ship);
      if (charge.isCharging && charge.chargeTime > 0.6 + 0.8 * skill && aimed && far < 46) engine.releasePlasmaCharge(ship, foe);
      if (war.specialWait(hero) === 0 && far < 40 && (danger > friends || skill > 0.7)) {
        (ship as ShipEntity & { aiVectorDirection?: { x: number; z: number } }).aiVectorDirection = { x: this.turn, z: 0.3 };
        war.useSpecial(engine, hero);
      }
    }
    const together = war.crafts[hero.side].filter((s) => s.craft!.def.power && !s.craft!.station && gap(s.position, ship.position) < 90).length;
    if (hero.rallyWait === 0 && (together >= LEAD.worth || (together && danger > 260)) && hero.ranks.rally) war.callRally(hero);
    if (hero.ranks.ultimate && !hero.ult.wait && Math.random() < dt * (0.3 + 2 * skill) && wantsUltimate(war, hero, foe, danger)) war.useUltimate(hero);

    // Off the marked ground first, as soon as it has noticed
    const out = Math.random() < 0.25 + skill ? war.camps.wayOut(ship.position) ?? outOfShells(war, hero.side, ship.position) : null;
    if (out !== null) {
      pointNose(ship, out + this.bend(out, 30));
      ship.targetSpeed = top;
      return;
    }
    if (course) {
      pointNose(ship, course.heading + (course.pace > 0.3 ? this.bend(course.heading, 30) : 0));
      ship.targetSpeed = top * course.pace;
      return;
    }
    if (missiles && far < 74) {
      const heading = way + this.swing;
      pointNose(ship, heading + this.bend(heading, 30));
      // Never closer than it has to be: it only speeds up once its nose points away
      const off = Math.abs(wrap(heading - way));
      const away = Math.abs(wrap(ship.rotation.y - way)) > 1.4;
      ship.targetSpeed = top * (far < 46 ? (away ? 1 : 0) : off < 0.5 && far < 60 ? 0.15 : 0.5);
      return;
    }
    const torpedo = ship.weapons.find(forHulls);
    if (torpedo && Math.abs(torpedo.localFacingAngle ?? 0) > 2) {
      // Weapons ahead and behind: it flies at its target, past it, and turns round again
      if (far < 16) this.past = true;
      else if (far > (torpedo.currentCooldown > 1.5 ? 34 : 50)) this.past = false;
      const heading = way + (this.past ? Math.PI : 0);
      pointNose(ship, heading + this.bend(heading, 30));
      ship.targetSpeed = top * (this.past ? 0.85 : far > 50 ? 1 : 0.6);
      return;
    }
    const reach = hero.air ? 72 : setup.ranges * 0.72;
    if (far > reach) {
      steerTo(ship, foe.position, { stop: false, bend: this.bend });
      return;
    }
    // A Wisp needs its nose on the target while it charges, and a torpedo for an open side as well, the others show a broadside
    const nose = torpedo ? torpedo.currentCooldown < 1 && !war.barred(foe, ship, torpedo) : setup.classId === 'vector_dragoon' && (ship.plasmaCharge?.isCharging || war.skillWait(hero) < 1.5);
    const side = setup.classId === 'sanctuary_support' ? 0.6 : 1.35;
    const heading = way - this.turn * (nose ? 0.15 : far < reach * 0.4 ? 2.1 : side);
    pointNose(ship, heading + this.bend(heading, 30));
    ship.targetSpeed = top * (nose ? 0.3 : 0.55);
  }

  /** The side to show: the one with more shield left. */
  private better(): 1 | -1 {
    const { ship } = this.hero;
    const share = (side: ShieldArcKey) => ship.shields[side].current / (ship.shields[side].max || 1);
    if (Math.random() > this.skill || Math.abs(share('port') - share('starboard')) < 0.12) return this.turn;
    // Turned to the right of the target, its left side faces it
    return share('port') > share('starboard') ? 1 : -1;
  }

  private shootAt(dt: number, engine: SpaceCombatEngine, near: ShipEntity[]) {
    const { hero, war, skill } = this;
    this.fireIn -= dt;
    if (this.fireIn > 0 || !near.length) return;
    if (hero.slip > 0.4) {
      // Not before it is behind its target
      const target = war.find(hero.ship.targetId);
      if (this.aim === 'hunt' || !target || Math.abs(wrap(bearing(target.position, hero.ship.position) - target.rotation.y)) < 2.2) return;
    }
    this.fireIn = 0.15;
    // Missiles wait until the nose is where it should be, or they come in on the wrong side
    const mark = missileOf(hero.ship) && war.find(hero.ship.targetId);
    if (mark && Math.random() < skill && Math.abs(wrap(bearing(hero.ship.position, mark.position) + this.swing - hero.ship.rotation.y)) > 0.45) return;
    war.guns(hero).forEach(({ weapon, index, mark, ready, held }) => {
      if (!ready || held || !mark || isHeal(weapon)) return;
      // A person does not press the key at the very moment that a gun is ready
      const late = (this.shares[index] = (this.shares[index] ?? 0) + 0.15);
      if (late < (1 - skill) * 1.8) return;
      this.shares[index] = 0;
      engine.fireWeapon(hero.ship, index, mark);
    });
    if (skill > 0.5) saveSide(hero.ship);
  }
}
