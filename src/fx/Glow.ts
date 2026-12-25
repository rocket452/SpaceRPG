import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** One entry per size, each half as large as the one before: how far it spreads in pixels, and how strong it is. */
const LEVELS = [
  { reach: 6, weight: 1 },
  { reach: 10, weight: 0.8 },
  { reach: 14, weight: 0.6 },
  { reach: 18, weight: 0.4 },
  { reach: 22, weight: 0.2 },
];

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });

/** Gaussian blur along uStep. It reads between two pixels to get both at once, which halves the number of reads. */
function blur(reach: number): THREE.ShaderMaterial {
  const sigma = reach / 3;
  const share = (i: number) => (i < reach ? (0.39894 * Math.exp((-0.5 * i * i) / (sigma * sigma))) / sigma : 0);
  let sum = `texture2D(uFrom, vUv).rgb * ${share(0).toFixed(7)}`;
  for (let i = 1; i < reach; i += 2) {
    const both = share(i) + share(i + 1);
    const at = `uStep * ${((i * share(i) + (i + 1) * share(i + 1)) / both).toFixed(7)}`;
    sum += `\n    + (texture2D(uFrom, vUv + ${at}).rgb + texture2D(uFrom, vUv - ${at}).rgb) * ${both.toFixed(7)}`;
  }
  return pass(
    `uniform sampler2D uFrom;\nuniform vec2 uStep;\nvarying vec2 vUv;\nvoid main() {\n  gl_FragColor = vec4(${sum}, 1.0);\n}`,
    { uFrom: { value: null }, uStep: { value: new THREE.Vector2() } }
  );
}

/**
 * Glow around everything brighter than white. The same picture as three's UnrealBloomPass for about half the work,
 * and it is handed on as a texture, so that nothing has to be drawn over the whole screen just to add it.
 */
export class Glow {
  private readonly quad = new FullScreenQuad();
  private readonly target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly bright = this.target();
  private readonly levels = LEVELS.map(({ reach }) => ({ across: this.target(), done: this.target(), blur: blur(reach) }));
  private readonly pick = pass(/* glsl */ `
    uniform sampler2D uFrom;
    varying vec2 vUv;
    void main() {
      // By the strongest channel. By luminance, a bright blue or purple would never glow.
      vec3 c = max(texture2D(uFrom, vUv).rgb, 0.0);
      float peak = max(c.r, max(c.g, c.b));
      c *= smoothstep(1.0, 2.0, peak);
      gl_FragColor = vec4(c * min(1.0, 3.5 / max(peak, 0.001)), 1.0);
    }`, { uFrom: { value: null } });
  private readonly shrink = pass(`uniform sampler2D uFrom;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = texture2D(uFrom, vUv); }`, { uFrom: { value: null } });
  private readonly join: THREE.ShaderMaterial;

  constructor(strength: number, radius: number) {
    const weights = LEVELS.map(({ weight }) => 3 * strength * THREE.MathUtils.lerp(weight, 1.2 - weight, radius));
    this.join = pass(
      `${LEVELS.map((_, i) => `uniform sampler2D uLevel${i};`).join('\n')}\nvarying vec2 vUv;\nvoid main() {\n  gl_FragColor = vec4(${
        weights.map((w, i) => `texture2D(uLevel${i}, vUv).rgb * ${w.toFixed(6)}`).join('\n    + ')}, 1.0);\n}`,
      Object.fromEntries(this.levels.map((level, i) => [`uLevel${i}`, { value: level.done.texture }]))
    );
  }

  get texture() {
    return this.levels[0].across.texture;
  }

  setSize(width: number, height: number) {
    let [w, h] = [Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2))];
    this.bright.setSize(w, h);
    this.levels.forEach((level) => {
      level.across.setSize(w, h);
      level.done.setSize(w, h);
      [w, h] = [Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))];
    });
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Texture) {
    this.draw(renderer, this.pick, scene, this.bright);
    this.levels.forEach((level, i) => {
      const { width, height } = level.done;
      if (i > 0) this.draw(renderer, this.shrink, this.levels[i - 1].done.texture, level.done);
      const step = level.blur.uniforms.uStep.value as THREE.Vector2;
      step.set(1 / width, 0);
      this.draw(renderer, level.blur, i > 0 ? level.done.texture : this.bright.texture, level.across);
      step.set(0, 1 / height);
      this.draw(renderer, level.blur, level.across.texture, level.done);
    });
    this.draw(renderer, this.join, null, this.levels[0].across);
  }

  dispose() {
    this.bright.dispose();
    this.levels.forEach((level) => [level.across, level.done, level.blur].forEach((part) => part.dispose()));
    [this.pick, this.shrink, this.join].forEach((material) => material.dispose());
    this.quad.dispose();
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.Texture | null, to: THREE.WebGLRenderTarget) {
    if (from) material.uniforms.uFrom.value = from;
    this.quad.material = material;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }
}
