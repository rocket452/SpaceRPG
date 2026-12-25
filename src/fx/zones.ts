import * as THREE from 'three';
import { fxMaterial, NOISE } from './shared';

/** Clock for all zone markings, moved on by CombatEffects. */
export const zoneTime = { value: 0 };

const vertex = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const sectorFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uColour;
uniform vec4 uShape;  // inner radius, outer radius, start angle, length
uniform float uFill, uEdge, uActive;
varying vec2 vAt;
float stroke(float d, float w) { float s = fwidth(d); return 1.0 - smoothstep(w, w + s * 1.5, d); }
void main() {
  float r = length(vAt);
  if (r > uShape.y || r < uShape.x) discard;
  float along = mod(atan(vAt.y, vAt.x) - uShape.z + 12.5663706, 6.2831853);
  if (along > uShape.w + 0.001) discard;
  bool whole = uShape.w > 6.28;
  float side = whole ? 1e4 : r * min(along, uShape.w - along);
  float f = (r - uShape.x) / (uShape.y - uShape.x);
  float line = max(r * 0.0022, 0.12);

  float edge = max(stroke(uShape.y - r, line * 1.6), stroke(side, line) * (0.35 + 0.65 * f));
  float glow = exp(-(uShape.y - r) / (uShape.y * 0.045)) + 0.6 * exp(-side / (uShape.y * 0.03)) * f;
  float ticks = 0.0;
  if (uShape.y - uShape.x > 8.0) ticks = max(stroke(abs(f - 0.5) * uShape.y, line * 0.6), stroke(abs(f - 0.75) * uShape.y, line * 0.6)) * 0.35;
  float wave = abs(fract(f - uTime * 0.5) - 0.5) * 2.0;            // 1 at the crest
  float pulse = pow(wave, 9.0) * f * uActive;
  float light = uFill * (0.12 + 0.6 * f * f) + uEdge * (edge + ticks + glow * 0.2) + pulse * 0.07;
  gl_FragColor = vec4(uColour * light, 0.0);
}`;

const stripFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uColour;
uniform vec4 uShape;  // half width, half length, arrow spacing, direction of the arrows
uniform float uFill, uEdge, uActive;
varying vec2 vAt;
void main() {
  vec2 a = vec2(abs(vAt.x), abs(vAt.y));
  float f = vAt.y * uShape.w / (2.0 * uShape.y) + 0.5;      // 0 where the strip starts, 1 at its end
  float line = max(uShape.x * 0.045, 0.06);
  float s = fwidth(a.x);
  float rail = smoothstep(uShape.x - line - s * 1.5, uShape.x - line, a.x);
  float cap = smoothstep(uShape.y - line * 1.5 - s * 1.5, uShape.y - line * 1.5, a.y) * step(0.5, f);
  float g = fract((vAt.y * uShape.w + a.x * 0.9) / uShape.z - uTime * (0.35 + 0.5 * uActive));
  float arrow = smoothstep(0.0, 0.05, g) * smoothstep(0.3, 0.22, g) * smoothstep(uShape.x, uShape.x * 0.8, a.x);
  float fade = smoothstep(0.0, 0.12, f) * mix(1.0, 0.55, f);
  float light = (uFill * (0.2 + arrow * 0.9) + uEdge * (rail * 0.8 + cap)) * fade;
  gl_FragColor = vec4(uColour * light, 0.0);
}`;

const emberFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uColour;
uniform vec4 uShape;  // half width, half length, how far it is in the noise
uniform float uFill, uEdge, uActive;
varying vec2 vAt;
${NOISE}
void main() {
  vec2 inside = uShape.xy - abs(vAt);
  float rim = min(inside.x, inside.y);
  float line = 1.0 - smoothstep(0.16, 0.16 + fwidth(rim) * 1.5, rim);
  vec2 at = vAt * 0.17 + uShape.z;
  // Glowing cracks between dark plates, and slow patches of heat that wander through them
  float crack = 1.0 - smoothstep(0.0, 0.13, abs(fbm2(at + 0.35 * noise2(at * 2.0)) - 0.5));
  float heat = smoothstep(0.25, 0.8, noise2(at * 0.55 + vec2(0.0, -uTime * 0.11)));
  float fade = smoothstep(0.0, 3.5, rim);
  float light = uFill * fade * (0.09 + 0.13 * heat + crack * (0.14 + 0.5 * heat)) + uEdge * line;
  gl_FragColor = vec4(mix(uColour, vec3(1.0, 0.62, 0.22), crack * heat * 0.6) * light, 0.0);
}`;

export type ZoneMaterial = THREE.ShaderMaterial;

function zone(fragment: string, colour: number, shape: [number, number, number, number]): ZoneMaterial {
  return fxMaterial(vertex, fragment, {
    uTime: zoneTime,
    uColour: { value: new THREE.Color(colour) },
    uShape: { value: new THREE.Vector4(...shape) },
    uFill: { value: 0.3 },
    uEdge: { value: 0.6 },
    uActive: { value: 0 },
  });
}

/** Slice of a ring in the XY plane, with crisp borders. Angles are as in THREE.RingGeometry. */
export function createSector(inner: number, outer: number, start: number, length: number, colour: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    // A little oversized, so that the straight pieces of the outline never cut the drawn circle
    new THREE.RingGeometry(inner * 0.99, outer * 1.003, 72, 1, start, length),
    zone(sectorFragment, colour, [inner, outer, start, length])
  );
  mesh.renderOrder = 2;
  return mesh;
}

/** Straight lane in the XY plane along Y, with arrows running towards +Y, or -Y if `reversed`. */
export function createLane(width: number, length: number, colour: number, reversed = false): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    zone(stripFragment, colour, [width / 2, length / 2, Math.max(4, width * 0.6), reversed ? -1 : 1])
  );
  mesh.renderOrder = 2;
  return mesh;
}

/** Burning ground in the XY plane, along Y. `seed` makes each one look different. */
export function createEmbers(width: number, length: number, colour: number, seed: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), zone(emberFragment, colour, [width / 2, length / 2, seed * 13.7, 0]));
  mesh.renderOrder = 1;
  return mesh;
}

/** `fill` lights the inside, `edge` the outline. An active zone has light running through it. */
export function lightZone(mesh: THREE.Mesh, colour: number, fill: number, edge: number, active: boolean) {
  const { uniforms } = mesh.material as ZoneMaterial;
  uniforms.uColour.value.setHex(colour);
  uniforms.uFill.value = fill;
  uniforms.uEdge.value = edge;
  uniforms.uActive.value = active ? 1 : 0;
}
