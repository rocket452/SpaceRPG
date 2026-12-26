import * as THREE from 'three';
import { fxMaterial } from '../../../fx/shared';
import { createSector, lightZone } from '../../../fx/zones';
import { crystalGeometry, rockGeometry } from '../../zone/view/mobModels';
import { copies, Field } from '../../zone/view/ZoneScenery';
import { type Moon, MOON_DEPTH, type WarController } from '../WarController';
import { BELTS, FLEETS, HOME, SIDES_OF_WAR, WAR } from '../warData';

interface Placed { x: number; y: number; z: number; size: number }
const BELT = ['#6b7c93', '#57687f', '#7f8ea3', '#5f6676'];
const FAR = ['#3f4d61', '#4a586c', '#37455a'];

/** A globe with soft hills, craters and patches of the colour of its crystal. */
function moonGeometry(color: string, seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 5); // has no shared vertices: one normal per face
  const position = geometry.attributes.position;
  const craters = Array.from({ length: 11 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 11;
    const turn = i * 2.4 + seed;
    const flat = Math.sqrt(1 - y * y);
    return { at: new THREE.Vector3(Math.cos(turn) * flat, y, Math.sin(turn) * flat), wide: 0.16 + 0.2 * Math.abs(Math.sin(i * 5.1 + seed)) };
  });
  const glass = new THREE.Color(color);
  const [dark, light] = [new THREE.Color('#29324a').lerp(glass, 0.1), new THREE.Color('#c9d4e4').lerp(glass, 0.24)];
  const sun = new THREE.Vector3(0.55, 0.72, -0.42).normalize();
  /** How high the ground is there, and how light. */
  const ground = (at: THREE.Vector3): [number, number] => {
    const hills = Math.sin(at.x * 5.1 + seed) * Math.cos(at.y * 4.3 + seed * 2) + 0.6 * Math.sin(at.z * 9.7 + at.x * 3 + seed * 3) + 0.4 * Math.cos(at.y * 13 + at.z * 7);
    let high = 0.03 * hills;
    let shade = 0.5 + 0.2 * hills;
    craters.forEach(({ at: c, wide }) => {
      const d = at.distanceTo(c) / wide;
      if (d > 1.35) return;
      high += d < 1 ? -0.3 * wide * (1 - d * d) : 0.05 * (1.35 - d);
      shade += d < 0.85 ? -0.3 : 0.2;
    });
    return [high, shade];
  };
  const tones = new Float32Array(position.count * 3);
  const [at, middle, tone] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  for (let face = 0; face < position.count; face += 3) {
    middle.set(0, 0, 0);
    for (let i = face; i < face + 3; i++) {
      at.fromBufferAttribute(position, i);
      middle.addScaledVector(at, 1 / 3);
      at.multiplyScalar(1 + ground(at)[0]);
      position.setXYZ(i, at.x, at.y, at.z);
    }
    // One colour per face keeps the edges crisp. Lit from one side, so that it looks round
    middle.normalize();
    tone.copy(dark).lerp(light, THREE.MathUtils.clamp(ground(middle)[1], 0, 1));
    if (Math.abs(Math.sin(middle.x * 3.7 + 2 * Math.sin(middle.y * 4 + seed) + seed)) < 0.1) tone.lerp(glass, 0.6);
    tone.multiplyScalar(0.3 + 0.62 * THREE.MathUtils.smoothstep(middle.dot(sun), -0.5, 0.95));
    for (let i = face; i < face + 3; i++) tones.set([tone.r, tone.g, tone.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Thin light around a moon, in the colour of its crystal. */
function halo(radius: number, color: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.16, 32, 20), fxMaterial(/* glsl */ `
    varying float vRim, vFar;
    void main() {
      vec4 at = modelViewMatrix * vec4(position, 1.0);
      vRim = abs(dot(normalize(normalMatrix * normal), normalize(-at.xyz)));
      vFar = exp(-pow(0.0045 * length(at.xyz), 2.0));
      gl_Position = projectionMatrix * at;
    }`, /* glsl */ `
    uniform vec3 uColour;
    varying float vRim, vFar;
    void main() { gl_FragColor = vec4(uColour * 0.36 * vFar * pow(smoothstep(0.0, 0.62, vRim), 2.2), 0.0); }`, { uColour: { value: new THREE.Color(color) } }));
  (mesh.material as THREE.Material).side = THREE.BackSide;
  mesh.renderOrder = 1;
  return mesh;
}

interface MoonModel { moon: Moon; crystals: THREE.InstancedMesh; count: number }

/** Moons with their crystal, the asteroid belts, and the ring around each base. */
export class WarScenery {
  readonly group = new THREE.Group();
  private readonly fields: Field[] = [];
  private readonly moons: MoonModel[] = [];
  private readonly docks: THREE.Mesh[];

  constructor(war: WarController) {
    let seed = 991;
    const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
    const pick = (list: string[]) => list[Math.floor(random() * list.length)];

    const ground = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
    const cluster = crystalGeometry();
    war.moons.forEach((moon, n) => {
      const { x, z, radius, color } = moon.def;
      const globe = new THREE.Mesh(moonGeometry(color, n * 1.9 + 1), ground);
      globe.position.set(x, -MOON_DEPTH, z);
      globe.scale.setScalar(radius);
      const air = halo(radius, color);
      air.position.copy(globe.position);

      // Crystals grow all over it, but none where ships fly past. They go one by one as the moon is mined
      const total = Math.round(radius * 2.2);
      const crystals = new THREE.InstancedMesh(cluster, shine, total);
      const [up, out, turn, matrix, tint] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Matrix4(), new THREE.Color()];
      for (let i = 0; i < total; i++) {
        const high = random() < 0.7 ? 0.35 + 0.6 * random() : -0.1 - 0.5 * random();
        const way = random() * Math.PI * 2;
        const flat = Math.sqrt(1 - high * high);
        out.set(Math.cos(way) * flat, high, Math.sin(way) * flat);
        turn.setFromUnitVectors(up, out).multiply(new THREE.Quaternion().setFromAxisAngle(up, random() * 6));
        const size = radius * (0.09 + 0.17 * random() ** 1.6);
        matrix.compose(out.clone().multiplyScalar(radius * 0.99).add(globe.position), turn, new THREE.Vector3(size, size * (1.1 + 0.8 * random()), size));
        crystals.setMatrixAt(i, matrix);
        crystals.setColorAt(i, tint.set(color).lerp(new THREE.Color('#ffffff'), 0.25 * random()).multiplyScalar(0.55 + 0.5 * random()));
      }
      crystals.computeBoundingSphere();
      this.moons.push({ moon, crystals, count: total });
      this.group.add(globe, air, crystals);
    });

    // Rocks in the flight plane are solid, the others are only there for depth
    const rocks: Placed[] = war.rocks.filter((r) => !r.id.startsWith('moon')).map((r) => ({ ...r.position, size: r.radius * 1.12 }));
    const solid = rocks.length;
    const apart = (x: number, z: number, room: number) => war.moons.every(({ def }) => Math.hypot(def.x - x, def.z - z) > def.radius + room);
    BELTS.forEach((belt) => {
      const count = Math.round((belt.radius * (belt.to - belt.from)) / 240);
      for (let i = 0; i < count; i++) {
        const turn = ((belt.from + random() * (belt.to - belt.from)) * Math.PI) / 180;
        const far = belt.radius + (random() + random() - 1) * belt.wide * 1.25;
        const size = 0.8 + 6.5 * random() ** 3;
        const [x, z] = [Math.sin(turn) * far, Math.cos(turn) * far];
        if (apart(x, z, 14)) rocks.push({ x, z, y: -7 - size - 30 * random() ** 1.5, size });
      }
    });
    const inBelts = rocks.length;
    for (let i = 0; i < 150; i++) {
      const turn = random() * Math.PI * 2;
      const far = WAR.edge * Math.sqrt(random());
      const [x, z] = [Math.sin(turn) * far, Math.cos(turn) * far];
      if (apart(x, z, 30)) rocks.push({ x, z, y: -34 - 34 * random(), size: 2 + 8 * random() ** 2 });
    }
    // A low bank of big ones marks the edge
    for (let i = 0; i < 90; i++) {
      const turn = (i / 90) * Math.PI * 2 + random() * 0.06;
      const far = WAR.edge + 18 + random() * 70;
      rocks.push({ x: Math.sin(turn) * far, y: -26 + random() * 24, z: Math.cos(turn) * far, size: 8 + random() * 16 });
    }
    const stone = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const paint = new Map(rocks.map((r, i) => [r, i < solid ? BELT[0] : i < inBelts ? pick(BELT) : pick(FAR)]));
    [1, 2, 3].forEach((shape) => {
      this.fields.push(copies(rockGeometry(shape), stone, rocks.filter((_, i) => i % 3 === shape - 1), (r) => paint.get(r)!, random, 1));
    });
    this.fields.forEach((field) => this.group.add(field.mesh));

    this.docks = SIDES_OF_WAR.map((side) => {
      const ring = createSector(WAR.dock - 1.3, WAR.dock, 0, Math.PI * 2, 0xffffff);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(HOME[side].x, -0.7, HOME[side].z);
      this.group.add(ring);
      return ring;
    });
  }

  cull(view: THREE.Frustum) {
    for (const field of this.fields) field.cull(view);
  }

  update(war: WarController) {
    this.moons.forEach(({ moon, crystals, count }) => (crystals.count = Math.max(moon.left > 0 ? 1 : 0, Math.ceil((count * moon.left) / moon.def.crystal))));
    SIDES_OF_WAR.forEach((side, i) => {
      this.docks[i].visible = !!war.command[side];
      lightZone(this.docks[i], new THREE.Color(FLEETS[side].color).getHex(), 0.05, side === 'tide' && war.player.docked ? 0.6 : 0.35, false);
    });
  }
}
