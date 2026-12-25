/** Third set: six fleets. Each is a matching strike, heavy and support trio with its own shapes and colours. */
import { Kit, ngon, slice, type Role, type ShipConcept, type V } from './kit.ts';

const TAU = Math.PI * 2;
const oval = (rx: number, rz: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * TAU; return [Math.cos(a) * rx, Math.sin(a) * rz]; });
const halves = (half: [number, number][]): [number, number][] =>
  [...half, ...half.filter(([x]) => x > 0).reverse().map(([x, z]) => [-x, z] as [number, number])];
const times = (n: number, make: (i: number) => void) => { for (let i = 0; i < n; i++) make(i); };
/** Lights spaced around an ellipse. */
const around = (n: number, rx: number, rz: number, y: number, z: number): V[] => oval(rx, rz, n).map(([x, dz]) => [x, y, z + dz]);

// ================================================================ Aurora: flowing explorers

const A = { pearl: 0xfdfbf4, shell: 0xd8e6ea, mist: 0x9db9c2, teal: 0x17b0aa, deep: 0x0f6a7d, night: 0x173847, gold: 0xf7c04a, amber: 0xc98a1c, glow: 0x6ff2ff, warm: 0xfff3b8 };

function wisp() {
  const k = new Kit();
  const last = 9, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0.1, 0.4], halves([[0, 3.6], [0.42, 2.7], [0.98, 1.2], [1.18, -0.2], [0.88, -1.3], [0, -1.9]]),
    [[0.5, 0.18], [0.38, 0.52], [0.05, 1], [-0.17, 0.72], [-0.28, 0.3]],
    (l, i) => (l === 0 ? (sym(i) < 2 ? A.teal : A.deep) : l === 1 ? (sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell) : l === 2 ? A.mist : l < 0 ? A.gold : A.night));
  k.both(() => {
    // wings pour off the hull and curl up into the engine pods
    k.wing([[[0.75, 0.12, 1.2], [0.7, 0.1, -1.4], 0.17], [[1.65, 0.26, -0.2], [1.5, 0.26, -1.9], 0.13], [[2.2, 0.55, -1.3], [2.05, 0.55, -2.6], 0.09], [[2.4, 1.0, -2.2], [2.3, 1.0, -3.1], 0.05]],
      (s, i) => [[A.pearl, A.shell], [A.teal, A.deep], [A.gold, A.amber]][Math.min(s, 2)][i % 3 === 0 ? 0 : 1]);
    k.nacelle(2.32, 0.62, -1.0, -4.3, 0.25, [A.pearl, A.shell, A.night], A.gold, A.glow);
  });
  k.engine(0, 0.02, -1.75, 0.26, A.night, A.glow);
  return k.finish('wisp', 0.92);
}

function meridian() {
  const k = new Kit();
  // one long leaf-shaped hull in terraces, with a gold inlay between them
  const last = 11, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0, 0.2], halves([[0, 5.3], [0.8, 3.9], [1.45, 1.9], [1.6, -0.2], [1.2, -2.3], [0.55, -3.9], [0, -4.6]]),
    [[1.0, 0.18], [0.86, 0.42], [0.56, 0.66], [0.5, 0.74], [0, 1], [-0.42, 0.74], [-0.62, 0.3]],
    (l, i) => (l < 0 ? (l === -1 ? A.gold : A.night) : [A.pearl, i % 2 ? A.teal : A.deep, A.gold, sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell, A.mist, A.night][l]));
  k.lamps([2.9, 2.2, 1.5, 0.8, 0.1, -0.6, -1.3].flatMap(z => [1, -1].map(s => [s * (1.02 - Math.abs(z - 0.6) * 0.13), 0.42, z] as V)), 0.075, A.warm);
  // crescent tail fin
  k.tube([[[0, 0.7, -1.2], 0.28], [[0, 1.5, -1.9], 0.26], [[0, 2.05, -2.9], 0.19], [[0, 2.15, -4.0], 0.1], [[0, 1.9, -5.0], 0.01]], 4, (_, i) => (i % 2 ? A.gold : A.amber), { side: [1, 0, 0] });
  k.both(() => {
    // outriggers sweep down, forward and up again
    k.wing([[[1.2, 0.05, 0.4], [1.0, 0.05, -2.3], 0.2], [[2.3, -0.3, 1.0], [2.2, -0.3, -1.0], 0.16], [[3.2, -0.05, 1.9], [3.2, -0.05, 0.2], 0.12], [[3.6, 0.6, 2.4], [3.6, 0.6, 1.2], 0.08]],
      (s, i) => (s === 1 ? (i % 3 ? A.deep : A.teal) : s === 2 ? (i % 3 ? A.amber : A.gold) : i % 3 ? A.shell : A.pearl));
    k.nacelle(3.15, -0.1, 1.9, -3.4, 0.42, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.wing([[[0.9, 0, -2.2], [0.5, 0, -3.8], 0.1], [[1.9, 0.25, -3.6], [1.7, 0.25, -4.5], 0.04]], (_, i) => (i % 3 ? A.deep : A.teal));
  });
  k.engine(0, 0.02, -4.4, 0.36, A.night, A.glow);
  return k.finish('meridian');
}

function solace() {
  const k = new Kit();
  // almond-shaped open hull, like an eye seen from above
  const n = 18;
  const cut = (i: number): V[] => {
    const a = (i / n) * TAU, s = Math.sin(a), c = Math.cos(a);
    const x = Math.sign(s) * Math.abs(s) ** 1.3 * 2.0, z = c * 3.2 + 0.1;
    const l = Math.hypot(s / 2.0, c / 3.2), d = [s / 2.0 / l, c / 3.2 / l], w = 0.42 + 0.12 * Math.abs(s), h = 0.3 + 0.08 * Math.abs(s);
    const at = (o: number, y: number): V => [x + d[0] * o, y, z + d[1] * o];
    return [at(w, 0), at(w * 0.3, h), at(-w * 0.45, h * 0.85), at(-w, 0), at(0, -h)];
  };
  k.band(n, cut, (i, s) => {
    const nose = i < 2 || i >= n - 2, tail = i === 8 || i === 9;
    return s === 0 ? (nose ? A.gold : i % 2 ? A.pearl : A.shell) : s === 1 ? (nose || tail ? A.gold : A.teal) : s === 2 ? A.deep : s === 3 ? A.night : A.mist;
  });
  // healing star held in a gold ring
  k.ball([0, 0.12, 0.2], 0.82, (r, i) => ((r + i) % 2 ? 0xbffcff : A.glow), k.glow);
  k.band(12, i => { const a = (i / 12) * TAU, at = (r: number, y: number): V => [Math.sin(a) * r, 0.1 + y, Math.cos(a) * r + 0.2]; return [at(1.18, 0), at(1.05, 0.12), at(0.95, 0), at(1.05, -0.12)]; }, (_, s) => (s < 2 ? A.gold : A.amber));
  k.bar([0, 0.05, 1.2], [0, 0.05, 2.9], 0.12, 0.1, A.shell);
  k.bar([0, 0.05, -0.8], [0, 0.05, -2.7], 0.12, 0.1, A.shell);
  k.both(() => {
    k.bar([1.1, 0.05, 0.2], [1.75, 0.05, 0.2], 0.11, 0.1, A.shell);
    k.wing([[[1.5, 0.1, -0.9], [1.0, 0.1, -2.5], 0.12], [[2.2, 0.35, -1.7], [1.9, 0.35, -2.9], 0.08]], (_, i) => (i % 3 ? A.shell : A.pearl));
    k.nacelle(2.15, 0.5, -1.2, -4.3, 0.3, [A.pearl, A.shell, A.night], A.gold, A.glow);
  });
  return k.finish('solace');
}

// ================================================================ Frontier: retro space age

const F = { ivory: 0xfff4dc, cream: 0xe8d3a8, tomato: 0xf4502f, brick: 0xb5321f, sun: 0xf9bb2d, ochre: 0xbd7f12, slate: 0x5b6d86, char: 0x2b3546, glow: 0x7fe3ff, cap: 0xff7a45 };

function bobtail() {
  const k = new Kit();
  k.ball([0, 0, 1.9], 1.1, (r, i) => (r === 2 ? F.tomato : r === 5 ? F.slate : i % 2 ? F.ivory : F.cream));
  // the ball is a gun turret
  k.bar([0, 0.05, 2.7], [0, 0.05, 3.7], 0.26, 0.2, F.char, 8);
  k.bar([0, 0.05, 3.68], [0, 0.05, 3.85], 0.15, 0.1, F.glow, 8, k.glow);
  k.loft([ngon(1.0, 0.6, 8, 0, 0, Math.PI / 8), ngon(0.5, 0.72, 8, 0, 0, Math.PI / 8), ngon(0.1, 0.72, 8, 0, 0, Math.PI / 8), ngon(-1.7, 0.62, 8, 0, 0, Math.PI / 8), ngon(-2.1, 0.66, 8, 0, 0, Math.PI / 8)],
    (s, i) => (s === 1 || s === 3 ? (i % 2 ? F.sun : F.ochre) : i % 2 ? F.ivory : F.cream));
  k.plate([[0, 0.6, -0.4], [0, 1.75, -1.8], [0, 1.75, -2.6], [0, 0.6, -1.9]], 0.1, F.tomato, F.brick);
  k.both(() => {
    k.wing([[[0.55, 0.05, 0.5], [0.55, 0.05, -1.2], 0.2], [[1.7, 0.2, 0.2], [1.7, 0.2, -1.4], 0.16]], (_, i) => (i % 3 ? F.brick : F.tomato));
    // oversized hot-rod engine pods
    k.nacelle(1.85, 0.25, 1.7, -3.2, 0.56, [F.ivory, F.cream, F.char], F.cap, F.glow);
    k.loft([ngon(0.75, 0.585, 6, 1.85, 0.25), ngon(0.35, 0.585, 6, 1.85, 0.25)], () => F.tomato);
  });
  k.engine(0, 0, -2.45, 0.46, F.char, F.glow, 0xffffff, 8);
  return k.finish('bobtail', 0.96);
}

function stalwart() {
  const k = new Kit();
  const tube = (z: number[], r: number[], bands: number[]) => k.loft(z.map((q, i) => ngon(q, r[i], 10, 0, 0, Math.PI / 10)),
    (s, i) => (bands.includes(s) ? (i % 2 ? F.tomato : F.brick) : i % 2 ? F.ivory : F.cream));
  // the globe sits amidships, with a long gun prow ahead of it
  k.ball([0, 0, 0.3], 1.8, (r, i) => (r === 3 ? F.tomato : r === 4 ? F.sun : (r + i) % 2 ? F.ivory : F.cream), undefined, 10, 8);
  tube([5.0, 4.7, 4.1, 3.8, 3.0, 2.7, 1.7], [0.6, 0.78, 0.78, 0.6, 0.6, 0.8, 0.95], [1, 4]);
  k.light([ngon(5.15, 0.2, 10), ngon(5.01, 0.46, 10)], F.glow);
  tube([-1.2, -1.7, -2.6, -3.0, -3.8], [1.05, 1.15, 1.15, 1.15, 0.8], [1, 2]);
  k.lamps([-0.7, -0.35, 0, 0.35, 0.7].map(x => [x, 1.9 - x * x * 0.3, 0.55] as V), 0.1, 0xfff0a8);
  k.turret(0, 1.7, -0.55, 1.5, F.sun, F.ochre, F.char);
  // three pods clamped around the globe
  for (const deg of [35, 145, 270]) {
    const a = (deg * Math.PI) / 180, at = (q: number, z: number): V => [Math.cos(a) * q, Math.sin(a) * q, z];
    k.bar(at(1.6, 0.8), at(2.5, 0.4), 0.3, 0.24, F.slate, 6);
    k.bar(at(1.6, -0.6), at(2.5, -1.2), 0.3, 0.24, F.slate, 6);
    const [x, y] = at(2.75, 0);
    k.nacelle(x, y, 1.6, -4.0, 0.54, [F.ivory, F.cream, F.char], F.cap, F.glow);
    k.loft([ngon(0.7, 0.565, 6, x, y), ngon(0.2, 0.565, 6, x, y)], () => F.tomato);
  }
  k.engine(0, 0, -4.2, 0.62, F.char, F.cap, 0xffe6b0, 10);
  return k.finish('stalwart');
}

function samaritan() {
  const k = new Kit();
  const MINT = 0x8dffc9;
  k.disc([0, 0.25, 2.5], oval(1.6, 1.6, 10), [[0.5, 0.25], [0.38, 0.6], [0.02, 1], [-0.25, 0.7], [-0.35, 0.3]],
    (l, i) => (l < 0 ? (l === -1 ? F.sun : F.char) : [i % 2 ? F.tomato : F.brick, i % 2 ? F.ivory : F.cream, F.slate, F.char][l]));
  k.lamps(around(10, 1.3, 1.3, 0.44, 2.5), 0.07, 0xfff0a8);
  k.body([slice(1.6, 0.45, 0.35, -0.3, 0.7, 0.7), slice(-2.4, 0.5, 0.42, -0.36, 0.7, 0.7), slice(-3.2, 0.36, 0.25, -0.2, 0.7, 0.7)], [F.ivory, F.cream, F.slate, F.char]);
  k.both(() => {
    // glowing medicine tanks in painted cradles
    times(3, i => {
      const zz = 0.75 - i * 1.35;
      k.disc([1.15, 0, zz], oval(0.72, 0.72, 8), [[0.12, 0.92], [0, 1], [-0.2, 0.7]], (l, j) => (l > 0 ? F.slate : j % 2 ? F.sun : F.ochre));
      k.ball([1.15, 0.14, zz], 0.58, (r, j) => ((r + j) % 2 ? MINT : 0xd2ffe9), k.glow, 8, 5);
    });
    k.wing([[[0.4, 0.2, -2.0], [0.4, 0.2, -3.0], 0.12], [[1.5, 0.75, -2.3], [1.5, 0.75, -3.1], 0.1], [[2.45, 0.75, -1.9], [2.45, 0.75, -2.7], 0.08]], (_, i) => (i % 3 ? F.brick : F.tomato));
    k.nacelle(2.5, 0.72, -0.4, -4.1, 0.38, [F.ivory, F.cream, F.char], F.cap, MINT);
  });
  k.engine(0, 0.02, -3.45, 0.3, F.char, MINT);
  return k.finish('samaritan');
}

// ================================================================ Foundry: lopsided working ships

const D = { steel: 0xc8d1d8, iron: 0x8795a2, dark: 0x3b4550, rust: 0xe26a2f, burnt: 0xa3441e, hazard: 0xffcb2e, lamp: 0xfff0b0, glow: 0xff9c40, weld: 0x86ecff };
const RUST = [D.rust, D.burnt, D.burnt, D.dark], STEEL = [D.steel, D.iron, D.iron, D.dark], HAZARD = [D.hazard, 0xc8931a, 0x8a5f14, D.dark];

function rivet() {
  const k = new Kit();
  // engine hull carried on one side
  k.body([slice(2.6, 0.35, 0.25, -0.3, 0.7, 0.7, 0, 0.6), slice(1.9, 0.72, 0.52, -0.5, 0.65, 0.65, 0, 0.6), slice(-1.9, 0.8, 0.62, -0.55, 0.65, 0.65, 0, 0.6), slice(-2.4, 0.62, 0.45, -0.4, 0.65, 0.65, 0, 0.6)], STEEL, { '0:0': D.hazard, '1:0': D.steel });
  k.block(0.6, 0.6, -0.5, 0.86, 0.74, -0.4, RUST, 0.15);
  k.block(0.95, -1.0, -1.7, 0.55, 0.86, 0.1, STEEL, 0.1);
  k.engine(0.6, 0.02, -2.75, 0.68, D.dark, D.glow, 0xffe9c0, 8);
  // striped fuel drum out on the other side
  k.loft([1.9, 1.65, 1.2, 0.9, 0.45, 0.2].map((z, i) => ngon(z, i === 0 || i === 5 ? 0.42 : 0.64, 8, -1.35, 0.08, Math.PI / 8)), (s, i) => (s === 1 || s === 3 ? (i % 2 ? D.hazard : 0xc8931a) : i % 2 ? D.rust : D.burnt));
  k.body([slice(1.0, 0.5, 0.2, -0.2, 0.8, 0.8, 0, -0.45), slice(-0.6, 0.55, 0.24, -0.24, 0.8, 0.8, 0, -0.45)], [D.iron, D.dark, D.dark, D.dark]);
  k.body([slice(0.3, 0.42, 0.42, -0.24, 0.7, 0.7, 0.05, -1.35), slice(-1.3, 0.3, 0.3, -0.16, 0.7, 0.7, 0.05, -1.35)], STEEL);
  k.engine(-1.35, 0.06, -1.6, 0.26, D.dark, D.glow, 0xffe9c0);
  // radiator sail behind the pod
  k.plate([[-1.6, 0.15, -0.2], [-2.9, 0.35, -0.9], [-2.9, 0.35, -2.5], [-1.6, 0.15, -1.7]], 0.06, D.hazard, D.rust);
  times(3, i => k.bar([-1.6, 0.2, -0.45 - i * 0.45], [-2.85, 0.42, -1.1 - i * 0.48], 0.05, 0.04, D.dark));
  // long gun slung under the heavy side
  k.block(1.6, 0.5, -1.1, 0.3, 0.2, -0.36, RUST, 0.12);
  k.bar([1.6, -0.06, 0.4], [1.6, -0.06, 3.7], 0.15, 0.11, D.iron, 6);
  k.bar([1.6, -0.06, 3.3], [1.6, -0.06, 3.8], 0.19, 0.19, D.dark, 6);
  k.bar([1.6, -0.06, 3.78], [1.6, -0.06, 3.95], 0.11, 0.06, D.glow, 6, k.glow);
  k.lamps([[0.35, 0.6, 1.3], [0.85, 0.6, 1.3], [0.35, 0.64, -0.8]], 0.08, D.lamp);
  return k.finish('rivet');
}

function smelter() {
  const k = new Kit();
  k.truss(0.1, 0.1, 4.0, -2.2, 0.55, 0.5, 8, D.iron, D.hazard);
  k.body([slice(3.0, 0.32, 0.32, -0.3, 0.7, 0.7, 0, 0.1), slice(-2.4, 0.42, 0.38, -0.36, 0.7, 0.7, 0, 0.1)], [D.dark, D.dark, D.dark, D.dark]);
  // stacked armour slabs down one flank, bigger toward the stern
  times(4, i => k.block(1.9 + i * 0.16, 3.4 - i * 1.55, 2.2 - i * 1.55, 0.95 + i * 0.16, 0.72 + i * 0.14, -0.7 - i * 0.1, i % 2 ? STEEL : RUST, 0.18));
  times(4, i => k.lamps([[1.7 + i * 0.16, 0.74 + i * 0.14, 2.75 - i * 1.55], [2.15 + i * 0.16, 0.74 + i * 0.14, 2.75 - i * 1.55]], 0.09, D.lamp));
  // siege cannon on the other flank
  const gun = [5.1, 4.6, 4.5, 2.6, 2.5, 1.9, 1.8, -0.4], rad = [0.6, 0.68, 0.42, 0.46, 0.66, 0.66, 0.5, 0.62];
  k.loft(gun.map((z, i) => ngon(z, rad[i], 8, -1.75, 0.05, Math.PI / 8)), (s, i) => (s === 0 || s === 4 ? (i % 2 ? D.hazard : 0xc8931a) : i % 2 ? D.steel : D.iron));
  k.light([ngon(5.2, 0.2, 8, -1.75, 0.05), ngon(5.11, 0.42, 8, -1.75, 0.05)], D.glow);
  k.block(-1.75, -0.3, -2.4, 0.95, 0.9, -0.75, RUST, 0.2);
  for (const z of [2.2, 0.4]) k.bar([-0.3, 0.05, z], [-1.4, 0.05, z], 0.2, 0.2, D.dark);
  // furnace stacks, off centre
  for (const [x, z, h, q] of [[-0.75, -1.5, 2.5, 0.42], [-0.6, -2.5, 1.9, 0.34]]) {
    k.bar([x, 0.4, z], [x, h, z - 0.5], q, q * 0.8, D.iron, 8);
    k.bar([x, h - 0.32, z - 0.42], [x, h, z - 0.5], q * 1.05, q * 1.05, D.hazard, 8);
    k.bar([x, h - 0.02, z - 0.5], [x, h + 0.12, z - 0.54], q * 0.7, q * 0.5, D.glow, 8, k.glow);
  }
  // engine block with mismatched nozzles
  k.block(0.2, -2.6, -3.9, 2.75, 0.95, -0.95, STEEL, 0.2);
  k.engine(-1.6, 0, -4.3, 0.5, D.dark, D.glow, 0xffe9c0, 8);
  k.engine(-0.35, 0, -4.35, 0.68, D.dark, D.glow, 0xffe9c0, 8);
  k.engine(1.25, 0.05, -4.4, 0.82, D.dark, D.glow, 0xffe9c0, 8);
  k.engine(2.45, 0, -4.3, 0.36, D.dark, D.glow, 0xffe9c0);
  return k.finish('smelter');
}

function gantry() {
  const k = new Kit();
  const MINT = 0x8dffc9;
  // open work frame
  k.truss(1.55, 0, 2.6, -2.2, 0.26, 0.26, 6, D.steel, D.rust);
  k.truss(-1.55, 0, 2.0, -2.2, 0.26, 0.26, 5, D.steel, D.rust);
  for (const z of [1.9, -0.1]) k.bar([-1.4, 0.1, z], [1.4, 0.1, z], 0.13, 0.13, D.hazard);
  // repair cells hung in the frame
  for (const [x, z] of [[0.55, 0.9], [-0.55, 0.9], [0, -1.05]]) {
    k.ball([x, 0.02, z], 0.52, (q, i) => ((q + i) % 2 ? MINT : 0xd8ffeb), k.glow, 8, 5);
    k.disc([x, -0.04, z], oval(0.62, 0.62, 8), [[0.12, 0.94], [0, 1], [-0.16, 0.9]], (_, i) => (i % 2 ? D.iron : D.dark));
  }
  // long docking clamp on one front corner, counterweight on the other
  k.block(1.55, 3.3, 2.4, 0.6, 0.5, -0.42, RUST, 0.16);
  for (const x of [1.15, 1.95]) k.body([slice(4.2, 0.08, 0.1, -0.1, 0.8, 0.8, 0, x), slice(3.2, 0.18, 0.3, -0.26, 0.8, 0.8, 0, x)], HAZARD);
  k.block(-1.55, 2.4, 1.7, 0.5, 0.42, -0.42, HAZARD, 0.14);
  // engine house and crane
  k.block(0, -2.1, -3.0, 2.1, 0.55, -0.5, STEEL, 0.2);
  k.block(-1.2, -1.9, -2.8, 0.55, 1.0, 0.4, RUST, 0.15);
  k.tube([[[-1.2, 0.9, -2.3], 0.24], [[-0.9, 1.9, -1.5], 0.19], [[-0.1, 1.95, 0.4], 0.15], [[0.0, 1.45, 1.7], 0.11]], 4, (s, i) => (s % 2 ? (i % 2 ? D.hazard : 0xc8931a) : i % 2 ? D.steel : D.iron));
  k.crystal([0, 1.25, 1.8], 0.22, 0.32, 0.22, 0xffffff, MINT);
  k.engine(1.25, 0, -3.35, 0.52, D.dark, MINT, 0xffffff, 8);
  k.engine(0.1, 0, -3.3, 0.36, D.dark, MINT);
  k.engine(-1.2, 0, -3.3, 0.42, D.dark, MINT);
  return k.finish('gantry');
}

// ================================================================ Longblade: split-hull navy

const L = { white: 0xf3f8fb, pale: 0xc4d4e0, steel: 0x8ba5ba, sea: 0x2f7f98, deep: 0x1f5570, night: 0x183040, lime: 0xb9e63f, moss: 0x7fa823, glow: 0xd2ff5e };
const HULL = [L.white, L.pale, L.steel, L.night], SEA = [L.sea, L.sea, L.deep, L.night];
/** Tall narrow hull: a list of [z, half width, top, bottom]. */
const blade = (k: Kit, x: number, cuts: number[][], colours: number[], swap: Record<string, number> = {}) =>
  k.body(cuts.map(([z, w, t, b]) => slice(z, w, t, b, 0.45, 0.45, (t + b) / 2 - 0.05, x)), colours, swap);

function estoc() {
  const k = new Kit();
  // two blades of different length, side by side
  blade(k, 0.45, [[4.9, 0.03, 0.0, -0.12], [3.0, 0.3, 0.36, -0.42], [0.2, 0.52, 0.66, -0.66], [-2.2, 0.42, 0.55, -0.5], [-3.0, 0.24, 0.3, -0.26]], HULL, { '0:0': L.lime, '0:1': L.moss, '0:5': L.moss, '2:0': L.sea });
  blade(k, -0.95, [[2.7, 0.03, -0.02, -0.14], [1.2, 0.26, 0.24, -0.34], [-1.6, 0.4, 0.42, -0.46], [-3.2, 0.26, 0.26, -0.26]], SEA, { '1:0': L.pale, '1:1': L.steel, '1:5': L.steel });
  k.bar([-0.1, 0, -0.4], [-0.7, 0, -0.6], 0.24, 0.22, L.night);
  k.bar([0.1, 0, -1.9], [-0.7, 0, -2.0], 0.24, 0.22, L.night);
  k.light([slice(0.9, 0.05, 0.1, -0.06, 1, 1, 0.02, -0.25), slice(-2.6, 0.05, 0.1, -0.06, 1, 1, 0.02, -0.25)], L.glow);
  // one long wing on the heavy side, one stub on the other
  k.wing([[[0.85, 0.0, 0.8], [0.8, 0.0, -1.9], 0.13], [[2.1, -0.2, -0.7], [2.0, -0.2, -2.3], 0.09], [[3.2, -0.5, -2.2], [3.1, -0.5, -2.9], 0.03]], (s, i) => (s ? (i % 3 ? L.moss : L.lime) : i % 3 ? L.pale : L.white));
  k.wing([[[-1.25, 0.0, -1.0], [-1.2, 0.0, -2.8], 0.1], [[-2.0, 0.3, -2.2], [-1.9, 0.3, -3.2], 0.04]], (_, i) => (i % 3 ? L.deep : L.sea));
  k.engine(0.45, 0.02, -3.2, 0.3, L.night, L.glow);
  k.engine(-0.95, 0, -3.4, 0.24, L.night, L.glow);
  return k.finish('estoc', 0.95);
}

function partisan() {
  const k = new Kit();
  // tall central keel
  blade(k, 0, [[5.4, 0.05, 0.1, -0.35], [3.6, 0.55, 0.85, -1.0], [0.8, 0.85, 1.35, -1.6], [-2.8, 0.8, 1.35, -1.4], [-4.1, 0.5, 0.8, -0.8]], HULL, { '0:0': L.lime, '0:1': L.moss, '0:5': L.moss, '1:0': L.sea });
  // staggered armour slabs: three on one side, two on the other
  const slab = (x: number, z0: number, z1: number, w: number, t: number, b: number, c: number[], swap = {}) =>
    blade(k, x, [[z0, w * 0.2, t * 0.3, b * 0.3], [z0 - 1.1, w, t, b], [z1 + 0.5, w, t, b], [z1, w * 0.6, t * 0.6, b * 0.6]], c, swap);
  slab(1.45, 3.7, -3.5, 0.5, 0.85, -0.95, SEA, { '1:0': L.pale });
  slab(2.45, 2.2, -3.9, 0.46, 0.62, -0.7, HULL, { '0:0': L.lime });
  slab(3.4, 0.4, -3.2, 0.4, 0.42, -0.48, SEA);
  slab(-1.45, 2.7, -3.9, 0.5, 0.85, -0.95, HULL, { '0:0': L.lime });
  slab(-2.5, 3.4, -2.6, 0.5, 0.55, -0.62, SEA, { '1:0': L.pale });
  // light between the slabs
  for (const [x, a, b] of [[0.95, 2.4, -3.2], [1.96, 1.2, -3.3], [2.93, -0.6, -3.0], [-0.95, 1.5, -3.3], [-1.98, 1.6, -2.4]]) k.light([slice(a, 0.05, 0.42, 0.2, 1, 1, 0.31, x), slice(b, 0.05, 0.42, 0.2, 1, 1, 0.31, x)], L.glow);
  k.bar([-2.2, 0, 0], [3.2, 0, -1.2], 0.3, 0.26, L.night);
  // turrets
  for (const [x, y, z] of [[1.45, 0.85, 1.4], [1.45, 0.85, -0.5], [2.45, 0.62, -0.6], [-1.45, 0.85, 0.2], [-1.45, 0.85, -1.8], [-2.5, 0.55, 0.9]]) k.turret(x, y, z, 1, L.pale, L.steel, L.night);
  // tall fin set back on the keel
  k.plate([[0, 1.2, -0.4], [0, 2.7, -2.4], [0, 2.7, -3.3], [0, 1.0, -3.5]], 0.16, L.lime, L.moss);
  k.engine(0, 0.35, -4.35, 0.42, L.night, L.glow); k.engine(0, -0.45, -4.35, 0.42, L.night, L.glow);
  k.engine(1.45, 0, -3.8, 0.34, L.night, L.glow); k.engine(2.45, 0, -4.15, 0.34, L.night, L.glow); k.engine(-1.45, 0, -4.15, 0.36, L.night, L.glow); k.engine(-2.5, 0, -2.9, 0.34, L.night, L.glow);
  return k.finish('partisan');
}

function candela() {
  const k = new Kit();
  // unequal blades around a line of repair lamps
  blade(k, 1.15, [[4.3, 0.03, 0.05, -0.1], [2.6, 0.34, 0.42, -0.4], [-0.5, 0.52, 0.62, -0.6], [-2.8, 0.42, 0.46, -0.44], [-3.6, 0.22, 0.24, -0.22]], HULL, { '0:0': L.lime, '0:1': L.moss, '0:5': L.moss, '2:0': L.sea });
  blade(k, -1.1, [[2.6, 0.03, 0.05, -0.1], [1.2, 0.36, 0.38, -0.36], [-1.4, 0.48, 0.52, -0.5], [-3.6, 0.26, 0.28, -0.26]], SEA, { '1:0': L.pale });
  k.block(0.05, -2.0, -3.1, 0.95, 0.36, -0.36, [L.pale, L.steel, L.deep, L.night], 0.2);
  times(4, i => {
    const z = 1.9 - i * 1.05, s = 0.3 + i * 0.05;
    k.crystal([0.05, 0.05, z], s, s * 1.4, s * 1.25, 0xffffff, L.glow);
    k.bar([0.75, 0.0, z], [0.3, 0.0, z], 0.08, 0.05, L.steel);
    if (z < 1.3) k.bar([-0.7, 0.0, z], [-0.25, 0.0, z], 0.08, 0.05, L.steel);
  });
  // projector mast on the short blade
  k.bar([-1.1, 0.4, -1.0], [-1.3, 1.5, -1.2], 0.1, 0.07, L.steel);
  k.loft([ngon(-0.75, 0.52, 8, -1.3, 1.55), ngon(-1.25, 0.14, 8, -1.3, 1.55)], (s, i) => (i === -1 ? L.glow : i % 2 ? L.white : L.pale));
  k.light([ngon(-0.66, 0.1, 8, -1.3, 1.55), ngon(-0.74, 0.42, 8, -1.3, 1.55)], L.glow);
  k.wing([[[1.55, 0, -0.6], [1.5, 0, -2.9], 0.12], [[2.9, 0.35, -2.0], [2.8, 0.35, -3.3], 0.05]], (_, i) => (i % 3 ? L.moss : L.lime));
  k.wing([[[-1.5, 0, -1.6], [-1.4, 0, -3.3], 0.1], [[-2.3, -0.3, -2.7], [-2.2, -0.3, -3.6], 0.04]], (_, i) => (i % 3 ? L.pale : L.white));
  k.engine(1.15, 0, -3.8, 0.28, L.night, L.glow); k.engine(-1.1, 0, -3.8, 0.3, L.night, L.glow); k.engine(0.05, 0, -3.45, 0.26, L.night, L.glow);
  return k.finish('candela');
}

// ================================================================ Sunring: ring ships and golden sails

const S = { ivory: 0xfff3dc, sand: 0xf2cf9d, copper: 0xf0803f, terra: 0xbf5327, umber: 0x6e3420, gold: 0xffcf4d, honey: 0xd2932a, glow: 0x55f5e2, sun: 0xfff2a0 };

function corona() {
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
  return k.finish('corona', 0.95);
}

function penumbra() {
  const k = new Kit();
  // the moon: a domed hull
  k.disc([0, 0.15, -0.5], oval(2.15, 2.15, 14), [[0.85, 0.2], [0.72, 0.5], [0.42, 0.8], [0, 1], [-0.35, 0.78], [-0.5, 0.35]],
    (l, i) => (l < 0 ? (l === -1 ? S.sun : S.umber) : [S.gold, i % 2 ? S.ivory : S.sand, i % 2 ? S.copper : S.terra, S.umber, S.umber][l]));
  k.disc([0, 0.98, -0.5], oval(0.4, 0.4, 8), [[0.14, 0.7], [0, 1]], () => S.sun, k.glow);
  k.lamps(around(14, 1.45, 1.45, 0.76, -0.5), 0.08, S.sun);
  // the sun: a great crescent with horns that reach forward
  const path: [V, number][] = [[[0, 0, -3.5], 0.95], [[1.5, 0, -3.2], 0.95], [[2.8, 0, -2.2], 0.9], [[3.55, 0, -0.6], 0.82], [[3.6, 0, 1.1], 0.7], [[3.05, 0, 2.7], 0.55], [[2.2, 0, 4.1], 0.34], [[1.4, 0, 5.0], 0.02]];
  k.both(() => {
    k.tube(path, 6, (s, i) => [s % 2 ? S.gold : S.honey, s % 2 ? S.sand : S.ivory, s % 2 ? S.gold : S.honey, S.terra, S.umber, S.terra][i], { flat: 0.52 });
    k.tube(path.slice(1, 7).map(([p, r]) => [[p[0], p[1] + r * 0.46, p[2]], r * 0.13] as [V, number]), 4, () => S.glow, { target: k.glow });
    k.bar([1.7, 0, 0.4], [3.1, 0, 0.7], 0.26, 0.2, S.terra);
    k.bar([1.5, 0, -1.7], [2.3, 0, -2.3], 0.26, 0.2, S.terra);
    for (const a of [0.35, 0.95, 1.5]) k.bar([Math.sin(a) * 4.0, 0, -Math.cos(a) * 3.9 - 0.1], [Math.sin(a) * 4.9, 0, -Math.cos(a) * 4.9 - 0.2], 0.24, 0.01, S.copper);
    k.nacelle(1.0, -0.62, 0.9, -4.3, 0.42, [S.ivory, S.sand, S.umber], S.sun, S.glow);
  });
  // cannon between the horns
  k.loft([ngon(3.3, 0.42, 8, 0, 0.1), ngon(2.8, 0.46, 8, 0, 0.1), ngon(2.7, 0.3, 8, 0, 0.1), ngon(1.2, 0.42, 8, 0, 0.1)], (s, i) => (s === 0 ? (i % 2 ? S.gold : S.honey) : i % 2 ? S.copper : S.terra));
  k.light([ngon(3.4, 0.16, 8, 0, 0.1), ngon(3.29, 0.3, 8, 0, 0.1)], S.glow);
  return k.finish('penumbra');
}

function solstice() {
  const k = new Kit();
  k.body([slice(4.0, 0.05, 0.05, -0.06), slice(2.5, 0.42, 0.3, -0.28), slice(0.2, 0.62, 0.42, -0.42), slice(-2.2, 0.46, 0.34, -0.3), slice(-3.3, 0.18, 0.18, -0.1)], [S.ivory, S.sand, S.copper, S.umber], { '0:0': S.copper, '0:1': S.terra, '0:5': S.terra, '2:0': S.copper });
  // sun lamp amidships
  k.disc([0, 0.4, -0.3], oval(0.72, 0.72, 10), [[0.2, 0.86], [0, 1]], (_, i) => (i % 2 ? S.gold : S.honey));
  k.ball([0, 0.72, -0.3], 0.56, (r, i) => ((r + i) % 2 ? S.sun : 0xffffff), k.glow, 8, 5);
  k.both(() => {
    // folding sails: a wide fan aft, a small one forward
    const fan = (hub: V, from: number, to: number, radius: number, count: number, lift: number) => {
      const tip = (j: number, r = radius): V => { const a = from + ((to - from) * j) / count; return [hub[0] + Math.cos(a) * r, hub[1] + lift * (r / radius) * (j % 2 ? 1 : 0.55), hub[2] - Math.sin(a) * r]; };
      times(count, j => k.plate([hub, tip(j), tip(j + 0.5, radius * 1.06), tip(j + 1)], 0.05, [S.gold, S.ivory, S.copper][j % 3], [S.honey, S.sand, S.terra][j % 3]));
      times(count + 1, j => { k.bar(hub, tip(j, radius * 1.05), 0.05, 0.035, S.umber); k.crystal(tip(j, radius * 1.09), 0.09, 0.09, 0.09, 0xffffff, S.glow); });
    };
    fan([0.4, 0.1, -0.7], 0.05, 1.25, 3.2, 6, 0.55);
    fan([0.4, 0.1, 0.7], -0.75, 0.05, 2.1, 3, 0.3);
    k.nacelle(0.72, -0.5, 0.9, -3.3, 0.27, [S.ivory, S.sand, S.umber], S.sun, S.glow);
  });
  k.engine(0, 0.04, -3.4, 0.2, S.umber, S.glow);
  return k.finish('solstice');
}

// ================================================================ Prism: living crystal

const P = { frost: 0xf0fdff, ice: 0xa9e9ff, sky: 0x55b9f5, blue: 0x2f78dc, metal: 0xcfcdf2, dusk: 0x8d8fce, rock: 0x62649f, core: 0xff4fa3, hot: 0xffc6e0 };
const GEM = [P.frost, P.sky, P.ice, P.blue, P.ice];

function shardShip() {
  const k = new Kit();
  k.shard([0, 0, -2.7], [0, 0, 4.5], 0.85, GEM, 0.34, 0.5);
  k.band(6, i => { const p = ngon(0, 1, 6, 0, 0, Math.PI / 6)[i], at = (r: number, z: number): V => [p[0] * r, p[1] * r, z]; return [at(1.0, -0.55), at(1.0, -0.2), at(0.8, -0.2), at(0.8, -0.55)]; }, () => P.metal);
  k.shard([0, 0.75, -3.3], [0, 1.0, 0.3], 0.28, GEM);
  k.both(() => {
    k.shard([1.55, -0.05, -3.5], [1.1, 0.0, 2.3], 0.44, GEM, 0.3, 0.45);
    k.shard([2.5, 0.0, -3.0], [2.0, 0.05, 0.9], 0.3, GEM, 0.3, 0.45);
    k.bar([0.7, 0, -0.4], [1.3, 0, -0.9], 0.17, 0.13, P.core, 4, k.glow);
    k.bar([1.6, 0, -1.3], [2.3, 0, -1.6], 0.12, 0.09, P.core, 4, k.glow);
    k.crystal([1.56, -0.05, -3.45], 0.16, 0.16, 0.5, P.hot, P.core);
  });
  k.crystal([0, 0, -2.9], 0.3, 0.3, 0.8, P.hot, P.core);
  return k.finish('shard', 0.95);
}

function geode() {
  const k = new Kit();
  // cracked rock shell, open at the front
  const n = 10, squash = 0.62;
  const ring = (z: number, r: number, wobble = 0): V[] => ngon(z, r, n, 0, 0, Math.PI / n).map(([x, y], i) => [x, y * squash, z + (i % 2 ? wobble : -wobble)]);
  const shell = [ring(1.3, 3.0, 0.45), ring(-0.3, 3.3, 0.15), ring(-2.1, 2.5, -0.15), ring(-3.3, 1.2)];
  const inner = [shell[0], ring(0.1, 1.9, 0.2), ring(-0.7, 0.7)];
  times(n, i => {
    const j = (i + 1) % n;
    times(3, s => k.face([shell[s][i], shell[s][j], shell[s + 1][j], shell[s + 1][i]], (i + s) % 3 === 0 ? P.metal : (i + s) % 3 === 1 ? P.dusk : P.rock, [0, 0, -0.8]));
    k.face([inner[0][i], inner[0][j], inner[1][j], inner[1][i]], i % 2 ? P.ice : P.sky, [0, 0, -30]);
    k.face([inner[1][i], inner[1][j], inner[2][j], inner[2][i]], i % 2 ? P.core : P.hot, [0, 0, -30], k.glow);
  });
  k.face(shell[3], P.rock, [0, 0, 0]);
  k.shard([0, 0.1, -0.8], [0, 0.2, 5.3], 0.9, GEM, 0.3, 0.55);
  k.both(() => {
    k.shard([0.8, 0.1, -0.6], [1.9, 0.25, 4.0], 0.56, GEM, 0.35, 0.6);
    k.shard([1.6, 0.0, -0.3], [3.5, 0.1, 2.7], 0.44, GEM, 0.35, 0.6);
    k.shard([0.4, 0.5, -0.3], [0.9, 1.8, 2.6], 0.38, GEM, 0.35, 0.6);
    // crystals breaking through the back
    k.shard([0.7, 1.2, -0.6], [1.2, 2.5, -2.0], 0.36, GEM);
    k.shard([1.8, 0.8, -1.0], [2.9, 1.7, -2.3], 0.3, GEM);
    // long engine crystals
    k.shard([3.35, 0.0, 1.0], [3.55, 0.0, -4.5], 0.44, GEM, 0.25, 0.7);
    k.crystal([3.5, 0.0, -4.3], 0.24, 0.24, 0.7, P.hot, P.core);
    k.bar([3.0, 0, -0.9], [3.4, 0, -0.9], 0.2, 0.16, P.core, 4, k.glow);
    k.engine(0.55, 0, -3.5, 0.42, P.rock, P.core, P.hot);
  });
  return k.finish('geode');
}

function rosette() {
  const k = new Kit();
  // snowflake seen from above
  times(6, i => {
    const a = (i / 6) * TAU, front = i === 0, len = front ? 4.0 : 3.1;
    const at = (r: number, off = 0, y = 0): V => [Math.sin(a) * r + Math.cos(a) * off, y, Math.cos(a) * r - Math.sin(a) * off];
    k.shard(at(0.5, 0, 0.1), at(len, 0, -0.05), 0.34, GEM, 0.35, 0.6);
    for (const s of [1, -1]) {
      k.shard(at(1.75, 0, 0.05), at(2.55, 0.85 * s, 0.05), 0.17, GEM, 0.4, 0.6, 4);
      k.shard(at(1.1, 0, 0.05), at(1.7, 0.62 * s, 0.05), 0.14, GEM, 0.4, 0.6, 4);
    }
    if (i >= 2 && i <= 4) k.crystal(at(3.15), 0.2, 0.2, 0.42, P.hot, P.core);
    else k.lamps([at(1.45, 0, 0.42)], 0.12, P.core);
  });
  k.band(6, i => { const a = (i / 6) * TAU, at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r]; return [at(1.38, 0), at(1.24, 0.14), at(1.1, 0), at(1.24, -0.14)]; }, () => P.metal);
  // heart
  k.disc([0, 0.1, 0], oval(0.95, 0.95, 6), [[0.3, 0.7], [0, 1], [-0.35, 0.6]], (_, i) => (i % 2 ? P.metal : P.dusk));
  k.disc([0, 0.4, 0], oval(0.62, 0.62, 6), [[0.62, 0.35], [0.3, 0.9], [0, 1]], (l, i) => ((i + l) % 2 ? P.core : P.hot), k.glow);
  return k.finish('rosette', 1.05);
}

const ship = (fleet: string, role: Role, name: string, build: () => ReturnType<typeof wisp>, colours: number[], pitch: string): ShipConcept => ({
  id: name.toLowerCase(), name, series: 'fleet', fleet, role, build, colours, pitch,
  modelType: role === 'dps' ? 'interceptor' : role === 'tank' ? 'dreadnought' : 'support',
});

export const FLEETS: ShipConcept[] = [
  ship('Aurora', 'dps', 'Wisp', wisp, [A.pearl, A.teal, A.gold], 'Needle-nosed scout whose wings pour off the hull and curl up into the engine pods.'),
  ship('Aurora', 'tank', 'Meridian', meridian, [A.pearl, A.teal, A.gold], 'Grand explorer: one long leaf-shaped hull in gold-lined terraces, with sweeping outriggers and a crescent fin.'),
  ship('Aurora', 'support', 'Solace', solace, [A.pearl, A.teal, A.gold], 'Open almond-shaped hull, like an eye, with a healing star held in a gold ring.'),
  ship('Frontier', 'dps', 'Bobtail', bobtail, [F.ivory, F.tomato, F.sun], 'A ball gun turret, a stubby body and two hot-rod engine pods far too big for it.'),
  ship('Frontier', 'tank', 'Stalwart', stalwart, [F.ivory, F.tomato, F.sun], 'A striped globe amidships behind a long gun prow, with three engine pods clamped around it.'),
  ship('Frontier', 'support', 'Samaritan', samaritan, [F.ivory, F.tomato, F.sun], 'Medical tanker: a small saucer towing six glowing tanks of medicine.'),
  ship('Foundry', 'dps', 'Rivet', rivet, [D.steel, D.rust, D.hazard], 'Deliberately lopsided: a big engine and long gun on one side, a striped fuel drum on the other.'),
  ship('Foundry', 'tank', 'Smelter', smelter, [D.steel, D.rust, D.hazard], 'Armour slabs bolted down one flank, a siege cannon down the other, with furnace stacks and four mismatched engines.'),
  ship('Foundry', 'support', 'Gantry', gantry, [D.steel, D.rust, D.hazard], 'Open work frame carrying glowing repair cells, with a docking clamp on one corner and a crane arm.'),
  ship('Longblade', 'dps', 'Estoc', estoc, [L.white, L.sea, L.lime], 'Two blades of different length joined side by side, with one long wing.'),
  ship('Longblade', 'tank', 'Partisan', partisan, [L.white, L.sea, L.lime], 'Tall keel flanked by staggered armour slabs, three on one side and two on the other, with light between them.'),
  ship('Longblade', 'support', 'Candela', candela, [L.white, L.sea, L.lime], 'Two unequal blades around a line of glowing repair lamps.'),
  ship('Sunring', 'dps', 'Corona', corona, [S.ivory, S.copper, S.gold], 'A slim dart between two upright engine arcs that burst with sun rays.'),
  ship('Sunring', 'tank', 'Penumbra', penumbra, [S.ivory, S.copper, S.gold], 'A domed moon held inside a golden crescent whose horns frame the main cannon.'),
  ship('Sunring', 'support', 'Solstice', solstice, [S.ivory, S.copper, S.gold], 'A sailing ship for space, with folding golden sails and a sun lamp amidships.'),
  ship('Prism', 'dps', 'Shard', shardShip, [P.frost, P.sky, P.core], 'Five ice-blue crystals flying in formation, held together by bolts of pink light.'),
  ship('Prism', 'tank', 'Geode', geode, [P.dusk, P.sky, P.core], 'A cracked rock shell bursting with crystals around a glowing core.'),
  ship('Prism', 'support', 'Rosette', rosette, [P.frost, P.sky, P.core], 'A perfect six-armed snowflake with a glowing pink heart.'),
];
