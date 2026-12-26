import * as THREE from 'three';
import { fxMaterial } from '../../../fx/shared';
import { createSector, lightZone } from '../../../fx/zones';
import type { Hero } from '../heroes';
import { ULTIMATE } from '../ultimates';
import type { WarController } from '../WarController';

const vertex = /* glsl */ `
varying vec3 vAt;
varying vec3 vOut;
varying vec3 vSee;
void main() {
  vAt = position;
  vOut = normalize(normalMatrix * normal);
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vSee = normalize(-at.xyz);
  gl_Position = projectionMatrix * at;
}`;
/** A thin dome: bright where it is seen from the side and at its foot, almost nothing in the middle, so that the fight in it stays clear. */
const fragment = /* glsl */ `
uniform vec3 uColour;
uniform float uShow, uTime;
varying vec3 vAt;
varying vec3 vOut;
varying vec3 vSee;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vOut), normalize(vSee))), 3.5);
  float foot = exp(-max(vAt.y, 0.0) * 9.0);
  float round_ = atan(vAt.x, vAt.z) * 9.5493;
  float rib = 1.0 - smoothstep(0.0, 0.05 + fwidth(round_), abs(fract(round_ * 0.4) - 0.5) - 0.44);
  float wave = pow(0.5 + 0.5 * sin(vAt.y * 9.0 - uTime * 2.2), 14.0);
  float light = uShow * (rim * 0.32 + foot * 0.2 + (1.0 - rib) * 0.022 + wave * 0.035);
  gl_FragColor = vec4(uColour * light, 0.0);
}`;

const { fortress, field, yard, blackout, barrage, draw } = ULTIMATE;
/** The ring on the ground for each of them, and its colour on the player's side. */
const RINGS: Record<string, { reach: number; color: number; fill: number }> = {
  vanguard_brawler: { reach: fortress.reach, color: 0x7fd8ff, fill: 0.05 },
  sanctuary_support: { reach: field.reach, color: 0x5ff0a8, fill: 0.16 },
  works_mason: { reach: yard.reach, color: 0xffd98a, fill: 0.03 },
  raider_magpie: { reach: blackout.reach, color: 0xa98cff, fill: 0.14 },
  guard_rampart: { reach: draw.reach, color: 0xffc24a, fill: 0.06 },
};
const FOE = 0xff6a4a;
const FALL = 0.55;
const MOST = Math.max(...barrage.shells);

/** One hero's ultimate. */
class Mark {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh | null;
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private readonly spots: THREE.Mesh[] = [];
  private readonly shells: THREE.Mesh[] = [];
  private show = 0;
  private trail = 0;

  constructor(private readonly hero: Hero) {
    const { classId } = hero.setup;
    const look = RINGS[classId];
    this.ring = look ? createSector(0, look.reach, 0, Math.PI * 2, look.color) : null;
    if (this.ring) this.group.add(this.ring);
    if (classId === 'vanguard_brawler') {
      this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), fxMaterial(vertex, fragment, { uColour: { value: new THREE.Color() }, uShow: { value: 0 }, uTime: { value: 0 } }));
      this.dome.scale.set(fortress.reach, fortress.reach * 0.62, fortress.reach);
      this.dome.position.y = -2;
      this.dome.renderOrder = 3;
      this.group.add(this.dome);
    }
    if (classId === 'siege_harrow') {
      const shape = new THREE.SphereGeometry(0.8, 10, 8).scale(1, 3.2, 1);
      const glow = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      for (let i = 0; i < MOST; i++) {
        this.spots.push(createSector(0, barrage.wide, 0, Math.PI * 2, 0xffffff));
        this.shells.push(new THREE.Mesh(shape, glow));
      }
      this.group.add(...this.spots, ...this.shells);
    }
    [this.ring, ...this.spots].forEach((mesh) => mesh && (mesh.rotation.x = -Math.PI / 2));
    this.group.visible = false;
  }

  update(war: WarController, dt: number) {
    const { hero } = this;
    const { ship, ult, side } = hero;
    const on = ult.left > 0 && !ship.isDestroyed;
    this.show += ((on ? 1 : 0) - this.show) * Math.min(1, dt * 6);
    this.group.visible = this.show > 0.02;
    if (!this.group.visible) return;
    const own = side === 'tide';
    const look = RINGS[hero.setup.classId];
    const at = hero.setup.classId === 'sanctuary_support' ? ult.at : ship.position;
    const color = own && look ? look.color : FOE;
    if (this.ring) {
      this.ring.position.set(at.x, -0.6, at.z);
      // The last two seconds blink
      const left = on && ult.left < 2 ? 0.55 + 0.45 * Math.sin(war.time * 12) : 1;
      lightZone(this.ring, color, look.fill * this.show * left, 0.55 * this.show * left, on);
    }
    if (this.dome) {
      this.dome.position.set(at.x, -2, at.z);
      const { uColour, uShow, uTime } = this.dome.material.uniforms;
      (uColour.value as THREE.Color).setHex(color);
      uShow.value = this.show;
      uTime.value = war.time;
    }
    this.spots.forEach((spot, i) => {
      const shell = ult.shells[i];
      const there = on && !!shell && !shell.done && war.time >= shell.from;
      spot.visible = there;
      this.shells[i].visible = there && shell.at - war.time < FALL;
      if (!there) return;
      const part = 1 - (shell.at - war.time) / (shell.at - shell.from);
      spot.position.set(shell.x, -0.55, shell.z);
      lightZone(spot, own ? 0xffb52e : FOE, 0.06 + 0.4 * part * part, 0.35 + 0.5 * part, false);
      this.shells[i].position.set(shell.x, Math.max(0, (shell.at - war.time) / FALL) * 70, shell.z);
    });
    // Sparks of light behind a Wisp in overdrive
    if (!on || hero.setup.classId !== 'vector_dragoon' || Math.abs(ship.speed) < 2 || (this.trail -= dt) > 0) return;
    this.trail = 0.09;
    war.flash({ kind: 'bloom', position: { x: ship.position.x - Math.sin(ship.rotation.y) * 4, y: 0.3, z: ship.position.z - Math.cos(ship.rotation.y) * 4 }, color: own ? '#58c8ff' : '#ff7a4a', size: 2 });
  }
}

/** Draws the ultimates of all heroes. */
export class UltimateMarks {
  readonly group = new THREE.Group();
  private readonly marks: Mark[];
  constructor(private readonly war: WarController) {
    this.marks = war.heroes.map((hero) => new Mark(hero));
    this.group.add(...this.marks.map((m) => m.group));
  }
  update(dt: number) {
    this.marks.forEach((mark) => mark.update(this.war, dt));
  }
}
