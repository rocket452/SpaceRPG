/**
 * The end of a war. A command station cannot fall in a few seconds: it only loses so much hull at a time, a fleet that comes
 * for it is seen from far away, and once in a war it makes a last stand. That leaves time to fly home, or to bring down theirs first.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { SIDES } from '../shieldRecharge';
import { gap } from './craft';
import type { Fleet } from './Fleet';
import type { WarController } from './WarController';
import { FLEETS, HOME, otherSide, type Side, SIDES_OF_WAR, WAR } from './warData';

export const SIEGE = {
  /** Share of its hull that a command station can lose in a second, and how much more for every minute after WAR.weary. */
  most: 0.022, faster: 0.12,
  /** More damage to it for every minute after WAR.weary. */
  weaker: 0.5,
  /** Metres from which a fleet that comes for it is noticed. */
  seen: 380, least: 4,
  /** The last stand: from this share of the hull on, for so many seconds, with half of the losses and stronger ships around it. */
  stand: { at: 0.45, time: 20, share: 0.5, lead: 0.2, reach: 170 },
};

interface State { room: number; until: number; stood: boolean }

export class Siege {
  private readonly state: Record<Side, State> = { tide: { room: 0, until: 0, stood: false }, cinder: { room: 0, until: 0, stood: false } };
  private readonly warned = new WeakSet<Fleet>();
  private lookIn = 0;
  private weak = false;

  constructor(private readonly war: WarController) {}

  /** How much more damage command stations take by now. */
  get weakness(): number {
    return 1 + Math.max(0, this.war.time / 60 - WAR.weary) * SIEGE.weaker;
  }
  /** Seconds that the last stand of a side still goes on. */
  stands(side: Side): number {
    return Math.max(0, this.state[side].until - this.war.time);
  }

  /** What a hit really takes off the hull. */
  hold(station: ShipEntity, hull: number): number {
    const state = this.state[this.war.sideOf(station)];
    const taken = Math.min(hull, state.room);
    state.room -= taken;
    return taken;
  }

  /** It was hit. */
  struck(station: ShipEntity) {
    const side = this.war.sideOf(station);
    if (station.hull > 0 && !this.state[side].stood && station.hull < station.maxHull * SIEGE.stand.at) this.begin(side, station);
  }

  private begin(side: Side, station: ShipEntity) {
    const { war } = this;
    const { time } = SIEGE.stand;
    Object.assign(this.state[side], { stood: true, until: war.time + time });
    SIDES.forEach((k) => (station.shields[k].current = station.shields[k].max));
    war.flash({ kind: 'mend', position: { ...station.position }, color: FLEETS[side].color });
    // Nobody misses it: a captain whose ship was lost is back at once
    war.heroes.forEach((h) => h.side === side && h.ship.isDestroyed && (h.gone = 999));
    const chief = war.commanders[side];
    const theirs = war.command[otherSide(side)];
    const { army } = chief;
    const race = !!army && !!theirs && army.prize === theirs && theirs.hull / theirs.maxHull < 0.55;
    if (army && !race && army.mode !== 'home' && gap(army.at, HOME[side]) > 200) army.goHome();
    war.tell(side, race ? 'Our station is falling, but theirs falls first. All guns on it!' : 'This is our last stand. All ships back to the station!', true);
    if (side === war.player.side) war.show('Last stand', 'Fly home with K, or bring down their station first', '#ffb27a', 8);
    else war.show('Their last stand', `Full shields for ${time} seconds, and the ships around their station fight harder`, '#ffd27a', 7);
    soundManager.playHorn();
    war.revision++;
  }

  /** What ships around the station do better meanwhile. */
  leadFor(ship: ShipEntity): number {
    const side = this.war.sideOf(ship);
    return this.stands(side) > 0 && gap(ship.position, HOME[side]) < SIEGE.stand.reach ? SIEGE.stand.lead : 0;
  }

  update(dt: number) {
    const { war } = this;
    const past = Math.max(0, war.time / 60 - WAR.weary);
    SIDES_OF_WAR.forEach((side) => {
      const station = war.command[side];
      if (!station) return;
      const pace = station.maxHull * SIEGE.most * (1 + SIEGE.faster * past) * (this.stands(side) > 0 ? SIEGE.stand.share : 1);
      const state = this.state[side];
      state.room = Math.min(pace, state.room + pace * dt);
    });
    this.lookIn -= dt;
    if (this.lookIn > 0) return;
    this.lookIn = 0.5;
    if (past > 0 && !this.weak) {
      this.weak = true;
      war.announce('The command stations grow weak', 'They no longer recharge, and every minute they take more damage', '#ffd27a');
      war.tell('tide', 'Both command stations are wearing thin. A strong attack can end this war now.', true);
    }
    this.watch();
  }

  /** The enemy fleet comes for the station of the player. */
  private watch() {
    const { war } = this;
    const { side } = war.player;
    const { army } = war.commanders[otherSide(side)];
    if (!army || army.ships.length < SIEGE.least || army.mode === 'home' || this.warned.has(army) || gap(army.goal, HOME[side]) > 130) return;
    const far = gap(army.centre(), HOME[side]);
    if (far > SIEGE.seen) return;
    this.warned.add(army);
    const seconds = Math.max(5, Math.round((far - 90) / (Math.min(...army.ships.map((s) => s.craft!.def.speed)) * 0.9) / 5) * 5);
    war.show('Their fleet comes for your base', `${army.ships.length} ships, there in about ${seconds} seconds. K flies you home`, '#ff9d86', 7);
    war.tell(side, `${army.ships.length} of their ships are coming for our station. Come home, Captain, or hit theirs.`, true);
    soundManager.playHorn();
    war.revision++;
  }
}
