/** A group of ships that flies and fights together. */
import type { ShipEntity } from '../../types';
import { clearOfRock } from './belts';
import { clamp, gap, type Spot, wrap } from './craft';
import { chiefAt, LEAD } from './rally';
import type { WarController } from './WarController';
import { otherSide, Side, ShipKind, WAR } from './warData';

/** Rows of a fleet from front to back. */
const ROW: Record<ShipKind, number> = { flak: 1, frigate: 0, cruiser: 1, battleship: 2, bombard: 3, tender: 4, miner: 5, drone: 0, builder: 5 };

export class Fleet {
  ships: ShipEntity[] = [];
  /** The middle of the fleet, which moves along its way. */
  at: Spot;
  heading: number;
  goal: Spot;
  /** The station that it is after, or one of a camp. */
  prize: ShipEntity | null = null;
  mode: 'wait' | 'march' | 'fight' | 'home' = 'wait';
  /** Where it waits for something to begin. */
  post: Spot | null = null;
  /** Metres in a second that it moves at the moment. */
  drift: Spot = { x: 0, z: 0 };
  /** A hero leads it right now, against this enemy. */
  led: { mark: ShipEntity | null } | null = null;
  private slots = new Map<string, Spot>();
  private lookIn = 0;
  private quiet = 0;
  /** Seconds that it has been in the same fight. */
  private age = 0;

  constructor(private readonly war: WarController, readonly side: Side, readonly duty: 'guard' | 'army' | 'raid' | 'clear', at: Spot) {
    this.at = { ...at };
    this.goal = { ...at };
    this.heading = side === 'tide' ? 0 : Math.PI;
  }

  join(ship: ShipEntity) {
    this.ships.push(ship);
    ship.craft!.order = { do: 'fleet' };
    this.war.fleetOf.set(ship, this);
    this.order();
  }
  leave(ship: ShipEntity) {
    this.ships = this.ships.filter((s) => s !== ship);
  }

  /** The middle of its ships. */
  centre(): Spot {
    if (!this.ships.length) return { ...this.at };
    const sum = this.ships.reduce((a, s) => ({ x: a.x + s.position.x, z: a.z + s.position.z }), { x: 0, z: 0 });
    return { x: sum.x / this.ships.length, z: sum.z / this.ships.length };
  }
  get might() {
    return this.ships.reduce((sum, s) => sum + this.war.mightOf(s), 0);
  }

  go(goal: Spot, prize: ShipEntity | null) {
    this.goal = { x: goal.x, z: goal.z };
    this.prize = prize;
    if (this.mode === 'wait' && gap(this.at, goal) > 12) this.mode = 'march';
  }
  attack(prize: ShipEntity) {
    this.age = 0;
    this.post = null;
    this.go(prize.position, prize);
    this.mode = 'march';
    this.order();
  }
  /** Goes to a spot and stays there until it is told to attack. */
  wait(post: Spot) {
    this.post = post;
    this.go(post, null);
    this.mode = 'march';
  }
  goHome() {
    this.mode = 'home';
    this.post = null;
    this.prize = null;
    this.goal = this.war.commanders[this.side].spot([0, 110]);
  }

  /** Gives everybody a place: small ships in front, big ones in the middle, those that shoot far behind. */
  private order() {
    const rows = new Map<number, ShipEntity[]>();
    this.ships.forEach((s) => {
      const row = ROW[s.craft!.kind as ShipKind];
      rows.set(row, [...(rows.get(row) ?? []), s]);
    });
    let back = 0;
    this.slots.clear();
    [...rows.keys()].sort().forEach((row) => {
      const list = rows.get(row)!;
      const wide = Math.max(...list.map((s) => s.craft!.def.room)) * 2 + 6;
      const across = Math.max(3, Math.min(7, Math.ceil(Math.sqrt(this.ships.length) + 1)));
      for (let i = 0; i < list.length; i += across) {
        const line = list.slice(i, i + across);
        line.forEach((s, n) => this.slots.set(s.id, { x: (n - (line.length - 1) / 2) * wide, z: -back }));
        back += wide;
      }
    });
    this.slots.forEach((slot) => (slot.z += back / 2));
  }

  /** Where a ship belongs at the moment. */
  place(ship: ShipEntity): Spot {
    const slot = this.slots.get(ship.id) ?? { x: 0, z: 0 };
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    return clearOfRock({ x: this.at.x + slot.x * cos + slot.z * sin, z: this.at.z + slot.z * cos - slot.x * sin }, 7);
  }

  update(dt: number) {
    const before = this.ships.length;
    this.ships = this.ships.filter((s) => !s.isDestroyed);
    if (before !== this.ships.length) this.order();
    if (!this.ships.length) {
      if (this.duty === 'guard') this.at = { ...this.goal };
      return;
    }
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.5;
      this.think();
    }
    this.move(dt);
  }

  private think() {
    const { war, side } = this;
    const foe = otherSide(side);
    const chief = chiefAt(war, side, this.centre());
    this.led = chief && { mark: chief.mark };
    if (this.mode === 'home') {
      // Back to its duty once it is home
      return;
    }
    if (this.prize?.isDestroyed) this.prize = null;
    const centre = this.centre();
    const mark = this.led?.mark;
    if (mark && gap(mark.position, centre) < LEAD.focus) {
      // Right at whatever its leader picked
      this.mode = 'fight';
      this.quiet = 0;
      this.goal = { x: mark.position.x, z: mark.position.z };
      return;
    }
    const wild = this.prize?.mob ? 'all' : 'roused';
    const armed = war.foesNear(side, centre, 100, wild).filter((s) => war.mightOf(s) > 0);
    const against = war.danger(side, centre, 125, wild);
    const mine = war.might(side, centre, 125);
    if (armed.length) {
      this.mode = 'fight';
      this.quiet = 0;
      this.age += 0.5;
      // Holds its ground, or closes in on them
      const near = armed.reduce((a, s) => ({ x: a.x + s.position.x / armed.length, z: a.z + s.position.z / armed.length }), { x: 0, z: 0 });
      this.goal = this.prize && gap(this.prize.position, centre) < 120 ? { x: this.prize.position.x, z: this.prize.position.z } : this.post ? { ...this.post } : near;
      if (this.led) {
        // Nobody turns back while a hero leads them
        this.age = Math.min(this.age, 2);
        return;
      }
      // Nobody gives up the Colossus as easily as another fight
      const bold = this.prize && this.prize === war.camps.colossus ? 0.6 : 1;
      if (this.duty !== 'guard' && mine < bold * (war.time > WAR.last * 60 ? 0.1 : war.time > WAR.weary * 60 ? 0.35 : 0.55) * against && this.age > 2) this.retreat();
      return;
    }
    if ((this.quiet += 0.5) < 2.5) return;
    this.age = 0;
    if (this.post) this.goal = { ...this.post };
    if (this.duty === 'guard' || this.post) {
      this.mode = gap(this.at, this.goal) > 12 ? 'march' : 'wait';
      return;
    }
    if (this.prize) {
      this.goal = { x: this.prize.position.x, z: this.prize.position.z };
      this.mode = gap(centre, this.goal) < 90 ? 'fight' : 'march';
      return;
    }
    // What it came for is gone: another one close by, or home
    const next = this.duty === 'army' ? war.commanders[side].target(this.might, centre) : this.duty === 'clear' ? war.commanders[side].clearing?.mobs[0] : null;
    const wounded = this.ships.reduce((sum, s) => sum + s.hull / s.maxHull, 0) / this.ships.length;
    // The light of the Colossus does not last, so the fleet goes right on with it
    const reach = war.camps.shining(side) ? 750 : 300;
    if (next?.mob) this.attack(next);
    else if (next && gap(next.position, centre) < reach && wounded > 0.55 && this.might > 0.8 * war.fleetMight(foe)) {
      if (this.duty === 'army') war.tell(side, `We go on to the ${war.goalName(next)}.`, true);
      this.attack(next);
    }
    else this.retreat();
  }

  private retreat() {
    if (this.duty === 'army') this.war.tell(this.side, 'All ships, fall back to the base.');
    this.goHome();
  }

  private move(dt: number) {
    const far = gap(this.at, this.goal);
    const slowest = Math.min(...this.ships.map((s) => s.craft!.def.speed));
    const lag = this.ships.reduce((sum, s) => sum + gap(s.position, this.place(s)), 0) / this.ships.length;
    const fighting = this.mode === 'fight';
    const stop = fighting ? 42 : this.prize ? this.prize.craft!.def.room + 30 : 3;
    this.drift = { x: 0, z: 0 };
    if (far <= stop) return;
    const way = this.war.wayPast(this.at, this.goal, 20);
    const off = wrap(way - this.heading);
    this.heading = wrap(this.heading + clamp(off, -0.5 * dt, 0.5 * dt));
    // Waits for those that fall behind
    const pace = slowest * (this.mode === 'home' ? 1.1 : fighting ? (this.led ? 0.85 : 0.45) : 0.9) * clamp(1.6 - lag / 28, 0.05, 1);
    this.drift = { x: Math.sin(way) * pace, z: Math.cos(way) * pace };
    this.at.x += this.drift.x * dt;
    this.at.z += this.drift.z * dt;
  }
}
