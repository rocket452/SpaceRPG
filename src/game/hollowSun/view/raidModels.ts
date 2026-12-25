/** Models of the Hollow Sun raid: three crew ships, Caldrith, its motes and the moons. Shape rules are in lowPolyKit.ts. */
import * as THREE from 'three';
import { A } from '../../auroraFleet';
import { halves, Kit, oval, slice, type V } from '../../lowPolyKit';
import { BEARING, FACES, POWERS, Side, SIDES } from '../raidData';

const TAU = Math.PI * 2;
const at = (angle: number, radius: number, y = 0): V => [Math.sin(angle) * radius, y, Math.cos(angle) * radius];

/** Curved armour plate around the middle, `half` wide to either side of `middle`. It leans outwards and has a raised rim. */
function shell(k: Kit, middle: number, half: number, radius: number, low: number, high: number, thick: number, paint: (segment: number, side: number) => number, steps = 6) {
  const cut = (i: number): V[] => {
    const angle = middle + ((i / steps) * 2 - 1) * half;
    const end = Math.abs((i / steps) * 2 - 1) ** 3;
    const [y0, y1] = [low * (1 - 0.45 * end), high * (1 - 0.45 * end)];
    const bulge = radius * (1 - 0.05 * end);
    return [at(angle, bulge - thick, y0 * 0.8), at(angle, bulge, y0), at(angle, bulge + thick * 0.75, (y0 + y1) / 2), at(angle, bulge, y1), at(angle, bulge - thick, y1 * 0.8)];
  };
  k.loft(Array.from({ length: steps + 1 }, (_, i) => cut(i)), paint);
}

// ---------------------------------------------------------------- Crew

/** Tank: a low fortress inside four curved shield walls, one for each side. */
export function buildBulwark(): THREE.Group {
  const k = new Kit();
  const last = 9, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0, 0], halves([[0, 3.3], [1.15, 2.7], [1.95, 1.1], [1.95, -1.0], [1.1, -2.7], [0, -3.1]]),
    [[1.15, 0.22], [0.98, 0.5], [0.6, 0.72], [0.52, 0.8], [0, 1], [-0.5, 0.72], [-0.7, 0.3]],
    (l, i) => (l < 0 ? (l === -1 ? A.gold : A.night) : [A.pearl, i % 2 ? A.teal : A.deep, A.gold, sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell, A.mist, A.night][l]));
  // Four walls. The front one is the strongest
  const wall = (light: number, dark: number) => (s: number, i: number) => (i < 0 ? A.gold : i === 0 || i === 4 ? A.night : i === 3 ? A.gold : s % 2 ? light : dark);
  shell(k, 0, 0.62, 5.1, -0.95, 1.25, 0.42, wall(A.pearl, A.shell), 7);
  shell(k, Math.PI / 2, 0.5, 4.7, -0.75, 0.95, 0.34, wall(A.teal, A.deep));
  shell(k, -Math.PI / 2, 0.5, 4.7, -0.75, 0.95, 0.34, wall(A.teal, A.deep));
  shell(k, Math.PI, 0.42, 4.9, -0.7, 0.9, 0.34, wall(A.pearl, A.shell), 5);
  k.bar([0, 0.1, 2.6], [0, 0.15, 5.0], 0.36, 0.24, A.mist);
  k.bar([0, 0.1, -2.6], [0, 0.1, -4.8], 0.32, 0.22, A.mist);
  k.lamps([[0, 1.3, 5.02], [1.5, 1.12, 4.8], [-1.5, 1.12, 4.8]], 0.16, A.warm);
  k.both(() => {
    k.bar([1.6, 0.05, 0], [4.5, 0.05, 0], 0.32, 0.22, A.mist);
    k.lamps([[4.72, 1.0, 0], [4.55, 0.92, 1.3], [4.55, 0.92, -1.3]], 0.15, A.glow);
    // Engines sit in the gaps between the walls
    k.wing([[[1.3, 0.05, -1.2], [0.9, 0.05, -2.8], 0.22], [[3.0, 0.1, -2.4], [2.8, 0.1, -3.9], 0.14]], (_, i) => (i % 3 ? A.shell : A.pearl));
    k.nacelle(3.15, 0.1, -1.9, -5.0, 0.46, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.turret(2.75, 0.32, 2.75, 1.5, A.pearl, A.mist, A.gold);
    k.bar([1.5, 0.05, 1.6], [2.75, 0.2, 2.75], 0.24, 0.2, A.mist);
  });
  return k.finish('bulwark', 1.02);
}

const LEAF = 0x37d29a, LEAF2 = 0x12806a, SEED = 0xc8ffe6, SEED2 = 0x74f0bd;

/** Healer: a crescent that carries a small star between its arms. */
export function buildVesper(): THREE.Group {
  const k = new Kit();
  const steps = 18;
  const path = Array.from({ length: steps + 1 }, (_, i): [V, number] => {
    const part = (i / steps) * 2 - 1; // -1 and 1 are the tips in front
    const angle = Math.PI + part * 2.45;
    const wide = 3.75 - 0.75 * Math.abs(part) ** 2;
    return [at(angle, wide, 0.1 + 0.35 * Math.abs(part) ** 2), 0.05 + 0.72 * (1 - Math.abs(part) ** 2.2)];
  });
  k.tube(path, 6, (s, i) => (s < 2 || s > steps - 3 ? A.gold : i === 1 || i === 2 ? (s % 2 ? A.pearl : A.shell) : i === 0 || i === 3 ? (s % 2 ? LEAF : LEAF2) : A.night), { flat: 0.55, side: undefined });
  // The star and its ring
  k.ball([0, 0.35, 0.1], 0.98, (r, i) => ((r + i) % 2 ? SEED : SEED2), k.glow);
  k.band(14, (i) => { const a = (i / 14) * TAU, p = (r: number, y: number): V => [Math.sin(a) * r, 0.35 + y, Math.cos(a) * r + 0.1]; return [p(1.62, 0), p(1.46, 0.14), p(1.34, 0), p(1.46, -0.14)]; }, (_, s) => (s < 2 ? A.gold : A.amber));
  k.bar([0, 0.2, -1.4], [0, 0.12, -3.2], 0.2, 0.26, A.shell);
  // Needle over the open front
  k.tube([[[0, 0.35, 1.5], 0.16], [[0, 0.3, 3.0], 0.13], [[0, 0.22, 4.6], 0.01]], 4, (_, i) => (i % 2 ? A.gold : A.pearl), { side: [1, 0, 0] });
  k.both(() => {
    k.bar([1.35, 0.3, -0.2], [3.0, 0.12, -1.3], 0.15, 0.12, A.shell);
    // Two pairs of feathers trail behind
    k.wing([[[1.7, 0.1, -2.9], [1.0, 0.1, -3.7], 0.13], [[2.5, 0.3, -3.9], [1.9, 0.3, -4.6], 0.1], [[2.9, 0.85, -5.2], [2.6, 0.85, -5.6], 0.03]], (s, i) => (i > 1 ? A.night : s ? (i ? LEAF2 : LEAF) : i ? A.shell : A.pearl));
    k.nacelle(0.85, 0.06, -3.5, -5.2, 0.3, [A.pearl, A.shell, A.night], A.gold, SEED2);
    k.lamps([[3.3, 0.55, -1.3], [3.55, 0.6, -0.2], [3.35, 0.6, 0.9]], 0.13, SEED2);
  });
  return k.finish('vesper', 1.0);
}

const CORAL = 0xff7355, CORAL2 = 0xc23f3a;

/** Damage: two prongs with a glowing rail between them, on forward-swept wings. */
export function buildJavelin(): THREE.Group {
  const k = new Kit();
  k.body([slice(1.6, 0.62, 0.36, -0.26), slice(0.2, 0.98, 0.56, -0.38), slice(-1.9, 1.05, 0.58, -0.4), slice(-3.3, 0.72, 0.4, -0.3)], [A.pearl, A.shell, A.mist, A.night], { '1:0': CORAL, '2:0': A.pearl });
  k.shard([0, 0.03, 0.8], [0, 0.03, 4.9], 0.17, [A.glow, 0xd6fbff], 0.2, 0.75, 6, k.glow);
  k.tube([[[0, 0.45, -1.0], 0.22], [[0, 1.05, -2.2], 0.2], [[0, 1.35, -3.5], 0.1], [[0, 1.2, -4.5], 0.01]], 4, (_, i) => (i % 2 ? CORAL : CORAL2), { side: [1, 0, 0] });
  k.both(() => {
    k.body([slice(5.7, 0.05, 0.03, -0.03, 0.5, 0.5, 0, 0.42), slice(4.2, 0.17, 0.15, -0.12, 0.5, 0.5, 0, 0.52), slice(1.5, 0.27, 0.25, -0.18, 0.5, 0.5, 0, 0.62), slice(-0.4, 0.22, 0.3, -0.2, 0.5, 0.5, 0, 0.7)], [A.pearl, A.shell, A.mist, A.night], { 0: A.gold });
    k.wing([[[0.85, 0.05, -0.4], [0.85, 0.05, -2.7], 0.19], [[2.2, 0.0, 0.1], [2.1, 0.0, -1.8], 0.13], [[3.3, 0.18, 1.2], [3.2, 0.18, -0.4], 0.08], [[3.9, 0.55, 2.6], [3.85, 0.55, 1.5], 0.02]],
      (s, i) => (i > 1 ? A.night : s === 0 ? (i ? A.shell : A.pearl) : s === 1 ? (i ? A.deep : A.teal) : i ? CORAL2 : CORAL));
    k.nacelle(1.5, -0.12, -1.5, -4.2, 0.3, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.bar([2.9, 0.12, 0.5], [2.9, 0.12, 2.5], 0.1, 0.06, A.mist);
  });
  k.engine(0, 0.02, -3.3, 0.42, A.night, A.glow);
  return k.finish('javelin', 0.98);
}

// ---------------------------------------------------------------- Caldrith

const B = { night: 0x272338, dark: 0x453d5e, mid: 0x6b6188, light: 0x9a90b8, brass: 0xc8924a, gold: 0xf0c778, deep: 0x7d5228 };

/** Moving parts of the boss, driven by the view. */
export interface CaldrithParts {
  faces: Record<Side, THREE.Group>;
  gems: Record<Side, THREE.Mesh>;
  rings: THREE.Group[];
  core: THREE.Mesh;
  halo: THREE.Mesh;
  cage: THREE.Group;
}

/** One face: a tall mask that folds outwards on a hinge at its foot. Built looking along +Z. */
function buildFace(side: Side): THREE.Group {
  const k = new Kit();
  const colour = new THREE.Color(POWERS[FACES[side]].color).getHex();
  const wide = side === 'front' ? 0.62 : 0.54;
  shell(k, 0, wide, 15.4, -5.4, 7.4, 1.5, (s, i) => (i < 0 ? B.gold : i === 0 || i === 4 ? B.night : i === 3 ? (s % 2 ? B.light : B.mid) : s % 2 ? B.mid : B.dark), 6);
  // Rim and brow
  shell(k, 0, wide * 0.94, 16.7, 6.3, 7.9, 0.5, (_, i) => (i === 3 ? B.gold : B.brass), 6);
  shell(k, 0, wide * 0.8, 16.7, -5.7, -4.5, 0.5, () => B.deep, 4);
  if (side === 'front') {
    // The spear above the brow, so that the front is known from afar
    k.tube([[[0, 6.4, 15.6], 1.15], [[0, 8.6, 17.4], 0.95], [[0, 10.2, 20.8], 0.5], [[0, 10.6, 25.0], 0.01]], 4, (s, i) => (i % 2 ? B.gold : s ? B.brass : B.light), { side: [1, 0, 0] });
    k.both(() => k.tube([[[3.4, 6.6, 15.2], 0.75], [[5.4, 9.4, 15.6], 0.5], [[6.4, 12.6, 14.6], 0.01]], 4, (_, i) => (i % 2 ? B.gold : B.brass)));
  } else if (side === 'port') {
    // Tongues of fire
    [[-3.6, 10.4], [0, 13], [3.6, 10.4]].forEach(([x, top]) => k.tube([[[x, 6.4, 15.6], 1.0], [[x * 1.15, 8.6, 16.4], 0.8], [[x * 1.05, top, 15.2], 0.01]], 4, (_, i) => (i % 2 ? colour : B.brass)));
  } else if (side === 'starboard') {
    // A star held in a ring
    k.band(12, (i) => { const a = (i / 12) * TAU, p = (r: number, z: number): V => [Math.sin(a) * r, 9.6 + Math.cos(a) * r, 15.6 + z]; return [p(2.7, 0), p(2.35, 0.35), p(2.0, 0), p(2.35, -0.35)]; }, (_, s) => (s < 2 ? B.gold : B.brass));
    k.crystal([0, 9.6, 15.6], 1.0, 1.5, 0.7, 0xffffff, colour);
  } else {
    // A comb of lanterns
    [-4.4, -2.2, 0, 2.2, 4.4].forEach((x, i) => {
      const top = 9.4 + (i === 2 ? 1.8 : i % 2 ? 0.8 : 0);
      k.bar([x, 6.6, 15.6 - Math.abs(x) * 0.1], [x, top, 15.8 - Math.abs(x) * 0.1], 0.3, 0.16, B.brass);
      k.crystal([x, top + 0.8, 15.8 - Math.abs(x) * 0.1], 0.5, 0.85, 0.5, 0xffffff, colour);
    });
  }
  const group = k.finish(`face_${side}`);
  // The gem in the middle lights up when the face is about to use its power
  const g = new Kit();
  g.crystal([0, 1.0, 16.9], 2.0, 3.1, 0.95, colour, colour);
  const gem = g.finish('gem').children[1] as THREE.Mesh;
  gem.name = 'gem';
  group.add(gem);
  return group;
}

function orreryRing(radius: number, wide: number, planets: [number, number, number][]): THREE.Group {
  const k = new Kit();
  const n = 36;
  k.band(n, (i) => {
    const a = (i / n) * TAU;
    return [at(a, radius + wide, 0), at(a, radius, wide * 0.8), at(a, radius - wide, 0), at(a, radius, -wide * 0.8)];
  }, (i, s) => (i % 9 === 0 ? B.gold : s < 2 ? B.brass : B.deep));
  planets.forEach(([angle, size, colour]) => k.ball(at(angle, radius), size, (r, i) => ((r + i) % 2 ? colour : B.gold)));
  return k.finish('ring');
}

/** An ancient machine around a stolen sun. Four masks close it in, rings turn between them. */
export function buildCaldrith(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'caldrith';

  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(6.2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.15, 0.42) }));
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(7.4, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.26, 0.07), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.position.y = 1;
  halo.position.y = 1;

  const c = new Kit();
  const ribs = 8;
  for (let i = 0; i < ribs; i++) {
    const a = ((i + 0.5) / ribs) * TAU;
    c.tube([[at(a, 3.2, 10.4), 0.5], [at(a, 8.0, 7.2), 0.75], [at(a, 10.6, 1.0), 0.85], [at(a, 8.0, -5.2), 0.75], [at(a, 2.8, -8.8), 0.5]], 4, (s, k) => (k % 2 ? B.mid : s % 2 ? B.dark : B.brass));
  }
  // Crown and root
  c.disc([0, 10.6, 0], oval(4.2, 4.2, 8), [[2.2, 0.3], [1.0, 0.75], [0, 1], [-0.9, 0.6]], (l, i) => (l === -1 ? B.gold : l === 0 ? (i % 2 ? B.gold : B.brass) : i % 2 ? B.mid : B.dark));
  c.shard([0, 12.4, 0], [0, 19.5, 0], 1.15, [B.gold, B.brass, B.light], 0.25, 0.5, 6);
  c.disc([0, -9.2, 0], oval(4.0, 4.0, 8), [[0.9, 0.6], [0, 1], [-1.3, 0.7], [-2.6, 0.25]], (_, i) => (i % 2 ? B.mid : B.dark));
  c.shard([0, -11.2, 0], [0, -20, 0], 1.5, [B.mid, B.dark, B.brass], 0.25, 0.4, 6);
  for (let i = 0; i < 4; i++) {
    // Corner pillars between the masks, they carry the hinges
    const a = Math.PI / 4 + (i / 4) * TAU;
    c.tube([[at(a, 13.2, 9.4), 0.35], [at(a, 14.6, 4.6), 1.15], [at(a, 14.6, -3.4), 1.15], [at(a, 11.6, -7.6), 0.35]], 5, (s, k) => (k % 2 ? B.mid : s === 1 ? B.brass : B.dark));
    c.bar(at(a, 9.6, 0.6), at(a, 14.2, 0.6), 0.55, 0.55, B.deep);
  }
  const cage = c.finish('cage');

  const rings = [
    orreryRing(13.0, 0.36, [[0.4, 1.0, 0x8fb8d8], [2.6, 0.7, 0xd88f6b]]),
    orreryRing(11.9, 0.32, [[1.7, 0.85, 0xb7a6e0]]),
    orreryRing(10.9, 0.28, [[4.2, 0.7, 0x9fd6b8], [0.9, 0.5, 0xe8d7a8]]),
  ];

  const faces = {} as Record<Side, THREE.Group>;
  const gems = {} as Record<Side, THREE.Mesh>;
  SIDES.forEach((side) => {
    const turn = new THREE.Group();
    turn.rotation.y = BEARING[side];
    const hinge = new THREE.Group();
    hinge.position.set(0, -5.2, 14.4);
    const face = buildFace(side);
    face.position.set(0, 5.2, -14.4);
    hinge.add(face);
    turn.add(hinge);
    group.add(turn);
    faces[side] = hinge;
    gems[side] = face.getObjectByName('gem') as THREE.Mesh;
  });
  group.add(core, halo, cage, ...rings);
  group.userData.parts = { faces, gems, rings, core, halo, cage } satisfies CaldrithParts;
  return group;
}

/** A spark of stolen light with shards around it. */
export function buildMote(): THREE.Group {
  const k = new Kit();
  k.crystal([0, 0, 0], 0.95, 1.5, 0.95, 0xf0dcff, 0xa86bff);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    k.shard(at(a, 1.7, -0.7), at(a, 2.1, 0.9), 0.34, [0x7a5aa8, 0x4a3570, 0xb89ae0], 0.4, 0.6, 4);
  }
  return k.finish('mote', 1.15);
}

/** Cratered ball in flat colours. `cracks` starts dark and lights up when the moon is about to break. */
export function buildMoon(radius: number, light: number, dark: number, seed: number): { group: THREE.Group; cracks: THREE.MeshBasicMaterial } {
  const geometry = new THREE.IcosahedronGeometry(radius, 3);
  const spot = geometry.attributes.position;
  const random = (n: number) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const craters = Array.from({ length: 9 }, (_, i) => {
    const y = random(i) * 1.6 - 0.8, a = random(i + 40) * TAU, r = Math.sqrt(1 - y * y);
    return { d: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), size: 0.22 + random(i + 80) * 0.3 };
  });
  const p = new THREE.Vector3();
  const press = (v: THREE.Vector3) => {
    const d = v.clone().normalize();
    let push = 1 + 0.03 * Math.sin(d.x * 5 + seed) * Math.sin(d.y * 4) + 0.02 * Math.sin(d.z * 7);
    craters.forEach((c) => { const off = d.angleTo(c.d) / c.size; if (off < 1) push -= 0.06 * (1 - off * off); });
    return d.multiplyScalar(radius * push);
  };
  for (let i = 0; i < spot.count; i++) {
    const q = press(p.fromBufferAttribute(spot, i));
    spot.setXYZ(i, q.x, q.y, q.z);
  }
  const colours = new Float32Array(spot.count * 3);
  const [a, b] = [new THREE.Color(light), new THREE.Color(dark)];
  for (let i = 0; i < spot.count; i += 3) {
    const middle = new THREE.Vector3();
    for (let n = 0; n < 3; n++) middle.add(p.fromBufferAttribute(spot, i + n));
    middle.normalize();
    const deep = craters.some((c) => middle.angleTo(c.d) < c.size * 0.8);
    const tone = a.clone().lerp(b, Math.min(1, (deep ? 0.75 : 0.15) + random(i) * 0.25));
    for (let n = 0; n < 3; n++) tone.toArray(colours, (i + n) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, transparent: true })));

  // Zigzag seams just above the ground
  const k = new Kit();
  for (let n = 0; n < 5; n++) {
    let y = random(n + 7) * 1.2 - 0.6, turn = random(n + 21) * TAU;
    let before: V | null = null;
    for (let s = 0; s < 7; s++) {
      const r = Math.sqrt(Math.max(0.05, 1 - y * y));
      const q = press(p.set(Math.cos(turn) * r, y, Math.sin(turn) * r)).multiplyScalar(1.012);
      const next: V = [q.x, q.y, q.z];
      if (before) k.bar(before, next, 0.3 * (1 - s / 9), 0.3 * (1 - (s + 1) / 9), 0xffffff, 3, k.glow);
      before = next;
      y = Math.max(-0.9, Math.min(0.9, y + (random(n * 9 + s) - 0.5) * 0.5));
      turn += 0.16 + random(n * 5 + s + 60) * 0.2;
    }
  }
  const seams = k.finish('cracks').children[1] as THREE.Mesh;
  const cracks = seams.material as THREE.MeshBasicMaterial;
  cracks.color.setRGB(0, 0, 0);
  seams.visible = false;
  seams.name = 'cracks';
  group.add(seams);
  return { group, cracks };
}

export const RAID_MODELS = {
  raid_bulwark: buildBulwark, raid_vesper: buildVesper, raid_javelin: buildJavelin, raid_mote: buildMote, boss_caldrith: buildCaldrith,
};
