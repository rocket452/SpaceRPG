import * as THREE from 'three';
import type { Asteroid } from '../../../types';
import { createSector, lightZone } from '../../../fx/zones';
import { AREAS, AreaId, CAMPS, ZONE_TUNING } from '../zoneData';
import { TRIAL } from '../trial';
import { buildFoundry, buildOutpost, buildWreck, crystalGeometry, rockGeometry } from './mobModels';

interface Placed {
  x: number;
  y: number;
  z: number;
  size: number;
  area: AreaId | null;
}

const ROCK: Record<AreaId, string[]> = {
  shoals: ['#456670', '#3d5d68', '#4d6f78'],
  yard: ['#8a7a63', '#6e604f', '#a08d70'],
  ember: ['#57436a', '#4a3a5e', '#634c72'],
  works: ['#4b444d', '#3a353f', '#5f5358'],
};
const PLAIN = ['#56697a', '#46586a', '#6b7c8a'];
const CRYSTAL: Partial<Record<AreaId, string[]>> = {
  shoals: ['#2b9d95', '#25839c', '#45aa9f'],
  ember: ['#b0509f', '#8450bd', '#9a4a8c'], // no orange or yellow: those are the mobs
  works: ['#ff7a30', '#ffb24a', '#ff5a2a'],
};
/** These areas are kept open: few things, so that ships and mobs stand out. Their crystals grow in beds at these places only. */
const OPEN: Partial<Record<AreaId, [number, number][]>> = {
  shoals: [[72, 182], [-34, 158], [150, 262], [186, 148]],
  ember: [[-226, 172], [-330, 86], [-290, 290], [-148, 198]],
};

/** Everything that stands still: outpost, rocks, crystals, wrecks and foundries. */
export class ZoneScenery {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly outpost: THREE.Group;
  private readonly fields: Field[] = [];

  /** `arena` leaves out what belongs to Haven Reach, and draws the border and distances of the combat test. */
  constructor(solid: Asteroid[], private readonly arena = false) {
    let seed = 1234;
    const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
    const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
    const areaAt = (x: number, z: number) => AREAS.find((a) => Math.hypot(a.x - x, a.z - z) < a.radius * 1.2)?.id ?? null;
    const inArea = (id: AreaId) => AREAS.find((a) => a.id === id)!;
    const shoals = inArea('shoals');
    const ember = inArea('ember');
    const somewhere = (from: number, to: number, spread = 1.2) => {
      if (random() < 0.2) {
        const turn = random() * Math.PI * 2;
        const r = ZONE_TUNING.safeRadius + 24 + random() * 420;
        return { x: Math.cos(turn) * r, z: Math.sin(turn) * r, y: from + random() * (to - from) };
      }
      const area = pick(AREAS);
      const turn = random() * Math.PI * 2;
      const r = area.radius * spread * Math.sqrt(random());
      return { x: area.x + Math.cos(turn) * r, z: area.z + Math.sin(turn) * r, y: from + random() * (to - from) };
    };

    this.outpost = buildOutpost();
    if (!arena) this.group.add(this.outpost);
    const border = arena ? TRIAL.edge : ZONE_TUNING.safeRadius;
    this.ring = createSector(border - 1.5, border, 0, Math.PI * 2, 0x5fe3ff);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = -0.6;
    this.group.add(this.ring);
    if (arena) {
      const grid = new THREE.PolarGridHelper(TRIAL.edge, 12, Math.round(TRIAL.edge / 25), 96, 0x4fa3b8, 0x4fa3b8);
      grid.position.y = -1.2;
      Object.assign(grid.material as THREE.Material, { transparent: true, opacity: 0.16, depthWrite: false });
      this.group.add(grid);
    }

    // Rocks in the flight plane are solid, the others are only there for depth
    const rocks: Placed[] = solid.map((a) => ({ ...a.position, size: a.radius * 1.12, area: areaAt(a.position.x, a.position.z) }));
    for (let i = 0; i < 520; i++) {
      const at = somewhere(-58, -13);
      const size = 1.2 + 9 * random() ** 3 + (-at.y - 13) * 0.1;
      const area = areaAt(at.x, at.z);
      if (area && OPEN[area] && (size < 4.5 || i % 3)) continue;
      if (at.y + size < -5 && Math.hypot(at.x, at.z) > 66) rocks.push({ ...at, size, area });
    }
    // A ring of big ones marks the edge
    for (let i = 0; i < 110; i++) {
      const turn = (i / 110) * Math.PI * 2 + random() * 0.05;
      const r = ZONE_TUNING.edge + 16 + random() * 70;
      const rock: Placed = { x: Math.cos(turn) * r, y: -26 + random() * 44, z: Math.sin(turn) * r, size: 9 + random() * 17, area: null };
      const beyondOpen = Math.hypot(rock.x - shoals.x, rock.z - shoals.z) < 460 || Math.hypot(rock.x - ember.x, rock.z - ember.z) < 460;
      if (beyondOpen && i % 5) continue;
      if (beyondOpen) rock.y = -34 + (rock.y + 26) * 0.35; // a low bank instead of a wall on the horizon
      rocks.push(rock);
    }
    // Matt, so the simple lighting looks the same here and costs far less on something that fills the screen
    const white = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    [1, 2, 3].forEach((shape) => {
      const own = rocks.filter((_, i) => i % 3 === shape - 1);
      this.fields.push(copies(rockGeometry(shape), white, own, (p) => pick(p.area ? ROCK[p.area] : PLAIN), random, 1));
    });

    const crystals: Placed[] = [];
    for (let i = 0, grown = 0; i < 900 && grown < 230; i++) {
      const at = somewhere(-36, -10, 1);
      const area = areaAt(at.x, at.z);
      const size = 2.5 + 8 * random() ** 2;
      if (!area || !CRYSTAL[area] || at.y + size * 0.9 >= -6) continue;
      grown++;
      if (!OPEN[area]) crystals.push({ ...at, size, area });
    }
    (Object.keys(OPEN) as AreaId[]).forEach((area) => OPEN[area]!.forEach(([x, z], bed) => {
      for (let i = 0; i < 5; i++) {
        const turn = bed + i * 2.4;
        const r = 3 + i * 2.6;
        crystals.push({ x: x + Math.cos(turn) * r, y: -19 - i * 1.2, z: z + Math.sin(turn) * r, size: 9 - i * 1.1, area });
      }
    }));
    const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.fields.push(copies(crystalGeometry(), shine, crystals, (p) => pick(CRYSTAL[p.area!]!), random, 0.25));

    this.fields.forEach((field) => this.group.add(field.mesh));
    if (arena) return;

    // Landmarks
    const stand = (model: THREE.Group, x: number, y: number, z: number, turn: number, tilt: number, size: number) => {
      model.position.set(x, y, z);
      model.rotation.set(tilt, turn, tilt * 0.7);
      model.scale.setScalar(size);
      // Nothing that ships fly through may reach their height
      model.position.y -= Math.max(0, new THREE.Box3().setFromObject(model).max.y + 6);
      model.traverse((child) => { child.matrixAutoUpdate = false; child.updateMatrix(); });
      this.group.add(model);
    };
    const yard = inArea('yard');
    for (let i = 0; i < 11; i++) {
      const turn = i * 2.4;
      const r = yard.radius * (0.25 + 0.75 * ((i * 0.37) % 1));
      stand(buildWreck(i % 3), yard.x + Math.cos(turn) * r, -15 - ((i * 7) % 16), yard.z + Math.sin(turn) * r, i * 1.7, 0.25 * Math.sin(i * 3), 1.3 + (i % 4) * 0.4);
    }
    const works = inArea('works');
    for (let i = 0; i < 9; i++) {
      const turn = i * 2.4 + 0.6;
      const r = works.radius * (0.2 + 0.8 * ((i * 0.41) % 1));
      stand(buildFoundry(), works.x + Math.cos(turn) * r, -9 - ((i * 5) % 14), works.z + Math.sin(turn) * r, i, 0, 1.1 + (i % 3) * 0.45);
    }
    stand(buildWreck(0), shoals.x - 60, -24, shoals.z + 40, 0.6, 0.3, 1.6);

    // A small light over every camp helps finding it
    const buoys = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), CAMPS.length);
    const place = new THREE.Matrix4();
    CAMPS.forEach((camp, i) => {
      place.makeScale(0.7, 2.2, 0.7).setPosition(camp.x, -12, camp.z);
      buoys.setMatrixAt(i, place);
      buoys.setColorAt(i, new THREE.Color(AREAS.find((a) => a.id === camp.area)!.color));
    });
    this.group.add(buoys);
  }

  cull(view: THREE.Frustum) {
    for (const field of this.fields) field.cull(view);
  }

  update(time: number, inside: boolean) {
    this.outpost.rotation.y = time * 0.02;
    lightZone(this.ring, 0x5fe3ff, 0.1, inside || this.arena ? 0.7 : 0.4, false);
  }
}

/** Three culls an InstancedMesh as a whole. These fields cover the entire map, so keep
 * just the visible copies at the front of each buffer, without splitting the draw call. */
export class Field {
  private readonly bounds: THREE.Sphere[];
  private readonly matrices: THREE.Matrix4[];
  private readonly colours: THREE.Color[];
  private readonly slots: Int32Array;

  constructor(readonly mesh: THREE.InstancedMesh) {
    mesh.geometry.computeBoundingSphere();
    this.matrices = Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(i, matrix);
      return matrix;
    });
    this.bounds = this.matrices.map((matrix) => mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix));
    this.colours = this.matrices.map((_, i) => {
      const tint = new THREE.Color();
      mesh.getColorAt(i, tint);
      return tint;
    });
    this.slots = Int32Array.from(this.matrices, (_, i) => i);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }

  cull(view: THREE.Frustum) {
    let count = 0;
    let dirty = false;
    for (let i = 0; i < this.bounds.length; i++) {
      if (!view.intersectsSphere(this.bounds[i])) continue;
      if (this.slots[count] !== i) {
        this.mesh.setMatrixAt(count, this.matrices[i]);
        this.mesh.setColorAt(count, this.colours[i]);
        this.slots[count] = i;
        dirty = true;
      }
      count++;
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }
}

export function copies<T extends { x: number; y: number; z: number; size: number }>(
  geometry: THREE.BufferGeometry, material: THREE.Material, list: T[], colour: (p: T) => string, random: () => number, tumble: number
): Field {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const tint = new THREE.Color();
  list.forEach((p, i) => {
    turn.setFromEuler(new THREE.Euler((random() - 0.5) * 3 * tumble, random() * Math.PI * 2, (random() - 0.5) * 3 * tumble));
    const stretch = 1 + (random() - 0.5) * 0.35 * tumble;
    matrix.compose(new THREE.Vector3(p.x, p.y, p.z), turn, new THREE.Vector3(p.size * stretch, p.size / stretch, p.size));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint.set(colour(p)).multiplyScalar(0.85 + random() * 0.3));
  });
  return new Field(mesh);
}
