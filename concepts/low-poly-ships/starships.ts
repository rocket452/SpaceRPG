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
  const hull = halves([[0, 2.5], [0.95, 1.9], [1.75, 0.7], [1.95, -0.6], [1.25, -1.55], [0, -1.8]]);
  k.disc([0, 0.25, 1.0], hull, [[0.46, 0.26], [0.32, 0.6], [0.02, 1], [-0.2, 0.7], [-0.3, 0.3]],
    (l, i) => [white, i % 2 ? sky : deep, i % 2 ? white : ice, steel, dark][l + 1] ?? dark);
  k.disc([0, 0.68, 0.75], oval(0.34, 0.5, 8), [[0.3, 0.45], [0.18, 0.85], [0, 1]], l => (l === 0 ? sky : white));
  k.light([slice(1.2, 0.12, 0.86, 0.76, 1, 1, 0.81), slice(1.02, 0.26, 0.92, 0.78, 1, 1, 0.85)], 0xfff2b0);
  // lower hull with a dish at the front
  k.body([slice(0.7, 0.36, -0.02, -0.62, 0.5, 0.5, -0.32), slice(-0.8, 0.5, 0.2, -0.7, 0.5, 0.5, -0.28), slice(-2.7, 0.24, 0.12, -0.3, 0.5, 0.5, -0.1)], [white, ice, steel, dark]);
  k.light([ngon(0.92, 0.1, 8, 0, -0.32), ngon(0.71, 0.27, 8, 0, -0.32)], BLUE);
  k.both(() => {
    k.plate([[0.35, -0.05, -0.9], [1.7, 0.85, -1.5], [1.7, 0.85, -2.3], [0.3, 0.0, -2.0]], 0.08, ice, steel);
    k.nacelle(1.8, 0.98, -0.4, -3.8, 0.32, [white, ice, dark], GOLD, BLUE);
    k.light([slice(-0.55, 0.2, 0.32, 0.18, 1, 1, 0.25, 0.75), slice(-0.78, 0.16, 0.3, 0.2, 1, 1, 0.25, 0.75)], 0xff7a4a);
  });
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
  // pilot pod in the gap
  k.body([slice(1.3, 0.36, 0.3, -0.2), slice(0.5, 0.62, 0.55, -0.4), slice(-1.0, 0.55, 0.5, -0.36), slice(-2.2, 0.22, 0.2, -0.16)], [orange, orange, burnt, night]);
  k.body([slice(1.0, 0.14, 0.5, 0.36), slice(0.3, 0.3, 0.84, 0.4), slice(-0.6, 0.2, 0.72, 0.4)], [0xa5ecff, 0x1d4f78, 0x1d4f78, night]);
  k.engine(0, 0.02, -2.35, 0.24, night, BLUE);
  k.both(() => {
    k.nacelle(2.14, 0, -1.75, -4.2, 0.34, [cream, sand, night], orange, BLUE);
    k.plate([[2.2, 0.2, -2.3], [2.7, 1.05, -3.2], [2.7, 1.05, -3.7], [2.2, 0.2, -3.4]], 0.07, navy, night);
    k.bar([0.55, 0, 0.2], [1.9, 0, 0.6], 0.14, 0.12, navy);
  });
  return k.finish('vesper', 0.88);
}

function shrike() {
  const k = new Kit();
  const [sand, copper, rust, maroon, black] = [0xffcf94, 0xf0703a, 0xb8402a, 0x74252a, 0x2b1a20];
  const GREEN = 0x86ff5c;
  // hooked beak on a thin neck
  k.body([slice(4.3, 0.05, -0.3, -0.42, 0.5, 0.5, -0.36), slice(3.5, 0.42, 0.16, -0.36, 0.5, 0.5, -0.05), slice(2.6, 0.58, 0.42, -0.34), slice(1.9, 0.3, 0.26, -0.22)], [sand, copper, rust, maroon], { '0': sand });
  k.body([slice(2.0, 0.26, 0.2, -0.2), slice(0.5, 0.36, 0.3, -0.26)], [copper, rust, maroon, black]);
  k.both(() => {
    k.light([slice(3.3, 0.05, 0.2, 0.1, 1, 1, 0.15, 0.36), slice(2.85, 0.07, 0.3, 0.14, 1, 1, 0.22, 0.46)], GREEN);
    // gull wings: up to the elbow, then down and forward to the gun
    k.plate([[0.6, 0.25, 0.7], [2.2, 1.0, -0.2], [2.2, 1.0, -1.6], [0.6, 0.2, -2.0]], 0.2, copper, rust, maroon);
    k.plate([[2.2, 1.0, -0.2], [3.5, -0.15, 1.7], [3.45, -0.2, 0.7], [2.2, 1.0, -1.6]], 0.13, sand, copper, maroon);
    k.plate([[2.2, 1.0, -1.0], [2.9, 0.45, -0.7], [2.75, 0.5, -1.9], [2.2, 0.95, -2.5]], 0.07, rust, maroon);
    k.bar([3.5, -0.18, 0.7], [3.5, -0.18, 2.7], 0.15, 0.09, black, 6);
    k.bar([3.5, -0.18, 2.65], [3.5, -0.18, 2.85], 0.08, 0.05, GREEN, 6, k.glow);
  });
  k.body([slice(0.8, 0.5, 0.36, -0.3), slice(-0.3, 0.95, 0.72, -0.45), slice(-1.7, 0.95, 0.66, -0.4), slice(-2.4, 0.7, 0.4, -0.28)], [sand, copper, rust, maroon], { '1:0': copper });
  k.light([slice(-2.41, 0.6, 0.26, -0.14, 0.9, 0.9, 0.06), slice(-2.6, 0.5, 0.2, -0.1, 0.9, 0.9, 0.05), slice(-3.3, 0.3, 0.07, 0.03, 0.9, 0.9, 0.05)], GREEN);
  return k.finish('shrike', 0.95);
}

// ---------------------------------------------------------------- Heavy ships

function paragon() {
  const k = new Kit();
  const [pearl, mist, slate, dark, navy, gold] = [0xf2f5f9, 0xc2cfde, 0x8496ad, 0x2b3749, 0x2d56a8, 0xffc53d];
  // broad saucer
  k.disc([0, 0.75, 2.0], oval(3.1, 2.6, 8), [[0.55, 0.2], [0.42, 0.52], [0.26, 0.74], [0, 1], [-0.26, 0.72], [-0.42, 0.25]],
    (l, i) => [pearl, navy, i % 2 ? pearl : mist, i % 4 === 0 || i % 4 === 3 ? navy : pearl, slate, dark][l + 1] ?? dark);
  k.disc([0, 1.28, 1.85], oval(0.6, 0.75, 8), [[0.42, 0.4], [0.26, 0.85], [0, 1]], l => (l < 1 ? pearl : mist));
  k.light([slice(2.48, 0.22, 1.5, 1.38, 1, 1, 1.44), slice(2.3, 0.38, 1.56, 1.38, 1, 1, 1.47)], 0xfff0b0);
  // neck and lower hull with a gold-rimmed dish
  k.body([slice(1.0, 0.3, 0.6, -0.5), slice(-1.6, 0.5, 0.75, -0.5)], [mist, slate, slate, dark]);
  k.body([slice(1.7, 0.82, 0.0, -1.35, 0.5, 0.5, -0.68), slice(0.2, 1.05, 0.25, -1.45, 0.5, 0.5, -0.6), slice(-2.6, 0.95, 0.35, -1.15, 0.5, 0.5, -0.4), slice(-4.1, 0.45, 0.2, -0.5, 0.5, 0.5, -0.15)],
    [pearl, mist, slate, dark], { '2:0': navy });
  k.loft([ngon(1.95, 0.66, 8, 0, -0.68), ngon(1.65, 0.78, 8, 0, -0.68)], () => gold);
  k.light([ngon(2.12, 0.16, 8, 0, -0.68), ngon(1.96, 0.52, 8, 0, -0.68)], BLUE);
  k.engine(0, -0.12, -4.2, 0.34, dark, 0xff7a4a);
  // four pods in an X
  k.both(() => {
    for (const [y, x] of [[1.55, 2.75], [-1.5, 2.55]]) {
      k.plate([[0.7, -0.3, -1.3], [x, y, -2.0], [x, y, -3.2], [0.6, -0.2, -3.2]], 0.12, mist, slate);
      k.nacelle(x, y, -0.6, -4.9, 0.46, [pearl, mist, dark], GOLD, BLUE);
    }
  });
  return k.finish('paragon');
}

function gemini() {
  const k = new Kit();
  const [white, pale, blue, royal, night, sun, amber] = [0xf4f7ff, 0xbdd0f2, 0x5b8df0, 0x2e55b5, 0x1b2a55, 0xffd23f, 0xd9950f];
  k.both(() => {
    // a saucer on each side
    k.disc([2.35, 0.1, 0.9], oval(2.1, 2.1, 10), [[0.62, 0.28], [0.46, 0.62], [0.05, 1], [-0.25, 0.75], [-0.42, 0.3]],
      (l, i) => [sun, i % 2 ? blue : royal, i % 2 ? white : pale, royal, night][l + 1] ?? night);
    k.light([slice(1.35, 0.34, 0.92, 0.72, 0.8, 1, 0.8, 2.35), slice(0.45, 0.34, 0.92, 0.72, 0.8, 1, 0.8, 2.35)], 0xfff3b8);
    // shoulder guns
    k.body([slice(2.9, 0.18, 0.2, -0.16, 0.7, 0.7, 0, 4.3), slice(1.8, 0.34, 0.36, -0.3, 0.7, 0.7, 0, 4.3), slice(-0.6, 0.34, 0.36, -0.3, 0.7, 0.7, 0, 4.3)], [sun, amber, amber, night]);
    k.nacelle(2.35, -0.15, -1.2, -4.1, 0.5, [white, pale, night], sun, BLUE);
  });
  // armoured spine between them
  k.body([slice(4.2, 0.22, 0.12, -0.3), slice(2.8, 0.8, 0.65, -0.6), slice(0.4, 1.05, 1.0, -0.8), slice(-2.4, 1.0, 1.0, -0.75), slice(-3.3, 0.8, 0.7, -0.6)], [white, blue, royal, night], { '0:0': sun, '0:1': amber, '0:5': amber });
  k.body([slice(0.4, 0.3, 1.2, 0.9, 0.7), slice(-0.3, 0.56, 1.7, 0.9, 0.6), slice(-1.4, 0.56, 1.75, 0.9, 0.6), slice(-1.9, 0.4, 1.1, 0.9)], [white, pale, blue, night]);
  k.light([slice(0.3, 0.26, 1.42, 1.26, 1, 1, 1.34), slice(-0.05, 0.42, 1.56, 1.32, 1, 1, 1.44)], 0xfff0a0);
  k.engine(0, 0.1, -3.65, 0.72, night, BLUE, 0xffffff, 8);
  return k.finish('gemini');
}

function gauntlet() {
  const k = new Kit();
  const [lime, olive, moss, black, bronze, brown] = [0xd6d45c, 0xa3a83c, 0x646c28, 0x25291a, 0xe09a45, 0x99602a];
  const HOT = 0xff5a2e;
  // command claw on a thick neck
  k.body([slice(5.1, 0.2, 0.1, -0.3), slice(4.0, 0.85, 0.6, -0.5, 0.45), slice(3.0, 0.8, 0.62, -0.46, 0.45), slice(2.6, 0.5, 0.4, -0.36)], [bronze, lime, olive, moss], { '0:0': bronze, '0:1': brown, '0:5': brown });
  k.light([slice(4.42, 0.3, 0.52, 0.38, 1, 1, 0.45), slice(4.0, 0.46, 0.7, 0.5, 1, 1, 0.6)], HOT);
  k.body([slice(2.8, 0.48, 0.4, -0.36), slice(1.2, 0.75, 0.6, -0.5)], [olive, moss, moss, black]);
  k.body([slice(1.6, 0.9, 0.6, -0.5), slice(0.3, 1.55, 1.15, -0.75, 0.45), slice(-2.0, 1.5, 1.1, -0.7, 0.45), slice(-3.1, 1.0, 0.6, -0.5)], [lime, olive, moss, black], { '1:0': olive });
  k.plate([[0, 1.05, 0.0], [0, 1.95, -1.6], [0, 1.8, -2.5], [0, 0.9, -2.2]], 0.16, bronze, brown);
  k.both(() => {
    // heavy arms reaching round to the side claws
    k.plate([[1.2, 0.35, 0.7], [3.7, 0.25, 1.1], [3.8, 0.1, -1.5], [1.2, 0.3, -2.3]], 0.42, olive, moss);
    k.body([slice(4.4, 0.08, -0.05, -0.2, 0.5, 0.5, -0.1, 3.5), slice(2.8, 0.5, 0.42, -0.36, 0.5, 0.5, 0, 4.0), slice(-1.0, 0.68, 0.55, -0.46, 0.5, 0.5, 0, 4.1), slice(-2.1, 0.3, 0.25, -0.2, 0.5, 0.5, 0, 4.0)],
      [lime, olive, moss, black], { '0:0': bronze, '0:1': bronze, '0:5': brown });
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
  k.disc([0, 0.2, 0.9], oval(2.65, 2.65, 12), [[0.36, 0.42], [0.28, 0.66], [0, 1], [-0.24, 0.7], [-0.36, 0.25]],
    (l, i) => [snow, i % 3 === 1 ? teal : white, i % 3 === 1 ? sea : snow, grey, dark][l + 1] ?? dark);
  // glowing clinic dome in a white collar
  k.disc([0, 0.52, 0.9], oval(1.15, 1.15, 12), [[0.22, 0.86], [0, 1]], (l, i) => (i % 2 ? white : snow));
  k.disc([0, 0.74, 0.9], oval(0.92, 0.92, 8), [[0.72, 0.3], [0.5, 0.72], [0, 1]], (l, i) => (l < 0 ? 0xf2fff9 : (i + l) % 2 ? MINT : 0xb9ffe2), k.glow);
  k.body([slice(0.2, 0.46, -0.05, -0.85, 0.5, 0.5, -0.45), slice(-1.4, 0.62, 0.36, -0.9, 0.5, 0.5, -0.35), slice(-3.5, 0.32, 0.26, -0.3, 0.5, 0.5, 0)], [white, snow, grey, dark], { '1:0': teal });
  k.light([ngon(0.44, 0.12, 8, 0, -0.45), ngon(0.21, 0.34, 8, 0, -0.45)], MINT);
  k.engine(0, 0, -3.65, 0.26, dark, MINT);
  k.both(() => {
    k.plate([[0.45, 0.0, -1.2], [2.1, 0.45, -1.9], [2.1, 0.45, -2.8], [0.4, 0.05, -2.7]], 0.1, snow, grey);
    k.nacelle(2.2, 0.5, -1.2, -4.3, 0.38, [white, snow, dark], teal, MINT);
  });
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
  // boom, bridge and cargo pods
  k.loft([ngon(1.4, 0.44, 6, 0, 0.1), ngon(-2.6, 0.5, 6, 0, 0.1), ngon(-3.3, 0.3, 6, 0, 0.1)], (_, i) => (i === 1 ? pearl : i % 2 ? haze : indigo));
  k.disc([0, 0.62, -0.2], oval(0.85, 1.0, 10), [[0.42, 0.35], [0.28, 0.7], [0, 1], [-0.16, 0.7]], (l, i) => (l < 0 ? violet : i % 2 ? pearl : haze));
  k.both(() => {
    for (const z of [0.75, -0.65]) k.body([slice(z + 0.55, 0.36, 0.3, -0.4, 0.75, 0.75, -0.05, 0.98), slice(z - 0.55, 0.36, 0.3, -0.4, 0.75, 0.75, -0.05, 0.98)], z > 0 ? [amber, ochre, ochre, night] : [violet, indigo, indigo, night]);
    k.plate([[0.4, 0.15, -1.4], [2.2, 0.75, -1.7], [2.2, 0.75, -2.6], [0.4, 0.15, -2.6]], 0.1, haze, indigo);
    k.nacelle(2.3, 0.85, -0.7, -4.0, 0.38, [pearl, haze, night], amber, CYAN);
  });
  k.engine(0, 0.1, -3.45, 0.3, night, CYAN);
  return k.finish('envoy');
}

function halcyon() {
  const k = new Kit();
  const [white, blush, rose, wine, plum] = [0xfff7f5, 0xf5cfd2, 0xf2587f, 0xb0305c, 0x3d1c3c];
  const AQUA = 0x5dfbe6;
  // slim hull
  k.body([slice(4.2, 0.05, 0.02, -0.08), slice(2.6, 0.5, 0.34, -0.28), slice(0.4, 0.72, 0.52, -0.42), slice(-2.0, 0.6, 0.44, -0.36), slice(-3.4, 0.26, 0.2, -0.16)], [white, blush, wine, plum], { '0:0': rose, '0:1': rose, '0:5': rose, '2:0': rose });
  k.body([slice(2.4, 0.14, 0.46, 0.3), slice(1.6, 0.32, 0.78, 0.4), slice(0.6, 0.24, 0.74, 0.45)], [0xb4fbff, 0x1f5d74, 0x1f5d74, plum]);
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
  return k.finish('halcyon');
}

export const STARSHIPS: ShipConcept[] = [
  { id: 'skipjack', name: 'Skipjack', series: 'starship', role: 'dps', modelType: 'interceptor', build: skipjack, colours: [0xf6f9fc, 0x3fa0ee, GOLD],
    pitch: 'Pocket explorer: a teardrop saucer with two engine pods raised on swept struts.' },
  { id: 'vesper', name: 'Vesper', series: 'starship', role: 'dps', modelType: 'interceptor', build: vesper, colours: [0xfff0cf, 0xff8a2b, 0x2f4d8c],
    pitch: 'Crescent-moon hull with the pilot pod held in the gap and an engine pod on each tip.' },
  { id: 'shrike', name: 'Shrike', series: 'starship', role: 'dps', modelType: 'interceptor', build: shrike, colours: [0xf0703a, 0x74252a, 0x86ff5c],
    pitch: 'Alien raider with a hooked beak, long neck and bent wings that reach forward with guns.' },
  { id: 'paragon', name: 'Paragon', series: 'starship', role: 'tank', modelType: 'dreadnought', build: paragon, colours: [0xf2f5f9, 0x2d56a8, GOLD],
    pitch: 'Flagship cruiser: a broad eight-sided saucer, gold-rimmed dish and four engine pods in an X.' },
  { id: 'gemini', name: 'Gemini', series: 'starship', role: 'tank', modelType: 'dreadnought', build: gemini, colours: [0x5b8df0, 0xf4f7ff, 0xffd23f],
    pitch: 'Two saucers side by side with an armoured spine between them. Very wide, very solid.' },
  { id: 'gauntlet', name: 'Gauntlet', series: 'starship', role: 'tank', modelType: 'dreadnought', build: gauntlet, colours: [0xa3a83c, 0xe09a45, 0xff5a2e],
    pitch: 'Alien warship shaped like a three-clawed fist reaching forward.' },
  { id: 'haven', name: 'Haven', series: 'starship', role: 'support', modelType: 'support', build: haven, colours: [0xffffff, 0x25b8b0, 0x7dffc8],
    pitch: 'Hospital ship: a round white saucer with a glowing dome in the middle.' },
  { id: 'envoy', name: 'Envoy', series: 'starship', role: 'support', modelType: 'support', build: envoy, colours: [0xf5f2ff, 0x7f6df2, 0xffbc3d],
    pitch: 'Science tug that projects its repair beam from one enormous dish.' },
  { id: 'halcyon', name: 'Halcyon', series: 'starship', role: 'support', modelType: 'support', build: halcyon, colours: [0xfff7f5, 0xf2587f, 0x5dfbe6],
    pitch: 'Slim courier under a glowing engine arch, with a healing crystal hung beneath it.' },
];
