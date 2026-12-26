import * as THREE from 'three';
import { fxMaterial, NOISE } from '../../../fx/shared';
import { STORM, TONE_COLOR } from '../stormData';

/** More waves than ever run at once. */
export const WAVES = 12;
const SEA = -13;

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); // always around the camera
  gl_Position = at.xyww;
}`;
/** Inside the eye of a storm: a wall of turning clouds, open at the top. `uDawn` lets the sun in. */
const skyFragment = /* glsl */ `
uniform float uTime, uDawn, uGloom;
uniform vec4 uFlash;      // bearing, height, strength, seed
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float turned = atan(d.x, d.z) - d.y * 1.5 + uTime * 0.018;
  // Banks of cloud that stand on the horizon: small and steep below, wide and thin above
  vec3 at = vec3(sin(turned) * 4.2, d.y * 11.0, cos(turned) * 4.2);
  float big = noise3(at + 3.0), mid = noise3(at * vec3(2.3, 2.0, 2.3) + 9.0), small = noise3(at * vec3(5.2, 4.4, 5.2) + 21.0);
  float cloud = big * 0.50 + (1.0 - abs(2.0 * mid - 1.0)) * 0.33 + small * 0.17;
  float above = smoothstep(-0.10, 0.55, d.y);

  vec3 dark = mix(vec3(0.006, 0.017, 0.040), vec3(0.42, 0.33, 0.33), uDawn);
  vec3 lit = mix(vec3(0.085, 0.175, 0.250), vec3(1.05, 0.80, 0.58), uDawn);
  vec3 colour = mix(dark, lit, smoothstep(0.34, 0.80, cloud) * (0.42 + 0.75 * above));
  colour += mix(vec3(0.10, 0.26, 0.32), vec3(0.9, 0.55, 0.25), uDawn) * pow(smoothstep(0.52, 0.86, cloud), 2.0) * 0.55; // lit crests
  colour += mix(vec3(0.020, 0.070, 0.095), vec3(0.30, 0.18, 0.08), uDawn) * exp(-abs(d.y) * 14.0);                    // haze on the horizon
  colour *= 1.0 - 0.45 * uGloom;

  // The opening above, with a ragged silver edge
  float open = smoothstep(0.50, 0.66, d.y + (cloud - 0.5) * 0.42);
  vec3 clear = mix(vec3(0.030, 0.085, 0.125), vec3(0.26, 0.50, 0.72), uDawn);
  vec3 cell = floor(d * 150.0);
  clear += step(0.992, hash3(cell)) * smoothstep(0.42, 0.0, length(fract(d * 150.0) - 0.5)) * (1.0 - uDawn);
  colour = mix(colour, clear, open);
  colour += open * (1.0 - open) * mix(vec3(0.50, 0.78, 0.86), vec3(1.5, 1.0, 0.55), uDawn);

  // Lightning far away: it lights the clouds from inside, with one thin branch
  float side = atan(sin(atan(d.x, d.z) - uFlash.x), cos(atan(d.x, d.z) - uFlash.x));
  float near = length(vec2(side, (d.y - uFlash.y) * 1.3));
  float zig = side + (noise2(vec2(d.y * 16.0, uFlash.w)) - 0.5) * 0.22 + (noise2(vec2(d.y * 60.0, uFlash.w)) - 0.5) * 0.05;
  float branch = exp(-abs(zig) * 260.0) * smoothstep(uFlash.y + 0.24, uFlash.y + 0.1, d.y) * smoothstep(-0.1, 0.05, d.y);
  colour += uFlash.z * (1.0 - open) * (vec3(0.30, 0.46, 0.62) * exp(-near * 3.4) * (0.25 + cloud * cloud * 2.4) + vec3(1.1, 1.5, 1.9) * branch);
  gl_FragColor = vec4(colour, 1.0);
}`;

const flatVertex = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** Clouds below the ships, drawn into a slow spiral. Thin enough to see what swims under them. */
const seaFragment = /* glsl */ `
uniform float uTime, uDawn, uGloom;
varying vec2 vAt;
${NOISE}
void main() {
  float r = length(vAt);
  float twist = log(r + 26.0) * 1.9 - uTime * 0.035;
  float s = sin(twist), c = cos(twist);
  vec2 p = vec2(vAt.x * c - vAt.y * s, vAt.x * s + vAt.y * c);
  float soft = fbm2(p * 0.021 + 5.0);
  float fine = fbm2(p * 0.062 - uTime * 0.02);
  float cloud = smoothstep(0.32, 0.80, soft * 0.66 + fine * 0.34);
  float far = smoothstep(120.0, 520.0, r);
  vec3 dark = mix(vec3(0.001, 0.008, 0.022), vec3(0.15, 0.22, 0.34), uDawn);
  vec3 lit = mix(vec3(0.018, 0.062, 0.092), vec3(0.92, 0.72, 0.56), uDawn);
  vec3 colour = mix(dark, lit, cloud * (0.55 + 0.45 * far)) * (1.0 - 0.4 * uGloom);
  colour = mix(colour, mix(vec3(0.016, 0.044, 0.072), vec3(0.80, 0.62, 0.50), uDawn), far * 0.85);
  // Light that falls through the opening
  colour += mix(vec3(0.010, 0.052, 0.066), vec3(0.20, 0.14, 0.07), uDawn) * exp(-r * r * 0.00006) * (0.45 + 0.8 * cloud) * (1.0 - 0.7 * uGloom);
  float cover = mix(0.62 + 0.3 * cloud, 1.0, smoothstep(90.0, 200.0, r));
  gl_FragColor = vec4(colour * cover, cover);
}`;

/** Everything flat that belongs to the fight: the edge, the waves of the song, Ondrith's four sides, and its shadow while it is below. */
const groundFragment = /* glsl */ `
uniform float uTime, uEdge, uCurrent, uMark, uBelow, uGrounded;
uniform vec4 uBoss;                   // place, sine and cosine of the heading
uniform vec4 uStrength, uOpen;        // one number for each of SIDES
uniform vec4 uWaves[${WAVES}];        // centre, radius, strength. Below zero: violet
uniform vec3 uGold, uViolet;
varying vec2 vAt;
float stroke(float d, float w) { float s = fwidth(d); return 1.0 - smoothstep(w, w + s * 1.5, abs(d)); }
float pick(vec4 v, int i) { return i == 0 ? v.x : i == 1 ? v.y : i == 2 ? v.z : v.w; }
void main() {
  float r = length(vAt), a = atan(vAt.x, vAt.y);
  vec3 c = vec3(0.0);
  float inside = 1.0 - smoothstep(uEdge - 0.3, uEdge + 0.3, r);

  // Edge, and a few marks to judge distances by
  vec3 silver = vec3(0.30, 0.52, 0.58);
  c += silver * (stroke(r - uEdge, 0.25) * 0.75 + exp(-abs(r - uEdge) * 0.6) * 0.09);
  c += silver * stroke(r - ${STORM.deep.orbit.toFixed(1)}, 0.07) * 0.13;
  float tick = abs(fract(a / 0.1308997 + 0.5) - 0.5) * 0.1308997 * r;
  c += silver * stroke(tick, 0.09) * step(uEdge - 3.4, r) * inside * 0.35;

  // The current of the last phase
  if (uCurrent > 0.001) {
    float lane = floor(r / 7.0), run = fract(a * floor(6.0 + lane * 1.5) / 6.2831853 - uTime * ${(STORM.current / 6.2831853).toFixed(4)} * floor(6.0 + lane * 1.5) / (lane * 7.0 + 9.0) + lane * 0.37);
    float line = (1.0 - smoothstep(0.0, 0.06 + fwidth(r) / 7.0, abs(fract(r / 7.0) - 0.5))) * smoothstep(20.0, 80.0, r);
    c += vec3(0.16, 0.42, 0.48) * uCurrent * line * smoothstep(0.35, 0.9, run) * (1.0 - smoothstep(0.96, 1.0, run)) * inside * 0.22;
  }

  // Calculate derivatives before fragments diverge at the wave edges. Some drivers
  // return zero for fwidth(d) after a per-pixel continue, collapsing the smoothstep.
  vec2 dx = dFdx(vAt), dy = dFdy(vAt);
  // Waves: a solid front for gold, a broken one for violet
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = uWaves[i];
    float strength = abs(w.w);
    if (strength < 0.01) continue;
    vec2 off = vAt - w.xy;
    float far = length(off), d = far - w.z;
    if (d > 1.6 || d < -16.0) continue;
    bool gold = w.w > 0.0;
    float dash = gold ? 1.0 : smoothstep(0.30, 0.36, abs(fract(atan(off.x, off.y) * max(6.0, floor(w.z * 0.9)) / 6.2831853) - 0.5) * 2.0);
    vec2 normal = off / max(far, 0.001);
    float aa = max(0.001, 1.5 * (abs(dot(normal, dx)) + abs(dot(normal, dy))));
    float front = 1.0 - smoothstep(0.75, 0.75 + aa, abs(d));
    float second = gold ? 0.0 : 1.0 - smoothstep(0.22, 0.22 + aa, abs(d + 2.6));
    float tail = step(d, 0.0) * exp(d * 0.30);
    c += (gold ? uGold : uViolet) * strength * inside * (front * dash * 1.15 + second * 0.7 + tail * 0.20);
  }

  // Ondrith seen from above: how far ahead and how far to its left, stretched like its sides
  vec2 off = vAt - uBoss.xy;
  vec2 seen = vec2(dot(off, vec2(uBoss.w, -uBoss.z)) / ${STORM.body.narrow.toFixed(2)}, dot(off, uBoss.zw));
  float ring = length(seen), turned = atan(seen.x, seen.y), wide = abs(turned);
  int side = wide < 0.7854 ? 0 : wide > 2.3562 ? 2 : turned > 0.0 ? 1 : 3;
  float along = side == 0 ? wide : side == 2 ? 3.1415927 - wide : abs(wide - 1.5707963);
  vec3 tint = side == 0 || side == 2 ? uGold : uViolet;
  float up = 1.0 - uBelow, open = pick(uOpen, side), full = pick(uStrength, side);
  float mark = abs(uMark - float(side)) < 0.5 ? 1.0 : 0.0;
  float edge = fwidth(ring) * 1.5;
  float arc = 1.0 - smoothstep(0.735, 0.735 + fwidth(along) * 1.5, along);
  float band = 1.0 - smoothstep(0.85, 0.85 + edge, abs(ring - 46.0));
  float filled = smoothstep(full * 0.735 + 0.004, full * 0.735 - 0.004, along);
  c += tint * up * arc * band * (0.10 + 0.75 * filled) * (1.0 - open);
  float beat = 0.6 + 0.4 * sin(uTime * 5.0);
  float chevron = 1.0 - smoothstep(0.5, 0.5 + edge, abs(ring - 50.5 - along * 5.0));
  c += mix(tint, vec3(1.0), 0.4) * up * mark * (1.0 - open) * arc * (chevron * step(along, 0.4) + (1.0 - smoothstep(0.25, 0.25 + edge, abs(ring - 48.6))) * 0.7) * beat;
  // Open: strike here
  float flow = fract((ring + uTime * 14.0) / 9.0);
  float strike = smoothstep(0.0, 0.08, flow) * smoothstep(0.45, 0.3, flow);
  c += vec3(1.0, 0.72, 0.28) * up * open * (1.0 - smoothstep(0.70, 0.785, along)) * smoothstep(38.0, 42.0, ring) * (1.0 - smoothstep(50.0, 78.0, ring)) * (0.10 + 0.16 * strike) * (1.0 + 0.5 * uGrounded);

  // While it is below: a soft shape with rings running away from it
  float deep = length(seen * vec2(1.25, 1.0));
  c += vec3(0.16, 0.55, 0.72) * uBelow * (exp(-deep * 0.055) * 0.30 + exp(-deep * 0.05) * pow(0.5 + 0.5 * sin(deep * 0.42 - uTime * 5.0), 6.0) * 0.30);

  gl_FragColor = vec4(c * (1.0 - smoothstep(uEdge, uEdge + 6.0, r)), 0.0);
}`;

type Num = THREE.IUniform<number>;

/** Sky, clouds below and the ground of the fight. */
export class StormSky {
  readonly group = new THREE.Group();
  readonly time: Num = { value: 0 };
  readonly dawn: Num = { value: 0 };
  readonly gloom: Num = { value: 0 };
  readonly ground = {
    uEdge: { value: STORM.arena }, uCurrent: { value: 0 }, uMark: { value: -1 }, uBelow: { value: 1 }, uGrounded: { value: 0 },
    uBoss: { value: new THREE.Vector4(0, 0, 0, 1) }, uStrength: { value: new THREE.Vector4() }, uOpen: { value: new THREE.Vector4() },
    uWaves: { value: Array.from({ length: WAVES }, () => new THREE.Vector4()) },
  };
  private readonly flash = { value: new THREE.Vector4(0, 0.2, 0, 0) };
  private flashIn = 3;

  constructor() {
    const shared = { uTime: this.time, uDawn: this.dawn, uGloom: this.gloom };
    const sky = new THREE.Mesh(
      new THREE.IcosahedronGeometry(10, 3),
      new THREE.ShaderMaterial({ vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false, uniforms: { ...shared, uFlash: this.flash } })
    );
    sky.frustumCulled = false;
    sky.renderOrder = -20;
    const sea = new THREE.Mesh(new THREE.CircleGeometry(620, 72).rotateX(-Math.PI / 2), fxMaterial(flatVertex, seaFragment, shared));
    sea.position.y = SEA;
    sea.renderOrder = -10;
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(STORM.arena + 7, 96).rotateX(-Math.PI / 2),
      fxMaterial(flatVertex, groundFragment, { ...this.ground, uTime: this.time, uGold: { value: new THREE.Color(TONE_COLOR.gold) }, uViolet: { value: new THREE.Color(TONE_COLOR.violet) } })
    );
    ground.position.y = -1.2;
    ground.renderOrder = -8;
    this.group.add(sky, sea, ground);
  }

  /** Lightning at a bearing. Without one, somewhere far away. */
  strike(angle = Math.random() * 6.28, strength = 0.7) {
    this.flash.value.set(angle, 0.12 + Math.random() * 0.2, strength, Math.random() * 90);
  }

  update(dt: number, wild: number) {
    this.time.value += dt;
    const { value } = this.flash;
    // Fades with one flicker
    value.z = Math.max(0, value.z - dt * (value.z > 0.4 ? 2.6 : 0.9));
    this.flashIn -= dt * wild;
    if (this.flashIn > 0) return;
    this.flashIn = 4 + Math.random() * 6;
    this.strike();
  }
}
