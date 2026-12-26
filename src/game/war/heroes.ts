/** The two hero ships: the player's and that of the enemy captain. They play by the same rules. */
import { ROUTE, MISSILE } from './kestrel';
import { AIR, type Hangar } from './osprey';
import type { ShipClass, ShipEntity } from '../../types';
import { type Jump, noJump } from '../jumpDrive';
import { isGun } from '../shipGuns';
import { RECHARGE, rechargeOf, SIDES } from '../shieldRecharge';
import type { Part } from '../zone/parts';
import { buildPilotShip } from '../zone/zoneShips';
import { type Effects, effectsOf, NOTHING, type Owned } from './items';
import { AEGIS, AEGIS_TEXTS } from './aegis';
import { HARROW, HARROW_TEXTS } from './harrow';
import { MAGPIE, MAGPIE_TEXTS } from './magpie';
import { type Works, WORKS } from './mason';
import { RAMPART, RAMPART_TEXTS } from './rampart';
import { PASSIVES } from './passives';
import { relicById } from './relics';
import { HELP } from './support';
import { RANK_WAIT, type Tricks, type WarShip } from './tricks';
import { noUltimate, type Ultimate, ULTIMATES } from './ultimates';
import { Side, TEAM, WAR } from './warData';

export const HERO = {
  maxLevel: 12,
  /** Every level adds this share of what the ship had at level 1. */
  hull: 0.07, shield: 0.06, damage: 0.04, recharge: 0.03,
  /** Seconds until a lost ship is back, and more per level. */
  respawn: 7, respawnLevel: 1.4,
  rally: { reach: 90, damage: [0.25, 0.35, 0.5], shelter: 0.2, time: [8, 10, 12], cooldown: 50 },
  /** Levels at which a Rally gets stronger by itself, the refineries of a Mason get better, and an ultimate can take another point. */
  leads: [3, 7, 11], founds: [1, 4, 8], ultimate: [6, 9, 12],
};
/**
 * What the war changes about the ships of the other maps, so that each of them is worth taking. Here a crowd
 * shoots back: whoever stands in it needs more, and whoever strikes from its edge less.
 */
export const FIT: Record<string, { hull: number; shield: number; damage: number }> = {
  vanguard_brawler: { hull: 1, shield: 1, damage: 0.96 },
  vector_dragoon: { hull: 1.16, shield: 1.16, damage: 0.94 },
  sanctuary_support: { hull: 0.87, shield: 0.87, damage: 0.92 },
  raider_magpie: { hull: 1.04, shield: 1.06, damage: 1.08 },
  siege_harrow: { hull: 1.08, shield: 1.08, damage: 1.03 },
};
const AS_IS = { hull: 1, shield: 1, damage: 1 };
/** Quick at first, so that the ultimate comes in time for the first big fights. The last levels belong to the end of the war. */
export const xpToNext = (level: number) => 65 + 20 * (level - 1) + 9 * (level - 1) ** 2;

/** What a point can go into. The order is that of the keys 6 to 9. */
export type Track = 'passive' | 'skill' | 'special' | 'ultimate';
export const TRACKS: Track[] = ['passive', 'skill', 'special', 'ultimate'];
export const tracksOf = (setup: WarShip): Track[] => (setup.plain ? [] : TRACKS);
export const MOST: Record<Track, number> = { passive: 4, skill: 4, special: 4, ultimate: 3 };

export interface Hero {
  air?: Hangar;
  ship: ShipEntity;
  setup: WarShip;
  side: Side;
  level: number;
  xp: number;
  credits: number;
  /** Not spent yet. */
  points: number;
  /** The Rally of a combat ship, and the refineries of a Mason, get better by themselves. */
  ranks: Record<Track | 'rally', number>;
  items: Owned[];
  effects: Effects;
  /** What all its damage is multiplied by. */
  damage: number;
  jump: Jump;
  lastHit: number;
  /** When it last hurt somebody. */
  lastShot: number;
  calm: boolean;
  /** At the home base. */
  docked: boolean;
  /** In an asteroid belt, where only ships close by see it. */
  hidden: boolean;
  gone: number;
  /** Seconds that the rally lasts, and until the next one. */
  rally: number;
  rallyWait: number;
  /** How long the wait was at first. */
  rallyFull: number;
  /** On the way to its fleet, wherever that goes. */
  joining: boolean;
  /** How often it led ships with a Rally. */
  rallied: number;
  ult: Ultimate;
  /** Finds from the Relic Keepers, and the one that it carries. */
  relics: string[];
  relic: string | null;
  /** Seconds until the emergency capacitor, the Glass Heart, the phase drive and the stall rounds are ready again. */
  rescueWait: number;
  heartWait: number;
  phaseWait: number;
  stallWait: number;
  /** Seconds in which nothing hits it, thanks to the phase drive. */
  phased: number;
  /** What it destroyed since it was last shot down. The other side gets a bounty for that. */
  streak: number;
  /** The ship as it was before an Overdrive. */
  usual: ShipClass | null;
  /** Enemies around a Meridian. */
  pressed: number;
  /** An enemy that forces it to fight them. */
  drawn: { to: ShipEntity; until: number } | null;
  /** Seconds that the guns of a Wisp hit harder after its burst. */
  surge: number;
  kills: number;
  /** Wild ones that it finished off. */
  hunted: number;
  /** Seconds that parts of the ship are still knocked out by one of them. */
  hurt: Record<Part, number>;
  /** Hold, mining beam and building sites, only on a Mason. */
  works: Works | null;
  /** E and Q of the ships that only this war has. */
  tricks: Tricks | null;
  /** Seconds that a Magpie is hidden from everybody. */
  slip: number;
  deaths: number;
  dealt: number;
  /** Hull that came back, collected to show one number for all of it. */
  back: number;
  /** Points of hull and shield that it gave back to its fleet, and those it was not paid for yet. */
  mended: number;
  owed: number;
}

/** What each rank of an ability does, for each ship. */
export interface Upgrade { name: string; text: (rank: number) => string }
export const SKILL = {
  heal: [0, 0.3, 0.4, 0.5, 0.62],        // Rebalance: share of all shields
  plasma: [0, 1, 1.25, 1.5, 1.8],
  mend: [0, 1, 1.35, 1.7, 2.1],
  wait: RANK_WAIT,
  mine: [0, 105, 150, 205, 270],
  mineReach: [0, 26, 28, 31, 34],
  surge: [0, 0.15, 0.3, 0.45, 0.6],
  wave: [0, 1, 1.35, 1.75, 2.2],
};
const pc = (n: number) => `${Math.round(n * 100)}%`;
export function upgradeOf(setup: WarShip, track: Track | 'rally'): Upgrade {
  if (track === 'passive') return PASSIVES[setup.classId];
  if (track === 'ultimate') return ULTIMATES[setup.classId];
  if (setup.classId === 'carrier_osprey') {
    if (track === 'skill') return { name: setup.skill.name, text: (r) => `${Math.min(6, 3 + r)} interceptors, ${r === 4 ? '16 damage and 25% evasion' : '12 damage'} each. Order within ${AIR.reach} m. Shift + E recalls Alpha` };
    if (track === 'special') return { name: setup.special.name, text: (r) => `${r >= 3 ? 3 : 2} bombers, ${r >= 2 ? 110 : 85} damage each${r === 4 ? ', +50% against exposed hull' : ''}. Hold Q to rotate, release to attack. Shift + Q recalls Bravo` };
  }
  if (track === 'rally' && setup.classId === 'works_mason') {
    return { name: 'Refinery', text: (r) => `Builds a refinery beside a moon, paid by your fleet${r > 1 ? `, ${pc(1 - WORKS.price[r])} cheaper and faster. ${WORKS.miners[r] > 1 ? `${WORKS.miners[r]} miners come` : 'A miner comes'} with it` : ''}` };
  }
  if (track === 'rally') {
    const { damage, time, shelter } = HERO.rally;
    return { name: 'Rally', text: (r) => `The warships within ${HERO.rally.reach} m go for your target. They do ${pc(damage[r - 1])} more damage and take ${pc(shelter)} less for ${time[r - 1]} s` };
  }
  if (setup.classId === 'works_mason') {
    if (track === 'skill') return { name: setup.skill.name, text: (r) => `Digs crystal near a moon, ${r > 1 ? `${pc(WORKS.dig[r] / WORKS.dig[1] - 1)} faster, ` : ''}${WORKS.seam} times as much at the bright seam. The hold takes ${WORKS.hold[r]}` };
    return { name: setup.special.name, text: (r) => `Builds a turret in front of you, paid by your fleet. You can keep ${WORKS.turrets[r]}${r > 1 ? `, each ${pc(WORKS.sturdy[r] - 1)} sturdier` : ''}` };
  }
  const own = track === 'skill' ? setup.skill : setup.special;
  const wait = (r: number) => (r > 1 ? `, and it is ready ${pc(1 - SKILL.wait[r])} sooner` : '');
  const texts: Record<string, [Upgrade['text'], Upgrade['text']]> = {
    vanguard_brawler: [(r) => `Evens out your shields and restores ${pc(SKILL.heal[r])} of them${wait(r)}`, (r) => `A mine that does ${SKILL.mine[r]} damage to everything within ${SKILL.mineReach[r]} m${wait(r)}`],
    vector_dragoon: [(r) => `${r > 1 ? `Plasma does ${pc(SKILL.plasma[r] - 1)} more damage` : 'Hold to charge a plasma shot'}${wait(r)}`, (r) => `Pushes you over, and your damage is up by ${pc(SKILL.surge[r])} for 5 s${wait(r)}`],
    sanctuary_support: [(r) => `Repairs the ship that needs it most, or the friendly ship you picked${r > 1 ? `, ${pc(SKILL.mend[r] - 1)} more` : ''}. A ship of your fleet also does ${pc(HELP.lift[r])} more damage for ${HELP.mendTime} s${wait(r)}`, (r) => `Repairs every friendly ship within 70 m${r > 1 ? `, ${pc(SKILL.wave[r] - 1)} more` : ''}. They also do ${pc(HELP.lift[r])} more damage for ${HELP.waveTime} s${wait(r)}`],
    tactical_kestrel: [
      r => `E cycles power every 3 s. +${ROUTE.reload[r]}% reload, +${ROUTE.recharge[r]}% shield regeneration or +${ROUTE.speed[r]}% speed. Shift + E reverses.`,
      r => `Aim with the bow. Deals ${MISSILE.damage[r]} and slows by 45% for ${MISSILE.slow[r]} s. Half damage and duration within 13 m.`,
    ],
    [MAGPIE.classId]: MAGPIE_TEXTS, [HARROW.classId]: HARROW_TEXTS, [RAMPART.classId]: RAMPART_TEXTS, [AEGIS.classId]: AEGIS_TEXTS,
  };
  return { name: own.name, text: texts[setup.classId][track === 'skill' ? 0 : 1] };
}

export function buildHero(id: string, name: string, setup: WarShip, side: Side, isPlayer: boolean): Hero {
  const ship = buildPilotShip(id, name, setup, isPlayer);
  ship.team = TEAM[side];
  if (side === 'cinder') ship.faction = 'cinder';
  const hero: Hero = {
    ship, setup, side, level: 1, xp: 0, credits: WAR.credits, points: setup.plain ? 0 : 1, ranks: { passive: 0, skill: 1, special: 1, ultimate: 0, rally: 0 }, items: [], effects: { ...NOTHING }, damage: 1,
    jump: noJump(), lastHit: -99, lastShot: -99, calm: true, docked: true, hidden: false, gone: 0, rally: 0, rallyWait: 0, rallyFull: 0, joining: false, rallied: 0, ult: noUltimate(), usual: null, relics: [], relic: null, rescueWait: 0, heartWait: 0, phaseWait: 0, stallWait: 0, phased: 0, streak: 0, pressed: 0, drawn: null, surge: 0, kills: 0, hunted: 0, hurt: { engines: 0, weapons: 0, shields: 0 }, deaths: 0, dealt: 0, back: 0, mended: 0, owed: 0, works: null, tricks: null, slip: 0,
  };
  tune(hero, true);
  return hero;
}

/** Sets what the ship can do from its level, upgrades and items. `whole` also repairs it, otherwise it keeps its share. */
export function tune(hero: Hero, whole = false) {
  const { ship, setup, level, ranks } = hero;
  ranks.rally = Math.max(ranks.rally, (hero.works || setup.classId === 'works_mason' ? HERO.founds : HERO.leads).filter((l) => l <= level).length);
  const e = (hero.effects = effectsOf(hero.items, hero.relic ? relicById(hero.relic).gives : {}));
  const up = level - 1;
  const fit = FIT[setup.classId] ?? AS_IS;
  hero.damage = fit.damage * (1 + HERO.damage * up) * (1 + e.damage);

  const hull = Math.round(setup.hull * fit.hull * (1 + HERO.hull * up) * (1 + e.hull));
  ship.hull = whole ? hull : (ship.hull / ship.maxHull) * hull;
  ship.maxHull = hull;
  const shield = Math.round(setup.shield * fit.shield * (1 + HERO.shield * up) * (1 + e.shield));
  SIDES.forEach((side) => {
    const arc = ship.shields[side];
    const most = Math.round(shield * (setup.sides?.[side] ?? 1));
    arc.current = whole ? most : (arc.current / (arc.max || 1)) * most;
    arc.max = most;
  });
  rechargeOf(ship).stream = RECHARGE.stream * (1 + HERO.recharge * up) * (1 + e.recharge);

  const before = ship.weapons.map((w) => `${w.id}${w.range}`).join();
  const waits = new Map(ship.weapons.map((w) => [w.id, w.currentCooldown]));
  const heals = 1 + 0.12 * up;
  ship.weapons = ship.shipClass.weaponSlots.map((slot) => {
    const gun = isGun(slot);
    const factor = gun ? 1 / (1 + e.loader) : (1 - e.cool) * SKILL.wait[ranks.skill];
    const mends = slot.isHealHull || slot.isHealShield;
    return {
      ...slot, range: Math.round(slot.range * (1 + (gun ? e.reach : 0))), cooldown: slot.cooldown * factor,
      baseDamage: slot.baseDamage * (mends ? heals * SKILL.mend[ranks.skill] : 1), currentCooldown: waits.get(slot.id) ?? 0,
    };
  });
  // Its arcs are drawn again
  if (before !== ship.weapons.map((w) => `${w.id}${w.range}`).join()) ship.refits = (ship.refits ?? 0) + 1;

  if (!ship.isDestroyed) hero.air?.fit();
  ship.abilities.forEach((ability) => {
    const special = ability.id === setup.special.ability;
    ability.cooldown = (special ? setup.special.cooldown : 10) * (1 - e.cool) * SKILL.wait[special ? ranks.special : ranks.skill];
  });
}

/** What every step of a hero's experience is worth. Returns true for a new level. */
export function learn(hero: Hero, xp: number): boolean {
  if (hero.level >= HERO.maxLevel) return false;
  hero.xp += xp;
  let up = false;
  while (hero.level < HERO.maxLevel && hero.xp >= xpToNext(hero.level)) {
    hero.xp -= xpToNext(hero.level);
    hero.level++;
    if (!hero.setup.plain) hero.points++;
    up = true;
  }
  if (hero.level >= HERO.maxLevel) hero.xp = 0;
  if (up) tune(hero);
  return up;
}

/** Whether a point can go into this ability now. An ultimate has to wait for its levels. */
export const canRaise = (hero: Hero, track: Track) =>
  hero.points > 0 && hero.ranks[track] < (track === 'ultimate' ? HERO.ultimate.filter((l) => l <= hero.level).length : MOST[track]);
export function raise(hero: Hero, track: Track): boolean {
  if (!canRaise(hero, track)) return false;
  hero.points--;
  hero.ranks[track]++;
  tune(hero);
  return true;
}
