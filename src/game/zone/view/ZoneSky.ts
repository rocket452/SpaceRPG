import * as THREE from 'three';
import { NOISE } from '../../../fx/shared';
import { AREAS, ZONE_TUNING } from '../zoneData';

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); // always around the camera
  gl_Position = at.xyww;
}`;
/** The clouds take many steps to work out and never change, so they are drawn once, all around, into a cube. */
const cloudFragment = /* glsl */ `
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  vec3 colour = mix(vec3(0.020, 0.058, 0.085), vec3(0.008, 0.012, 0.035), smoothstep(-0.05, 0.75, up));
  float cloud = noise3(d * 2.6 + 4.0) * 0.6 + noise3(d * 6.1) * 0.28 + noise3(d * 13.0) * 0.12;
  float band = exp(-pow((d.y - 0.22 - 0.16 * sin(atan(d.x, d.z) * 2.0)) * 4.2, 2.0));
  float veil = smoothstep(0.42, 0.85, cloud) * band;
  colour += veil * mix(vec3(0.05, 0.22, 0.26), vec3(0.24, 0.09, 0.26), smoothstep(-0.6, 0.6, d.x + 0.4 * d.z));
  colour += smoothstep(0.66, 0.95, cloud) * band * vec3(0.20, 0.13, 0.07);
  gl_FragColor = vec4(colour, 1.0);
}`;
const skyFragment = /* glsl */ `
uniform samplerCube uClouds;
varying vec3 vDir;
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  vec3 colour = textureCube(uClouds, d).rgb;
  // stars, in two sizes
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 70.0 : 130.0;
    vec3 cell = floor(d * size);
    float pick = hash3(cell + float(i) * 17.0);
    float bright = step(0.985, pick) * smoothstep(0.42, 0.0, length(fract(d * size) - 0.5)) * (i == 0 ? 1.0 : 0.55);
    colour += bright * mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.86, 0.66), hash3(cell + 3.0));
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

const seaVertex = /* glsl */ `
varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const seaFragment = /* glsl */ `
uniform float uTime;
uniform vec4 uAreas[${AREAS.length}];     // x, z, radius
uniform vec3 uColours[${AREAS.length}];
varying vec3 vAt;
${NOISE}
void main() {
  vec2 p = vAt.xz;
  vec3 tint = vec3(0.030, 0.105, 0.150);
  for (int i = 0; i < ${AREAS.length}; i++) {
    float near = 1.0 - smoothstep(uAreas[i].z * 0.35, uAreas[i].z * 1.35, distance(p, uAreas[i].xy));
    tint = mix(tint, uColours[i], near * 0.8);
  }
  vec2 drift = vec2(uTime * 0.6, uTime * 0.25);
  float swirl = noise2(p * 0.008 + 9.0) * 3.0;
  float cloud = fbm2((p + drift) * 0.021 + swirl);
  float wisps = fbm2((p - drift * 1.6) * 0.058 + swirl * 1.7);
  float light = smoothstep(0.30, 0.95, cloud * 0.72 + wisps * 0.38);
  float away = distance(p, cameraPosition.xz);
  float fade = 1.0 - smoothstep(260.0, 720.0, away);
  gl_FragColor = vec4(tint * (0.05 + 0.85 * light * light) * fade, 0.0);
}`;

/** Backdrop of the zone: sky around it and a sea of glowing dust below, coloured by area. */
export class ZoneSky {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly planet: THREE.Group;
  private readonly motes: THREE.Points;
  private readonly clouds = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, depthBuffer: false });

  constructor() {
    const sky = new THREE.Mesh(
      new THREE.IcosahedronGeometry(10, 3),
      new THREE.ShaderMaterial({
        vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false,
        uniforms: { uClouds: { value: this.clouds.texture } },
      })
    );
    sky.frustumCulled = false;
    sky.renderOrder = 10; // after everything solid, so that nothing is drawn where rocks hide it
    sky.onBeforeRender = (renderer) => {
      sky.onBeforeRender = () => undefined;
      this.drawClouds(renderer);
    };

    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: seaVertex, fragmentShader: seaFragment, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uTime: this.time,
          uAreas: { value: AREAS.map((a) => new THREE.Vector4(a.x, a.z, a.radius, 0)) },
          uColours: { value: AREAS.map((a) => new THREE.Color(a.color).multiplyScalar(0.42)) },
        },
      })
    );
    sea.position.y = -62;
    sea.renderOrder = -8;

    this.planet = buildPlanet();
    this.motes = buildMotes();
    this.group.add(sky, sea, this.planet, this.motes);
  }

  dispose() {
    this.clouds.dispose();
  }

  private drawClouds(renderer: THREE.WebGLRenderer) {
    const material = new THREE.ShaderMaterial({ vertexShader: skyVertex, fragmentShader: cloudFragment, side: THREE.BackSide, depthWrite: false, depthTest: false });
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), material);
    ball.frustumCulled = false;
    new THREE.CubeCamera(0.1, 100, this.clouds).update(renderer, new THREE.Scene().add(ball));
    ball.geometry.dispose();
    material.dispose();
  }

  update(dt: number, camera: THREE.Vector3, centre: { x: number; z: number }) {
    this.time.value += dt;
    // Far away, so it hardly moves when you fly
    this.planet.position.set(camera.x * 0.94 - 1500, 330, camera.z * 0.94 + 2100);
    this.planet.children[0].rotation.y += dt * 0.004;
    const uniforms = (this.motes.material as THREE.ShaderMaterial).uniforms;
    uniforms.uCentre.value.set(centre.x, 0, centre.z);
  }
}

function buildPlanet(): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.IcosahedronGeometry(420, 5);
  const at = geometry.attributes.position;
  const colours = new Float32Array(at.count * 3);
  const bands = ['#e8b98a', '#c98a6b', '#8f5f6e', '#d9a27c', '#6d4a68', '#b7796a'].map((c) => new THREE.Color(c));
  for (let i = 0; i < at.count; i += 3) {
    const y = (at.getY(i) + at.getY(i + 1) + at.getY(i + 2)) / 3 / 420;
    const x = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3 / 420;
    const colour = bands[Math.floor((y * 4.4 + 0.25 * Math.sin(x * 5) + 9) * 1.4) % bands.length];
    for (let k = 0; k < 3; k++) colour.toArray(colours, (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const ball = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, fog: false }));
  const ringGeometry = new THREE.RingGeometry(560, 900, 90, 4);
  const ringAt = ringGeometry.attributes.position;
  const ringColours = new Float32Array(ringAt.count * 3);
  for (let i = 0; i < ringAt.count; i++) {
    const r = Math.hypot(ringAt.getX(i), ringAt.getY(i));
    new THREE.Color('#e6c9a4').multiplyScalar([0.05, 0.4, 0.16, 0.3, 0.02][Math.round((r - 560) / 85)] ?? 0.1).toArray(ringColours, i * 3);
  }
  ringGeometry.setAttribute('color', new THREE.BufferAttribute(ringColours, 3));
  const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  ring.rotation.set(-1.25, 0.32, 0);
  group.add(ball, ring);
  return group;
}

/** Dust that hangs in the air around the ship. It shows how fast you are flying. */
function buildMotes(): THREE.Points {
  const count = 360;
  const at = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) at.set([Math.random() * 220, Math.random() * 46 - 34, Math.random() * 220], i * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCentre: { value: new THREE.Vector3() }, uScale: { value: 620 } },
    vertexShader: /* glsl */ `
      uniform vec3 uCentre;
      uniform float uScale;
      varying float vLight;
      void main() {
        // The box of dust repeats, so there is always some around the ship
        vec2 near = mod(position.xz - uCentre.xz, 220.0) - 110.0;
        vec4 at = viewMatrix * vec4(near.x + uCentre.x, position.y, near.y + uCentre.z, 1.0);
        vLight = 1.0 - smoothstep(70.0, 108.0, length(near));
        gl_Position = projectionMatrix * at;
        gl_PointSize = clamp(uScale * 0.17 / -at.z, 1.0, 5.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vLight;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.62, 0.86, 0.95) * smoothstep(0.5, 0.1, d) * 0.36 * vLight, 1.0);
      }`,
  }));
  points.frustumCulled = false;
  return points;
}

/** Fog that swallows rocks and ships far away. */
export const zoneFog = () => new THREE.FogExp2(0x07202c, 0.0034);
export const SAFE_RADIUS = ZONE_TUNING.safeRadius;
