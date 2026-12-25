/** Second set: classic science-fiction starships with saucers, engine pods on struts and big dishes. */
import { Kit, ngon, slice, type ShipConcept, type V } from './kit.ts';

const GOLD = 0xffb52e, BLUE = 0x4cc9ff;
const oval = (rx: number, rz: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * rz]; });
/** Closed outline from its starboard half, listed nose to tail. */
const halves = (half: [number, number][]): [number, number][] =>
  [...half, ...half.filter(([x]) => x > 0).reverse().map(([x, z]) => [-x, z] as [number, number])];

// ---------------------------------------------------------------- Strike ships

function skipjack() {
  const k = new Kit();
  const [white, ice, steel, dark, sky, deep] = [0xf6f9fc, 0xcfdcea, 0x8fa3ba, 0x2c3a4e, 0x3fa0ee, 0x1d5fae];
  k.both(() => {
    // half a teardrop on each side of the engine
    k.disc([1.15, 0, 0.3], [[-0.55, 3.2], [-0.2, 2.9], [0.5, 1.5], [0.85, -0.3], [0.6, -1.7], [-0.1, -2.4], [-0.55, -2.1]], [[0.46, 0.4], [0.32, 0.66], [0, 1], [-0.24, 0.72], [-0.36, 0.35]],
      (l, i) => [white, i % 2 ? sky : deep, i % 2 ? white : ice, steel, dark][l + 1] ?? dark);
    k.bar([0.72, 0, 1.0], [0.3, 0, 0.8], 0.17, 0.17, steel);
    k.bar([0.72, 0, -0.9], [0.3, 0, -1.1], 0.17, 0.17, steel);
    // drooped winglets with a gun at each tip
    k.wing([[[1.8, -0.05, 0.4], [1.7, -0.05, -1.3], 0.13], [[2.6, -0.6, -0.9], [2.5, -0.6, -1.9], 0.06]], (_, i) => (i % 3 ? deep : sky));
    k.bar([2.6, -0.62, -1.7], [2.6, -0.62, 0.7], 0.12, 0.06, dark, 6);
  });
  // one big engine burning in the gap
  k.loft([ngon(1.9, 0.26, 8), ngon(1.5, 0.42, 8), ngon(-1.6, 0.46, 8), ngon(-2.4, 0.56, 8)], (s, i) => (s === 2 ? (i % 2 ? GOLD : 0xd48a12) : i % 2 ? ice : steel));
  k.light([ngon(2.05, 0.08, 8), ngon(1.91, 0.2, 8)], BLUE);
  k.engine(0, 0, -2.75, 0.52, dark, BLUE, 0xffffff, 8);
  return k.finish('skipjack', 0.95);
}

function vesper() {
  const k = new Kit();
  const [cream, sand, navy, night, orange, burnt] = [0xfff0cf, 0xeacb92, 0x2f4d8c, 0x1a2a50, 0xff8a2b, 0xc95a10];
  // crescent moon hull: bulges forward, tips sweep back
  const n = 10, span = (128 * Math.PI) / 180;
  const cut = (i: number): V[] => {
    const a = -span + (2 * span * i) / n, w = 0.42 + 1.0 * Math.cos((a / span) * 1.45), h = 0.14 + 0.4 * Math.cos((a / span) * 1.45);
    const at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r - 0.5];
    return [at(2.75, 0), at(2.75 - w * 0.35, h), at(2.75 - w * 0.75, h), at(2.75 - w * 1.15, 0), at(2.75 - w * 0.7, -h * 0.7)];
  };
  for (let i = 0; i < n; i++) k.loft([cut(i), cut(i + 1)], (_, s) => [i % 3 === 1 ? orange : cream, i % 2 ? cream : sand, navy, night, night][s] ?? night);
  // reactor in the gap
  k.body([slice(1.3, 0.36, 0.3, -0.2), slice(0.5, 0.62, 0.55, -0.4), slice(-1.0, 0.55, 0.5, -0.36), slice(-2.2, 0.22, 0.2, -0.16)], [orange, orange, burnt, night]);
  k.engine(0, 0.02, -2.35, 0.24, night, BLUE);
  k.both(() => {
    k.nacelle(2.14, 0, -1.75, -4.2, 0.34, [cream, sand, night], orange, BLUE);
    k.plate([[2.2, 0.2, -2.3], [2.7, 1.05, -3.2], [2.7, 1.05, -3.7], [2.2, 0.2, -3.4]], 0.07, navy, night);
    k.bar([0.55, 0, 0.2], [1.9, 0, 0.6], 0.14, 0.12, navy);
  });
  return k.finish('vesper', 0.88);
}

function barb() {
  const k = new Kit();
  const [sand, copper, rust, maroon, black] = [0xffcf94, 0xf0703a, 0xb8402a, 0x74252a, 0x2b1a20];
  const GREEN = 0x86ff5c;
  // short armoured body in overlapping bands
  k.body([slice(1.9, 0.5, 0.22, -0.3), slice(1.1, 0.95, 0.55, -0.45), slice(0.2, 1.05, 0.68, -0.5)], [sand, copper, rust, maroon]);
  k.body([slice(0.35, 0.85, 0.5, -0.42), slice(0.1, 1.0, 0.72, -0.5), slice(-1.0, 0.95, 0.68, -0.46)], [copper, rust, maroon, black]);
  k.body([slice(-0.8, 0.75, 0.52, -0.38), slice(-1.05, 0.88, 0.7, -0.45), slice(-2.2, 0.55, 0.4, -0.3)], [sand, copper, rust, maroon]);
  // stinger curls up and over the back
  k.tube([[[0, 0.3, -1.6], 0.4], [[0, 0.95, -2.5], 0.36], [[0, 1.8, -2.6], 0.3], [[0, 2.35, -1.8], 0.25], [[0, 2.4, -0.8], 0.17]], 6, (s, i) => (s % 2 ? (i % 2 ? copper : rust) : i % 2 ? sand : copper), { side: [1, 0, 0] });
  k.bar([0, 2.4, -0.85], [0, 2.25, 0.1], 0.2, 0.12, black, 6);
  k.crystal([0, 2.22, 0.3], 0.16, 0.16, 0.5, 0xe4ffd6, GREEN);
  k.both(() => {
    // front claws curve in ahead of the body
    k.tube([[[0.75, 0, 0.6], 0.3], [[1.75, 0.05, 1.0], 0.36], [[2.15, 0.02, 2.0], 0.34], [[1.8, -0.02, 3.1], 0.22], [[1.05, -0.05, 3.9], 0.01]], 6, (s, i) => (s === 0 ? rust : s === 3 ? black : i % 2 ? copper : sand), { flat: 0.7 });
    k.light([slice(2.3, 0.05, 0.3, 0.2, 1, 1, 0.25, 2.1), slice(1.4, 0.05, 0.32, 0.2, 1, 1, 0.26, 2.02)], GREEN);
    k.wing([[[0.85, 0.05, -0.1], [0.75, 0.05, -1.7], 0.15], [[2.0, -0.25, -1.3], [1.9, -0.25, -2.3], 0.09], [[2.5, -0.6, -2.4], [2.4, -0.6, -2.9], 0.03]], (s, i) => (s ? (i % 3 ? maroon : rust) : i % 3 ? rust : copper));
    k.engine(0.55, 0.02, -2.4, 0.3, black, GREEN);
  });
  return k.finish('barb', 0.95);
}

// ---------------------------------------------------------------- Heavy ships

function paragon() {
  const k = new Kit();
  const [pearl, mist, slate, dark, navy, gold] = [0xf2f5f9, 0xc2cfde, 0x8496ad, 0x2b3749, 0x2d56a8, 0xffc53d];
  const WHITE = [pearl, mist, slate, dark], NAVY = [navy, 0x23448a, 0x1b3468, dark];
  // stepped shield wall across the bow
  k.block(0, 3.7, 2.3, 1.15, 1.05, -1.05, WHITE, 0.3);
  k.both(() => {
    k.block(1.75, 3.2, 1.7, 0.8, 0.92, -0.92, NAVY, 0.3);
    k.block(2.95, 2.5, 0.9, 0.62, 0.74, -0.74, WHITE, 0.3);
    k.block(3.75, 1.6, -0.1, 0.36, 0.52, -0.52, [gold, 0xc98a1c, 0x8a5f14, dark], 0.3);
  });
  // gold-rimmed main gun in the middle of the wall
  k.loft([ngon(4.3, 0.66, 8), ngon(3.6, 0.8, 8)], (_, i) => (i % 2 ? gold : 0xc98a1c));
  k.light([ngon(4.45, 0.18, 8), ngon(4.31, 0.5, 8)], BLUE);
  // spine
  k.body([slice(2.4, 0.7, 0.8, -0.7), slice(0.4, 0.8, 0.95, -0.8), slice(-2.8, 0.7, 0.85, -0.7), slice(-3.7, 0.4, 0.45, -0.4)], WHITE, { '1:0': navy });
  k.both(() => {
    // four engine pods packed in a square behind the wall
    for (const y of [0.72, -0.72]) {
      k.nacelle(1.65, y, 1.1, -4.4, 0.5, [pearl, mist, dark], GOLD, BLUE);
      for (const z of [0.1, -2.2]) k.bar([0.6, y * 0.6, z], [1.45, y, z], 0.24, 0.22, slate);
    }
    k.bar([3.1, 0, 0.9], [1.9, 0.5, -0.9], 0.2, 0.16, slate);
    k.bar([3.1, 0, 0.9], [1.9, -0.5, -0.9], 0.2, 0.16, slate);
    k.turret(1.75, 0.9, 2.3, 1.3, pearl, mist, dark);
  });
  k.turret(0, 0.92, -0.3, 1.6, gold, 0xc98a1c, dark);
  k.engine(0, 0, -4.0, 0.42, dark, 0xff7a4a);
  return k.finish('paragon');
}

function tandem() {
  const k = new Kit();
  const [white, pale, blue, royal, night, sun, amber] = [0xf4f7ff, 0xbdd0f2, 0x5b8df0, 0x2e55b5, 0x1b2a55, 0xffd23f, 0xd9950f];
  k.both(() => {
    // a saucer on each side
    k.disc([2.35, 0.1, 0.9], oval(2.1, 2.1, 10), [[0.62, 0.28], [0.46, 0.62], [0.05, 1], [-0.25, 0.75], [-0.42, 0.3]],
      (l, i) => [sun, i % 2 ? blue : royal, i % 2 ? white : pale, royal, night][l + 1] ?? night);
    // shoulder guns
    k.body([slice(2.9, 0.18, 0.2, -0.16, 0.7, 0.7, 0, 4.3), slice(1.8, 0.34, 0.36, -0.3, 0.7, 0.7, 0, 4.3), slice(-0.6, 0.34, 0.36, -0.3, 0.7, 0.7, 0, 4.3)], [sun, amber, amber, night]);
    k.nacelle(2.35, -0.15, -1.2, -4.1, 0.5, [white, pale, night], sun, BLUE);
  });
  // armoured spine between them
  k.body([slice(4.2, 0.22, 0.12, -0.3), slice(2.8, 0.8, 0.65, -0.6), slice(0.4, 1.05, 1.0, -0.8), slice(-2.4, 1.0, 1.0, -0.75), slice(-3.3, 0.8, 0.7, -0.6)], [white, blue, royal, night], { '0:0': sun, '0:1': amber, '0:5': amber });
  k.engine(0, 0.1, -3.65, 0.72, night, BLUE, 0xffffff, 8);
  k.both(() => k.turret(2.35, 0.7, 0.75, 1.5, sun, amber, night));
  k.turret(0, 0.98, 0.1, 1.7, white, pale, night);
  k.turret(0, 0.98, -1.4, 1.7, white, pale, night);
  return k.finish('tandem');
}

function gauntlet() {
  const k = new Kit();
  const [lilac, violet, plum, black, bronze, brown] = [0xcaa6ff, 0x8a5fdc, 0x55369c, 0x1f1636, 0xffb04a, 0xb06a22];
  const HOT = 0xff5a2e;
  // middle claw grows straight out of the body and hooks down
  k.body([slice(5.0, 0.06, -0.35, -0.6, 0.5, 0.5, -0.5), slice(3.7, 0.62, 0.35, -0.6, 0.45, 0.5, -0.1), slice(2.2, 1.15, 0.72, -0.65, 0.45), slice(1.2, 1.35, 0.85, -0.65, 0.45)], [lilac, violet, plum, black], { '0:0': bronze, '0:1': brown, '0:5': brown });
  k.body([slice(1.6, 0.9, 0.6, -0.5), slice(0.3, 1.55, 1.15, -0.75, 0.45), slice(-2.0, 1.5, 1.1, -0.7, 0.45), slice(-3.1, 1.0, 0.6, -0.5)], [lilac, violet, plum, black], { '1:0': violet });
  k.plate([[0, 1.05, 0.0], [0, 1.95, -1.6], [0, 1.8, -2.5], [0, 0.9, -2.2]], 0.16, bronze, brown);
  k.both(() => {
    // heavy arms reaching round to the side claws
    k.plate([[1.2, 0.35, 0.7], [3.7, 0.25, 1.1], [3.8, 0.1, -1.5], [1.2, 0.3, -2.3]], 0.42, violet, plum);
    k.body([slice(4.4, 0.08, -0.05, -0.2, 0.5, 0.5, -0.1, 3.5), slice(2.8, 0.5, 0.42, -0.36, 0.5, 0.5, 0, 4.0), slice(-1.0, 0.68, 0.55, -0.46, 0.5, 0.5, 0, 4.1), slice(-2.1, 0.3, 0.25, -0.2, 0.5, 0.5, 0, 4.0)],
      [lilac, violet, plum, black], { '0:0': bronze, '0:1': bronze, '0:5': brown });
    k.nacelle(2.5, 0.72, 0.3, -3.7, 0.46, [bronze, brown, black], HOT, HOT);
    k.engine(0.55, 0.05, -3.4, 0.42, black, HOT, 0xffe0a0);
  });
  return k.finish('gauntlet');
}

// ---------------------------------------------------------------- Support ships

function haven() {
  const k = new Kit();
  const [white, snow, grey, dark, teal, sea] = [0xffffff, 0xdbe7ea, 0x93a8ad, 0x26424a, 0x25b8b0, 0x147a7c];
  const MINT = 0x7dffc8;
  // honeycomb of six-sided cells: [x, z, kind], lopsided on purpose
  const cells: [number, number, 'lit' | 'teal' | 'plain'][] = [[0, 2.7, 'teal'], [-0.87, 1.2, 'lit'], [0.87, 1.2, 'plain'], [-1.74, -0.3, 'plain'], [0, -0.3, 'lit'], [1.74, -0.3, 'lit'], [-0.87, -1.8, 'teal'], [0.87, -1.8, 'plain'], [2.61, -1.8, 'teal']];
  for (const [x, z, kind] of cells) {
    const [a, b] = kind === 'teal' ? [teal, sea] : [white, snow];
    k.disc([x, 0, z], oval(0.98, 0.98, 6), [[0.34, 0.74], [0.24, 0.94], [-0.2, 0.94], [-0.42, 0.6]], (l, i) => (l < 0 ? (l === -1 ? a : dark) : [i % 2 ? a : b, i % 2 ? b : grey, grey, dark][l]));
    if (kind === 'lit') k.disc([x, 0.32, z], oval(0.62, 0.62, 6), [[0.42, 0.35], [0.26, 0.8], [0, 1]], (l, i) => (l < 0 ? 0xf2fff9 : (i + l) % 2 ? MINT : 0xb9ffe2), k.glow);
  }
  // struts and pods underneath
  k.nacelle(-1.75, -0.35, 0.3, -3.9, 0.36, [white, snow, dark], teal, MINT);
  k.nacelle(2.6, -0.35, -1.2, -4.2, 0.36, [white, snow, dark], teal, MINT);
  k.engine(-0.87, 0, -2.95, 0.3, dark, MINT);
  k.engine(0.87, 0, -2.95, 0.3, dark, MINT);
  // relay mast
  k.bar([0.87, 0.3, 1.2], [0.87, 1.5, 1.0], 0.1, 0.06, grey, 6);
  k.crystal([0.87, 1.7, 0.97], 0.16, 0.3, 0.16, 0xffffff, MINT);
  return k.finish('haven');
}

function envoy() {
  const k = new Kit();
  const [pearl, haze, violet, indigo, night, amber, ochre] = [0xf5f2ff, 0xcfc8ea, 0x7f6df2, 0x4a3bb0, 0x231d4d, 0xffbc3d, 0xc98312];
  const CYAN = 0x5ce9ff;
  // giant forward dish: outer shell, inner bowl, feed horn
  const n = 12, rim = ngon(2.7, 2.1, n, 0, 0.1), mid = ngon(2.05, 1.15, n, 0, 0.1), neck = ngon(1.2, 0.42, n, 0, 0.1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, front: V = [0, 0.1, 20], back: V = [0, 0.1, -20];
    k.face([rim[i], rim[j], mid[j], mid[i]], i % 3 === 0 ? violet : pearl, front);
    k.face([mid[i], mid[j], neck[j], neck[i]], i % 2 ? haze : pearl, front);
    k.face([rim[i], rim[j], [0, 0.1, 1.75]], i % 2 ? CYAN : 0xa8f5ff, back, k.glow);
    // glowing lip, so the dish reads from behind as well
    const lip = ngon(2.62, 2.26, n, 0, 0.1);
    k.face([rim[i], rim[j], lip[j], lip[i]], amber, [0, 0.1, 2.6], k.glow);
    k.face([rim[i], rim[j], lip[j], lip[i]], amber, [0, 0.1, 20], k.glow);
    k.face([rim[i], rim[j], lip[j], lip[i]], amber, [0, 0.1, -20], k.glow);
  }
  k.bar([0, 0.1, 1.8], [0, 0.1, 3.5], 0.12, 0.07, ochre, 6);
  k.crystal([0, 0.1, 3.7], 0.26, 0.26, 0.42, 0xffffff, CYAN);
  // boom and cargo pods
  k.loft([ngon(1.4, 0.44, 6, 0, 0.1), ngon(-2.6, 0.5, 6, 0, 0.1), ngon(-3.3, 0.3, 6, 0, 0.1)], (_, i) => (i === 1 ? pearl : i % 2 ? haze : indigo));
  k.both(() => {
    for (const z of [0.75, -0.65]) k.body([slice(z + 0.55, 0.36, 0.3, -0.4, 0.75, 0.75, -0.05, 0.98), slice(z - 0.55, 0.36, 0.3, -0.4, 0.75, 0.75, -0.05, 0.98)], z > 0 ? [amber, ochre, ochre, night] : [violet, indigo, indigo, night]);
    k.plate([[0.4, 0.15, -1.4], [2.2, 0.75, -1.7], [2.2, 0.75, -2.6], [0.4, 0.15, -2.6]], 0.1, haze, indigo);
    k.nacelle(2.3, 0.85, -0.7, -4.0, 0.38, [pearl, haze, night], amber, CYAN);
  });
  k.engine(0, 0.1, -3.45, 0.3, night, CYAN);
  return k.finish('envoy');
}

function serenade() {
  const k = new Kit();
  const [white, blush, rose, wine, plum] = [0xfff7f5, 0xf5cfd2, 0xf2587f, 0xb0305c, 0x3d1c3c];
  const AQUA = 0x5dfbe6;
  // slim hull
  k.body([slice(4.2, 0.05, 0.02, -0.08), slice(2.6, 0.5, 0.34, -0.28), slice(0.4, 0.72, 0.52, -0.42), slice(-2.0, 0.6, 0.44, -0.36), slice(-3.4, 0.26, 0.2, -0.16)], [white, blush, wine, plum], { '0:0': rose, '0:1': rose, '0:5': rose, '2:0': rose });
  // engine arch over the hull, one foot on each pod
  const n = 9, from = -0.12 * Math.PI, to = 1.12 * Math.PI;
  const cut = (i: number): V[] => {
    const a = from + ((to - from) * i) / n, c = Math.cos(a), s = Math.sin(a) * 0.88, y0 = 0.15, lift = Math.sin(a);
    const z = -0.7 - lift * 0.55; // leans back at the top
    return [[c * 2.15, y0 + s * 2.15, z + 0.5], [c * 2.55, y0 + s * 2.55, z + 0.3], [c * 2.55, y0 + s * 2.55, z - 0.5], [c * 2.15, y0 + s * 2.15, z - 0.6]];
  };
  for (let i = 0; i < n; i++) k.loft([cut(i), cut(i + 1)], (_, s) => [i % 2 ? rose : wine, i % 2 ? white : blush, wine, rose][s] ?? plum);
  for (let i = 2; i < n - 2; i++) {
    const strip = (j: number): V[] => { const q = cut(j), y = 0.15; return [1, 2].map(m => [q[m][0] * 1.02, y + (q[m][1] - y) * 1.02, q[m][2] + (m === 1 ? -0.28 : 0.28)] as V).concat([2, 1].map(m => [q[m][0] * 0.98, y + (q[m][1] - y) * 0.98, q[m][2] + (m === 1 ? -0.28 : 0.28)] as V)); };
    k.loft([strip(i), strip(i + 1)], () => AQUA, k.glow);
  }
  k.crystal([0, 1.55, -1.2], 0.36, 0.62, 0.36, 0xe8fffb, AQUA);
  k.both(() => {
    k.plate([[0.55, 0.0, 0.3], [2.2, -0.45, -0.2], [2.2, -0.45, -1.5], [0.55, 0.0, -1.6]], 0.12, white, blush);
    k.nacelle(2.32, -0.6, 1.1, -3.4, 0.38, [white, blush, plum], rose, AQUA);
    k.plate([[0.3, 0.3, -2.2], [1.0, 0.95, -3.3], [1.0, 0.95, -3.8], [0.25, 0.2, -3.2]], 0.07, rose, wine);
  });
  k.engine(0, 0.02, -3.55, 0.24, plum, AQUA);
  return k.finish('serenade');
}

export const STARSHIPS: ShipConcept[] = [
  { id: 'skipjack', name: 'Skipjack', series: 'starship', role: 'dps', modelType: 'interceptor', build: skipjack, colours: [0xf6f9fc, 0x3fa0ee, GOLD],
    pitch: 'A teardrop split down the middle, with one big engine burning in the gap.' },
  { id: 'vesper', name: 'Vesper', series: 'starship', role: 'dps', modelType: 'interceptor', build: vesper, colours: [0xfff0cf, 0xff8a2b, 0x2f4d8c],
    pitch: 'Crescent-moon hull with a reactor held in the gap and an engine pod on each tip.' },
  { id: 'barb', name: 'Barb', series: 'starship', role: 'dps', modelType: 'interceptor', build: barb, colours: [0xf0703a, 0x74252a, 0x86ff5c],
    pitch: 'Alien raider with two hooked front claws and a stinger curled over its back.' },
  { id: 'paragon', name: 'Paragon', series: 'starship', role: 'tank', modelType: 'dreadnought', build: paragon, colours: [0xf2f5f9, 0x2d56a8, GOLD],
    pitch: 'A stepped shield wall across the bow, a gold-rimmed main gun and four engine pods packed in a square.' },
  { id: 'tandem', name: 'Tandem', series: 'starship', role: 'tank', modelType: 'dreadnought', build: tandem, colours: [0x5b8df0, 0xf4f7ff, 0xffd23f],
    pitch: 'Two saucers side by side with an armoured spine between them. Very wide, very solid.' },
  { id: 'gauntlet', name: 'Gauntlet', series: 'starship', role: 'tank', modelType: 'dreadnought', build: gauntlet, colours: [0x8a5fdc, 0xffb04a, 0xff5a2e],
    pitch: 'Alien warship shaped like a three-clawed fist reaching forward.' },
  { id: 'haven', name: 'Haven', series: 'starship', role: 'support', modelType: 'support', build: haven, colours: [0xffffff, 0x25b8b0, 0x7dffc8],
    pitch: 'Hospital ship built like a honeycomb, with three glowing cells and a lopsided outline.' },
  { id: 'envoy', name: 'Envoy', series: 'starship', role: 'support', modelType: 'support', build: envoy, colours: [0xf5f2ff, 0x7f6df2, 0xffbc3d],
    pitch: 'Science tug that projects its repair beam from one enormous dish.' },
  { id: 'serenade', name: 'Serenade', series: 'starship', role: 'support', modelType: 'support', build: serenade, colours: [0xfff7f5, 0xf2587f, 0x5dfbe6],
    pitch: 'Slim courier under a glowing engine arch, with a healing crystal hung beneath it.' },
];
