/** The Sunring fleet: ring ships in ivory, copper and gold. The others of it are still concepts, see concepts/low-poly-ships. */
import { Kit, ngon, slice, type V } from './lowPolyKit.ts';

const TAU = Math.PI * 2;
export const S = { ivory: 0xfff3dc, sand: 0xf2cf9d, copper: 0xf0803f, terra: 0xbf5327, umber: 0x6e3420, gold: 0xffcf4d, honey: 0xd2932a, glow: 0x55f5e2, sun: 0xfff2a0 };

/** Strike ship: a slim dart between two upright engine arcs that burst with sun rays. Three barrels under the nose, a torpedo tube under the tail. */
export function buildCorona() {
  const k = new Kit();
  k.body([slice(4.4, 0.04, 0.02, -0.06), slice(2.5, 0.42, 0.32, -0.26), slice(0.4, 0.62, 0.46, -0.36), slice(-1.8, 0.5, 0.36, -0.3), slice(-2.8, 0.26, 0.2, -0.16)], [S.ivory, S.sand, S.copper, S.umber], { '0:0': S.copper, '0:1': S.terra, '0:5': S.terra, '2:0': S.copper });
  // two upright engine arcs, open at top and bottom, with sun rays
  const n = 16, z = -1.3, ring = (i: number, r: number, zz: number): V => { const a = ((i + 0.5) / n) * TAU; return [Math.cos(a) * r, Math.sin(a) * r + 0.05, zz]; };
  const arc = (i: number): V[] => { const w = Math.abs(Math.cos(((i + 0.5) / n) * TAU)); return [ring(i, 2.0, z + 0.1 + w * 0.5), ring(i, 2.0 + w * 0.22, z), ring(i, 2.0, z - 0.25 - w * 0.4), ring(i, 1.68, z - 0.2 - w * 0.3), ring(i, 1.68, z + 0.05 + w * 0.4)]; };
  const lit = (i: number): V[] => { const w = Math.abs(Math.cos(((i + 0.5) / n) * TAU)), q = z - 0.24 - w * 0.36; return [ring(i, 1.94, q), ring(i, 1.94, q - 0.1), ring(i, 1.78, q - 0.1), ring(i, 1.78, q)]; };
  for (const i of [-3, -2, -1, 0, 1, 5, 6, 7, 8, 9]) {
    k.loft([arc(i), arc(i + 1)], (_, s) => (s < 2 ? (i % 2 ? S.gold : S.copper) : s === 2 ? (i % 2 ? S.honey : S.terra) : S.terra));
    k.loft([lit(i), lit(i + 1)], () => S.glow, k.glow);
  }
  for (const i of [-1, 0, 1, 7, 8, 9]) { const a = (i / 16) * TAU, d = (r: number, zz: number): V => [Math.cos(a) * r, Math.sin(a) * r + 0.05, zz]; k.bar(d(2.1, z - 0.05), d(2.85, z - 0.6), 0.19, 0.01, S.gold); }
  k.both(() => {
    k.wing([[[0.5, 0.05, 0.4], [0.45, 0.05, -1.8], 0.13], [[1.75, 0.05, -1.0], [1.75, 0.05, -1.7], 0.08]], (_, i) => (i % 3 ? S.sand : S.ivory));
    k.plate([[0.7, 0.02, 1.3], [1.5, -0.02, 0.4], [1.5, -0.02, 0.0], [0.55, 0.02, 0.3]], 0.06, S.copper, S.terra);
  });
  k.plate([[0, 0.35, -0.8], [0, 1.1, -2.0], [0, 1.1, -2.5], [0, 0.25, -2.2]], 0.08, S.ivory, S.sand);
  k.engine(0, 0.02, -2.9, 0.26, S.umber, S.glow);
  for (const x of [-0.2, 0, 0.2]) {
    const y = x ? -0.3 : -0.42;
    k.bar([x, y, 1.7], [x, y, 3.7], 0.12, 0.08, x ? S.honey : S.gold, 6);
    k.bar([x, y, 3.7], [x, y, 3.82], 0.075, 0.05, 0x3fb4ff, 6, k.glow);
  }
  k.bar([0, -0.47, -1.1], [0, -0.47, -2.95], 0.24, 0.3, S.umber, 8);
  k.bar([0, -0.47, -2.55], [0, -0.47, -2.8], 0.35, 0.35, S.gold, 8);
  k.ball([0, -0.47, -2.95], 0.2, (r, i) => ((r + i) % 2 ? 0xe6ffee : 0x5be58c), k.glow);
  return k.finish('corona', 0.95);
}
