import * as THREE from 'three';
import { createLane, lightZone } from '../../../fx/zones';
import { fxMaterial } from '../../../fx/shared';
import type { ShipEntity } from '../../../types';
import { Harrow, LANCE } from '../harrow';
import type { Hero } from '../heroes';
import { Rampart, WALL } from '../rampart';
import type { WarController } from '../WarController';

const vertex = /* glsl */ `
varying vec2 vAt;
void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Six-sided cells that light up where the wall was hit. `vAt` is in metres, from the middle of its foot. */
const fragment = /* glsl */ `
uniform vec3 uColour;
uniform vec4 uHits;   // metres along the wall
uniform vec4 uAges;   // seconds since each hit
uniform float uPart, uShow, uHalf, uHigh;
varying vec2 vAt;
float cells(vec2 p) {
  p = vec2(p.x * 1.1547, p.y + 0.0);
  vec2 q = vec2(p.x, p.y + 0.5 * mod(floor(p.x), 2.0));
  vec2 f = abs(fract(q) - 0.5);
  float d = abs(max(f.x * 1.5 + f.y, f.y * 2.0) - 1.0);
  return 1.0 - smoothstep(0.0, 0.05 + fwidth(d) * 1.2, d);
}
void main() {
  float side = 1.0 - smoothstep(0.82, 1.0, abs(vAt.x) / uHalf);
  float up = vAt.y / uHigh;
  float body = (1.0 - smoothstep(0.35, 1.0, up)) * side;
  float rim = (1.0 - smoothstep(0.0, 0.05, up)) * side;
  float line = cells(vAt * 0.42);
  vec4 off = abs(uHits - vAt.x);
  vec4 heat = exp(-uAges * 3.2) * exp(-off * off * 0.05);
  float hit = min(1.6, heat.x + heat.y + heat.z + heat.w);
  float weak = mix(0.35, 1.0, uPart);
  float light = uShow * (body * (0.035 + line * 0.13) * weak + rim * 0.75 + body * hit * (0.18 + line * 0.75));
  gl_FragColor = vec4(uColour * light, 0.0);
}`;
const HIGH = 8.5;

/** A wall of light in front of a Rampart: a piece of a ring that stands on the ground. */
function buildWall(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const parts = 36;
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= parts; i++) {
    const way = (i / parts - 0.5) * 2 * WALL.half;
    [0, 1].forEach((up) => {
      const out = WALL.out - up * 1.6;
      at.push(Math.sin(way) * out, up * HIGH - 3, Math.cos(way) * out);
      uv.push(way * WALL.out, up * HIGH);
    });
    if (i < parts) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, fxMaterial(vertex, fragment, {
    uColour: { value: new THREE.Color() }, uHits: { value: new THREE.Vector4() }, uAges: { value: new THREE.Vector4(9, 9, 9, 9) },
    uPart: { value: 1 }, uShow: { value: 0 }, uHalf: { value: WALL.half * WALL.out }, uHigh: { value: HIGH },
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/** What the lance of a Harrow is about to hit. */
class Aim {
  readonly group = new THREE.Group();
  private readonly lane = createLane(LANCE.wide * 2, LANCE.reach, 0xffffff);
  private readonly glow = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));

  constructor() {
    this.lane.rotation.x = -Math.PI / 2;
    this.group.add(this.lane, this.glow);
  }
  update(ship: ShipEntity, harrow: Harrow, own: boolean) {
    this.group.visible = harrow.charging > 0 && !ship.isDestroyed;
    if (!this.group.visible) return;
    const part = Math.min(1, harrow.charging / LANCE.charge);
    const reach = harrow.reach();
    this.group.position.set(ship.position.x, 0, ship.position.z);
    this.group.rotation.y = ship.rotation.y + Math.PI;
    this.lane.scale.y = reach / LANCE.reach;
    this.lane.position.set(0, -0.5, -reach / 2);
    lightZone(this.lane, own ? 0x8fefff : 0xff6a4a, 0.08 + 0.2 * part, 0.35 + 0.6 * part, true);
    this.glow.position.set(0, 0.35, -4.2);
    this.glow.scale.setScalar(0.15 + 0.6 * part * part);
    (this.glow.material as THREE.MeshBasicMaterial).color.setHex(own ? 0x9ff4ff : 0xff9a7a);
  }
}

/** Draws what the ships with tricks do, for heroes of both sides. */
export class TrickMarks {
  readonly group = new THREE.Group();
  private readonly walls = new Map<Hero, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>();
  private readonly aims = new Map<Hero, Aim>();
  private readonly ghost = new THREE.MeshBasicMaterial({ color: 0x4fb4d8, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });

  constructor(private readonly war: WarController) {
    war.heroes.forEach((hero) => {
      if (hero.tricks instanceof Rampart) this.walls.set(hero, buildWall());
      if (hero.tricks instanceof Harrow) this.aims.set(hero, new Aim());
    });
    [...this.walls.values(), ...[...this.aims.values()].map((a) => a.group)].forEach((mark) => this.group.add(mark));
  }

  update(dt: number) {
    const { war } = this;
    this.walls.forEach((mesh, hero) => {
      const { wall, hits } = hero.tricks as Rampart;
      const { uniforms } = mesh.material;
      const { uShow } = uniforms;
      uShow.value += ((wall && !hero.ship.isDestroyed ? 1 : 0) - uShow.value) * Math.min(1, dt * 9);
      mesh.visible = uShow.value > 0.02;
      if (!mesh.visible) return;
      mesh.position.set(hero.ship.position.x, 0, hero.ship.position.z);
      mesh.rotation.y = hero.ship.rotation.y;
      (uniforms.uColour.value as THREE.Color).set(hero.side === 'tide' ? '#6ff0dc' : '#ff9a72');
      if (wall) uniforms.uPart.value = wall.strength / wall.most;
      [0, 1, 2, 3].forEach((i) => {
        const hit = hits[i];
        (uniforms.uHits.value as THREE.Vector4).setComponent(i, hit ? hit.angle * WALL.out : 0);
        (uniforms.uAges.value as THREE.Vector4).setComponent(i, hit ? war.time - hit.at : 9);
      });
    });
    this.aims.forEach((aim, hero) => aim.update(hero.ship, hero.tricks as Harrow, hero.side === 'tide'));
  }

  /** A hidden Magpie: a faint shape for its own side, nothing for the other one. Returns true if nothing else is to be drawn. */
  fade(hero: Hero, model: THREE.Group): boolean {
    const hidden = hero.slip > 0 && !hero.ship.isDestroyed;
    const { faded } = model.userData as { faded?: Map<THREE.Mesh, THREE.Material | THREE.Material[]> };
    if (hidden && !faded) {
      const kept = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      model.traverse((child) => {
        if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial || child.material instanceof THREE.MeshPhongMaterial || child.material instanceof THREE.MeshLambertMaterial)) return;
        kept.set(child, child.material);
        child.material = this.ghost;
      });
      model.userData.faded = kept;
    } else if (!hidden && faded) {
      faded.forEach((material, mesh) => (mesh.material = material));
      delete model.userData.faded;
      model.visible = !hero.ship.isDestroyed;
    }
    if (!hidden || hero.side === 'tide') return false;
    model.visible = false;
    return true;
  }
}
