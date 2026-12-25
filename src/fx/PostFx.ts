import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Slower than this, on average, and the picture is simplified one step. Below 30 fps, which some laptops run at to save power. */
const SLOW_FRAME = 1 / 27;
const SAMPLE_FRAMES = 90;

/**
 * Last step. Colours up to 0.8 pass unchanged, so hulls look as they always did. Brighter ones are squeezed in
 * without losing their hue, and only the very hottest turn white.
 */
const FINISH = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;
    void main() {
      vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0);
      float peak = max(c.r, max(c.g, c.b));
      if (peak > 0.8) {
        float squeezed = 0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) * 0.9));
        c = mix(c * squeezed / peak, vec3(squeezed), 0.92 * smoothstep(1.4, 7.0, peak));
      }
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      // A little grain keeps dark glows from showing bands
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
    }`,
};

/**
 * Draws the scene with a glow around everything brighter than white, which only effects are.
 * On a slow machine it first lowers the resolution, then drops the glow.
 */
export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private frames = -SAMPLE_FRAMES; // the first frames compile shaders and say nothing about speed
  private elapsed = 0;
  private readonly canSimplify: boolean;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(size.x || 1, size.y || 1, { type: THREE.HalfFloatType, samples: renderer.getPixelRatio() > 1.5 ? 2 : 4 })
    );
    this.bloom = new UnrealBloomPass(size.clone(), 0.34, 0.45, 1.0);
    // Judge brightness by the strongest channel. By luminance, a bright blue or purple would never glow.
    this.bloom.materialHighPassFilter.fragmentShader = /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float luminosityThreshold;
      varying vec2 vUv;
      void main() {
        vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0);
        float peak = max(c.r, max(c.g, c.b));
        c *= smoothstep(luminosityThreshold, luminosityThreshold + 1.0, peak);
        gl_FragColor = vec4(c * min(1.0, 3.5 / max(peak, 0.001)), 1.0);
      }`;
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.finish = new ShaderPass(FINISH);
    this.composer.addPass(this.finish);
    this.setSize(size.x || 1, size.y || 1);
    this.canSimplify = !new URLSearchParams(window.location.search).has('fullfx');
  }

  setSize(width: number, height: number) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.bloom.setSize(width * 0.75, height * 0.75); // a blur needs no more, whatever the screen's density
  }

  render(delta: number) {
    this.watchSpeed(delta);
    this.finish.uniforms.uTime.value = (this.finish.uniforms.uTime.value + delta) % 10;
    this.composer.render(delta);
  }

  dispose() {
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
  }

  private watchSpeed(delta: number) {
    if (!this.canSimplify || document.hidden || delta > 0.5) return;
    this.frames++;
    if (this.frames <= 0) return;
    this.elapsed += delta;
    if (this.frames < SAMPLE_FRAMES) return;
    const slow = this.elapsed / this.frames > SLOW_FRAME;
    this.frames = 0;
    this.elapsed = 0;
    if (!slow) return;
    if (this.renderer.getPixelRatio() > 1) {
      const size = this.renderer.getSize(new THREE.Vector2());
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(size.x, size.y);
      this.setSize(size.x, size.y);
    } else {
      this.bloom.enabled = false;
    }
  }
}
