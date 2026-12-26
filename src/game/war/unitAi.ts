/** How the ships and stations of both fleets fly and shoot. The commanders say where, this is how. */
import type { ShipEntity, WarModel } from '../../types';
import { around, pointNose, steerTo } from '../helm';
import { bearing, coreOf, type Craft, gap, gapTo, health, type Spot, wrap } from './craft';
import type { WarController } from './WarController';
import { CRAFT, Gun, WAR, WAR_SIZES } from './warData';

/** Miners carry this much, and take so many seconds to dig it up. */
export const LOAD = 20;
const DIG = 8;

export function runCraft(war: WarController, ship: ShipEntity, dt: number) {
  const craft = ship.craft!;
  craft.age += dt;
  if (craft.stalled > 0) {
    craft.stalled -= dt;
    ship.subsystems.engines = craft.stalled > 0 ? 25 : 100;
  }
  if (craft.built < 1) return;
  if (war.time > craft.until) return war.retire(ship);
  if (craft.muted > 0) {
    craft.muted -= dt;
    if (!craft.station) ship.targetSpeed = ship.targetAngularVelocity = 0;
    return;
  }
  recover(war, ship, craft, dt);
  if (craft.def.guns.length) {
    craft.lookIn -= dt;
    if (craft.lookIn <= 0 || (craft.foe && !war.canSee(war.sideOf(ship), craft.foe))) {
      craft.lookIn = 0.6 + Math.random() * 0.4;
      craft.foe = choose(war, ship, craft);
    }
    shoot(war, ship, craft, dt);
  }
  if (craft.def.mends) mend(war, ship, craft, dt);
  if (craft.station) return;
  craft.steerIn -= dt;
  if (craft.order.do === 'mine') mine(war, ship, craft, dt);
  if (craft.steerIn > 0) return;
  craft.steerIn = 0.1 + Math.random() * 0.05;
  steer(war, ship, craft);
}

/** Out of a fight shields recover, and at home the hull is repaired. */
function recover(war: WarController, ship: ShipEntity, craft: Craft, dt: number) {
  if (war.time - craft.lastHit < WAR.calmAfter + 2) return;
  const home = !craft.station && war.command[war.sideOf(ship)] && gap(ship.position, war.command[war.sideOf(ship)]!.position) < WAR.dock + 50;
  if (home) ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * WAR.fleetRepair * dt);
  if (craft.kind === 'command' && war.time > WAR.weary * 60) return; // see WAR.weary
  Object.values(ship.shields).forEach((arc) => (arc.current = Math.min(arc.max, arc.current + arc.max * WAR.calmShield * dt)));
}

// ---------------------------------------------------------------- Fighting

/** The best target around: close, weak against these guns, and dangerous. */
function choose(war: WarController, ship: ShipEntity, craft: Craft): ShipEntity | null {
  const { def, station } = craft;
  const side = war.sideOf(ship);
  // It cannot look away from a Rampart that draws its fire
  if (craft.drawn && craft.drawn.until > war.time && !craft.drawn.to.isDestroyed && !station) return craft.drawn.to;
  const fleet = war.fleetOf.get(ship);
  const reach = Math.max(...def.guns.map((g) => g.reach));
  const see = station ? reach + 4 : Math.max(reach + 12, fleet?.mode === 'fight' ? 105 : 78);
  const long = def.way === 'far';
  // Guns only fire at the target, so somebody that they point at already is worth more. A station cannot turn or fly closer
  const ready = (foe: ShipEntity) => def.guns.some((gun) => points(ship, gun, foe));
  let best: ShipEntity | null = null;
  let most = -Infinity;
  war.foesNear(side, ship.position, see, fleet?.prize?.mob || fleet?.led?.mark?.mob ? 'all' : 'roused').forEach((foe) => {
    const far = gap(foe.position, ship.position);
    const it = foe.craft;
    const aimed = ready(foe);
    if (station && !aimed) return;
    let score = (aimed ? 15 : 0) - far;
    if (it) {
      const { size, power } = it.def;
      score += 45 * ((def.guns[0].against?.[size] ?? 1) - 1);
      if (power > 0) score += size === 'station' ? 22 : 30;
      else if (size === 'station') score += long ? 10 : -20;
      if (fleet?.prize === foe) score += long ? 60 : 25;
      if (fleet?.led?.mark === foe) score += 90; // a hero called for it
      if (fleet?.duty === 'raid' && (it.kind === 'miner' || it.kind === 'builder')) score += 70;
      score += 18 * (1 - health(foe));
    } else score += fleet?.led?.mark === foe ? 80 : 18; // a hero
    if (foe === craft.foe) score += 14;
    if (score > most) [best, most] = [foe, score];
  });
  return best;
}

/** Whether a gun points at somebody from here. */
function points(ship: ShipEntity, gun: Gun, foe: ShipEntity): boolean {
  if (gapTo(foe, ship.position) > gun.reach) return false;
  if (gun.points === 'round') return true;
  const off = Math.abs(wrap(bearing(ship.position, foe.position) - ship.rotation.y));
  const wide = gun.arc! + Math.asin(Math.min(1, coreOf(foe) / Math.max(1, gap(ship.position, foe.position))));
  return gun.points === 'ahead' ? off < wide : Math.abs(off - Math.PI / 2) < wide;
}

function shoot(war: WarController, ship: ShipEntity, craft: Craft, dt: number) {
  craft.def.guns.forEach((gun, i) => {
    craft.loads[i] -= dt * (craft.stalled > 0 ? 0.6 : 1);
    if (craft.loads[i] > 0) return;
    const foe = craft.foe && !craft.foe.isDestroyed && points(ship, gun, craft.foe) ? craft.foe : null;
    if (!foe || war.blocked(ship.position, foe.position)) {
      craft.loads[i] = 0.2;
      return;
    }
    craft.loads[i] = gun.every * (0.92 + Math.random() * 0.16);
    war.discharge(ship, gun, foe);
  });
}

function mend(war: WarController, ship: ShipEntity, craft: Craft, dt: number) {
  const { heal, reach } = craft.def.mends!;
  craft.lookIn -= dt;
  if (craft.lookIn <= 0 || !craft.patient || craft.patient.isDestroyed || craft.patient.hull >= craft.patient.maxHull || gap(craft.patient.position, ship.position) > reach) {
    craft.lookIn = 1;
    const hurt = [...war.crafts[war.sideOf(ship)], ...war.heroesOf(war.sideOf(ship)).map((h) => h.ship)].filter((s) =>
      s !== ship && !s.isDestroyed && s.hull < s.maxHull * 0.97 && (s.craft?.built ?? 1) >= 1 && gap(s.position, ship.position) < reach);
    const before = craft.patient;
    craft.patient = hurt.sort((a, b) => a.hull / a.maxHull - b.hull / b.maxHull)[0] ?? null;
    if (craft.patient && craft.patient !== before) craft.wait = 0;
  }
  const { patient } = craft;
  if (!patient) return;
  patient.hull = Math.min(patient.maxHull, patient.hull + heal * dt);
  craft.wait -= dt;
  if (craft.wait > 0) return;
  craft.wait = 1.1;
  war.beam(ship, patient, '#7dffb0', 1.1, 1.2, 'repair');
}

// ---------------------------------------------------------------- Flying

function go(war: WarController, ship: ShipEntity, to: Spot, pace = 1, stop = true) {
  const rocks = war.rocksNear(ship.position);
  return steerTo(ship, to, { pace, stop, bend: (heading, far) => around(ship, rocks, heading, far) || war.pastMoons(ship.position, heading, far, ship.craft!.def.room + 4) });
}

function steer(war: WarController, ship: ShipEntity, craft: Craft) {
  const { order, foe, def } = craft;
  if (order.do === 'mine') return;
  if (order.do === 'build') {
    const job = war.commanders[war.sideOf(ship)].jobOf(ship);
    if (!job) return void go(war, ship, war.commanders[war.sideOf(ship)].spot([10, 45]));
    const near = gap(ship.position, job.at);
    if (near > CRAFT[job.kind].room + 10) go(war, ship, job.at);
    else {
      ship.targetSpeed = 0;
      pointNose(ship, bearing(ship.position, job.at));
    }
    return;
  }
  if (order.do === 'wait') return void go(war, ship, order.at, 0.7);

  if (order.do === 'escort') {
    const hero = war.find(order.hero);
    if (!hero) return void (ship.targetSpeed = 0);
    if (foe && !foe.isDestroyed && gap(foe.position, hero.position) < 80) return fight(war, ship, craft, foe);
    const way = hero.rotation.y + craft.turn * (1.4 + craft.loads.length * 0.2) + (ship.id.charCodeAt(ship.id.length - 1) % 5) * 0.7;
    return void go(war, ship, { x: hero.position.x + Math.sin(way) * 13, z: hero.position.z + Math.cos(way) * 13 });
  }

  const fleet = war.fleetOf.get(ship);
  if (!fleet) return;
  const place = fleet.place(ship);
  const astray = gap(ship.position, fleet.at);
  if (def.way === 'mend') {
    // Close to whom it repairs, but behind the fleet
    const { patient } = craft;
    const to = patient && gap(patient.position, fleet.at) < 90 ? { x: (patient.position.x + place.x) / 2, z: (patient.position.z + place.z) / 2 } : place;
    go(war, ship, to);
    return;
  }
  const leash = fleet.mode === 'fight' ? 115 : fleet.mode === 'home' ? 20 : 70;
  if (foe && !foe.isDestroyed && astray < leash && fleet.mode !== 'home') return fight(war, ship, craft, foe);
  const far = gap(ship.position, place);
  if (far > 6) go(war, ship, place, 1, true);
  else {
    ship.targetSpeed = fleet.mode === 'march' ? ship.shipClass.maxSpeed * 0.7 : 0;
    pointNose(ship, fleet.heading);
  }
}

function fight(war: WarController, ship: ShipEntity, craft: Craft, foe: ShipEntity) {
  const { def } = craft;
  const top = ship.shipClass.maxSpeed;
  const far = gapTo(foe, ship.position);
  const way = bearing(ship.position, foe.position);
  const keeps = def.keeps!;
  const rocks = war.rocksNear(ship.position);
  const head = (heading: number, speed: number) => {
    const aside = around(ship, rocks, heading, 30) || war.pastMoons(ship.position, heading, 30, def.room + 3);
    pointNose(ship, heading + aside);
    ship.targetSpeed = speed;
  };
  if (far > keeps * 1.35) return void go(war, ship, foe.position, 1, false);
  switch (def.way) {
    case 'circle': {
      // Spirals in while it shoots, then swings out and comes back
      if (craft.step === 'back' ? far > keeps : far < keeps * 0.5) craft.step = craft.step === 'back' ? 'out' : 'back';
      return head(way + craft.turn * (craft.step === 'back' ? 2.1 : 0.85), top * 0.85);
    }
    case 'side': {
      // Shows whichever broadside is closer to pointing there, and drifts along
      const off = wrap(way - ship.rotation.y);
      const side = Math.abs(Math.abs(off) - Math.PI / 2) < 0.5 ? Math.sign(off) || 1 : craft.turn;
      return head(way - side * (far < keeps * 0.6 ? Math.PI * 0.62 : Math.PI * 0.46), top * 0.4);
    }
    default: {
      // Keeps the strong shield in front, and backs off from whoever comes too close
      const speed = far < keeps * 0.7 ? -top * 0.25 : far > keeps ? top * 0.5 : 0;
      if (speed < 0) {
        pointNose(ship, way);
        ship.targetSpeed = speed;
      } else head(way + (far > keeps ? 0 : 0.12 * craft.turn), speed);
    }
  }
}

// ---------------------------------------------------------------- Mining

function mine(war: WarController, ship: ShipEntity, craft: Craft, dt: number) {
  const { works } = craft;
  const steering = craft.steerIn <= 0;
  if (craft.step === 'dig' || craft.step === 'drop') dt *= craft.haste;
  if (steering) craft.steerIn = 0.12;
  const home = war.commanders[war.sideOf(ship)].spot([24, 40]);
  if (!works || works.isDestroyed) {
    if (steering) go(war, ship, home, 0.8);
    return;
  }
  const moon = war.moon(works.craft!.moon!);
  const slot = [...ship.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 7;
  if (craft.step === 'out' || craft.step === 'dig') {
    // Each has its own place on the side of the refinery
    const way = bearing(moon.def, works.position) + (slot - 3) * 0.24;
    const out = moon.rim + 4.5;
    craft.spot = { x: moon.def.x + Math.sin(way) * out, z: moon.def.z + Math.cos(way) * out };
  }
  switch (craft.step) {
    case 'out':
      if (steering && go(war, ship, craft.spot) < 5) {
        craft.step = 'dig';
        craft.wait = DIG;
      }
      return;
    case 'dig': {
      if (steering) {
        ship.targetSpeed = 0;
        pointNose(ship, bearing(ship.position, moon.def));
      }
      const before = craft.wait;
      craft.wait -= dt;
      if (Math.ceil(before / 1.6) !== Math.ceil(craft.wait / 1.6)) war.drill(ship, moon);
      const got = Math.min(moon.left, (LOAD * dt) / DIG);
      moon.left -= got;
      craft.load = Math.min(LOAD, craft.load + got);
      if (craft.wait <= 0 || moon.left <= 0) craft.step = 'back';
      return;
    }
    case 'back': {
      if (!steering) return;
      const way = bearing(works.position, ship.position);
      const door = works.craft!.def.room + 2;
      if (go(war, ship, { x: works.position.x + Math.sin(way) * door, z: works.position.z + Math.cos(way) * door }) < 6) {
        craft.step = 'drop';
        craft.wait = 1.4;
      }
      return;
    }
    default:
      ship.targetSpeed = 0;
      craft.wait -= dt;
      if (craft.wait > 0) return;
      war.commanders[war.sideOf(ship)].earn(craft.load);
      war.shipment(works, craft.load);
      craft.load = 0;
      craft.step = 'out';
  }
}

/** Ships do not collide in this war, they make room for each other. */
export function makeRoom(war: WarController, dt: number) {
  const ships = [...war.all.filter((s) => !s.craft!.station), ...war.camps.mobs.filter((s) => !s.mob!.run && s.mob!.mode === 'fight')];
  const stations = war.all.filter((s) => s.craft!.station);
  const heroes = war.heroes.map((h) => h.ship).filter((s) => !s.isDestroyed);
  const push = (a: ShipEntity, b: ShipEntity, room: number, share: number) => {
    const dx = b.position.x - a.position.x;
    const dz = b.position.z - a.position.z;
    if (Math.abs(dx) > room || Math.abs(dz) > room) return;
    const far = Math.hypot(dx, dz) || 0.01;
    if (far >= room) return;
    const by = Math.min(room - far, 14 * dt * (1 + (room - far) / 3));
    a.position.x -= (dx / far) * by * share;
    a.position.z -= (dz / far) * by * share;
    b.position.x += (dx / far) * by * (1 - share);
    b.position.z += (dz / far) * by * (1 - share);
  };
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    const { def, order } = a.craft!;
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j].craft!.def;
      push(a, ships[j], def.room + b.room, b.mass / (def.mass + b.mass));
    }
    stations.forEach((s) => push(s, a, s.craft!.def.room + def.room * 0.6, 0));
    heroes.forEach((h) => push(h, a, 5 + def.room, def.mass / (def.mass + h.shipClass.mass!)));
    if (order.do !== 'mine') war.rocksNear(a.position).forEach((rock) => pushOut(a, rock.position, rock.radius + def.room * 0.7));
    war.moons.forEach((moon) => pushOut(a, moon.def, moon.rim + def.room * 0.8));
  }
  [...war.all.filter((s) => !s.craft!.station), ...war.camps.mobs].forEach((s) => war.keepOut(s, s.craft!.def.room * 0.9));
  heroes.forEach((h) => war.keepOut(h, 6));
  heroes.forEach((h) => stations.forEach((s) => push(s, h, s.craft!.def.room * 0.92 + 5, 0)));
}

function pushOut(ship: ShipEntity, from: Spot, room: number) {
  const dx = ship.position.x - from.x;
  const dz = ship.position.z - from.z;
  if (Math.abs(dx) > room || Math.abs(dz) > room) return;
  const far = Math.hypot(dx, dz) || 0.01;
  if (far >= room) return;
  ship.position.x += (dx / far) * (room - far) * 0.2;
  ship.position.z += (dz / far) * (room - far) * 0.2;
}

export const muzzle = (ship: ShipEntity, to: Spot): Spot => {
  const out = WAR_SIZES[ship.shipClass.modelType as WarModel][1] * 0.75;
  const way = ship.craft!.def.guns[0]?.points === 'ahead' ? ship.rotation.y : bearing(ship.position, to);
  return { x: ship.position.x + Math.sin(way) * out, z: ship.position.z + Math.cos(way) * out };
};
