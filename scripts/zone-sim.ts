/**
 * Plays the hunting zone without graphics to check its pace and difficulty.
 *
 *   npx tsx scripts/zone-sim.ts [minutes] [ship] [runs]
 *
 * "lazy" clicks its way to a mob, stops and turns to it. "awake" also uses its skills,
 * circles its target and leaves marked ground. Both start as a new player at level 1.
 */
import { dropCourse, setCourse } from '../src/game/helm';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { CAMPS, ZONE_SHIPS, zoneShipFor } from '../src/game/zone/zoneData';
import { fitsOn, inHold, loadout, mountFound, weaponOf } from '../src/game/zone/arsenal';
import type { YardWeapon } from '../src/game/zone/shipyard';
import { buy, shopOf, whyNot } from '../src/game/zone/shop';
import { acquire, fitModule, fitOf, MODULES, owns, shortName, SLOTS } from '../src/game/zone/modules';
import { newProgress } from '../src/game/zone/zoneProgress';
import { ShipEntity } from '../src/types';
import { trigger } from './trigger';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const dps = (w: YardWeapon) => w.damage / w.cooldown;
/** Mounts every find that is better than what is there: a gun for a gun, a torpedo for a torpedo. */
function useFinds(zone: HuntingZoneController) {
  const { progress } = zone;
  let changed = false;
  inHold(progress).filter((item) => item.fresh).forEach((item) => {
    item.fresh = false;
    const weapon = weaponOf(item);
    const [worst] = loadout(progress).filter((on) => fitsOn(on.mount, item) && !!on.weapon.disables === !!weapon.disables && dps(on.weapon) < dps(weapon))
      .sort((a, b) => dps(a.weapon) - dps(b.weapon));
    if (worst) changed = mountFound(progress, worst.mount.id, item.id) || changed;
  });
  if (changed) zone.refit();
}

/** Buys what improves the ship most as soon as it can pay for it. It does not fly home for that, so it buys more than people do. */
function shopping(zone: HuntingZoneController): number {
  const { progress } = zone;
  const [best] = shopOf(progress).stock.filter((item) => !whyNot(progress, item)).map((item) => {
    const weapon = weaponOf(item);
    const gains = loadout(progress).filter((on) => fitsOn(on.mount, item) && !!on.weapon.disables === !!weapon.disables).map((on) => dps(weapon) / dps(on.weapon));
    return { item, gain: Math.max(0, ...gains) };
  }).filter(({ gain }) => gain > 1.05).sort((a, b) => b.gain - a.gain);
  return best && buy(progress, best.item.id) ? 1 : 0;
}

/** Gets every engine and shield as soon as it can, and changes them now and then as somebody would who tries them out. */
function slots(zone: HuntingZoneController, got: string[], minutes: number) {
  const { progress } = zone;
  MODULES.forEach((m) => {
    if (acquire(progress, m)) got.push(`${shortName(m)} ${minutes.toFixed(0)}`);
  });
  SLOTS.forEach((slot) => {
    const mine = MODULES.filter((m) => m.slot === slot && owns(progress, m));
    const next = mine[Math.floor(minutes / 2) % mine.length];
    if (fitOf(progress)[slot] !== next && fitModule(progress, next)) zone.refitModules();
  });
}

function play(classId: string, style: 'lazy' | 'awake', minutes: number) {
  const zone = new HuntingZoneController(newProgress(classId));
  const engine = zone.createEngine();
  const me = zone.player;
  const setup = zoneShipFor(classId);
  const levelAt: number[] = [0];
  let deaths = 0;
  let bought = 0;
  const got: string[] = [];
  let wasLost = false;
  let fighting = 0;
  let lowest = 1;
  let lows = 0;
  let packs = 0;
  let wasFighting = false;
  let camp = CAMPS[0];

  const steer = (ship: ShipEntity, x: number, z: number, speed: number) => {
    const off = wrap(Math.atan2(x - ship.position.x, z - ship.position.z) - ship.rotation.y);
    const limit = (ship.shipClass.turnRate * Math.PI) / 180;
    ship.targetAngularVelocity = Math.abs(off) < 0.05 ? 0 : Math.sign(off) * limit * Math.min(1, Math.abs(off) * 3);
    ship.targetSpeed = speed;
  };

  const shootPlasma = (target: ShipEntity, wait: number) => {
    const { ship } = me;
    const charge = ship.plasmaCharge!;
    if (!charge.isCharging && zone.skillWait() === 0) engine.startPlasmaCharge(ship);
    const off = Math.abs(wrap(Math.atan2(target.position.x - ship.position.x, target.position.z - ship.position.z) - ship.rotation.y));
    if (charge.isCharging && charge.chargeTime > wait && off < 0.3) engine.releasePlasmaCharge(ship, target);
  };

  const finger = trigger(style === 'lazy' ? 0.6 : 0.4);
  for (let time = 0; time < minutes * 60; time += STEP) {
    engine.update(STEP);
    engine.effectEvents.length = 0;
    zone.floats.length = 0;
    const { ship } = me;
    const { level } = zone.progress;
    while (levelAt.length < level) levelAt.push(time / 60);
    if (ship.isDestroyed) {
      if (!wasLost) {
        deaths++;
        const by = zone.mobs.filter((m) => m.mob!.mode === 'fight' && gap(m.position, ship.position) < 70);
        console.log(`${ship.name} ${classId} ${style}: lost at level ${level} to ${[...new Set(by.map((m) => m.mob!.camp.id))].join('+')}: ${by.map((m) => m.mob!.kind).join(' ')}`);
      }
      wasLost = true;
      continue;
    }
    wasLost = false;

    const hunters = zone.mobs.filter((m) => m.mob!.mode === 'fight' && m.mob!.prey === ship.id);
    if (hunters.length) {
      fighting += STEP;
      lowest = Math.min(lowest, (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + Object.values(ship.shields).reduce((s, a) => s + a.max, 0)));
    }
    if (!hunters.length && wasFighting) {
      packs++;
      lows += lowest;
      lowest = 1;
    }
    wasFighting = hunters.length > 0;
    if (!hunters.length && zone.canRefit) {
      // Weapons and parts compete for the same credits, so the pilot takes turns
      if (Math.floor(time / 60) % 2) slots(zone, got, time / 60);
      else bought += shopping(zone);
      useFinds(zone);
    }

    // Rests when hurt, as people do
    const share = (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + Object.values(ship.shields).reduce((s, a) => s + a.max, 0));
    if (!hunters.length && share < 0.7) {
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      continue;
    }

    let target = zone.mobById(ship.targetId);
    if (!target) {
      const suits = CAMPS.filter((c) => c.levels[1] <= level + 1 && zone.mobs.some((m) => m.mob!.camp === c && !m.isDestroyed));
      const best = suits.sort((a, b) => (Math.abs(a.levels[0] - level) - Math.abs(b.levels[0] - level)) * 60 + gap(a, ship.position) - gap(b, ship.position))[0];
      camp = best ?? camp;
      target = zone.mobs.filter((m) => !m.isDestroyed && m.mob!.camp === camp).sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
      if (!target) {
        ship.targetSpeed = 0;
        continue;
      }
      if (gap(target.position, ship.position) < setup.ranges - 6) {
        ship.targetId = target.id;
        finger.press(zone, engine, STEP);
      }
    }
    if (style === 'lazy') {
      // Clicks on the ground beside a mob, then stops and only turns
      if (gap(target.position, ship.position) > setup.ranges * 0.7) setCourse(ship, target.position.x, target.position.z);
      else {
        dropCourse(ship);
        steer(ship, target.position.x, target.position.z, 0);
        ship.targetId = target.id;
        finger.press(zone, engine, STEP);
      }
      if (classId === 'vector_dragoon' && hunters.length) shootPlasma(target, 0.6);
      continue;
    }
    const distance = gap(target.position, ship.position);
    const top = ship.shipClass.maxSpeed;
    const cast = zone.mobs.map((m) => m.mob!.cast).find((c) => c && c.left < c.total - 0.45 && zone.inDanger(c, ship.position));
    if (cast) {
      const side = Math.sign((ship.position.x - cast.x) * Math.cos(cast.angle) - (ship.position.z - cast.z) * Math.sin(cast.angle)) || 1;
      const out = cast.shape === 'lane' ? cast.angle + (side * Math.PI) / 2 : Math.atan2(ship.position.x - cast.x, ship.position.z - cast.z);
      steer(ship, ship.position.x + Math.sin(out) * 20, ship.position.z + Math.cos(out) * 20, top);
    } else if (distance > 34) {
      steer(ship, target.position.x, target.position.z, top);
    } else if (classId === 'vector_dragoon') {
      steer(ship, target.position.x, target.position.z, top * 0.35);
    } else {
      const turn = Math.atan2(target.position.x - ship.position.x, target.position.z - ship.position.z) + (classId === 'vanguard_brawler' ? 1.5 : 1.2);
      steer(ship, ship.position.x + Math.sin(turn) * 20, ship.position.z + Math.cos(turn) * 20, top * 0.6);
    }
    if (hunters.length || distance < 48) {
      finger.press(zone, engine, STEP);
      if (classId === 'vector_dragoon') shootPlasma(target, 1.3);
      if (classId !== 'vector_dragoon' && share < 0.75 && zone.skillWait() === 0) zone.useSkill(engine);
      if (classId === 'vanguard_brawler' && hunters.filter((h) => gap(h.position, ship.position) < 26).length >= 2) zone.useSpecial(engine);
      if (classId === 'sanctuary_support' && share < 0.5) zone.useSpecial(engine);
    }
  }
  const p = zone.progress;
  return {
    level: p.level, kills: p.kills, deaths, perKill: fighting / Math.max(1, p.kills), fightShare: fighting / (minutes * 60),
    low: lows / Math.max(1, packs), packTime: fighting / Math.max(1, packs), credits: p.credits, levelAt, contracts: p.finished.length,
    gear: Object.values(p.gear).map((g) => `${g!.slot} +${Math.round(g!.bonus * 100)}%`).join(', '),
    finds: `${p.finds} found, ${bought} bought, on board: ${loadout(p).map(({ item, weapon }) => `${item.standard ? '' : ['', 'fine ', 'rare '][item.rarity] + '+' + Math.round(item.bonus * 100) + '% '}${weapon.short}`).join(', ')}`,
    slots: `minute of each part: ${got.join(', ') || 'none'}; left over: ${Object.entries(p.materials).map(([kind, count]) => `${count} ${kind}`).join(', ')}`,
    captains: zone.pilots.filter((c) => c.captain).map((c) => (c.ship.isDestroyed ? 'lost' : 'alive')).join(' '),
  };
}

const minutes = Number(process.argv[2] ?? 15);
const only = process.argv[3];
const runs = Number(process.argv[4] ?? 2);
for (const ship of ZONE_SHIPS.filter((s) => !only || s.title.toLowerCase() === only.toLowerCase())) {
  for (const style of ['lazy', 'awake'] as const) {
    for (let run = 0; run < runs; run++) {
      const r = play(ship.classId, style, minutes);
      console.log(
        `${ship.title.padEnd(9)}${style.padEnd(6)} level ${String(r.level).padStart(2)}  kills ${String(r.kills).padStart(3)}  lost ${r.deaths}` +
        `  ${r.perKill.toFixed(1)}s per kill  ${r.packTime.toFixed(0)}s per fight  health low ${Math.round(r.low * 100)}%  fighting ${Math.round(r.fightShare * 100)}%` +
        `  contracts ${r.contracts}  credits ${r.credits}  levels at ${r.levelAt.slice(1).map((t) => t.toFixed(1)).join(' ')}  [${r.gear}] [${r.finds}] [${r.slots}] ${r.captains}`
      );
    }
  }
}
