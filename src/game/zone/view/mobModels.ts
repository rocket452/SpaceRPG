/** Models of the hunting zone: the common mobs, the outpost, wrecks and works. Shape rules are in lowPolyKit.ts. */
import * as THREE from 'three';
import { halves, Kit, ngon, oval, slice, type V } from '../../lowPolyKit';

const TAU = Math.PI * 2;
const R = { skin: 0xf0a35c, skin2: 0xd57c4c, pale: 0xffe9c4, belly: 0x8c4a50, dark: 0x4a2a35, glow: 0x7dffe6, spot: 0xfff3c4 };
const S = { bone: 0xd9cdb4, sand: 0xb39a72, rust: 0xb5532b, rust2: 0x8c3c20, iron: 0x4b4f57, night: 0x25282e, glow: 0xffa04a, hot: 0xffe0a0 };
const J = { bell: 0xc65aa0, bell2: 0x9d3f8d, pale: 0xffc3dd, rim: 0xffb14d, dark: 0x532a63, glow: 0xff7ab8, hot: 0xffe0a8 };
const M = { shell: 0xece7d6, shell2: 0xc9c1a8, gold: 0xe0a92e, dark: 0x3b4149, glow: 0xffe27a };

/** Moves the vertices of a finished model. `body` changes `transformed` and may use `t`, the model's own clock. */
function sway(group: THREE.Group, key: string, body: string): THREE.Group {
  const clock = { value: 0 };
  group.userData.sway = clock;
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material = child.material as THREE.Material;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSway = clock;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSway;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ float t = uSway; ${body} }`);
    };
    material.customProgramCacheKey = () => `sway_${key}_${child.name}`;
  });
  return group;
}

/** Wide-winged grazer of the Shoals. */
export function buildRay(): THREE.Group {
  const k = new Kit();
  k.disc([0, 0, 0.2], halves([[0, 2.5], [0.55, 2.2], [0.95, 1.0], [0.8, -0.6], [0.35, -1.9], [0, -2.3]]),
    [[0.42, 0.2], [0.34, 0.55], [0, 1], [-0.26, 0.6], [-0.32, 0.25]],
    (l, i) => (l < 0 ? (l === -1 ? R.pale : R.belly) : l === 0 ? (i % 2 ? R.pale : R.skin) : l === 1 ? (i % 2 ? R.skin : R.skin2) : R.belly));
  k.both(() => {
    k.wing([[[0.7, 0.02, 1.7], [0.6, 0.02, -1.3], 0.2], [[1.9, 0.02, 1.25], [1.7, 0.02, -1.5], 0.15], [[3.0, 0.02, 0.35], [2.8, 0.02, -1.5], 0.09], [[4.1, 0.02, -1.1], [4.0, 0.02, -1.8], 0.02]],
      (s, i) => (i > 1 ? R.belly : s === 1 ? (i ? R.skin : R.pale) : s === 2 ? R.skin2 : i ? R.skin2 : R.skin));
    // feelers beside the mouth
    k.tube([[[0.42, 0, 2.3], 0.13], [[0.6, 0, 2.95], 0.08], [[0.48, 0, 3.4], 0.01]], 4, () => R.pale);
    k.lamps([[1.2, 0.26, 0.5], [1.75, 0.22, 0.1], [2.3, 0.18, -0.3], [2.85, 0.13, -0.75]], 0.17, R.glow);
    k.lamps([[0.42, 0.36, 1.45]], 0.13, R.spot);
  });
  k.tube([[[0, 0.05, -1.9], 0.2], [[0, 0.05, -3.2], 0.12], [[0, 0.05, -4.6], 0.07], [[0, 0.05, -5.9], 0.01]], 4, (s) => (s % 2 ? R.skin2 : R.skin));
  k.crystal([0, 0.08, -5.2], 0.16, 0.16, 0.5, R.glow, R.skin);
  // The wings beat, a wave runs down the tail
  return sway(k.finish('drift_ray', 0.92), 'ray', `
    float a = abs(transformed.x);
    float beat = sin(t * 2.6 - a * 0.55);
    transformed.y += beat * pow(max(a - 0.5, 0.0), 1.35) * 0.3;
    float tail = max(-transformed.z - 1.6, 0.0);
    transformed.x += step(a, 0.6) * sin(t * 2.6 + tail * 0.8) * tail * 0.13;`);
}

/** Pack hunter bolted together from scrap. */
export function buildSkiff(): THREE.Group {
  const k = new Kit();
  k.body([slice(2.5, 0.12, 0.08, -0.08), slice(1.2, 0.5, 0.34, -0.22, 0.55, 0.5), slice(-0.6, 0.72, 0.46, -0.32, 0.5, 0.6), slice(-1.9, 0.5, 0.36, -0.26)],
    [S.bone, S.sand, S.iron, S.night], { '1:0': S.rust });
  k.plate([[-0.3, 0.47, 0.9], [0.32, 0.5, 0.7], [0.36, 0.5, -0.6], [-0.34, 0.47, -0.4]], 0.09, S.rust, S.rust2);
  // One wing forward, one swept back: no two skiffs came out of the same yard straight
  k.wing([[[0.55, 0, 0.7], [0.55, 0, -1.3], 0.13], [[1.5, -0.12, 0.9], [1.6, -0.12, -0.7], 0.09], [[2.3, 0.1, 1.7], [2.35, 0.1, 0.6], 0.04]], (s, i) => (i > 1 ? S.night : s ? S.rust : i ? S.sand : S.bone));
  k.wing([[[-0.55, 0, 0.3], [-0.55, 0, -1.5], 0.13], [[-1.6, 0.15, -0.5], [-1.5, 0.15, -1.7], 0.09], [[-2.3, 0.5, -1.5], [-2.2, 0.5, -2.3], 0.04]], (s, i) => (i > 1 ? S.night : s ? S.rust2 : i ? S.iron : S.sand));
  k.bar([2.2, 0.06, 0.8], [2.2, 0.06, 2.5], 0.12, 0.08, S.iron);
  k.bar([0.3, 0.45, -0.9], [0.55, 1.25, -1.5], 0.05, 0.02, S.iron);
  k.lamps([[2.2, 0.2, 1.5], [0, 0.42, 1.55]], 0.14, S.glow);
  k.engine(0.02, 0.05, -1.85, 0.42, S.night, S.glow, S.hot);
  k.engine(-0.78, 0.0, -1.5, 0.22, S.night, S.glow, S.hot);
  return k.finish('scrap_skiff', 1.02);
}

/** The one that the skiffs follow: longer, with raked horns and red fins that can be told apart from far away. */
export function buildLeader(): THREE.Group {
  const k = new Kit();
  k.body([slice(4.3, 0.1, 0.08, -0.08), slice(2.4, 0.55, 0.4, -0.28, 0.55, 0.5), slice(0.2, 0.95, 0.62, -0.42, 0.5, 0.6), slice(-1.8, 0.85, 0.55, -0.42), slice(-2.9, 0.55, 0.4, -0.3)],
    [S.bone, S.rust, S.iron, S.night], { '1:0': S.rust, '2:0': S.rust2 });
  k.both(() => {
    k.wing([[[0.8, 0, 0.9], [0.8, 0, -1.9], 0.18], [[2.0, 0.1, 0.5], [2.1, 0.1, -1.5], 0.13], [[3.0, 0.45, 1.9], [3.15, 0.45, 0.6], 0.09], [[3.2, 0.7, 3.9], [3.25, 0.7, 3.5], 0.03]],
      (s, i) => (i > 1 ? S.night : s === 0 ? (i ? S.sand : S.bone) : s === 1 ? S.rust : S.bone));
    // tall fins, its mark
    k.bar([0.55, 0.5, -1.2], [1.05, 2.3, -2.7], 0.16, 0.05, S.rust);
    k.bar([0.6, 0.45, -1.9], [1.05, 2.1, -2.9], 0.12, 0.05, S.rust2);
    k.lamps([[3.05, 0.62, 1.9], [1.05, 2.35, -2.75]], 0.17, S.glow);
    k.engine(0.75, 0.02, -2.8, 0.36, S.night, S.glow, S.hot);
  });
  k.lamps([[0, 0.6, 1.4]], 0.2, S.glow);
  k.engine(0, 0.08, -3.0, 0.44, S.night, S.glow, S.hot);
  return k.finish('pack_leader', 1.0);
}

/** Slow ore carrier that throws its slag with a mortar. */
export function buildHauler(): THREE.Group {
  const k = new Kit();
  k.body([slice(4.2, 0.9, 0.5, -0.55), slice(3.2, 1.25, 0.8, -0.8), slice(1.8, 1.2, 0.7, -0.75), slice(-3.4, 1.0, 0.55, -0.65)], [S.sand, S.iron, S.night, S.night], { '0': S.rust });
  // containers along the spine
  [[1.0, S.rust, S.rust2], [-0.55, S.bone, S.sand], [-2.1, S.iron, S.night]].forEach(([z, light, dark], n) => {
    k.block(1.45, z + 0.65, z - 0.65, 0.78, 0.95, -0.6, [light, dark, S.night, S.night], 0.16);
    k.block(-1.45, z + 0.65 - (n === 1 ? 0.12 : 0), z - 0.65, 0.78, n === 2 ? 0.7 : 0.95, -0.6, [n === 0 ? S.iron : light, dark, S.night, S.night], 0.16);
  });
  // mortar
  k.disc([0, 0.62, 1.6], oval(0.95, 0.95, 8), [[0.5, 0.72], [0, 1]], (_, i) => (i % 2 ? S.iron : S.night));
  k.bar([0, 1.05, 1.5], [0, 1.45, 4.3], 0.5, 0.42, S.iron, 8);
  k.bar([0, 1.4, 3.9], [0, 1.52, 4.7], 0.56, 0.6, S.rust, 8);
  k.bar([0, 1.5, 4.6], [0, 1.54, 4.76], 0.42, 0.42, S.glow, 8, k.glow);
  k.both(() => {
    k.engine(0.75, 0, -3.5, 0.55, S.night, S.glow, S.hot);
    k.lamps([[1.0, 0.72, 2.6]], 0.17, S.glow);
    k.bar([0.95, 0.2, 3.2], [2.0, 0.1, 2.5], 0.16, 0.12, S.iron);
  });
  return k.finish('slag_hauler', 1.0);
}

/** Repair drone: a ring of tools around a lit core. */
export function buildMender(): THREE.Group {
  const k = new Kit();
  k.ball([0, 0, 0], 0.72, (r, i) => ((r + i) % 2 ? M.shell : M.shell2));
  const n = 12;
  k.band(n, (i) => {
    const a = (i / n) * TAU;
    const at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r];
    return [at(1.72, 0), at(1.5, 0.2), at(1.28, 0), at(1.5, -0.2)];
  }, (i, s) => (s > 1 ? M.dark : i % 3 === 0 ? M.gold : s ? M.shell2 : M.shell));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 3;
    const to = (r: number, y = 0): V => [Math.sin(a) * r, y, Math.cos(a) * r];
    k.bar(to(0.6), to(1.35), 0.12, 0.1, M.dark);
    k.bar(to(1.6), to(2.35, -0.1), 0.13, 0.05, M.gold);
    k.bar(to(2.35, -0.1), to(2.5, -0.1), 0.11, 0.11, M.glow, 4, k.glow);
  }
  // a plus sign on top
  const plus = (w: number, l: number): V[] => [[-w, 0.8, l], [w, 0.8, l], [w, 0.8, -l], [-w, 0.8, -l]];
  k.face(plus(0.13, 0.42), M.glow, [0, 0, 0], k.glow);
  k.face(plus(0.42, 0.13), M.glow, [0, 0, 0], k.glow);
  return sway(k.finish('mender_drone', 1.05), 'mender', `
    float c = cos(t * 0.9), s = sin(t * 0.9);
    transformed.xz = mat2(c, -s, s, c) * transformed.xz;`);
}

/** Drifting bell that stores heat and lets it out in a flare. */
export function buildJelly(): THREE.Group {
  const k = new Kit();
  const n = 10;
  // The bell opens towards the tail
  const ring = (z: number, r: number) => ngon(z, r, n);
  k.loft([ring(2.1, 0.5), ring(1.7, 1.3), ring(0.8, 2.0), ring(-0.4, 2.3), ring(-0.75, 2.05)],
    (s, i) => (i === -2 ? J.dark : i === -1 ? J.pale : s === 0 ? J.pale : (i + s) % 2 ? J.bell : J.bell2));
  k.loft([ring(-0.42, 2.36), ring(-0.62, 2.42), ring(-0.8, 2.3)], (_, i) => (i % 2 ? J.rim : J.hot), k.glow);
  k.ball([0, 0, -0.7], 0.85, (r, i) => ((r + i) % 2 ? J.hot : J.glow), k.glow);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    const at = (r: number, z: number): V => [Math.cos(a) * r, Math.sin(a) * r, z];
    k.tube([[at(1.45, -0.6), 0.36], [at(1.25, -2.2), 0.3], [at(1.5, -3.9), 0.2], [at(1.0, -5.6 - (i % 2)), 0.02]], 4, (s) => (s % 2 ? J.pale : J.bell));
    k.lamps([[Math.cos(a) * 1.55, Math.abs(Math.sin(a) * 1.55) + 0.55, 0.7]], 0.16, J.hot);
  }
  return sway(k.finish('ember_bell', 1.02), 'jelly', `
    float pump = sin(t * 2.2);
    float bell = smoothstep(2.2, -0.8, transformed.z);
    transformed.xy *= 1.0 + 0.11 * pump * bell;
    transformed.z += pump * 0.18;
    float arm = max(-transformed.z - 0.9, 0.0);
    transformed.x += sin(t * 2.2 - arm * 0.9 + transformed.y) * arm * 0.16;
    transformed.y += cos(t * 1.8 - arm * 0.8 + transformed.x) * arm * 0.12;`);
}

// ---------------------------------------------------------------- Scenery

const H = { pearl: 0xf4f1e6, shell: 0xc6d6dc, mist: 0x8ba6b1, teal: 0x17a49f, deep: 0x0f5d70, night: 0x142f3e, gold: 0xf2b83c, glow: 0x7df3ff, warm: 0xffe9ae };

/** Haven Outpost, the only safe place. Its deck lies below the flight plane. */
export function buildOutpost(): THREE.Group {
  const k = new Kit();
  const n = 24;
  k.disc([0, -8, 0], oval(13, 13, 12), [[4.5, 0.25], [3.4, 0.55], [0.5, 1], [-3, 0.8], [-9, 0.25]],
    (l, i) => (l === -1 ? H.gold : l < 0 ? H.night : l === 0 ? (i % 2 ? H.teal : H.deep) : l === 1 ? (i % 2 ? H.pearl : H.shell) : l === 2 ? H.mist : H.night));
  const cut = (r: number, w: number, h: number, y: number) => (i: number): V[] => {
    const a = (i / n) * TAU;
    const at = (o: number, up: number): V => [Math.sin(a) * (r + o), y + up, Math.cos(a) * (r + o)];
    return [at(w, 0), at(w * 0.5, h), at(-w * 0.5, h), at(-w, 0), at(0, -h * 1.2)];
  };
  k.band(n, cut(31, 2.6, 1.3, -9), (i, s) => (s === 1 ? (i % 6 === 0 ? H.gold : i % 2 ? H.pearl : H.shell) : s < 3 ? H.mist : H.night));
  k.band(n, cut(31, 0.5, 0.35, -7.5), () => H.glow, k.glow);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r];
    k.bar(at(11, -8.4), at(29, -9), 0.9, 0.7, i % 2 ? H.shell : H.mist, 6);
    k.bar(at(33, -9), at(46, -9.4), 0.7, 0.4, H.mist, 5);
    // docking arms end in lit pads
    k.disc(at(48, -9.6), oval(3.4, 3.4, 8), [[0.5, 0.8], [0, 1], [-0.7, 0.6]], (l, s) => (l === -1 ? H.deep : l < 0 ? H.night : s % 2 ? H.shell : H.mist));
    const [x, y, z] = at(48, -9.0);
    k.lamps([[x + 2, y, z], [x - 2, y, z], [x, y, z + 2], [x, y, z - 2]], 0.35, H.warm);
    k.lamps([at(20, -7.9), at(24, -7.9)], 0.4, H.glow);
  }
  // mast
  k.bar([0, -4, 0], [0, 5, 0], 0.9, 0.3, H.shell, 6);
  k.shard([0, 4.6, 0], [0, 9.4, 0], 0.9, [H.glow, 0xffffff, H.teal], 0.35, 0.6, 6, k.glow);
  return k.finish('haven_outpost', 1);
}

/** Broken hulls of the Breaker Yard. `kind` picks one of three. */
export function buildWreck(kind: number): THREE.Group {
  const k = new Kit();
  const [plate, plate2, rib, dark] = [0x8b7b63, 0x6a5b49, 0x4a4842, 0x26282b];
  if (kind === 0) {
    // ribs of a long hull, plating left on one flank
    k.bar([0, -2.4, -13], [0, -2.4, 13], 0.8, 0.6, rib, 6);
    for (let i = 0; i < 9; i++) {
      const z = -11 + i * 2.75;
      const r = 4.6 - Math.abs(i - 4) * 0.45;
      k.tube([[[0, -2.4, z], 0.34], [[r * 0.8, -1.4, z], 0.32], [[r, 1.2, z], 0.26], [[r * 0.72, 3.4, z], 0.12]], 4, () => rib);
      if (i % 3 !== 1) k.tube([[[0, -2.4, z], 0.34], [[-r * 0.8, -1.4, z], 0.32], [[-r, 0.9, z], 0.16]], 4, () => rib);
      if (i < 8 && i !== 3) k.plate([[r, 1.2, z + 0.2], [r, 1.2, z + 2.5], [r * 0.8, -1.4, z + 2.5], [r * 0.8, -1.4, z + 0.2]], 0.16, i % 2 ? plate : plate2, plate2, dark);
    }
    k.lamps([[0, -1.5, 4]], 0.3, 0xff8a3c);
  } else if (kind === 1) {
    // a stern torn off, engines cold
    k.body([slice(6, 2.6, 1.8, -1.8), slice(3.4, 3.4, 2.4, -2.2), slice(-3.5, 3.8, 2.6, -2.4), slice(-5, 3, 1.9, -1.8)], [plate, plate2, rib, dark], { '0': dark });
    k.both(() => {
      k.loft([ngon(-4.6, 1.2, 8, 1.8), ngon(-7, 1.5, 8, 1.8)], (_, i) => (i === -2 ? dark : i % 2 ? rib : plate2));
      k.plate([[3.4, 0.6, 2], [7.6, 1.6, -1.5], [7.2, 1.6, -4], [3.4, 0.6, -3]], 0.3, plate, plate2, dark);
    });
    k.bar([-1, 1.8, 5], [-3, 3.6, 9], 0.16, 0.1, rib);
    k.bar([1, -0.5, 5.4], [2.4, -0.9, 9.6], 0.2, 0.08, rib);
  } else {
    // salvage crane on a floating platform
    k.disc([0, -2, 0], oval(5.5, 5.5, 8), [[0.8, 0.8], [0, 1], [-1.6, 0.6]], (l, s) => (l < 0 ? rib : s % 2 ? plate2 : rib));
    k.truss(0, 3, -9, 10, 0.6, 0.6, 9, 0xc98a2b, 0x7c5520);
    k.bar([0, -1.4, 0], [0, 2.6, 0], 0.8, 0.6, rib, 6);
    k.block(0, -7, -9.6, 1.4, 1.2, 0.2, [rib, dark, dark, dark]);
    k.bar([0, 2.4, 9], [0, -3.5, 9], 0.07, 0.07, dark);
    k.plate([[-1.6, -3.5, 8], [1.8, -3.7, 8.4], [1.4, -4, 10.6], [-1.2, -3.8, 10]], 0.4, plate, plate2, dark);
    k.lamps([[0, 3.8, 9.6], [2.6, -1.1, 0], [-2.6, -1.1, 0]], 0.32, 0xffb13c);
  }
  return k.finish(`wreck_${kind}`, 1);
}

/** Foundry tower of the Slag Works. */
export function buildFoundry(): THREE.Group {
  const k = new Kit();
  const [steel, steel2, dark, hot, hot2] = [0x5a5560, 0x443f4b, 0x23202a, 0xff6a2a, 0xffc060];
  k.disc([0, -10, 0], oval(11, 11, 8), [[2.4, 0.6], [1.2, 0.95], [0, 1], [-4, 0.5]], (l, s) => (l === -1 ? steel2 : l < 0 ? dark : s % 2 ? steel : steel2));
  for (const [x, z, r, top] of [[3.5, 2, 2, -1], [-3.4, 3, 1.5, -3.5], [0.5, -4.2, 2.3, -2]] as const) {
    k.loft([ngonY(-8.5, r, x, z), ngonY(top - 1, r * 0.72, x, z), ngonY(top, r * 0.86, x, z)], (s, i) => (i === -2 ? dark : i % 2 ? steel : steel2));
    k.loft([ngonY(top + 0.05, r * 0.62, x, z), ngonY(top + 0.25, r * 0.5, x, z)], (_, i) => (i % 2 ? hot : hot2), k.glow);
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    k.lamps([[Math.sin(a) * 8, -8.0, Math.cos(a) * 8]], 0.55, i % 2 ? hot : hot2);
  }
  k.bar([3.5, -3, 2], [0.5, -4, -4.2], 0.4, 0.4, dark, 5);
  k.bar([-3.4, -5, 3], [3.5, -4.5, 2], 0.4, 0.4, dark, 5);
  return k.finish('foundry', 1);
}
const ngonY = (y: number, r: number, x: number, z: number): V[] =>
  Array.from({ length: 8 }, (_, i) => [x + Math.cos((i / 8) * TAU) * r, y, z + Math.sin((i / 8) * TAU) * r] as V);

/** One low-poly rock of about radius 1. `seed` changes its shape. */
export function rockGeometry(seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1); // has no shared vertices: one normal per face
  const position = geometry.attributes.position;
  const at = new THREE.Vector3();
  const tones = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i);
    const lump = Math.sin(at.x * 4.7 + seed * 7) * Math.cos(at.y * 4.1 + seed * 3) + Math.sin(at.z * 5.3 + at.x * 2 + seed * 5) * 0.8;
    // Cool recesses and pale mineral ridges, painted once on the existing vertices.
    const ridge = THREE.MathUtils.smoothstep(lump, -0.95, 1.2);
    tones[i * 3] = 0.48 + 0.94 * ridge;
    tones[i * 3 + 1] = 0.53 + 0.86 * ridge;
    tones[i * 3 + 2] = 0.65 + 0.66 * ridge;
    at.multiplyScalar(0.94 + lump * 0.26);
    position.setXYZ(i, at.x * (1 + 0.12 * Math.sin(seed)), at.y * 0.82, at.z);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Cluster of crystals growing upwards, height about 1. White, so that copies can be tinted. */
export function crystalGeometry(): THREE.BufferGeometry {
  const k = new Kit();
  const colours = [0xffffff, 0xb8b8b8, 0xe0e0e0, 0x8c8c8c];
  k.shard([0, -0.3, 0], [0.05, 1, 0.03], 0.16, colours, 0.4, 0.72, 5);
  k.shard([0.05, -0.25, 0], [0.5, 0.62, 0.18], 0.11, colours, 0.4, 0.72, 5);
  k.shard([-0.05, -0.25, 0], [-0.42, 0.7, -0.2], 0.12, colours, 0.4, 0.72, 5);
  k.shard([0, -0.25, 0.05], [-0.12, 0.45, 0.5], 0.09, colours, 0.4, 0.72, 5);
  return (k.finish('crystals').children[0] as THREE.Mesh).geometry;
}
