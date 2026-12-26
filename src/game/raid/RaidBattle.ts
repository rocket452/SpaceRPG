/**
 * What all raids have in common: the crew with its ships, abilities and shields, shots, beams, chat and the script of attacks.
 * A raid of its own adds the boss, the map and what the attacks do, see hollowSun/ and singingStorm/.
 *
 * It flies, shoots and scores by itself. The combat engine only shows what happens: beams, shots, sparks and blasts.
 */
import { EARLY, FIRE_HINT } from '../gunnery';
import { BALANCED, Flight, flightOf, turnShare } from '../flight';
import { chooseSide, shiftShields } from '../shieldRecharge';
import { soundManager } from '../../audio/soundManager';
import type { BeamEffect, Projectile, ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { BEARING, CREW, DASH, Difficulty, LEVELS, PowerDef, RaidShip, Role, RULES, Side, SIDES, SHIPS, SKILL, Verse } from './crewData';
import { Mind, newMind } from './crewFlight';
import { buildCrewShip } from './raidShips';
import { bearing, clamp, gap, polar, roll, sideToward, Spot, wrap } from './space';
import type { RaidStage } from './view/RaidStage';

export const perSide = <V,>(make: (side: Side) => V) => Object.fromEntries(SIDES.map((side) => [side, make(side)])) as Record<Side, V>;

export interface Crew {
  ship: ShipEntity;
  kit: RaidShip;
  color: string;
  human: boolean;
  mind: Mind;
  /** Where it wants to go, as a share of its speed. */
  move: Spot;
  /** Turning, from -1 to 1. */
  spin: number;
  velocity: Spot;
  /** What the engines push for. The velocity follows it. */
  thrust: Spot;
  flight: Flight;
  yawRate: number;
  dash: { x: number; z: number; left: number };
  /** Seconds in which nothing can hit it. */
  safe: number;
  /** Seconds until dash and the four abilities are ready. */
  wait: number[];
  charge: number;
  /** Who the healer looks after. Empty: whoever needs it most. */
  friend: string | null;
  brace: { left: number; age: number } | null;
  overdrive: number;
  blessed: number;
  scorch: Record<Side, { stacks: number; left: number }>;
  unhurt: Record<Side, number>;
  /** Shield strength that is being moved to one side. */
  /** Seconds until its guns are ready. */
  gunIn: number;
  /** Seconds that its guns have been ready with somebody in reach. */
  sighted: number;
  /** A healer's beam that is on, and how much it did so far. */
  beam: { friend: Crew; left: number; healed: number } | null;
  /** Seconds that the beam has been ready with somebody who needs it. */
  needed: number;
  /** Seconds since it was lost, or null while it flies. */
  down: number | null;
  tally: { dealt: number; healed: number; taken: number; lost: number; perfect: number; breaks: number; avoidable: number };
}

/** An attack of the boss that has been announced or is happening. */
export interface Cast<P extends string = string> {
  id: number;
  power: P;
  total: number;
  age: number;
  /** The warning is over and it is happening. */
  acting: boolean;
  done: boolean;
  /** Ships that it is meant for. */
  marks: Crew[];
  hits: number;
}

/** A small enemy. They are used again and again, so that their models are ready from the start. */
export interface Minion { ship: ShipEntity; flying: boolean; slow: number; lured: Crew | null; age: number }
export interface Upcoming<P> { id: string; in: number; powers: { power: P; silent: boolean }[] }
export interface Shot { model: Projectile; crew: Crew | null; target: ShipEntity; kind: 'gun' | 'breaker' | 'bolt'; damage: number }

export type FloatKind = 'hit' | 'crit' | 'hurt' | 'heal' | 'note';
export interface FloatText { x: number; y: number; z: number; text: string; kind: FloatKind; color?: string }
export interface ChatLine { id: number; who?: string; color: string; text: string; at: number }
export interface Banner { id: number; title: string; detail: string; color: string; until: number }

/** The one thing that the player should do now. Shown in the middle of the screen. */
export interface Advice {
  text: string;
  color: string;
  /** Seconds that are left for it. */
  left?: number;
  /** Something bad happens otherwise. */
  urgent?: boolean;
}

/** `special` is the part between two phases, in which the boss cannot be hurt. */
export type Stage = 'staging' | 'countdown' | 'fight' | 'special' | 'won' | 'lost';

export abstract class RaidBattle<P extends string = string, K extends Cast<P> = Cast<P>> {
  readonly crew: Crew[] = [];
  readonly player: Crew;
  /** Sides of the boss. A broken one lets damage through until it is mended. */
  readonly faces = perSide(() => ({ broken: false, left: 0 }));
  casts: K[] = [];
  stage: Stage = 'staging';
  phase = 0;
  time = 0;
  /** Seconds since the first shot. */
  elapsed = 0;
  countdown = 0;
  stagger = 0;
  /** Seconds in the stage that is running. */
  since = 0;
  edge: number;
  cores: number;
  wall: { owner: Crew; x: number; z: number; angle: number; radius: number; left: number } | null = null;
  dome: { owner: Crew; x: number; z: number; left: number } | null = null;
  /** The side that the player wants broken next. */
  called: Side | null = null;
  readonly floats: FloatText[] = [];
  readonly chat: ChatLine[] = [];
  banner: Banner | null = null;
  lesson: { power: P; until: number } | null = null;
  /** Stands still while a menu is open. */
  paused = false;
  /** What the player asks the ship to do: fly as seen from the camera, turn with the keys, or point the nose at a bearing. */
  readonly helm = { ahead: 0, side: 0, turn: 0, face: null as number | null };
  /** Which way the camera looks. */
  viewYaw = 0;
  /** How it is drawn, while it is on screen. */
  view: RaidStage | null = null;
  /** Lets the computer fly the player's ship too, for simulations. */
  autopilot = false;

  protected engine!: SpaceCombatEngine;
  protected readonly level;
  protected readonly beams = new Map<string, { beam: BeamEffect; from: () => Spot; to: () => Spot }>();
  protected shots: Shot[] = [];
  protected clock = 0;
  protected step = 0;
  protected laps = 0;
  protected serial = 0;
  protected lured: { crew: Crew; left: number } | null = null;
  private readonly seen = new Set<P>();
  private readonly dealt = new Map<Crew, number>();
  private tallyIn = 0;
  private spokeAt = -9;
  private flashed = -9;

  // ---------------------------------------------------------------- What each raid adds

  /** Its `position` and `rotation.y` count for everything that aims at it. */
  abstract readonly boss: ShipEntity;
  abstract readonly minions: Minion[];
  abstract readonly powers: Record<P, PowerDef>;
  protected abstract readonly script: Verse<P>[];
  /** Moves the map and the boss, in every stage. */
  protected abstract moveWorld(dt: number): void;
  /** Attacks and everything else that only happens in the fight. */
  protected abstract runFight(dt: number): void;
  /** The fight starts. */
  protected abstract open(): void;
  /** Flies a ship of the computer. */
  protected abstract think(c: Crew, dt: number): void;
  /** Pushes a ship out of what it cannot fly through. */
  protected abstract keepClear(c: Crew): void;
  /** Where a lost ship comes back. */
  protected abstract returnSpot(near: Crew | undefined): Spot;
  /** Distance to the boss as if it were round, with a radius of 21. */
  abstract bossDistance(at: Spot): number;
  /** The side of the boss that something from this spot hits. */
  abstract bossSide(at: Spot): Side;
  /** Where something coming from a spot strikes the boss. */
  protected abstract hullPoint(from: Spot): { x: number; y: number; z: number };
  /** A beam from here along this bearing strikes the boss. */
  abstract linedUp(from: Spot, nose: number): boolean;
  protected abstract hurtBoss(c: Crew, amount: number, from: Spot, faceBonus?: number, big?: boolean): void;
  protected abstract begin(power: P): void;
  /** The side to break next. */
  abstract get mark(): Side | null;
  /** Its shots can reach the boss right now. */
  abstract get exposed(): boolean;
  protected abstract minionColor: string;
  /** Speed of the script. */
  protected pace() {
    return 1;
  }
  /** An attack that will not happen, because the side that powers it will still be broken by then. */
  protected silent(_power: P, _wait: number) {
    return false;
  }
  /** Damage and healing of a ship are multiplied by this. */
  protected boost(_c: Crew) {
    return 1;
  }
  /** A place in which shields and abilities recover faster. */
  protected restful(_c: Crew) {
    return false;
  }

  protected constructor(readonly role: Role, readonly difficulty: Difficulty, readonly arena: number, playerName: string) {
    this.level = LEVELS[difficulty];
    this.cores = RULES.cores[difficulty];
    this.edge = arena;
    const roles: Role[] = ['tank', 'healer', 'dps', 'dps', 'dps'];
    const mine = roles.indexOf(role);
    const spare = { tank: 0, healer: 0, dps: 0 };
    roles.forEach((r, i) => {
      const human = i === mine;
      const { name, color } = CREW[r][human ? 0 : spare[r]++];
      this.crew.push(this.enlist(human ? 'player_ship' : `crew_${i}`, human ? playerName : name, human ? '#ffffff' : color, SHIPS[r], human));
    });
    this.player = this.crew[mine];
    this.crew.forEach((c, i) => this.place(c, polar(Math.PI + (i - 2) * 0.13, 98), 0));
  }

  createEngine(): SpaceCombatEngine {
    const others = this.crew.filter((c) => !c.human).map((c) => c.ship);
    const engine = new SpaceCombatEngine(this.player.ship, [...others, this.boss, ...this.minions.map((m) => m.ship)]);
    engine.asteroids = [];
    engine.raid = this;
    this.engine = engine;
    return engine;
  }

  // ---------------------------------------------------------------- Ships

  protected enlist(id: string, name: string, color: string, kit: RaidShip, human: boolean): Crew {
    const ship = buildCrewShip(id, name, kit, human);
    return {
      ship, flight: flightOf(ship.shipClass), thrust: { x: 0, z: 0 }, kit, color, human, mind: newMind(), move: { x: 0, z: 0 }, spin: 0, velocity: { x: 0, z: 0 }, yawRate: 0,
      dash: { x: 0, z: 0, left: 0 }, safe: 0, wait: [0, ...kit.abilities.map(() => 0)], charge: 0, friend: null, brace: null, overdrive: 0, blessed: 0,
      scorch: perSide(() => ({ stacks: 0, left: 0 })), unhurt: perSide(() => 9), gunIn: roll(0, 1), sighted: 0, beam: null, needed: 0, down: null,
      tally: { dealt: 0, healed: 0, taken: 0, lost: 0, perfect: 0, breaks: 0, avoidable: 0 },
    };
  }

  protected place(c: Crew, at: Spot, heading: number) {
    Object.assign(c.ship.position, { x: at.x, y: 0, z: at.z });
    c.ship.rotation.y = heading;
    c.velocity = { x: 0, z: 0 };
    c.thrust = { x: 0, z: 0 };
  }

  // ---------------------------------------------------------------- Questions about the battle

  get fighting() {
    return this.stage === 'fight' || this.stage === 'special';
  }

  alive = () => this.crew.filter((c) => c.down === null);
  /** The ship that the boss turns to. */
  get focus(): Crew | null {
    if (this.lured && this.lured.crew.down === null) return this.lured.crew;
    const up = this.alive();
    return up.find((c) => c.kit.role === 'tank') ?? up.sort((a, b) => b.tally.dealt - a.tally.dealt)[0] ?? null;
  }

  faceBearing(side: Side) {
    return this.boss.rotation.y + BEARING[side];
  }

  /** Attacks still to come, soonest first. One whose face is broken by then will not happen. */
  upcoming(count: number): Upcoming<P>[] {
    if (this.stage !== 'fight') return [];
    const { loop, events } = this.script[this.phase];
    const list: Upcoming<P>[] = [];
    for (let i = this.step, lap = this.laps; list.length < count; i++) {
      if (i >= events.length) {
        i = 0;
        lap++;
      }
      const wait = (events[i].at + lap * loop - this.clock) / this.pace() + this.stagger;
      list.push({
        id: `${this.phase}:${lap}:${i}`, in: Math.max(0, wait),
        powers: events[i].powers.map((power) => {
          return { power, silent: this.silent(power, wait) };
        }),
      });
    }
    return list;
  }

  // ---------------------------------------------------------------- What the player can do

  call(side: Side) {
    this.called = this.called === side ? null : side;
    soundManager.playPickup();
  }

  callNext() {
    const up = SIDES.filter((side) => !this.faces[side].broken);
    if (!up.length) return;
    this.called = up[(up.indexOf(this.mark ?? up[0]) + 1) % up.length];
    soundManager.playPickup();
  }

  start() {
    if (this.stage !== 'staging') return;
    this.stage = 'countdown';
    this.countdown = 3;
    this.since = 0;
  }

  choose(id: string | null) {
    const { player } = this;
    const minion = this.minions.some((m) => m.flying && m.ship.id === id);
    if (player.kit.role === 'healer' && !minion) player.friend = this.crew.some((c) => c.ship.id === id) ? id : null;
    if (player.kit.role !== 'healer' || minion || id === this.boss.id) player.ship.targetId = minion ? id : null;
  }

  /** The small enemies that the player's guns could reach, the nearest first. */
  private preyOf({ ship }: Crew): string[] {
    const far = (m: Minion) => gap(m.ship.position, ship.position);
    return this.minions.filter((m) => m.flying && far(m) < SKILL.gunReach).sort((a, b) => far(a) - far(b)).map((m) => m.ship.id);
  }

  /** The small enemies that Tab went past since the boss was the target. */
  private readonly passed = new Set<string>();
  /** Tab: the next crew member for a healer. For the others the next small enemy, and after the last one the boss again. */
  cycle(back = false) {
    const { player } = this;
    if (player.kit.role !== 'healer') {
      if (!player.ship.targetId || back) this.passed.clear();
      else this.passed.add(player.ship.targetId);
      return this.choose((!back && this.preyOf(player).find((id) => !this.passed.has(id))) || null);
    }
    const list = this.crew.map((c) => c.ship.id);
    const now = list.indexOf(player.friend ?? '');
    this.choose(list[(now + (back ? -1 : 1) + list.length) % list.length]);
  }

  /** A key or button of the player. Pressed a moment too early, it still counts as soon as the ability is ready. */
  press(slot: number) {
    if (this.stage === 'staging' && slot > 0) return;
    if (!this.use(this.player, slot)) this.waiting = { slot, left: 0.4 };
    else this.waiting = null;
  }

  /** Arrow keys: this side of the player's ship takes strength from the others for a while. */
  rechargeSide(side: Side) {
    const { player } = this;
    if (player.down !== null || this.stage === 'won' || this.stage === 'lost') return;
    if (chooseSide(player.ship, side)) soundManager.playPowerPreset();
    else soundManager.playAlertBeep();
  }

  /**
   * Space: the guns of the player's ship. Like in every other map nothing fires without a press,
   * and a press a moment too early counts as soon as the guns are ready. The rest of the crew fires by itself.
   */
  fire() {
    if (this.player.down === null && this.fighting && !this.fireGuns(this.player) && this.player.gunIn < EARLY) this.earlyShot = this.player.gunIn + EARLY;
  }

  private earlyShot = 0;
  /** How often the player used the guns and the beam. */
  private presses = { guns: 0, beam: 0 };
  /** Something is ready and useful, but the player does not seem to know the key yet. */
  get keyHint(): string | null {
    const { player, presses } = this;
    if (presses.beam < 3 && player.needed > 1.2) return `${this.nameOf(this.patient(player)!)} need${this.patient(player) === player ? '' : 's'} healing, press R`;
    return presses.guns < 3 && player.sighted > 1.2 ? FIRE_HINT : null;
  }

  nameOf = (c: Crew) => (c === this.player ? 'You' : c.ship.name.split(' ')[0]);

  private fireGuns(c: Crew): boolean {
    const target = c.gunIn <= 0 ? this.gunTarget(c) : null;
    if (!target) return false;
    c.gunIn = c.kit.guns.every;
    c.sighted = 0;
    if (c === this.player) {
      this.earlyShot = 0;
      this.presses.guns++;
    }
    this.shoot(c, target, 'gun', c.kit.guns.damage, 135, c.kit.guns.color);
    return true;
  }

  private waiting: { slot: number; left: number } | null = null;
  protected useWaiting(dt: number) {
    if (!this.waiting) return;
    if (this.use(this.player, this.waiting.slot) || (this.waiting.left -= dt) <= 0) this.waiting = null;
  }

  /** Dash (0) or one of the four abilities. */
  use(c: Crew, slot: number): boolean {
    if (c.down !== null || !(c.wait[slot] <= 0) || this.stage === 'won' || this.stage === 'lost') return false;
    const used = slot === 0 ? this.dash(c) : { tank: this.tankSkill, healer: this.healerSkill, dps: this.dpsSkill }[c.kit.role].call(this, c, slot);
    if (used) c.wait[slot] = Math.max(c.wait[slot], (slot === 0 ? DASH : c.kit.abilities[slot - 1]).cooldown);
    return used;
  }

  protected dash(c: Crew): boolean {
    const length = Math.hypot(c.move.x, c.move.z);
    const { y } = c.ship.rotation;
    const way = length > 0.1 ? { x: c.move.x / length, z: c.move.z / length } : { x: Math.sin(y), z: Math.cos(y) };
    c.dash = { ...way, left: SKILL.dash.time };
    c.safe = Math.max(c.safe, SKILL.dash.safe);
    this.engine.emitEffect({ kind: 'burst', shipId: c.ship.id });
    if (c.human) soundManager.playPowerPreset();
    return true;
  }

  protected tankSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
    const side = sideToward(ship, this.boss.position);
    if (slot === 1) {
      c.brace = { left: SKILL.brace.time, age: 0 };
      if (c.human) soundManager.playPowerPreset();
      return true;
    }
    if (slot === 2) {
      const arc = ship.shields[side];
      const need = arc.max - arc.current;
      let left = need * SKILL.reroute.drawn;
      SIDES.filter((s) => s !== side).sort((a, b) => ship.shields[b].current - ship.shields[a].current).forEach((s) => {
        const taken = Math.min(left, ship.shields[s].current * 0.6);
        ship.shields[s].current -= taken;
        left -= taken;
      });
      arc.current = arc.max;
      c.scorch[side] = { stacks: 0, left: 0 };
      c.tally.healed += need;
      this.engine.emitEffect({ kind: 'mend', position: { ...ship.position }, color: '#ffd27a' });
      if (c.human) {
        soundManager.playAbilityUse();
        this.float(ship.position, `+${Math.round(need)}`, 'heal');
      }
      return true;
    }
    if (slot === 3) {
      this.lured = { crew: c, left: SKILL.challenge.time };
      this.minions.forEach((m) => {
        if (m.flying && gap(m.ship.position, ship.position) < SKILL.challenge.reach) m.lured = c;
      });
      this.engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: '#ffb02e' });
      if (c.human) soundManager.playAlertBeep();
      return true;
    }
    const { x, z } = this.boss.position;
    this.wall = { owner: c, x, z, angle: bearing({ x, z }, ship.position), radius: Math.max(20, gap(ship.position, { x, z }) - SKILL.rampart.ahead), left: SKILL.rampart.time };
    soundManager.playAbilityUse();
    return true;
  }

  protected healerSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
    if (slot === SKILL.tether.slot) return this.startBeam(c);
    if (slot === 1) {
      const friend = this.patient(c);
      if (!friend || gap(friend.ship.position, ship.position) > SKILL.tether.reach) return false;
      const burnt = SIDES.filter((s) => friend.scorch[s].stacks > 0).sort((a, b) => this.share(friend, a) - this.share(friend, b))[0];
      const side = burnt && this.share(friend, burnt) < 0.8 ? burnt : this.weakest(friend);
      friend.scorch[side] = { stacks: 0, left: 0 };
      this.heal(c, friend, SKILL.mend.shield, side);
      this.heal(c, friend, SKILL.mend.hull, 'hull');
      this.shine(ship.position, friend.ship.position, '#5ef0c0', 'shield', 0.5, 1.4);
      this.engine.emitEffect({ kind: 'mend', position: { ...friend.ship.position }, color: '#5ef0c0' });
      if (c.human) soundManager.playAbilityUse();
      return true;
    }
    if (slot === 2) {
      this.alive().filter((f) => gap(f.ship.position, ship.position) < SKILL.tide.reach).forEach((f) => {
        SIDES.forEach((side) => this.heal(c, f, SKILL.tide.shield, side));
        this.heal(c, f, SKILL.tide.hull, 'hull');
      });
      this.engine.emitEffect({ kind: 'healWave', position: { ...ship.position }, radius: SKILL.tide.reach });
      soundManager.playAbilityUse();
      return true;
    }
    if (slot === 3) {
      this.dome = { owner: c, x: ship.position.x, z: ship.position.z, left: SKILL.sanctuary.time };
      soundManager.playAbilityUse();
      return true;
    }
    const lost = this.crew.filter((f) => f.down !== null).sort((a, b) => +(b.ship.id === c.friend) - +(a.ship.id === c.friend))[0];
    if (lost) {
      this.revive(lost, { x: ship.position.x + 7, z: ship.position.z + 4 });
      c.tally.healed += lost.ship.hull;
      this.tell(c, `Back in the fight, ${lost.human ? 'you' : lost.ship.name.split(' ')[0]}`);
    } else {
      const friend = this.crew.find((f) => f.ship.id === c.friend && f.down === null && f !== c) ?? this.alive().filter((f) => f.kit.role === 'dps').sort((a, b) => b.tally.dealt - a.tally.dealt)[0];
      if (!friend) return false;
      friend.blessed = SKILL.rekindle.time;
      this.shine(ship.position, friend.ship.position, '#ffd76a', 'shield', 0.7, 1.6);
      this.engine.emitEffect({ kind: 'levelUp', shipId: friend.ship.id });
    }
    soundManager.playLevelUp();
    return true;
  }

  protected dpsSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
    if (slot === 1) return this.spear(c);
    if (slot === 2) {
      const minion = this.minions.find((m) => m.flying && m.ship.id === ship.targetId);
      this.shoot(c, minion?.ship ?? this.boss, 'breaker', SKILL.breaker.damage, SKILL.breaker.speed, '#ff9f3d');
      if (c.human) soundManager.playTorpedoLaunch();
      return true;
    }
    if (slot === 3) {
      const near = this.minions.filter((m) => m.flying && gap(m.ship.position, ship.position) < SKILL.storm.reach);
      let from: Spot = ship.position;
      near.sort((a, b) => gap(a.ship.position, ship.position) - gap(b.ship.position, ship.position)).forEach((m) => {
        this.shine(from, m.ship.position, '#9fd8ff', 'siphon', 0.45, 1.3);
        from = { ...m.ship.position };
        m.slow = SKILL.storm.slow;
        this.hurtMinion(c, m, SKILL.storm.damage);
      });
      if (!near.length) {
        if (!this.exposed || this.bossDistance(ship.position) > SKILL.storm.reach + 20) return false;
        this.shine(ship.position, this.hullPoint(ship.position), '#9fd8ff', 'siphon', 0.45, 1.3);
        this.hurtBoss(c, SKILL.storm.damage * 0.7, ship.position);
      }
      if (c.human) soundManager.playPhaserBeam();
      return true;
    }
    c.overdrive = SKILL.overdrive.time;
    this.engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: '#7fe9ff' });
    if (c.human) soundManager.playPowerPreset();
    return true;
  }

  /** One beam along the nose. It strikes what is there, or nothing. */
  protected spear(c: Crew): boolean {
    if (c.charge < SKILL.spear.least) return false;
    const { ship } = c;
    const damage = c.charge * SKILL.spear.perCharge;
    c.charge = 0;
    const nose = ship.rotation.y;
    const lined = (at: Spot, radius: number) => {
      const distance = gap(at, ship.position);
      return distance < SKILL.spear.reach && Math.abs(wrap(bearing(ship.position, at) - nose)) < SKILL.spear.half + Math.atan2(radius, distance) * 0.6;
    };
    const hits = this.exposed && this.linedUp(ship.position, nose);
    const end = hits ? this.hullPoint(ship.position) : { x: ship.position.x + Math.sin(nose) * SKILL.spear.reach, z: ship.position.z + Math.cos(nose) * SKILL.spear.reach };
    const from = { x: ship.position.x + Math.sin(nose) * 4, z: ship.position.z + Math.cos(nose) * 4 };
    this.shine(from, end, '#8ff0ff', 'phaser', 0.5, 1 + damage / 500);
    soundManager.playPhaserBeam();
    this.minions.forEach((m) => m.flying && lined(m.ship.position, 4) && this.hurtMinion(c, m, damage));
    if (hits) this.hurtBoss(c, damage, ship.position, 1, true);
    else if (c.human) this.float(ship.position, 'Missed', 'note', '#b9c6d6');
    return true;
  }

  // ---------------------------------------------------------------- Every frame

  update(delta: number, engine: SpaceCombatEngine) {
    const dt = Math.min(delta, 0.1);
    this.engine = engine;
    this.time += dt;
    this.since += dt;
    this.watchStage(dt);
    this.moveWorld(dt);
    this.crew.forEach((c) => this.fly(c, dt));
    this.makeRoom(dt);
    this.crew.forEach((c) => this.tick(c, dt));
    if (this.fighting) {
      this.elapsed += dt;
      this.runFight(dt);
    }
    this.runShots(dt);
    this.runBeams();
    this.showDamage(dt);
    if (this.wall && ((this.wall.left -= dt) <= 0 || this.wall.owner.down !== null)) this.wall = null;
    if (this.dome && (this.dome.left -= dt) <= 0) this.dome = null;
    if (this.lured && (this.lured.left -= dt) <= 0) this.lured = null;
    if (this.banner && this.time > this.banner.until) this.banner = null;
    if (this.lesson && this.time > this.lesson.until) this.lesson = null;
  }

  /** Starts the attacks of the phase when their time has come. */
  protected runScript(dt: number) {
    this.clock += dt * this.pace();
    const { loop, events } = this.script[this.phase];
    if (this.clock < events[this.step].at + this.laps * loop) return;
    events[this.step].powers.forEach((power) => this.begin(power));
    this.step++;
    if (this.step >= events.length) {
      this.step = 0;
      this.laps++;
    }
  }

  protected restartScript() {
    this.clock = 0;
    this.step = 0;
    this.laps = 0;
  }

  /** Explains an attack the first time that it comes. */
  protected teach(power: P) {
    if (this.seen.has(power)) return;
    this.seen.add(power);
    this.lesson = { power, until: this.time + this.powers[power].time + 5 };
  }

  protected watchStage(dt: number) {
    if (this.stage === 'staging') {
      if (gap(this.player.ship.position, { x: 0, z: 0 }) < 70) this.start();
    } else if (this.stage === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) < before && this.countdown > 0) soundManager.playAlertBeep();
      if (this.countdown > 0) return;
      this.enter('fight');
      this.open();
      soundManager.playHorn();
    } else if (this.fighting && !this.alive().length && !this.crew.some((c) => this.willReturn(c))) {
      this.enter('lost');
      this.casts = [];
      this.engine.beamEffects.length = 0;
      this.beams.clear();
    }
  }

  protected enter(stage: Stage) {
    this.stage = stage;
    this.since = 0;
  }

  // ---------------------------------------------------------------- Flying

  protected fly(c: Crew, dt: number) {
    const { ship, kit } = c;
    if (c.down !== null) return this.waitForReturn(c, dt);
    let turn: number;
    if (c.human && !this.autopilot) {
      const { helm } = this;
      const sin = Math.sin(this.viewYaw);
      const cos = Math.cos(this.viewYaw);
      // `side` counts to the left, that is where +X is
      const x = sin * helm.ahead + cos * helm.side;
      const z = cos * helm.ahead - sin * helm.side;
      const length = Math.max(1, Math.hypot(x, z));
      c.move = { x: x / length, z: z / length };
      turn = helm.turn || (helm.face === null ? 0 : clamp(wrap(helm.face - ship.rotation.y) * 7, -1, 1));
      this.useWaiting(dt);
    } else {
      this.think(c, dt);
      turn = c.spin;
    }

    // Like ShipFlightController, only that the engines push in every direction
    const { flight, velocity, thrust } = c;
    const most = (ship.shipClass.turnRate * Math.PI) / 180;
    const rate = Math.min(most, flight.turn * turnShare(Math.hypot(velocity.x, velocity.z) / (flight.top * BALANCED.top)));
    c.yawRate += clamp(turn * rate - c.yawRate, -flight.turnPush * dt, flight.turnPush * dt);
    ship.rotation.y = wrap(ship.rotation.y + c.yawRate * dt);

    // Slower sideways and backwards than along the nose
    const nose = { x: Math.sin(ship.rotation.y), z: Math.cos(ship.rotation.y) };
    const ahead = Math.max(0, c.move.x * nose.x + c.move.z * nose.z);
    const top = flight.top * (0.78 + 0.22 * ahead) * (c.overdrive > 0 ? SKILL.overdrive.speed : 1);
    const want = { x: c.move.x * top, z: c.move.z * top };
    const change = gap(want, thrust);
    const by = Math.min(1, ((Math.hypot(want.x, want.z) > Math.hypot(thrust.x, thrust.z) ? flight.push : flight.brake) * dt) / (change || 1));
    c.thrust = { x: thrust.x + (want.x - thrust.x) * by, z: thrust.z + (want.z - thrust.z) * by };
    const grip = Math.min(1, flight.grip * dt);
    velocity.x += (c.thrust.x - velocity.x) * grip;
    velocity.z += (c.thrust.z - velocity.z) * grip;
    let { x, z } = c.velocity;
    if (c.dash.left > 0) {
      c.dash.left -= dt;
      x = c.dash.x * SKILL.dash.speed;
      z = c.dash.z * SKILL.dash.speed;
    }
    ship.position.x += x * dt;
    ship.position.z += z * dt;
    ship.speed = Math.max(c.dash.left > 0 ? flight.top * 1.6 : 0, x * nose.x + z * nose.z, Math.hypot(x, z) * 0.45);
    ship.targetSpeed = ship.speed;

    this.keepClear(c);
    const out = gap(ship.position, { x: 0, z: 0 });
    if (out > this.arena) {
      ship.position.x *= this.arena / out;
      ship.position.z *= this.arena / out;
    }
  }

  /** The computer's ships ease apart, so that nobody sits inside another ship. The player is never pushed. */
  protected makeRoom(dt: number) {
    const up = this.alive();
    up.forEach((c, i) => {
      if (c.human && !this.autopilot) return;
      up.forEach((other, j) => {
        if (i === j) return;
        const [a, b] = [c.ship.position, other.ship.position];
        const near = gap(a, b);
        if (near >= 9.5) return;
        const way = near > 0.1 ? bearing(b, a) : i * 1.3;
        const by = (9.5 - near) * Math.min(1, 5 * dt) * (other.human && !this.autopilot ? 1 : 0.5);
        a.x += Math.sin(way) * by;
        a.z += Math.cos(way) * by;
      });
    });
  }

  protected keepOut(c: Crew, middle: Spot, radius: number) {
    const { position } = c.ship;
    const distance = gap(position, middle) || 0.01;
    if (distance >= radius) return;
    position.x = middle.x + ((position.x - middle.x) / distance) * radius;
    position.z = middle.z + ((position.z - middle.z) / distance) * radius;
  }

  protected waitForReturn(c: Crew, dt: number) {
    if (this.stage === 'won' || this.stage === 'lost') return;
    const before = c.down!;
    c.down = before + dt;
    if (before < RULES.comeback && c.down >= RULES.comeback && this.cores > 0) {
      this.cores--;
      const near = this.alive().filter((f) => f.kit.role !== 'tank')[0] ?? this.alive()[0];
      this.revive(c, this.returnSpot(near));
    }
  }

  /** Lost, but the party still has a core to bring it back. */
  willReturn(c: Crew): boolean {
    return c.down !== null && c.down < RULES.comeback && this.cores > 0;
  }

  protected revive(c: Crew, at: Spot) {
    c.down = null;
    c.ship.isDestroyed = false;
    c.ship.hull = c.ship.maxHull * SKILL.rekindle.share;
    SIDES.forEach((side) => {
      c.ship.shields[side].current = c.ship.shields[side].max * SKILL.rekindle.share;
      c.scorch[side] = { stacks: 0, left: 0 };
    });
    c.safe = 3;
    c.brace = null;
    this.place(c, at, bearing(at, this.boss.position));
    this.engine.emitEffect({ kind: 'warpIn', position: { x: at.x, y: 0, z: at.z }, color: '#8fe9ff' });
  }

  // ---------------------------------------------------------------- Crew: guns, healing, timers

  protected tick(c: Crew, dt: number) {
    const { ship } = c;
    const rested = this.restful(c);
    c.wait = c.wait.map((w) => Math.max(0, w - dt * (rested ? 2 : 1)));
    c.safe = Math.max(0, c.safe - dt);
    c.overdrive = Math.max(0, c.overdrive - dt);
    c.blessed = Math.max(0, c.blessed - dt);
    if (c.brace) {
      c.brace.age += dt;
      if ((c.brace.left -= dt) <= 0) c.brace = null;
    }
    SIDES.forEach((side) => {
      const scorch = c.scorch[side];
      if (scorch.stacks && (scorch.left -= dt) <= 0) scorch.stacks = 0;
      c.unhurt[side] += dt;
    });
    this.runTether(c, dt);
    if (c.down === null) shiftShields(ship, dt);
    if (c.down === null) this.rechargeShields(c, dt * (rested || !this.fighting ? 3 : 1));
    if (c.down !== null || this.stage === 'won') return;

    if (this.dome && gap(this.dome, ship.position) < SKILL.sanctuary.radius) {
      SIDES.forEach((side) => this.heal(this.dome!.owner, c, SKILL.sanctuary.perSecond * dt, side));
    }
    if (!this.fighting) return;
    c.gunIn = Math.max(0, c.gunIn - dt * (c.overdrive > 0 ? 2 : 1));
    c.sighted = c.gunIn <= 0 && this.gunTarget(c) ? c.sighted + dt : 0;
    const byHand = c.human && !this.autopilot;
    if (c.kit.role === 'healer') {
      c.needed = c.wait[SKILL.tether.slot] <= 0 && this.needsBeam(c) ? c.needed + dt : 0;
      if (!byHand && c.needed > c.mind.trigger) this.use(c, SKILL.tether.slot);
    }
    if (byHand ? this.earlyShot > 0 : c.sighted > c.mind.trigger) this.fireGuns(c);
    if (byHand) this.earlyShot = Math.max(0, this.earlyShot - dt);
  }

  /**
   * What the guns of a ship fire at, if it is in reach. For a player that is the small enemy that was picked, or the boss if none is,
   * and never anything else. The rest of the crew goes for the small one that is closest to the boss.
   */
  gunTarget(c: Crew): ShipEntity | null {
    const { position, targetId } = c.ship;
    const near = this.minions.filter((m) => m.flying && gap(m.ship.position, position) < SKILL.gunReach);
    if (c.human && !this.autopilot) {
      if (targetId) return near.find((m) => m.ship.id === targetId)?.ship ?? null;
    } else if (near.length) {
      return near.sort((a, b) => gap(a.ship.position, this.boss.position) - gap(b.ship.position, this.boss.position))[0].ship;
    }
    if (this.exposed && this.bossDistance(position) < SKILL.gunReach) return this.boss;
    return null;
  }

  /** A shot from here would go through an open side of the boss. */
  isOpen = (c: Crew, target: ShipEntity) => target === this.boss && this.faces[this.bossSide(c.ship.position)].broken;

  share = (c: Crew, side: Side) => c.ship.shields[side].current / c.ship.shields[side].max;
  weakest = (c: Crew): Side => SIDES.reduce((a, b) => (this.share(c, b) < this.share(c, a) ? b : a));
  /** How well a ship is doing, from 0 to 1. The side towards the boss counts most. */
  health(c: Crew): number {
    const near = sideToward(c.ship, this.boss.position);
    return (c.ship.hull / c.ship.maxHull) * 0.55 + this.share(c, near) * 0.25 + (SIDES.reduce((sum, side) => sum + this.share(c, side), 0) / 4) * 0.2;
  }

  /** Who a healer looks after: its choice, or whoever is worst off in reach. */
  patient(c: Crew): Crew | null {
    const chosen = this.crew.find((f) => f.ship.id === c.friend && f.down === null);
    if (chosen) return chosen;
    const reach = this.alive().filter((f) => gap(f.ship.position, c.ship.position) < SKILL.tether.reach);
    const need = (f: Crew) => this.health(f) - (f.kit.role === 'tank' ? 0.06 : 0);
    return reach.sort((a, b) => need(a) - need(b))[0] ?? null;
  }

  /** The ship that a healer looks after has lost enough for a beam. */
  needsBeam(c: Crew): boolean {
    const friend = this.patient(c);
    if (!friend || gap(friend.ship.position, c.ship.position) > SKILL.tether.reach) return false;
    return this.share(friend, this.weakest(friend)) < 0.75 || (friend !== c && friend.ship.hull < friend.ship.maxHull * 0.9);
  }

  private startBeam(c: Crew): boolean {
    const friend = this.patient(c);
    if (!friend || !this.fighting || gap(friend.ship.position, c.ship.position) > SKILL.tether.reach) return false;
    c.beam = { friend, left: SKILL.tether.time, healed: 0 };
    c.needed = 0;
    if (c === this.player) this.presses.beam++;
    if (c.human) soundManager.playAbilityUse();
    if (friend === c) this.engine.emitEffect({ kind: 'mend', position: { ...c.ship.position }, color: '#5ef0c0' });
    else this.holdBeam(`tether_${c.ship.id}`, { color: '#5ef0c0', style: 'repair', thickness: 0.8 }, () => c.ship.position, () => friend.ship.position);
    return true;
  }

  /** The beam stays on the ship that it started on, and follows its weakest side. */
  private runTether(c: Crew, dt: number) {
    const { beam } = c;
    if (!beam) return;
    const { friend } = beam;
    const { amount, time, shield, reach } = SKILL.tether;
    const holds = this.fighting && c.down === null && friend.down === null && gap(friend.ship.position, c.ship.position) <= reach;
    if (holds) {
      const part = (amount * Math.min(dt, beam.left)) / time;
      const side = this.weakest(friend);
      const before = c.tally.healed;
      const toShield = this.share(friend, side) < 0.98 || friend === c ? shield : 0;
      this.heal(c, friend, part * toShield, side);
      if (friend !== c) this.heal(c, friend, part * (1 - toShield), 'hull');
      beam.healed += c.tally.healed - before;
      if ((beam.left -= dt) > 0) return;
    }
    if (c.human && beam.healed > 40) this.float(friend.ship.position, `+${Math.round(beam.healed)}`, 'heal');
    this.dropBeam(`tether_${c.ship.id}`);
    c.beam = null;
  }

  protected heal(by: Crew, c: Crew, amount: number, where: Side | 'hull') {
    if (c.down !== null) return;
    const before = where === 'hull' ? c.ship.hull : c.ship.shields[where].current;
    const after = Math.min(where === 'hull' ? c.ship.maxHull : c.ship.shields[where].max, before + amount * this.boost(by));
    if (where === 'hull') c.ship.hull = after;
    else c.ship.shields[where].current = after;
    by.tally.healed += after - before;
    if (by.human && amount > 100 && after - before > 40) this.float(c.ship.position, `+${Math.round(after - before)}`, 'heal');
  }

  /** Every side that is left alone recovers, slowly. */
  private rechargeShields({ ship, unhurt }: Crew, dt: number) {
    SIDES.filter((side) => unhurt[side] > RULES.rest.after || !this.fighting).forEach((side) => {
      const arc = ship.shields[side];
      arc.current = Math.min(arc.max, arc.current + arc.max * RULES.rest.share * dt);
    });
  }

  // ---------------------------------------------------------------- Damage to the crew

  /** `from` is where it comes from: that side takes it. Without it all four sides share the damage. */
  hurt(c: Crew, amount: number, from: Spot | null, { heavy = false, avoidable = false } = {}): void {
    if (c.down !== null || !this.fighting) return;
    const { ship } = c;
    if (c.safe > 0) {
      if (heavy && c.human) this.float(ship.position, 'Dodged', 'note', '#8fe9ff');
      return;
    }
    let rest = amount * this.level.damage;
    if (this.wall && from && this.behindWall(ship.position, from)) rest *= SKILL.rampart.share;
    if (this.dome && gap(this.dome, ship.position) < SKILL.sanctuary.radius) rest *= SKILL.sanctuary.share;

    const sides = from ? [sideToward(ship, from)] : SIDES;
    let lost = 0;
    sides.forEach((side) => {
      const arc = ship.shields[side];
      let part = (rest / sides.length) * (1 + RULES.scorch.more * c.scorch[side].stacks);
      if (c.brace && from && side === sideToward(ship, this.boss.position)) part *= SKILL.brace.share;
      const held = Math.min(arc.current, part);
      arc.current -= held;
      ship.hull -= part - held;
      lost += part;
      if (heavy || part > 20) c.unhurt[side] = 0;
      const at = this.shipPoint(ship, from ?? { x: ship.position.x + Math.sin(ship.rotation.y + BEARING[side]), z: ship.position.z + Math.cos(ship.rotation.y + BEARING[side]) });
      if (!heavy && part < 60) return;
      if (held > 0) this.engine.shieldImpacts.push({ id: `raid_${++this.serial}`, shipId: ship.id, position: at, arc: side, intensity: 1, duration: 0.35 });
      this.engine.createImpactSparks(at, held > 0 ? '#38bdf8' : '#ff7a1c', heavy ? 12 : 7, held > 0 ? 'energy' : 'hull');
    });
    c.tally.taken += lost;
    if (avoidable) c.tally.avoidable += lost;
    if (c.human && lost > 60) {
      this.float(ship.position, `-${Math.round(lost)}`, 'hurt');
      if (ship.hull < ship.maxHull && heavy) soundManager.playHullImpact();
      else soundManager.playShieldHit();
    }
    if (ship.hull <= 0) this.lose(c);
  }

  behindWall(at: Spot, from: Spot): boolean {
    const { wall } = this;
    return !!wall && gap(at, wall) > wall.radius - 2 && gap(from, wall) < wall.radius && Math.abs(wrap(bearing(wall, at) - wall.angle)) < SKILL.rampart.half;
  }

  protected lose(c: Crew) {
    c.ship.hull = 0;
    c.ship.isDestroyed = true;
    c.down = 0;
    c.charge = 0;
    c.tally.lost++;
    c.velocity = { x: 0, z: 0 };
    c.thrust = { x: 0, z: 0 };
    SIDES.forEach((side) => (c.ship.shields[side].current = 0));
    this.engine.emitEffect({ kind: 'explosion', position: { ...c.ship.position }, size: 6.5, shipId: c.ship.id });
    soundManager.playExplosion();
    if (!c.human) this.tell(c, this.cores > 0 ? 'I’m hit, coming back in a moment' : 'I’m out, finish it without me', true);
  }

  // ---------------------------------------------------------------- Small enemies

  protected hurtMinion(c: Crew, m: Minion, amount: number) {
    const damage = amount * this.boost(c) * (c.blessed > 0 ? SKILL.rekindle.bonus : 1);
    m.ship.hull -= damage;
    c.tally.dealt += Math.min(damage, m.ship.maxHull);
    if (c.human && amount > 100) this.float(m.ship.position, `${Math.round(damage)}`, 'crit');
    this.engine.createImpactSparks(m.ship.position, this.minionColor, 6);
    if (m.ship.hull <= 0) this.endMinion(m, true);
  }

  protected endMinion(m: Minion, burst: boolean) {
    m.flying = false;
    m.lured = null;
    m.ship.isDestroyed = true;
    // The next one that is close, as after every kill, or the boss again
    if (this.player.ship.targetId === m.ship.id) this.player.ship.targetId = (burst && this.preyOf(this.player)[0]) || null;
    if (burst) this.engine.emitEffect({ kind: 'bloom', position: { ...m.ship.position }, color: this.minionColor, size: 4.5 });
  }

  // ---------------------------------------------------------------- Shots and beams

  protected shoot(crew: Crew | null, target: ShipEntity, kind: Shot['kind'], damage: number, speed: number, color: string) {
    const from: Spot = crew ? crew.ship.position : this.muzzle(target.position);
    const way = bearing(from, target.position);
    const start = crew ? { x: from.x + Math.sin(way) * 3, z: from.z + Math.cos(way) * 3 } : from;
    const model = {
      id: `raid_shot_${++this.serial}`, ownerId: crew?.ship.id ?? this.boss.id, targetId: target.id, weaponType: 'photon_torpedo', position: { ...start, y: 0.2 },
      velocity: { x: Math.sin(way) * speed, y: 0, z: Math.cos(way) * speed }, damage, isTorpedo: kind === 'breaker', isPulse: kind !== 'breaker', hasLaunched: true,
      color, lifetime: 4, scale: kind === 'breaker' ? 1.35 : kind === 'gun' ? 1.3 : 1,
    } as Projectile;
    this.engine.projectiles.push(model);
    this.shots.push({ model, crew, target, kind, damage });
  }

  protected runShots(dt: number) {
    this.shots = this.shots.filter((shot) => {
      const { model, target } = shot;
      const speed = Math.hypot(model.velocity.x, model.velocity.z);
      const way = bearing(model.position, target.position);
      model.velocity.x = Math.sin(way) * speed;
      model.velocity.z = Math.cos(way) * speed;
      model.position.x += model.velocity.x * dt;
      model.position.z += model.velocity.z * dt;
      model.lifetime -= dt;
      const lost = target.isDestroyed || (target === this.boss && !this.exposed) || model.lifetime <= 0;
      const near = target === this.boss ? this.bossDistance(model.position) - 21 : gap(model.position, target.position) - (shot.kind === 'bolt' ? 4.5 : 3);
      if (!lost && near > speed * dt * 0.5) return true;
      const at = this.engine.projectiles.indexOf(model);
      if (at >= 0) this.engine.projectiles.splice(at, 1);
      if (!lost) this.land(shot);
      return false;
    });
  }

  protected land({ crew, target, kind, damage, model }: Shot) {
    if (!crew) {
      const c = this.crew.find((f) => f.ship === target)!;
      return this.hurt(c, damage, model.position);
    }
    const minion = this.minions.find((m) => m.ship === target);
    if (minion) this.hurtMinion(crew, minion, damage * (kind === 'gun' ? 1 : 2));
    else {
      const side = this.bossSide(model.position);
      if (crew.kit.role === 'dps' && kind === 'gun' && this.stage === 'fight') crew.charge = Math.min(100, crew.charge + (this.faces[side].broken ? SKILL.charge.open : SKILL.charge.hit));
      this.hurtBoss(crew, damage, model.position, kind === 'breaker' ? SKILL.breaker.faces : 1, kind === 'breaker');
      if (kind === 'breaker') this.engine.emitEffect({ kind: 'bloom', position: { ...model.position }, color: '#ff9f3d', size: 5 });
    }
    if (minion && crew.kit.role === 'dps' && kind === 'gun') crew.charge = Math.min(100, crew.charge + SKILL.charge.hit);
  }

  protected shipPoint(ship: ShipEntity, from: Spot) {
    const way = bearing(ship.position, from);
    return { x: ship.position.x + Math.sin(way) * 4.6, y: 0.2, z: ship.position.z + Math.cos(way) * 4.6 };
  }

  protected shine(from: Spot, to: Spot, color: string, style: BeamEffect['style'], time: number, thickness: number) {
    this.engine.beamEffects.push({
      id: `raid_beam_${++this.serial}`, sourcePos: { x: from.x, y: 0.2, z: from.z }, targetPos: { x: to.x, y: 0.2, z: to.z }, color, thickness, duration: time, maxDuration: time, style,
    });
  }

  /** A beam that stays on until it is dropped. */
  protected holdBeam(key: string, look: Pick<BeamEffect, 'color' | 'style' | 'thickness'>, from: () => Spot, to: () => Spot) {
    let held = this.beams.get(key);
    if (!held || !this.engine.beamEffects.includes(held.beam)) {
      held = { beam: { id: `${key}_${++this.serial}`, sourcePos: { ...from(), y: 0.2 }, targetPos: { ...to(), y: 0.2 }, duration: 99, maxDuration: 99, ...look }, from, to };
      this.beams.set(key, held);
      this.engine.beamEffects.push(held.beam);
    }
    held.from = from;
    held.to = to;
  }

  protected dropBeam(key: string) {
    const held = this.beams.get(key);
    if (held) held.beam.duration = Math.min(held.beam.duration, 0.25);
    this.beams.delete(key);
  }

  protected runBeams() {
    this.beams.forEach(({ beam, from, to }) => {
      Object.assign(beam.sourcePos, { x: from().x, z: from().z });
      Object.assign(beam.targetPos, { x: to().x, z: to().z });
      beam.duration = 90;
    });
  }

  /** Where a shot of the boss at this target starts. */
  protected muzzle(target: Spot): Spot {
    const { x, z } = this.boss.position;
    const from = polar(bearing(this.boss.position, target), 20);
    return { x: x + from.x, z: z + from.z };
  }

  /** A side of the boss lights up where it is hit. Guns hit all the time: if each hit did it, it would never stop glowing. */
  protected flashFace(side: Side, at: { x: number; y: number; z: number }, big: boolean) {
    if (!big && this.time <= this.flashed + 0.45) return;
    this.flashed = this.time;
    this.engine.shieldImpacts.push({ id: `raid_${++this.serial}`, shipId: this.boss.id, position: at, arc: side, intensity: 1, duration: big ? 0.5 : 0.1 });
  }

  /** Damage to the boss after luck and blessings. */
  protected strength(c: Crew, amount: number): number {
    return amount * this.boost(c) * roll(0.95, 1.05) * (c.blessed > 0 ? SKILL.rekindle.bonus : 1);
  }

  /** Counts damage to the boss and shows it. */
  protected score(c: Crew, damage: number, at: Spot, big: boolean, open: boolean) {
    c.tally.dealt += damage;
    if (!c.human) return;
    if (big) this.float(at, `${Math.round(damage)}`, open ? 'crit' : 'hit');
    else this.dealt.set(c, (this.dealt.get(c) ?? 0) + damage);
  }

  // ---------------------------------------------------------------- Words

  /** Small hits of the guns are shown together. */
  protected showDamage(dt: number) {
    this.tallyIn -= dt;
    if (this.tallyIn > 0) return;
    this.tallyIn = 0.8;
    this.dealt.forEach((amount, c) => this.float(this.hullPoint(c.ship.position), `${Math.round(amount)}`, 'hit'));
    this.dealt.clear();
  }

  float(at: Spot, text: string, kind: FloatKind, color?: string) {
    this.floats.push({ x: at.x, y: kind === 'note' ? 6 : 3, z: at.z, text, kind, color });
    if (this.floats.length > 30) this.floats.shift();
  }

  protected announce(title: string, detail: string, color: string, time: number) {
    this.banner = { id: ++this.serial, title, detail, color, until: this.time + time };
  }

  /** A line in the crew's chat. They do not talk over each other. */
  tell(c: Crew, text: string, urgent = false) {
    if (!urgent && this.time < this.spokeAt + 2.2) return;
    this.spokeAt = this.time;
    this.chat.push({ id: ++this.serial, who: c.ship.name, color: c.color, text, at: this.time });
    if (this.chat.length > 20) this.chat.shift();
  }

  protected say(text: string) {
    const speaker = this.alive().filter((c) => !c.human)[0];
    if (speaker) this.tell(speaker, text, true);
  }
}
