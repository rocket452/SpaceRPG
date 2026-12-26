/** A light over the place where the Glass Colossus comes out. It starts when the commanders gather their fleets, and grows until it wakes. */
import * as THREE from 'three';
import { COLOSSUS } from '../campData';
import { gap } from '../craft';
import { GATHER } from '../gathering';
import type { WarController } from '../WarController';

const HIGH = 90;
const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** Soft at the top, with slow bands that rise. */
const fragment = /* glsl */ `
uniform vec3 uColour;
uniform float uShow, uTime;
varying vec2 vUv;
void main() {
  float up = 1.0 - vUv.y;
  float band = 0.7 + 0.3 * sin(vUv.y * 26.0 - uTime * 2.4);
  float strand = 0.65 + 0.35 * sin(vUv.x * 50.27 + uTime * 0.5);
  gl_FragColor = vec4(uColour * uShow * up * up * band * strand, 0.0);
}`;

export class Omen {
  readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private time = 0;

  constructor(private readonly war: WarController) {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uColour: { value: new THREE.Color(COLOSSUS.color) }, uShow: { value: 0 }, uTime: { value: 0 } },
    });
    const shape = new THREE.CylinderGeometry(7, 4, HIGH, 24, 1, true);
    shape.translate(0, HIGH / 2 - 4, 0);
    this.beam = new THREE.Mesh(shape, material);
    this.group.add(this.beam);
    this.group.visible = false;
  }

  update(dt: number) {
    const { lair, due, colossus } = this.war.camps;
    this.group.visible = !colossus && due < GATHER.call && gap(lair, this.war.player.ship.position) < 420;
    if (!this.group.visible) return;
    this.time += dt;
    this.group.position.set(lair.x, 0, lair.z);
    const near = 1 - due / GATHER.call;
    this.beam.scale.set(0.5 + 0.8 * near, 0.3 + 0.7 * near, 0.5 + 0.8 * near);
    this.beam.material.uniforms.uShow.value = 0.12 + 0.5 * near * near;
    this.beam.material.uniforms.uTime.value = this.time;
  }
}
