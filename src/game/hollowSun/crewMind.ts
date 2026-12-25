/** What the computer's ships do in the Hollow Sun: where to be, which side to show and when to use an ability. */
import { BEARING, Side, SIDES, SKILL } from '../raid/crewData';
import { followPlan, healCrew, lerp, noticed } from '../raid/crewFlight';
import type { Crew } from '../raid/RaidBattle';
import { bearing, CENTRE, clamp, gap, polar, sideToward, Spot, wrap } from '../raid/space';
import type { HollowSunRaid, SunCast } from './HollowSunRaid';
import { RAID } from './sunData';

/** Places in the shadow of a moon: turned from its middle, and distance from Caldrith. */
const SHADE = [[0.055, 87], [-0.055, 87], [-0.05, 97], [0.05, 97], [0, 106]];

export function think(raid: HollowSunRaid, c: Crew, dt: number) {
  const moons = raid.moons.filter((m) => m.state === 'whole' || m.state === 'cracking');
  followPlan(raid, c, dt, {
    goal: clear(raid, c, whereTo(raid, c)), aim: () => aim(raid, c), act: () => act(raid, c),
    around: RAID.bossRadius, rocks: moons.map((m) => ({ at: raid.moonAt(m), reach: 24 })),
  });
}

// ---------------------------------------------------------------- Where to be

function whereTo(raid: HollowSunRaid, c: Crew): Spot {
  const me = c.ship.position;
  const index = raid.crew.indexOf(c);
  if (!raid.fighting) return polar(Math.PI + (index - 2) * 0.15, raid.stage === 'countdown' ? 74 : 96);

  const { eclipse } = raid;
  if (eclipse) {
    // Into the shadow, which moves along with the moon
    const late = eclipse.lit || eclipse.age > c.mind.react * 1.6;
    if (!late) return me;
    const [across, back] = SHADE[index];
    return polar(eclipse.refuge.angle + 0.03 + across, back);
  }

  const cinder = raid.casts.find((cast) => cast.power === 'cinder' && noticed(c, cast));
  if (cinder?.marks.includes(c)) return carryAway(raid, c, cinder);

  const hands = raid.casts.find((cast) => cast.power === 'hands' && noticed(c, cast));
  if (hands) return flyWithHands(c, hands);

  const star = raid.casts.find((cast) => cast.power === 'starfall' && noticed(c, cast));
  if (star && isNeeded(raid, c, star)) {
    const around = index * 1.26 + 0.6;
    return { x: star.spot.x + Math.cos(around) * 8, z: star.spot.z + Math.sin(around) * 8 };
  }

  let goal = station(raid, c);
  const lance = raid.casts.find((cast) => cast.power === 'sunlance' && noticed(c, cast));
  if (lance && c !== raid.focus) {
    const off = wrap(bearing(CENTRE, goal) - raid.boss.rotation.y);
    if (Math.abs(off) < 0.62) goal = polar(raid.boss.rotation.y + 0.7 * (off < 0 ? -1 : 1), gap(goal, CENTRE));
  }
  cinder?.marks.forEach((m) => {
    const near = gap(goal, m.ship.position);
    if (near < RAID.cinder.radius + 5) {
      const way = bearing(m.ship.position, near > 0.5 ? goal : me);
      goal = { x: m.ship.position.x + Math.sin(way) * (RAID.cinder.radius + 6), z: m.ship.position.z + Math.cos(way) * (RAID.cinder.radius + 6) };
    }
  });
  return goal;
}

/** The usual place of each role. */
function station(raid: HollowSunRaid, c: Crew): Spot {
  const { boss, focus } = raid;
  if (c === focus) return polar(bearing(CENTRE, c.ship.position), 38);
  if (c.kit.role === 'healer') {
    const damage = raid.alive().filter((f) => f.kit.role === 'dps');
    const middle = damage.reduce((sum, f) => lerp(sum, f.ship.position, 1 / Math.max(1, damage.length)), focus?.ship.position ?? c.ship.position);
    const side = raid.mark ? raid.faceBearing(raid.mark) : bearing(CENTRE, middle);
    const front = boss.rotation.y;
    return polar(front + clamp(wrap(side - front) * 0.6, -1.5, 1.5), Math.min(54, raid.edge - 8));
  }
  // At the open side while there is one, otherwise at the face that is called
  const open = SIDES.filter((side) => raid.faces[side].broken && raid.faces[side].left > 1.5)
    .sort((a, b) => Math.abs(wrap(raid.faceBearing(a) - bearing(CENTRE, c.ship.position))) - Math.abs(wrap(raid.faceBearing(b) - bearing(CENTRE, c.ship.position))))[0];
  const side = open ?? raid.mark ?? 'port';
  const place = raid.crew.filter((f) => f.kit.role === 'dps').indexOf(c);
  const spread = side === 'front' ? 0.55 * (place === 1 ? -1 : 1) : (place - 1) * 0.32;
  return polar(raid.faceBearing(side) + spread, 41 + place * 3);
}

/** Three ships are enough for a starfall. The nearest unmarked ones go, the tank only if it must. */
function isNeeded(raid: HollowSunRaid, c: Crew, star: SunCast): boolean {
  const marked = raid.casts.filter((cast) => cast.power === 'cinder').flatMap((cast) => cast.marks);
  if (marked.includes(c)) return false;
  const lanced = raid.casts.some((cast) => cast.power === 'sunlance');
  const able = raid.alive().filter((f) => !marked.includes(f) && (!f.human || raid.autopilot)).sort((a, b) => {
    const cost = (f: Crew) => gap(f.ship.position, star.spot) + (f === raid.focus ? (lanced ? 500 : 60) : 0);
    return cost(a) - cost(b);
  });
  const helped = !raid.autopilot && raid.player.down === null && gap(raid.player.ship.position, star.spot) < RAID.starfall.radius && star.age > star.total * 0.6 ? 1 : 0;
  return able.slice(0, RAID.starfall.need + (c === raid.focus ? 0 : 1) - helped).includes(c);
}

/** Outward, away from the others and from ground that burns already. */
function carryAway(raid: HollowSunRaid, c: Crew, cast: SunCast): Spot {
  const { mind, ship } = c;
  if (mind.carry?.cast === cast.id) return mind.carry.at;
  const here = bearing(CENTRE, ship.position);
  const stars = raid.casts.filter((other) => other.power === 'starfall').map((other) => other.spot);
  let best = ship.position as Spot;
  let score = -1e9;
  for (let i = -7; i <= 7; i++) {
    for (const radius of [58, raid.edge - 14]) {
      const at = polar(here + i * 0.17, Math.min(radius, raid.edge - 10));
      const others = raid.alive().filter((f) => f !== c).map((f) => gap(at, f.mind.carry && cast.marks.includes(f) ? f.mind.carry.at : f.ship.position));
      const own = Math.min(30, ...others, ...stars.map((s) => gap(at, s) - 8)) * 1.6 - gap(at, ship.position) * 0.5 - (raid.burns.some((b) => gap(b, at) < 16) ? 12 : 0) - (raid.inCone(at) ? 8 : 0);
      if (own > score) {
        score = own;
        best = at;
      }
    }
  }
  mind.carry = { cast: cast.id, at: best };
  return best;
}

/** Ahead of the beam that is coming, near the middle where it moves slowly. */
function flyWithHands(c: Crew, cast: SunCast): Spot {
  const here = bearing(CENTRE, c.ship.position);
  const ahead = [0, 1].map((n) => {
    const left = wrap((here - cast.angle - n * Math.PI) * cast.direction);
    return left < 0 ? left + Math.PI * 2 : left;
  });
  const left = Math.min(...ahead); // how far the next beam still has to turn
  const radius = clamp(gap(c.ship.position, CENTRE), 34, 46);
  if (left < 0.75) return polar(here + cast.direction * 0.7, 36);
  if (left > 2.6) return polar(here - cast.direction * 0.35, 36); // just behind the other one, stay there
  return polar(here, radius);
}

/** Not on burning ground and not beyond the edge. */
function clear(raid: HollowSunRaid, c: Crew, wanted: Spot): Spot {
  const me = c.ship.position;
  let goal = wanted;
  raid.burns.forEach((b) => {
    const near = gap(goal, b);
    if (near > RAID.cinder.burnRadius + 2) return;
    const way = near > 0.5 ? bearing(b, goal) : bearing(b, me);
    goal = { x: b.x + Math.sin(way) * (RAID.cinder.burnRadius + 3), z: b.z + Math.cos(way) * (RAID.cinder.burnRadius + 3) };
  });
  const outside = gap(goal, CENTRE);
  return outside > raid.edge - 6 ? lerp(CENTRE, goal, (raid.edge - 6) / outside) : goal;
}

/** Damage dealers keep the nose on Caldrith, the others show it their strongest side. */
function aim(raid: HollowSunRaid, c: Crew) {
  const { mind, ship } = c;
  const to = bearing(ship.position, CENTRE);
  if (c.kit.role !== 'dps') {
    const lance = raid.casts.find((cast) => cast.power === 'sunlance' && cast.acting);
    const value = (side: Side) => (ship.shields[side].current + 60) / (1 + 0.9 * c.scorch[side].stacks);
    const best = SIDES.reduce((a, b) => (value(b) > value(a) ? b : a));
    // Between two hits of a Sunlance there is only time for the next side
    const after = lance && c === raid.focus && lance.hits > mind.hits && noticed(c, lance);
    mind.hits = lance?.hits ?? 0;
    if (after || mind.showIn <= 0) {
      const now = value(mind.show);
      if (after ? value(best) > now : value(best) > now * 1.5) {
        const near = SIDES.filter((side) => value(side) > now * 1.2).sort((a, b) => Math.abs(wrap(BEARING[a] - BEARING[mind.show])) - Math.abs(wrap(BEARING[b] - BEARING[mind.show])))[0];
        mind.show = after ? near ?? best : best;
      }
      mind.showIn = 1.2 + mind.pause;
    }
  }
  const off = wrap(to - (c.kit.role === 'dps' ? 0 : BEARING[mind.show]) - ship.rotation.y);
  c.spin = clamp(off * 3.4, -1, 1);
}

// ---------------------------------------------------------------- Abilities

function act(raid: HollowSunRaid, c: Crew) {
  const ready = (slot: number) => c.wait[slot] <= 0;
  const me = c.ship.position;
  const lance = raid.casts.find((cast) => cast.power === 'sunlance');
  const hands = raid.casts.find((cast) => cast.power === 'hands' && cast.acting);
  const motes = raid.minions.filter((m) => m.flying);

  // Too late to walk away: dash
  if (ready(0)) {
    const cinder = raid.casts.find((cast) => cast.power === 'cinder' && noticed(c, cast));
    const late = cinder && cinder.total - cinder.age < 1.1 && (cinder.marks.includes(c) ? raid.alive() : cinder.marks).some((f) => f !== c && gap(f.ship.position, me) < RAID.cinder.radius + 1);
    const exposed = raid.eclipse?.lit && !raid.shaded(me) && gap(me, polar(raid.eclipse.refuge.angle, 82)) > 22 && gap(me, CENTRE) > 45;
    const beam = hands && [0, 1].some((n) => {
      const off = wrap((bearing(CENTRE, me) - hands.angle - n * Math.PI) * hands.direction);
      return off > 0 && off * gap(me, CENTRE) < 5.5;
    });
    if ((late || exposed || beam) && Math.hypot(c.move.x, c.move.z) > 0.3) raid.use(c, 0);
  }

  if (c.kit.role === 'tank') {
    const side = sideToward(c.ship, CENTRE);
    const next = lance && RAID.sunlance.gap * lance.hits + lance.total - lance.age;
    if (next !== undefined && next < 0.42 && ready(1)) {
      const luck = c.mind.luck.get(lance!.id) ?? 0.5;
      if (luck > 0.35 || next < 0.1) raid.use(c, 1);
    }
    if (!lance && raid.share(c, side) < 0.35 && ready(2)) raid.use(c, 2);
    if (lance?.acting && raid.share(c, side) < 0.2 && ready(2)) raid.use(c, 2);
    if (motes.filter((m) => gap(m.ship.position, me) < SKILL.challenge.reach && m.age > 3).length > 1 && c.ship.hull > c.ship.maxHull * 0.5 && ready(3)) raid.use(c, 3);
    if (raid.phase > 0 && ready(4) && raid.stage === 'fight' && (raid.phase === 2 ? raid.health(c) < 0.65 : raid.health(c) < 0.5)) raid.use(c, 4);
    return;
  }

  if (c.kit.role === 'healer') {
    const danger = !!raid.eclipse?.lit || raid.casts.some((cast) => cast.power === 'starfall' && gap(cast.spot, me) < 8 && cast.total - cast.age < 1.5);
    healCrew(raid, c, { burst: SIDES.some((s) => raid.faces[s].broken && raid.faces[s].left > 9), danger });
    return;
  }

  const side = sideToward(raid.boss, me);
  const face = raid.faces[side];
  const lined = Math.abs(wrap(bearing(me, CENTRE) - c.ship.rotation.y)) < 0.12 && gap(me, CENTRE) < SKILL.spear.reach;
  const left = raid.boss.shields[side].current / raid.boss.shields[side].max;
  if (raid.stage !== 'fight') return;
  if (lined && ready(1)) {
    const soon = !face.broken && left < 0.22 && c.charge < 100;
    if (face.broken ? c.charge > 55 || (face.left < 1 && c.charge > 25) : c.charge > 92 && !soon) raid.use(c, 1);
  }
  if (ready(2) && !face.broken && left > 0.08) raid.use(c, 2);
  if (ready(3) && motes.filter((m) => gap(m.ship.position, me) < SKILL.storm.reach).length >= Math.min(2, motes.length) && motes.length) raid.use(c, 3);
  if (ready(4) && face.broken && face.left > 7) raid.use(c, 4);
}
