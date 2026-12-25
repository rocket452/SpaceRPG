/**
 * The Leviathan's beam sets the ground on fire in the lane that it was shot along, so that a crew cannot take two
 * beams in the same place. A lane points away from the boss: it starts in front of the ship that was hit and runs on
 * behind it, where the others hide.
 */
import type { ShieldArcKey, ShipEntity } from '../types';

type Spot = { x: number; z: number };

export const GROUND_TUNING = {
  /** Metres in front of the ship that was hit, and behind it. */
  ahead: 14,
  behind: 48,
  halfWidth: 13,
  /** Seconds in which the lane only smoulders, to get out of it. */
  delay: 4,
  /** Seconds until it is out, with the delay. */
  time: 45,
  /** Damage per second, and what every second in the fire adds to it. Crossing a lane costs little, staying kills. */
  damage: 25,
  growth: 14,
  most: 240,
};

export interface BurningLane {
  id: number;
  /** Direction from the boss. */
  bearing: number;
  /** Metres from the boss where it starts and ends. */
  from: number;
  to: number;
  age: number;
}

const SIDES: ShieldArcKey[] = ['front', 'port', 'back', 'starboard'];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class BurningGround {
  public lanes: BurningLane[] = [];
  /** Seconds that each ship has spent in the fire. It cools down as fast. */
  private readonly heat = new Map<string, number>();
  private serial = 0;

  constructor(private readonly middle: Spot) {}

  /** The beam struck here. */
  public add(at: Spot) {
    this.lanes.push(this.laneFor(at, ++this.serial));
  }

  private laneFor(at: Spot, id: number): BurningLane {
    const { ahead, behind } = GROUND_TUNING;
    const far = Math.hypot(at.x - this.middle.x, at.z - this.middle.z);
    return { id, bearing: Math.atan2(at.x - this.middle.x, at.z - this.middle.z), from: Math.max(24, far - ahead), to: far + behind, age: 0 };
  }

  /** Burns the ships and returns those that burned up. */
  public update(dt: number, ships: ShipEntity[]): ShipEntity[] {
    const { time, damage, growth, most } = GROUND_TUNING;
    this.lanes.forEach((lane) => (lane.age += dt));
    this.lanes = this.lanes.filter((lane) => lane.age < time);
    return ships.filter((ship) => {
      const inside = this.isBurning(ship.position);
      const heat = Math.max(0, (this.heat.get(ship.id) ?? 0) + (inside ? dt : -dt));
      this.heat.set(ship.id, heat);
      if (!inside) return false;
      // It comes from below, so all four sides take the same
      const each = (Math.min(most, damage + growth * heat) * dt) / 4;
      SIDES.forEach((side) => {
        const arc = ship.shields[side];
        const held = Math.min(arc.current, each);
        arc.current -= held;
        ship.hull = Math.max(0, ship.hull - (each - held));
      });
      return ship.hull <= 0;
    });
  }

  private within(lane: BurningLane, { x, z }: Spot, margin: number): boolean {
    const dx = x - this.middle.x;
    const dz = z - this.middle.z;
    const along = dx * Math.sin(lane.bearing) + dz * Math.cos(lane.bearing);
    const across = Math.abs(dx * Math.cos(lane.bearing) - dz * Math.sin(lane.bearing));
    return along > lane.from - margin && along < lane.to + margin && across < GROUND_TUNING.halfWidth + margin;
  }

  /** The lane that a place lies in, burning or about to. */
  public laneAt(at: Spot, margin = 0): BurningLane | undefined {
    // The youngest one leaves the most time to get out
    return this.lanes.filter((lane) => this.within(lane, at, margin)).sort((a, b) => b.age - a.age)[0];
  }

  public isBurning(at: Spot): boolean {
    return this.lanes.some((lane) => lane.age >= GROUND_TUNING.delay && this.within(lane, at, 0));
  }

  /**
   * The bearing nearest to the wanted one at which a ship at this distance from the boss is off the fire.
   * `way` is the way round the boss to go if both are about as far, 1 for growing bearings. `next` is where the
   * coming beam will strike.
   */
  public clearBearing(wanted: number, radius: number, way: number, margin = 4, next?: Spot): number {
    const coming = next && this.laneFor(next, 0);
    const free = (turn: number) => {
      const at = { x: this.middle.x + Math.sin(wanted + turn) * radius, z: this.middle.z + Math.cos(wanted + turn) * radius };
      return !this.laneAt(at, margin) && !(coming && this.within(coming, at, margin));
    };
    if (free(0)) return wanted;
    for (let turn = 0.04; turn < Math.PI; turn += 0.04) {
      if (free(turn * way)) return wrap(wanted + turn * way);
      // Turning back is worth it only for a much shorter way
      if (free(-turn * way * 0.6)) return wrap(wanted - turn * way * 0.6);
    }
    return wanted;
  }
}
