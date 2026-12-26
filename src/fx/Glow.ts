import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const LEVELS = 5;
const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

function pass(body: string) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uFrom: { value: null }, uStep: { value: new THREE.Vector2() },
      uWide: { value: null }, uWeight: { value: 1 },
    },
    depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uFrom, uWide;
      uniform vec2 uStep;
      uniform float uWeight;
      // Four bilinear samples. Each one straddles adjacent texels.
      vec3 corners(sampler2D source, vec2 d) {
        vec2 e = vec2(d.x, -d.y);
        return 0.25 * (texture2D(source, vUv + d).rgb + texture2D(source, vUv - d).rgb
                     + texture2D(source, vUv + e).rgb + texture2D(source, vUv - e).rgb);
      }
      ${body}`,
  });
}

/**
 * Build a pyramid of highlights, then spread the light as each level is added back in.
 * Five sizes take nine passes. There is no full-screen blur or separate composite.
 */
export class Glow {
  private readonly quad = new FullScreenQuad();
  private readonly down = Array.from({ length: LEVELS }, target);
  private readonly up = Array.from({ length: LEVELS - 1 }, target);
  private readonly pick = pass(/* glsl */ `
    vec3 highlight(vec2 at) {
      vec3 c = max(texture2D(uFrom, at).rgb, 0.0);
      // Select by peak channel to keep violet beams and blue shields bright.
      float peak = max(c.r, max(c.g, c.b));
      return c * smoothstep(1.0, 2.0, peak) * min(1.0, 3.5 / max(peak, 0.001));
    }
    void main() {
      // Threshold before averaging so thin streaks don't wink out between samples.
      vec2 d = uStep * 0.25, e = vec2(d.x, -d.y);
      vec3 c = highlight(vUv + d) + highlight(vUv - d) + highlight(vUv + e) + highlight(vUv - e);
      gl_FragColor = vec4(c * 0.25, 1.0);
    }`);
  private readonly shrink = pass(/* glsl */ `
    void main() {
      vec3 c = texture2D(uFrom, vUv).rgb + corners(uFrom, uStep * 0.5);
      gl_FragColor = vec4(c * 0.5, 1.0);
    }`);
  private readonly spread = pass(/* glsl */ `
    void main() {
      vec3 local = corners(uFrom, uStep * 1.25);
      vec3 wide = corners(uWide, uStep * 1.5);
      gl_FragColor = vec4(local * uWeight + wide, 1.0);
    }`);

  get texture() {
    return this.up[0].texture;
  }

  setSize(width: number, height: number) {
    for (let i = 0; i < LEVELS; i++) {
      width = Math.max(1, Math.round(width / 2));
      height = Math.max(1, Math.round(height / 2));
      this.down[i].setSize(width, height);
      this.up[i]?.setSize(width, height);
    }
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Texture) {
    this.draw(renderer, this.pick, scene, this.down[0]);
    for (let i = 1; i < LEVELS; i++) {
      this.draw(renderer, this.shrink, this.down[i - 1].texture, this.down[i]);
    }
    let wide = this.down[LEVELS - 1].texture;
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.spread.uniforms.uWide.value = wide;
      this.spread.uniforms.uWeight.value = 0.32 + i * 0.12;
      this.draw(renderer, this.spread, this.down[i].texture, this.up[i]);
      wide = this.up[i].texture;
    }
  }

  dispose() {
    for (const part of [...this.down, ...this.up, this.pick, this.shrink, this.spread, this.quad]) part.dispose();
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget) {
    material.uniforms.uFrom.value = from;
    material.uniforms.uStep.value.set(1 / to.width, 1 / to.height);
    this.quad.material = material;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }
}
