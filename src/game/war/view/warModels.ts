/**
 * Ships and stations of the war, in the shape language of each side: the Tide Fleet is round, pale and gold like the player's ships,
 * the Cinder Fleet is dark, angular and red. Copies share their geometry and material, because there are many of them.
 */
import * as THREE from 'three';
import { A, buildMeridian, buildSolace, buildWisp } from '../../auroraFleet';
import { halves, Kit, ngon, oval, slice, type V } from '../../lowPolyKit';
import type { WarModel } from '../../../types';
import type { Side } from '../warData';

type Paint = typeof A;
const CINDER: Paint = {
  pearl: 0xd8c4b8, shell: 0x9a8a90, mist: 0x635966, teal: 0xd8413c, deep: 0x8a2233, night: 0x2c232d, gold: 0xff9a3c, amber: 0xb4581f, glow: 0xff8a4a, warm: 0xffd9a0,
};
const TAU = Math.PI * 2;
/** Paint for builders at work, the same for both. */
const HAZARD = 0xf2b632;
const CRYSTAL = [0xffffff, 0xbfeaff, 0x8fd4ff, 0xdff6ff];

/** The heroes' ships in the colours of the other side. */
export function inCinder(build: () => THREE.Group): THREE.Group {
  const own = { ...A };
  Object.assign(A, CINDER);
  try {
    return build();
  } finally {
    Object.assign(A, own);
  }
}
export const HERO_BUILDERS = { dreadnought: buildMeridian, interceptor: buildWisp, support: buildSolace };

/** The main body of a ship: a long leaf for the Tide Fleet, an arrowhead with a cut stern for the other side. */
function hull(k: Kit, p: Paint, round: boolean, long: number, wide: number, high: number, z = 0, y = 0) {
  if (round) {
    k.disc([0, y, z], halves([[0, 0.52], [0.5, 0.38], [0.9, 0.17], [1, -0.03], [0.76, -0.25], [0.36, -0.41], [0, -0.47]].map(([a, b]) => [a * wide, b * long] as [number, number])),
      [[high, 0.2], [high * 0.84, 0.44], [high * 0.5, 0.72], [0, 1], [-high * 0.46, 0.72], [-high * 0.62, 0.3]],
      (l, i) => (l === -1 ? p.gold : l < 0 ? p.night : [p.pearl, i % 2 ? p.teal : p.deep, i % 2 ? p.pearl : p.shell, p.mist, p.night][l]));
    return;
  }
  k.body([
    slice(z + long * 0.52, wide * 0.1, y + high * 0.12, y - high * 0.16, 0.6, 0.6, y), slice(z + long * 0.16, wide * 0.52, y + high * 0.62, y - high * 0.42, 0.42, 0.5, y),
    slice(z - long * 0.2, wide * 0.86, y + high, y - high * 0.55, 0.36, 0.5, y), slice(z - long * 0.44, wide * 0.62, y + high * 0.72, y - high * 0.4, 0.5, 0.6, y),
  ], [p.mist, p.shell, p.night, p.night], { '1:0': p.teal, '1:1': p.pearl, '1:5': p.pearl });
  k.both(() => k.plate([[wide * 0.3, y + 0.05, z + long * 0.22], [wide * 1.05, y - high * 0.1, z - long * 0.22], [wide * 0.98, y - high * 0.1, z - long * 0.5], [wide * 0.4, y + 0.05, z - long * 0.32]], high * 0.16, p.teal, p.deep, p.night));
}
/** A dark engine pod with a coloured band. Its flame is drawn with the effects, so that it goes out when the ship stops. */
function pod(k: Kit, p: Paint, round: boolean, x: number, y: number, z0: number, z1: number, r: number) {
  const n = round ? 6 : 4;
  const turn = round ? 0 : Math.PI / 4;
  k.loft([ngon(z0, r * 0.45, n, x, y, turn), ngon(z0 - r * 1.2, r, n, x, y, turn), ngon(z1 + r * 1.6, r, n, x, y, turn), ngon(z1, r * 0.78, n, x, y, turn)], (s, i) => (i < 0 ? p.night : s === 0 ? p.gold : s === 1 ? (i % 2 ? p.pearl : p.shell) : p.night));
}
const guns = (k: Kit, p: Paint, x: number, y: number, z: number, long: number, r: number) => {
  k.bar([x, y, z], [x, y, z + long], r, r * 0.8, p.night, 5);
  k.light([ngon(z + long + 0.04, r * 0.75, 5, x, y), ngon(z + long - 0.1, r * 0.9, 5, x, y)], p.glow);
};

type Build = (k: Kit, p: Paint, round: boolean) => void;
const SHIPS: Partial<Record<WarModel, Build>> = {
  war_flak(k, p, round) {
    SHIPS.war_frigate!(k, p, round);
    k.both(() => {
      guns(k, p, 0.7, 0.85, 0.2, 1.9, 0.21);
      guns(k, p, 1.1, 0.7, -0.4, 1.5, 0.17);
    });
  },
  war_frigate(k, p, round) {
    hull(k, p, round, 5.6, 1.05, 0.62);
    k.both(() => {
      if (round) k.wing([[[0.6, 0.05, 0.6], [0.6, 0.05, -1.3], 0.13], [[1.5, 0.2, 0.9], [1.5, 0.2, -0.6], 0.1], [[2.1, 0.55, 1.4], [2.1, 0.55, 0.4], 0.05]], (s, i) => (s ? (i % 3 ? p.amber : p.gold) : i % 3 ? p.deep : p.teal));
      else k.plate([[0.7, 0.1, 0.2], [2.4, 0.5, 1.5], [2.1, 0.4, -0.9], [0.8, 0.1, -1.6]], 0.14, p.teal, p.deep, p.night);
      guns(k, p, round ? 1.5 : 1.7, 0.16, 0.6, 1.3, 0.12);
      pod(k, p, round, 0.62, 0.05, -1, -2.7, 0.27);
    });
  },
  war_cruiser(k, p, round) {
    hull(k, p, round, 8.6, 1.7, 1);
    // The strong side: a shield-shaped bow
    if (round) {
      k.band(9, (i) => {
        const a = ((i - 4) / 4) * 1.15;
        const at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r + 0.4];
        return [at(4.4, 0), at(4.1, 0.6), at(3.7, 0), at(4.1, -0.5)];
      }, (i, s) => (i === 8 ? p.night : s < 2 ? (i % 2 ? p.gold : p.pearl) : p.mist));
    } else k.both(() => k.plate([[0.2, 0.35, 5], [2.7, 0.1, 2.6], [3.1, -0.2, 0.9], [1.1, 0.35, 2.8]], 0.26, p.pearl, p.shell, p.mist));
    k.crystal([0, 0.75, 1.9], 0.34, 0.4, 0.6, p.glow, 0xffffff);
    k.both(() => {
      k.bar([1, 0, -1.2], [2.5, 0.25, -1.8], 0.24, 0.2, p.shell);
      pod(k, p, round, 2.6, 0.28, 0.2, -4.1, 0.46);
    });
    k.block(0, -0.4, -2, 0.55, 1.6, 0.8, [p.pearl, p.shell, p.mist, p.night]);
  },
  war_bombard(k, p, round) {
    // Two hulls that carry one long launching tube
    k.both(() => {
      k.body([slice(3.2, 0.5, 0.35, -0.35, 0.6, 0.6, 0, 1.55), slice(1, 0.85, 0.65, -0.55, 0.6, 0.6, 0, 1.6), slice(-2.6, 0.85, 0.65, -0.55, 0.6, 0.6, 0, 1.6), slice(-3.6, 0.55, 0.4, -0.4, 0.6, 0.6, 0, 1.55)], [p.pearl, p.shell, p.mist, p.night], { '1:0': p.teal });
      pod(k, p, round, 1.6, 0.05, -2.6, -4.5, 0.42);
      k.bar([1, 0.1, 1.4], [0.4, 0.4, 1.4], 0.2, 0.2, p.night);
      k.bar([1, 0.1, -1.6], [0.4, 0.4, -1.6], 0.2, 0.2, p.night);
    });
    const n = round ? 8 : 6;
    k.loft([ngon(5, 0.62, n, 0, 0.5), ngon(4.4, 0.8, n, 0, 0.5), ngon(-1.6, 0.72, n, 0, 0.5), ngon(-2.6, 0.45, n, 0, 0.5)], (s, i) => (i < 0 ? p.night : s === 0 ? p.gold : i % 2 ? p.shell : p.mist));
    for (const z of [3, 1.2, -0.6]) k.loft([ngon(z + 0.16, 0.86, n, 0, 0.5), ngon(z - 0.16, 0.86, n, 0, 0.5)], () => p.deep);
    k.light([ngon(5.06, 0.44, n, 0, 0.5), ngon(4.9, 0.5, n, 0, 0.5)], p.glow);
  },
  war_battleship(k, p, round) {
    hull(k, p, round, 17, 3.1, 1.7);
    k.block(0, 1.2, -4.6, 1.3, 2.9, 1.2, [p.pearl, p.shell, p.mist, p.night], 0.7);
    k.block(0, -1.2, -3.4, 0.7, 3.9, 2.6, [p.gold, p.teal, p.deep, p.night], 0.4);
    k.lamps([-0.6, 0.6].flatMap((x) => [0.2, -0.8, -1.8, -2.8].map((z) => [x * 1.5, 2.5, z] as V)), 0.12, p.warm);
    k.both(() => {
      // The batteries of its broadside
      k.block(3.3, 4, -4.2, 0.8, 0.95, -0.5, [p.shell, p.teal, p.deep, p.night], 0.6);
      for (const z of [2.8, 1, -0.8, -2.6]) {
        k.disc([3.4, 0.95, z], oval(0.62, 0.62, round ? 8 : 6), [[0.42, 0.6], [0, 1]], (_, i) => (i % 2 ? p.pearl : p.shell));
        k.bar([3.7, 1.18, z + 0.18], [5, 1.24, z + 0.18], 0.12, 0.1, p.night, 5);
        k.bar([3.7, 1.18, z - 0.18], [5, 1.24, z - 0.18], 0.12, 0.1, p.night, 5);
      }
      pod(k, p, round, 2.5, -0.5, -3.4, -8.6, 0.85);
      if (round) k.wing([[[2, 0.2, -4.2], [1.6, 0.2, -7], 0.24], [[4.3, 1.4, -6.2], [4, 1.4, -8.2], 0.14]], (_, i) => (i % 3 ? p.amber : p.gold));
      else k.plate([[1.4, 0.8, -4.4], [4.6, 2.6, -7.2], [4.2, 2.4, -9.2], [1.6, 0.8, -7]], 0.3, p.teal, p.deep, p.night);
    });
    k.crystal([0, 0.7, 6.4], 0.5, 0.5, 0.95, p.glow, 0xffffff);
  },
  war_drone(k, p, round) {
    // A small dart with its gun in the nose
    k.body([slice(1.9, 0.12, 0.12, -0.1, 0.6, 0.6), slice(0.5, 0.5, 0.36, -0.28), slice(-0.9, 0.62, 0.4, -0.32), slice(-1.5, 0.36, 0.26, -0.22)], [p.pearl, p.gold, p.mist, p.night], { '1:0': p.gold });
    k.both(() => {
      k.plate([[0.4, 0.05, 0.4], [1.9, round ? 0.35 : 0.1, -0.5], [1.7, round ? 0.35 : 0.1, -1.5], [0.5, 0.05, -1.1]], 0.1, p.gold, p.teal, p.night);
      pod(k, p, round, 0.42, 0.02, -0.7, -1.9, 0.2);
    });
  },
  war_miner(k, p, round) {
    k.body([slice(1.6, 0.8, 0.5, -0.5), slice(0.9, 1.05, 0.8, -0.6), slice(-0.3, 1, 0.75, -0.6), slice(-1, 0.6, 0.5, -0.45)], [p.pearl, p.teal, p.deep, p.night]);
    k.both(() => {
      // A claw to cut with
      k.bar([0.7, -0.05, 1.3], [1.1, -0.1, 2.3], 0.16, 0.13, p.mist);
      k.bar([1.1, -0.1, 2.3], [0.4, -0.15, 3.1], 0.14, 0.05, p.gold);
      pod(k, p, round, 1.25, 0.1, -0.2, -2.4, 0.32);
    });
    // The open hold
    k.block(0, -0.9, -2.9, 0.85, -0.2, -0.65, [p.mist, p.shell, p.night, p.night], 0.15);
  },
  war_builder(k, p, round) {
    k.body([slice(1.9, 0.6, 0.45, -0.4), slice(1, 0.95, 0.8, -0.6), slice(-1.6, 0.95, 0.8, -0.6), slice(-2.3, 0.6, 0.5, -0.4)], [HAZARD, p.pearl, p.mist, p.night], { '1:0': HAZARD });
    k.both(() => {
      k.tube([[[0.9, 0.3, 0.8], 0.2], [[1.9, 0.7, 1.4], 0.16], [[1.7, 0.5, 2.7], 0.12], [[1, 0.2, 3.4], 0.05]], 4, (s) => (s % 2 ? p.night : HAZARD));
      pod(k, p, round, 1.2, -0.1, -0.6, -2.8, 0.34);
    });
    k.truss(0, 1.15, -2, 1, 0.35, 0.25, 4, p.shell, p.night);
    k.lamps([[0.5, 0.85, 1.2], [-0.5, 0.85, 1.2]], 0.13, p.warm);
  },
  war_tender(k, p, round) {
    const n = round ? 12 : 6;
    k.band(n, (i) => {
      const a = (i / n) * TAU;
      const at = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r * 1.2];
      return [at(2.7, 0), at(2.4, 0.42), at(1.9, 0.1), at(2.3, -0.4)];
    }, (i, s) => (s === 0 ? (i % 2 ? p.pearl : p.shell) : s === 1 ? p.teal : p.night));
    k.ball([0, 0.1, 0], 0.85, (r, i) => ((r + i) % 2 ? 0xd9ffe9 : 0x7dffb0), k.glow, round ? 8 : 6, round ? 6 : 4);
    k.bar([0, 0, 0.7], [0, 0, 2.5], 0.16, 0.16, p.shell);
    k.bar([0, 0, -0.7], [0, 0, -2.5], 0.16, 0.16, p.shell);
    k.both(() => {
      k.bar([0.7, 0, 0], [2, 0, 0], 0.16, 0.16, p.shell);
      pod(k, p, round, 1.5, 0, -1.6, -3.9, 0.36);
    });
  },
};
/** Where the flames of each ship begin, and how wide they are. */
export const WAR_ENGINES = {
  war_flak: { nozzles: [[0.62, 0.05, -2.7], [-0.62, 0.05, -2.7]], width: 0.34 },
  war_frigate: { nozzles: [[0.62, 0.05, -2.7], [-0.62, 0.05, -2.7]], width: 0.34 },
  war_cruiser: { nozzles: [[2.6, 0.28, -4.1], [-2.6, 0.28, -4.1]], width: 0.52 },
  war_bombard: { nozzles: [[1.6, 0.05, -4.5], [-1.6, 0.05, -4.5]], width: 0.48 },
  war_battleship: { nozzles: [[2.5, -0.5, -8.6], [-2.5, -0.5, -8.6]], width: 0.95 },
  war_miner: { nozzles: [[1.25, 0.1, -2.4], [-1.25, 0.1, -2.4]], width: 0.32 },
  war_drone: { nozzles: [[0.42, 0.02, -1.9], [-0.42, 0.02, -1.9]], width: 0.26 },
  war_builder: { nozzles: [[1.2, -0.1, -2.8], [-1.2, -0.1, -2.8]], width: 0.34 },
  war_tender: { nozzles: [[1.5, 0, -3.9], [-1.5, 0, -3.9]], width: 0.4 },
} satisfies Partial<Record<WarModel, { nozzles: [number, number, number][]; width: number }>>;

// ---------------------------------------------------------------- Stations

const around = (n: number, make: (sin: number, cos: number, i: number) => void, turn = 0) => {
  for (let i = 0; i < n; i++) make(Math.sin((i / n) * TAU + turn), Math.cos((i / n) * TAU + turn), i);
};
/** A platform to build on, round or six-sided. */
function pad(k: Kit, p: Paint, round: boolean, at: V, r: number, high: number) {
  k.disc(at, oval(r, r, round ? 14 : 6), [[high, 0.74], [high * 0.55, 0.96], [0, 1], [-high * 1.3, 0.55]], (l, i) => (l === -1 ? p.mist : l < 0 ? p.night : l === 0 ? (i % 2 ? p.pearl : p.shell) : l === 1 ? p.gold : p.night));
}
/** Ring around a station. */
function ring(k: Kit, p: Paint, round: boolean, r: number, w: number, h: number, y: number, light = true) {
  const n = round ? 28 : 6;
  const turn = round ? 0 : Math.PI / 6;
  const cut = (out: number, wide: number, high: number, up: number) => (i: number): V[] => {
    const a = (i / n) * TAU + turn;
    const at = (o: number, v: number): V => [Math.sin(a) * (out + o), up + v, Math.cos(a) * (out + o)];
    return [at(wide, 0), at(wide * 0.5, high), at(-wide * 0.5, high), at(-wide, 0), at(0, -high * 1.1)];
  };
  k.band(n, cut(r, w, h, y), (i, s) => (s === 1 ? (round ? (i % 7 === 0 ? p.gold : i % 2 ? p.pearl : p.shell) : i % 2 ? p.teal : p.deep) : s < 3 ? p.mist : p.night));
  if (light) k.band(n, cut(r, w * 0.22, h * 0.3, y + h * 1.02), () => p.glow, k.glow);
}

const STATIONS: Partial<Record<WarModel, Build>> = {
  war_command(k, p, round) {
    ring(k, p, round, 20, 1.9, 1.1, -3);
    pad(k, p, round, [0, -3, 0], 10.5, 2.4);
    if (round) {
      k.disc([0, -0.6, 0], oval(6.4, 6.4, 14), [[6.4, 0.16], [5.6, 0.46], [3.6, 0.8], [0, 1]], (l, i) => (l === -1 ? p.gold : l === 0 ? (i % 2 ? p.teal : p.deep) : l === 1 ? (i % 2 ? p.pearl : p.shell) : p.mist));
      k.bar([0, 5.4, 0], [0, 12, 0], 0.7, 0.2, p.shell, 6);
      k.shard([0, 9.6, 0], [0, 15, 0], 0.95, [p.glow, 0xffffff, p.teal], 0.35, 0.6, 6, k.glow);
    } else {
      k.disc([0, -0.6, 0], ngon(0, 7, 6).map(([x, y]) => [x, y] as [number, number]), [[8, 0.18], [4.6, 0.52], [4.2, 0.74], [0, 1]], (l, i) => (l === -1 ? p.gold : l === 1 ? p.gold : i % 2 ? p.teal : p.deep));
      around(3, (s, c) => k.shard([s * 3.4, 2, c * 3.4], [s * 6.2, 13.5, c * 6.2], 1, [p.mist, p.shell, p.night], 0.25, 0.5, 4), 0.5);
      k.shard([0, 5.5, 0], [0, 13, 0], 1.1, [p.glow, 0xffd9a0, p.teal], 0.4, 0.6, 4, k.glow);
    }
    around(round ? 4 : 6, (s, c, i) => {
      k.bar([s * 9, -3, c * 9], [s * 19, -3, c * 19], 1.1, 0.85, i % 2 ? p.shell : p.mist, 6);
      k.disc([s * 20, -1.6, c * 20], oval(2.6, 2.6, round ? 8 : 6), [[1.6, 0.55], [0.5, 1], [-1.2, 0.8]], (l, j) => (l === -1 ? p.gold : j % 2 ? p.pearl : p.shell));
      k.lamps([[s * 13, -1.8, c * 13], [s * 16, -1.9, c * 16]], 0.4, p.warm);
    }, round ? Math.PI / 4 : Math.PI / 6);
  },
  war_refinery(k, p, round) {
    pad(k, p, round, [0, -2.4, 0], 6.4, 1.4);
    // Tanks that glow with what is in them
    around(3, (s, c) => {
      const at: V = [s * 6.6, 0.6, c * 6.6];
      k.ball(at, 2.7, (r, i) => ((r + i) % 3 ? CRYSTAL[(r + i) % 4] : 0x5fc4ff), k.glow, round ? 8 : 6, round ? 6 : 4);
      k.band(round ? 10 : 6, (i) => {
        const a = (i / (round ? 10 : 6)) * TAU;
        const v = (r: number, y: number): V => [at[0] + Math.sin(a) * r, at[1] + y, at[2] + Math.cos(a) * r];
        return [v(3.2, -0.5), v(3.2, 0.5), v(2.5, 0.5), v(2.5, -0.5)];
      }, (i, j) => (j === 1 ? p.gold : i % 2 ? p.pearl : p.shell));
      k.bar([s * 2, 0.2, c * 2], [s * 4.4, 0.5, c * 4.4], 0.7, 0.6, p.mist, 6);
    });
    k.disc([0, -1, 0], oval(2.8, 2.8, round ? 10 : 6), [[6.2, 0.3], [4.6, 0.6], [2, 0.8], [0, 1]], (l, i) => (l === -1 ? p.gold : l === 1 ? (i % 2 ? p.teal : p.deep) : i % 2 ? p.pearl : p.shell));
    around(3, (s, c) => {
      k.bar([s * 5, -2.4, c * 5], [s * 10.5, -2.4, c * 10.5], 0.55, 0.45, p.shell, 5);
      k.disc([s * 11, -2.2, c * 11], oval(1.5, 1.5, 6), [[0.5, 0.8], [0, 1], [-0.6, 0.6]], (l) => (l === -1 ? p.deep : p.mist));
      k.lamps([[s * 11, -1.6, c * 11]], 0.45, p.warm);
    }, Math.PI / 3);
  },
  war_shipyard(k, p, round) {
    // Two halls with a slip between them, bridged by arches
    k.both(() => {
      k.block(9.5, 11, -10, 2.4, 2.6, -2.6, [p.pearl, p.teal, p.mist, p.night], 1.6);
      k.block(9.5, 6, -5, 1.5, 4.2, 2.4, [p.gold, p.shell, p.mist, p.night], 0.8);
      k.lamps([-7, -4, -1, 2, 5, 8].map((z) => [8.1, 2.45, z] as V), 0.4, p.warm);
      k.bar([7.6, -1.4, 9], [2.4, -2.2, 9], 0.45, 0.3, p.shell);
      k.bar([7.6, -1.4, 0], [2.4, -2.2, 0], 0.45, 0.3, p.shell);
    });
    for (const z of [7.5, -1, -8.5]) {
      if (round) k.tube([[[9, 2.2, z], 0.7], [[6.6, 5.6, z], 0.62], [[0, 7.4, z], 0.6], [[-6.6, 5.6, z], 0.62], [[-9, 2.2, z], 0.7]], 5, (_, i) => (i % 2 ? p.gold : p.shell));
      else {
        k.bar([9, 2, z], [6, 7, z], 0.7, 0.6, p.shell);
        k.bar([-9, 2, z], [-6, 7, z], 0.7, 0.6, p.shell);
        k.bar([-6.4, 7, z], [6.4, 7, z], 0.65, 0.65, p.teal);
      }
    }
    k.truss(0, 6.6, -8, 7.5, 0.7, 0.5, 6, p.mist, p.night);
    // The back wall, with a row of light
    k.block(0, -9.2, -10.6, 7.8, 2.3, -1.8, [p.gold, p.shell, p.mist, p.night], 0.5);
    k.lamps([-5, -3, -1, 1, 3, 5].map((x) => [x, 2.4, -9.8] as V), 0.4, p.glow);
  },
  war_drydock(k, p, round) {
    k.both(() => {
      k.block(13, 15, -14, 2.6, 4.4, -3.4, [p.pearl, p.shell, p.deep, p.night], 2);
      k.block(13, 9, -9, 1.6, 6.4, 4, [p.teal, p.gold, p.mist, p.night], 1);
      k.lamps([-11, -7, -3, 1, 5, 9, 12].map((z) => [11.2, 4.2, z] as V), 0.5, p.warm);
      for (const z of [10, 0, -10]) k.bar([10.6, -1.6, z], [4.4, -2.6, z], 0.7, 0.4, p.shell);
    });
    for (const z of [11.5, 4, -4, -11.5]) {
      if (round) k.tube([[[12.4, 4, z], 1], [[9, 8.8, z], 0.9], [[0, 11, z], 0.85], [[-9, 8.8, z], 0.9], [[-12.4, 4, z], 1]], 5, (_, i) => (i % 2 ? p.gold : p.pearl));
      else {
        k.bar([12.6, 4, z], [8, 10.4, z], 1, 0.9, p.shell);
        k.bar([-12.6, 4, z], [-8, 10.4, z], 1, 0.9, p.shell);
        k.bar([-8.6, 10.4, z], [8.6, 10.4, z], 0.95, 0.95, p.deep);
      }
    }
    k.truss(0, 9.8, -11, 11, 1.1, 0.7, 8, p.mist, p.night);
    k.body([slice(-13, 7, 5, -3), slice(-15, 6, 4, -2.4)], [p.shell, p.teal, p.deep, p.night]);
  },
  war_lab(k, p, round) {
    pad(k, p, round, [0, -2.6, 0], 6, 1.5);
    k.bar([0, -1.6, 0], [0, 3.4, 0], 1.6, 0.8, p.shell, 6);
    k.ball([0, 5, 0], 2.6, (r, i) => ((r + i) % 2 ? 0xd4c4ff : 0x9b7dff), k.glow, round ? 10 : 6, round ? 8 : 4);
    ring(k, p, round, 4.6, 0.6, 0.45, 5, false);
    around(3, (s, c) => {
      k.bar([s * 4, -2.4, c * 4], [s * 8, -1.6, c * 8], 0.55, 0.45, p.mist, 5);
      k.bar([s * 8.4, -1.8, c * 8.4], [s * 8.4, 3.6, c * 8.4], 0.4, 0.22, p.shell, 5);
      k.disc([s * 8.4, 3.6, c * 8.4], oval(1.5, 1.5, 8), [[0.9, 1], [0, 0.25]], (l, i) => (l === -1 ? p.deep : i % 2 ? p.gold : p.pearl));
    });
  },
};

function turret(p: Paint, round: boolean): { base: Kit; head: Kit } {
  const base = new Kit();
  pad(base, p, round, [0, -1.6, 0], 3.4, 1.1);
  around(3, (s, c) => {
    base.bar([s * 2.4, -1.8, c * 2.4], [s * 4.9, -2.8, c * 4.9], 0.42, 0.24, p.shell, 5);
    base.lamps([[s * 3.4, -1, c * 3.4]], 0.24, p.glow);
  });
  const head = new Kit();
  head.disc([0, -0.5, 0], oval(2, 2.3, round ? 10 : 6), [[1.9, 0.42], [1.4, 0.8], [0, 1]], (l, i) => (l === -1 ? p.gold : l === 0 ? (i % 2 ? p.pearl : p.shell) : i % 2 ? p.teal : p.deep));
  for (const x of [-0.95, 0, 0.95]) {
    head.bar([x, 0.55, 1.2], [x, 0.62, 4.6 - Math.abs(x) * 0.5], 0.27, 0.2, p.night, 6);
    head.light([ngon(4.66 - Math.abs(x) * 0.5, 0.17, 6, x, 0.62), ngon(4.4 - Math.abs(x) * 0.5, 0.2, 6, x, 0.62)], p.glow);
  }
  return { base, head };
}

const skin = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.05 });
const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
const templates = new Map<string, THREE.Group>();

/** One set of geometry and materials for all copies, so nobody may throw them away. */
function share(kit: Kit, name: string): THREE.Group {
  const group = kit.finish(name);
  group.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    (mesh.material as THREE.Material).dispose();
    mesh.material = mesh.name === 'glow' ? shine : skin;
    mesh.userData.shared = true;
  });
  // Nothing to draw, no draw call
  group.children.filter((child) => !(child as THREE.Mesh).geometry.getAttribute('position')?.count).forEach((child) => group.remove(child));
  return group;
}

function template(model: WarModel, side: Side): THREE.Group {
  const key = `${model}_${side}`;
  const known = templates.get(key);
  if (known) return known;
  const [p, round] = [side === 'tide' ? { ...A } : CINDER, side === 'tide'];
  let group: THREE.Group;
  if (model === 'war_turret') {
    const { base, head } = turret(p, round);
    group = share(base, key);
    const top = share(head, 'head');
    group.add(top);
  } else {
    const kit = new Kit();
    (SHIPS[model] ?? STATIONS[model])!(kit, p, round);
    group = share(kit, key);
    if (model === 'war_miner') {
      const cargo = new Kit();
      cargo.shard([0, -0.3, -1.3], [0.1, 1.3, -1.5], 0.42, CRYSTAL, 0.4, 0.7, 5, cargo.glow);
      cargo.shard([0.3, -0.3, -2], [0.75, 0.95, -2.2], 0.34, CRYSTAL, 0.4, 0.7, 5, cargo.glow);
      cargo.shard([-0.3, -0.3, -2.1], [-0.7, 1.05, -2.5], 0.36, CRYSTAL, 0.4, 0.7, 5, cargo.glow);
      group.add(share(cargo, 'cargo'));
    }
  }
  templates.set(key, group);
  return group;
}
export const buildWarModel = (model: WarModel, side: Side): THREE.Group => template(model, side).clone();
