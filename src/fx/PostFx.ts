import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { Glow } from './Glow';

/** Slower than this, on average, and the resolution goes down one step. */
const GOAL_FRAME = 1 / 50;
/** Slower than this at the lowest resolution, and the glow goes. Below 30 fps, which some laptops run at to save power. */
const SLOW_FRAME = 1 / 27;
const SAMPLE_FRAMES = 90;

/**
 * Last step. Adds the glow. Colours up to 0.8 pass unchanged, so hulls look as they always did. Brighter ones are
 * squeezed in without losing their hue, and only the very hottest turn white.
 */
const finish = () => new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: { uScene: { value: null }, uGlow: { value: null }, uGlowing: { value: 1 }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uScene, uGlow;
    uniform float uTime, uGlowing;
    varying vec2 vUv;
    void main() {
      vec3 c = max(texture2D(uScene, vUv).rgb + texture2D(uGlow, vUv).rgb * uGlowing, 0.0);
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
});

/**
 * Draws the scene with a glow around everything brighter than white, which only effects are.
 * Where that is too slow it lowers the resolution in small steps, and only as the last resort drops the glow.
 */
export class PostFx {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly glow = new Glow();
  private readonly finish = finish();
  private readonly quad = new FullScreenQuad(this.finish);
  private glowing = true;
  private preparedFor: unknown = null;

  private readonly canSimplify = !new URLSearchParams(window.location.search).has('fullfx');
  private readonly fullRatio: number;
  private frames = -SAMPLE_FRAMES; // the first frames say nothing about speed
  private elapsed = 0;
  private before = 0; // average frame time before the last step down
  private scaling = true;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera) {
    this.fullRatio = renderer.getPixelRatio();
    // The composite reads RGB only. Halve the bandwidth of the multisampled HDR
    // buffer on devices that can render this format with the same edge quality.
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const packed = renderer.extensions.has('EXT_color_buffer_float') &&
      gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES)?.includes(4);
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType,
      format: packed ? THREE.RGBFormat : THREE.RGBAFormat,
      resolveDepthBuffer: false,
    });
    this.finish.uniforms.uScene.value = this.target.texture;
    this.finish.uniforms.uGlow.value = this.glow.texture;
    const size = renderer.getSize(new THREE.Vector2());
    this.setSize(size.x || 1, size.y || 1);
  }

  setSize(width: number, height: number) {
    const ratio = this.renderer.getPixelRatio();
    const samples = ratio > 1.5 ? 2 : 4;
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose(); // three makes it again with the new setting
    }
    this.target.setSize(Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio)));
    this.glow.setSize(width * 0.75, height * 0.75); // The halo stays the same size in CSS pixels.
  }

  /** Compiles the shaders of everything in the scene, also of what is not showing yet. Otherwise the first shot would stall the game. */
  prepare(battle: unknown) {
    if (this.preparedFor === battle) return;
    this.preparedFor = battle;
    this.renderer.setRenderTarget(this.target); // shaders depend on where they draw to
    this.renderer.compile(this.scene, this.camera);
  }

  render(delta: number) {
    this.watchSpeed(delta);
    const { uTime, uGlowing } = this.finish.uniforms;
    uTime.value = (uTime.value + delta) % 10;
    uGlowing.value = this.glowing ? 1 : 0;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    if (this.glowing) this.glow.render(this.renderer, this.target.texture);
    this.renderer.setRenderTarget(null);
    this.quad.render(this.renderer);
  }

  dispose() {
    this.target.dispose();
    this.glow.dispose();
    this.finish.dispose();
    this.quad.dispose();
  }

  private watchSpeed(delta: number) {
    if (!this.canSimplify || document.hidden || delta <= 0 || delta > 0.5) return; // 0: the game is paused
    this.frames++;
    if (this.frames <= 0) return;
    this.elapsed += delta;
    if (this.frames < SAMPLE_FRAMES) return;
    const average = this.elapsed / this.frames;
    this.frames = 0;
    this.elapsed = 0;

    const ratio = this.renderer.getPixelRatio();
    if (this.scaling && this.before && average > this.before * 0.95) {
      // Fewer pixels did not help, so something else sets the pace, like a screen that refreshes 30 times a second
      this.scaling = false;
      this.setRatio(this.fullRatio);
    } else if (this.scaling && average > GOAL_FRAME && ratio > 1) {
      this.before = average;
      this.setRatio(Math.max(1, ratio * 0.85));
    } else {
      this.before = 0;
      if (average > SLOW_FRAME && ratio > 1) this.setRatio(1);
      else if (average > SLOW_FRAME) this.glowing = false;
    }
  }

  private setRatio(ratio: number) {
    if (ratio === this.renderer.getPixelRatio()) return;
    this.frames = -10;
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(ratio);
    this.setSize(size.x, size.y);
  }
}
