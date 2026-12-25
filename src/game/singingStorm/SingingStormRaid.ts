/**
 * Rules of the Singing Storm raid. Ondrith swims through the eye of a storm and sings waves of gold and violet.
 * Every ship carries both colours on its shields: gold in front and behind, violet left and right. The side that matches a wave catches it.
 * Its harness has the same four sides. Breaking two opposite ones stuns it. What all raids share is in raid/RaidBattle.ts.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { Difficulty, Role, RULES, Side, SIDES, SKILL } from '../raid/crewData';
import { Cast, Crew, Minion, RaidBattle } from '../raid/RaidBattle';
import type { GearBonus } from '../raid/raidRewards';
import { buildBoss, buildMinion } from '../raid/raidShips';
import { bearing, CENTRE, clamp, gap, polar, roll, sideToward, Spot, wrap } from '../raid/space';
import { BOSS_NAME, OPPOSITE, other, PART_NAME, Power, POWERS, SCRIPT, STORM, Tone, TONE_COLOR, TONE_OF } from './stormData';
import { think } from './stormMind';

export interface StormCast extends Cast<Power> {
  /** Colours of a song or of the bites. */
  tones: Tone[];
  /** When each of them comes, in seconds after the warning. */
  beats: number[];
  /** Where Ondrith comes up. */
  spot: Spot;
  /** Seconds that the live wire has run through Ondrith. */
  held: number;
}
/** A wave that has not started yet. `echo` sings it, or else Ondrith. */
export interface Note { id: number; in: number; tone: Tone; echo: Minion | null; cast: number }
export interface Wave { id: number; x: number; z: number; tone: Tone; radius: number; reach: number; passed: Set<string> }
/** Something with a colour that is about to reach a ship. */
export interface Incoming { id: number; in: number; tone: Tone; from: Spot; bite: boolean }
export interface Beacon { angle: number; charge: number; tone: Tone; flipped: boolean }
export interface Deep {
  index: number;
  age: number;
  /** Seconds since all beacons were charged. */
  strike: number | null;
  breachIn: number;
  hole: { at: Spot; target: Crew; left: number } | null;
  /** The beacon that is left to the player. */
  goal: number;
}
export interface Tune { streak: number; best: number; caught: number; missed: number }

export class SingingStormRaid extends RaidBattle<Power, StormCast> {
  readonly boss: ShipEntity;
  readonly minions: Minion[];
  readonly powers = POWERS;
  notes: Note[] = [];
  waves: Wave[] = [];
  readonly beacons: Beacon[] = [0, 1, 2, 3].map((i) => ({ angle: Math.PI / 4 + (i * Math.PI) / 2, charge: 0, tone: 'gold', flipped: false }));
  deep: Deep | null = null;
  /** Seconds that Ondrith stays stunned with all sides open. */
  grounded = 0;
  /** Seconds after a jump in which its armour is weak. */
  winded = 0;
  /** 0 among the ships, 1 deep below the clouds. */
  depth = 1;
  /** Seconds since it last came up. */
  leapt = 99;
  /** How each ship does with the colours. */
  readonly tunes = new Map<Crew, Tune>(this.crew.map((c) => [c, { streak: 0, best: 0, caught: 0, missed: 0 }]));
  readonly counts = { grounded: 0, breaks: 0, shocks: 0, zapped: 0, breached: 0, echoes: 0 };

  protected readonly script = SCRIPT;
  protected readonly minionColor = POWERS.echoes.color;
  private boltIn = 2;
  private volleyIn = 7;
  private pulseIn = 0;
  private lastPair: Tone | null = null;
  private markNow: Side | null = null;
  private sung = 0;

  constructor(role: Role, difficulty: Difficulty, playerName = 'You', gear?: GearBonus) {
    super(role, difficulty, STORM.arena, playerName, gear);
    this.boss = buildBoss('ondrith', BOSS_NAME, 'boss_ondrith', STORM.hull * this.level.hull, STORM.side[0] * this.level.hull);
    this.boss.rotation.y = Math.PI / 2;
    [this.boss, ...this.crew.map((c) => c.ship)].forEach((ship) => (ship.twoTone = true));
    this.minions = Array.from({ length: STORM.echoes.most }, (_, i) => buildMinion(`echo_${i}`, 'Echo', 'raid_echo', STORM.echoes.hull));
  }

  // ---------------------------------------------------------------- Questions about the battle

  tuneOf = (c: Crew) => this.tunes.get(c)!;

  beaconAt(beacon: Beacon): Spot {
    return polar(beacon.angle, STORM.deep.orbit);
  }

  /** A spot as Ondrith sees it: how far ahead of its middle, and how far to its left. */
  private fromAbove(at: Spot) {
    const { position, rotation } = this.boss;
    const [x, z] = [at.x - position.x, at.z - position.z];
    const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    return { ahead: x * sin + z * cos, left: x * cos - z * sin };
  }

  /** The spot on Ondrith's spine that is closest to a place. */
  spine(at: Spot): Spot {
    const along = clamp(this.fromAbove(at).ahead, -STORM.body.half, STORM.body.half);
    const { position, rotation } = this.boss;
    return { x: position.x + Math.sin(rotation.y) * along, z: position.z + Math.cos(rotation.y) * along };
  }

  bossDistance(at: Spot) {
    return gap(at, this.spine(at)) + 21 - STORM.body.radius + 4;
  }

  bossSide(at: Spot): Side {
    const { ahead, left } = this.fromAbove(at);
    const angle = Math.atan2(left / STORM.body.narrow, ahead);
    return Math.abs(angle) < Math.PI / 4 ? 'front' : Math.abs(angle) > (Math.PI * 3) / 4 ? 'back' : angle > 0 ? 'port' : 'starboard';
  }

  protected hullPoint(from: Spot) {
    const spine = this.spine(from);
    const way = bearing(spine, from);
    const out = this.faces[this.bossSide(from)].broken ? 6 : 10;
    return { x: spine.x + Math.sin(way) * out, y: 0.4, z: spine.z + Math.cos(way) * out };
  }

  linedUp(from: Spot, nose: number) {
    const { position, rotation } = this.boss;
    return [-1, -0.5, 0, 0.5, 1].some((share) => {
      const along = share * STORM.body.half;
      const at = { x: position.x + Math.sin(rotation.y) * along, z: position.z + Math.cos(rotation.y) * along };
      const distance = gap(from, at);
      return distance < SKILL.spear.reach && Math.abs(wrap(bearing(from, at) - nose)) < SKILL.spear.half + Math.atan2(7, distance) * 0.6;
    });
  }

  get exposed() {
    return this.depth < 0.25 && !this.deep;
  }

  get mark(): Side | null {
    if (this.grounded > 0) return null;
    const open = SIDES.find((side) => this.faces[side].broken && !this.faces[OPPOSITE[side]].broken);
    if (open) return OPPOSITE[open];
    if (this.called && !this.faces[this.called].broken) return this.called;
    if (this.markNow && !this.faces[this.markNow].broken) return this.markNow;
    // The pair that was not broken last, starting with the side that is easier to reach
    this.markNow = this.lastPair === 'violet' ? 'back' : this.bossSide(this.player.ship.position) === 'port' ? 'port' : 'starboard';
    return this.markNow;
  }

  inJaws(at: Spot): boolean {
    const { position, rotation } = this.boss;
    return gap(at, position) < STORM.bite.reach && Math.abs(wrap(bearing(position, at) - rotation.y)) < STORM.bite.half;
  }

  /** How many seconds before a wave a ship has to start turning. A heavy ship needs longer to show another side. */
  lead = (c: Crew) => 1.05 / ((c.ship.shipClass.turnRate * Math.PI) / 180) + 1.3;

  /** Everything with a colour that will reach a ship within some seconds, soonest first. */
  coming(c: Crew, within: number): Incoming[] {
    const me = c.ship.position;
    const { speed, start, reach } = { ...STORM.song, reach: STORM.echoes.reach };
    const list: Incoming[] = [];
    this.waves.forEach((w) => {
      const far = gap(me, w);
      if (!w.passed.has(c.ship.id) && far < w.reach) list.push({ id: w.id, in: Math.max(0, (far - w.radius) / speed), tone: w.tone, from: w, bite: false });
    });
    this.notes.forEach((n) => {
      const from = n.echo ? n.echo.ship.position : this.boss.position;
      const far = gap(me, from);
      if (n.echo && far > reach) return;
      list.push({ id: n.id, in: n.in + Math.max(0, far - (n.echo ? 3 : start)) / speed, tone: n.tone, from, bite: false });
    });
    const bite = this.casts.find((k) => k.power === 'bite');
    if (bite && (c === this.focus || this.inJaws(me))) {
      for (let i = bite.hits; i < bite.tones.length; i++) list.push({ id: bite.id * 100 + i, in: bite.total + bite.beats[i] - bite.age, tone: bite.tones[i], from: this.boss.position, bite: true });
    }
    return list.filter((n) => n.in <= within).sort((a, b) => a.in - b.in);
  }

  /** The live wire runs through Ondrith. */
  crosses(cast: StormCast): boolean {
    const [a, b] = cast.marks.map((c) => c.ship.position);
    const { position, rotation } = this.boss;
    const long = gap(a, b) || 1;
    for (let along = -STORM.body.half; along <= STORM.body.half; along += 2.5) {
      const at = { x: position.x + Math.sin(rotation.y) * along, z: position.z + Math.cos(rotation.y) * along };
      const part = ((at.x - a.x) * (b.x - a.x) + (at.z - a.z) * (b.z - a.z)) / (long * long);
      if (part > 0 && part < 1 && gap(at, { x: a.x + (b.x - a.x) * part, z: a.z + (b.z - a.z) * part }) < 5) return true;
    }
    return false;
  }

  /** Beacons where the player is wanted, or that nobody charges. */
  get goalBeacon(): Beacon | null {
    const { deep } = this;
    if (!deep || deep.strike !== null) return null;
    if (this.beacons[deep.goal].charge >= 1) {
      const me = this.player.ship.position;
      const next = this.beacons.filter((b) => b.charge < 1).sort((a, b) => gap(this.beaconAt(a), me) - gap(this.beaconAt(b), me))[0];
      if (next) deep.goal = this.beacons.indexOf(next);
    }
    return this.beacons[deep.goal];
  }

  /** The ship is close to a beacon and shows it the right colour. */
  feeds(c: Crew, beacon: Beacon): boolean {
    const at = this.beaconAt(beacon);
    return gap(c.ship.position, at) < STORM.deep.near && TONE_OF[sideToward(c.ship, at)] === beacon.tone;
  }

  // ---------------------------------------------------------------- What the shared rules ask for

  protected moveWorld(dt: number) {
    this.leapt += dt;
    if (this.stage === 'won') return this.leave(dt);
    if (this.stage === 'staging' || this.stage === 'countdown') {
      // Its shadow circles below the clouds until the fight starts
      const { position, rotation } = this.boss;
      const angle = this.time * 0.22;
      const radius = this.stage === 'countdown' ? 34 * clamp(this.countdown / 2, 0, 1) : 34;
      Object.assign(position, polar(angle, radius));
      rotation.y = wrap(angle + Math.PI / 2);
    } else if (this.stage === 'fight') this.swim(dt);
    this.boss.position.y = -40 * this.depth;
    if (this.phase === 2 && this.stage === 'fight') this.drift(dt);
  }

  protected open() {
    this.depth = 0;
    this.surface({ x: 0, z: 0 });
    this.boss.rotation.y = Math.PI;
    this.announce('Ondrith rises', 'Show each wave the side of its colour. Break two opposite sides to stun it', '#bfe9ff', 5);
  }

  protected think(c: Crew, dt: number) {
    think(this, c, dt);
  }

  protected keepClear(c: Crew) {
    if (this.depth > 0.5) return;
    this.keepOut(c, this.spine(c.ship.position), STORM.body.radius + 4);
  }

  protected returnSpot(near: Crew | undefined): Spot {
    const from = near?.ship.position ?? this.boss.position;
    return polar(bearing(CENTRE, from), 84);
  }

  /** A row of catches makes a ship stronger. */
  protected boost(c: Crew) {
    return 1 + STORM.catch.boost * this.tuneOf(c).streak;
  }

  protected runFight(dt: number) {
    this.sing(dt);
    this.spread(dt);
    this.runEchoes(dt);
    if (this.deep) return this.runDeep(dt);
    this.winded = Math.max(0, this.winded - dt);
    this.stagger = Math.max(0, this.stagger - dt);
    this.mend(dt);
    if (!this.stagger) this.runScript(dt);
    if (!this.stagger && this.exposed) this.fireBolts(dt);
    this.casts.forEach((cast) => this.runCast(cast, dt));
    this.casts = this.casts.filter((cast) => {
      if (cast.done) this.dropBeam(`wire_${cast.id}`);
      return !cast.done;
    });
    if (this.phase === 2) this.finale(dt);
  }

  // ---------------------------------------------------------------- Swimming

  /** It follows the tank slowly, so the tank decides where it goes and which way it looks. */
  private swim(dt: number) {
    const { focus, boss } = this;
    if (!focus || this.stagger > 0 || this.winded > 2 || this.depth > 0) return;
    const { position, rotation } = boss;
    const { speed, turn, near } = STORM.swim;
    const off = wrap(bearing(position, focus.ship.position) - rotation.y);
    const fast = this.lured ? 2.2 : this.casts.some((c) => c.power === 'bite') ? 2 : 1;
    const most = ((turn * Math.PI) / 180) * fast * dt;
    rotation.y = wrap(rotation.y + clamp(off, -most, most));
    const singing = this.casts.some((c) => c.power === 'song');
    const pace = clamp((gap(position, focus.ship.position) - near) * 0.5, 0, speed) * Math.max(0, Math.cos(off)) * (singing ? 0.45 : 1);
    position.x += Math.sin(rotation.y) * pace * dt;
    position.z += Math.cos(rotation.y) * pace * dt;
    const out = gap(position, CENTRE);
    const last = STORM.arena - 38;
    if (out > last) {
      position.x *= last / out;
      position.z *= last / out;
    }
  }

  /** In the last phase the storm carries every ship around the eye. */
  private drift(dt: number) {
    this.alive().forEach((c) => {
      const { position } = c.ship;
      const out = Math.max(12, gap(position, CENTRE));
      Object.assign(position, polar(bearing(CENTRE, position) + (STORM.current / out) * dt, gap(position, CENTRE)));
    });
  }

  /** Comes up at a spot, everybody inside `radius` is hit and thrown back. */
  private surface(at: Spot, radius = 0, damage = 0) {
    Object.assign(this.boss.position, { x: at.x, z: at.z });
    this.leapt = 0;
    this.engine.emitEffect({ kind: 'strike', shape: 'circle', position: { ...at, y: 0 }, angle: 0, length: Math.max(24, radius), width: 0, color: POWERS.breach.color });
    this.engine.emitEffect({ kind: 'bloom', position: { ...at, y: 0 }, color: '#bfefff', size: 13 });
    soundManager.playBreach();
    if (!radius) return;
    this.alive().forEach((c) => {
      const { position } = c.ship;
      if (gap(position, at) > radius) return;
      const way = gap(position, at) > 0.5 ? bearing(at, position) : roll(0, 6.28);
      if (c.safe <= 0) {
        c.velocity = { x: Math.sin(way) * 28 * c.flight.grip, z: Math.cos(way) * 28 * c.flight.grip }; // slides about 28 m
        this.counts.breached++;
      }
      this.hurt(c, damage, at, { heavy: true, avoidable: true });
    });
  }

  /** Free of its harness, it rises in a wide curve above the arena. */
  private leave(dt: number) {
    const { position, rotation } = this.boss;
    const t = clamp((this.since - 2.2) / 6, 0, 1);
    rotation.y = wrap(rotation.y + 0.3 * t * dt);
    position.x += Math.sin(rotation.y) * 15 * t * dt;
    position.z += Math.cos(rotation.y) * 15 * t * dt;
    position.y = 34 * t * t * (3 - 2 * t);
  }

  // ---------------------------------------------------------------- Damage to Ondrith

  protected hurtBoss(c: Crew, amount: number, from: Spot, faceBonus = 1, big = false) {
    if (this.stage !== 'fight' || !this.exposed) {
      if (big && c.human && this.fighting) this.float(this.boss.position, 'No effect', 'note', '#b9c6d6');
      return;
    }
    const { boss } = this;
    const side = this.bossSide(from);
    const face = this.faces[side];
    let damage = this.strength(c, amount);
    const at = this.hullPoint(from);
    if (face.broken) {
      if (this.grounded > 0) damage *= STORM.grounded.damage;
      boss.hull -= damage;
      if (big) this.engine.createImpactSparks(at, '#ffd76a', 22, 'hull');
    } else {
      damage *= faceBonus * (this.winded > 0 ? STORM.breach.weak : 1);
      boss.shields[side].current -= damage;
      this.flashFace(side, at, big);
      if (big) this.engine.createImpactSparks(at, TONE_COLOR[TONE_OF[side]], 16);
      if (boss.shields[side].current <= 0) this.breakSide(side, c);
    }
    this.score(c, damage, at, big, face.broken);
    const gate = STORM.gates[this.phase];
    if (gate && boss.hull <= boss.maxHull * gate) {
      boss.hull = boss.maxHull * gate;
      this.beginDeep();
    } else if (boss.hull <= 0) this.win();
  }

  private breakSide(side: Side, by: Crew) {
    this.boss.shields[side].current = 0;
    Object.assign(this.faces[side], { broken: true, left: STORM.open });
    by.tally.breaks++;
    this.counts.breaks++;
    if (this.called === side) this.called = null;
    const at = this.hullPoint(this.stand(side));
    this.engine.emitEffect({ kind: 'bloom', position: { ...at, y: 0 }, color: TONE_COLOR[TONE_OF[side]], size: 12 });
    soundManager.playFaceBreak();
    if (this.faces[OPPOSITE[side]].broken) {
      this.lastPair = TONE_OF[side];
      this.ground(STORM.grounded.time);
      this.announce('Ondrith is stunned!', 'Every side is open. Give it everything', '#ffd76a', 3);
      if (!by.human) this.tell(by, 'It’s down, everything now!', true);
    } else {
      this.announce(`The ${PART_NAME[side]} is open`, `Now break the ${PART_NAME[OPPOSITE[side]]}, on the other side`, TONE_COLOR[TONE_OF[side]], 2.4);
    }
  }

  private ground(time: number) {
    this.grounded = time;
    this.stagger = Math.max(this.stagger, time);
    this.counts.grounded++;
    this.casts.forEach((cast) => (cast.done = true));
    this.notes = [];
    SIDES.forEach((side) => {
      Object.assign(this.faces[side], { broken: true, left: time });
      this.boss.shields[side].current = 0;
    });
    this.engine.emitEffect({ kind: 'bloom', position: { ...this.boss.position, y: 1 }, color: '#bfe9ff', size: 16 });
    soundManager.playThunder();
    soundManager.playInterrupted();
  }

  private mend(dt: number) {
    const before = this.grounded;
    this.grounded = Math.max(0, before - dt);
    if (before > 0 && !this.grounded) {
      SIDES.forEach((side) => this.restore(side));
      this.announce('Ondrith is up again', this.lastPair ? `Its ${this.lastPair} sides are tougher now, try the ${other(this.lastPair)} ones` : 'Break two opposite sides', '#bfe9ff', 2.6);
      return;
    }
    if (this.grounded) return;
    SIDES.forEach((side) => {
      const face = this.faces[side];
      if (face.broken && (face.left -= dt) <= 0) this.restore(side);
    });
  }

  private restore(side: Side) {
    const arc = this.boss.shields[side];
    Object.assign(this.faces[side], { broken: false, left: 0 });
    arc.max = STORM.side[this.phase] * this.level.hull * (this.lastPair === TONE_OF[side] ? STORM.tougher : 1);
    arc.current = arc.max;
  }

  /** A place to attack a side from. `aside` moves it along, `out` further away. */
  stand(side: Side, aside = 0, out = 0): Spot {
    const { position, rotation } = this.boss;
    const { half } = STORM.body;
    const [ahead, left] = side === 'front' ? [half + 24 + out, aside] : side === 'back' ? [-half - 22 - out, aside] : [aside, (32 + out) * (side === 'port' ? 1 : -1)];
    const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    return { x: position.x + ahead * sin + left * cos, z: position.z + ahead * cos - left * sin };
  }

  // ---------------------------------------------------------------- The song

  /** A few colours in a row, never three times the same. */
  private compose(count: number): Tone[] {
    const tones: Tone[] = [Math.random() < 0.5 ? 'gold' : 'violet'];
    while (tones.length < count) {
      const last = tones[tones.length - 1];
      const same = tones.length > 1 && tones[tones.length - 2] === last;
      tones.push(same || Math.random() < 0.62 ? other(last) : last);
    }
    return tones;
  }

  private beatsOf(tones: Tone[], gap: number, turn: number): number[] {
    let at = 0;
    return tones.map((tone, i) => (at += i === 0 ? 0 : tone === tones[i - 1] ? gap : turn));
  }

  /** Seconds until the next bite. */
  snapIn = (bite: StormCast) => bite.total + (bite.beats[bite.hits] ?? 99) - bite.age;

  private sing(dt: number) {
    const now: Note[] = [];
    this.notes = this.notes.filter((n) => {
      n.in -= dt;
      if (n.echo && !n.echo.flying) return false;
      if (n.in > 0) return true;
      now.push(n);
      return false;
    });
    now.forEach((n) => {
      const { x, z } = n.echo ? n.echo.ship.position : this.boss.position;
      this.waves.push({ id: n.id, x, z, tone: n.tone, radius: n.echo ? 3 : STORM.song.start, reach: n.echo ? STORM.echoes.reach : STORM.arena * 2, passed: new Set() });
      soundManager.playTone(n.tone === 'gold', !!n.echo);
      if (n.echo) return;
      this.minions.forEach((m) => m.flying && !m.lured && this.notes.push({ id: ++this.serial, in: STORM.echoes.answer, tone: other(n.tone), echo: m, cast: n.cast }));
    });
  }

  private spread(dt: number) {
    this.waves.forEach((w) => {
      w.radius += STORM.song.speed * dt;
      this.alive().forEach((c) => {
        const far = gap(c.ship.position, w);
        if (w.passed.has(c.ship.id) || far > w.radius || far > w.reach) return;
        w.passed.add(c.ship.id);
        this.meet(c, w);
      });
    });
    this.waves = this.waves.filter((w) => w.radius < Math.min(w.reach, gap(w, CENTRE) + STORM.arena + 6));
  }

  /** A wave reaches a ship. */
  private meet(c: Crew, w: Wave) {
    const side = sideToward(c.ship, w);
    if (TONE_OF[side] === w.tone) return this.caught(c, side, w, true);
    if (c.safe > 0) return this.hurt(c, 1, w, { heavy: true }); // only says that it was dodged
    this.missed(c, side, STORM.song.damage[this.phase], w, w.tone);
  }

  private caught(c: Crew, side: Side, from: Spot, heals: boolean) {
    const tune = this.tuneOf(c);
    const arc = c.ship.shields[side];
    if (heals) arc.current = Math.min(arc.max, arc.current + arc.max * STORM.catch.heal);
    tune.streak = Math.min(STORM.catch.most, tune.streak + 1);
    tune.best = Math.max(tune.best, tune.streak);
    tune.caught++;
    const full = tune.streak >= STORM.catch.most;
    const color = TONE_COLOR[TONE_OF[side]];
    this.engine.shieldImpacts.push({ id: `raid_${++this.serial}`, shipId: c.ship.id, position: this.shipPoint(c.ship, from), arc: side, intensity: 1, duration: 0.3 });
    if (c.human) {
      this.float(c.ship.position, full ? 'Thrown back' : `Caught ${tune.streak}`, full ? 'crit' : 'heal', color);
      soundManager.playCatch(tune.streak);
      this.engine.emitEffect({ kind: 'mend', position: { ...c.ship.position }, color });
    }
    if (!full || this.stage !== 'fight' || !this.exposed) return;
    this.shine(c.ship.position, this.hullPoint(c.ship.position), color, 'siphon', 0.45, c.human ? 1.7 : 1);
    this.hurtBoss(c, STORM.catch.back, c.ship.position, 1, c.human);
  }

  private missed(c: Crew, side: Side, damage: number, from: Spot, tone: Tone) {
    const tune = this.tuneOf(c);
    tune.missed++;
    tune.streak = Math.floor(tune.streak / 2);
    this.hurt(c, damage, from, { heavy: true, avoidable: true });
    if (c.down !== null) return;
    c.scorch[side] = { stacks: Math.min(RULES.scorch.max, c.scorch[side].stacks + 1), left: RULES.scorch.time };
    if (!c.human) return;
    this.float(c.ship.position, `${tone === 'gold' ? 'Gold' : 'Violet'} needed`, 'note', TONE_COLOR[tone]);
    soundManager.playDiscord();
  }

  // ---------------------------------------------------------------- Ondrith's attacks

  protected begin(power: Power) {
    if (this.grounded > 0) return;
    const def = POWERS[power];
    const cast: StormCast = { id: ++this.serial, power, total: def.time, age: 0, acting: false, done: false, marks: [], hits: 0, tones: [], beats: [], spot: { x: 0, z: 0 }, held: 0 };
    if (power === 'song') {
      const { notes, gap: same, turn } = STORM.song;
      cast.tones = this.sung++ ? this.compose(notes[this.phase]) : ['gold', 'violet', 'gold'];
      cast.beats = this.beatsOf(cast.tones, same[this.phase], turn[this.phase]);
      cast.tones.forEach((tone, i) => this.notes.push({ id: ++this.serial, in: def.time + cast.beats[i], tone, echo: null, cast: cast.id }));
    } else if (power === 'bite') {
      cast.tones = this.compose(STORM.bite.hits);
      if (new Set(cast.tones).size < 2) cast.tones[1] = other(cast.tones[1]);
      cast.beats = this.beatsOf(cast.tones, STORM.bite.gap, STORM.bite.turn);
    } else if (power === 'wire') {
      cast.marks = this.pick(2);
      if (cast.marks.length < 2) return;
      cast.marks.forEach((c, i) => !c.human && this.tell(c, cast.marks[1 - i].human ? 'We’re wired. Take one side, I’ll take the other' : 'Wired, going to the other side'));
    } else if (power === 'breach') {
      cast.marks = this.pick(1);
      if (!cast.marks.length) return;
      cast.spot = { ...this.boss.position };
      this.minions.forEach((m) => (m.lured = null));
    }
    this.casts.push(cast);
    this.teach(power);
    soundManager.playCastWarning(power === 'song' || cast.marks.includes(this.player) || (power === 'bite' && this.focus === this.player));
  }

  /** Ships for an attack, the tank only if there is nobody else. The player gets a little more to do. */
  private pick(count: number): Crew[] {
    const able = this.alive().filter((c) => c !== this.focus);
    return (able.length >= count ? able : this.alive()).map((c) => ({ c, luck: Math.random() + (c.human ? 0.22 : 0) })).sort((a, b) => b.luck - a.luck).slice(0, count).map((e) => e.c);
  }

  private runCast(cast: StormCast, dt: number) {
    if (cast.done) return;
    cast.age += dt;
    const now = cast.age - cast.total;
    cast.acting = now >= 0;
    if (cast.power === 'song') {
      cast.hits = cast.beats.filter((at) => at <= now).length;
      cast.done = now > cast.beats[cast.beats.length - 1] + 0.6;
    } else if (cast.power === 'bite') {
      if (this.snapIn(cast) <= 0) this.snap(cast);
    } else if (cast.power === 'wire') this.runWire(cast, dt);
    else if (cast.power === 'breach') this.runBreach(cast, dt);
    else if (now >= 0) {
      this.launchEchoes();
      cast.done = true;
    }
  }

  private snap(cast: StormCast) {
    const { caught, damage, hits } = STORM.bite;
    const { boss, focus } = this;
    const tone = cast.tones[cast.hits++];
    if (cast.hits >= hits) cast.done = true;
    soundManager.playSnap();
    this.alive().filter((c) => this.inJaws(c.ship.position)).forEach((c) => {
      const side = sideToward(c.ship, boss.position);
      this.shine(this.hullPoint(c.ship.position), c.ship.position, TONE_COLOR[tone], 'obliteration', 0.4, 1.3);
      if (c.brace && c.brace.age < SKILL.brace.perfect && TONE_OF[side] === tone) return this.throwBack(c, side);
      if (c.safe > 0) return this.hurt(c, 1, boss.position, { heavy: true });
      if (TONE_OF[side] !== tone) return this.missed(c, side, damage, boss.position, tone);
      this.hurt(c, caught, boss.position, { heavy: true, avoidable: c !== focus });
      if (c.down === null) this.caught(c, side, boss.position, false);
    });
  }

  /** Braced at the last moment with the right colour: nothing gets through and the head takes the blow. */
  private throwBack(c: Crew, side: Side) {
    const arc = c.ship.shields[side];
    arc.current = Math.min(arc.max, arc.current + arc.max * SKILL.brace.refill);
    c.tally.perfect++;
    c.wait[1] = Math.min(c.wait[1], 1.3);
    this.shine(c.ship.position, this.hullPoint(c.ship.position), '#ffe9a8', 'phaser', 0.5, 2.4);
    this.engine.emitEffect({ kind: 'bloom', position: { ...c.ship.position }, color: '#ffe9a8', size: 7 });
    this.caught(c, side, this.boss.position, false);
    if (c.human) {
      this.float(c.ship.position, 'Perfect!', 'crit', '#ffe9a8');
      soundManager.playPerfect();
    }
    this.hurtBoss(c, SKILL.brace.counter, c.ship.position, 1, true);
  }

  private runWire(cast: StormCast, dt: number) {
    const [a, b] = cast.marks;
    if (a.down !== null || b.down !== null) {
      cast.done = true;
      return;
    }
    const through = this.crosses(cast) && this.exposed;
    this.holdBeam(`wire_${cast.id}`, { color: through ? '#fff2b0' : POWERS.wire.color, style: 'siphon', thickness: 1.1 }, () => a.ship.position, () => b.ship.position);
    cast.held = Math.max(0, cast.held + (through ? dt : -dt * 0.5));
    if (cast.held >= STORM.wire.hold) {
      cast.done = true;
      this.counts.shocks++;
      soundManager.playThunder();
      this.engine.emitEffect({ kind: 'bloom', position: { ...this.boss.position, y: 1 }, color: '#bfe9ff', size: 12 });
      if (!cast.marks.includes(this.player)) this.float(this.boss.position, 'Shocked', 'crit', '#bfe9ff');
      this.stagger = Math.max(this.stagger, 1.4);
      cast.marks.forEach((c) => this.hurtBoss(c, STORM.wire.shock, c.ship.position, 1, true));
    } else if (cast.age >= cast.total) {
      cast.done = true;
      this.counts.zapped++;
      soundManager.playThunder();
      cast.marks.forEach((c) => {
        this.engine.emitEffect({ kind: 'bloom', position: { ...c.ship.position }, color: POWERS.wire.color, size: 7 });
        this.hurt(c, STORM.wire.damage, null, { heavy: true, avoidable: true });
      });
    }
  }

  private runBreach(cast: StormCast, dt: number) {
    const { dive, lock, radius, damage, winded } = STORM.breach;
    const { position, rotation } = this.boss;
    const [target] = cast.marks;
    const left = cast.total - cast.age;
    this.depth = clamp(cast.age / dive, 0, 1);
    if (left > lock && target.down === null) cast.spot = { x: target.ship.position.x, z: target.ship.position.z };
    if (cast.age > dive * 0.6) {
      const far = gap(position, cast.spot);
      const way = bearing(position, cast.spot);
      if (far > 4) rotation.y = wrap(rotation.y + clamp(wrap(way - rotation.y), -1.75 * dt, 1.75 * dt));
      const by = Math.min(far, (far / Math.max(0.2, left)) * 1.4 * dt);
      position.x += Math.sin(way) * by;
      position.z += Math.cos(way) * by;
    }
    if (left > 0) return;
    cast.done = true;
    this.depth = 0;
    this.winded = winded;
    this.surface(cast.spot, radius, damage);
  }

  private launchEchoes() {
    const { count, orbit, hull } = STORM.echoes;
    const flying = this.minions.filter((m) => m.flying).length;
    const free = this.minions.filter((m) => !m.flying).slice(0, Math.max(0, count[this.phase] - flying));
    const turn = Math.random() * 6.28;
    free.forEach((m, i) => {
      const at = polar(turn + (i / Math.max(1, free.length)) * Math.PI * 2, orbit);
      Object.assign(m, { flying: true, slow: 0, lured: null, age: 0 });
      m.ship.isDestroyed = false;
      m.ship.hull = m.ship.maxHull = hull * this.level.hull;
      Object.assign(m.ship.position, { x: at.x, y: 0, z: at.z });
      this.engine.emitEffect({ kind: 'warpIn', position: { ...at, y: 0 }, color: POWERS.echoes.color });
    });
  }

  private runEchoes(dt: number) {
    this.minions.forEach((m) => {
      if (!m.flying) return;
      m.age += dt;
      m.slow = Math.max(0, m.slow - dt);
      if (m.lured?.down !== null) m.lured = null;
      const { position } = m.ship;
      const goal = m.lured?.ship.position;
      if (!goal) return;
      const way = bearing(position, goal);
      const by = STORM.echoes.speed * (m.slow > 0 ? 0.3 : 1) * dt;
      position.x += Math.sin(way) * by;
      position.z += Math.cos(way) * by;
      if (gap(position, goal) > 6) return;
      this.hurt(m.lured!, STORM.echoes.blast, position, { heavy: true });
      this.endMinion(m, true);
    });
  }

  private fireBolts(dt: number) {
    const { focus } = this;
    this.boltIn -= dt;
    this.volleyIn -= dt;
    if (focus && this.boltIn <= 0) {
      // Without a tank to hold it off, it tears the others apart
      this.boltIn = STORM.bolt.every[this.phase] * (focus.kit.role === 'tank' ? 1 : 0.5);
      this.shoot(null, focus.ship, 'bolt', STORM.bolt.damage[this.phase], 75, '#8fdcff');
    }
    if (this.volleyIn > 0) return;
    this.volleyIn = STORM.volley.every[this.phase];
    this.alive().filter((c) => c !== focus).sort(() => Math.random() - 0.5).slice(0, STORM.volley.ships[this.phase]).forEach((c) => this.shoot(null, c.ship, 'bolt', STORM.volley.damage[this.phase], 58, '#8fdcff'));
  }

  /** After a while the storm itself wears everybody down. */
  private finale(dt: number) {
    const { pulse } = STORM.finale;
    const patience = STORM.finale.patience * Math.max(1, this.level.hull); // more hull, more time
    if (this.since < patience) return;
    this.pulseIn -= dt;
    if (this.pulseIn > 0) return;
    this.pulseIn = 4;
    soundManager.playThunder();
    this.alive().forEach((c) => this.hurt(c, pulse * (1 + (this.since - patience) / 9), null, { heavy: true }));
  }

  // ---------------------------------------------------------------- The deep: four beacons drag it back up

  private beginDeep() {
    this.casts.forEach((cast) => (cast.done = true));
    this.casts.forEach((cast) => this.dropBeam(`wire_${cast.id}`));
    this.casts = [];
    this.notes = [];
    this.waves = [];
    this.minions.forEach((m) => m.flying && this.endMinion(m, true));
    this.stagger = this.grounded = this.winded = 0;
    this.called = null;
    const index = this.phase;
    this.phase++;
    this.lastPair = this.markNow = null;
    SIDES.forEach((side) => this.restore(side));
    this.enter('special');
    const first = Math.random() < 0.5;
    const me = this.player.ship.position;
    this.beacons.forEach((b, i) => Object.assign(b, { charge: 0, tone: (i % 2 === 0) === first ? 'gold' : 'violet', flipped: false }));
    const goal = this.beacons.reduce((best, b, i) => (gap(this.beaconAt(b), me) < gap(this.beaconAt(this.beacons[best]), me) ? i : best), 0);
    this.deep = { index, age: 0, strike: null, breachIn: 5, hole: null, goal };
    this.announce('Ondrith dives', 'Charge the four beacons to drag it back up', '#8fe0ff', 4.5);
    this.say(index ? 'Beacons again, one each!' : 'One of us to each beacon!');
    soundManager.playHorn();
  }

  private runDeep(dt: number) {
    const deep = this.deep!;
    const { time, more, breach, warning, radius, damage, patience, press, strike } = STORM.deep;
    deep.age += dt;
    this.depth = Math.min(1, this.depth + dt / 1.4);
    if (deep.strike !== null) {
      deep.strike += dt;
      Object.assign(this.boss.position, { x: this.boss.position.x * (1 - 2 * dt), z: this.boss.position.z * (1 - 2 * dt) });
      if (deep.strike >= strike) this.endDeep();
      return;
    }
    this.beacons.forEach((b) => {
      if (b.charge >= 1) return;
      const at = this.beaconAt(b);
      const feeding = this.alive().filter((c) => this.feeds(c, b));
      feeding.forEach((c) => this.holdBeam(`feed_${c.ship.id}`, { color: TONE_COLOR[b.tone], style: 'shield', thickness: 0.7 }, () => c.ship.position, () => at));
      if (!feeding.length) return;
      b.charge = Math.min(1, b.charge + (dt / time) * (1 + more * (feeding.length - 1)));
      if (!b.flipped && b.charge >= 0.5) {
        // Halfway it wants the other colour
        b.flipped = true;
        b.tone = other(b.tone);
        soundManager.playTone(b.tone === 'gold', true);
      }
      if (b.charge < 1) return;
      this.engine.emitEffect({ kind: 'bloom', position: { ...at, y: 2 }, color: '#bfe9ff', size: 9 });
      soundManager.playPickup();
    });
    this.crew.forEach((c) => !this.beacons.some((b) => b.charge < 1 && c.down === null && this.feeds(c, b)) && this.dropBeam(`feed_${c.ship.id}`));

    // Its shadow hunts for ships
    const { position, rotation } = this.boss;
    if (!deep.hole && (deep.breachIn -= dt) <= 0) {
      const target = this.alive()[Math.floor(Math.random() * this.alive().length)];
      if (target) deep.hole = { at: { x: target.ship.position.x, z: target.ship.position.z }, target, left: warning };
      if (target?.human) soundManager.playCastWarning(true);
    }
    const goal = deep.hole?.at ?? polar(this.time * 0.35, 40);
    const far = gap(position, goal);
    const way = bearing(position, goal);
    if (far > 3) rotation.y = wrap(rotation.y + clamp(wrap(way - rotation.y), -1.5 * dt, 1.5 * dt));
    const by = Math.min(far, 38 * dt);
    position.x += Math.sin(way) * by;
    position.z += Math.cos(way) * by;
    if (deep.hole) {
      deep.hole.left -= dt;
      if (deep.hole.left > 1.5 && deep.hole.target.down === null) deep.hole.at = { x: deep.hole.target.ship.position.x, z: deep.hole.target.ship.position.z };
      if (deep.hole.left <= 0) {
        this.surface(deep.hole.at, radius, damage);
        deep.hole = null;
        deep.breachIn = breach;
      }
    }
    if (deep.age > patience) this.alive().forEach((c) => this.hurt(c, press * (1 + (deep.age - patience) / 8) * dt, null));

    if (this.beacons.some((b) => b.charge < 1)) return;
    deep.strike = 0;
    deep.hole = null;
    this.crew.forEach((c) => this.dropBeam(`feed_${c.ship.id}`));
    this.announce('The beacons answer', 'Get ready, it comes up in the middle', '#ffe6a8', 2);
    soundManager.playHorn();
  }

  private endDeep() {
    const { index } = this.deep!;
    this.deep = null;
    this.depth = 0;
    this.enter('fight');
    this.restartScript();
    this.surface({ x: 0, z: 0 });
    this.beacons.forEach((b) => {
      const at = this.beaconAt(b);
      this.engine.beamEffects.push({
        id: `raid_beam_${++this.serial}`, sourcePos: { ...at, y: 9 }, targetPos: { x: 0, y: 2, z: 0 }, color: '#bfe9ff', thickness: 1.5, duration: 0.9, maxDuration: 0.9, style: 'siphon',
      });
    });
    this.ground(STORM.grounded.time);
    this.announce('Dragged up and stunned!', index ? 'Now the storm pulls you along. End its song' : 'Strike it now. It will sing longer, and with echoes', '#ffd76a', 4);
  }

  // ---------------------------------------------------------------- The end

  /** The harness falls off. Nobody wanted to kill it. */
  private win() {
    this.boss.hull = 0;
    this.enter('won');
    this.casts = [];
    this.notes = [];
    this.waves = [];
    this.grounded = this.stagger = 0;
    this.beams.clear();
    this.engine.beamEffects.length = 0;
    this.minions.forEach((m) => m.flying && this.endMinion(m, true));
    this.shots = this.shots.filter((s) => s.kind !== 'bolt');
    SIDES.forEach((side) => {
      Object.assign(this.boss.shields[side], { current: 0, max: 0 });
      const at = this.hullPoint(this.stand(side));
      this.engine.emitEffect({ kind: 'explosion', position: { ...at, y: 1 }, size: 9 });
    });
    soundManager.playGiantExplosion();
    this.announce('The storm falls silent', 'Ondrith is free', '#ffe6a8', 6);
    this.say('It’s free. Look at it go!');
    this.crew.forEach((c) => c.down !== null && this.revive(c, polar(bearing(CENTRE, this.player.ship.position) + roll(-0.4, 0.4), 80)));
  }
}
