import * as THREE from 'three';
import { NOISE } from './shared';

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = at.xyww;
}`;

// Paint once in direction space. Both the dust lanes and the fine ridges meet across cube faces.
const nebula = /* glsl */ `
varying vec3 vDir;
${NOISE}
float cloud(vec3 p) {
  float n = 0.0;
  float weight = 0.51;
  for (int i = 0; i < 6; i++) {
    n += weight * noise3(p);
    p = p.yzx * 2.08 + vec3(5.0, 17.0, 3.0);
    weight *= 0.5;
  }
  return n;
}
void main() {
  vec3 d = normalize(vDir);
  float bend = noise3(d * 3.8 + 7.0) - 0.5;
  float latitude = d.y - 0.31 * d.x + 0.13 * d.x * d.z - 0.04 + bend * 0.38;
  float belt = exp(-11.0 * latitude * latitude);
  vec3 p = d * vec3(5.0, 8.0, 5.0);
  float folds = cloud(p + 2.3 * bend);
  float gas = cloud(p * 2.5 + folds * 4.0);
  float light = smoothstep(0.26, 0.82, 0.5 * (folds + gas));
  float dust = 1.0 - smoothstep(0.34, 0.53, folds + gas * 0.13);
  float strand = exp(-28.0 * abs(folds + 0.3 * gas - 0.81));
  vec3 ink = vec3(0.0015, 0.003, 0.012);
  vec3 teal = vec3(0.012, 0.21, 0.32);
  vec3 violet = vec3(0.135, 0.041, 0.32);
  vec3 tint = mix(teal, violet, smoothstep(-0.42, 0.42, d.x - 0.16 * d.z + bend));
  vec3 haze = tint * light * light + strand * light * vec3(0.11, 0.12, 0.15);
  haze += smoothstep(0.72, 0.97, light) * vec3(0.24, 0.12, 0.075);
  vec3 colour = ink + vec3(0.003, 0.007, 0.017) * gas + (0.055 + belt * 0.78) * haze * (1.0 - dust * 0.94);
  // Leave a dark field below the horizon for flight marks and combat text.
  float horizon = smoothstep(-0.39, 0.09, d.y);
  colour = mix(ink, colour, 0.12 + 0.88 * horizon);
  colour += vec3(0.004, 0.015, 0.028) * exp(-22.0 * d.y * d.y);
  gl_FragColor = vec4(colour, 1.0);
}`;

/** Stars stay sharp at every resolution. A local seed keeps the sky independent of game randomness. */
function stars() {
  const count = 6400;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  let seed = 452;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const y = random() * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    positions.set([Math.sin(angle) * r, y, Math.cos(angle) * r], i * 3);
    sizes[i] = random() ** 5;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { uRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size;
      uniform float uRatio;
      varying vec3 vTint;
      varying float vStar;
      void main() {
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
        gl_PointSize = (2.2 + size * 4.0 + 9.0 * pow(size, 12.0)) * uRatio;
        vStar = size;
        vTint = mix(vec3(0.42, 0.72, 1.0), vec3(1.0, 0.80, 0.58), fract(position.x * 543.2));
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vTint;
      varying float vStar;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        float flare = smoothstep(0.83, 1.0, vStar);
        float core = exp(-r * (3.5 + vStar * 10.0 + 42.0 * flare));
        float rays = exp(-36.0 * min(abs(p.x), abs(p.y))) * max(0.0, 1.0 - r);
        float light = core * (0.16 + vStar) + flare * (0.22 * rays + 0.09 * exp(-r * 4.0));
        gl_FragColor = vec4(vTint * light, 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -10;
  return points;
}

/** The zone and the fleet share a sky. The two five-ship raids have their own. */
export class SpaceSky {
  readonly group = new THREE.Group();
  private readonly clouds = new THREE.WebGLCubeRenderTarget(384, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly field = stars();
  private readonly sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      uniform samplerCube uClouds;
      uniform float uStrength;
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(textureCube(uClouds, vDir).rgb * uStrength, 1.0); }`,
    uniforms: { uClouds: { value: this.clouds.texture }, uStrength: { value: 1 } },
    side: THREE.BackSide, depthWrite: false,
  }));
  private ready = false;

  constructor() {
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
    this.group.add(this.sky, this.field);
  }

  update(renderer: THREE.WebGLRenderer, zone: boolean) {
    this.sky.material.uniforms.uStrength.value = zone ? 1 : 0.76;
    this.field.material.uniforms.uRatio.value = renderer.getPixelRatio();
    if (this.ready) return;
    const paint = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: nebula, side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    const box = new THREE.Mesh(this.sky.geometry, paint);
    new THREE.CubeCamera(0.1, 10, this.clouds).update(renderer, new THREE.Scene().add(box));
    paint.dispose();
    this.ready = true;
  }

  reset() {
    this.ready = false;
  }

  dispose() {
    this.clouds.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.field.geometry.dispose();
    this.field.material.dispose();
  }
}
