import * as THREE from 'three';
import { NOISE } from '../../../fx/shared';
import { SIDES } from '../../raid/crewData';
import { FACES, POWERS, RAID } from '../sunData';

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); // always around the camera
  gl_Position = at.xyww;
}`;
/** The place where the sun was: a black disc with a thin glow. `uDawn` lets the light back in. */
const skyFragment = /* glsl */ `
uniform float uTime, uDawn;
uniform vec3 uSun;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float away = acos(clamp(dot(d, uSun), -1.0, 1.0));
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uSun));
  float round = atan(dot(d, side), dot(d, cross(uSun, side)));

  vec3 colour = mix(vec3(0.012, 0.010, 0.026), vec3(0.004, 0.005, 0.015), smoothstep(-0.2, 0.7, d.y));
  float cloud = noise3(d * 2.3 + 7.0) * 0.65 + noise3(d * 5.7 + 2.0) * 0.35;
  colour += smoothstep(0.55, 0.95, cloud) * vec3(0.026, 0.014, 0.040);
  colour += vec3(0.20, 0.088, 0.030) * exp(-away * 3.4);
  colour = mix(colour, mix(vec3(0.26, 0.13, 0.08), vec3(0.04, 0.09, 0.18), smoothstep(-0.25, 0.7, d.y)) + vec3(0.42, 0.24, 0.09) * exp(-away * 1.9), uDawn * 0.85);

  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 130.0 : 210.0;
    vec3 cell = floor(d * size);
    float pick = hash3(cell + float(i) * 17.0);
    float bright = step(0.993, pick) * smoothstep(0.42, 0.0, length(fract(d * size) - 0.5)) * (i == 0 ? 0.9 : 0.5);
    colour += bright * mix(vec3(0.75, 0.8, 1.0), vec3(1.0, 0.82, 0.6), hash3(cell + 3.0)) * (1.0 - 0.8 * uDawn);
  }

  const float R = 0.27;
  float soft = fwidth(away) * 1.5;
  float rays = noise2(vec2(round * 7.0, uTime * 0.05)) * 0.6 + noise2(vec2(round * 19.0 + 40.0, uTime * 0.08)) * 0.4;
  float rim = exp(-max(away - R, 0.0) * mix(26.0, 60.0, rays));
  float corona = rim * (0.55 + 0.6 * rays) + exp(-max(away - R, 0.0) * 9.0) * 0.12;
  float outside = smoothstep(R - soft, R + soft, away);
  vec3 dark = vec3(0.004, 0.003, 0.008) + vec3(0.10, 0.045, 0.012) * smoothstep(R * 0.86, R, away);
  vec3 sun = vec3(2.6, 1.9, 1.05) - vec3(0.6, 0.9, 0.7) * smoothstep(R * 0.6, R, away);
  colour = mix(mix(dark, sun, uDawn), colour + vec3(1.25, 0.72, 0.30) * corona * (1.0 + 1.6 * uDawn), outside);
  gl_FragColor = vec4(colour, 1.0);
}`;

const floorVertex = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/**
 * The dial on which the battle takes place: a clock face with the ring of Caldrith's four sides in the middle.
 * It also shows an open side, the closing edge, and where the light of an eclipse does not reach.
 */
const floorFragment = /* glsl */ `
uniform float uTime, uYaw, uEdge, uLight, uWarn, uMark, uDawn;
uniform vec4 uStrength, uOpen, uCast;     // one number for each of SIDES
uniform vec4 uMoons;                      // angle and presence of both moons
uniform vec3 uColours[4];
varying vec2 vAt;
float stroke(float d, float w) { float s = fwidth(d); return 1.0 - smoothstep(w, w + s * 1.5, abs(d)); }
float turn(float a) { return mod(a + 3.1415927, 6.2831853) - 3.1415927; }
float pick(vec4 v, int i) { return i == 0 ? v.x : i == 1 ? v.y : i == 2 ? v.z : v.w; }
void main() {
  float r = length(vAt);
  float a = atan(vAt.x, vAt.y);
  vec3 c = vec3(0.0);

  // Engraving
  float inside = 1.0 - smoothstep(uEdge - 0.2, uEdge + 0.2, r);
  vec3 brass = mix(vec3(0.34, 0.22, 0.12), vec3(0.5, 0.36, 0.2), uDawn);
  float ink = stroke(r - ${RAID.moon.orbit.toFixed(1)}, 0.10) * 0.35 + stroke(r - 40.0, 0.06) * 0.16 + stroke(r - 98.0, 0.06) * 0.28;
  float hour = a / 0.5235988, minute = a / 0.1047198;
  float offHour = abs(fract(hour + 0.5) - 0.5) * 0.5235988 * r, offMinute = abs(fract(minute + 0.5) - 0.5) * 0.1047198 * r;
  ink += stroke(offMinute, 0.09) * step(101.0, r) * step(r, 105.0) * 0.35;
  ink += stroke(offHour, 0.28) * step(99.0, r) * step(r, 106.5) * 0.8;
  ink += stroke(offHour, 0.05) * smoothstep(44.0, 98.0, r) * step(r, 98.0) * 0.13;
  c += brass * ink * (0.25 + 0.75 * inside);
  c += vec3(0.022, 0.017, 0.040) * exp(-r * r * 0.00016) * inside;

  // Edge of the battlefield, and the fire beyond it
  float closing = smoothstep(${RAID.arena.toFixed(1)} - 0.3, ${RAID.arena.toFixed(1)} - 6.0, uEdge);
  vec3 border = mix(vec3(0.9, 0.55, 0.22), vec3(1.5, 0.30, 0.07), closing);
  c += border * (stroke(r - uEdge, 0.28) * 0.8 + exp(-abs(r - uEdge) * 0.55) * (0.10 + 0.25 * closing));
  float bands = 0.5 + 0.5 * sin((r - uTime * 3.0) * 0.9 + sin(a * 9.0) * 1.3);
  c += vec3(0.85, 0.13, 0.03) * (1.0 - inside) * closing * (0.12 + 0.16 * bands) * (1.0 - smoothstep(108.0, 116.0, r));

  // Ring of the four sides
  float own = turn(a - uYaw), turned = abs(own);
  int side = turned < 0.7854 ? 0 : turned > 2.3562 ? 2 : own > 0.0 ? 1 : 3;
  float off = side == 0 ? turned : side == 2 ? 3.1415927 - turned : abs(turned - 1.5707963);
  vec3 tint = side == 0 ? uColours[0] : side == 1 ? uColours[1] : side == 2 ? uColours[2] : uColours[3];
  float strength = pick(uStrength, side), open = pick(uOpen, side), ready = pick(uCast, side);
  float mark = abs(uMark - float(side)) < 0.5 ? 1.0 : 0.0;
  float gapAt = 0.7854 - 1.0 / max(r, 1.0);
  float arc = 1.0 - smoothstep(gapAt, gapAt + fwidth(off) * 1.5, off);
  float band = 1.0 - smoothstep(0.75, 0.75 + fwidth(r) * 1.5, abs(r - 29.2));
  float filled = smoothstep(strength * 0.76 + 0.004, strength * 0.76 - 0.004, off);
  c += tint * arc * band * (0.12 + 0.75 * filled) * (1.0 - open);
  c += tint * arc * exp(-abs(r - 29.2) * 0.5) * ready * (0.35 + 0.25 * sin(uTime * 9.0)) * (1.0 - open);
  float beat = 0.6 + 0.4 * sin(uTime * 5.0);
  c += mix(tint, vec3(1.0), 0.35) * mark * (1.0 - open) * arc * (stroke(r - 32.0, 0.22) * 0.9 + stroke(r - 33.4, 0.10) * 0.6) * beat;

  // An open side: strike here
  float wedge = open * (1.0 - smoothstep(0.66, 0.785, off)) * smoothstep(26.0, 28.0, r) * (1.0 - smoothstep(34.0, 66.0, r));
  float arrows = smoothstep(0.0, 0.08, fract((r + abs(off) * 14.0 + uTime * 9.0) / 9.0)) * smoothstep(0.42, 0.3, fract((r + abs(off) * 14.0 + uTime * 9.0) / 9.0));
  c += vec3(1.0, 0.74, 0.30) * wedge * (0.13 + 0.17 * arrows);
  c += vec3(1.0, 0.80, 0.42) * open * stroke(off * r - 0.7 * r, 0.12) * step(28.0, r) * (1.0 - smoothstep(34.0, 66.0, r)) * 0.8;

  // Eclipse: light everywhere, except behind the moons
  float shade = 0.0, brink = 1e3;
  for (int i = 0; i < 2; i++) {
    float angle = i == 0 ? uMoons.x : uMoons.z, there = i == 0 ? uMoons.y : uMoons.w;
    if (there < 0.5) continue;
    float d = (${RAID.eclipse.shade.toFixed(3)} - abs(turn(a - angle))) * r;
    float behind = smoothstep(-0.3, 0.6, d) * smoothstep(${(RAID.moon.orbit - 6).toFixed(1)}, ${(RAID.moon.orbit - 2).toFixed(1)}, r);
    shade = max(shade, behind);
    if (r > ${(RAID.moon.orbit + RAID.moon.radius * 0.8).toFixed(1)}) brink = min(brink, abs(d));
  }
  float disc = 1.0 - smoothstep(${RAID.arena.toFixed(1)} - 1.0, ${RAID.arena.toFixed(1)} + 0.5, r);
  float beams = 0.75 + 0.25 * sin(a * 40.0 + sin(a * 13.0) * 3.0 + uTime * 0.7);
  c += vec3(1.0, 0.62, 0.22) * uLight * disc * (1.0 - shade) * beams * (0.15 + 0.75 * exp(-r * 0.03));
  c *= 1.0 - 0.7 * shade * uLight;
  c += vec3(0.20, 0.62, 1.0) * disc * (uWarn + uLight * 0.8) * (stroke(brink, 0.22) + shade * (0.13 + 0.05 * sin(uTime * 5.0)));

  c *= 1.0 - smoothstep(0.0, 1.0, (r - ${RAID.arena.toFixed(1)}) / 8.0);
  gl_FragColor = vec4(c, 0.0);
}`;

/** Sky and ground of the Hollow Sun. */
export class SunSky {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  readonly dawn = { value: 0 };
  readonly dial: Record<'uYaw' | 'uEdge' | 'uLight' | 'uWarn' | 'uMark', THREE.IUniform<number>> & Record<'uStrength' | 'uOpen' | 'uCast' | 'uMoons', THREE.IUniform<THREE.Vector4>>;

  constructor() {
    const sky = new THREE.Mesh(
      new THREE.IcosahedronGeometry(10, 3),
      new THREE.ShaderMaterial({
        vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false,
        uniforms: { uTime: this.time, uDawn: this.dawn, uSun: { value: new THREE.Vector3(-0.34, 0.13, 1).normalize() } },
      })
    );
    sky.frustumCulled = false;
    sky.renderOrder = -20;

    const vector = () => ({ value: new THREE.Vector4() });
    this.dial = {
      uYaw: { value: 0 }, uEdge: { value: RAID.arena }, uLight: { value: 0 }, uWarn: { value: 0 }, uMark: { value: -1 },
      uStrength: vector(), uOpen: vector(), uCast: vector(), uMoons: vector(),
    };
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(RAID.arena + 9, 96).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: floorVertex, fragmentShader: floorFragment, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...this.dial, uTime: this.time, uDawn: this.dawn, uColours: { value: SIDES.map((side) => new THREE.Color(POWERS[FACES[side]].color)) } },
      })
    );
    floor.position.y = -1.2;
    floor.renderOrder = -8;
    this.group.add(sky, floor);
  }

  update(dt: number) {
    this.time.value += dt;
  }
}
