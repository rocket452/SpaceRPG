/** How the computer flies a ship in the raid. It uses the same controls and abilities as the player. */
import type { Cast, Crew, HollowSunRaid } from './HollowSunRaid';
import { BEARING, RAID, Side, SIDES, SKILL } from './raidData';
import { bearing, CENTRE, clamp, gap, polar, sideToward, Spot, wrap } from './space';

export interface Mind {
  /** Seconds until it reacts to something new. */
  react: number;
  /** Chance to miss an attack altogether. */
  slip: number;
  /** Luck for each attack, so that it does not change its mind about it. */
  readonly luck: Map<number, number>;
  /** Where it carries a cinder mark. */
  carry: { cast: number; at: Spot } | null;
  /** The side it shows to Caldrith. */
  show: Side;
  showIn: number;
  hits: number;
  /** Shortest time between two abilities. */
  pause: number;
  busy: number;
}

/** Places in the shadow of a moon: turned from its middle, and distance from Caldrith. */
const SHADE = [[0.065, 80], [-0.065, 80], [-0.055, 91], [0.055, 91], [0, 101]];

export const newMind = (): Mind => ({ react: 0.55, slip: 0.035, luck: new Map(), carry: null, show: 'front', showIn: 0, hits: 0, pause: 0.3, busy: 0 });

const lerp = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

function noticed(c: Crew, cast: Cast): boolean {
  const { luck, react, slip } = c.mind;
  if (!luck.has(cast.id)) luck.set(cast.id, Math.random());
  const own = luck.get(cast.id)!;
  return own > slip && cast.age > react * (0.6 + own);
}

export function think(raid: HollowSunRaid, c: Crew, dt: number) {
  c.mind.showIn -= dt;
  travel(raid, c, whereTo(raid, c));
  aim(raid, c);
  c.mind.busy -= dt;
  const before = c.wait.some((w) => w > 0) ? c.wait.slice() : c.wait;
  if (raid.fighting && c.mind.busy <= 0) act(raid, c);
  if (c.wait.some((w, slot) => w > before[slot])) c.mind.busy = c.mind.pause;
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
function isNeeded(raid: HollowSunRaid, c: Crew, star: Cast): boolean {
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
function carryAway(raid: HollowSunRaid, c: Crew, cast: Cast): Spot {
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
function flyWithHands(c: Crew, cast: Cast): Spot {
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

// ---------------------------------------------------------------- Getting there

function travel(raid: HollowSunRaid, c: Crew, wanted: Spot) {
  const me = c.ship.position;
  let goal = wanted;
  raid.burns.forEach((b) => {
    const near = gap(goal, b);
    if (near > RAID.cinder.burnRadius + 2) return;
    const way = near > 0.5 ? bearing(b, goal) : bearing(b, me);
    goal = { x: b.x + Math.sin(way) * (RAID.cinder.burnRadius + 3), z: b.z + Math.cos(way) * (RAID.cinder.burnRadius + 3) };
  });
  const outside = gap(goal, CENTRE);
  if (outside > raid.edge - 6) goal = lerp(CENTRE, goal, (raid.edge - 6) / outside);

  const distance = gap(me, goal);
  if (distance < 1.2) {
    c.move = { x: 0, z: 0 };
    return;
  }
  // Around Caldrith instead of through it
  const from = bearing(CENTRE, me);
  const turn = wrap(bearing(CENTRE, goal) - from);
  const reach = gap(me, CENTRE);
  if (Math.abs(turn) > 0.5) {
    const past = clamp(-(me.x * (goal.x - me.x) + me.z * (goal.z - me.z)) / (distance * distance), 0, 1);
    if (gap(lerp(me, goal, past), CENTRE) < RAID.bossRadius + 7) goal = polar(from + Math.sign(turn) * 0.5, Math.max(38, Math.min(reach, 60)));
  }
  let x = goal.x - me.x;
  let z = goal.z - me.z;
  const length = Math.hypot(x, z) || 1;
  x /= length;
  z /= length;
  raid.moons.forEach((m) => {
    if (m.state !== 'whole' && m.state !== 'cracking') return;
    const at = raid.moonAt(m);
    const near = gap(me, at);
    if (near > 24 || x * (at.x - me.x) + z * (at.z - me.z) < 0) return;
    // Slide past a moon on the nearer side
    const away = { x: (me.x - at.x) / near, z: (me.z - at.z) / near };
    const across = x * -away.z + z * away.x < 0 ? -1 : 1;
    x = x * 0.4 - away.z * across + away.x * 0.5;
    z = z * 0.4 + away.x * across + away.z * 0.5;
  });
  raid.alive().forEach((f) => {
    const near = gap(f.ship.position, me);
    if (f === c || near > 10 || near < 0.01) return;
    x += ((me.x - f.ship.position.x) / near) * (1 - near / 10) * 0.8;
    z += ((me.z - f.ship.position.z) / near) * (1 - near / 10) * 0.8;
  });
  const size = Math.hypot(x, z) || 1;
  const pace = Math.min(1, distance / 5);
  c.move = { x: (x / size) * pace, z: (z / size) * pace };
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
  const motes = raid.motes.filter((m) => m.flying);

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
    const up = raid.alive();
    const patient = raid.patient(c);
    const burnt = up.find((f) => f === raid.focus && SIDES.some((s) => f.scorch[s].stacks > 0 && raid.share(f, s) < 0.55));
    if (ready(4) && (raid.crew.some((f) => f.down !== null && f.down > 1) || (raid.phase < 3 && SIDES.some((s) => raid.faces[s].broken && raid.faces[s].left > 9)))) raid.use(c, 4);
    if (ready(2) && up.filter((f) => raid.health(f) < 0.74 && gap(f.ship.position, me) < SKILL.tide.reach).length >= Math.min(3, up.length)) raid.use(c, 2);
    if (ready(1) && patient) {
      const needs = raid.health(patient) < 0.8 || raid.share(patient, sideToward(patient.ship, CENTRE)) < 0.45;
      if (burnt || needs) {
        const before = c.friend;
        if (burnt && raid.health(patient) > 0.45) c.friend = burnt.ship.id;
        raid.use(c, 1);
        c.friend = before;
      }
    }
    const crowd = up.filter((f) => gap(f.ship.position, me) < SKILL.sanctuary.radius - 1).length;
    const star = raid.casts.some((cast) => cast.power === 'starfall' && gap(cast.spot, me) < 8 && cast.total - cast.age < 1.5);
    if (ready(3) && crowd >= 3 && (star || raid.eclipse?.lit || up.filter((f) => raid.health(f) < 0.5).length > 1)) raid.use(c, 3);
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
