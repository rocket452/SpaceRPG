/** The Skipjack: a white and blue strike ship, once a concept of the starship set in concepts/low-poly-ships. The Pivot flies it. */
import { Kit, ngon } from './lowPolyKit.ts';

const GOLD = 0xffb52e, FIRE = 0x4cc9ff;

/** Strike ship: a teardrop split down the middle with one big engine in the gap, a missile launcher on each half and one heavy missile above the middle (`heavy`). */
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
    // a launcher on each half with two tubes, in the colour of the swarm
    k.block(1.32, 1.05, -0.95, 0.44, 0.92, 0.3, [white, ice, steel, dark], 0.18);
    k.bar([1.32, 0.94, 0.7], [1.32, 0.94, -0.7], 0.07, 0.07, 0x3fb4ff, 4, k.glow);
    for (const x of [1.1, 1.54]) {
      k.bar([x, 0.6, 0.9], [x, 0.6, 1.32], 0.19, 0.19, dark, 8);
      k.loft([ngon(1.52, 0.02, 8, x, 0.6), ngon(1.33, 0.14, 8, x, 0.6)], () => 0x3fb4ff, k.glow);
    }
  });
  // one big engine burning in the gap
  k.loft([ngon(1.9, 0.26, 8), ngon(1.5, 0.42, 8), ngon(-1.6, 0.46, 8), ngon(-2.4, 0.56, 8)], (s, i) => (s === 2 ? (i % 2 ? GOLD : 0xd48a12) : i % 2 ? ice : steel));
  k.engine(0, 0, -2.75, 0.52, dark, FIRE, 0xffffff, 8);
  // a blunt nose in front of it, and what the turrets stand on
  k.loft([ngon(3.0, 0.12, 8), ngon(2.7, 0.3, 8), ngon(1.8, 0.42, 8)], (s, i) => (s === 0 ? GOLD : i % 2 ? steel : dark));
  // the rail that the heavy missile lies on
  k.bar([0, 0.35, 0.9], [0, 0.66, 0.9], 0.3, 0.16, dark, 6);
  k.bar([0, 0.35, -1.3], [0, 0.66, -1.3], 0.34, 0.18, dark, 6);
  k.bar([0, 0.66, 1.3], [0, 0.66, -1.8], 0.11, 0.11, steel, 4);
  const ship = k.finish('skipjack', 0.95);

  // a part of its own, because it is gone until the next one is loaded
  const m = new Kit();
  m.loft([ngon(2.3, 0.02, 8, 0, 1.0), ngon(1.8, 0.21, 8, 0, 1.0), ngon(1.25, 0.31, 8, 0, 1.0)], () => 0x5be58c, m.glow);
  m.loft([ngon(1.25, 0.32, 8, 0, 1.0), ngon(0.85, 0.32, 8, 0, 1.0), ngon(-1.5, 0.32, 8, 0, 1.0), ngon(-1.9, 0.2, 8, 0, 1.0)], (s, i) => (s === 0 ? dark : i % 2 ? white : ice));
  for (const way of [0.8, 2.35, 3.93, 5.5]) {
    const [x, y] = [Math.cos(way), Math.sin(way)];
    m.plate([[x * 0.28, 1 + y * 0.28, -0.9], [x * 0.78, 1 + y * 0.78, -1.75], [x * 0.78, 1 + y * 0.78, -2.05], [x * 0.24, 1 + y * 0.24, -1.8]], 0.04, sky, deep);
  }
  ship.add(m.finish('heavy', 0.95));
  return ship;
}
