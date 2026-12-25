import * as THREE from 'three';
import { lightZone } from '../../../fx/zones';
import type { ShipEntity } from '../../../types';
import { BEARING, Side, SIDES } from '../../raid/crewData';
import { bearing, clamp, polar, Spot, wrap } from '../../raid/space';
import { colour, ease, GROUND, RaidStage } from '../../raid/view/RaidStage';
import type { SingingStormRaid } from '../SingingStormRaid';
import { POWERS, STORM, Tone, TONE_COLOR, TONE_OF } from '../stormData';
import { StormLabels } from './StormLabels';
import { buildBeacon, OndrithParts } from './stormModels';
import { StormSky, WAVES } from './StormSky';

const TONE: Record<Tone, number> = { gold: colour(TONE_COLOR.gold), violet: colour(TONE_COLOR.violet) };
const WATER = colour(POWERS.breach.color);
const WIRE = colour(POWERS.wire.color);
/** Seconds that the jump out of the clouds takes. */
const LEAP = 1.5;
/** Arcs that close in on the own ship, one for each wave that is on its way. */
const COMING = 4;
const LOOK_AHEAD = 2.6;

/** Draws what only the Singing Storm has: the eye of the storm, Ondrith, the waves and the beacons. */
export class StormView extends RaidStage<SingingStormRaid> {
  private readonly sky = new StormSky();
  protected readonly labels = new StormLabels();
  private readonly lamp = new THREE.HemisphereLight(0xc4e4ee, 0x2c4a5c, 2.1);
  private readonly shine = new THREE.PointLight(0x9fe8ff, 0, 0, 1.5);

  private readonly walls = Array.from({ length: WAVES }, () => this.waveWall());
  private readonly arcs = SIDES.map((side) => (TONE_OF[side] === 'gold' ? [this.sector(8.0, 9.2, 0.68)] : [this.sector(8.0, 8.4, 0.68), this.sector(8.8, 9.2, 0.68)]));
  private readonly coming = Array.from({ length: COMING }, () => ({ gold: [this.sector(0.9, 1, 0.42)], violet: [this.sector(0.9, 0.93, 0.42), this.sector(0.965, 1, 0.42)] }));
  private readonly jaws = this.sector(20, STORM.bite.reach, STORM.bite.half);
  private readonly hole = this.circle(STORM.breach.radius);
  private readonly holeTimer = this.circle(STORM.breach.radius);
  private readonly far = this.circle(6);
  private readonly answers = Array.from({ length: STORM.echoes.most }, () => this.sector(STORM.echoes.reach - 0.8, STORM.echoes.reach, Math.PI));
  private readonly pads = [0, 1, 2, 3].map(() => ({ rim: this.circle(STORM.deep.near), full: this.circle(STORM.deep.near), fork: buildBeacon() }));

  private readonly open: Record<Side, number> = { front: 0, port: 0, back: 0, starboard: 0 };
  private jaw = 0;
  private below = 1;
  private turned = 0;
  private lastYaw = 0;
  private struck = 0;
  /** The beacons wait below the clouds until they are needed. */
  private risen = 0;

  constructor(scene: THREE.Scene, container: HTMLElement, raid: SingingStormRaid) {
    super(scene, container, raid);
    this.plainRing = false;
    this.turnLimit = 2.6;
    this.group.add(this.sky.group, this.lamp, this.shine, ...this.walls.map((w) => w.mesh), ...this.pads.map((p) => p.fork.group));
    this.pads.forEach((pad, i) => {
      const { x, z } = raid.beaconAt(raid.beacons[i]);
      pad.fork.group.position.set(x, 0, z);
      pad.fork.group.rotation.y = raid.beacons[i].angle;
      [pad.rim, pad.full].forEach((mesh) => mesh.position.set(x, GROUND, z));
    });
    this.ready();
  }

  protected focus(): Spot {
    const { raid } = this;
    const beacon = raid.goalBeacon;
    if (beacon) return raid.beaconAt(beacon);
    return raid.deep ? { x: 0, z: 0 } : raid.boss.position;
  }

  // ---------------------------------------------------------------- Ships

  protected poseEnemy(ship: ShipEntity, model: THREE.Group): boolean {
    const { raid } = this;
    if (ship === raid.boss) {
      this.poseBoss(model);
      return true;
    }
    const echo = raid.minions.find((m) => m.ship === ship);
    if (!echo) return false;
    model.visible = echo.flying;
    const note = raid.notes.find((n) => n.echo === echo);
    const ring = note ? 1 + 0.25 * Math.max(0, 1 - note.in * 1.4) : 1;
    model.position.set(ship.position.x, 1 + Math.sin(raid.time * 1.4 + echo.age) * 0.7, ship.position.z);
    model.rotation.y = raid.time * 0.5 + echo.age;
    model.rotation.z = Math.sin(raid.time * 1.9 + echo.age) * 0.09;
    model.scale.setScalar(Math.min(1, 0.05 + echo.age * 1.5) * ring);
    const glow = (model.getObjectByName('glow') as THREE.Mesh | undefined)?.material as THREE.MeshBasicMaterial | undefined;
    if (glow) this.tint(glow, note?.tone ?? null, note ? 1.3 : 0.7);
    return true;
  }

  private tint(material: THREE.MeshBasicMaterial, tone: Tone | null, light: number) {
    material.color.setHex(tone ? TONE[tone] : 0xa9dfe8).multiplyScalar(light);
  }

  private poseBoss(model: THREE.Group) {
    const { raid, dt } = this;
    const { boss } = raid;
    const parts = model.userData.parts as OndrithParts;
    const won = raid.stage === 'won';
    const stunned = raid.grounded > 0;
    const { x, z, y } = boss.position;

    // Up through the clouds in a curve, nose first
    this.below += (raid.depth - this.below) * ease(raid.depth > this.below ? 5 : 14, dt);
    const leap = raid.leapt < LEAP && !won ? raid.leapt / LEAP : 1;
    const high = Math.sin(leap * Math.PI) * 15;
    model.rotation.order = 'YXZ';
    const breath = Math.sin(raid.time * 0.7) * 0.5;
    model.position.set(x, won ? 1.5 + y : 1.5 + breath + high - 27 * this.below - (stunned ? 1.6 : 0), z);
    model.rotation.y = boss.rotation.y;
    const climb = won ? clamp((raid.since - 2.2) / 3, 0, 1) * 0.28 : 0;
    const pitch = Math.cos(leap * Math.PI) * (leap < 1 ? 0.62 : 0) + climb - Math.sin(Math.min(1, this.below) * Math.PI) * 0.4;
    model.rotation.x += (-pitch - model.rotation.x) * ease(9, dt);

    const turning = clamp(wrap(boss.rotation.y - this.lastYaw) / Math.max(dt, 0.001), -1.5, 1.5);
    this.lastYaw = boss.rotation.y;
    this.turned += (turning - this.turned) * ease(3, dt);
    model.rotation.z += ((stunned ? 0.22 : 0) - this.turned * 0.22 - model.rotation.z) * ease(4, dt);
    parts.swim.uTurn.value = -this.turned;
    const lively = stunned ? 0.25 : won ? 2.2 : raid.casts.some((k) => k.power === 'bite') ? 2.6 : 1.5;
    parts.swim.uSwim.value += dt * lively;
    parts.swim.uFlap.value += ((stunned ? 0.35 : won ? 1.6 : 1) - parts.swim.uFlap.value) * ease(2, dt);

    // The mouth: open while it sings, wide before a bite
    const song = raid.casts.find((k) => k.power === 'song');
    const bite = raid.casts.find((k) => k.power === 'bite');
    const next = raid.notes.find((n) => !n.echo);
    const snap = bite && !bite.done ? bite.total + bite.hits * STORM.bite.gap - bite.age : 9;
    const gape = bite ? (snap < 0.16 ? 0 : snap < 1.2 ? 0.62 : 0.3) : song && song.age > 0.8 ? 0.2 + 0.26 * Math.max(0, 1 - Math.abs(next?.in ?? 9) * 1.5) : won ? 0.16 + 0.12 * Math.sin(raid.time * 1.1) : 0.03;
    this.jaw += (gape - this.jaw) * ease(bite && snap < 0.16 ? 40 : 9, dt);
    parts.jaw.rotation.x = this.jaw;

    // The sails take the colour of the next note before the wave starts
    const tone = bite ? bite.tones[bite.hits] ?? null : next && next.in < 1.7 ? next.tone : null;
    const near = bite ? clamp(1 - snap / 1.5, 0, 1) : next ? clamp(1 - next.in / 1.7, 0, 1) : 0;
    this.tint(parts.sails, tone, stunned ? 0.06 : tone ? 0.35 + 0.75 * near : 0.24 + 0.05 * Math.sin(raid.time * 1.6));
    this.tint(parts.freckles, null, stunned ? 0.35 + 0.3 * Math.random() : won ? 1.5 : 0.95 + 0.2 * Math.sin(raid.time * 1.6));
    if (won) parts.sails.color.setRGB(0.85, 0.62, 0.32);

    SIDES.forEach((side) => {
      const plate = parts.plates[side];
      const face = raid.faces[side];
      this.open[side] += ((face.broken || won ? 1 : 0) - this.open[side]) * ease(face.broken ? 9 : 4, dt);
      const wide = this.open[side];
      const s = side === 'port' ? 1 : -1;
      const fall = won ? Math.max(0, raid.since - (side === 'front' ? 0.5 : side === 'back' ? 0.9 : side === 'port' ? 0.2 : 0.7)) : 0;
      if (side === 'front') plate.position.set(0, 3.4 * wide, 1.5 * wide), plate.rotation.x = -0.3 * wide;
      else if (side === 'back') plate.position.set(0, 2.2 * wide, -1.5 * wide), plate.rotation.x = 0.13 * wide;
      else plate.position.set(s * 3.2 * wide, -0.6 * wide, 0), plate.rotation.z = -s * 0.42 * wide;
      plate.position.y -= fall * fall * 9;
      plate.rotation.y = fall * 0.5 * s;
      plate.visible = fall < 3.2;
      const called = raid.mark === side && raid.stage === 'fight';
      this.tint(parts.gems[side], TONE_OF[side], face.broken || won ? 0.08 : called ? 1.1 + 0.5 * Math.sin(raid.time * 5) : 0.8);
    });
    const drop = won ? Math.max(0, raid.since - 1.1) : 0;
    parts.straps.position.y = -drop * drop * 9;
    parts.straps.visible = drop < 3.2;

    this.freed = won ? clamp((raid.since - 1.6) / 5, 0, 1) : 0;
    this.shine.position.set(x, 9 + model.position.y, z);
    const light = stunned ? 240 + 200 * Math.random() : tone ? 120 + 320 * near : 90;
    this.shine.color.setHex(tone ? TONE[tone] : stunned ? 0xffe0a0 : 0x9fe8ff);
    this.shine.intensity += (light * (1 - Math.min(1, this.below)) - this.shine.intensity) * ease(10, dt);
  }

  // ---------------------------------------------------------------- Ground

  protected draw(dt: number, camera: THREE.PerspectiveCamera) {
    const { raid, sky } = this;
    const dawn = this.freed * this.freed * (3 - 2 * this.freed);
    sky.update(dt, raid.stage === 'won' ? 0 : 1 + raid.phase * 0.7);
    sky.dawn.value = dawn;
    sky.gloom.value += ((raid.deep ? 1 : 0) - sky.gloom.value) * ease(2, dt);
    this.lamp.intensity = 2.1 + 1.3 * dawn - 0.5 * sky.gloom.value;
    this.lamp.color.setHex(0xc4e4ee).lerp(new THREE.Color(0xffe2b8), dawn);
    // Lightning when it is dragged up, or shocked
    const now = raid.counts.grounded + raid.counts.shocks;
    if (now > this.struck) sky.strike(this.yaw + (Math.random() - 0.5) * 0.5, 1.5);
    this.struck = now;
    this.drawGround();
    this.drawWaves();
    this.drawBeacons(camera);
    this.drawAttacks();
    this.drawColours();
  }

  private drawGround() {
    const { raid } = this;
    const { ground } = this.sky;
    const { position, rotation } = raid.boss;
    const fight = raid.stage === 'fight';
    ground.uEdge.value = raid.edge;
    ground.uBoss.value.set(position.x, position.z, Math.sin(rotation.y), Math.cos(rotation.y));
    ground.uBelow.value = clamp(this.below, 0, 1);
    ground.uMark.value = fight && raid.exposed && raid.mark ? SIDES.indexOf(raid.mark) : -1;
    ground.uGrounded.value = raid.grounded > 0 ? 1 : 0;
    const current = raid.phase === 2 && fight ? 1 : 0;
    ground.uCurrent.value += (current - ground.uCurrent.value) * ease(1, this.dt);
    SIDES.forEach((side, i) => {
      const { current: now, max } = raid.boss.shields[side];
      const ends = raid.grounded || raid.faces[side].left;
      ground.uStrength.value.setComponent(i, raid.stage === 'won' ? 0 : now / (max || 1));
      ground.uOpen.value.setComponent(i, fight ? this.open[side] * (ends < 2.5 ? 0.65 + 0.35 * Math.sin(raid.time * 12) : 1) : raid.stage === 'won' ? 1 - Math.min(1, raid.since) : 0);
    });
    if (raid.stage === 'won') ground.uBelow.value = 0;
  }

  private drawWaves() {
    const { raid } = this;
    this.walls.forEach(({ mesh, uniforms }, i) => {
      const wave = raid.waves[i];
      const slot = this.sky.ground.uWaves.value[i];
      mesh.visible = !!wave;
      if (!wave) return void (slot.w = 0);
      const strength = clamp((wave.reach - wave.radius) / 8, 0, 1) * clamp((wave.radius - 2) / 8, 0.2, 1);
      slot.set(wave.x, wave.z, wave.radius, strength * (wave.tone === 'gold' ? 1 : -1));
      mesh.position.set(wave.x, GROUND, wave.z);
      mesh.scale.set(wave.radius, 1, wave.radius);
      uniforms.uColour.value.setHex(TONE[wave.tone]);
      uniforms.uLight.value = strength;
      uniforms.uRound.value = wave.radius;
      uniforms.uViolet.value = wave.tone === 'violet' ? 1 : 0;
    });
  }

  private drawBeacons(camera: THREE.PerspectiveCamera) {
    const { raid } = this;
    const { deep } = raid;
    this.risen += ((deep || raid.leapt < 3 && raid.phase > 0 && raid.since < 3 ? 1 : 0) - this.risen) * ease(2.2, this.dt);
    this.pads.forEach(({ rim, full, fork }, i) => {
      const beacon = raid.beacons[i];
      const wanted = !!deep && deep.strike === null;
      const mine = raid.goalBeacon === beacon;
      const done = beacon.charge >= 1;
      rim.visible = full.visible = wanted;
      const color = done ? 0x8fe8ff : TONE[beacon.tone];
      if (wanted) {
        lightZone(rim, color, mine ? 0.22 : 0.1, mine ? 1 : 0.55, mine && !done);
        full.scale.setScalar(Math.max(0.02, beacon.charge));
        lightZone(full, color, 0.5, 0.6, false);
      }
      fork.group.position.y = -34 * (1 - this.risen);
      // Never right in front of the camera
      fork.group.visible = this.risen > 0.02 && camera.position.distanceTo(fork.group.position) > 38;
      const light = deep ? (deep.strike !== null || done ? 1.8 : 0.9 + 0.35 * Math.sin(raid.time * 5 + i)) : 0.25;
      fork.light.color.setHex(deep ? color : 0x8fc9d6).multiplyScalar(light);
    });
  }

  private drawAttacks() {
    const { raid } = this;
    const { boss, player } = raid;
    const bite = raid.casts.find((k) => k.power === 'bite');
    const snap = bite ? bite.total + bite.hits * STORM.bite.gap - bite.age : 9;
    this.jaws.visible = !!bite;
    if (bite) {
      const near = clamp(1 - snap / STORM.bite.gap, 0, 1);
      this.jaws.position.set(boss.position.x, GROUND, boss.position.z);
      this.jaws.rotation.y = boss.rotation.y;
      lightZone(this.jaws, TONE[bite.tones[bite.hits] ?? 'gold'], 0.16 + 0.55 * near, 0.5 + 0.5 * near, true);
    }
    this.drawBrace(snap, bite ? TONE[bite.tones[bite.hits] ?? 'gold'] : 0xffffff);

    const breach = raid.casts.find((k) => k.power === 'breach');
    const hole = raid.deep?.hole;
    const spot = breach?.spot ?? hole?.at;
    const shown = !!spot && (!breach || breach.age > STORM.breach.dive * 0.7);
    this.hole.visible = this.holeTimer.visible = shown;
    if (shown) {
      const radius = breach ? STORM.breach.radius : STORM.deep.radius;
      const left = breach ? breach.total - breach.age : hole!.left;
      const fixed = left < (breach ? STORM.breach.lock : 1.5);
      const part = clamp(1 - left / STORM.breach.lock, 0, 1);
      this.hole.position.set(spot!.x, GROUND, spot!.z);
      this.holeTimer.position.set(spot!.x, GROUND + 0.05, spot!.z);
      this.hole.scale.setScalar(radius / STORM.breach.radius);
      this.holeTimer.scale.setScalar(Math.max(0.02, (fixed ? part : 0.02) * (radius / STORM.breach.radius)));
      lightZone(this.hole, WATER, fixed ? 0.45 + 0.35 * part : 0.16, fixed ? 1.1 : 0.55, true);
      lightZone(this.holeTimer, 0xdff6ff, 0.12, 0.9, false);
    }

    // Where the other end of the live wire belongs
    const wire = raid.casts.find((k) => k.power === 'wire' && k.marks.includes(player));
    this.far.visible = !!wire && !raid.crosses(wire);
    if (this.far.visible) {
      const partner = wire!.marks.find((c) => c !== player)!;
      const way = polar(bearing(partner.ship.position, boss.position), 38);
      this.far.position.set(boss.position.x + way.x, GROUND, boss.position.z + way.z);
      lightZone(this.far, WIRE, 0.35, 1, true);
    }

    // How far the answer of an echo reaches
    this.answers.forEach((ring, i) => {
      const echo = raid.minions[i];
      const note = raid.notes.find((n) => n.echo === echo);
      ring.visible = echo.flying && !!note;
      if (!ring.visible) return;
      ring.position.set(echo.ship.position.x, GROUND, echo.ship.position.z);
      lightZone(ring, TONE[note!.tone], 0.1, 0.35, false);
    });
  }

  /** The own four sides in their colours, and an arc for each wave that closes in on the side that it will reach. */
  private drawColours() {
    const { raid } = this;
    const { player } = raid;
    const { ship } = player;
    const { x, z } = ship.position;
    const up = player.down === null;
    const list = up ? raid.coming(player, LOOK_AHEAD).slice(0, COMING) : [];
    const next = list[0];
    const beacon = raid.goalBeacon;
    const wanted = next?.tone ?? beacon?.tone ?? null;
    SIDES.forEach((side, i) => {
      const { current, max } = ship.shields[side];
      const tone = TONE_OF[side];
      const share = current / (max || 1);
      const lit = wanted === null ? 0.55 : wanted === tone ? 1.05 : 0.22;
      this.arcs[i].forEach((mesh) => {
        mesh.visible = up && raid.stage !== 'won';
        mesh.position.set(x, GROUND, z);
        mesh.rotation.y = ship.rotation.y + BEARING[side];
        lightZone(mesh, TONE[tone], (0.25 + 0.75 * share) * lit, lit * 0.8, false);
      });
    });
    this.coming.forEach((marker, i) => {
      const note = list[i];
      (['gold', 'violet'] as Tone[]).forEach((tone) => marker[tone].forEach((mesh) => {
        mesh.visible = note?.tone === tone;
        if (!mesh.visible) return;
        mesh.position.set(x, GROUND + 0.02, z);
        mesh.rotation.y = bearing(ship.position, note.from);
        mesh.scale.setScalar(9.8 + note.in * 10);
        const light = i ? 0.45 : 1.15;
        lightZone(mesh, TONE[tone], light, light, false);
      }));
    });
  }

  /** Low curtain of light that stands on a wave. */
  private waveWall() {
    const uniforms = { uColour: { value: new THREE.Color() }, uLight: { value: 0 }, uRound: { value: 1 }, uViolet: { value: 0 }, uTime: this.sky.time };
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 5.5, 96, 1, true).translate(0, 2.75, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms,
        vertexShader: /* glsl */ 'varying vec2 vAt; void main() { vAt = vec2(uv.x, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uColour;
          uniform float uLight, uRound, uViolet, uTime;
          varying vec2 vAt;
          void main() {
            float n = max(6.0, floor(uRound * 0.9));
            float part = abs(fract(vAt.x * n) - 0.5) * 2.0;
            // Gold has a smooth crest, violet stands in separate columns
            float high = mix(0.62 + 0.12 * sin(vAt.x * 6.2831853 * 9.0 + uTime * 3.0), 0.35 + 0.6 * part, uViolet);
            float body = smoothstep(high, 0.0, vAt.y);
            float light = body * body * 0.42 * mix(1.0, smoothstep(0.30, 0.42, part), uViolet);
            gl_FragColor = vec4(uColour * light * uLight, 1.0);
          }`,
      })
    );
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 6;
    return { mesh, uniforms };
  }
}
