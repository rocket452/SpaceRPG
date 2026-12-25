/**
 * Rules of the Hollow Sun raid. Caldrith has four faces, one on each shield side, and each powers one attack.
 * Breaking a face cancels its attack and opens the hull behind it for a while.
 *
 * It flies, shoots and scores by itself. The combat engine only shows what happens: beams, shots, sparks and blasts.
 */
import { soundManager } from '../../audio/soundManager';
import type { BeamEffect, Projectile, ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { Mind, newMind, think } from './crewMind';
import {
  BEARING, CREW, DASH, Difficulty, FACE_NAME, FACES, LEVELS, Power, POWERS, RAID, RaidShip, Role, SCRIPT, Side, sideOf, SIDES, SHIPS, SKILL,
} from './raidData';
import type { GearBonus } from './raidRewards';
import type { RaidView } from './view/RaidView';
import { buildBoss, buildCrewShip, buildMote } from './raidShips';
import { bearing, CENTRE, clamp, gap, polar, roll, sideToward, Spot, wrap } from './space';

const perSide = <V,>(make: (side: Side) => V) => Object.fromEntries(SIDES.map((side) => [side, make(side)])) as Record<Side, V>;

export interface Crew {
  ship: ShipEntity;
  kit: RaidShip;
  /** Damage and healing are multiplied by this. */
  might: number;
  color: string;
  human: boolean;
  mind: Mind;
  /** Where it wants to go, as a share of its speed. */
  move: Spot;
  /** Turning, from -1 to 1. */
  spin: number;
  velocity: Spot;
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
  gunIn: number;
  /** Seconds since it was lost, or null while it flies. */
  down: number | null;
  tally: { dealt: number; healed: number; taken: number; lost: number; perfect: number; breaks: number; avoidable: number };
}

export interface Cast {
  id: number;
  power: Power;
  side: Side | null;
  total: number;
  age: number;
  /** The warning is over and it is happening. */
  acting: boolean;
  done: boolean;
  marks: Crew[];
  spot: Spot;
  /** Of the first clock hand. */
  angle: number;
  direction: 1 | -1;
  hits: number;
  struck: Map<string, number>;
}

export interface Moon { angle: number; state: 'away' | 'whole' | 'cracking' | 'gone'; timer: number }
export interface Burn { id: number; x: number; z: number; left: number; total: number }
export interface Mote { ship: ShipEntity; flying: boolean; slow: number; lured: Crew | null; age: number }
export interface Upcoming { id: string; in: number; powers: { power: Power; silent: boolean }[] }
interface Shot { model: Projectile; crew: Crew | null; target: ShipEntity; kind: 'gun' | 'breaker' | 'bolt'; damage: number }

export type FloatKind = 'hit' | 'crit' | 'hurt' | 'heal' | 'note';
export interface FloatText { x: number; y: number; z: number; text: string; kind: FloatKind; color?: string }
export interface ChatLine { id: number; who?: string; color: string; text: string; at: number }
export interface Banner { id: number; title: string; detail: string; color: string; until: number }

export type Stage = 'staging' | 'countdown' | 'fight' | 'eclipse' | 'won' | 'lost';

export class HollowSunRaid {
  readonly crew: Crew[] = [];
  readonly player: Crew;
  readonly boss: ShipEntity;
  readonly faces = perSide(() => ({ broken: false, left: 0 }));
  readonly motes: Mote[];
  readonly moons: Moon[] = [
    { angle: 2.4, state: 'whole', timer: 0 },
    { angle: 4.5, state: 'away', timer: 0 },
  ];
  casts: Cast[] = [];
  burns: Burn[] = [];
  stage: Stage = 'staging';
  phase = 0;
  time = 0;
  /** Seconds since the first shot. */
  elapsed = 0;
  countdown = 0;
  stagger = 0;
  /** Seconds in the stage that is running. */
  since = 0;
  eclipse: { index: number; age: number; lit: boolean; refuge: Moon; cracked: boolean } | null = null;
  edge = RAID.arena;
  cores: number;
  wall: { owner: Crew; angle: number; radius: number; left: number } | null = null;
  dome: { owner: Crew; x: number; z: number; left: number } | null = null;
  /** The face that the player wants broken next. */
  called: Side | null = null;
  readonly floats: FloatText[] = [];
  readonly chat: ChatLine[] = [];
  banner: Banner | null = null;
  lesson: { power: Power; until: number } | null = null;
  readonly counts = { interrupted: 0, breaks: 0, soaked: 0, missed: 0, fed: 0 };
  /** Stands still while a menu is open. */
  paused = false;
  /** What the player asks the ship to do: fly as seen from the camera, turn with the keys, or point the nose at a bearing. */
  readonly helm = { ahead: 0, side: 0, turn: 0, face: null as number | null };
  /** Which way the camera looks. */
  viewYaw = 0;
  /** How it is drawn, while it is on screen. */
  view: RaidView | null = null;
  /** Lets the computer fly the player's ship too, for simulations. */
  autopilot = false;

  private engine!: SpaceCombatEngine;
  private readonly level;
  private readonly beams = new Map<string, { beam: BeamEffect; from: () => Spot; to: () => Spot }>();
  private shots: Shot[] = [];
  private clock = 0;
  private step = 0;
  private laps = 0;
  private serial = 0;
  private boltIn = 2;
  private volleyIn = 7;
  private pulseIn = 0;
  private lured: { crew: Crew; left: number } | null = null;
  private readonly seen = new Set<Power>();
  private readonly dealt = new Map<Crew, number>();
  private tallyIn = 0;
  private spokeAt = -9;
  private flashed = -9;

  constructor(readonly role: Role, readonly difficulty: Difficulty, playerName = 'You', gear?: GearBonus) {
    this.level = LEVELS[difficulty];
    this.cores = RAID.cores[difficulty];
    this.boss = buildBoss(difficulty);
    const roles: Role[] = ['tank', 'healer', 'dps', 'dps', 'dps'];
    const mine = roles.indexOf(role);
    const spare = { tank: 0, healer: 0, dps: 0 };
    roles.forEach((r, i) => {
      const human = i === mine;
      const { name, color } = CREW[r][human ? 0 : spare[r]++];
      this.crew.push(this.enlist(human ? 'player_ship' : `crew_${i}`, human ? playerName : name, human ? '#ffffff' : color, SHIPS[r], human));
    });
    this.player = this.crew[mine];
    if (gear) this.equip(this.player, gear);
    this.crew.forEach((c, i) => this.place(c, polar(Math.PI + (i - 2) * 0.13, 98), 0));
    this.motes = Array.from({ length: 8 }, (_, i) => ({ ship: buildMote(i), flying: false, slow: 0, lured: null, age: 0 }));
    this.boss.rotation.y = Math.PI;
  }

  createEngine(): SpaceCombatEngine {
    const others = this.crew.filter((c) => !c.human).map((c) => c.ship);
    const engine = new SpaceCombatEngine(this.player.ship, [...others, this.boss, ...this.motes.map((m) => m.ship)]);
    engine.asteroids = [];
    engine.hollowSun = this;
    this.engine = engine;
    return engine;
  }

  private equip(c: Crew, gear: GearBonus) {
    const { ship } = c;
    c.kit = { ...c.kit, speed: c.kit.speed * (1 + gear.engine) };
    c.might = 1 + gear.weapon;
    ship.hull = ship.maxHull = Math.round(ship.maxHull * (1 + gear.hull));
    SIDES.forEach((side) => (ship.shields[side].current = ship.shields[side].max = Math.round(ship.shields[side].max * (1 + gear.shield))));
  }

  private enlist(id: string, name: string, color: string, kit: RaidShip, human: boolean): Crew {
    return {
      ship: buildCrewShip(id, name, kit, human), kit, might: 1, color, human, mind: newMind(), move: { x: 0, z: 0 }, spin: 0, velocity: { x: 0, z: 0 }, yawRate: 0,
      dash: { x: 0, z: 0, left: 0 }, safe: 0, wait: [0, 0, 0, 0, 0], charge: 0, friend: null, brace: null, overdrive: 0, blessed: 0,
      scorch: perSide(() => ({ stacks: 0, left: 0 })), unhurt: perSide(() => 9), gunIn: roll(0, 0.5), down: null,
      tally: { dealt: 0, healed: 0, taken: 0, lost: 0, perfect: 0, breaks: 0, avoidable: 0 },
    };
  }

  private place(c: Crew, at: Spot, heading: number) {
    Object.assign(c.ship.position, { x: at.x, y: 0, z: at.z });
    c.ship.rotation.y = heading;
    c.velocity = { x: 0, z: 0 };
  }

  // ---------------------------------------------------------------- Questions about the battle

  get fighting() {
    return this.stage === 'fight' || this.stage === 'eclipse';
  }

  alive = () => this.crew.filter((c) => c.down === null);

  /** The ship that Caldrith turns to. */
  get focus(): Crew | null {
    if (this.lured && this.lured.crew.down === null) return this.lured.crew;
    const up = this.alive();
    return up.find((c) => c.kit.role === 'tank') ?? up.sort((a, b) => b.tally.dealt - a.tally.dealt)[0] ?? null;
  }

  faceBearing(side: Side) {
    return this.boss.rotation.y + BEARING[side];
  }

  moonAt(moon: Moon): Spot {
    return polar(moon.angle, RAID.moon.orbit);
  }

  /** Behind a moon, where the light does not reach. */
  shaded(at: Spot): boolean {
    const angle = bearing(CENTRE, at);
    return gap(at, CENTRE) > RAID.moon.orbit - 4
      && this.moons.some((m) => (m.state === 'whole' || m.state === 'cracking') && Math.abs(wrap(angle - m.angle)) < RAID.eclipse.shade);
  }

  inCone(at: Spot): boolean {
    return gap(at, CENTRE) < RAID.sunlance.reach && Math.abs(wrap(bearing(CENTRE, at) - this.boss.rotation.y)) < RAID.sunlance.half;
  }

  soakers(cast: Cast): number {
    return this.alive().filter((c) => gap(c.ship.position, cast.spot) < RAID.starfall.radius).length;
  }

  /** Attacks still to come, soonest first. One whose face is broken by then will not happen. */
  upcoming(count: number): Upcoming[] {
    if (this.stage !== 'fight') return [];
    const { loop, events } = SCRIPT[this.phase];
    const list: Upcoming[] = [];
    for (let i = this.step, lap = this.laps; list.length < count; i++) {
      if (i >= events.length) {
        i = 0;
        lap++;
      }
      const wait = (events[i].at + lap * loop - this.clock) / this.pace() + this.stagger;
      list.push({
        id: `${this.phase}:${lap}:${i}`, in: Math.max(0, wait),
        powers: events[i].powers.map((power) => {
          const side = sideOf(power);
          return { power, silent: !!side && this.faces[side].broken && this.faces[side].left > wait };
        }),
      });
    }
    return list;
  }

  /** In the last phase everything comes faster and faster. */
  private pace() {
    return this.phase === 2 ? 1 + Math.min(0.45, this.since / 200) : 1;
  }

  /** The face to break next: the player's choice, or the one whose attack comes first. */
  get mark(): Side | null {
    const up = SIDES.filter((side) => !this.faces[side].broken);
    if (this.called && !this.faces[this.called].broken) return this.called;
    if (this.markNow && up.includes(this.markNow)) return this.markNow;
    const next = this.upcoming(6).flatMap((e) => (e.in > 5 ? e.powers.map((p) => sideOf(p.power)) : []));
    this.markNow = next.find((side): side is Side => !!side && up.includes(side) && side !== 'front') ?? up.find((side) => side !== 'front') ?? up[0] ?? null;
    return this.markNow;
  }
  private markNow: Side | null = null;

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
    if (player.kit.role === 'healer') player.friend = this.crew.some((c) => c.ship.id === id) ? id : null;
    else player.ship.targetId = this.motes.some((m) => m.flying && m.ship.id === id) ? id : null;
  }

  /** Tab: the next crew member for a healer, the next mote for the others. */
  cycle(back = false) {
    const { player } = this;
    const list = player.kit.role === 'healer' ? this.crew.map((c) => c.ship.id) : this.motes.filter((m) => m.flying).map((m) => m.ship.id);
    if (!list.length) return this.choose(null);
    const now = list.indexOf((player.kit.role === 'healer' ? player.friend : player.ship.targetId) ?? '');
    this.choose(list[(now + (back ? -1 : 1) + list.length) % list.length]);
  }

  /** A key or button of the player. Pressed a moment too early, it still counts as soon as the ability is ready. */
  press(slot: number) {
    if (this.stage === 'staging' && slot > 0) return;
    if (!this.use(this.player, slot)) this.waiting = { slot, left: 0.4 };
    else this.waiting = null;
  }
  private waiting: { slot: number; left: number } | null = null;

  private useWaiting(dt: number) {
    if (!this.waiting) return;
    if (this.use(this.player, this.waiting.slot) || (this.waiting.left -= dt) <= 0) this.waiting = null;
  }

  /** Dash (0) or one of the four abilities. */
  use(c: Crew, slot: number): boolean {
    if (c.down !== null || c.wait[slot] > 0 || this.stage === 'won' || this.stage === 'lost') return false;
    const used = slot === 0 ? this.dash(c) : { tank: this.tankSkill, healer: this.healerSkill, dps: this.dpsSkill }[c.kit.role].call(this, c, slot);
    if (used) c.wait[slot] = Math.max(c.wait[slot], (slot === 0 ? DASH : c.kit.abilities[slot - 1]).cooldown);
    return used;
  }

  private dash(c: Crew): boolean {
    const length = Math.hypot(c.move.x, c.move.z);
    const { y } = c.ship.rotation;
    const way = length > 0.1 ? { x: c.move.x / length, z: c.move.z / length } : { x: Math.sin(y), z: Math.cos(y) };
    c.dash = { ...way, left: SKILL.dash.time };
    c.safe = Math.max(c.safe, SKILL.dash.safe);
    this.engine.emitEffect({ kind: 'burst', shipId: c.ship.id });
    if (c.human) soundManager.playPowerPreset();
    return true;
  }

  private tankSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
    const side = sideToward(ship, CENTRE);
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
      this.motes.forEach((m) => {
        if (m.flying && gap(m.ship.position, ship.position) < SKILL.challenge.reach) m.lured = c;
      });
      this.engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: '#ffb02e' });
      if (c.human) soundManager.playAlertBeep();
      return true;
    }
    this.wall = { owner: c, angle: bearing(CENTRE, ship.position), radius: Math.max(RAID.bossRadius + 3, gap(ship.position, CENTRE) - SKILL.rampart.ahead), left: SKILL.rampart.time };
    soundManager.playAbilityUse();
    return true;
  }

  private healerSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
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

  private dpsSkill(c: Crew, slot: number): boolean {
    const { ship } = c;
    if (slot === 1) return this.spear(c);
    if (slot === 2) {
      const mote = this.motes.find((m) => m.flying && m.ship.id === ship.targetId);
      this.shoot(c, mote?.ship ?? this.boss, 'breaker', SKILL.breaker.damage, SKILL.breaker.speed, '#ff9f3d');
      if (c.human) soundManager.playTorpedoLaunch();
      return true;
    }
    if (slot === 3) {
      const near = this.motes.filter((m) => m.flying && gap(m.ship.position, ship.position) < SKILL.storm.reach);
      let from: Spot = ship.position;
      near.sort((a, b) => gap(a.ship.position, ship.position) - gap(b.ship.position, ship.position)).forEach((m) => {
        this.shine(from, m.ship.position, '#9fd8ff', 'siphon', 0.45, 1.3);
        from = { ...m.ship.position };
        m.slow = SKILL.storm.slow;
        this.hurtMote(c, m, SKILL.storm.damage);
      });
      if (!near.length) {
        if (gap(ship.position, CENTRE) > SKILL.storm.reach + 20) return false;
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
  private spear(c: Crew): boolean {
    if (c.charge < SKILL.spear.least) return false;
    const { ship } = c;
    const damage = c.charge * SKILL.spear.perCharge;
    c.charge = 0;
    const nose = ship.rotation.y;
    const lined = (at: Spot, radius: number) => {
      const distance = gap(at, ship.position);
      return distance < SKILL.spear.reach && Math.abs(wrap(bearing(ship.position, at) - nose)) < SKILL.spear.half + Math.atan2(radius, distance) * 0.6;
    };
    const hits = lined(CENTRE, 10);
    const end = hits ? this.hullPoint(ship.position) : { x: ship.position.x + Math.sin(nose) * SKILL.spear.reach, z: ship.position.z + Math.cos(nose) * SKILL.spear.reach };
    const from = { x: ship.position.x + Math.sin(nose) * 4, z: ship.position.z + Math.cos(nose) * 4 };
    this.shine(from, end, '#8ff0ff', 'phaser', 0.5, 1 + damage / 500);
    soundManager.playPhaserBeam();
    this.motes.forEach((m) => m.flying && lined(m.ship.position, 4) && this.hurtMote(c, m, damage));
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
    this.moveMoons(dt);
    this.turnBoss(dt);
    this.crew.forEach((c) => this.fly(c, dt));
    this.makeRoom(dt);
    this.crew.forEach((c) => this.tick(c, dt));
    if (this.fighting) {
      this.elapsed += dt;
      this.runBoss(dt);
      this.runMotes(dt);
      this.burnGround(dt);
    }
    if (this.stage === 'won') this.edge = Math.min(RAID.arena, this.edge + 45 * dt);
    this.runShots(dt);
    this.runBeams();
    this.showDamage(dt);
    if (this.wall && ((this.wall.left -= dt) <= 0 || this.wall.owner.down !== null)) this.wall = null;
    if (this.dome && (this.dome.left -= dt) <= 0) this.dome = null;
    if (this.lured && (this.lured.left -= dt) <= 0) this.lured = null;
    if (this.banner && this.time > this.banner.until) this.banner = null;
    if (this.lesson && this.time > this.lesson.until) this.lesson = null;
  }

  private watchStage(dt: number) {
    if (this.stage === 'staging') {
      if (gap(this.player.ship.position, CENTRE) < 70) this.start();
    } else if (this.stage === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) < before && this.countdown > 0) soundManager.playAlertBeep();
      if (this.countdown > 0) return;
      this.enter('fight');
      this.announce('Caldrith wakes', 'Break its faces to silence them, then strike the open side', '#ffcf70', 4);
      soundManager.playHorn();
    } else if (this.fighting && !this.alive().length && !this.crew.some((c) => this.willReturn(c))) {
      this.enter('lost');
      this.casts = [];
      this.engine.beamEffects.length = 0;
      this.beams.clear();
    }
  }

  private enter(stage: Stage) {
    this.stage = stage;
    this.since = 0;
  }

  private moveMoons(dt: number) {
    // Slower while one of them breaks, or nobody could catch up with the other
    const speed = RAID.moon.speed * (this.eclipse?.index === 1 ? 0.3 : 1);
    this.moons.forEach((m) => {
      m.angle = wrap(m.angle + speed * dt);
      m.timer += dt;
      if (m.state === 'cracking' && m.timer > RAID.eclipse.crackTime) {
        m.state = 'gone';
        m.timer = 0;
        const at = { ...this.moonAt(m), y: 0 };
        this.engine.emitEffect({ kind: 'explosion', position: at, size: 15, rock: true });
        soundManager.playExplosion();
      }
    });
  }

  private turnBoss(dt: number) {
    const { focus, boss } = this;
    if (!this.fighting || !focus || this.stagger > 0 || this.eclipse) return;
    const off = wrap(bearing(CENTRE, focus.ship.position) - boss.rotation.y);
    const fast = this.lured ? 2.4 : this.casts.some((c) => c.power === 'sunlance') ? 1.6 : 1;
    const most = ((RAID.turn * Math.PI) / 180) * fast * dt;
    boss.rotation.y = wrap(boss.rotation.y + clamp(off, -most, most));
  }

  // ---------------------------------------------------------------- Flying

  private fly(c: Crew, dt: number) {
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
      turn = helm.turn || (helm.face === null ? 0 : clamp(wrap(helm.face - ship.rotation.y) * 7 - c.yawRate * 0.35, -1.6, 1.6));
      this.useWaiting(dt);
    } else {
      think(this, c, dt);
      turn = c.spin;
    }

    const topTurn = (kit.turn * Math.PI) / 180;
    const change = topTurn * 7 * dt; // a seventh of a second to full turn
    c.yawRate += clamp(turn * topTurn - c.yawRate, -change, change);
    ship.rotation.y = wrap(ship.rotation.y + c.yawRate * dt);

    // Slower sideways and backwards than along the nose
    const nose = { x: Math.sin(ship.rotation.y), z: Math.cos(ship.rotation.y) };
    const ahead = Math.max(0, c.move.x * nose.x + c.move.z * nose.z);
    const top = kit.speed * (0.78 + 0.22 * ahead) * (c.overdrive > 0 ? SKILL.overdrive.speed : 1);
    const push = kit.speed * 4.2 * dt;
    const dv = { x: c.move.x * top - c.velocity.x, z: c.move.z * top - c.velocity.z };
    const size = Math.hypot(dv.x, dv.z);
    const part = size > push ? push / size : 1;
    c.velocity.x += dv.x * part;
    c.velocity.z += dv.z * part;
    let { x, z } = c.velocity;
    if (c.dash.left > 0) {
      c.dash.left -= dt;
      x = c.dash.x * SKILL.dash.speed;
      z = c.dash.z * SKILL.dash.speed;
    }
    ship.position.x += x * dt;
    ship.position.z += z * dt;
    ship.speed = Math.max(c.dash.left > 0 ? kit.speed * 1.6 : 0, x * nose.x + z * nose.z, Math.hypot(x, z) * 0.45);
    ship.targetSpeed = ship.speed;

    this.keepOut(c, CENTRE, RAID.bossRadius);
    this.moons.forEach((m) => (m.state === 'whole' || m.state === 'cracking') && this.keepOut(c, this.moonAt(m), RAID.moon.radius + 4));
    const out = gap(ship.position, CENTRE);
    if (out > RAID.arena) {
      ship.position.x *= RAID.arena / out;
      ship.position.z *= RAID.arena / out;
    }
  }

  /** The computer's ships ease apart, so that nobody sits inside another ship. The player is never pushed. */
  private makeRoom(dt: number) {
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

  private keepOut(c: Crew, middle: Spot, radius: number) {
    const { position } = c.ship;
    const distance = gap(position, middle) || 0.01;
    if (distance >= radius) return;
    position.x = middle.x + ((position.x - middle.x) / distance) * radius;
    position.z = middle.z + ((position.z - middle.z) / distance) * radius;
  }

  private waitForReturn(c: Crew, dt: number) {
    if (this.stage === 'won' || this.stage === 'lost') return;
    const before = c.down!;
    c.down = before + dt;
    if (before < RAID.comeback && c.down >= RAID.comeback && this.cores > 0) {
      this.cores--;
      const near = this.alive().filter((f) => f.kit.role !== 'tank')[0] ?? this.alive()[0];
      const angle = this.eclipse ? this.eclipse.refuge.angle : near ? bearing(CENTRE, near.ship.position) : Math.PI;
      this.revive(c, polar(angle, Math.min(86, this.edge - 12)));
    }
  }

  /** Lost, but the party still has a core to bring it back. */
  willReturn(c: Crew): boolean {
    return c.down !== null && c.down < RAID.comeback && this.cores > 0;
  }

  private revive(c: Crew, at: Spot) {
    c.down = null;
    c.ship.isDestroyed = false;
    c.ship.hull = c.ship.maxHull * SKILL.rekindle.share;
    SIDES.forEach((side) => {
      c.ship.shields[side].current = c.ship.shields[side].max * SKILL.rekindle.share;
      c.scorch[side] = { stacks: 0, left: 0 };
    });
    c.safe = 3;
    c.brace = null;
    this.place(c, at, bearing(at, CENTRE));
    this.engine.emitEffect({ kind: 'warpIn', position: { x: at.x, y: 0, z: at.z }, color: '#8fe9ff' });
  }

  // ---------------------------------------------------------------- Crew: guns, healing, timers

  private tick(c: Crew, dt: number) {
    const { ship } = c;
    const rested = this.eclipse?.lit && this.shaded(ship.position); // the shade is also a breather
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
      const arc = ship.shields[side];
      if (c.down === null && (c.unhurt[side] > RAID.rest.after || !this.fighting)) {
        arc.current = Math.min(arc.max, arc.current + arc.max * RAID.rest.share * dt * (rested || !this.fighting ? 3 : 1));
      }
    });
    if (c.down !== null || this.stage === 'won') return;

    if (this.dome && gap(this.dome, ship.position) < SKILL.sanctuary.radius) {
      SIDES.forEach((side) => this.heal(this.dome!.owner, c, SKILL.sanctuary.perSecond * dt, side));
    }
    if (c.kit.role === 'healer') this.tether(c, dt);
    if (this.stage !== 'fight' && this.stage !== 'eclipse') return;
    c.gunIn -= dt * (c.overdrive > 0 ? 2 : 1);
    if (c.gunIn > 0) return;
    const target = this.gunTarget(c);
    if (!target) return;
    c.gunIn = c.kit.guns.every;
    this.shoot(c, target, 'gun', c.kit.guns.damage, 135, c.kit.guns.color);
  }

  /** The mote that was picked, otherwise the nearest mote, otherwise the boss. */
  private gunTarget(c: Crew): ShipEntity | null {
    const { position, targetId } = c.ship;
    const motes = this.motes.filter((m) => m.flying && gap(m.ship.position, position) < SKILL.gunReach);
    const picked = motes.find((m) => m.ship.id === targetId);
    const nearest = motes.sort((a, b) => gap(a.ship.position, CENTRE) - gap(b.ship.position, CENTRE))[0];
    if (picked ?? nearest) return (picked ?? nearest).ship;
    if (!this.eclipse && gap(position, CENTRE) < SKILL.gunReach) return this.boss;
    return null;
  }

  share = (c: Crew, side: Side) => c.ship.shields[side].current / c.ship.shields[side].max;
  weakest = (c: Crew): Side => SIDES.reduce((a, b) => (this.share(c, b) < this.share(c, a) ? b : a));

  /** How well a ship is doing, from 0 to 1. The side towards Caldrith counts most. */
  health(c: Crew): number {
    const near = sideToward(c.ship, CENTRE);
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

  private tether(c: Crew, dt: number) {
    const friend = this.patient(c);
    const key = `tether_${c.ship.id}`;
    if (!friend || friend === c || gap(friend.ship.position, c.ship.position) > SKILL.tether.reach || !this.fighting) {
      this.dropBeam(key);
      if (friend === c && this.fighting) this.heal(c, c, SKILL.tether.perSecond * 0.6 * dt, this.weakest(c));
      return;
    }
    const amount = SKILL.tether.perSecond * dt;
    const side = this.weakest(friend);
    const forShield = this.share(friend, side) < 0.98 ? 0.6 : 0;
    this.heal(c, friend, amount * forShield, side);
    this.heal(c, friend, amount * (1 - forShield), 'hull');
    this.holdBeam(key, { color: '#5ef0c0', style: 'repair', thickness: 0.8 }, () => c.ship.position, () => friend.ship.position);
  }

  private heal(by: Crew, c: Crew, amount: number, where: Side | 'hull') {
    if (c.down !== null) return;
    const before = where === 'hull' ? c.ship.hull : c.ship.shields[where].current;
    const after = Math.min(where === 'hull' ? c.ship.maxHull : c.ship.shields[where].max, before + amount * by.might);
    if (where === 'hull') c.ship.hull = after;
    else c.ship.shields[where].current = after;
    by.tally.healed += after - before;
    if (by.human && amount > 100 && after - before > 40) this.float(c.ship.position, `+${Math.round(after - before)}`, 'heal');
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
    if (this.wall && from && this.behindWall(ship.position)) rest *= SKILL.rampart.share;
    if (this.dome && gap(this.dome, ship.position) < SKILL.sanctuary.radius) rest *= SKILL.sanctuary.share;

    const sides = from ? [sideToward(ship, from)] : SIDES;
    let lost = 0;
    sides.forEach((side) => {
      const arc = ship.shields[side];
      let part = (rest / sides.length) * (1 + RAID.sunlance.scorch * c.scorch[side].stacks);
      if (c.brace && from && side === sideToward(ship, CENTRE)) part *= SKILL.brace.share;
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

  behindWall(at: Spot): boolean {
    const { wall } = this;
    return !!wall && gap(at, CENTRE) > wall.radius - 2 && Math.abs(wrap(bearing(CENTRE, at) - wall.angle)) < SKILL.rampart.half;
  }

  private lose(c: Crew) {
    c.ship.hull = 0;
    c.ship.isDestroyed = true;
    c.down = 0;
    c.charge = 0;
    c.tally.lost++;
    c.velocity = { x: 0, z: 0 };
    SIDES.forEach((side) => (c.ship.shields[side].current = 0));
    this.engine.emitEffect({ kind: 'explosion', position: { ...c.ship.position }, size: 6.5, shipId: c.ship.id });
    soundManager.playExplosion();
    if (!c.human) this.tell(c, this.cores > 0 ? 'I’m hit, coming back in a moment' : 'I’m out, finish it without me', true);
  }

  // ---------------------------------------------------------------- Damage to Caldrith

  private hurtBoss(c: Crew, amount: number, from: Spot, faceBonus = 1, big = false) {
    if (this.stage !== 'fight') {
      if (big && c.human) this.float({ x: 0, z: 0 }, 'No effect', 'note', '#b9c6d6');
      return;
    }
    const { boss } = this;
    const side = sideToward(boss, from);
    const face = this.faces[side];
    let damage = amount * c.might * roll(0.95, 1.05) * (c.blessed > 0 ? SKILL.rekindle.bonus : 1) * (this.phase === 2 ? RAID.collapse.power : 1);
    const at = this.hullPoint(from);
    if (face.broken) {
      damage *= RAID.exposed.damage;
      boss.hull -= damage;
      if (big) this.engine.createImpactSparks(at, '#ffd76a', 22, 'hull');
    } else {
      damage *= faceBonus;
      const arc = boss.shields[side];
      arc.current -= damage;
      // Guns hit all the time. If each one lit up the plate, it would never stop glowing
      if (big || this.time > this.flashed + 0.45) {
        this.flashed = this.time;
        this.engine.shieldImpacts.push({ id: `raid_${++this.serial}`, shipId: boss.id, position: at, arc: side, intensity: 1, duration: big ? 0.5 : 0.1 });
      }
      if (big) this.engine.createImpactSparks(at, POWERS[FACES[side]].color, 16);
      if (arc.current <= 0) this.breakFace(side, c);
    }
    c.tally.dealt += damage;
    if (c.human) {
      if (big) this.float({ x: at.x, z: at.z }, `${Math.round(damage)}`, face.broken ? 'crit' : 'hit');
      else this.dealt.set(c, (this.dealt.get(c) ?? 0) + damage);
    }

    const gate = RAID.gates[this.phase];
    if (gate && boss.hull <= boss.maxHull * gate) {
      boss.hull = boss.maxHull * gate;
      this.beginEclipse();
    } else if (boss.hull <= 0) this.win();
  }

  private breakFace(side: Side, by: Crew) {
    const power = POWERS[FACES[side]];
    const face = this.faces[side];
    this.boss.shields[side].current = 0;
    Object.assign(face, { broken: true, left: RAID.exposed.time });
    by.tally.breaks++;
    this.counts.breaks++;
    if (this.called === side) this.called = null;
    const stopped = this.casts.filter((cast) => cast.side === side);
    stopped.forEach((cast) => (cast.done = true));
    const at = polar(this.faceBearing(side), 20);
    this.engine.emitEffect({ kind: 'bloom', position: { ...at, y: 0 }, color: power.color, size: 14 });
    soundManager.playFaceBreak();
    if (stopped.length) {
      face.left += RAID.exposed.bonus;
      this.stagger = RAID.stagger;
      this.counts.interrupted++;
      this.announce(`${power.name} interrupted!`, `Its ${FACE_NAME[side]} side is open. Give it everything`, power.color, 2.6);
      soundManager.playInterrupted();
      if (!by.human) this.tell(by, 'Got it, it’s stunned!');
    } else {
      this.announce(`${FACE_NAME[side]} face broken`.replace(/^./, (s) => s.toUpperCase()), `${power.name} silenced. Strike the open side`, power.color, 2.4);
    }
  }

  private mendFaces(dt: number) {
    SIDES.forEach((side) => {
      const face = this.faces[side];
      if (face.broken && (face.left -= dt) <= 0) this.restore(side, RAID.faceReturns[this.phase]);
    });
  }

  private restore(side: Side, share: number) {
    const arc = this.boss.shields[side];
    Object.assign(this.faces[side], { broken: false, left: 0 });
    arc.max = RAID.face[this.phase] * this.level.hull;
    arc.current = arc.max * share;
  }

  // ---------------------------------------------------------------- Caldrith's attacks

  private runBoss(dt: number) {
    if (this.eclipse) return this.runEclipse(dt);
    this.mendFaces(dt);
    this.stagger = Math.max(0, this.stagger - dt);
    if (!this.stagger) {
      this.clock += dt * this.pace();
      const { loop, events } = SCRIPT[this.phase];
      if (this.clock >= events[this.step].at + this.laps * loop) {
        events[this.step].powers.forEach((power) => this.begin(power));
        this.step++;
        if (this.step >= events.length) {
          this.step = 0;
          this.laps++;
        }
      }
      this.fireBolts(dt);
    }
    this.casts.forEach((cast) => this.runCast(cast, dt));
    this.casts = this.casts.filter((cast) => {
      if (cast.done) this.beams.forEach((_, key) => key.startsWith(`hand_${cast.id}_`) && this.dropBeam(key));
      return !cast.done;
    });
    if (this.phase === 2) this.collapse(dt);
  }

  private begin(power: Power) {
    const side = sideOf(power);
    const def = POWERS[power];
    if (side && this.faces[side].broken) {
      this.float(polar(this.faceBearing(side), 24), `${def.name} silenced`, 'note', def.color);
      return;
    }
    const cast: Cast = {
      id: ++this.serial, power, side, total: def.time, age: 0, acting: false, done: false, marks: [], spot: { x: 0, z: 0 },
      angle: 0, direction: Math.random() < 0.5 ? 1 : -1, hits: 0, struck: new Map(),
    };
    if (power === 'cinder') cast.marks = this.pickMarks();
    if (power === 'starfall') cast.spot = this.pickCircle();
    if (power === 'hands') cast.angle = bearing(CENTRE, this.focus?.ship.position ?? CENTRE) + Math.PI / 2;
    this.casts.push(cast);
    if (!this.seen.has(power)) {
      this.seen.add(power);
      this.lesson = { power, until: this.time + def.time + 5 };
    }
    const forMe = power === 'cinder' ? cast.marks.includes(this.player) : power === 'sunlance' ? this.focus === this.player : power === 'starfall' || power === 'hands';
    soundManager.playCastWarning(forMe);
    cast.marks.forEach((c) => !c.human && this.tell(c, 'Marked, moving away'));
  }

  private pickMarks(): Crew[] {
    const able = this.alive().filter((c) => c !== this.focus);
    const count = Math.min(RAID.cinder.marks[this.phase], Math.max(0, able.length - (this.phase ? 1 : 0)));
    return able.map((c) => ({ c, luck: Math.random() + (c.human ? 0.12 : 0) })).sort((a, b) => b.luck - a.luck).slice(0, count).map((e) => e.c);
  }

  /** Somewhere the crew can reach, clear of burning ground, moons and the yellow cone. */
  private pickCircle(): Spot {
    // Near those who have to be in it
    const marked = this.casts.flatMap((cast) => cast.marks);
    const crowd = this.alive().filter((c) => !marked.includes(c) && (marked.length > 1 || c !== this.focus));
    const middle = crowd.reduce((sum, c) => ({ x: sum.x + c.ship.position.x / crowd.length, z: sum.z + c.ship.position.z / crowd.length }), { x: 0, z: 0 });
    const around = bearing(CENTRE, middle);
    let best = polar(around, 50);
    let score = -1e9;
    for (let i = 0; i < 24; i++) {
      const at = polar(around + roll(-0.9, 0.9), roll(46, Math.min(72, this.edge - 16)));
      const moons = this.moons.filter((m) => m.state === 'whole').map((m) => gap(at, polar(m.angle + RAID.moon.speed * 5, RAID.moon.orbit)));
      const own = Math.min(40, ...this.burns.map((b) => gap(at, b)), ...moons) - gap(at, middle) * 0.25 - (this.inCone(at) ? 30 : 0) + roll(0, 8);
      if (own > score) {
        score = own;
        best = at;
      }
    }
    return best;
  }

  private runCast(cast: Cast, dt: number) {
    if (cast.done) return;
    cast.age += dt;
    if (cast.power === 'cinder') {
      cast.marks = cast.marks.filter((c) => c.down === null);
      if (!cast.marks.length) cast.done = true;
    }
    if (!cast.acting && cast.age < cast.total) return;
    const starting = !cast.acting;
    cast.acting = true;
    const now = cast.age - cast.total;
    switch (cast.power) {
      case 'sunlance':
        if (now >= cast.hits * RAID.sunlance.gap) this.strikeSunlance(cast);
        break;
      case 'cinder':
        cast.marks.forEach((c) => this.explodeMark(c));
        cast.done = true;
        break;
      case 'starfall':
        this.dropStar(cast);
        cast.done = true;
        break;
      case 'motes':
        this.launchMotes();
        cast.done = true;
        break;
      case 'hands':
        if (starting) soundManager.playHorn();
        this.sweep(cast, dt, now);
        break;
    }
  }

  private strikeSunlance(cast: Cast) {
    const { focus, boss } = this;
    const { damage, hits, scorchMax, scorchTime, reach } = RAID.sunlance;
    cast.hits++;
    if (cast.hits >= hits) cast.done = true;
    const from = polar(boss.rotation.y, 21);
    const inside = this.alive().filter((c) => this.inCone(c.ship.position) && !this.moonBetween(c.ship.position));
    const end = focus && inside.includes(focus) ? focus.ship.position : polar(boss.rotation.y, reach);
    this.shine(from, end, POWERS.sunlance.color, 'obliteration', 0.55, 1.5);
    soundManager.playSunlance();
    inside.forEach((c) => {
      const side = sideToward(c.ship, CENTRE);
      if (c.brace && c.brace.age < SKILL.brace.perfect) return this.throwBack(c, side);
      this.hurt(c, damage, CENTRE, { heavy: true, avoidable: c !== focus });
      if (c.safe > 0 || c.down !== null) return;
      const { stacks } = c.scorch[side];
      c.scorch[side] = { stacks: Math.min(scorchMax, stacks + 1), left: scorchTime };
      if (c.human && stacks > 0) this.float(c.ship.position, 'Same side again', 'note', '#ffb02e');
    });
  }

  /** Braced at the last moment: nothing gets through and Caldrith's face takes the blow. */
  private throwBack(c: Crew, side: Side) {
    const arc = c.ship.shields[side];
    arc.current = Math.min(arc.max, arc.current + arc.max * SKILL.brace.refill);
    c.tally.perfect++;
    c.wait[1] = Math.min(c.wait[1], 1.6);
    this.shine(c.ship.position, this.hullPoint(c.ship.position), '#ffe9a8', 'phaser', 0.5, 2.4);
    this.engine.emitEffect({ kind: 'bloom', position: { ...c.ship.position }, color: '#ffe9a8', size: 7 });
    if (c.human) {
      this.float(c.ship.position, 'Perfect!', 'crit', '#ffe9a8');
      soundManager.playPerfect();
    }
    this.hurtBoss(c, SKILL.brace.counter, c.ship.position, 1, true);
  }

  private explodeMark(c: Crew) {
    const at = { ...c.ship.position };
    const { radius, damage, own, burn } = RAID.cinder;
    this.engine.emitEffect({ kind: 'strike', shape: 'circle', position: at, angle: 0, length: radius, width: 0, color: POWERS.cinder.color });
    soundManager.playExplosion();
    this.alive().forEach((f) => {
      if (f !== c && gap(f.ship.position, at) < radius) {
        this.hurt(f, damage, at, { heavy: true, avoidable: true });
        if (c.human && !f.human) this.tell(f, 'Too close with that mark!');
      }
    });
    this.hurt(c, own, null, { heavy: true });
    this.burns.push({ id: ++this.serial, x: at.x, z: at.z, left: burn[this.phase], total: burn[this.phase] });
  }

  private dropStar(cast: Cast) {
    const { damage, need, miss, radius } = RAID.starfall;
    const inside = this.alive().filter((c) => gap(c.ship.position, cast.spot) < radius);
    const enough = inside.length >= Math.min(need, this.alive().length);
    this.engine.beamEffects.push({
      id: `raid_star_${++this.serial}`, sourcePos: { x: cast.spot.x + 12, y: 130, z: cast.spot.z }, targetPos: { ...cast.spot, y: 0 },
      color: POWERS.starfall.color, thickness: 1.3, duration: 0.7, maxDuration: 0.7, style: 'obliteration',
    });
    this.engine.emitEffect({ kind: 'strike', shape: 'circle', position: { ...cast.spot, y: 0 }, angle: 0, length: enough ? radius : radius * 2.4, width: 0, color: POWERS.starfall.color });
    soundManager.playExplosion();
    if (enough) {
      this.counts.soaked++;
      inside.forEach((c) => this.hurt(c, damage / inside.length, null, { heavy: true }));
      return;
    }
    this.counts.missed++;
    this.alive().forEach((c) => this.hurt(c, miss + (inside.includes(c) ? damage / inside.length : 0), null, { heavy: true, avoidable: true }));
    this.announce('Starfall was not shared', 'Three ships have to be in the blue circle', POWERS.starfall.color, 2.6);
  }

  private launchMotes() {
    const free = this.motes.filter((m) => !m.flying).slice(0, RAID.motes.count[this.phase]);
    const turn = Math.random() * 6.28;
    free.forEach((m, i) => {
      const at = polar(turn + (i / free.length) * Math.PI * 2 + roll(-0.25, 0.25), this.edge - 4);
      Object.assign(m, { flying: true, slow: 0, lured: null, age: 0 });
      m.ship.isDestroyed = false;
      m.ship.maxHull = RAID.motes.hull * this.level.hull;
      m.ship.hull = m.ship.maxHull;
      Object.assign(m.ship.position, { x: at.x, y: 0, z: at.z });
      this.engine.emitEffect({ kind: 'warpIn', position: { x: at.x, y: 0, z: at.z }, color: POWERS.motes.color });
    });
  }

  private runMotes(dt: number) {
    this.motes.forEach((m) => {
      if (!m.flying) return;
      const { position } = m.ship;
      m.age += dt;
      m.slow = Math.max(0, m.slow - dt);
      if (m.lured?.down !== null) m.lured = null;
      const goal: Spot = m.lured ? m.lured.ship.position : CENTRE;
      const speed = RAID.motes.speed * (m.slow > 0 ? 0.3 : m.lured ? 2 : 1);
      const way = bearing(position, goal);
      position.x += Math.sin(way) * speed * dt;
      position.z += Math.cos(way) * speed * dt;
      m.ship.rotation.y = way;
      if (m.lured && gap(position, goal) < 6) {
        this.hurt(m.lured, RAID.motes.blast, position, { heavy: true });
        this.endMote(m, true);
      } else if (!m.lured && gap(position, CENTRE) < RAID.bossRadius - 3) this.feed(m);
    });
  }

  private feed(m: Mote) {
    this.endMote(m, false);
    this.counts.fed++;
    const broken = SIDES.filter((side) => this.faces[side].broken).sort((a, b) => this.faces[b].left - this.faces[a].left)[0];
    if (broken) this.restore(broken, 0.6);
    else SIDES.forEach((side) => (this.boss.shields[side].current = Math.min(this.boss.shields[side].max, this.boss.shields[side].current + this.boss.shields[side].max * 0.12)));
    this.boss.hull = Math.min(this.boss.maxHull * (this.phase ? RAID.gates[this.phase - 1] : 1), this.boss.hull + this.boss.maxHull * RAID.motes.heal);
    this.engine.emitEffect({ kind: 'mend', position: { ...m.ship.position }, color: POWERS.motes.color });
    this.float(m.ship.position, broken ? `The ${FACE_NAME[broken]} face is mended` : 'Caldrith is mended', 'note', POWERS.motes.color);
  }

  private hurtMote(c: Crew, m: Mote, amount: number) {
    const damage = amount * c.might * (c.blessed > 0 ? SKILL.rekindle.bonus : 1);
    m.ship.hull -= damage;
    c.tally.dealt += Math.min(damage, m.ship.maxHull);
    if (c.human && amount > 100) this.float(m.ship.position, `${Math.round(damage)}`, 'crit');
    this.engine.createImpactSparks(m.ship.position, POWERS.motes.color, 6);
    if (m.ship.hull <= 0) this.endMote(m, true);
  }

  private endMote(m: Mote, burst: boolean) {
    m.flying = false;
    m.lured = null;
    m.ship.isDestroyed = true;
    if (this.player.ship.targetId === m.ship.id) this.player.ship.targetId = null;
    if (burst) this.engine.emitEffect({ kind: 'bloom', position: { ...m.ship.position }, color: POWERS.motes.color, size: 4.5 });
  }

  /** Blocked by a moon on the way out from Caldrith. */
  private moonBetween(at: Spot): boolean {
    const angle = bearing(CENTRE, at);
    return gap(at, CENTRE) > RAID.moon.orbit && this.moons.some((m) => (m.state === 'whole' || m.state === 'cracking') && Math.abs(wrap(angle - m.angle)) < RAID.eclipse.shade);
  }

  private sweep(cast: Cast, dt: number, now: number) {
    const { time, speed, width, damage } = RAID.hands;
    if (now > time) {
      cast.done = true;
      return;
    }
    cast.angle = wrap(cast.angle + cast.direction * speed * (this.phase === 2 ? 1.15 : 1) * Math.min(1, now / 1.2) * dt);
    [0, 1].forEach((n) => {
      const angle = () => cast.angle + n * Math.PI;
      this.holdBeam(`hand_${cast.id}_${n}`, { color: POWERS.hands.color, style: 'obliteration', thickness: 0.85 }, () => polar(angle(), 19), () => polar(angle(), this.handReach(angle())));
      this.alive().forEach((c) => {
        const at = c.ship.position;
        const out = gap(at, CENTRE);
        const along = Math.cos(bearing(CENTRE, at) - angle()) * out;
        const aside = Math.abs(Math.sin(bearing(CENTRE, at) - angle()) * out);
        if (along < 0 || along > this.handReach(angle()) || aside > width || this.time < (cast.struck.get(c.ship.id) ?? -9) + 1.1 || c.safe > 0) return;
        cast.struck.set(c.ship.id, this.time);
        this.hurt(c, damage, CENTRE, { heavy: true, avoidable: true });
      });
    });
  }

  /** A clock hand ends at the first moon in its way. */
  handReach(angle: number): number {
    const moon = this.moons.find((m) => (m.state === 'whole' || m.state === 'cracking') && Math.abs(wrap(angle - m.angle)) < RAID.eclipse.shade);
    return moon ? RAID.moon.orbit - 9 : RAID.arena + 4;
  }

  private fireBolts(dt: number) {
    const { focus } = this;
    this.boltIn -= dt;
    this.volleyIn -= dt;
    if (focus && this.boltIn <= 0) {
      this.boltIn = RAID.bolt.every[this.phase];
      this.shoot(null, focus.ship, 'bolt', RAID.bolt.damage[this.phase], 75, '#ffb02e');
    }
    if (this.volleyIn > 0) return;
    this.volleyIn = RAID.volley.every[this.phase];
    this.alive().filter((c) => c !== focus).sort(() => Math.random() - 0.5).slice(0, 2).forEach((c) => this.shoot(null, c.ship, 'bolt', RAID.volley.damage[this.phase], 58, '#ff6a4d'));
  }

  private burnGround(dt: number) {
    this.burns = this.burns.filter((b) => (b.left -= dt) > 0);
    this.alive().forEach((c) => {
      if (this.burns.some((b) => gap(b, c.ship.position) < RAID.cinder.burnRadius)) this.hurt(c, RAID.cinder.burnDamage * dt, null, { avoidable: true });
      if (gap(c.ship.position, CENTRE) > this.edge) this.hurt(c, RAID.collapse.burn * dt, null, { avoidable: true });
    });
  }

  /** Last phase: the edge closes in, and after a while the light itself wears everybody down. */
  private collapse(dt: number) {
    const { from, to, time, patience, pulse } = RAID.collapse;
    this.edge = from + (to - from) * Math.min(1, this.since / time);
    if (this.since < patience) return;
    this.pulseIn -= dt;
    if (this.pulseIn > 0) return;
    this.pulseIn = 4;
    const strength = 1 + (this.since - patience) / 14;
    this.engine.emitEffect({ kind: 'strike', shape: 'circle', position: { x: 0, y: 0, z: 0 }, angle: 0, length: this.edge, width: 0, color: '#ffcf70' });
    this.alive().forEach((c) => this.hurt(c, pulse * strength, CENTRE, { heavy: true }));
  }

  // ---------------------------------------------------------------- Eclipse: hide behind a moon

  private beginEclipse() {
    this.casts.forEach((cast) => (cast.done = true));
    this.beams.forEach((_, key) => key.startsWith('hand_') && this.dropBeam(key));
    this.casts = [];
    this.burns = [];
    this.motes.forEach((m) => m.flying && this.endMote(m, true));
    this.stagger = 0;
    this.called = null;
    const index = this.phase;
    this.phase++;
    SIDES.forEach((side) => this.restore(side, 1));
    this.enter('eclipse');
    this.eclipse = { index, age: 0, lit: false, refuge: this.nearMoon(), cracked: false };
    this.announce('The light breaks out', 'Fly behind the moon and stay in its shadow', '#ffe6a8', 4.5);
    this.say(index ? 'Behind the moon! It may not hold' : 'Everyone behind the moon!');
    soundManager.playHorn();
  }

  private nearMoon(): Moon {
    const up = this.alive();
    const far = (m: Moon) => up.reduce((sum, c) => sum + gap(c.ship.position, polar(m.angle, 84)), 0);
    return this.moons.filter((m) => m.state === 'whole').sort((a, b) => far(a) - far(b))[0] ?? this.moons[0];
  }

  private runEclipse(dt: number) {
    const e = this.eclipse!;
    const { warning, light, damage, crackAt } = RAID.eclipse;
    e.age += dt;
    const lit = e.age - warning;
    if (lit >= 0 && !e.lit) {
      e.lit = true;
      soundManager.playEclipse(light[e.index]);
    }
    if (e.lit) {
      this.alive().forEach((c) => !this.shaded(c.ship.position) && this.hurt(c, damage * dt, CENTRE, { avoidable: true }));
      if (e.index === 1 && !e.cracked && lit > crackAt) {
        e.cracked = true;
        e.refuge = this.nearMoon();
        Object.assign(e.refuge, { state: 'cracking', timer: 0 });
        e.refuge = this.moons.find((m) => m.state === 'whole') ?? e.refuge;
        this.announce('This moon is breaking', 'Get to the other one', '#ff8a5c', 3);
        this.say('It’s cracking, go to the other moon!');
        soundManager.playAlertBeep();
      }
    }
    if (lit < light[e.index]) return;
    this.eclipse = null;
    this.clock = 0;
    this.step = 0;
    this.laps = 0;
    this.enter('fight');
    if (e.index === 0) Object.assign(this.moons[1], { state: 'whole', timer: 0, angle: wrap(this.moons[0].angle + 1.1) });
    this.boss.shields = perSide(() => ({ current: this.boss.shields.front.max, max: this.boss.shields.front.max }));
    if (e.index === 0) this.announce('Caldrith turns faster', 'Its attacks now come in pairs. A second moon has risen', '#ffcf70', 4);
    else this.announce('The sun is slipping out', 'The edge closes in. End it quickly', '#ff8a5c', 4);
    soundManager.playHorn();
  }

  // ---------------------------------------------------------------- The end

  private win() {
    this.boss.hull = 0;
    this.boss.isDestroyed = true;
    this.enter('won');
    this.casts = [];
    this.burns = [];
    this.beams.clear();
    this.engine.beamEffects.length = 0;
    this.motes.forEach((m) => m.flying && this.endMote(m, true));
    this.shots = this.shots.filter((s) => s.kind !== 'bolt');
    this.engine.emitEffect({ kind: 'explosion', position: { x: 0, y: 0, z: 0 }, size: 20, shipId: this.boss.id });
    this.announce('The sun is free', 'Caldrith has fallen', '#ffe6a8', 6);
    this.say('We did it!');
    this.crew.forEach((c) => c.down !== null && this.revive(c, polar(bearing(CENTRE, this.player.ship.position) + roll(-0.4, 0.4), 80)));
  }

  // ---------------------------------------------------------------- Shots and beams

  private shoot(crew: Crew | null, target: ShipEntity, kind: Shot['kind'], damage: number, speed: number, color: string) {
    const from: Spot = crew ? crew.ship.position : polar(bearing(CENTRE, target.position), 20);
    const way = bearing(from, target.position);
    const start = crew ? { x: from.x + Math.sin(way) * 3, z: from.z + Math.cos(way) * 3 } : from;
    const model = {
      id: `raid_shot_${++this.serial}`, ownerId: crew?.ship.id ?? this.boss.id, targetId: target.id, weaponType: 'photon_torpedo', position: { ...start, y: 0.2 },
      velocity: { x: Math.sin(way) * speed, y: 0, z: Math.cos(way) * speed }, damage, isTorpedo: kind === 'breaker', isPulse: kind !== 'breaker', hasLaunched: true,
      color, lifetime: 4, scale: kind === 'breaker' ? 1.35 : 1,
    } as Projectile;
    this.engine.projectiles.push(model);
    this.shots.push({ model, crew, target, kind, damage });
  }

  private runShots(dt: number) {
    this.shots = this.shots.filter((shot) => {
      const { model, target } = shot;
      const speed = Math.hypot(model.velocity.x, model.velocity.z);
      const way = bearing(model.position, target.position);
      model.velocity.x = Math.sin(way) * speed;
      model.velocity.z = Math.cos(way) * speed;
      model.position.x += model.velocity.x * dt;
      model.position.z += model.velocity.z * dt;
      model.lifetime -= dt;
      const radius = target === this.boss ? 21 : shot.kind === 'bolt' ? 4.5 : 3;
      const lost = target.isDestroyed || model.lifetime <= 0;
      if (!lost && gap(model.position, target.position) > radius + speed * dt * 0.5) return true;
      const at = this.engine.projectiles.indexOf(model);
      if (at >= 0) this.engine.projectiles.splice(at, 1);
      if (!lost) this.land(shot);
      return false;
    });
  }

  private land({ crew, target, kind, damage, model }: Shot) {
    if (!crew) {
      const c = this.crew.find((f) => f.ship === target)!;
      return this.hurt(c, damage, model.position);
    }
    const mote = this.motes.find((m) => m.ship === target);
    if (mote) this.hurtMote(crew, mote, damage * (kind === 'gun' ? 1 : 2));
    else {
      const side = sideToward(this.boss, model.position);
      if (crew.kit.role === 'dps' && kind === 'gun' && this.stage === 'fight') crew.charge = Math.min(100, crew.charge + (this.faces[side].broken ? SKILL.charge.open : SKILL.charge.hit));
      this.hurtBoss(crew, damage, model.position, kind === 'breaker' ? SKILL.breaker.faces : 1, kind === 'breaker');
      if (kind === 'breaker') this.engine.emitEffect({ kind: 'bloom', position: { ...model.position }, color: '#ff9f3d', size: 5 });
    }
    if (mote && crew.kit.role === 'dps' && kind === 'gun') crew.charge = Math.min(100, crew.charge + SKILL.charge.hit);
  }

  /** Where something coming from a spot strikes Caldrith. */
  private hullPoint(from: Spot) {
    const side = sideToward(this.boss, from);
    return { ...polar(bearing(CENTRE, from), this.faces[side].broken ? 14 : 21), y: 0.4 };
  }

  private shipPoint(ship: ShipEntity, from: Spot) {
    const way = bearing(ship.position, from);
    return { x: ship.position.x + Math.sin(way) * 4.6, y: 0.2, z: ship.position.z + Math.cos(way) * 4.6 };
  }

  private shine(from: Spot, to: Spot, color: string, style: BeamEffect['style'], time: number, thickness: number) {
    this.engine.beamEffects.push({
      id: `raid_beam_${++this.serial}`, sourcePos: { x: from.x, y: 0.2, z: from.z }, targetPos: { x: to.x, y: 0.2, z: to.z }, color, thickness, duration: time, maxDuration: time, style,
    });
  }

  /** A beam that stays on until it is dropped. */
  private holdBeam(key: string, look: Pick<BeamEffect, 'color' | 'style' | 'thickness'>, from: () => Spot, to: () => Spot) {
    let held = this.beams.get(key);
    if (!held || !this.engine.beamEffects.includes(held.beam)) {
      held = { beam: { id: `${key}_${++this.serial}`, sourcePos: { ...from(), y: 0.2 }, targetPos: { ...to(), y: 0.2 }, duration: 99, maxDuration: 99, ...look }, from, to };
      this.beams.set(key, held);
      this.engine.beamEffects.push(held.beam);
    }
    held.from = from;
    held.to = to;
  }

  private dropBeam(key: string) {
    const held = this.beams.get(key);
    if (held) held.beam.duration = Math.min(held.beam.duration, 0.25);
    this.beams.delete(key);
  }

  private runBeams() {
    this.beams.forEach(({ beam, from, to }) => {
      Object.assign(beam.sourcePos, { x: from().x, z: from().z });
      Object.assign(beam.targetPos, { x: to().x, z: to().z });
      beam.duration = 90;
    });
  }

  // ---------------------------------------------------------------- Words

  /** Small hits of the guns are shown together. */
  private showDamage(dt: number) {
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

  private announce(title: string, detail: string, color: string, time: number) {
    this.banner = { id: ++this.serial, title, detail, color, until: this.time + time };
  }

  /** A line in the crew's chat. They do not talk over each other. */
  tell(c: Crew, text: string, urgent = false) {
    if (!urgent && this.time < this.spokeAt + 2.2) return;
    this.spokeAt = this.time;
    this.chat.push({ id: ++this.serial, who: c.ship.name, color: c.color, text, at: this.time });
    if (this.chat.length > 20) this.chat.shift();
  }

  private say(text: string) {
    const speaker = this.alive().filter((c) => !c.human)[0];
    if (speaker) this.tell(speaker, text, true);
  }
}
