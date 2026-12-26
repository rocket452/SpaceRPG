import * as THREE from 'three';
import { fxMaterial } from '../../../fx/shared';
import { createSector, lightZone, zoneTime } from '../../../fx/zones';
import type { ShieldArcKey } from '../../../types';
import { forHulls, gunColor, gunsOf } from '../../gunOrder';
import { ShipModelBuilder } from '../../shipModelBuilder';
import { gapTo } from '../craft';
import { courseOf, missileOf } from '../missiles';
import type { WarController } from '../WarController';

const vertex = /* glsl */ `
varying vec2 vAt;
void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Dashes that run towards the target. `vAt` is across the line from -1 to 1, and in metres along it. */
const fragment = /* glsl */ `
uniform float uTime, uShow, uLong;
uniform vec3 uColour;
varying vec2 vAt;
void main() {
  float dash = fract(vAt.y / 3.2 - uTime * 1.1);
  float on = smoothstep(0.0, 0.08, dash) * (1.0 - smoothstep(0.52, 0.6, dash));
  float side = 1.0 - smoothstep(0.55, 1.0, abs(vAt.x));
  float ends = smoothstep(2.5, 6.0, vAt.y) * smoothstep(uLong + 0.1, uLong - 1.0, vAt.y);
  gl_FragColor = vec4(uColour * on * side * ends * uShow, 0.0);
}`;
const MOST = 40;
const HALF = 0.34;
/** Where the middle of each side is, turned from the bow. */
const FACES: Record<ShieldArcKey, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };
const SIZE = 6;

/** The way that the missiles of the player would take now, and the shield side that they would hit, in the colour of the key that suits it. */
export class MissileGuide {
  readonly group = new THREE.Group();
  private readonly at = new THREE.BufferAttribute(new Float32Array(MOST * 6), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(MOST * 4), 2);
  private readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly side = createSector(SIZE - 1.1, SIZE, -Math.PI / 2 - 0.7, 1.4, 0xffffff);

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.at);
    geometry.setAttribute('uv', this.uv);
    geometry.setIndex(Array.from({ length: MOST - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.line = new THREE.Mesh(geometry, fxMaterial(vertex, fragment, { uTime: zoneTime, uShow: { value: 0 }, uLong: { value: 0 }, uColour: { value: new THREE.Color() } }));
    this.line.frustumCulled = false;
    this.line.renderOrder = 3;
    this.side.rotation.x = -Math.PI / 2;
    this.group.add(this.line, this.side);
  }

  update(war: WarController) {
    const { ship } = war.player;
    const weapon = missileOf(ship)!;
    const target = war.find(ship.targetId);
    const far = target ? gapTo(target, ship.position) : Infinity;
    this.group.visible = !!target && target.team !== ship.team && !ship.isDestroyed && far < weapon.range + 15 && far >= weapon.bends!.least;
    if (!target || !this.group.visible) return;

    const { spots, side, stopped } = courseOf(war, ship, target);
    const guns = gunsOf(ship.weapons);
    const key = guns.findIndex(({ weapon: w }) => forHulls(w) === !war.barred(target, ship, guns.find((g) => forHulls(g.weapon))!.weapon));
    const near = far < weapon.range - 1;
    const color = stopped === null ? gunColor(key) : '#a9b8c6';
    const shown = stopped ?? spots.length - 1;
    let long = 0;
    for (let i = 0; i < MOST; i++) {
      const n = Math.min(i, shown);
      const [a, b] = [spots[Math.max(0, n - 1)], spots[Math.min(shown, n + 1)]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const wide = HALF / (Math.hypot(dx, dz) || 1);
      if (n && n === i) long += Math.hypot(spots[n].x - spots[n - 1].x, spots[n].z - spots[n - 1].z);
      this.at.setXYZ(i * 2, spots[n].x - dz * wide, -0.3, spots[n].z + dx * wide);
      this.at.setXYZ(i * 2 + 1, spots[n].x + dz * wide, -0.3, spots[n].z - dx * wide);
      this.uv.setXY(i * 2, -1, long);
      this.uv.setXY(i * 2 + 1, 1, long);
    }
    this.at.needsUpdate = this.uv.needsUpdate = true;
    const { uShow, uLong, uColour } = this.line.material.uniforms;
    uLong.value = long;
    uShow.value = stopped !== null ? 0.5 : near ? 1 : 0.35;
    uColour.value.set(color);

    this.side.visible = stopped === null;
    this.side.position.set(target.position.x, -0.35, target.position.z);
    this.side.rotation.z = target.rotation.y + FACES[side];
    this.side.scale.setScalar((ShipModelBuilder.getShieldRadius(target.shipClass.modelType) + 4) / SIZE);
    lightZone(this.side, new THREE.Color(color).getHex(), near ? 2.2 : 0.5, near ? 1.8 : 0.5, false);
  }
}
