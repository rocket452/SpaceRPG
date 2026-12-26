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

/** Raider: a bird in dark plumage. Narrow body, long split wings, big engines, and a claw that holds the siphon. */
export function buildMagpie() {
  const k = new Kit();
  const last = 9, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0.1, 0.6], halves([[0, 3.4], [0.34, 2.5], [0.82, 0.9], [0.95, -0.7], [0.62, -2.2], [0, -3.0]]),
    [[0.62, 0.2], [0.48, 0.55], [0.06, 1], [-0.2, 0.72], [-0.34, 0.3]],
    (l, i) => (l < 0 ? (l === -1 ? A.teal : A.night) : l === 0 ? A.night : l === 1 ? (sym(i) === 0 ? A.pearl : sym(i) < 3 ? A.night : 0x1f4a5e) : l === 2 ? A.pearl : A.shell));
  // claw with the siphon under the nose
  k.both(() => {
    k.tube([[[0.3, -0.2, 2.2], 0.2], [[0.95, -0.35, 3.1], 0.19], [[1.05, -0.35, 4.1], 0.13], [[0.55, -0.3, 4.9], 0.02]], 5, (s, i) => (s === 2 ? A.gold : i % 2 ? A.pearl : A.shell));
    // three long feathers a side, the front one longest
    k.wing([[[0.6, 0.16, 1.5], [0.6, 0.14, -0.4], 0.17], [[2.1, 0.3, 0.7], [2.0, 0.3, -0.8], 0.13], [[3.9, 0.12, -1.2], [3.6, 0.12, -2.1], 0.08], [[5.1, -0.3, -3.3], [4.9, -0.3, -3.7], 0.03]],
      (s, i) => [[A.pearl, A.shell], [A.night, 0x1f4a5e], [A.teal, A.deep]][s][i % 3 === 0 ? 0 : 1]);
    k.wing([[[0.6, 0.12, -0.5], [0.55, 0.1, -1.6], 0.12], [[1.9, 0.18, -1.3], [1.8, 0.18, -2.2], 0.1], [[3.4, 0, -3.1], [3.2, 0, -3.7], 0.03]],
      (s, i) => [[A.pearl, A.shell], [A.teal, A.deep]][s][i % 3 === 0 ? 0 : 1]);
    k.nacelle(1.12, -0.12, -0.7, -4.2, 0.42, [0x1f4a5e, A.night, A.night], A.gold, A.glow);
    // forked tail
    k.wing([[[0.2, 0.3, -1.8], [0.15, 0.3, -2.9], 0.09], [[0.55, 0.85, -3.6], [0.5, 0.85, -4.7], 0.03]], (_, i) => (i % 3 ? A.night : A.teal));
  });
  k.ball([0, -0.3, 4.0], 0.42, (r, i) => ((r + i) % 2 ? 0xe8ffff : A.glow), k.glow);
  k.lamps([[2.05, 0.46, 0.2], [-2.05, 0.46, 0.2]], 0.1, A.warm);
  return k.finish('magpie');
}

/** Siege ship: two long rails with the lance between them, and legs that lock it in place. */
export function buildHarrow() {
  const k = new Kit();
  const last = 9, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0, -2.9], halves([[0, 2.3], [1.1, 1.7], [1.65, 0.3], [1.45, -1.3], [0.8, -2.3], [0, -2.6]]),
    [[1.05, 0.28], [0.9, 0.52], [0.52, 0.8], [0, 1], [-0.46, 0.76], [-0.66, 0.36]],
    (l, i) => (l < 0 ? (l === -1 ? A.gold : A.night) : [A.pearl, i % 2 ? A.teal : A.deep, sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell, A.mist, A.night][l]));
  k.both(() => {
    // the rails
    k.loft([slice(-1.6, 0.36, 0.42, -0.42, 0.6, 0.6, 0, 0.92), slice(0.8, 0.34, 0.46, -0.4, 0.6, 0.6, 0, 0.84), slice(4.0, 0.27, 0.36, -0.32, 0.6, 0.6, 0, 0.72), slice(6.3, 0.2, 0.26, -0.24, 0.6, 0.6, 0, 0.62), slice(7.1, 0.03, 0.05, -0.05, 0.6, 0.6, 0, 0.6)],
      (s, i) => (s === 3 ? (i % 2 ? A.gold : A.amber) : i === 0 ? A.pearl : i === 1 || i === 5 ? (s === 1 ? A.teal : A.shell) : i < 0 ? A.night : A.mist));
    // folding legs
    const leg = (z: number, out: number, back: number) => {
      k.bar([1.2, 0.1, z], [out, 0.55, z + back * 0.5], 0.26, 0.2, A.shell);
      k.bar([out, 0.55, z + back * 0.5], [out + 1.0, -0.65, z + back], 0.22, 0.12, A.deep);
      k.disc([out + 1.0, -0.72, z + back], oval(0.42, 0.42, 6), [[0.14, 0.5], [0, 1], [-0.12, 0.8]], () => A.gold);
    };
    leg(-1.7, 2.3, 0.9); leg(-4.1, 2.2, -0.7);
    k.nacelle(0.95, 0.5, -3.6, -6.5, 0.4, [A.pearl, A.shell, A.night], A.gold, A.glow);
  });
  // coils around the rails, and the lance between them
  [0.4, 2.1, 3.8].forEach((z, i) => k.band(10, (j) => { const a = (j / 10) * TAU, w = 1.42 - i * 0.14, h = 0.86 - i * 0.1; const at = (g: number, dz: number): V => [Math.cos(a) * w * g, Math.sin(a) * h * g, z + dz]; return [at(1, 0.16), at(1.1, 0), at(1, -0.16), at(0.9, 0)]; }, (_, s) => (s < 2 ? A.gold : A.amber)));
  k.shard([0, 0, -0.9], [0, 0, 6.4], 0.2, [0xe8ffff, A.glow, 0xbffcff], 0.2, 0.7, 6, k.glow);
  k.engine(0, 0, -5.3, 0.4, A.night, A.glow);
  return k.finish('harrow', 0.86);
}

/** Guard ship: a thick hull that pushes a curved wall of armour ahead of it. */
export function buildRampart() {
  const k = new Kit();
  const last = 11, sym = (i: number) => Math.min(i, last - i);
  k.disc([0, 0, -1.2], halves([[0, 2.8], [1.3, 2.3], [2.2, 1.0], [2.35, -0.7], [1.8, -2.2], [0.9, -3.0], [0, -3.2]]),
    [[1.2, 0.3], [1.02, 0.55], [0.62, 0.78], [0, 1], [-0.52, 0.76], [-0.74, 0.36]],
    (l, i) => (l < 0 ? (l === -1 ? A.gold : A.night) : [A.pearl, i % 2 ? A.teal : A.deep, sym(i) === 0 ? A.gold : i % 2 ? A.pearl : A.shell, A.mist, A.night][l]));
  // the wall: five plates on an arc, with emitters between them
  const at = (a: number, r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r - 1.9];
  const wide = 0.34;
  for (let p = -2; p <= 2; p++) {
    const mid = p * 0.42, [a, b] = [mid - wide / 2, mid + wide / 2], h = 1.15 - Math.abs(p) * 0.16;
    const cut = (g: number): V[] => [at(g, 5.35, 0), at(g, 5.1, h), at(g, 4.75, h * 0.95), at(g, 4.6, 0), at(g, 4.75, -h * 0.7), at(g, 5.1, -h * 0.75)];
    k.loft([cut(a), cut(b)], (_, i) => (i < 0 ? A.night : i === 0 ? (p % 2 ? A.shell : A.pearl) : i === 5 ? A.mist : i === 1 ? A.gold : p % 2 ? A.deep : A.teal));
    if (p < 2) {
      const g = mid + 0.21, e = (d: number): V[] => [at(g + d, 5.28, 0), at(g + d, 5.05, h * 0.72), at(g + d, 4.85, 0), at(g + d, 5.05, -h * 0.5)];
      k.loft([e(-0.045), e(0.045)], () => A.glow, k.glow);
    }
  }
  k.bar([0, 0, 1.2], [0, 0, 2.9], 0.7, 0.45, A.mist, 6);
  k.both(() => {
    k.bar([1.5, 0, 0.6], [2.35, 0, 2.0], 0.45, 0.3, A.shell, 6);
    k.bar([2.0, 0.05, -0.6], [3.3, 0.05, 0.9], 0.36, 0.24, A.mist, 6);
    k.nacelle(2.75, 0.62, -0.9, -5.0, 0.48, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.nacelle(2.75, -0.55, -0.9, -4.6, 0.42, [A.shell, A.mist, A.night], A.gold, A.glow);
    k.bar([1.7, 0, -2.2], [2.75, 0.4, -2.4], 0.3, 0.22, A.deep);
    k.turret(0.95, 0.95, 0.0, 1.0, A.pearl, A.deep, A.night);
  });
  k.lamps([[0, 1.3, -0.6], [0, 1.3, -1.2], [0, 1.3, -1.8]], 0.12, A.warm);
  k.engine(0, 0, -4.1, 0.5, A.night, A.glow);
  return k.finish('rampart', 0.92);
}

/** Osprey. Recessed dark flight decks flank a raised bridge. */
export function buildOsprey() {
  const k = new Kit();
  k.disc([0, 0, 0], halves([[0, 5], [0.9, 3.1], [1.55, 1], [1.4, -2], [0.75, -3.8], [0, -4]]),
    [[1, 0.4], [0.76, 0.72], [0.28, 1], [-0.5, 0.92], [-0.94, 0.46]],
    (l, i) => l < 0 ? A.teal : [A.gold, i % 2 ? A.shell : A.pearl, A.deep, A.night][l]);
  k.disc([0, 1, -1.25], halves([[0, 1.6], [0.68, 0.3], [0.54, -1], [0, -1.5]]),
    [[0.77, 0.54], [0.54, 0.86], [0.38, 1], [-0.35, 1]], (l) => l === 1 ? A.deep : A.pearl);
  k.bar([0, 1.66, -1.6], [0, 2.4, -1.9], 0.1, 0.03, A.gold);
  k.both(() => {
    k.wing([[[0.6, 0, 2.7], [0.6, 0, -3.6], 0.44], [[2.8, -0.2, 1.8], [2.8, -0.2, -3.8], 0.22]], () => A.mist);
    k.nacelle(2.25, -0.3, 3.3, -4.6, 0.52, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.disc([2.25, 0.3, 0], halves([[0, 4], [0.79, 3.6], [0.98, -2.6], [0.77, -4], [0, -4.1]]),
      [[0.24, 0.93], [0.13, 1], [-0.55, 0.94]], (l) => l < 0 ? A.night : l === 0 ? A.gold : A.shell);
    for (const x of [1.57, 2.93]) {
      k.bar([x, 0.58, -3.5], [x, 0.58, 3.48], 0.06, 0.06, A.glow, 4, k.glow);
    }
    for (let z = -3.2; z < 3.5; z += 0.9) k.bar([2.25, 0.56, z], [2.25, 0.56, z + 0.4], 0.05, 0.05, A.warm, 4, k.glow);
    k.tube([[[3, 0, -3.8], 0.35], [[3.3, 0.65, -2.7], 0.38], [[3.3, 0.45, 1.9], 0.22], [[3, 0.4, 3.5], 0.04]], 5,
      (s, i) => s === 0 ? A.teal : i % 2 ? A.shell : A.pearl);
  });
  return k.finish('osprey');
}

/** Kestrel: twin swivelling pulse turrets straddle a long central accelerator. */
export function buildKestrel() {
  const k = new Kit();
  k.disc([0, 0, 0], halves([[0, 4.7], [0.68, 3.6], [1.35, 1.9], [1.6, -0.75], [1.1, -2.9], [0, -3.6]]),
    [[0.8, 0.35], [0.64, 0.63], [0.27, 0.97], [0, 1], [-0.35, 0.93], [-0.68, 0.53]],
    (l, i) => l < 0 ? A.night : [A.deep, i % 2 ? A.shell : A.pearl, A.gold, A.night, A.mist][l]);
  k.both(() => {
    k.wing([[[0.9, 0, 2.3], [1, 0, -2.25], 0.38], [[2.36, 0.16, 1.6], [2.42, 0, -2.1], 0.29],
      [[3.45, 0.1, -0.1], [3.12, 0.1, -1.65], 0.15]], (s,i) => i % 3 === 0 ? A.night : s ? A.shell : A.pearl);
    k.nacelle(1.68, 0, -0.15, -4.45, 0.54, [A.pearl, A.shell, A.night], A.gold, A.glow);
    k.bar([0.32, 0.8, 0.26], [0.22, 0.8, 4.4], 0.17, 0.11, A.night, 6);
    k.bar([0.75, 0.7, -1.3], [1.58, 0.6, -3.9], 0.1, 0.08, A.shell, 5);
    k.bar([2.35, 0.24, 0.54], [2.35, 0.67, 0.54], 0.48, 0.38, A.deep, 8);
  });
  k.bar([0, 0.8, 0.4], [0, 0.8, 4.9], 0.17, 0.13, A.gold, 8);
  k.ball([0, 0.61, -0.83], 0.86, (l,i) => l === 2 ? A.gold : i % 2 ? A.deep : A.night);
  const body = k.finish('kestrel');
  for (const side of [1,-1]) {
    const turret = new Kit();
    turret.ball([0, 0, 0], 0.38, (l) => l < 2 ? A.pearl : A.night);
    turret.bar([0, 0, 0], [0, 0, 1.1], 0.19, 0.1, A.mist, 6);
    turret.lamps([[0, 0, 1.1]], 0.12, A.glow);
    const pivot = turret.finish('pulse' + side);
    pivot.position.set(side * 2.35, 0.8, 0.54);
    body.add(pivot);
  }
  const lights = new Kit();
  lights.ball([0, 1.08, -0.83], 0.52, () => 0xffffff, lights.glow);
  lights.both(() => {
    lights.bar([0.34, 0.97, -0.5], [0.22, 0.93, 4.12], 0.058, 0.035, 0xffffff, 4, lights.glow);
    lights.bar([0.4, 1.0, -1], [1.66, 0.57, -4], 0.08, 0.045, 0xffffff, 4, lights.glow);
    lights.bar([0.46, 1, -0.6], [2.3, 0.57, 0.54], 0.06, 0.05, 0xffffff, 4, lights.glow);
  });
  const reactor = lights.finish('reactor').children[1];
  reactor.name = 'powerLines';
  body.add(reactor);
  return body;
}

/** Halberd: a plain hull with a torpedo tube in the bow, and one beam weapon on its back that points to both sides. */
export function buildHalberd() {
  const k = new Kit();
  k.disc([0, 0, 0], halves([[0, 4.4], [0.75, 3.7], [1.25, 1.6], [1.35, -1.2], [0.9, -3.4], [0, -3.9]]),
    [[0.72, 0.34], [0.58, 0.64], [0.22, 0.96], [0, 1], [-0.34, 0.9], [-0.6, 0.5]],
    (l, i) => l < 0 ? A.night : [A.pearl, i % 2 ? A.shell : A.pearl, A.teal, A.night, A.mist][l]);
  // The torpedo looks out of its tube
  k.bar([0, -0.1, 2.4], [0, -0.1, 4.9], 0.62, 0.5, A.deep, 8);
  k.bar([0, -0.1, 4.3], [0, -0.1, 4.6], 0.62, 0.62, A.gold, 8);
  k.ball([0, -0.1, 4.9], 0.34, (r, i) => ((r + i) % 2 ? 0xe6ffee : 0x5be58c), k.glow);
  // The beam weapon
  k.bar([0, 0.5, -0.5], [0, 1.0, -0.5], 0.85, 0.72, A.deep, 8);
  k.disc([0, 1.25, -0.5], oval(0.78, 0.6, 8), [[0.34, 0.6], [0.1, 1], [-0.28, 0.95]], (l, i) => (l < 0 ? A.pearl : i % 2 ? A.shell : A.pearl));
  k.both(() => {
    k.bar([0.4, 1.25, -0.5], [2.15, 1.25, -0.5], 0.3, 0.2, A.mist, 8);
    k.bar([1.95, 1.25, -0.5], [2.3, 1.25, -0.5], 0.3, 0.3, A.gold, 8);
    k.bar([2.3, 1.25, -0.5], [2.42, 1.25, -0.5], 0.2, 0.16, 0x3fb4ff, 8, k.glow);
    k.wing([[[0.9, 0, 0.8], [0.9, 0, -2.6], 0.3], [[2.5, -0.25, -1.2], [2.5, -0.25, -3.2], 0.18]], (_, i) => (i % 3 === 0 ? A.teal : A.pearl));
    k.nacelle(2.6, -0.25, -0.6, -4.6, 0.46, [A.pearl, A.shell, A.night], A.gold, A.glow);
  });
  return k.finish('halberd');
}
