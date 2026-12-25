/**
 * Shape tools for low-poly ships, shared by the fleet in the game and the concepts in concepts/low-poly-ships.
 *
 * Conventions: nose along +Z, up +Y, one unit is one world unit.
 * Each ship is two meshes: `hull` (one flat-shaded material, colour per face) and `glow` (unlit).
 * Glow stays unlit because ThreeCanvas resets the emissive value of every MeshStandardMaterial each frame.
 * Flames of engines are part of the glow. `group.userData.thrust.value` sets their size: 1 is full, 0 hides them in the nozzle.
 */
import * as THREE from 'three';

export type V = [number, number, number];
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

/** Deck outline: a polygon on an ellipse, as [x, z] points. */
export const oval = (rx: number, rz: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * rz]; });
/** Closed deck outline from its starboard half, listed nose to tail. */
export const halves = (half: [number, number][]): [number, number][] =>
  [...half, ...half.filter(([x]) => x > 0).reverse().map(([x, z]) => [-x, z] as [number, number])];

export class Kit {
  private hull = { pos: [] as number[], col: [] as number[] };
  readonly glow = { pos: [] as number[], col: [] as number[] };
  /** For each corner of the glow the way to the nozzle, for flames only. */
  private readonly toNozzle: number[] = [];
  private nozzle: V | null = null;
  private colour = new THREE.Color();
  /** While true, every face is also added mirrored across the ship's centre line. */
  mirror = false;

  /** Convex face, wound so that it faces away from `inside`. */
  face(points: V[], colour: number, inside: V, target = this.hull) {
    const put = (pts: V[], centre: V, nozzle: V | null) => {
      for (let i = 1; i < pts.length - 1; i++) {
        const [a, b, c] = [pts[0], pts[i], pts[i + 1]];
        const n = cross(sub(b, a), sub(c, a));
        if (Math.hypot(...n) < 1e-5) continue;
        const out = dot(n, sub(mean([a, b, c]), centre)) >= 0;
        for (const p of out ? [a, b, c] : [a, c, b]) {
          target.pos.push(...p);
          if (target === this.glow) this.toNozzle.push(...(nozzle ? sub(nozzle, p) : [0, 0, 0]));
        }
        this.colour.setHex(colour);
        for (let k = 0; k < 3; k++) target.col.push(this.colour.r, this.colour.g, this.colour.b);
      }
    };
    put(points, inside, this.nozzle);
    if (this.mirror) {
      const flip = (p: V): V => [-p[0], p[1], p[2]];
      put(points.map(flip), flip(inside), this.nozzle && flip(this.nozzle));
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
    this.flame([x, y, z], [ngon(z - 0.01, r * 0.78, n, x, y), ngon(z - r * 0.5, r * 0.6, n, x, y), ngon(z - r * 2.1, 0.01, n, x, y)],
      (s, i) => (s === 0 || i % 2 ? hot : core));
  }

  /** Glow that goes back into its nozzle when the engine is off. */
  private flame(nozzle: V, slices: V[][], paint: (segment: number, side: number) => number) {
    this.nozzle = nozzle;
    this.loft(slices, paint, this.glow);
    this.nozzle = null;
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
    this.flame([x, y, z1], [ngon(z1 - 0.01, r * 0.45, 6, x, y), ngon(z1 - r * 1.2, 0.01, 6, x, y)], (_, i) => (i % 2 ? strip : 0xffffff));
  }

  /**
   * Curved wing, root to tip. A station is [leading edge, trailing edge, half thickness].
   * Paint sides: 0 front top, 1 rear top, 2 rear underside, 3 front underside.
   */
  wing(stations: [V, V, number][], paint: (segment: number, side: number) => number) {
    let up: V = [0, 1, 0];
    this.loft(stations.map(([lead, trail, t], i) => {
      const a = stations[Math.max(0, i - 1)], b = stations[Math.min(stations.length - 1, i + 1)];
      let n = unit(cross(sub(trail, lead), sub(b[0], a[0])));
      if (dot(n, up) < 0) n = [-n[0], -n[1], -n[2]];
      up = n;
      const m = mix(lead, trail, 0.38);
      return [lead, add(m, n, t), trail, add(m, n, -t)];
    }), paint);
  }

  /** Tapering tube along a path of [point, radius]. `flat` squashes it. */
  tube(path: [V, number][], n: number, paint: (segment: number, side: number) => number, { flat = 1, side = undefined as V | undefined, target = this.hull } = {}) {
    this.loft(path.map(([p, radius], i) => {
      const d = unit(sub(path[Math.min(i + 1, path.length - 1)][0], path[Math.max(i - 1, 0)][0]));
      const u = side ?? unit(cross(Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], d));
      const w = cross(d, u);
      return Array.from({ length: n }, (_, j) => {
        const a = ((j + 0.5) / n) * Math.PI * 2;
        return add(add(p, u, Math.cos(a) * radius), w, Math.sin(a) * radius * flat);
      });
    }), paint, target);
  }

  /** Joins cross-sections into a band, closed into a loop by default. */
  band(count: number, cut: (i: number) => V[], paint: (segment: number, side: number) => number, target = this.hull) {
    for (let i = 0; i < count; i++) {
      const [a, b] = [cut(i), cut((i + 1) % count)];
      const inside = mean([...a, ...b]);
      a.forEach((_, s) => { const t = (s + 1) % a.length; this.face([a[s], a[t], b[t], b[s]], paint(i, s), inside, target); });
    }
  }

  /** Faceted ball. Ring 0 is at the nose. */
  ball(c: V, r: number, paint: (ring: number, side: number) => number, target = this.hull, n = 8, rings = 6) {
    this.loft(Array.from({ length: rings + 1 }, (_, i) => {
      const a = (i / rings) * Math.PI;
      return ngon(c[2] + Math.cos(a) * r, Math.max(0.01, Math.sin(a) * r), n, c[0], c[1], Math.PI / n);
    }), paint, target);
  }

  /** Double-ended crystal. Widest between fractions `a` and `b` of its length. */
  shard(from: V, to: V, r: number, colours: number[], a = 0.3, b = 0.6, n = 6, target = this.hull) {
    this.tube([[from, 0.01], [mix(from, to, a), r], [mix(from, to, b), r * 0.86], [to, 0.01]], n, (s, i) => colours[(i + s) % colours.length], { target });
  }

  /** Six-sided armour block between two depths, centred on x. */
  block(x: number, z0: number, z1: number, w: number, top: number, bottom: number, colours: number[], bevel = 0.25) {
    this.body([slice(z0 + bevel, w * 0.7, top * 0.8, bottom * 0.8, 0.7, 0.7, (top + bottom) / 2, x), slice(z0, w, top, bottom, 0.7, 0.7, (top + bottom) / 2, x),
      slice(z1, w, top, bottom, 0.7, 0.7, (top + bottom) / 2, x), slice(z1 - bevel, w * 0.7, top * 0.8, bottom * 0.8, 0.7, 0.7, (top + bottom) / 2, x)], colours);
  }

  /** Open girder along Z: four rails with cross-bracing. */
  truss(x: number, y: number, z0: number, z1: number, w: number, h: number, cells: number, colour: number, brace: number) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.bar([x + sx * w, y + sy * h, z0], [x + sx * w, y + sy * h, z1], 0.09, 0.09, colour);
    for (let c = 0; c < cells; c++) {
      const a = z0 + ((z1 - z0) * c) / cells, b = z0 + ((z1 - z0) * (c + 1)) / cells, f = c % 2 ? 1 : -1;
      this.bar([x - f * w, y + h, a], [x + f * w, y + h, b], 0.055, 0.055, brace);
      for (const sx of [-1, 1]) this.bar([x + sx * w, y - f * h, a], [x + sx * w, y + f * h, b], 0.055, 0.055, brace);
    }
  }

  /** Low six-sided gun turret with twin barrels pointing forward. */
  turret(x: number, y: number, z: number, s: number, light: number, dark: number, gun: number) {
    this.disc([x, y, z], ngon(0, 1, 6).map(([a, b]) => [a * 0.32 * s, b * 0.38 * s] as [number, number]), [[0.26 * s, 0.6], [0, 1]], (_, i) => (i % 2 ? light : dark));
    for (const dx of [-0.1 * s, 0.1 * s]) this.bar([x + dx, y + 0.16 * s, z + 0.2 * s], [x + dx, y + 0.2 * s, z + s], 0.06 * s, 0.045 * s, gun);
  }

  /** Small flat lights facing up, for markings and running lights. */
  lamps(points: V[], size: number, colour: number) {
    for (const [x, y, z] of points) this.face([[x - size, y, z], [x, y, z + size], [x + size, y, z], [x, y, z - size]], colour, [x, y - 1, z], this.glow);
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
    if (this.toNozzle.some((part) => part !== 0)) {
      const { geometry, material } = group.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      const thrust = { value: 1 };
      geometry.setAttribute('toNozzle', new THREE.Float32BufferAttribute(this.toNozzle.map((part) => part * scale), 3));
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uThrust = thrust;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 toNozzle;\nuniform float uThrust;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += toNozzle * (1.0 - uThrust);');
      };
      group.userData.thrust = thrust;
    }
    return group;
  }
}
