/** How the computer flies a ship of the crew, as far as it is the same in every raid. It uses the same controls and abilities as the player. */
import { Side, SIDES, SKILL } from './crewData';
import type { Cast, Crew, RaidBattle } from './RaidBattle';
import { bearing, clamp, gap, polar, sideToward, Spot, wrap } from './space';

export interface Mind {
  /** Seconds until it reacts to something new. */
  react: number;
  /** Chance to miss an attack altogether. */
  slip: number;
  /** Luck for each attack, so that it does not change its mind about it. */
  readonly luck: Map<number, number>;
  /** Where it carries an attack that follows it. */
  carry: { cast: number; at: Spot } | null;
  /** The side it shows to the boss. */
  show: Side;
  showIn: number;
  hits: number;
  /** Shortest time between two abilities. */
  pause: number;
  busy: number;
  /** Seconds until it fires guns, or starts a beam, that are ready. */
  trigger: number;
}

/** What each raid decides for itself. */
export interface Plan {
  /** Where the ship wants to be. */
  goal: Spot;
  aim(): void;
  act(): void;
  /** Radius around the boss that ships fly around instead of through. */
  around: number;
  /** Other things in the way. */
  rocks?: { at: Spot; reach: number }[];
}

export const newMind = (): Mind => ({ react: 0.55, slip: 0.035, luck: new Map(), carry: null, show: 'front', showIn: 0, hits: 0, pause: 0.3, busy: 0, trigger: 0.15 });

export const lerp = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

/** The same luck for one ship and one event for as long as it lasts. */
export function luckOf(c: Crew, id: number): number {
  const { luck } = c.mind;
  if (!luck.has(id)) luck.set(id, Math.random());
  return luck.get(id)!;
}

export function noticed(c: Crew, cast: Cast): boolean {
  const own = luckOf(c, cast.id);
  return own > c.mind.slip && cast.age > c.mind.react * (0.6 + own);
}

export function followPlan(raid: RaidBattle<any, any>, c: Crew, dt: number, plan: Plan) {
  c.mind.showIn -= dt;
  travel(raid, c, plan);
  plan.aim();
  c.mind.busy -= dt;
  const before = c.wait.some((w) => w > 0) ? c.wait.slice() : c.wait;
  if (raid.fighting && c.mind.busy <= 0) plan.act();
  if (c.wait.some((w, slot) => w > before[slot])) c.mind.busy = c.mind.pause;
}

function travel(raid: RaidBattle<any, any>, c: Crew, { goal: wanted, around, rocks }: Plan) {
  const me = c.ship.position;
  const heart = raid.boss.position;
  let goal = wanted;
  // Heavy ships slide on for a long way, so it steers by the spot where it would come to rest
  const { grip } = c.flight;
  const rest = { x: me.x + (c.velocity.x / grip) * 0.9, z: me.z + (c.velocity.z / grip) * 0.9 };
  const distance = gap(me, goal);
  if (gap(rest, goal) < 1.5) {
    c.move = { x: 0, z: 0 };
    return;
  }
  // Around the boss instead of through it
  const from = bearing(heart, me);
  const turn = wrap(bearing(heart, goal) - from);
  const reach = gap(me, heart);
  if (around && Math.abs(turn) > 0.5) {
    const past = clamp(-((me.x - heart.x) * (goal.x - me.x) + (me.z - heart.z) * (goal.z - me.z)) / (distance * distance || 1), 0, 1);
    if (gap(lerp(me, goal, past), heart) < around + 7) {
      const by = polar(from + Math.sign(turn) * 0.5, Math.max(around + 11, Math.min(reach, 60)));
      goal = { x: heart.x + by.x, z: heart.z + by.z };
    }
  }
  let x = goal.x - rest.x;
  let z = goal.z - rest.z;
  const length = Math.hypot(x, z) || 1;
  const pace = Math.min(1, length / 6);
  x /= length;
  z /= length;
  rocks?.forEach(({ at, reach: room }) => {
    const near = gap(me, at);
    if (near > room || x * (at.x - me.x) + z * (at.z - me.z) < 0) return;
    // Slide past it on the nearer side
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
  c.move = { x: (x / size) * pace, z: (z / size) * pace };
}

/** Abilities of the healer. `burst`: the boss takes extra damage for a while. `danger`: a big hit is about to land here. */
export function healCrew(raid: RaidBattle<any, any>, c: Crew, { burst, danger }: { burst: boolean; danger: boolean }) {
  const ready = (slot: number) => c.wait[slot] <= 0;
  const me = c.ship.position;
  const up = raid.alive();
  const patient = raid.patient(c);
  const burnt = up.find((f) => f === raid.focus && SIDES.some((s) => f.scorch[s].stacks > 0 && raid.share(f, s) < 0.55));
  if (ready(4) && (raid.crew.some((f) => f.down !== null && f.down > 1) || burst)) raid.use(c, 4);
  if (ready(2) && up.filter((f) => raid.health(f) < 0.74 && gap(f.ship.position, me) < SKILL.tide.reach).length >= Math.min(3, up.length)) raid.use(c, 2);
  if (ready(1) && patient) {
    const needs = raid.health(patient) < 0.8 || raid.share(patient, sideToward(patient.ship, raid.boss.position)) < 0.45;
    if (burnt || needs) {
      const before = c.friend;
      if (burnt && raid.health(patient) > 0.45) c.friend = burnt.ship.id;
      raid.use(c, 1);
      c.friend = before;
    }
  }
  const crowd = up.filter((f) => gap(f.ship.position, me) < SKILL.sanctuary.radius - 1).length;
  if (ready(3) && crowd >= 3 && (danger || up.filter((f) => raid.health(f) < 0.5).length > 1)) raid.use(c, 3);
}
