import * as THREE from 'three';
import { rockGeometry } from '../../zone/view/mobModels';
import { copies, Field } from '../../zone/view/ZoneScenery';
import { rockGap, WALLS } from '../belts';

const TONES = ['#6b7c93', '#5c6d84', '#7a899e', '#64707f'];
const DUST = ['#4c5b70', '#58677c'];
interface Rock { x: number; y: number; z: number; size: number; tone: string }

/** Fills the walls with rock: big ones in the middle, smaller ones along the sides, so close together that nothing shows between them. */
function pile(random: () => number): Rock[] {
  const rocks: Rock[] = [];
  const pick = (list: string[]) => list[Math.floor(random() * list.length)];
  WALLS.forEach(({ radius, wide, from, to }) => {
    const [start, end] = [(from * Math.PI) / 180, (to * Math.PI) / 180];
    const put = (turn: number, out: number, tone: string, size: (gap: number) => number, y: (size: number) => number) => {
      const [x, z] = [Math.sin(turn) * out, Math.cos(turn) * out];
      const s = size(rockGap(x, z));
      if (s > 0) rocks.push({ x, z, y: y(s), size: s, tone });
    };
    // Two layers: a dense one at the side that is flown past, and a coarse one that is seen from above
    const lay = (step: number, tone: string[], size: (gap: number) => number, y: (size: number) => number) => {
      for (let out = radius - wide + step * 0.4; out < radius + wide; out += step * 0.87) {
        const row = Math.round((out - radius) / step);
        for (let along = start * out + (row % 2 ? step / 2 : step * 0.1); along < end * out; along += step) {
          put((along + (random() - 0.5) * step * 0.35) / out, out + (random() - 0.5) * step * 0.35, pick(tone), size, y);
        }
      }
    };
    lay(17, TONES, (gap) => (gap < -7 ? Math.min(15.5, 3 - gap * 0.72) * (0.86 + 0.3 * random()) : 0), (size) => 1.5 - size * 0.12 + random() * 3);
    lay(10.5, TONES, (gap) => (gap < -2.5 && gap > -12 ? (3.6 - gap * 0.5) * (0.85 + 0.4 * random()) : 0), () => -1.5 + random() * 3.5);
    // What broke off lies around it, below the ships
    const loose = Math.round(((end - start) * radius) / 9);
    for (let i = 0; i < loose; i++) {
      const out = radius + (random() < 0.5 ? -1 : 1) * (wide + 12 * random() ** 2);
      put(start + random() * (end - start), out, pick(DUST), (gap) => (gap > -4 ? 0.7 + 2.6 * random() ** 3 : 0), (size) => -5 - size - 12 * random());
    }
  });
  return rocks;
}

/**
 * The asteroid belts of the war. They hide what is behind them, but never the ship of the player: rock between it and the
 * camera is drawn with holes, and so is rock right in front of the camera.
 */
export class BeltRocks {
  readonly group = new THREE.Group();
  private readonly fields: Field[];
  private readonly ship = { value: new THREE.Vector3() };

  constructor(random: () => number) {
    const stone = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    stone.onBeforeCompile = (shader) => {
      shader.uniforms.uShip = this.ship;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRock = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uShip;
          varying vec3 vRock;
          float grain(vec2 at) { return fract(52.9829189 * fract(dot(floor(at), vec2(0.06711056, 0.00583715)))); }`)
        .replace('void main() {', `void main() {
          vec3 sight = uShip - cameraPosition;
          float far = length(sight);
          sight /= far;
          vec3 here = vRock - cameraPosition;
          float along = dot(here, sight);
          float wide = 6.0 + 9.0 * clamp(along / far, 0.0, 1.0);
          float open = (1.0 - smoothstep(0.55 * wide, wide, length(here - sight * along))) * (1.0 - smoothstep(far - 5.0, far + 1.0, along));
          open = max(open, 1.0 - smoothstep(12.0, 26.0, length(here)));
          if (open > grain(gl_FragCoord.xy) + 0.001) discard;`);
    };
    const rocks = pile(random);
    this.fields = [1, 2, 3].map((shape) => copies(rockGeometry(shape), stone, rocks.filter((_, i) => i % 3 === shape - 1), (r) => r.tone, random, 1));
    this.fields.forEach((field) => this.group.add(field.mesh));
  }

  cull(view: THREE.Frustum) {
    for (const field of this.fields) field.cull(view);
  }

  update(ship: { x: number; y: number; z: number }) {
    this.ship.value.set(ship.x, ship.y, ship.z);
  }
}
