/** The Skipjack: a white and blue strike ship, once a concept of the starship set in concepts/low-poly-ships. The Pivot flies it. */
import { Kit, ngon } from './lowPolyKit.ts';

const GOLD = 0xffb52e, FIRE = 0x4cc9ff;

/** Strike ship: a teardrop split down the middle. A torpedo tube and one big engine sit in the gap, a beam weapon on the front and on the back of each half. */
export function buildSkipjack() {
  const k = new Kit();
  const [white, ice, steel, dark, sky, deep] = [0xf6f9fc, 0xcfdcea, 0x8fa3ba, 0x2c3a4e, 0x3fa0ee, 0x1d5fae];
  k.both(() => {
    // half a teardrop on each side of the engine
    k.disc([1.15, 0, 0.3], [[-0.55, 3.2], [-0.2, 2.9], [0.5, 1.5], [0.85, -0.3], [0.6, -1.7], [-0.1, -2.4], [-0.55, -2.1]], [[0.46, 0.4], [0.32, 0.66], [0, 1], [-0.24, 0.72], [-0.36, 0.35]],
      (l, i) => [white, i % 2 ? sky : deep, i % 2 ? white : ice, steel, dark][l + 1] ?? dark);
    k.bar([0.72, 0, 1.0], [0.3, 0, 0.8], 0.17, 0.17, steel);
    k.bar([0.72, 0, -0.9], [0.3, 0, -1.1], 0.17, 0.17, steel);
    // drooped winglets with an antenna at each tip
    k.wing([[[1.8, -0.05, 0.4], [1.7, -0.05, -1.3], 0.13], [[2.6, -0.6, -0.9], [2.5, -0.6, -1.9], 0.06]], (_, i) => (i % 3 ? deep : sky));
    k.bar([2.6, -0.62, -1.7], [2.6, -0.62, 0.7], 0.12, 0.06, dark, 6);
    // the two beam weapons, in the colours of their keys
    for (const [from, to, glow] of [[2.35, 1.2, 0x3fb4ff], [-0.55, -1.5, 0x5be58c]]) {
      const x = (z: number) => (z > 0 ? 1.58 - z * 0.22 : 1.52 + z * 0.12);
      k.bar([x(from), 0.36, from], [x(to), 0.36, to], 0.19, 0.19, dark, 6);
      k.bar([x(from), 0.5, from - 0.1], [x(to), 0.5, to + 0.1], 0.1, 0.1, glow, 6, k.glow);
    }
  });
  // one big engine burning in the gap
  k.loft([ngon(1.9, 0.26, 8), ngon(1.5, 0.42, 8), ngon(-1.6, 0.46, 8), ngon(-2.4, 0.56, 8)], (s, i) => (s === 2 ? (i % 2 ? GOLD : 0xd48a12) : i % 2 ? ice : steel));
  k.engine(0, 0, -2.75, 0.52, dark, FIRE, 0xffffff, 8);
  // the torpedo tube in front of it
  k.bar([0, 0, 1.6], [0, 0, 3.0], 0.31, 0.22, dark, 8);
  k.bar([0, 0, 2.6], [0, 0, 2.85], 0.31, 0.31, GOLD, 8);
  k.ball([0, 0, 3.02], 0.19, (r, i) => ((r + i) % 2 ? 0xffe3f4 : 0xff86d0), k.glow);
  return k.finish('skipjack', 0.95);
}
