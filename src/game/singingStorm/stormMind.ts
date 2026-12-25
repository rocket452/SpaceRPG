/** What the computer's ships do in the Singing Storm: where to be, which side to show and when to use an ability. */
import { BEARING, Side, SIDES, SKILL } from '../raid/crewData';
import { followPlan, healCrew, lerp, luckOf, noticed } from '../raid/crewFlight';
import type { Crew } from '../raid/RaidBattle';
import { bearing, CENTRE, clamp, gap, polar, sideToward, Spot, wrap } from '../raid/space';
import type { Beacon, SingingStormRaid, StormCast } from './SingingStormRaid';
import { STORM, Tone, TONE_OF, TONE_SIDES } from './stormData';

/** Seconds that a computer's ship waits for its partner to stretch the wire before it goes itself. */
const POLITE = 4;

export function think(raid: SingingStormRaid, c: Crew, dt: number) {
  followPlan(raid, c, dt, { goal: inside(raid, whereTo(raid, c)), aim: () => aim(raid, c), act: () => act(raid, c), around: raid.exposed ? 27 : 0 });
}

const flying = (raid: SingingStormRaid, power: StormCast['power']) => raid.casts.find((cast) => cast.power === power);
const inside = (raid: SingingStormRaid, at: Spot): Spot => {
  const out = gap(at, CENTRE);
  return out > raid.edge - 6 ? lerp(CENTRE, at, (raid.edge - 6) / out) : at;
};
/** Straight away from a spot, to just outside a circle around it. */
function outOf(at: Spot, me: Spot, radius: number, fallback: number): Spot {
  const way = gap(at, me) > 1 ? bearing(at, me) : fallback;
  return { x: at.x + Math.sin(way) * radius, z: at.z + Math.cos(way) * radius };
}

// ---------------------------------------------------------------- Where to be

function whereTo(raid: SingingStormRaid, c: Crew): Spot {
  const me = c.ship.position;
  const index = raid.crew.indexOf(c);
  if (!raid.fighting) return polar(Math.PI + (index - 2) * 0.17, raid.stage === 'countdown' ? 72 : 92);

  if (raid.deep) {
    const { hole } = raid.deep;
    if (hole && gap(hole.at, me) < STORM.deep.radius + 3 && luckOf(c, Math.round(raid.deep.age - hole.left)) > c.mind.slip) return outOf(hole.at, me, STORM.deep.radius + 6, index * 1.26);
    const beacon = ownBeacon(raid, c);
    if (!beacon) return polar(bearing(CENTRE, me), 48);
    const at = raid.beaconAt(beacon);
    const spread = raid.alive().filter((f) => f !== c && gap(f.ship.position, at) < 14).length ? 0.12 : 0;
    return polar(beacon.angle + spread, STORM.deep.orbit - 9);
  }

  const breach = flying(raid, 'breach');
  if (breach && noticed(c, breach)) {
    const { lock, radius } = STORM.breach;
    if (breach.total - breach.age < lock) {
      if (gap(breach.spot, me) < radius + 3) return outOf(breach.spot, me, radius + 6, index * 1.26);
    } else if (breach.marks.includes(c)) return leadAway(raid, c);
    return gap(breach.spot, me) < radius + 8 ? outOf(breach.spot, me, radius + 10, index * 1.26) : me;
  }

  const wire = flying(raid, 'wire');
  if (wire?.marks.includes(c) && noticed(c, wire)) return stretch(raid, c, wire);

  let goal = station(raid, c);
  const bite = flying(raid, 'bite');
  if (bite && c !== raid.focus && noticed(c, bite) && (raid.inJaws(goal) || raid.inJaws(me))) {
    const { position, rotation } = raid.boss;
    const off = wrap(bearing(position, me) - rotation.y);
    const way = rotation.y + (STORM.bite.half + 0.22) * (off < 0 ? -1 : 1);
    const far = clamp(gap(position, goal), 44, 60);
    goal = { x: position.x + Math.sin(way) * far, z: position.z + Math.cos(way) * far };
  }
  return goal;
}

/** The marked ship takes the circle to where nobody is. */
function leadAway(raid: SingingStormRaid, c: Crew): Spot {
  const me = c.ship.position;
  const others = raid.alive().filter((f) => f !== c);
  const here = bearing(CENTRE, me);
  const places = [-1.1, -0.6, 0, 0.6, 1.1].map((turn) => polar(here + turn, 78));
  const worth = (at: Spot) => Math.min(...others.map((f) => gap(f.ship.position, at)), 50) - gap(at, me) * 0.5;
  return places.reduce((a, b) => (worth(b) > worth(a) ? b : a));
}

/** Gets Ondrith between itself and the other end of the wire. */
function stretch(raid: SingingStormRaid, c: Crew, wire: StormCast): Spot {
  const me = c.ship.position;
  const [first, second] = wire.marks;
  const partner = first === c ? second : first;
  if (raid.crosses(wire)) return me;
  const byHand = (f: Crew) => f.human && !raid.autopilot;
  // Two computers: the second one flies. With the player: the player first, later both
  if (byHand(partner) ? wire.age < POLITE : c === first && !byHand(second)) return me;
  const { position } = raid.boss;
  const way = bearing(partner.ship.position, position);
  return { x: position.x + Math.sin(way) * 40, z: position.z + Math.cos(way) * 40 };
}

/** Each beacon gets the nearest ship. The one that is left to the player stays empty, spare ships help where most is missing. */
function ownBeacon(raid: SingingStormRaid, c: Crew): Beacon | null {
  const open = raid.beacons.filter((b) => b.charge < 1);
  if (!open.length) return null;
  const free = raid.alive().filter((f) => !f.human || raid.autopilot);
  const leave = !raid.autopilot && raid.player.down === null ? raid.goalBeacon : null;
  const pairs = open.filter((b) => b !== leave || open.length < 2 || free.length > open.length + 1)
    .flatMap((b) => free.map((f) => ({ b, f, far: gap(f.ship.position, raid.beaconAt(b)) }))).sort((x, y) => x.far - y.far);
  const taken = new Map<Beacon, Crew>();
  pairs.forEach(({ b, f }) => !taken.has(b) && ![...taken.values()].includes(f) && taken.set(b, f));
  const own = [...taken].find(([, f]) => f === c)?.[0];
  return own ?? open.reduce((a, b) => (b.charge < a.charge ? b : a));
}

/** The usual place of each role. */
function station(raid: SingingStormRaid, c: Crew): Spot {
  const { boss, focus } = raid;
  const me = c.ship.position;
  // Not far from the middle, so that it does not take the fight to the edge
  if (c === focus) return polar(bearing(CENTRE, me), clamp(gap(me, CENTRE), 46, 54));
  const damage = raid.alive().filter((f) => f.kit.role === 'dps');
  if (c.kit.role === 'healer') {
    const middle = damage.reduce((sum, f) => lerp(sum, f.ship.position, 1 / Math.max(1, damage.length)), focus?.ship.position ?? me);
    const way = bearing(boss.position, lerp(middle, focus?.ship.position ?? middle, 0.45));
    const off = wrap(way - boss.rotation.y);
    const beside = Math.abs(off) < 0.75 ? boss.rotation.y + 0.75 * (off < 0 ? -1 : 1) : way;
    return { x: boss.position.x + Math.sin(beside) * 52, z: boss.position.z + Math.cos(beside) * 52 };
  }
  const place = damage.indexOf(c);
  const side = raid.mark ?? raid.bossSide(me);
  if (side === 'front') return raid.stand('front', place === 1 ? -21 : 21, place === 2 ? 2 : -9);
  return raid.stand(side, (place - 1) * (side === 'back' ? 11 : 14), place === 1 ? 4 : 0);
}

// ---------------------------------------------------------------- Which side to show

function aim(raid: SingingStormRaid, c: Crew) {
  const { mind, ship } = c;
  const { boss } = raid;
  let to = bearing(ship.position, boss.position);
  let show: Side = 'front';
  const turnTo = (tone: Tone, from: Spot) => {
    to = bearing(ship.position, from);
    const cost = (side: Side) => Math.abs(wrap(to - BEARING[side] - ship.rotation.y)) + (raid.share(c, side) < 0.3 ? 1.1 : 0) + c.scorch[side].stacks * 0.5;
    const [a, b] = TONE_SIDES[tone];
    show = cost(b) < cost(a) ? b : a;
  };

  const next = raid.coming(c, raid.lead(c) - mind.react * 0.6).find((n) => luckOf(c, n.id) > mind.slip);
  const beacon = raid.deep && ownBeacon(raid, c);
  if (next) turnTo(next.tone, next.from);
  else if (beacon) turnTo(beacon.tone, raid.beaconAt(beacon));
  else if (c.kit.role !== 'dps') {
    // The strongest side towards the bolts
    if (mind.showIn <= 0) {
      const value = (side: Side) => (ship.shields[side].current + 60) / (1 + 0.9 * c.scorch[side].stacks);
      const best = SIDES.reduce((a, b) => (value(b) > value(a) ? b : a));
      if (value(best) > value(mind.show) * 1.5) mind.show = best;
      mind.showIn = 1.2 + mind.pause;
    }
    show = mind.show;
  } else {
    const spine = raid.spine(ship.position);
    to = bearing(ship.position, spine);
  }
  c.spin = clamp(wrap(to - BEARING[show] - ship.rotation.y) * 3.6, -1, 1);
}

// ---------------------------------------------------------------- Abilities

function act(raid: SingingStormRaid, c: Crew) {
  const ready = (slot: number) => c.wait[slot] <= 0;
  const { ship, mind } = c;
  const me = ship.position;
  const moving = Math.hypot(c.move.x, c.move.z) > 0.3;
  const next = raid.coming(c, 0.5)[0];
  const wrong = next && TONE_OF[sideToward(ship, next.from)] !== next.tone;

  if (ready(0)) {
    const breach = flying(raid, 'breach');
    const under = breach ? breach.total - breach.age < 0.7 && gap(breach.spot, me) < STORM.breach.radius + 1
      : raid.deep?.hole && raid.deep.hole.left < 0.7 && gap(raid.deep.hole.at, me) < STORM.deep.radius + 1;
    // Too late to turn: straight through the wave
    if ((under && moving) || (wrong && next.in < 0.2 && luckOf(c, next.id) > mind.slip + 0.25)) raid.use(c, 0);
  }

  if (c.kit.role === 'tank') {
    const side = sideToward(ship, raid.boss.position);
    if (next?.bite && next.in < 0.42 && ready(1) && (luckOf(c, next.id) > 0.35 || next.in < 0.1)) raid.use(c, 1);
    if (raid.share(c, side) < 0.3 && ready(2)) raid.use(c, 2);
    if (raid.minions.filter((m) => m.flying && !m.lured && gap(m.ship.position, me) < SKILL.challenge.reach).length > 1 && raid.health(c) > 0.55 && ready(3)) raid.use(c, 3);
    if (raid.phase > 0 && ready(4) && raid.exposed && !raid.grounded && raid.health(c) < 0.6) raid.use(c, 4);
    return;
  }
  if (c.kit.role === 'healer') {
    const breach = flying(raid, 'breach');
    healCrew(raid, c, { burst: raid.grounded > 7, danger: !!breach && breach.total - breach.age < 1 });
    return;
  }
  if (!raid.exposed || raid.stage !== 'fight') return;
  const side = raid.bossSide(me);
  const face = raid.faces[side];
  const left = raid.boss.shields[side].current / raid.boss.shields[side].max;
  if (ready(1) && raid.linedUp(me, ship.rotation.y)) {
    const almost = !face.broken && SIDES.some((s) => raid.faces[s].broken) && left < 0.25; // saves it for the stun
    if (raid.grounded ? c.charge > 45 : c.charge > 92 && !almost) raid.use(c, 1);
  }
  if (ready(2) && !face.broken && left > 0.08) raid.use(c, 2);
  if (ready(3) && raid.minions.some((m) => m.flying && gap(m.ship.position, me) < SKILL.storm.reach)) raid.use(c, 3);
  if (ready(4) && raid.grounded > 6) raid.use(c, 4);
}
