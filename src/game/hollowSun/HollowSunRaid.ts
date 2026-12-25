/**
 * Rules of the Hollow Sun raid. Caldrith has four faces, one on each shield side, and each powers one attack.
 * Breaking a face cancels its attack and opens the hull behind it for a while. What all raids share is in raid/RaidBattle.ts.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { Difficulty, Role, RULES, Side, SIDES, SKILL } from '../raid/crewData';
import { Cast, Crew, Minion, perSide, RaidBattle } from '../raid/RaidBattle';
import type { GearBonus } from '../raid/raidRewards';
import { buildBoss, buildMinion } from '../raid/raidShips';
import { bearing, CENTRE, clamp, gap, polar, roll, sideToward, Spot, wrap } from '../raid/space';
import { think } from './crewMind';
import { BOSS_NAME, FACE_NAME, FACES, Power, POWERS, RAID, SCRIPT, sideOf } from './sunData';

export interface SunCast extends Cast<Power> {
  side: Side | null;
  spot: Spot;
  /** Of the first clock hand. */
  angle: number;
  direction: 1 | -1;
  struck: Map<string, number>;
}

export interface Moon { angle: number; state: 'away' | 'whole' | 'cracking' | 'gone'; timer: number }
export interface Burn { id: number; x: number; z: number; left: number; total: number }

export class HollowSunRaid extends RaidBattle<Power, SunCast> {
  readonly boss: ShipEntity;
  readonly minions: Minion[];
  readonly powers = POWERS;
  readonly moons: Moon[] = [
    { angle: 2.4, state: 'whole', timer: 0 },
    { angle: 4.5, state: 'away', timer: 0 },
  ];
  burns: Burn[] = [];
  eclipse: { index: number; age: number; lit: boolean; refuge: Moon; cracked: boolean } | null = null;
  readonly counts = { interrupted: 0, breaks: 0, soaked: 0, missed: 0, fed: 0 };

  protected readonly script = SCRIPT;
  protected readonly minionColor = POWERS.motes.color;
  private boltIn = 2;
  private volleyIn = 7;
  private pulseIn = 0;

  constructor(role: Role, difficulty: Difficulty, playerName = 'You', gear?: GearBonus) {
    super(role, difficulty, RAID.arena, playerName, gear);
    this.boss = buildBoss('caldrith', BOSS_NAME, 'boss_caldrith', RAID.hull * this.level.hull, RAID.face[0] * this.level.hull);
    this.boss.rotation.y = Math.PI;
    this.minions = Array.from({ length: 8 }, (_, i) => buildMinion(`mote_${i}`, 'Mote', 'raid_mote', RAID.motes.hull));
  }

  // ---------------------------------------------------------------- What the shared rules ask for

  protected moveWorld(dt: number) {
    this.moveMoons(dt);
    this.turnBoss(dt);
    if (this.stage === 'won') this.edge = Math.min(RAID.arena, this.edge + 45 * dt);
  }

  protected runFight(dt: number) {
    this.runBoss(dt);
    this.runMotes(dt);
    this.burnGround(dt);
  }

  protected open() {
    this.announce('Caldrith wakes', 'Break its faces to silence them, then strike the open side', '#ffcf70', 4);
  }

  protected think(c: Crew, dt: number) {
    think(this, c, dt);
  }

  protected keepClear(c: Crew) {
    this.keepOut(c, CENTRE, RAID.bossRadius);
    this.moons.forEach((m) => (m.state === 'whole' || m.state === 'cracking') && this.keepOut(c, this.moonAt(m), RAID.moon.radius + 4));
  }

  protected returnSpot(near: Crew | undefined): Spot {
    const angle = this.eclipse ? this.eclipse.refuge.angle : near ? bearing(CENTRE, near.ship.position) : Math.PI;
    return polar(angle, Math.min(86, this.edge - 12));
  }

  bossDistance(at: Spot) {
    return gap(at, CENTRE);
  }

  bossSide(at: Spot): Side {
    return sideToward(this.boss, at);
  }

  linedUp(from: Spot, nose: number) {
    const distance = gap(from, CENTRE);
    return distance < SKILL.spear.reach && Math.abs(wrap(bearing(from, CENTRE) - nose)) < SKILL.spear.half + Math.atan2(10, distance) * 0.6;
  }

  get exposed() {
    return !this.eclipse;
  }

  protected silent(power: Power, wait: number) {
    const side = sideOf(power);
    return !!side && this.faces[side].broken && this.faces[side].left > wait;
  }

  /** The shade of a moon is also a breather. */
  protected restful(c: Crew) {
    return !!this.eclipse?.lit && this.shaded(c.ship.position);
  }

  // ---------------------------------------------------------------- Questions about the battle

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

  soakers(cast: SunCast): number {
    return this.alive().filter((c) => gap(c.ship.position, cast.spot) < RAID.starfall.radius).length;
  }

  /** In the last phase everything comes faster and faster. */
  protected pace() {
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

  // ---------------------------------------------------------------- Every frame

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

  // ---------------------------------------------------------------- Damage to Caldrith

  protected hurtBoss(c: Crew, amount: number, from: Spot, faceBonus = 1, big = false) {
    if (this.stage !== 'fight') {
      if (big && c.human) this.float({ x: 0, z: 0 }, 'No effect', 'note', '#b9c6d6');
      return;
    }
    const { boss } = this;
    const side = this.bossSide(from);
    const face = this.faces[side];
    let damage = this.strength(c, amount) * (this.phase === 2 ? RAID.collapse.power : 1);
    const at = this.hullPoint(from);
    if (face.broken) {
      damage *= RAID.exposed.damage;
      boss.hull -= damage;
      if (big) this.engine.createImpactSparks(at, '#ffd76a', 22, 'hull');
    } else {
      damage *= faceBonus;
      const arc = boss.shields[side];
      arc.current -= damage;
      this.flashFace(side, at, big);
      if (big) this.engine.createImpactSparks(at, POWERS[FACES[side]].color, 16);
      if (arc.current <= 0) this.breakFace(side, c);
    }
    this.score(c, damage, at, big, face.broken);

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

  /** Where something coming from a spot strikes Caldrith. */
  protected hullPoint(from: Spot) {
    const side = this.bossSide(from);
    return { ...polar(bearing(CENTRE, from), this.faces[side].broken ? 14 : 21), y: 0.4 };
  }

  // ---------------------------------------------------------------- Caldrith's attacks

  private runBoss(dt: number) {
    if (this.eclipse) return this.runEclipse(dt);
    this.mendFaces(dt);
    this.stagger = Math.max(0, this.stagger - dt);
    if (!this.stagger) {
      this.runScript(dt);
      this.fireBolts(dt);
    }
    this.casts.forEach((cast) => this.runCast(cast, dt));
    this.casts = this.casts.filter((cast) => {
      if (cast.done) this.beams.forEach((_, key) => key.startsWith(`hand_${cast.id}_`) && this.dropBeam(key));
      return !cast.done;
    });
    if (this.phase === 2) this.collapse(dt);
  }

  protected begin(power: Power) {
    const side = sideOf(power);
    const def = POWERS[power];
    if (side && this.faces[side].broken) {
      this.float(polar(this.faceBearing(side), 24), `${def.name} silenced`, 'note', def.color);
      return;
    }
    const cast: SunCast = {
      id: ++this.serial, power, side, total: def.time, age: 0, acting: false, done: false, marks: [], spot: { x: 0, z: 0 },
      angle: 0, direction: Math.random() < 0.5 ? 1 : -1, hits: 0, struck: new Map(),
    };
    if (power === 'cinder') cast.marks = this.pickMarks();
    if (power === 'starfall') cast.spot = this.pickCircle();
    if (power === 'hands') cast.angle = bearing(CENTRE, this.focus?.ship.position ?? CENTRE) + Math.PI / 2;
    this.casts.push(cast);
    this.teach(power);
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

  private runCast(cast: SunCast, dt: number) {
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

  private strikeSunlance(cast: SunCast) {
    const { focus, boss } = this;
    const { damage, hits, reach } = RAID.sunlance;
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
      c.scorch[side] = { stacks: Math.min(RULES.scorch.max, stacks + 1), left: RULES.scorch.time };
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

  private dropStar(cast: SunCast) {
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
    const free = this.minions.filter((m) => !m.flying).slice(0, RAID.motes.count[this.phase]);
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
    this.minions.forEach((m) => {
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
        this.endMinion(m, true);
      } else if (!m.lured && gap(position, CENTRE) < RAID.bossRadius - 3) this.feed(m);
    });
  }

  private feed(m: Minion) {
    this.endMinion(m, false);
    this.counts.fed++;
    const broken = SIDES.filter((side) => this.faces[side].broken).sort((a, b) => this.faces[b].left - this.faces[a].left)[0];
    if (broken) this.restore(broken, 0.6);
    else SIDES.forEach((side) => (this.boss.shields[side].current = Math.min(this.boss.shields[side].max, this.boss.shields[side].current + this.boss.shields[side].max * 0.12)));
    this.boss.hull = Math.min(this.boss.maxHull * (this.phase ? RAID.gates[this.phase - 1] : 1), this.boss.hull + this.boss.maxHull * RAID.motes.heal);
    this.engine.emitEffect({ kind: 'mend', position: { ...m.ship.position }, color: POWERS.motes.color });
    this.float(m.ship.position, broken ? `The ${FACE_NAME[broken]} face is mended` : 'Caldrith is mended', 'note', POWERS.motes.color);
  }

  /** Blocked by a moon on the way out from Caldrith. */
  private moonBetween(at: Spot): boolean {
    const angle = bearing(CENTRE, at);
    return gap(at, CENTRE) > RAID.moon.orbit && this.moons.some((m) => (m.state === 'whole' || m.state === 'cracking') && Math.abs(wrap(angle - m.angle)) < RAID.eclipse.shade);
  }

  private sweep(cast: SunCast, dt: number, now: number) {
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
    this.minions.forEach((m) => m.flying && this.endMinion(m, true));
    this.stagger = 0;
    this.called = null;
    const index = this.phase;
    this.phase++;
    SIDES.forEach((side) => this.restore(side, 1));
    this.enter('special');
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
    this.restartScript();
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
    this.minions.forEach((m) => m.flying && this.endMinion(m, true));
    this.shots = this.shots.filter((s) => s.kind !== 'bolt');
    this.engine.emitEffect({ kind: 'explosion', position: { x: 0, y: 0, z: 0 }, size: 20, shipId: this.boss.id });
    this.announce('The sun is free', 'Caldrith has fallen', '#ffe6a8', 6);
    this.say('We did it!');
    this.crew.forEach((c) => c.down !== null && this.revive(c, polar(bearing(CENTRE, this.player.ship.position) + roll(-0.4, 0.4), 80)));
  }
}
