import { Kit, ngon, oval, slice, type V } from './lowPolyKit';

const steel = 0x647291, edge = 0x97a9c1, armour = 0x384361, shadow = 0x1a2038, joint = 0x0c1326;
const bronze = 0xec9955, red = 0xff374c, ember = 0xff8561, jade = 0x47e8ad;
const plates = [steel, armour, shadow, joint];

/** Omega Leviathan. The gun, dorsal reactor and side conduits share one batch of unlit faces. */
export function buildLeviathan() {
  const k = new Kit();
  k.body([slice(11, 3.7, 2, -1.6), slice(6, 6.3, 3.1, -2.6), slice(-4, 7.4, 3.6, -3.4),
    slice(-10, 5.5, 2.8, -2.4), slice(-13, 4.3, 1.6, -1.5)], plates);
  // Stepped dorsal spine with a sloping, split stern.
  k.body([slice(0, 3.3, 3.6, 1.3), slice(-4, 4.2, 5.8, 1.2), slice(-8, 3.6, 5.3, 1),
    slice(-12, 2.5, 2.2, 0)], [armour, steel, shadow, joint]);
  for (let i = 0; i < 4; i++) {
    const z = -4.5 - i * 1.1;
    k.block(0, z, z - 0.72, 1.6, 6.1 - i * 0.14, 5.1 - i * 0.14, [steel, shadow, joint, joint], 0.1);
  }
  k.both(() => {
    // The forks leave the beam clear at (0, 0.8, 15).
    k.body([slice(15, 0.4, 0.65, -0.7, 0.5, 0.5, 0, 4.6), slice(10, 1.6, 2.6, -1.6, 0.5, 0.5, 0, 5.1),
      slice(4, 2.2, 3.8, -2.4, 0.5, 0.5, 0, 5.8), slice(-6, 1.5, 2.4, -1.8, 0.5, 0.5, 0, 5.8)], plates);
    k.bar([4.9, 2.6, 10], [5.6, 3.8, 4], 0.1, 0.25, red, 4, k.glow);
    k.bar([4.8, 0.64, 14.7], [5.3, 2.6, 10], 0.12, 0.2, bronze);

    // Emerald buses run between rows of overlapping armour scales.
    k.body([slice(9, 1.1, 0.8, -1, 0.6, 0.6, 0, 9), slice(3, 3.8, 2.4, -2.5, 0.6, 0.6, 0, 10),
      slice(-8, 3.5, 2.1, -1.8, 0.6, 0.6, 0, 9), slice(-11.8, 2.2, 1.2, -1, 0.6, 0.6, 0, 8.5)], [shadow, armour, shadow, joint]);
    k.bar([9.2, 1.5, 7], [8.7, 2.8, 2], 0.12, 0.32, jade, 5, k.glow);
    k.bar([8.7, 2.8, 2], [8.2, 2.4, -8], 0.32, 0.19, jade, 5, k.glow);
    for (let i = 0; i < 4; i++) {
      const z = 4 - i * 3.3, x = 10.6 - i * 0.22;
      k.plate([[x - 1.2, 2.7, z], [x + 2.8, 1.6, z - 1.7], [x + 3.3, 0, z - 4.8],
        [x - 1.3, 2.4, z - 2.8]], 0.88, i % 2 ? steel : edge, armour, shadow);
      k.bar([x - 1, 2.75, z], [x + 2.65, 1.68, z - 1.64], 0.12, 0.08, i === 0 ? bronze : steel);
    }
    k.plate([[5, 2.6, -2], [6.5, 2.8, -2], [7, 5.6, -10.6], [5.5, 1.3, -10]], 0.45, steel, armour);
    k.light([ngon(-11.81, 0.89, 6, 8.5), ngon(-12.1, 0.68, 6, 8.5)], jade);
  });
  // Concentric collars, narrowing to a hot aperture at the tip.
  k.loft([ngon(9, 2.6, 10, 0, 0.8), ngon(12, 2.3, 10, 0, 0.8), ngon(14.6, 1.86, 10, 0, 0.8)],
    (s, i) => i < 0 ? joint : s === 0 ? armour : i % 2 ? bronze : steel);
  k.light([ngon(14.61, 1.4, 10, 0, 0.8), ngon(14.92, 1.26, 10, 0, 0.8)], red);
  k.light([ngon(14.93, 0.72, 8, 0, 0.8), ngon(15, 0.6, 8, 0, 0.8)], 0xffe3be);

  k.disc([0, 3, 3.9], oval(3.7, 3.7, 12), [[1.1, 0.78], [0.6, 1], [-1.1, 1]],
    (s, i) => s === 0 ? (i % 3 ? steel : bronze) : shadow);
  k.crystal([0, 4.8, 3.9], 2.2, 2.75, 2.2, ember, red);
  k.band(16, i => {
    const a = i * Math.PI / 8;
    const at = (r: number, h: number): V => [Math.cos(a) * r, 4.3 + h, 3.9 + Math.sin(a) * r];
    return [at(2.66, 0), at(2.94, 0.3), at(3.22, 0), at(2.94, -0.25)];
  }, i => i % 4 ? jade : 0xd4fff4, k.glow);
  // Only the core, aperture and strips reach the bloom threshold.
  for (let i = 0; i < k.glow.col.length; i++) k.glow.col[i] *= 1.85;
  return k.finish('leviathan');
}

/** The generator points radially out of the hull. Leave the crystal visible between the three claws. */
export function buildGenerator() {
  const k = new Kit();
  k.loft([ngon(-1.35, 2.85, 6), ngon(-2.1, 3.1, 6), ngon(-3.2, 2.2, 6)], (s, i) => i < 0 ? shadow : s ? armour : steel);
  k.crystal([0, 0, 0.55], 1.6, 2.25, 2.1, 0xcefeff, 0x32cfff);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    const at = (r: number, z: number): V => [Math.sin(a) * r, -Math.cos(a) * r, z];
    k.bar(at(2.2, -1.8), at(2.8, 1.3), 0.62, 0.41, steel);
    k.bar(at(2.8, 1.3), at(2.2, 3.1), 0.5, 0.07, bronze);
  }
  return k.finish('generator');
}
