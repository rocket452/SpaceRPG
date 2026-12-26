/**
 * The ultimate of each hero ship, on F. It opens at level 6 and grows at levels 9 and 12. Every ship has one that nobody
 * else has, strong enough to turn a fight, and slow to come back. Both sides use them by the same rules.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { SIDES } from '../shieldRecharge';
import { isGun } from '../shipGuns';
import { bearing, gap, gapTo, health, roll, type Spot } from './craft';
import { Aegis, BLAST, DRONES } from './aegis';
import { Kestrel, ROUTE } from './kestrel';
import type { Hero } from './heroes';
import { repairShip, reward } from './support';
import type { WarController } from './WarController';
import { otherSide } from './warData';

const pc = (n: number) => `${Math.round(n * 100)}%`;

/** The first number of each list is never used, the others belong to the ranks. */
export const ULTIMATE = {
  /** Meridian: ships in the dome take less, and their shields come back by this share a second. */
  fortress: { reach: 46, time: [0, 8, 10, 12], shelter: [0, 0.45, 0.55, 0.65], refill: [0, 0.025, 0.035, 0.045] },
  /** Wisp: times as fast, as quick to turn, and as quick to load. */
  overdrive: { time: [0, 10, 10, 10], speed: [0, 1.4, 1.5, 1.6], turn: [0, 1.45, 1.6, 1.75], load: [0, 1.6, 1.9, 2.2] },
  /** Solace: a place that repairs everybody in it, by these shares a second. Stations get less. */
  field: { reach: 55, time: [0, 12, 14, 16], hull: [0, 0.018, 0.024, 0.03], shield: [0, 0.03, 0.04, 0.05], station: 0.2 },
  /** Mason: drones that fight for it, and repairs around it. */
  yard: { reach: 50, time: [0, 25, 28, 32], drones: [0, 3, 4, 5], hull: [0, 0.01, 0.014, 0.018] },
  /** Magpie: seconds that every enemy around it can neither move nor shoot. */
  blackout: { reach: 55, time: [0, 3.5, 4.5, 5.5], hero: 0.55 },
  /** Harrow: shells that come down around a target. */
  barrage: { reach: 135, spread: 22, wide: 12, first: 1.6, every: 0.42, shells: [0, 9, 12, 15], damage: [0, 95, 110, 130], station: 1.5 },
  /** Osprey: reserve drones and faster sorties. */
  deploy: { time: [0, 15, 20, 25], cooldown: [120, 120, 105, 90] },
  /** Rampart: every enemy around has to shoot at it, while it takes much less. */
  draw: { reach: 72, time: [0, 6, 7, 8], shelter: [0, 0.55, 0.63, 0.7], refill: 0.45, back: [0, 0.2, 0.25, 0.3] },
};
const { fortress, overdrive, field, yard, blackout, barrage, deploy, draw } = ULTIMATE;

export interface UltimateDef {
  name: string;
  /** Seconds until it is ready again. */
  cooldown: number;
  /** In a few words, for the choice of a ship. */
  hint: string;
  text: (rank: number) => string;
}
export const ULTIMATES: Record<string, UltimateDef> = {
  vanguard_brawler: {
    name: 'Fortress', cooldown: 110, hint: 'A dome that protects every ship in it',
    text: (r) => `A dome of ${fortress.reach} m around you for ${fortress.time[r]} s. Friendly ships in it take ${pc(fortress.shelter[r])} less damage, and their shields come back`,
  },
  vector_dragoon: {
    name: 'Overdrive', cooldown: 90, hint: 'Much faster flight and fire for a while',
    text: (r) => `For ${overdrive.time[r]} s you fly ${pc(overdrive.speed[r] - 1)} faster, turn ${pc(overdrive.turn[r] - 1)} faster and your guns load ${pc(overdrive.load[r] - 1)} faster`,
  },
  sanctuary_support: {
    name: 'Restoration', cooldown: 110, hint: 'A field that keeps a whole fleet alive',
    text: (r) => `A field of ${field.reach} m that stays where you open it, for ${field.time[r]} s. Every friendly ship in it gets back ${(field.hull[r] * 100).toFixed(1)}% of its hull and ${pc(field.shield[r])} of its shields every second`,
  },
  works_mason: {
    name: 'Mobile Yard', cooldown: 100, hint: 'Launches combat drones and repairs ships',
    text: (r) => `Launches ${yard.drones[r]} combat drones for ${yard.time[r]} s. As long as they fly, ships and stations within ${yard.reach} m of you are repaired`,
  },
  raider_magpie: {
    name: 'Blackout', cooldown: 100, hint: 'Enemies around you go dark, and you vanish',
    text: (r) => `Every enemy ship and turret within ${blackout.reach} m can neither move nor shoot for ${blackout.time[r]} s, and nobody sees you as long`,
  },
  siege_harrow: {
    name: 'Barrage', cooldown: 110, hint: 'A rain of shells on a target far away',
    text: (r) => `${barrage.shells[r]} shells come down around your target, up to ${barrage.reach} m away. Each does ${barrage.damage[r]} damage within ${barrage.wide} m, and half as much again to stations`,
  },
  guard_rampart: {
    name: 'Draw Fire', cooldown: 100, hint: 'All enemies around must shoot at you',
    text: (r) => `For ${draw.time[r]} s every enemy ship within ${draw.reach} m must shoot at you. You take ${pc(draw.shelter[r])} less damage, throw ${pc(draw.back[r])} of it back, and your shields fill up`,
  },
  tactical_kestrel: {
    name: 'Reactor Overdrive', cooldown: 120, hint: 'All systems at full power, shields restored by 20%',
    text: r => `All three modes without penalties for ${ROUTE.time[r]} s. Restores 20% per shield and locks onto your target. Cooldown ${ROUTE.cooldown[r]} s.`,
  },
  carrier_osprey: {
    name: 'Swarm Protocol', cooldown: 120, hint: 'Four reserve interceptors and two bombers',
    text: (r) => `For ${deploy.time[r]} s add 4 interceptors and 2 bombers. Drones move 25% faster, fire 30% faster and gain 50% command range. Cooldown ${deploy.cooldown[r]} s`,
  },
  drone_tender: {
    name: 'Detonation', cooldown: 95, hint: 'All drones fly into your target and blow up',
    text: (r) => `Every drone flies into your target and blows up: ${BLAST.damage[r]} damage each to everything within ${BLAST.wide} m. All ${DRONES.charges} charges are full again at once`,
  },
};

export interface Shell { x: number; z: number; at: number; from: number; done: boolean }
export interface Ultimate {
  /** Seconds that it still lasts, and until it is ready again. */
  left: number;
  wait: number;
  full: number;
  used: number;
  /** The place of a Restoration Field. */
  at: Spot;
  shells: Shell[];
}
export const noUltimate = (): Ultimate => ({ left: 0, wait: 0, full: 1, used: 0, at: { x: 0, z: 0 }, shells: [] });

const kindOf = (hero: Hero) => hero.setup.classId;
/** Whether this ship has this ultimate, and it runs. */
export const runs = (hero: Hero, classId: string) => kindOf(hero) === classId && hero.ult.left > 0 && !hero.ship.isDestroyed;

/** Where the shells of a Harrow would go: at the target, or at the closest enemy ahead. */
export function markOf(war: WarController, hero: Hero): ShipEntity | null {
  const { ship, side } = hero;
  const picked = war.find(ship.targetId);
  if (picked && picked.team !== ship.team && gapTo(picked, ship.position) < barrage.reach) return picked;
  return war.foesNear(side, ship.position, barrage.reach).sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0] ?? null;
}

/** F. Says whether anything happened. */
export function callUltimate(war: WarController, hero: Hero): boolean {
  const { ship, side, ult, ranks } = hero;
  const rank = ranks.ultimate;
  const mine = hero === war.player;
  if (ship.isDestroyed || hero.setup.plain) return false;
  if (!rank || ult.wait > 0) {
    if (mine) soundManager.playAlertBeep();
    if (mine && !rank) war.say(ship.position, hero.level < 6 ? 'Your ultimate opens at level 6' : 'Press 9 to learn your ultimate', 'note');
    return false;
  }
  const def = ULTIMATES[kindOf(hero)];
  switch (kindOf(hero)) {
    case 'vanguard_brawler': ult.left = fortress.time[rank]; break;
    case 'vector_dragoon':
      ult.left = overdrive.time[rank];
      rush(hero, rank);
      break;
    case 'sanctuary_support':
      ult.left = field.time[rank];
      ult.at = { x: ship.position.x, z: ship.position.z };
      break;
    case 'works_mason':
      ult.left = yard.time[rank];
      launch(war, hero, yard.drones[rank], yard.time[rank]);
      break;
    case 'raider_magpie': {
      const time = blackout.time[rank];
      ult.left = time;
      dazzle(war, hero, time);
      break;
    }
    case 'siege_harrow': {
      const mark = markOf(war, hero);
      if (!mark) {
        if (mine) war.say(ship.position, 'No enemy to aim at', 'note');
        return false;
      }
      const wide = mark.craft?.station ? barrage.spread * 0.6 : barrage.spread;
      ult.shells = Array.from({ length: barrage.shells[rank] }, (_, i) => {
        const way = i * 2.4 + roll(-0.4, 0.4);
        const out = i ? wide * Math.sqrt(roll(0.05, 1)) : 0;
        return { x: mark.position.x + Math.sin(way) * out, z: mark.position.z + Math.cos(way) * out, from: war.time + i * barrage.every, at: war.time + barrage.first + i * barrage.every, done: false };
      });
      ult.left = barrage.first + barrage.shells[rank] * barrage.every;
      break;
    }
    case 'tactical_kestrel': {
      if (!(hero.tricks instanceof Kestrel)) return false;
      ult.left = ROUTE.time[rank];
      refill(ship, 0.2);
      const target = war.find(ship.targetId);
      if (target && target.team !== ship.team) hero.tricks.lock(target, true);
      hero.tricks.apply();
      break;
    }
    case 'carrier_osprey':
      if (!hero.air!.deploy()) return false;
      ult.left = deploy.time[rank];
      break;
    case 'drone_tender':
      if (!(hero.tricks instanceof Aegis) || !hero.tricks.detonate()) return false;
      break;
    default:
      ult.left = draw.time[rank];
      SIDES.forEach((s) => (ship.shields[s].current = Math.min(ship.shields[s].max, ship.shields[s].current + ship.shields[s].max * draw.refill)));
      war.foesNear(side, ship.position, draw.reach).forEach((foe) => {
        if (foe.craft && !foe.mob) Object.assign(foe.craft, { foe: ship, drawn: { to: ship, until: war.time + draw.time[rank] } });
        if (foe.mob) foe.mob.threat.set(ship.id, 1e5);
        const other = war.heroOf(foe);
        if (other) other.drawn = { to: ship, until: war.time + draw.time[rank] };
      });
  }
  ult.used++;
  ult.wait = ult.full = ultimateTotal(hero);
  hero.lastShot = war.time;
  war.flash({ kind: 'healWave', position: { ...ship.position }, radius: 60 });
  war.flash({ kind: 'bloom', position: { ...ship.position, y: 1 }, color: '#ffd98a', size: 9 });
  war.heard(ship.position, () => soundManager.playHorn());
  if (mine) war.say({ ...ship.position, y: 5 }, def.name, 'crit', '#ffd98a');
  else if (side === 'cinder' && war.rivalSeen(hero)) war.tell('tide', `${ship.name} uses ${def.name}. ${ADVICE[kindOf(hero)]}`, true);
  war.revision++;
  return true;
}
/** What the commander says when the enemy captain does it. */
const ADVICE: Record<string, string> = {
  tactical_kestrel: 'Break contact until the reactor cools.',
  vanguard_brawler: 'Wait until the dome is gone, or pull their ships out of it.', vector_dragoon: 'Keep your strong side towards them.', sanctuary_support: 'Fight them outside of that field.',
  raider_magpie: 'Stay away from them for a moment.', siege_harrow: 'Get out of the marked ground.', guard_rampart: 'Our ships cannot look away from them.', carrier_osprey: 'Stay close to our warships, they shoot fighters down.', drone_tender: 'Keep moving, their drones fly into you.',
};

export const ultimateTotal = (hero: Hero) => (hero.tricks instanceof Kestrel ? ROUTE.cooldown[hero.ranks.ultimate] : hero.air ? deploy.cooldown[hero.ranks.ultimate] : ULTIMATES[kindOf(hero)].cooldown) * (1 - hero.effects.cool) * (1 - hero.effects.echo);

/** Everything around a Magpie goes dark. */
function dazzle(war: WarController, hero: Hero, time: number) {
  const { ship, side } = hero;
  hero.slip = Math.max(hero.slip, time);
  war.foesNear(side, ship.position, blackout.reach).forEach((foe) => {
    if (foe.craft) {
      foe.craft.stalled = Math.max(foe.craft.stalled, foe.craft.station ? 0 : time);
      foe.craft.muted = Math.max(foe.craft.muted, time);
    } else {
      war.stall(foe, time * blackout.hero);
      foe.weapons.forEach((w) => (w.currentCooldown = Math.max(w.currentCooldown, time * blackout.hero)));
    }
    war.flash({ kind: 'sparks', position: { ...foe.position }, color: '#a9c4ff', count: 14, surface: 'energy' });
  });
  war.lostSight(ship);
}

/** A Wisp borrows the values of a faster ship. */
function rush(hero: Hero, rank: number) {
  const { ship } = hero;
  if (hero.usual) return;
  hero.usual = ship.shipClass;
  const { maxSpeed, turnRate, acceleration } = ship.shipClass;
  ship.shipClass = { ...ship.shipClass, maxSpeed: maxSpeed * overdrive.speed[rank], turnRate: turnRate * overdrive.turn[rank], acceleration: acceleration * 1.8 };
  if (ship.targetSpeed) ship.targetSpeed *= overdrive.speed[rank];
}
function calm(hero: Hero) {
  if (!hero.usual) return;
  hero.ship.targetSpeed = Math.min(hero.ship.targetSpeed, hero.usual.maxSpeed);
  hero.ship.shipClass = hero.usual;
  hero.usual = null;
}

function launch(war: WarController, hero: Hero, count: number, time: number) {
  const { ship, side } = hero;
  for (let i = 0; i < count; i++) {
    const way = ship.rotation.y + ((i + 0.5) / count - 0.5) * 4;
    const drone = war.add('drone', side, { x: ship.position.x + Math.sin(way) * 9, z: ship.position.z + Math.cos(way) * 9 }, way);
    Object.assign(drone.craft!, { order: { do: 'escort', hero: ship.id }, until: war.time + time, owner: ship.id });
  }
}

/** Ships of its own side around a spot, heroes as well. */
const friends = (war: WarController, hero: Hero, at: Spot, reach: number, stations = false) =>
  [...war.crafts[hero.side].filter((s) => (stations || !s.craft!.station) && s.craft!.built >= 1), ...war.heroesOf(hero.side).map((h) => h.ship)].filter((s) => !s.isDestroyed && gap(s.position, at) < reach);

export function stepUltimate(war: WarController, hero: Hero, dt: number) {
  const { ult, ship, ranks } = hero;
  ult.wait = Math.max(0, ult.wait - dt);
  if (ult.left <= 0) return;
  ult.left = Math.max(0, ult.left - dt);
  const rank = ranks.ultimate;
  switch (kindOf(hero)) {
    case 'vanguard_brawler':
      friends(war, hero, ship.position, fortress.reach).forEach((s) => refill(s, fortress.refill[rank] * dt));
      break;
    case 'vector_dragoon':
      ship.weapons.forEach((w) => isGun(w) && (w.currentCooldown = Math.max(0, w.currentCooldown - dt * (overdrive.load[rank] - 1))));
      if (!ult.left) calm(hero);
      break;
    case 'sanctuary_support': {
      let gain = 0;
      friends(war, hero, ult.at, field.reach, true).forEach((s) => {
        const part = (s.craft?.station ? field.station : 1) * dt;
        const all = SIDES.reduce((sum, side) => sum + s.shields[side].max, 0);
        gain += repairShip(s, all * field.shield[rank] * part, s.maxHull * field.hull[rank] * part);
      });
      reward(war, hero, gain);
      break;
    }
    case 'works_mason':
      friends(war, hero, ship.position, yard.reach, true).forEach((s) => (s.hull = Math.min(s.maxHull, s.hull + s.maxHull * yard.hull[rank] * (s.craft?.station ? 0.3 : 1) * dt)));
      break;
    case 'siege_harrow':
      ult.shells.forEach((shell) => !shell.done && war.time >= shell.at && land(war, hero, shell, rank));
      break;
    default:
  }
}
const refill = (ship: ShipEntity, share: number) => SIDES.forEach((s) => (ship.shields[s].current = Math.min(ship.shields[s].max, ship.shields[s].current + ship.shields[s].max * share)));

function land(war: WarController, hero: Hero, shell: Shell, rank: number) {
  shell.done = true;
  const at = { x: shell.x, y: 0, z: shell.z };
  war.flash({ kind: 'explosion', position: at, size: 5 });
  war.flash({ kind: 'bloom', position: { ...at, y: 2 }, color: '#ffb36a', size: 9 });
  war.heard(at, () => soundManager.playExplosion());
  for (const other of war.heroes) if (other.side !== hero.side) {
    other.air?.blast(at, barrage.wide, barrage.damage[rank]);
    other.tricks?.blast(at, barrage.wide, barrage.damage[rank]);
  }
  war.foesNear(hero.side, at, barrage.wide).forEach((s) => war.hit(hero, s, barrage.damage[rank] * (s.craft?.station ? barrage.station : 1), 'barrage', undefined, 0.4, undefined, at));
}

/** The ship is gone, or launches again. */
export function endUltimate(hero: Hero) {
  hero.ult.left = 0;
  hero.ult.shells = [];
  calm(hero);
}

/** How much of the damage still reaches a ship at this spot: 1 is all of it. */
export function domeOver(war: WarController, side: Hero['side'], at: Spot): number {
  let left = 1;
  war.heroesOf(side).forEach((h) => {
    if (runs(h, 'vanguard_brawler') && gap(h.ship.position, at) < fortress.reach) left = Math.min(left, 1 - fortress.shelter[h.ranks.ultimate]);
  });
  return left;
}
export const drawShelter = (hero: Hero) => (runs(hero, 'guard_rampart') ? 1 - draw.shelter[hero.ranks.ultimate] : 1);
export const drawBack = (hero: Hero) => (runs(hero, 'guard_rampart') ? draw.back[hero.ranks.ultimate] : 0);

/** The way out of shells that are about to come down on somebody of this side, or null. */
export function outOfShells(war: WarController, side: Hero['side'], at: Spot): number | null {
  for (const hero of war.heroesOf(otherSide(side))) {
    const near = runs(hero, 'siege_harrow') && hero.ult.shells.filter((s) => !s.done && s.from <= war.time + 0.5 && gap(s, at) < barrage.wide + 3);
    if (!near || !near.length) continue;
    const middle = { x: near.reduce((sum, s) => sum + s.x, 0) / near.length, z: near.reduce((sum, s) => sum + s.z, 0) / near.length };
    return bearing(middle, at);
  }
  return null;
}

/** The line above the guns while it runs. */
export function ultimateStatus(hero: Hero): string | null {
  if (hero.ult.left <= 0) return null;
  const left = Math.ceil(hero.ult.left);
  switch (kindOf(hero)) {
    case 'vanguard_brawler': return `Fortress: ${left} s. Keep your ships inside the dome`;
    case 'vector_dragoon': return `Overdrive: ${left} s`;
    case 'sanctuary_support': return `Restoration: ${left} s. Hold the ground inside the ring`;
    case 'works_mason': return `Your drones fight for ${left} s`;
    case 'raider_magpie': return `They cannot see, move or shoot: ${left} s`;
    case 'siege_harrow': return 'Barrage on its way';
    case 'tactical_kestrel': return `Reactor Overdrive · ${left} s`;
    case 'carrier_osprey': return `Swarm Protocol: ${left} s`;
    default: return `They all shoot at you: ${left} s`;
  }
}

/** Whether a computer pilot would use it now. */
export function wantsUltimate(war: WarController, hero: Hero, foe: ShipEntity | null, danger: number): boolean {
  const { ship, side } = hero;
  if (!hero.ranks.ultimate || hero.ult.wait > 0) return false;
  const near = friends(war, hero, ship.position, 55).filter((s) => s !== ship && war.mightOf(s) > 0);
  const left = health(ship);
  switch (kindOf(hero)) {
    case 'vanguard_brawler': return danger > 260 && (left < 0.6 || (near.length >= 3 && near.some((s) => health(s) < 0.8)));
    case 'tactical_kestrel': return !!foe && gapTo(foe, ship.position) < 60 && (danger > 200 || !!foe.craft?.station || left < 0.65);
    case 'vector_dragoon': return !!foe && danger > 170 && left > 0.35;
    case 'sanctuary_support': return danger > 110 && [...near, ship].filter((s) => health(s) < 0.82).length >= 2;
    case 'works_mason': return danger > 90;
    case 'raider_magpie': return war.foesNear(side, ship.position, blackout.reach - 6).reduce((sum, s) => sum + war.mightOf(s), 0) > 210;
    case 'siege_harrow': {
      const mark = markOf(war, hero);
      return !!mark && (mark.craft?.station ? mark.craft.built >= 1 : war.foesNear(side, mark.position, barrage.spread).length >= 3);
    }
    case 'carrier_osprey': {
      const mark = war.find(ship.targetId);
      return !!foe && !!mark && gapTo(mark, ship.position) < hero.air!.reach && (danger > 250 || !!mark.craft?.station);
    }
    case 'drone_tender': return hero.tricks instanceof Aegis && !!hero.tricks.foe && hero.tricks.crew.length >= 3 && (danger > 170 || !!hero.tricks.foe.craft?.station);
    default: return danger > 260 && left > 0.4 && near.length >= 2;
  }
}
