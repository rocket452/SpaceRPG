/** The Skipjack: a white and blue strike ship, once a concept of the starship set in concepts/low-poly-ships. The Pivot flies it. */
import { Kit, ngon } from './lowPolyKit.ts';

const GOLD = 0xffb52e, FIRE = 0x4cc9ff;

/** Strike ship: a teardrop split down the middle with one big engine in the gap, and two turrets above it that turn (`turret0`, `turret1`, one for each gun). */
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
    // armour along the top of each half
    k.bar([1.2, 0.38, 2.1], [1.45, 0.4, 0.2], 0.1, 0.16, steel, 4);
    k.bar([1.45, 0.4, 0.2], [1.36, 0.38, -1.5], 0.16, 0.1, steel, 4);
  });
  // one big engine burning in the gap
  k.loft([ngon(1.9, 0.26, 8), ngon(1.5, 0.42, 8), ngon(-1.6, 0.46, 8), ngon(-2.4, 0.56, 8)], (s, i) => (s === 2 ? (i % 2 ? GOLD : 0xd48a12) : i % 2 ? ice : steel));
  k.engine(0, 0, -2.75, 0.52, dark, FIRE, 0xffffff, 8);
  // a blunt nose in front of it, and what the turrets stand on
  k.loft([ngon(3.0, 0.12, 8), ngon(2.7, 0.3, 8), ngon(1.8, 0.42, 8)], (s, i) => (s === 0 ? GOLD : i % 2 ? steel : dark));
  k.bar([0, 0.1, 1.65], [0, 0.5, 1.65], 0.8, 0.66, dark, 8);
  k.bar([0, 0.1, -1.25], [0, 0.76, -1.25], 0.86, 0.7, dark, 8);
  const ship = k.finish('skipjack', 0.95);

  const turret = (name: string, y: number, z: number, build: (t: Kit) => void) => {
    const t = new Kit();
    build(t);
    const head = t.finish(name, 1.25);
    head.position.set(0, y * 0.95, z * 0.95);
    ship.add(head);
  };
  // the beam: one long barrel with light along it
  turret('turret0', 0.78, 1.65, (t) => {
    t.disc([0, 0, -0.05], [[0, 0.5], [0.4, 0.36], [0.52, -0.1], [0.34, -0.5], [-0.34, -0.5], [-0.52, -0.1], [-0.4, 0.36]], [[0.26, 0.55], [0.1, 1], [-0.2, 0.9]], (l, i) => (l === -1 ? white : i % 2 ? sky : deep));
    t.bar([0, 0.03, 0.2], [0, 0.03, 1.55], 0.17, 0.11, dark, 6);
    t.bar([0, 0.18, 0.35], [0, 0.14, 1.4], 0.06, 0.05, 0x3fb4ff, 4, t.glow);
    t.ball([0, 0.03, 1.6], 0.15, (r) => (r < 2 ? 0xffffff : 0x3fb4ff), t.glow);
  });
  // the cannon: two short, thick ones
  turret('turret1', 1.1, -1.25, (t) => {
    t.disc([0, 0, -0.1], [[0.24, 0.52], [0.6, 0.2], [0.6, -0.3], [0.34, -0.6], [-0.34, -0.6], [-0.6, -0.3], [-0.6, 0.2], [-0.24, 0.52]], [[0.3, 0.6], [0.12, 1], [-0.24, 0.88]], (l, i) => (l === -1 ? white : i % 2 ? ice : steel));
    t.both(() => {
      t.bar([0.27, 0.02, 0.2], [0.27, 0.02, 1.3], 0.19, 0.16, dark, 6);
      t.bar([0.27, 0.02, 1.05], [0.27, 0.02, 1.36], 0.22, 0.22, steel, 6);
      t.ball([0.27, 0.02, 1.4], 0.14, (r) => (r < 2 ? 0xe9fff0 : 0x5be58c), t.glow);
    });
    t.bar([0, 0.3, -0.45], [0, 0.3, 0.1], 0.1, 0.1, 0x5be58c, 4, t.glow);
  });
  return ship;
}
