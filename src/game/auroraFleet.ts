/** The Aurora fleet: the strike, heavy and support ships that players and their opponents fly. */
import { Kit, halves, ngon, oval, slice, type V } from './lowPolyKit.ts';

const TAU = Math.PI * 2;
export const A = { pearl: 0xfdfbf4, shell: 0xd8e6ea, mist: 0x9db9c2, teal: 0x17b0aa, deep: 0x0f6a7d, night: 0x173847, gold: 0xf7c04a, amber: 0xc98a1c, glow: 0x6ff2ff, warm: 0xfff3b8 };

/** Strike ship: needle-nosed scout whose wings curl up into the engine pods. */
export function buildWisp() {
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

/** Heavy ship: long leaf-shaped hull in gold-lined terraces, with sweeping outriggers. */
export function buildMeridian() {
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

/** Support ship: open almond-shaped hull with a healing star held in a gold ring. */
export function buildSolace() {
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

/** Working ship: a squat hull between two long arms that hold a mining lens, with drums of cargo on its back. */
export function buildMason() {
  const k = new Kit();
  const last = 11, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0, -0.7], halves([[0, 2.2], [0.9, 1.7], [1.5, 0.7], [1.6, -0.6], [1.25, -1.9], [0.6, -2.6], [0, -2.8]]),
    [[0.95, 0.26], [0.8, 0.52], [0.5, 0.78], [0, 1], [-0.42, 0.74], [-0.6, 0.34]],
    (l, i) => (l < 0 ? (l === -1 ? A.gold : A.night) : [A.pearl, i % 2 ? A.teal : A.deep, sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell, A.mist, A.night][l]));
  // the mining lens, held out in front of the hull
  k.bar([0, 0.05, 1.1], [0, 0.05, 2.5], 0.34, 0.22, A.mist, 6);
  k.loft([ngon(2.45, 0.5, 8, 0, 0.05), ngon(2.7, 0.78, 8, 0, 0.05), ngon(3.0, 0.7, 8, 0, 0.05)], (_, i) => (i < 0 ? A.night : i % 2 ? A.gold : A.amber));
  k.ball([0, 0.05, 3.0], 0.56, (r, i) => ((r + i) % 2 ? 0xe8ffff : A.glow), k.glow);
  // spine between the drums
  k.truss(0, 1.2, -3.4, -0.6, 0.3, 0.24, 5, A.shell, A.night);
  k.lamps([[0.45, 1.0, 0.35], [-0.45, 1.0, 0.35], [0.95, 0.72, -0.1], [-0.95, 0.72, -0.1]], 0.1, A.warm);
  k.both(() => {
    // arms sweep out from the stern and close in front
    k.tube([[[1.0, 0, -2.2], 0.5], [[2.1, 0.05, -1.4], 0.62], [[2.75, 0.1, 0.3], 0.58], [[2.55, 0.08, 2.1], 0.46], [[1.75, 0.05, 3.5], 0.3], [[1.0, 0.03, 4.1], 0.05]], 6,
      (s, i) => (s === 3 ? (i % 2 ? A.gold : A.amber) : s === 4 ? A.night : i % 3 === 0 ? A.teal : i % 3 === 1 ? A.pearl : A.shell), { flat: 0.6 });
    k.bar([1.3, 0.05, 0.4], [2.6, 0.08, 0.7], 0.2, 0.16, A.mist);
    // cargo drums
    const drum = (z: number) => {
      k.loft([ngon(z + 0.62, 0.4, 8, 0.82, 1.0), ngon(z + 0.5, 0.56, 8, 0.82, 1.0), ngon(z + 0.16, 0.56, 8, 0.82, 1.0), ngon(z - 0.16, 0.56, 8, 0.82, 1.0), ngon(z - 0.5, 0.56, 8, 0.82, 1.0), ngon(z - 0.62, 0.4, 8, 0.82, 1.0)],
        (s, i) => (i < 0 ? A.night : s === 2 ? (i % 2 ? A.gold : A.amber) : s === 0 || s === 4 ? A.mist : i % 2 ? A.pearl : A.shell));
    };
    drum(-1.15); drum(-2.6);
    k.bar([1.1, -0.1, -1.9], [2.35, -0.42, -2.3], 0.24, 0.18, A.shell);
    k.nacelle(2.4, -0.45, -0.7, -4.3, 0.38, [A.pearl, A.shell, A.night], A.gold, A.glow);
  });
  return k.finish('mason');
}
