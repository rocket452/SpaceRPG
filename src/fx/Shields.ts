import * as THREE from 'three';
import type { ShieldArcKey, ShieldImpactEffect, ShipEntity } from '../types';
import { ShipModelBuilder } from '../game/shipModelBuilder';
import { approach, fxMaterial, InstancePool, NOISE } from './shared';

/** Order of the sides in the shader, a quarter turn apart. */
export const ARCS: ShieldArcKey[] = ['front', 'port', 'back', 'starboard'];
/** Height of the bubble against its width. */
const FLATTEN = 0.62;
/** Ondrith is long and flat: width and height of its bubble against its length. */
const LONG = [0.6, 0.24];
export const isLong = (ship: ShipEntity) => !!ship.twoTone && ship.raidRole === 'boss';
/** Width, height and length of the bubble as shares of its radius. */
export const shieldForm = (ship: ShipEntity): [number, number, number] => (isLong(ship) ? [LONG[0], LONG[1], 1] : [1, FLATTEN, 1]);
/** At or below this share a side counts as gone. The engine lets shots through at the same value. */
const GONE = 0.05;
const HITS = 4;
/** Added to the age of a hit for each side, so that the shader knows which plate was struck. */
const SIDE_STEP = 100;

const vertex = /* glsl */ `
attribute vec3 bary;
attribute vec4 c0, c1, c2;     // the three cell centres of this triangle, with a random number each
attribute vec4 a0;             // centre, radius
attribute vec4 a1;             // sine and cosine of the heading, kind, seed
attribute vec4 a2, a3, a4;     // per side: strength 0-1, struck 0-1, how much of it stands 0-1
attribute vec4 a5, a6, a7, a8; // hits: direction times force, age plus the side
varying vec3 vBary, vAt, vNormal2, vWorld;
flat varying vec4 vC0, vC1, vC2, vLevel, vStruck, vUp, vH0, vH1, vH2, vH3;
flat varying vec2 vKind;       // kind, see KIND, and seed
vec3 turn(vec3 p) { return vec3(p.x * a1.y + p.z * a1.x, p.y, p.z * a1.y - p.x * a1.x); }
void main() {
  vBary = bary; vC0 = c0; vC1 = c1; vC2 = c2;
  vLevel = a2; vStruck = a3; vUp = a4;
  vH0 = a5; vH1 = a6; vH2 = a7; vH3 = a8;
  vKind = a1.zw;
  vAt = position;
  vec3 form = a1.z > 2.5 ? vec3(${LONG[0].toFixed(2)}, ${LONG[1].toFixed(2)}, 1.0) : vec3(1.0, ${FLATTEN}, 1.0);
  vNormal2 = turn(normalize(position / form));
  vWorld = a0.xyz + turn(position * form) * a0.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const fragment = /* glsl */ `
uniform float uTime;
varying vec3 vBary, vAt, vNormal2, vWorld;
flat varying vec4 vC0, vC1, vC2, vLevel, vStruck, vUp, vH0, vH1, vH2, vH3;
flat varying vec2 vKind;
${NOISE}
float pick(vec4 v, int i) { return i == 0 ? v.x : i == 1 ? v.y : i == 2 ? v.z : v.w; }
// x: lights whole cells, y: smooth ripples
vec2 hit(vec4 h, vec3 cell, vec3 at, int side) {
  float force = length(h.xyz);
  if (force < 0.01 || int(h.w / ${SIDE_STEP.toFixed(1)}) != side) return vec2(0.0);
  h.w = mod(h.w, ${SIDE_STEP.toFixed(1)});
  vec3 dir = h.xyz / force;
  float d = acos(clamp(dot(cell, dir), -1.0, 1.0));
  float s = acos(clamp(dot(at, dir), -1.0, 1.0));
  float spot = exp(-d * d * 16.0);
  float wave = exp(-pow((d - h.w * 2.4) * 4.5, 2.0)) * exp(-h.w * 1.3);
  float ripple = pow(0.5 + 0.5 * sin(s * 26.0 - h.w * 24.0), 3.0) * exp(-s * 3.0);
  return vec2(spot * 1.2 + wave * 0.9, ripple) * force;
}
void main() {
  // Four curved plates with open space between them, each with rounded corners
  vec3 at = normalize(vAt);
  float round = atan(at.x, at.z), turned = abs(round);
  int side = turned < 0.7854 ? 0 : turned > 2.3562 ? 2 : round > 0.0 ? 1 : 3;
  vec2 plate = vec2(side == 0 ? turned : side == 2 ? 3.1416 - turned : abs(turned - 1.5708), abs(asin(at.y)));
  vec2 corner = plate - vec2(0.655, 0.6) + 0.2;
  float inside = 0.2 - length(max(corner, 0.0)) - min(max(corner.x, corner.y), 0.0);  // distance to the edge of the plate
  if (inside <= 0.0) discard;

  vec3 b = vBary;
  vec4 cell = b.x >= b.y && b.x >= b.z ? vC0 : b.y >= b.z ? vC1 : vC2;
  float top = max(b.x, max(b.y, b.z)), low = min(b.x, min(b.y, b.z));
  float edge = top - (1.0 - top - low);               // 0 on the border between two cells
  float soft = max(fwidth(edge), 0.0001);
  float line = 1.0 - smoothstep(0.035, 0.035 + soft * 1.2, edge);
  line *= 1.0 - smoothstep(0.25, 0.8, soft);          // far away the lines would only flicker
  float level = pick(vLevel, side), struck = pick(vStruck, side), up = pick(vUp, side);

  // Cells switch on from the belt outwards, and off the same way
  float order = abs(cell.y) * 0.65 + cell.w * 0.35;
  float there = smoothstep(order, order + 0.06, up * 1.12);
  if (there <= 0.0) discard;
  float fresh = there * (1.0 - smoothstep(order + 0.06, order + 0.35, up * 1.12)) * step(up, 0.995);

  vec3 c = mix(vec3(0.94, 0.06, 0.05), vec3(0.98, 0.42, 0.03), smoothstep(0.28, 0.32, level));
  c = mix(c, vec3(0.04, 0.5, 0.95), smoothstep(0.58, 0.62, level));
  bool caldrith = vKind.x > 0.5 && vKind.x < 1.5, tones = vKind.x > 1.5;
  if (tones) c = side == 0 || side == 2 ? vec3(1.0, 0.47, 0.02) : vec3(0.40, 0.13, 1.0);
  if (caldrith) c = side == 0 ? vec3(1.0, 0.44, 0.03) : side == 1 ? vec3(1.0, 0.09, 0.05) : side == 2 ? vec3(0.44, 0.16, 1.0) : vec3(0.03, 0.5, 1.0);
  float full = mix(0.35, 1.0, smoothstep(cell.w - 0.12, cell.w + 0.02, level * 1.35)); // weak sides have dead cells
  float unsteady = level < 0.3 ? 0.55 + 0.45 * step(0.35, hash2(vec2(cell.w * 91.0, floor(uTime * 14.0)))) : 1.0;
  c *= 1.0 + 0.9 * (1.0 - smoothstep(0.55, 0.62, level)) * (vKind.x > 0.5 ? 0.0 : 1.0);                              // warnings stand out

  vec3 eye = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - abs(dot(normalize(vNormal2), eye)), 2.6);
  float belt = exp(-at.y * at.y * 9.0);
  float shimmer = 0.8 + 0.2 * sin(uTime * 1.7 + cell.w * 40.0 + vKind.y * 9.0);
  float width = fwidth(inside);
  float frame = 1.0 - smoothstep(0.035, 0.035 + width * 1.5, inside);
  float glow = exp(-inside * 12.0);
  // A narrow lit lip defines the four edges even when the glass is nearly clear.
  float lip = (1.0 - smoothstep(0.0, 0.018 + width, inside)) * (0.26 + 0.38 * rim);

  float idle = (0.009 + 0.04 * belt + 0.2 * rim + 0.13 * glow + line * (0.032 + 0.115 * belt + 0.24 * rim)) * full * shimmer;
  idle = (idle + frame * 0.32 + lip) * unsteady * (gl_FrontFacing ? 1.0 : 0.6);
  vec2 e = hit(vH0, cell.xyz, at, side) + hit(vH1, cell.xyz, at, side) + hit(vH2, cell.xyz, at, side) + hit(vH3, cell.xyz, at, side);
  // Ondrith itself should be seen, so its plates hardly show until they are hit
  if (vKind.x > 2.5) idle *= 0.3;
  // Ships of a fleet only show theirs in a fight
  if (vKind.x < 0.0) idle *= 1.0 + vKind.x;
  float flash = struck * (0.06 + 0.22 * rim + line * 0.32 + frame * 0.6) * (gl_FrontFacing ? 1.0 : 0.5);
  vec3 bright = mix(c, vec3(1.0), 0.35);
  vec3 col = c * (idle * 1.5 + flash * 1.6) + c * e.y * 1.3 + mix(c, bright, 0.5) * e.x * (0.6 + line * 1.9) + bright * fresh * (0.5 + line * 1.6);
  gl_FragColor = vec4(col * there * (vKind.x > 2.5 ? 0.5 : caldrith ? 0.55 : tones ? 0.62 : 1.0), 0.0);
}`;

/** Sphere of triangles whose shader draws one six-sided cell around every corner. */
function honeycombSphere(detail: number): THREE.BufferGeometry {
  const sphere = new THREE.IcosahedronGeometry(1, detail);
  const at = sphere.getAttribute('position');
  const cells: number[][] = [[], [], []];
  const bary: number[] = [];
  const seeds = new Map<string, number>();
  for (let v = 0; v < at.count; v += 3) {
    const corners = [0, 1, 2].map((k) => {
      const [x, y, z] = [at.getX(v + k), at.getY(v + k), at.getZ(v + k)];
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`.replace(/-0\.000/g, '0.000');
      if (!seeds.has(key)) seeds.set(key, (seeds.size * 0.61803) % 1);
      return [x, y, z, seeds.get(key)!];
    });
    for (let k = 0; k < 3; k++) {
      bary.push(+(k === 0), +(k === 1), +(k === 2));
      corners.forEach((corner, i) => cells[i].push(...corner));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', at.clone());
  geometry.setAttribute('bary', new THREE.Float32BufferAttribute(bary, 3));
  cells.forEach((data, i) => geometry.setAttribute(`c${i}`, new THREE.Float32BufferAttribute(data, 4)));
  sphere.dispose();
  return geometry;
}

/** 0: colour by strength. 1: the four colours of Caldrith. 2: gold and violet. 3: the same around Ondrith. */
const kindOf = (ship: ShipEntity) => (ship.shipClass.modelType === 'boss_caldrith' ? 1 : isLong(ship) ? 3 : ship.twoTone ? 2 : 0);

interface Hit {
  id: string;
  side: number;
  x: number;
  y: number;
  z: number;
  age: number;
  force: number;
}

interface Bubble {
  /** How much of the glass shows while nothing hits it, and seconds since the last hit. Only fleets hide theirs. */
  shown: number;
  since: number;
  ship: ShipEntity;
  shares: number[];
  struck: number[];
  standing: number[];
  hits: Hit[];
  seed: number;
}

/** The four shield plates around every ship, all in one draw call. */
export class Shields {
  readonly pool: InstancePool;
  private readonly bounds = new THREE.Sphere();
  private readonly bubbles = new Map<string, Bubble>();

  constructor(time: THREE.IUniform<number>) {
    this.pool = new InstancePool(
      honeycombSphere(4),
      fxMaterial(vertex, fragment, { uTime: time }),
      64,
      ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'],
      18
    );
  }

  /** The target of the player. */
  chosen: string | null = null;

  /** `onCollapse` and `onReturn` are called when a side goes down or comes back. */
  update(
    dt: number,
    ships: ShipEntity[],
    impacts: ShieldImpactEffect[],
    onCollapse: (ship: ShipEntity, side: number) => void,
    onReturn: (ship: ShipEntity, side: number) => void
  ) {
    const seen = new Set<string>();
    ships.forEach((ship) => {
      if (ship.isDestroyed || !ARCS.some((key) => ship.shields[key].max > 0)) return;
      seen.add(ship.id);
      const shares = ARCS.map((key) => (ship.shields[key].max > 0 ? ship.shields[key].current / ship.shields[key].max : 0));
      let bubble = this.bubbles.get(ship.id);
      if (!bubble) {
        bubble = { ship, shares, shown: 0, since: 99, struck: [0, 0, 0, 0], standing: shares.map((s) => +(s > GONE)), hits: [], seed: Math.random() };
        this.bubbles.set(ship.id, bubble);
      }
      bubble.ship = ship;
      const own = impacts.filter((impact) => impact.shipId === ship.id);
      bubble.since = own.length ? 0 : bubble.since + dt;
      const goal = !ship.craft || ship.id === this.chosen ? 1 : bubble.since < 3 ? 0.5 : 0;
      bubble.shown += (goal - bubble.shown) * approach(goal > bubble.shown ? 9 : 1.6, dt);

      shares.forEach((share, side) => {
        const was = bubble.shares[side] > GONE;
        const is = share > GONE;
        if (was && !is) onCollapse(ship, side);
        if (!was && is) onReturn(ship, side);
        bubble.shares[side] = share;
        const step = is ? dt / 0.8 : -dt / 0.3;
        bubble.standing[side] = Math.min(1, Math.max(0, bubble.standing[side] + step));
        const hit = own.some((impact) => impact.arc === ARCS[side]);
        bubble.struck[side] += ((hit ? 1 : 0) - bubble.struck[side]) * approach(hit ? 30 : 5, dt);
      });

      this.trackHits(bubble, ship, own, dt);
    });
    this.bubbles.forEach((_, id) => {
      if (!seen.has(id)) this.bubbles.delete(id);
    });
  }

  /** Keep timing, impacts and collapse events live even when a shield is off screen. */
  draw(view: THREE.Frustum, models: ReadonlyMap<string, THREE.Group>) {
    this.pool.begin();
    for (const bubble of this.bubbles.values()) {
      const { ship } = bubble;
      if (!models.get(ship.id)?.visible || (ship.craft && (bubble.shown < 0.02 || ship.craft.built < 1))) continue;
      this.bounds.center.copy(ship.position);
      this.bounds.radius = ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
      if (view.intersectsSphere(this.bounds)) this.write(ship, bubble);
    }
    this.pool.end();
  }

  clear() {
    this.bubbles.clear();
    this.pool.begin();
    this.pool.end();
  }

  private trackHits(bubble: Bubble, ship: ShipEntity, impacts: ShieldImpactEffect[], dt: number) {
    bubble.hits.forEach((hit) => {
      hit.age += dt;
      if (!impacts.some((impact) => impact.id === hit.id)) hit.force -= hit.force * approach(4.5, dt);
    });
    bubble.hits = bubble.hits.filter((hit) => hit.force > 0.02);
    const sin = Math.sin(ship.rotation.y);
    const cos = Math.cos(ship.rotation.y);
    impacts.forEach((impact) => {
      let hit = bubble.hits.find((h) => h.id === impact.id);
      if (!hit) {
        hit = { id: impact.id, side: Math.max(0, ARCS.indexOf(impact.arc)), x: 0, y: 0, z: 1, age: 0, force: 1 };
        if (bubble.hits.length >= HITS) bubble.hits.shift();
        bubble.hits.push(hit);
      }
      const dx = impact.position.x - ship.position.x;
      const dz = impact.position.z - ship.position.z;
      const [wide, high] = shieldForm(ship);
      const x = (dx * cos - dz * sin) / wide;
      const y = (impact.position.y - ship.position.y) / high;
      const z = dx * sin + dz * cos;
      const length = Math.hypot(x, y, z) || 1;
      hit.x = x / length;
      hit.y = y / length;
      hit.z = z / length;
    });
  }

  private write(ship: ShipEntity, bubble: Bubble) {
    const d = this.pool.data;
    let i = this.pool.next();
    const put = (...values: number[]) => values.forEach((value) => (d[i++] = value));
    put(ship.position.x, ship.position.y, ship.position.z, ShipModelBuilder.getShieldRadius(ship.shipClass.modelType));
    put(Math.sin(ship.rotation.y), Math.cos(ship.rotation.y), ship.craft ? bubble.shown - 1 : kindOf(ship), bubble.seed);
    put(...bubble.shares);
    put(...bubble.struck);
    put(...bubble.standing);
    for (let h = 0; h < HITS; h++) {
      const hit = bubble.hits[h];
      if (hit) put(hit.x * hit.force, hit.y * hit.force, hit.z * hit.force, hit.side * SIDE_STEP + Math.min(hit.age, SIDE_STEP / 2));
      else put(0, 0, 0, 0);
    }
  }
}
