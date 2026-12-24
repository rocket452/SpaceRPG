/**
 * Shape tools shared by the ship concepts.
 *
 * Conventions match the game: nose along +Z, up +Y, one unit is one world unit.
 * Each ship is two meshes: `hull` (one flat-shaded material, colour per face) and `glow` (unlit).
 * Glow stays unlit because ThreeCanvas resets the emissive value of every MeshStandardMaterial each frame.
 */
import * as THREE from 'three';

export type V = [number, number, number];
export type Role = 'dps' | 'tank' | 'support';

export interface ShipConcept {
  id: string;
  name: string;
  role: Role;
  series: 'starship' | 'arcade';
  /** Model type whose shield and hull radius this concept is sized for. */
  modelType: 'interceptor' | 'dreadnought' | 'support';
  pitch: string;
  colours: number[];
  build: () => THREE.Group;
}

export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mean = (p: V[]): V => p.reduce<V>((s, q) => add(s, q, 1 / p.length), [0, 0, 0]);

/** Six-sided hull slice, listed clockwise from the top-left when seen from the nose. */
export const slice = (z: number, w: number, top: number, bottom: number, flatTop = 0.5, flatBottom = 0.5, mid = 0, x = 0): V[] => [
  [x - w * flatTop, top, z], [x + w * flatTop, top, z], [x + w, mid, z],
  [x + w * flatBottom, bottom, z], [x - w * flatBottom, bottom, z], [x - w, mid, z],
];
/** Regular polygon slice around the Z axis. */
export const ngon = (z: number, r: number, n = 6, x = 0, y = 0, turn = 0): V[] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z] as V;
  });

export class Kit {
  private hull = { pos: [] as number[], col: [] as number[] };
  readonly glow = { pos: [] as number[], col: [] as number[] };
  private colour = new THREE.Color();
  /** While true, every face is also added mirrored across the ship's centre line. */
  mirror = false;

  /** Convex face, wound so that it faces away from `inside`. */
  face(points: V[], colour: number, inside: V, target = this.hull) {
    const put = (pts: V[], centre: V) => {
      for (let i = 1; i < pts.length - 1; i++) {
        const [a, b, c] = [pts[0], pts[i], pts[i + 1]];
        const n = cross(sub(b, a), sub(c, a));
        if (Math.hypot(...n) < 1e-5) continue;
        const out = dot(n, sub(mean([a, b, c]), centre)) >= 0;
        for (const p of out ? [a, b, c] : [a, c, b]) target.pos.push(...p);
        this.colour.setHex(colour);
        for (let k = 0; k < 3; k++) target.col.push(this.colour.r, this.colour.g, this.colour.b);
      }
    };
    put(points, inside);
    if (this.mirror) {
      const flip = (p: V): V => [-p[0], p[1], p[2]];
      put(points.map(flip), flip(inside));
    }
  }

  /** Skin between slices. `paint(segment, side)` picks the colour, -1 and -2 are the front and back caps. */
  loft(slices: V[][], paint: (segment: number, side: number) => number, target = this.hull) {
    const n = slices[0].length;
    for (let s = 0; s < slices.length - 1; s++) {
      const [a, b] = [slices[s], slices[s + 1]];
      const inside = mean([...a, ...b]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.face([a[i], a[j], b[j], b[i]], paint(s, i), inside, target);
      }
    }
    this.face(slices[0], paint(0, -1), mean(slices[1]), target);
    this.face(slices[slices.length - 1], paint(slices.length - 2, -2), mean(slices[slices.length - 2]), target);
  }

  /** Six-sided hull painted by side: top, upper flank, lower flank, bottom. */
  body(slices: V[][], [top, upper, lower, bottom]: number[], swap: Record<string, number> = {}) {
    const bySide = [top, upper, lower, bottom, lower, upper];
    this.loft(slices, (s, i) => swap[`${s}:${i}`] ?? swap[`${s}`] ?? (i < 0 ? lower : bySide[i]));
  }

  /** Gem-cut plate: an outline with a raised middle on both sides. Used for wings, fins and armour. */
  plate(outline: V[], thickness: number, light: number, dark: number, under = dark) {
    const c = mean(outline);
    let n: V = [0, 0, 0];
    outline.forEach((p, i) => { n = add(n, cross(sub(p, c), sub(outline[(i + 1) % outline.length], c))); });
    n = unit(n);
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    for (const [side, first, second] of [[1, light, dark], [-1, under, dark]] as const) {
      const apex = add(c, n, side * thickness);
      outline.forEach((p, i) =>
        this.face([p, outline[(i + 1) % outline.length], apex], i % 2 ? second : first, add(c, n, -side * thickness)));
    }
  }

  /** Straight prism between two points, tapering from r0 to r1. */
  bar(from: V, to: V, r0: number, r1: number, colour: number, n = 4, target = this.hull) {
    const d = unit(sub(to, from));
    const u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const w = cross(d, u);
    const ring = (c: V, r: number) => Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return add(add(c, u, Math.cos(a) * r), w, Math.sin(a) * r);
    });
    this.loft([ring(from, r0), ring(to, r1)], () => colour, target);
  }

  /** Dark nozzle with a bright core and a short faceted flame behind it. */
  engine(x: number, y: number, z: number, r: number, shell: number, hot: number, core = 0xffffff, n = 6) {
    this.loft([ngon(z + r * 0.9, r * 0.8, n, x, y), ngon(z, r, n, x, y)], () => shell);
    this.loft([ngon(z - 0.01, r * 0.78, n, x, y), ngon(z - r * 0.5, r * 0.6, n, x, y), ngon(z - r * 2.1, 0.01, n, x, y)],
      (s, i) => (s === 0 || i % 2 ? hot : core), this.glow);
  }

  light(points: V[][], colour: number) { this.loft(points, () => colour, this.glow); }
  crystal(c: V, rx: number, ry: number, rz: number, light: number, dark: number) {
    const eq: V[] = [[c[0] + rx, c[1], c[2]], [c[0], c[1], c[2] + rz], [c[0] - rx, c[1], c[2]], [c[0], c[1], c[2] - rz]];
    for (const s of [1, -1]) {
      eq.forEach((p, i) => this.face([p, eq[(i + 1) % 4], [c[0], c[1] + ry * s, c[2]]], (i + (s > 0 ? 0 : 1)) % 2 ? dark : light, c, this.glow));
    }
  }

  /**
   * Saucer: an outline in the XZ plane, stacked top to bottom as [height, scale] layers around `c`.
   * `paint(layer, side)` picks the colour, layer -1 and -2 are the top and bottom caps.
   */
  disc(c: V, outline: [number, number][], layers: [number, number][], paint: (layer: number, side: number) => number, target = this.hull) {
    const rings = layers.map(([y, s]) => outline.map(([x, z]) => [c[0] + x * s, c[1] + y, c[2] + z * s] as V));
    const inside: V = [c[0], c[1] + (layers[0][0] + layers[layers.length - 1][0]) / 2, c[2]];
    for (let l = 0; l < rings.length - 1; l++) {
      outline.forEach((_, i) => {
        const j = (i + 1) % outline.length;
        this.face([rings[l][i], rings[l][j], rings[l + 1][j], rings[l + 1][i]], paint(l, i), inside, target);
      });
    }
    this.face(rings[0], paint(-1, 0), inside, target);
    this.face(rings[rings.length - 1], paint(-2, 0), inside, target);
  }

  /** Engine pod: glowing nose cap, lit strip along the top and a short exhaust. z0 is the front. */
  nacelle(x: number, y: number, z0: number, z1: number, r: number, [light, dark, shell]: number[], cap: number, strip: number) {
    this.loft([ngon(z0, r * 0.85, 6, x, y), ngon(z0 - r * 0.7, r, 6, x, y), ngon(z1 + r, r * 0.92, 6, x, y), ngon(z1, r * 0.55, 6, x, y)],
      (s, i) => (i < 0 || s === 2 ? shell : i === 1 ? light : i === 0 || i === 2 ? light : dark));
    this.loft([ngon(z0 + r * 0.55, r * 0.35, 6, x, y), ngon(z0 + 0.01, r * 0.8, 6, x, y)], () => cap, this.glow);
    const bar = (z: number): V[] => [[x - r * 0.26, y + r * 0.8, z], [x + r * 0.26, y + r * 0.8, z], [x + r * 0.2, y + r * 0.98, z], [x - r * 0.2, y + r * 0.98, z]];
    this.loft([bar(z0 - r * 1.1), bar(z1 + r * 1.3)], () => strip, this.glow);
    this.loft([ngon(z1 - 0.01, r * 0.45, 6, x, y), ngon(z1 - r * 1.2, 0.01, 6, x, y)], (_, i) => (i % 2 ? strip : 0xffffff), this.glow);
  }

  /** Runs `make` with mirroring on. */
  both(make: () => void) { this.mirror = true; make(); this.mirror = false; }

  finish(name: string, scale = 1): THREE.Group {
    const mesh = (part: { pos: number[]; col: number[] }, material: THREE.Material, label: string) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(part.col, 3));
      g.scale(scale, scale, scale);
      g.computeVertexNormals(); // no shared vertices, so this gives one normal per face
      const m = new THREE.Mesh(g, material);
      m.name = label;
      return m;
    };
    const group = new THREE.Group();
    group.name = name;
    group.add(
      mesh(this.hull, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.05 }), 'hull'),
      mesh(this.glow, new THREE.MeshBasicMaterial({ vertexColors: true }), 'glow'),
    );
    return group;
  }
}
