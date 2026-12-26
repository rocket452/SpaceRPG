/**
 * The asteroid belts are the terrain of the war: solid walls that nobody flies or shoots through. Passes and hollows are cut
 * into them where the camps are. Each wall is a piece of a ring around the middle, so its shape is one short formula instead
 * of a list of rocks, and everybody asks the same few questions here: how close is the rock, is it between two spots, and
 * which way leads around it.
 */
import { clamp, type Spot, wrap } from './craft';

export interface Wall {
  name: string;
  /** Of its middle line. */
  radius: number;
  /** Half of its thickness. */
  wide: number;
  /** Angles from the enemy's direction (+Z) towards +X, in degrees. */
  from: number;
  to: number;
}

/** Everything is mirrored through the middle, so that nobody has the better half. */
const both = (name: string, radius: number, wide: number, pieces: [number, number][]): Wall[] =>
  pieces.flatMap(([from, to]) => [{ name, radius, wide, from, to }, { name, radius, wide, from: from + 180, to: to + 180 }]);

export const WALLS: Wall[] = [
  // Two passes on each side, and a rock like a gatepost beside each
  ...both('Inner Belt', 205, 24, [[37, 44.5], [59.5, 120.5], [135.5, 143]]),
  ...both('Outer Belt', 505, 34, [[66, 79], [87, 130.5], [139.5, 148]]),
];
/** Hollows in the walls, open to the inside. The Relic Keepers are at home there. */
export const HOLLOWS: (Spot & { radius: number })[] = [{ x: 432, z: -214, radius: 34 }, { x: -432, z: 214, radius: 34 }];
/** The corners of the walls are this round. */
const ROUND = 11;
const TURN = Math.PI / 180;

/** The same walls, ready for the sums below. */
const PIECES = WALLS.map(({ radius, wide, from, to }) => ({ radius, wide, middle: wrap(((from + to) / 2) * TURN), half: ((to - from) / 2) * TURN }));
const RINGS = [...new Map(WALLS.map((w) => [w.radius, w])).values()];

/** Never more than the metres to the nearest rock, and quick to find out: as if the walls had no passes. */
function ringGap(x: number, z: number): number {
  const out = Math.sqrt(x * x + z * z);
  let least = Infinity;
  for (const { radius, wide } of RINGS) least = Math.min(least, Math.abs(out - radius) - wide);
  return least;
}

/** The rock is closer than this. */
export const nearRock = (x: number, z: number, room: number): boolean => ringGap(x, z) < room && rockGap(x, z) < room;

/** Metres to the nearest rock of the belts, less than 0 inside of one. */
export function rockGap(x: number, z: number): number {
  const out = Math.sqrt(x * x + z * z);
  const turn = Math.atan2(x, z);
  let least = Infinity;
  for (const { radius, wide, middle, half } of PIECES) {
    const across = Math.abs(out - radius) - wide + ROUND;
    if (across - ROUND >= least) continue;
    let off = Math.abs(turn - middle);
    if (off > Math.PI) off = Math.PI * 2 - off;
    const along = (off - half) * out + ROUND;
    const gap = (across > 0 && along > 0 ? Math.sqrt(across * across + along * along) : Math.max(across, along)) - ROUND;
    if (gap < least) least = gap;
  }
  if (least < 40) for (const h of HOLLOWS) least = Math.max(least, h.radius - Math.hypot(x - h.x, z - h.z));
  return least;
}

/** The shape of a wall seen from above, for the map. */
export function outlineOf({ radius, wide, from, to }: Wall): Spot[] {
  const [middle, half] = [((from + to) / 2) * TURN, ((to - from) / 2) * TURN];
  const at = (along: number, across: number): Spot => {
    const turn = middle + along / radius;
    return { x: Math.sin(turn) * (radius + across), z: Math.cos(turn) * (radius + across) };
  };
  const [long, high] = [half * radius - ROUND, wide - ROUND];
  const list: Spot[] = [];
  const corner = (x: number, z: number, start: number) => {
    for (let i = 0; i <= 5; i++) {
      const a = start + (i / 5) * (Math.PI / 2);
      list.push(at(x + Math.cos(a) * ROUND, z + Math.sin(a) * ROUND));
    }
  };
  const steps = Math.ceil((to - from) / 3);
  corner(long, high, 0);
  for (let i = 1; i < steps; i++) list.push(at(long - (2 * long * i) / steps, wide));
  corner(-long, high, Math.PI / 2);
  corner(-long, -high, Math.PI);
  for (let i = 1; i < steps; i++) list.push(at(-long + (2 * long * i) / steps, -wide));
  corner(long, -high, Math.PI * 1.5);
  return list;
}

/** The direction in which the rock is left behind fastest. */
export function awayFromRock(x: number, z: number): Spot {
  const [dx, dz] = [rockGap(x + 0.5, z) - rockGap(x - 0.5, z), rockGap(x, z + 0.5) - rockGap(x, z - 0.5)];
  const long = Math.hypot(dx, dz) || 1;
  return { x: dx / long, z: dz / long };
}

/** The same spot, or the closest one that is this far from the rock. */
export function clearOfRock<T extends Spot>(at: T, room: number): Spot {
  let { x, z } = at;
  for (let i = 0; i < 6; i++) {
    const short = room - rockGap(x, z);
    if (short <= 0.01) break;
    const way = awayFromRock(x, z);
    x += way.x * short;
    z += way.z * short;
  }
  return { x, z };
}

/** How far a straight line gets from one spot to another before it comes this close to a rock. The distance may depend on
 * the metres that are left, as long as it does not grow on the way. */
export function reachOf(from: Spot, to: Spot, room: number | ((left: number) => number) = 0): number {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const far = Math.hypot(dx, dz);
  if (far < 0.01) return far;
  for (let at = 0; at < far;) {
    const [x, z] = [from.x + (dx / far) * at, from.z + (dz / far) * at];
    const keep = typeof room === 'number' ? room : room(far - at);
    const quick = ringGap(x, z) - keep;
    const free = quick > 6 ? quick : rockGap(x, z) - keep;
    if (free <= 0) return at;
    if (free >= far - at) return far;
    // Lengths along a ring are a little longer than straight ones, so it never takes the whole step
    at += clamp(free * 0.85, 1, 45);
  }
  return far;
}
/** A belt is between two spots, or closer than this to the line between them. */
export const walled = (from: Spot, to: Spot, room: number | ((left: number) => number) = 0): boolean => reachOf(from, to, room) < Math.hypot(to.x - from.x, to.z - from.z);

// ---------------------------------------------------------------- The way around

/**
 * Ways between turning points keep this far from the rock. Whoever is within `THERE` of one goes on to the next, and can
 * see it because a line of sight only needs `CLEAR`: that must stay less than KEEP - THERE, or ships turn back and forth.
 */
const KEEP = 12;
const THERE = 6;
const CLEAR = 5.5;
/** The last metres may lead closer to the rock, for goals that are beside it. */
const nearGoal = (left: number) => Math.min(CLEAR, 1 + 0.12 * left);
const CORNER = 18;
const spot = (degrees: number, radius: number): Spot => ({ x: Math.sin(degrees * TURN) * radius, z: Math.cos(degrees * TURN) * radius });

const length = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Turning points around the ends of every wall and along its outer side, everything else is a straight line. And the shortest way between any two of them. */
interface Net { nodes: Spot[]; ways: number[][]; next: number[][] }
let net: Net | null = null;
/** Worked out when the first war starts, the other maps do not need it. */
function ways(): Net {
  if (net) return net;
  const nodes = WALLS.flatMap(({ radius, wide, from, to }) => {
    const [inside, outside] = [radius - wide - CORNER * 0.7, radius + wide + CORNER * 0.7];
    const aside = (at: number) => (CORNER * 0.7) / at / TURN;
    const corners = [inside, outside].flatMap((r) => [spot(from - aside(r), r), spot(to + aside(r), r)]);
    const middle = [from - (CORNER / radius) / TURN, to + (CORNER / radius) / TURN].map((a) => spot(a, radius));
    const steps = Math.ceil((to - from) / 12);
    return [...corners, ...middle, ...Array.from({ length: Math.max(0, steps - 1) }, (_, i) => spot(from + ((i + 1) * (to - from)) / steps, radius + wide + CORNER + 3))];
  }).filter(({ x, z }) => rockGap(x, z) > KEEP + 1);
  const far = nodes.map(() => nodes.map(() => Infinity));
  nodes.forEach((a, i) => {
    far[i][i] = 0;
    for (let j = 0; j < i; j++) if (!walled(a, nodes[j], KEEP)) far[i][j] = far[j][i] = length(a, nodes[j]);
  });
  const next = nodes.map(() => nodes.map((_, j) => j));
  for (let k = 0; k < nodes.length; k++) {
    for (let i = 0; i < nodes.length; i++) {
      if (i === k || far[i][k] === Infinity) continue;
      for (let j = 0; j < nodes.length; j++) {
        const over = far[i][k] + far[k][j];
        if (over < far[i][j] - 1e-6) [far[i][j], next[i][j]] = [over, next[i][k]];
      }
    }
  }
  return (net = { nodes, ways: far, next });
}

/** From every turning point: how long the rest of the way to a goal is, and the last turning point on it. */
interface Rest { far: Float64Array; end: Int16Array }
const rests = new Map<number, Rest>();
/** Fleets fly to the same places and foes move slowly, so this is remembered for goals two metres apart. */
function restOf(goal: Spot): Rest {
  const [i, j] = [Math.round(goal.x / 2), Math.round(goal.z / 2)];
  const key = i * 4096 + j;
  const known = rests.get(key);
  if (known) return known;
  const to = clearOfRock({ x: i * 2, z: j * 2 }, 2);
  const { nodes, ways: between } = ways();
  const rest: Rest = { far: new Float64Array(nodes.length).fill(Infinity), end: new Int16Array(nodes.length) };
  for (let m = 0; m < nodes.length; m++) {
    const last = length(nodes[m], to);
    if (walled(nodes[m], to, (left) => nearGoal(left) + (THERE * left) / (last + 0.01))) continue;
    for (let n = 0; n < nodes.length; n++) {
      const far = between[n][m] + last;
      if (far < rest.far[n]) [rest.far[n], rest.end[n]] = [far, m];
    }
  }
  if (rests.size > 600) rests.clear();
  rests.set(key, rest);
  return rest;
}

/** The turning point to go to first and the length of the whole way. */
function plan(from: Spot, to: Spot): { turn: Spot; far: number } | null {
  const rest = restOf(to);
  const { nodes, next } = ways();
  const whole = nodes.map((node, n) => length(from, node) + rest.far[n]);
  // The shortest one that can be flown to in a straight line. It gets shorter all the way, so nobody turns back and forth
  for (let tries = 0; tries < nodes.length; tries++) {
    let n = 0;
    for (let k = 1; k < whole.length; k++) if (whole[k] < whole[n]) n = k;
    const far = whole[n];
    if (far === Infinity) return null;
    if (!walled(from, nodes[n], CLEAR)) {
      // Once it is as good as there: on to the next one
      const end = rest.end[n];
      return { far, turn: length(from, nodes[n]) > THERE ? nodes[n] : n === end ? to : nodes[next[n][end]] };
    }
    whole[n] = Infinity;
  }
  return null;
}
/** Both ends of a way, a little off the rock. */
const ends = (from: Spot, goal: Spot) => ({
  at: nearRock(from.x, from.z, CLEAR + 0.5) ? clearOfRock(from, CLEAR + 0.6) : from,
  to: nearRock(goal.x, goal.z, 1.5) ? clearOfRock(goal, 2) : goal,
});

/** Where to fly first on the way to a goal: the goal itself if nothing is between, otherwise the next turning point. */
export function nextTurn(from: Spot, goal: Spot): Spot {
  const { at, to } = ends(from, goal);
  return walled(at, to, nearGoal) ? plan(at, to)?.turn ?? to : to;
}

/** How long the way to a goal is, around the belts. */
export function wayLength(from: Spot, goal: Spot): number {
  const { at, to } = ends(from, goal);
  return walled(at, to, nearGoal) ? plan(at, to)?.far ?? length(from, to) : length(from, to);
}

/** The belt that a spot is in or right beside. */
export function beltAt(x: number, z: number): string | undefined {
  if (!nearRock(x, z, 34)) return undefined;
  const out = Math.hypot(x, z);
  return WALLS.reduce((a, b) => (Math.abs(out - a.radius) <= Math.abs(out - b.radius) ? a : b)).name;
}
