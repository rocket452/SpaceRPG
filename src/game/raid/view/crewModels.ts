/** Models of the three ships that a raid crew flies. Shape rules are in lowPolyKit.ts. */
import * as THREE from 'three';
import { A } from '../../auroraFleet';
import { halves, Kit, slice, type V } from '../../lowPolyKit';

export const TAU = Math.PI * 2;
export const at = (angle: number, radius: number, y = 0): V => [Math.sin(angle) * radius, y, Math.cos(angle) * radius];

/** Curved armour plate around the middle, `half` wide to either side of `middle`. It leans outwards and has a raised rim. */
export function shell(k: Kit, middle: number, half: number, radius: number, low: number, high: number, thick: number, paint: (segment: number, side: number) => number, steps = 6) {
  const cut = (i: number): V[] => {
    const angle = middle + ((i / steps) * 2 - 1) * half;
    const end = Math.abs((i / steps) * 2 - 1) ** 3;
    const [y0, y1] = [low * (1 - 0.45 * end), high * (1 - 0.45 * end)];
    const bulge = radius * (1 - 0.05 * end);
    return [at(angle, bulge - thick, y0 * 0.8), at(angle, bulge, y0), at(angle, bulge + thick * 0.75, (y0 + y1) / 2), at(angle, bulge, y1), at(angle, bulge - thick, y1 * 0.8)];
  };
  k.loft(Array.from({ length: steps + 1 }, (_, i) => cut(i)), paint);
}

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

export const CREW_MODELS = { raid_bulwark: buildBulwark, raid_vesper: buildVesper, raid_javelin: buildJavelin };
