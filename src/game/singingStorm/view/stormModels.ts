/** Models of the Singing Storm raid: Ondrith with its harness, the echoes and the beacons. Shape rules are in lowPolyKit.ts. */
import * as THREE from 'three';
import { Kit, mix, type V } from '../../lowPolyKit';
import { Side, SIDES } from '../../raid/crewData';
import { at, TAU } from '../../raid/view/crewModels';

/** `back` skin from the spine down to the belly, then the harness. */
const C = {
  back: 0x1a6076, backDark: 0x124a60, flank: 0x2f93a0, flankLight: 0x63c2bd, belly: 0xc9e4d8, bellyDark: 0x9cc7c0, bone: 0xf0e7cf, boneDark: 0xc4b594, mouth: 0x6d2f55,
  iron: 0x33303c, ironDark: 0x201e28, ironLight: 0x575364, gold: 0xe9b13c, goldDark: 0x9a6a1c, violet: 0x9b6cf5, violetDark: 0x5a3a9e,
};

/** One movement for skin, harness and light, so that everything stays together. */
export interface SwimUniforms { uSwim: THREE.IUniform<number>; uTurn: THREE.IUniform<number>; uFlap: THREE.IUniform<number> }
const SWIM = /* glsl */ `
uniform float uSwim, uTurn, uFlap;
vec3 swim(vec3 p) {
  float back = clamp((16.0 - p.z) / 52.0, 0.0, 1.2);
  p.y += sin(p.z * 0.07 + uSwim) * 4.2 * back;
  p.x += uTurn * back * back * 15.0;
  float wide = max(abs(p.x) - 7.0, 0.0);
  p.y += (sin(uSwim * 0.8 - 0.7 + p.z * 0.05) * 0.2 * uFlap + 0.06) * wide + wide * wide * 0.008;
  return p;
}`;

function swims(group: THREE.Group, uniforms: SwimUniforms) {
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material = child.material as THREE.Material;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SWIM}`).replace('#include <begin_vertex>', 'vec3 transformed = swim(position);');
    };
    material.customProgramCacheKey = () => 'ondrith';
    child.frustumCulled = false; // the bounds do not know about the movement
  });
}

/** Moving parts of Ondrith, driven by the view. */
export interface OndrithParts {
  swim: SwimUniforms;
  jaw: THREE.Group;
  /** Harness on each side. It swings open when that side breaks. */
  plates: Record<Side, THREE.Group>;
  gems: Record<Side, THREE.MeshBasicMaterial>;
  straps: THREE.Group;
  /** Light on its skin and the sails along its back. The sails take the colour of the next note. */
  freckles: THREE.MeshBasicMaterial;
  sails: THREE.MeshBasicMaterial;
}

const RIB: [number, number][] = [[0.28, 1], [0.74, 0.72], [1, 0.12], [0.8, -0.55], [0.34, -1], [-0.34, -1], [-0.8, -0.55], [-1, 0.12], [-0.74, 0.72], [-0.28, 1]];
/** Slice of the body: ten points with flat sides, from the spine down its left and up its right. */
const rib = (z: number, wide: number, top: number, bottom: number, y = 0): V[] => RIB.map(([x, h]) => [x * wide, y + h * (h > 0 ? top : bottom), z]);

/** Width, height above and below the middle along the body. */
const BODY: [number, number, number, number, number][] = [
  [35.5, 1.6, 0.9, 0.5, 0.4], [33, 5.2, 2.4, 0.9, 0.3], [28, 8.4, 4.4, 1.2, 0.1], [21, 10.4, 6.0, 1.8, 0], [14, 11.0, 7.0, 6.2, 0], [5, 10.4, 7.2, 6.4, 0],
  [-4, 8.8, 6.4, 5.6, 0], [-13, 6.4, 5.0, 4.2, 0.2], [-22, 4.2, 3.6, 3.0, 0.4], [-31, 2.4, 2.4, 1.9, 0.5], [-38, 1.2, 1.4, 1.0, 0.5],
];

function buildBody(): THREE.Group {
  const k = new Kit();
  // Sides of a slice: 0 to 4 on the left, 5 to 8 on the right, 9 over the spine
  const paint = (s: number, i: number) => {
    if (i < 0) return C.flank;
    const down = i === 9 ? 0 : i < 5 ? i : 8 - i; // 0 at the shoulders, 4 under the belly
    const odd = (s + i) % 2 === 0;
    return i === 9 || down === 0 ? (odd ? C.back : C.backDark) : down === 1 ? (odd ? C.flank : C.back) : down === 2 ? (odd ? C.flankLight : C.flank) : odd ? C.belly : C.bellyDark;
  };
  k.loft(BODY.map((b) => rib(...b)), paint);
  // Throat, dark where the mouth opens
  k.loft([rib(33, 4.2, 0.4, 0.6, -0.4), rib(24, 8.2, 0.6, 1.2, -1.2), rib(13, 9.4, 1.0, 1.6, -2)], () => C.mouth);

  // Fins: whole on the right, torn on the left
  const fin = (points: [V, V, number][], notch: boolean) => {
    k.wing(points, (s, i) => (i === 0 ? (s % 2 ? C.back : C.backDark) : i === 1 ? (notch && s === 1 ? C.backDark : C.flank) : i === 2 ? C.bellyDark : C.belly));
    points.slice(0, -1).forEach(([lead], i) => k.bar(add3(lead, 0.3), add3(points[i + 1][0], 0.2), 0.55 - i * 0.1, 0.42 - i * 0.1, C.flankLight, 5));
  };
  fin([[[-8.5, -0.6, 13], [-7.6, -0.8, -6], 1.5], [[-16, 0.2, 9.5], [-14.5, 0, -9], 1.1], [[-23, 0.8, 3], [-21, 0.6, -13.5], 0.8], [[-29, 1.2, -6.5], [-27, 1.1, -17], 0.5], [[-32.5, 1.4, -17], [-32, 1.4, -20], 0.12]], false);
  fin([[[8.5, -0.6, 13], [7.6, -0.8, -6], 1.5], [[15.5, 0.2, 9.5], [13.5, 0, -4], 1.1], [[20.5, 0.8, 4.5], [17, 0.6, -11.5], 0.8], [[24.0, 1.1, -1.5], [22.5, 1.0, -6], 0.2]], true);
  // Shreds of the torn one
  k.plate([[17.2, 0.6, -5.5], [20.2, 0.8, -9.5], [18.4, 0.7, -16.5], [16.2, 0.5, -11]], 0.3, C.flank, C.back, C.bellyDark);
  k.plate([[22.8, 1.0, -3.5], [25.6, 1.2, -6.5], [24.8, 1.1, -11.5], [22.2, 0.9, -7.5]], 0.25, C.flank, C.backDark, C.bellyDark);

  // Flukes
  k.both(() => {
    k.wing([[[0.4, 0.5, -34], [0.4, 0.5, -40], 0.8], [[5.5, 0.9, -37.5], [4.6, 0.8, -43], 0.55], [[10.5, 1.4, -43], [9.4, 1.3, -47], 0.25], [[13.4, 1.8, -49.5], [13.2, 1.8, -50.2], 0.05]], (s, i) => (i < 2 ? (s % 2 ? C.flank : C.back) : C.bellyDark));
    // Small fins further back, brows and horns
    k.wing([[[5.2, 1.4, -13], [4.4, 1.2, -19], 0.6], [[9.2, 3.0, -18], [8.4, 2.8, -22], 0.3], [[11.4, 4.2, -24], [11.2, 4.2, -24.6], 0.05]], (s, i) => (i < 2 ? (s ? C.flankLight : C.flank) : C.bellyDark));
    k.tube([[[5.0, 5.2, 23.5], 0.95], [[7.4, 7.6, 19], 0.8], [[9.0, 9.0, 12.5], 0.5], [[9.2, 9.0, 6.5], 0.01]], 5, (s, i) => ((s + i) % 2 ? C.bone : C.boneDark));
    k.bar([8.7, 2.1, 27.4], [9.4, 2.6, 22.6], 0.75, 0.5, C.backDark, 5);
  });

  // Pipes of its song, along the back
  PIPES.forEach(([z, high, lean]) => k.both(() => k.tube([[[0.7, 5.6, z], 0.55], [[1.5, 5.6 + high * 0.6, z - lean * 0.5], 0.42], [[1.9, 5.6 + high, z - lean], 0.3]], 5, (s, i) => ((s + i) % 2 ? C.bone : C.boneDark))));
  return k.finish('body');
}
const add3 = (p: V, y: number): V => [p[0], p[1] + y, p[2]];
const PIPES: [number, number, number][] = [[15, 3.2, 2.4], [11.2, 5.4, 3.4], [7.4, 7.4, 4.2], [3.4, 8.8, 4.8], [-0.8, 8.4, 5.0], [-5, 7.0, 4.8], [-9, 5.2, 4.2], [-13, 3.4, 3.4]];

/** Skin between the pipes, see-through and glowing. */
function buildSails(): THREE.Mesh {
  const k = new Kit();
  PIPES.slice(0, -1).forEach(([z, high, lean], i) => {
    const [z2, high2, lean2] = PIPES[i + 1];
    k.both(() => k.face([[0.9, 6.0, z], [1.9, 5.4 + high, z - lean], [1.75, 5.2 + (high + high2) * 0.41, (z - lean + z2 - lean2) / 2], [1.9, 5.4 + high2, z2 - lean2], [0.9, 6.0, z2]], i % 2 ? 0xffffff : 0xb9b9b9, [0, 6, z], k.glow));
  });
  const sail = k.finish('sails').children[1] as THREE.Mesh;
  sail.material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  return sail;
}

function buildFreckles(): THREE.Mesh {
  const k = new Kit();
  const spot = (x: number, y: number, z: number, r: number) => k.crystal([x, y, z], r * 0.5, r, r * 1.3, 0xffffff, 0xbfefff);
  for (let i = 0; i < 9; i++) {
    const z = 20 - i * 5.6;
    const near = BODY.findIndex((b) => b[0] <= z);
    const [a, b] = [BODY[near - 1], BODY[near]];
    const wide = b[1] + ((a[1] - b[1]) * (z - b[0])) / (a[0] - b[0]);
    [1, -1].forEach((s) => {
      spot(s * wide * 0.99, 0.9, z, 0.62 - i * 0.035);
      if (i % 2) spot(s * wide * 0.86, 2.9, z - 2, 0.38 - i * 0.02);
    });
  }
  // Along the fins, and the eyes: two on each side
  [[-15, 9], [-19, 6], [-23, 1.6], [-26.6, -4], [-29.6, -10], [14, 9], [18, 6]].forEach(([x, z]) => k.lamps([[x, 1.6 + Math.abs(x) * 0.012, z - 2.2]], 0.55, 0xffffff));
  [1, -1].forEach((s) => {
    k.crystal([s * 9.1, 1.2, 25], 0.45, 0.72, 1.5, 0xffffff, 0xffe9a8);
    k.crystal([s * 9.9, 0.6, 21.4], 0.35, 0.45, 0.9, 0xffffff, 0xffe9a8);
  });
  const mesh = k.finish('freckles').children[1] as THREE.Mesh;
  return mesh;
}

/** Hangs on a hinge behind the eyes. */
function buildJaw(): THREE.Group {
  const k = new Kit();
  k.loft([rib(33.6, 2.2, 0.3, 0.8, -0.9), rib(29, 6.0, 0.4, 2.2, -1.2), rib(22, 8.6, 0.5, 3.6, -1.6), rib(14, 9.8, 0.6, 4.4, -1.8)], (s, i) => (i < 0 || i === 9 || i === 0 || i === 8 ? C.mouth : (s + i) % 2 ? C.belly : C.bellyDark));
  // Long combs instead of teeth
  k.both(() => [[3.4, 31.2], [4.9, 29], [6.2, 26.6], [7.2, 24], [8.0, 21.2]].forEach(([x, z], i) => k.tube([[[x, -1.2, z], 0.42], [[x * 0.99, 0.5, z + 0.2], 0.26], [[x * 0.95, 1.5 + (i % 2) * 0.5, z + 0.5], 0.01]], 4, (s, j) => ((s + j) % 2 ? C.bone : C.boneDark))));
  return k.finish('jaw');
}

/** Bands of iron around the body that hold the plates. */
function buildStraps(): THREE.Group {
  const k = new Kit();
  const strap = (z: number, wide: number, top: number, bottom: number, w = 0.75) => {
    const ring = (dz: number, more: number) => rib(z + dz, wide + more, top + more, bottom + more);
    const cuts = [ring(-w, 0.1), ring(-w * 0.6, 0.75), ring(w * 0.6, 0.75), ring(w, 0.1)];
    k.band(10, (i) => cuts.map((cut) => cut[i]), (i, s) => (s === 1 ? (i % 2 ? C.iron : C.ironLight) : C.ironDark));
  };
  strap(14.2, 11.0, 7.0, 6.2);
  strap(1.0, 9.8, 6.9, 6.1);
  strap(-10.5, 7.1, 5.4, 4.6);
  // Beams between them
  k.both(() => {
    k.bar([5.2, 6.8, 14], [4.7, 6.7, 1], 0.5, 0.5, C.iron);
    k.bar([4.7, 6.7, 1], [3.4, 5.2, -10.5], 0.5, 0.42, C.iron);
    k.bar([7.6, -4.4, 14], [6.9, -4.2, 1], 0.42, 0.42, C.ironDark);
  });
  return k.finish('straps');
}

function trims(side: Side) {
  return side === 'front' || side === 'back' ? { light: C.gold, dark: C.goldDark } : { light: C.violet, dark: C.violetDark };
}

/** Armour of one side, built where it sits on the body. */
function buildPlate(side: Side): { group: THREE.Group; gem: THREE.MeshBasicMaterial } {
  const k = new Kit();
  const g = new Kit();
  const { light, dark } = trims(side);
  const skin = (s: number, i: number) => ((s + i) % 2 ? C.iron : C.ironLight);
  if (side === 'front') {
    // A mask over the snout with a beak and two blades
    k.loft([rib(38.5, 1.0, 0.8, 0.2, 1.4), rib(35.4, 3.4, 2.4, 0.4, 1.0), rib(30, 7.0, 4.6, 0.6, 1.0), rib(25.5, 8.6, 5.6, 0.6, 1.0)], (s, i) => (i < 0 ? C.ironDark : i === 9 ? light : i === 0 || i === 8 ? C.ironLight : skin(s, i)));
    k.both(() => {
      k.tube([[[6.4, 4.2, 27.5], 0.9], [[9.2, 5.0, 29.8], 0.8], [[11.2, 4.6, 34.5], 0.5], [[11.4, 3.8, 40], 0.01]], 4, (s, i) => ((s + i) % 2 ? light : dark));
      k.bar([7.6, 1.6, 26], [10.6, 1.0, 15], 0.6, 0.5, C.iron);
    });
    k.tube([[[0, 5.4, 31.5], 0.8], [[0, 7.8, 28.8], 0.8], [[0, 10.4, 23.8], 0.01]], 4, (s, i) => ((s + i) % 2 ? light : dark));
    g.crystal([0, 5.6, 32.6], 1.3, 0.9, 2.1, 0xffffff, 0xc9c9c9);
  } else if (side === 'back') {
    // Overlapping rings down the tail with a crest of blades
    [[-19.5, 5.2, 4.4], [-24.5, 4.2, 3.6], [-29.4, 3.3, 2.9]].forEach(([z, wide, high], n) => {
      k.loft([rib(z + 2.8, wide * 0.92, high * 0.95, high * 0.8, 0.4), rib(z, wide * 1.12, high * 1.2, high, 0.4), rib(z - 2.4, wide * 0.94, high, high * 0.8, 0.4)], (s, i) => (i < 0 ? C.ironDark : i === 9 ? light : skin(s + n, i)));
      k.tube([[[0, high + 0.8, z + 0.8], 0.7], [[0, high + 3.0, z - 1.4], 0.55], [[0, high + 5.2 - n * 0.6, z - 4.8], 0.01]], 4, (s, i) => ((s + i) % 2 ? light : dark));
      k.both(() => k.tube([[[wide, 0.8, z + 0.6], 0.6], [[wide + 2.2, 1.4, z - 1.6], 0.42], [[wide + 3.2, 1.6, z - 5.2], 0.01]], 4, (s, i) => ((s + i) % 2 ? light : dark)));
    });
    g.crystal([0, 5.9, -20.6], 1.1, 0.9, 1.7, 0xffffff, 0xc9c9c9);
  } else {
    // A shield over the shoulder, held by a boss in the middle
    const s = side === 'port' ? 1 : -1;
    const outline: V[] = [[10.6, 4.9, 15], [12.6, 1.6, 17.6], [13.2, -1.6, 13], [13.0, -2.0, -1], [11.2, 0.2, -8.6], [9.4, 4.2, -6.6], [9.4, 6.2, 4]].map(([x, y, z]) => [x * s, y, z]);
    k.plate(outline, 1.5, C.ironLight, C.iron, C.ironDark);
    outline.forEach((p, i) => k.bar(p, outline[(i + 1) % outline.length], 0.42, 0.42, i % 2 ? dark : light));
    [[12.6, 14.5], [13.4, 6], [12.6, -2.5]].forEach(([x, z], i) => k.tube([[[x * s, 1.8, z], 0.8], [[(x + 2.4) * s, 3.4, z - 1.2], 0.6], [[(x + 3.6 - i * 0.4) * s, 5.6, z - 4], 0.01]], 4, (n, j) => ((n + j) % 2 ? light : dark)));
    g.crystal([13.3 * s, 2.0, 2.4], 0.9, 1.5, 2.3, 0xffffff, 0xc9c9c9);
  }
  const group = k.finish(`plate_${side}`);
  const gem = g.finish('gem').children[1] as THREE.Mesh;
  group.add(gem);
  return { group, gem: gem.material as THREE.MeshBasicMaterial };
}

/** A giant that swims through storms, half whale and half ray, forced into an old war harness. */
export function buildOndrith(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ondrith';
  const swim: SwimUniforms = { uSwim: { value: 0 }, uTurn: { value: 0 }, uFlap: { value: 1 } };
  const body = buildBody();
  const jaw = buildJaw();
  const sails = buildSails();
  const freckles = buildFreckles();
  const straps = buildStraps();
  const plates = {} as OndrithParts['plates'];
  const gems = {} as OndrithParts['gems'];
  SIDES.forEach((side) => {
    const plate = buildPlate(side);
    plates[side] = plate.group;
    gems[side] = plate.gem;
  });
  // The jaw turns around a point behind the eyes
  const hinge = new THREE.Group();
  hinge.position.set(0, -1.8, 14);
  jaw.position.set(0, 1.8, -14);
  hinge.add(jaw);
  group.add(body, hinge, sails, freckles, straps, ...SIDES.map((side) => plates[side]));
  swims(group, swim);
  group.userData.parts = { swim, jaw: hinge, plates, gems, straps, freckles: freckles.material as THREE.MeshBasicMaterial, sails: sails.material as THREE.MeshBasicMaterial } satisfies OndrithParts;
  return group;
}

/** A bell of glass that answers the song. Its light shows the colour of its next note. */
export function buildEcho(): THREE.Group {
  const k = new Kit();
  k.disc([0, 1.1, 0], Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * TAU; return [Math.cos(a), Math.sin(a)] as [number, number]; }), [[1.5, 0.35], [1.0, 1.15], [0.1, 1.75], [-0.35, 1.95], [-0.5, 1.5]], (l, i) => ((l + i) % 2 ? 0xd9d3ee : 0x9d93c4));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    k.tube([[at(a, 1.35, 0.6), 0.16], [at(a + 0.25, 1.5, -1.0), 0.13], [at(a - 0.1, 1.1, -2.6), 0.01]], 4, (_, n) => (n % 2 ? 0x9d93c4 : 0x6f64a0));
  }
  k.crystal([0, 0.4, 0], 0.85, 1.35, 0.85, 0xffffff, 0xc4c4c4);
  k.crystal([0, 3.1, 0], 0.3, 0.55, 0.3, 0xffffff, 0xc4c4c4);
  return k.finish('echo', 1.35);
}

export interface BeaconModel { group: THREE.Group; light: THREE.MeshBasicMaterial }
/** A tuning fork as tall as a ship is long. */
export function buildBeacon(): BeaconModel {
  const k = new Kit();
  k.shard([0, -16, 0], [0, 1.5, 0], 1.1, [C.iron, C.ironLight, C.ironDark], 0.5, 0.9, 6);
  k.disc([0, 0.4, 0], Array.from({ length: 6 }, (_, i) => { const a = ((i + 0.5) / 6) * TAU; return [Math.cos(a) * 2.2, Math.sin(a) * 2.2] as [number, number]; }), [[1.4, 0.5], [0.6, 1], [-0.4, 0.8]], (l, i) => (l === 0 ? C.gold : i % 2 ? C.ironLight : C.iron));
  k.both(() => {
    const path: [V, number][] = [[[0.2, 1.6, 0], 0.7], [[2.2, 2.8, 0], 0.62], [[2.7, 6, 0], 0.55], [[2.6, 13.5, 0], 0.5], [[2.5, 15, 0], 0.2]];
    k.tube(path, 6, (s, i) => (s === 2 ? ((s + i) % 2 ? 0xd9dbe6 : 0xa9acc0) : i % 2 ? C.gold : C.goldDark), { side: [0, 0, 1] });
    k.bar(mix(path[2][0], path[3][0], 0.1), mix(path[2][0], path[3][0], 0.92), 0.16, 0.16, 0xffffff, 4, k.glow);
  });
  k.crystal([0, 8.2, 0], 0.9, 2.6, 0.9, 0xffffff, 0xc4c4c4);
  const group = k.finish('beacon');
  return { group, light: (group.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial };
}

export const STORM_MODELS = { raid_echo: buildEcho, boss_ondrith: buildOndrith };
