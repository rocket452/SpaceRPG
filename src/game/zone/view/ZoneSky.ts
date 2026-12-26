import * as THREE from 'three';
import { NOISE } from '../../../fx/shared';
import { AREAS, ZONE_TUNING } from '../zoneData';

// Hardware interpolation and mipmaps keep the dust smooth towards the horizon.
function noiseTile() {
  const data = new Uint8Array(128 * 128);
  let seed = 831;
  for (let i = 0; i < data.length; i++) data[i] = (seed = (seed * 48271) % 2147483647) & 255;
  const tile = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

const seaVertex = /* glsl */ `
varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const seaFragment = (count: number) => /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uAreas[${count}];
uniform vec3 uColours[${count}];
varying vec3 vAt;
float dust(vec2 p) { return texture2D(uNoise, p / 128.0).r; }
void main() {
  vec2 p = vAt.xz;
  vec3 tint = vec3(0.034, 0.12, 0.21);
  for (int i = 0; i < ${count}; i++) {
    float influence = 1.0 - smoothstep(uAreas[i].z * 0.35, uAreas[i].z * 1.35, distance(p, uAreas[i].xy));
    tint = mix(tint, uColours[i], influence * 0.8);
  }
  vec2 drift = vec2(0.6, 0.25) * uTime;
  vec2 fold = vec2(dust(p * 0.009), dust(p.yx * 0.013 + 32.0));
  vec2 q = (p + drift) * 0.018 + 2.2 * fold;
  float gas = 0.5 * dust(q) + 0.28 * dust(q * 2.17) + 0.15 * dust(q * 4.1) + 0.07 * dust(q * 8.3);
  float wisps = dust((p - drift) * 0.043 + vec2(gas, fold.y) * 3.2);
  float light = smoothstep(0.36, 0.92, gas * 0.8 + wisps * 0.34);
  float fade = 1.0 - smoothstep(180.0, 620.0, distance(p, cameraPosition.xz));
  gl_FragColor = vec4(tint * (0.016 + 0.43 * light * light) * fade, 0.0);
}`;

/** A cloud of coloured dust. */
export interface Dust { x: number; z: number; radius: number; color: string }
/** Dark and light bands of the planet, its pale ones, and the light along its rim. Red, green and blue from 0 to 1. */
export interface PlanetPaint { dark: string; light: string; pale: string; rim: string; rings: string }
const RED_GIANT: PlanetPaint = { dark: '0.16, 0.053, 0.13', light: '0.92, 0.36, 0.15', pale: '1.0, 0.79, 0.54', rim: '1.1, 0.59, 0.28', rings: '0.61, 0.36, 0.22' };

/** The coloured dust below the ships and a distant, ringed planet. */
export class ZoneSky {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly planet: THREE.Group;
  private readonly motes: THREE.Points;
  private readonly dust = noiseTile();

  constructor(areas: readonly Dust[] = AREAS, paint = RED_GIANT) {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: seaVertex, fragmentShader: seaFragment(areas.length), transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uTime: this.time, uNoise: { value: this.dust },
          uAreas: { value: areas.map((a) => new THREE.Vector4(a.x, a.z, a.radius, 0)) },
          uColours: { value: areas.map((a) => new THREE.Color(a.color).multiplyScalar(0.42)) },
        },
      })
    );
    sea.position.y = -62;
    sea.renderOrder = -8;

    this.planet = buildPlanet(this.time, paint);
    this.motes = buildMotes();
    this.group.add(sea, this.planet, this.motes);
  }

  dispose() {
    this.dust.dispose();
  }

  update(dt: number, camera: THREE.Vector3, centre: { x: number; z: number }) {
    this.time.value += dt;
    // Far away, so it hardly moves when you fly
    this.planet.position.set(camera.x * 0.94 - 335, -73, camera.z * 0.94 + 2540);
    const uniforms = (this.motes.material as THREE.ShaderMaterial).uniforms;
    uniforms.uCentre.value.set(centre.x, 0, centre.z);
  }
}

// The sun and both shadows are in the planet's tilted frame. Only the cloud bands rotate.
const sunlight = /* glsl */ `
const vec3 sun = normalize(vec3(0.86, 0.39, 0.12));
float density(float r) {
  float inner = smoothstep(1.14, 1.36, r) * (1.0 - smoothstep(1.54, 1.58, r));
  float outer = smoothstep(1.61, 1.63, r) * (1.0 - smoothstep(1.86, 1.93, r));
  return inner * 0.82 + outer * 0.46;
}`;
const planetVertex = /* glsl */ `
varying vec3 vLocal;
varying vec3 vEye;
void main() {
  vLocal = position;
  vEye = (cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz) * mat3(modelMatrix);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

function buildPlanet(time: THREE.IUniform<number>, paint: PlanetPaint): THREE.Group {
  const group = new THREE.Group();
  group.scale.setScalar(291);
  group.rotation.set(-0.29, 0, -0.32);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    vertexShader: planetVertex,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal, vEye;
      uniform float uTime;
      ${NOISE}
      ${sunlight}
      void main() {
        vec3 n = normalize(vLocal);
        float t = uTime * 0.004;
        vec3 p = vec3(n.x * cos(t) + n.z * sin(t), n.y, n.z * cos(t) - n.x * sin(t));
        float latitude = n.y + 0.07 * (noise3(p * 5.0) - 0.5) + 0.025 * (noise3(p * 17.0) - 0.5);
        float storms = noise3(vec3(p.x * 3.0, latitude * 24.0, p.z * 3.0));
        float band = 0.4 + 0.24 * sin(23.0 * latitude) + 0.15 * sin(57.0 * latitude) + storms * 0.42;
        vec3 gas = mix(vec3(${paint.dark}), vec3(${paint.light}), band);
        gas = mix(gas, vec3(${paint.pale}), smoothstep(0.7, 1.15, band));
        float alongRay = -n.y / sun.y;
        float shade = 1.0 - 0.82 * step(0.0, alongRay) * density(length(n + sun * alongRay));
        float day = dot(n, sun);
        float rim = pow(1.0 - clamp(dot(n, normalize(vEye)), 0.0, 1.0), 3.0);
        vec3 lit = gas * max(day, 0.0) * shade + vec3(0.009, 0.011, 0.048) + 0.016 * gas;
        lit += rim * mix(vec3(0.05, 0.08, 0.19), vec3(${paint.rim}), smoothstep(-0.25, 0.65, day));
        gl_FragColor = vec4(lit, 1.0);
      }`,
    uniforms: { uTime: time },
  }));
  const rings = new THREE.Mesh(new THREE.RingGeometry(1.14, 1.93, 112).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, forceSinglePass: true, depthWrite: false,
    vertexShader: planetVertex,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal;
      ${sunlight}
      void main() {
        float r = length(vLocal);
        float bands = 0.78 + 0.14 * sin(76.0 * r) + 0.08 * sin(154.0 * r);
        float alongRay = max(0.0, -dot(vLocal, sun));
        float light = smoothstep(0.93, 1.05, length(vLocal + sun * alongRay));
        vec3 colour = mix(vec3(0.035, 0.024, 0.062), vec3(${paint.rings}), light);
        gl_FragColor = vec4(colour, density(r) * bands);
      }`,
  }));
  rings.renderOrder = -9;
  group.add(globe, rings);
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
        gl_FragColor = vec4(vec3(0.62, 0.86, 0.95) * (1.0 - smoothstep(0.1, 0.5, d)) * 0.36 * vLight, 1.0);
      }`,
  }));
  points.frustumCulled = false;
  return points;
}

/** Fog that swallows rocks and ships far away. */
export const zoneFog = () => new THREE.FogExp2(0x101b33, 0.0038);
export const SAFE_RADIUS = ZONE_TUNING.safeRadius;
