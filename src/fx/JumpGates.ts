import * as THREE from 'three';
import { JUMP, type Jump } from '../game/jumpDrive';
import { ShipModelBuilder } from '../game/shipModelBuilder';
import type { ShipEntity } from '../types';
import { fxMaterial } from './shared';

const PLATES = 12;
/** Seconds that a gate stays after the ship flew through, or after a hit broke it. */
const AFTER = { go: 0.7, broken: 0.75 };

const flat = /* glsl */ `
varying vec2 vAt;
void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Twelve plates in a ring that light up one after the other, with a whirl inside. The ring has a radius of 1. */
const gate = /* glsl */ `
#define TURN 6.2831853
uniform vec3 uColour;
uniform float uTime, uPart, uGo, uBroken;
varying vec2 vAt;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  float r = length(vAt);
  // Clockwise from the top for whoever flies it
  float turn = fract(atan(vAt.y, vAt.x) / TURN - 0.25);
  float plate = floor(turn * ${PLATES}.0);
  float along = fract(turn * ${PLATES}.0);
  // Straight plates, not a circle. Broken ones fly apart
  float out1 = r * cos((along - 0.5) * TURN / ${PLATES}.0) / cos(0.5 * TURN / ${PLATES}.0);
  float at = out1 - uBroken * (0.08 + 0.3 * hash(plate + 3.0));
  float soft = fwidth(r) * 1.3;
  float band = smoothstep(0.85 - soft, 0.85 + soft, at) * (1.0 - smoothstep(1.0 - soft, 1.0 + soft, at));
  float gap = smoothstep(0.05, 0.05 + soft * 2.0, along) * (1.0 - smoothstep(0.95 - soft * 2.0, 0.95, along));
  float done = uPart * ${PLATES}.0 - plate;
  float lit = step(along, done);
  float fresh = lit * exp(-max(0.0, done - 1.0) * 1.6);
  float light = band * gap * (0.16 + lit * 0.95 + fresh * 1.3);
  // A thin ring outside turns faster and faster
  float ticks = step(0.5, fract((turn + uTime * (0.03 + 0.12 * uPart)) * 24.0));
  light += ticks * uPart * 0.55 * smoothstep(1.09 - soft, 1.09, r) * (1.0 - smoothstep(1.12, 1.12 + soft, r));
  // The whirl
  float inside = 1.0 - smoothstep(0.82, 0.85, out1);
  float arms = 0.5 + 0.5 * sin(atan(vAt.y, vAt.x) * 5.0 + log(max(r, 0.02)) * 6.0 + uTime * (3.0 + 7.0 * uPart));
  float whirl = inside * uPart * uPart * (0.1 + 0.5 * arms * arms * smoothstep(0.05, 0.8, r) + 0.55 * smoothstep(0.75, 1.0, uPart) * (1.0 - smoothstep(0.0, 0.55, r)));
  light += whirl * (1.0 - uBroken);
  light *= (1.0 + 2.2 * (1.0 - uGo) * step(0.001, uGo)) * (1.0 - uGo) * (1.0 - uBroken) * smoothstep(0.0, 0.05, uPart);
  gl_FragColor = vec4(uColour * light, 0.0);
}`;

const round = /* glsl */ `
varying vec2 vAt;
void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Light that runs from the ship into its gate. */
const stream = /* glsl */ `
uniform vec3 uColour;
uniform float uTime, uPart, uShow;
varying vec2 vAt;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  float lane = floor(vAt.x * 26.0);
  float across = abs(fract(vAt.x * 26.0) - 0.5);
  float run = fract(vAt.y * 0.7 - uTime * (0.5 + 1.3 * uPart) * (0.7 + 0.6 * hash(lane)) + hash(lane + 9.0));
  float dash = smoothstep(0.55, 0.97, run) * (1.0 - smoothstep(0.97, 1.0, run));
  float light = dash * (1.0 - smoothstep(0.08, 0.2, across)) * step(hash(lane + 4.0), 0.25 + 0.75 * uPart);
  light *= smoothstep(0.0, 0.25, vAt.y) * (1.0 - smoothstep(0.85, 1.0, vAt.y)) * uShow * (0.35 + 0.9 * uPart);
  gl_FragColor = vec4(uColour * light, 0.0);
}`;

/** How far in front of a ship its gate opens, and how wide. */
const sizeOf = (ship: ShipEntity) => {
  const bubble = ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
  return { ahead: bubble + 13, wide: bubble * 1.3 + 2.5 };
};

export interface Jumper { ship: ShipEntity; jump: Jump; color: string; unseen?: () => boolean }

class Gate {
  readonly group = new THREE.Group();
  private readonly ring = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), fxMaterial(flat, gate, {
    uColour: { value: new THREE.Color() }, uTime: { value: 0 }, uPart: { value: 0 }, uGo: { value: 0 }, uBroken: { value: 0 },
  }));
  private readonly lines = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.35, 1, 40, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), fxMaterial(round, stream, {
    uColour: { value: new THREE.Color() }, uTime: { value: 0 }, uPart: { value: 0 }, uShow: { value: 0 },
  }));
  /** What it shows: a drive that winds up, or what is left of the gate. */
  private left = 0;
  private end: keyof typeof AFTER | null = null;
  private part = 0;
  /** Drawn unseen at first, so that the first jump does not have to wait for the shaders. */
  private warm = 3;

  constructor(readonly of: Jumper) {
    this.group.add(this.ring, this.lines);
    this.group.children.forEach((mesh) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
    });
  }

  update(dt: number) {
    const { ship, jump, color } = this.of;
    const winding = !ship.isDestroyed && !jump.running && jump.wound > 0;
    if (this.part > 0 && !this.end && !winding) {
      this.end = jump.running ? 'go' : jump.broken > 0 ? 'broken' : null;
      this.left = this.end ? AFTER[this.end] : 0;
      if (!this.end) this.part = 0;
    }
    if (winding) this.end = null;
    if (this.end && (this.left -= dt) <= 0) [this.end, this.part] = [null, 0];
    if (this.warm > 0) this.warm--;
    this.group.visible = winding || !!this.end || this.warm > 0;
    if (this.of.unseen?.()) this.group.visible = false;
    if (!this.group.visible) return;

    const { ahead, wide } = sizeOf(ship);
    const over = this.end ? 1 - this.left / AFTER[this.end] : 0;
    if (winding) {
      this.part = Math.min(1, jump.wound / JUMP.wind);
      this.group.position.set(ship.position.x, ship.position.y + 1, ship.position.z);
      this.group.rotation.y = ship.rotation.y;
    }
    this.ring.position.z = ahead;
    // It opens quickly, and swells as the ship goes through
    this.ring.scale.setScalar(wide * Math.min(1, 0.55 + this.part * 4) * (this.end === 'go' ? 1 + over * 0.7 : 1));
    this.lines.scale.set(wide * 0.84, wide * 0.84, ahead);
    this.lines.visible = !this.end;
    const { uniforms } = this.ring.material as THREE.ShaderMaterial;
    const lines = (this.lines.material as THREE.ShaderMaterial).uniforms;
    uniforms.uTime.value += dt;
    lines.uTime.value += dt;
    uniforms.uPart.value = lines.uPart.value = this.part;
    uniforms.uGo.value = this.end === 'go' ? Math.max(0.01, over) : 0;
    uniforms.uBroken.value = this.end === 'broken' ? over : 0;
    lines.uShow.value = winding ? 1 : 0;
    uniforms.uColour.value.set(this.end === 'broken' ? '#ff4a3a' : color);
    lines.uColour.value.set(color);
  }
}

/** The gates that open in front of ships while their jump drive winds up, for every map with long ways. */
export class JumpGates {
  readonly group = new THREE.Group();
  private readonly gates: Gate[];

  constructor(jumpers: Jumper[]) {
    this.gates = jumpers.map((jumper) => new Gate(jumper));
    this.gates.forEach((g) => this.group.add(g.group));
  }

  update(dt: number) {
    this.gates.forEach((g) => g.update(dt));
  }
}
