/**
 * Original low-poly ship concepts. Nothing in the game uses these yet.
 *
 * Conventions match the game: nose along +Z, up +Y, one unit is one world unit.
 * Each ship is two meshes: `hull` (one flat-shaded material, colour per face) and `glow` (unlit).
 * Glow stays unlit because ThreeCanvas resets the emissive value of every MeshStandardMaterial each frame.
 */
import * as THREE from 'three';

type V = [number, number, number];
type Role = 'dps' | 'tank' | 'support';

export interface ShipConcept {
  id: string;
  name: string;
  role: Role;
  /** Model type whose shield and hull radius this concept is sized for. */
  modelType: 'interceptor' | 'dreadnought' | 'support';
  pitch: string;
  colours: number[];
  build: () => THREE.Group;
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mean = (p: V[]): V => p.reduce<V>((s, q) => add(s, q, 1 / p.length), [0, 0, 0]);

/** Six-sided hull slice, listed clockwise from the top-left when seen from the nose. */
const slice = (z: number, w: number, top: number, bottom: number, flatTop = 0.5, flatBottom = 0.5, mid = 0, x = 0): V[] => [
  [x - w * flatTop, top, z], [x + w * flatTop, top, z], [x + w, mid, z],
  [x + w * flatBottom, bottom, z], [x - w * flatBottom, bottom, z], [x - w, mid, z],
];
/** Regular polygon slice around the Z axis. */
const ngon = (z: number, r: number, n = 6, x = 0, y = 0, turn = 0): V[] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z] as V;
  });

class Kit {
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

// ---------------------------------------------------------------- Strike ships

function kestrel() {
  const k = new Kit();
  const [ivory, bone, grey, slate, flame, rust, glass, sky] = [0xf4efe2, 0xd9d2c0, 0x9aa0a6, 0x3a4350, 0xff5b1f, 0xc43c0e, 0x15405c, 0x5cc6f2];
  k.body([
    slice(4.1, 0.06, 0.02, -0.06), slice(2.4, 0.42, 0.26, -0.2), slice(0.7, 0.72, 0.5, -0.36),
    slice(-1.2, 0.8, 0.55, -0.42), slice(-2.6, 0.5, 0.38, -0.24),
  ], [ivory, bone, grey, slate], { '0:0': flame, '0:1': flame, '0:5': flame, '0:2': rust, '0:4': rust });
  // canopy
  k.body([slice(1.9, 0.12, 0.36, 0.2), slice(1.1, 0.34, 0.8, 0.3), slice(0.0, 0.3, 0.82, 0.4), slice(-1.0, 0.1, 0.56, 0.45)],
    [sky, glass, glass, glass], { '2:0': bone, '2:1': grey, '2:5': grey });
  k.both(() => {
    // forward-swept wings: the tips sit ahead of the roots
    k.plate([[0.6, 0.02, 0.1], [2.5, 0.16, 1.5], [2.5, 0.16, 0.5], [0.6, 0.02, -2.0]], 0.17, ivory, bone);
    k.plate([[2.5, 0.16, 1.5], [3.5, 0.26, 2.3], [3.5, 0.26, 1.7], [2.5, 0.16, 0.5]], 0.09, flame, rust);
    k.bar([3.5, 0.26, 1.4], [3.5, 0.26, 3.3], 0.13, 0.05, slate);
    // intakes and canted tails
    k.body([slice(1.0, 0.24, 0.24, -0.22, 0.8, 0.8, 0, 0.98), slice(-2.2, 0.36, 0.32, -0.28, 0.7, 0.7, 0, 0.98)], [bone, grey, slate, slate], { '0:-1': 0x11161d });
    k.plate([[0.95, 0.25, -0.9], [1.65, 1.75, -2.5], [1.68, 1.75, -3.1], [1.0, 0.25, -2.3]], 0.08, flame, rust);
    k.engine(0.98, 0.02, -2.3, 0.36, slate, 0xffb02e);
  });
  return k.finish('kestrel', 0.88);
}

function stingray() {
  const k = new Kit();
  const [aqua, teal, deep, navy, pale, sun, amber] = [0x37e0cf, 0x13a89e, 0x0c6f78, 0x17324d, 0xd9fbf3, 0xffd23f, 0xe59a12];
  k.body([
    slice(2.5, 0.4, 0.08, -0.12, 0.7, 0.7), slice(1.4, 0.95, 0.46, -0.3, 0.45), slice(-0.5, 1.05, 0.62, -0.36, 0.4), slice(-2.3, 0.5, 0.24, -0.18),
  ], [pale, aqua, deep, navy], { '0:0': navy, '0:1': navy, '0:5': navy });
  k.both(() => {
    // horn-like front lobes
    k.plate([[0.42, 0, 2.2], [0.62, 0.02, 3.9], [1.0, 0.02, 2.9], [1.15, 0, 1.6]], 0.2, sun, amber);
    // wings rise to the knuckle, then droop to the tip
    k.plate([[0.8, 0.1, 1.9], [2.4, 0.5, 0.9], [2.4, 0.5, -1.1], [0.8, 0.1, -2.0]], 0.22, aqua, teal);
    k.plate([[2.4, 0.5, 0.9], [4.1, -0.35, -1.5], [3.7, -0.3, -1.9], [2.4, 0.5, -1.1]], 0.13, teal, deep);
    k.plate([[3.25, 0.1, -0.35], [4.1, -0.35, -1.5], [4.0, -0.3, -2.7], [3.5, -0.1, -1.3]], 0.06, sun, amber);
    k.engine(0.55, 0.06, -2.15, 0.27, navy, 0xff4fa3, 0xffd9ec, 4);
  });
  k.bar([0, 0.08, -2.2], [0, 0.12, -4.1], 0.16, 0.05, navy);
  k.plate([[0, 0.12, -3.7], [0.34, 0.12, -4.2], [0, 0.12, -5.0], [-0.34, 0.12, -4.2]], 0.1, sun, amber);
  k.plate([[0, 0.55, 0.0], [0, 1.25, -1.6], [0, 1.2, -2.1], [0, 0.35, -1.7]], 0.07, teal, deep);
  return k.finish('stingray', 0.82);
}

function trident() {
  const k = new Kit();
  const [yellow, gold, black, coal, white, ash, cyan] = [0xffcb1f, 0xe09a00, 0x24262e, 0x3d404b, 0xf5f5f0, 0xb9bcc4, 0x39e6ff];
  const rings: [number, number][] = [[4.0, 0.03], [2.7, 0.42], [1.5, 0.68], [1.05, 0.76], [-0.9, 0.86], [-1.35, 0.84], [-2.7, 0.62]];
  const paint = [white, yellow, black, yellow, black, yellow];
  const shade = [ash, gold, coal, gold, coal, gold];
  k.loft(rings.map(([z, r]) => ngon(z, r, 8, 0, 0, Math.PI / 8)), (s, i) => (i < 0 ? black : i % 2 ? paint[s] : shade[s]));
  k.body([slice(1.9, 0.1, 0.6, 0.45), slice(1.0, 0.3, 1.0, 0.6), slice(-0.1, 0.24, 0.98, 0.7), slice(-0.9, 0.1, 0.84, 0.7)], [0x8ff0ff, 0x14506b, 0x14506b, 0x14506b]);
  for (const deg of [90, 210, 330]) {
    const a = (deg * Math.PI) / 180;
    const at = (r: number, z: number): V => [Math.cos(a) * r, Math.sin(a) * r, z];
    k.plate([at(0.7, -0.1), at(2.5, -2.2), at(2.5, -3.2), at(0.6, -2.5)], 0.14, yellow, gold);
    const [x, y] = at(2.6, 0);
    k.loft([ngon(-0.9, 0.03, 6, x, y), ngon(-1.7, 0.27, 6, x, y), ngon(-3.3, 0.3, 6, x, y)], (s, i) => (s === 0 ? white : i % 2 ? black : coal));
    k.engine(x, y, -3.5, 0.26, coal, cyan);
  }
  k.engine(0, 0, -3.0, 0.62, black, cyan, 0xffffff, 8);
  return k.finish('trident', 0.9);
}

// ---------------------------------------------------------------- Heavy ships

function bulwark() {
  const k = new Kit();
  const [plate, steel, iron, dark, red, wine, glass] = [0xc9d3dd, 0x8c9bab, 0x5d6b7b, 0x2b323d, 0xe2322d, 0x9c1c1f, 0xffb347];
  // hammerhead
  k.body([slice(4.7, 2.2, 0.3, -0.45, 0.85, 0.85), slice(3.9, 2.9, 0.75, -0.7, 0.8, 0.8), slice(2.7, 2.5, 0.75, -0.6, 0.7, 0.7)], [red, plate, iron, dark], { '0:0': plate, '1:1': wine, '1:5': wine });
  k.body([slice(2.8, 1.0, 0.6, -0.5), slice(1.0, 1.2, 0.75, -0.6)], [steel, iron, dark, dark]);
  // citadel
  k.body([slice(1.3, 1.5, 0.8, -0.8, 0.6, 0.7), slice(0.2, 2.0, 1.25, -0.95, 0.6, 0.7), slice(-2.6, 2.0, 1.2, -0.9, 0.6, 0.7), slice(-3.5, 1.5, 0.8, -0.6, 0.6, 0.7)],
    [plate, steel, iron, dark], { '0:0': steel });
  k.body([slice(-0.4, 0.45, 1.3, 1.1, 0.8), slice(-1.0, 0.7, 2.1, 1.1, 0.6), slice(-2.2, 0.7, 2.2, 1.1, 0.6), slice(-2.7, 0.5, 1.5, 1.1)], [red, plate, steel, dark]);
  k.light([slice(-0.52, 0.42, 1.72, 1.52, 0.9, 0.9, 1.62), slice(-0.9, 0.62, 1.86, 1.6, 0.9, 0.9, 1.72)], glass);
  k.both(() => {
    // broadside sponsons with three guns each
    k.bar([1.6, 0, 0.3], [3.0, 0, 0.3], 0.5, 0.5, iron);
    k.bar([1.6, 0, -1.7], [3.0, 0, -1.7], 0.5, 0.5, iron);
    k.body([slice(2.0, 0.2, 0.2, -0.2, 0.5, 0.5, 0, 3.2), slice(1.2, 0.7, 0.75, -0.7, 0.6, 0.6, 0, 3.2), slice(-2.4, 0.7, 0.75, -0.7, 0.6, 0.6, 0, 3.2), slice(-3.0, 0.4, 0.4, -0.4, 0.6, 0.6, 0, 3.2)],
      [plate, steel, iron, dark], { '0:0': red, '0:1': wine, '0:5': wine });
    for (const z of [0.6, -0.6, -1.8]) {
      k.bar([3.7, 0.05, z], [4.75, 0.05, z], 0.22, 0.16, dark, 6);
      k.bar([4.7, 0.05, z], [4.86, 0.05, z], 0.13, 0.13, 0xff7a3c, 6, k.glow);
    }
    k.engine(0.75, 0.1, -3.9, 0.55, dark, 0xff7a1f, 0xffe9b0);
    k.engine(3.2, 0, -3.2, 0.34, dark, 0xff7a1f, 0xffe9b0);
  });
  return k.finish('bulwark');
}

function ramhorn() {
  const k = new Kit();
  const [white, frost, cobalt, royal, midnight, horn, hornDark] = [0xf3f6fb, 0xc3d0e6, 0x2f6bff, 0x1c45b8, 0x16244d, 0xffe08a, 0xc9973a];
  // one big plough-shaped wedge
  k.body([
    slice(4.3, 0.5, 0.0, -0.75, 0.8, 0.8, -0.4), slice(2.2, 1.9, 0.75, -0.85, 0.5, 0.8, -0.2), slice(0.1, 2.5, 1.35, -0.85, 0.45, 0.8, 0),
    slice(-2.1, 2.4, 1.45, -0.8, 0.45, 0.8, 0), slice(-3.2, 1.7, 0.9, -0.6, 0.5, 0.8, 0),
  ], [white, cobalt, royal, midnight], { '0:0': cobalt, '0:1': royal, '0:5': royal, '1:0': white, '3:0': frost });
  k.light([slice(1.75, 0.5, 1.02, 0.85, 0.95, 0.95, 0.94), slice(1.35, 0.72, 1.16, 0.95, 0.95, 0.95, 1.06)], 0xffd84a);
  // back plates
  [[0.3, 2.35, 1.1], [-0.9, 2.65, 1.2], [-2.1, 2.3, 1.0]].forEach(([z, top, len]) =>
    k.plate([[0, 1.25, z + len * 0.5], [0, top, z - len * 0.35], [0, top - 0.25, z - len * 0.8], [0, 1.25, z - len * 0.6]], 0.16, cobalt, royal));
  k.both(() => {
    // horns curl out and forward past the nose
    const path: [V, number][] = [[[1.9, 0.25, 0.7], 0.62], [[3.1, 0.35, 1.3], 0.56], [[3.7, 0.25, 2.8], 0.42], [[3.2, 0.05, 4.3], 0.24], [[2.4, -0.05, 5.1], 0.02]];
    const rings = path.map(([p, r], i) => {
      const d = unit(sub(path[Math.min(i + 1, path.length - 1)][0], path[Math.max(i - 1, 0)][0]));
      const u = unit(cross([0, 1, 0], d));
      const w = cross(d, u);
      return Array.from({ length: 6 }, (_, j) => add(add(p, u, Math.cos((j / 6) * Math.PI * 2) * r), w, Math.sin((j / 6) * Math.PI * 2) * r));
    });
    k.loft(rings, (s, i) => (s === 0 ? (i % 2 ? frost : white) : i % 2 ? hornDark : horn));
    // shoulder armour
    k.plate([[2.1, 0.75, 0.4], [3.6, 0.1, -0.6], [3.5, 0.0, -2.4], [2.1, 0.85, -2.3]], 0.28, white, frost);
    k.loft([ngon(-2.2, 0.75, 6, 1.35, 0.15), ngon(-3.7, 0.98, 6, 1.35, 0.15)], (_, i) => (i % 2 ? royal : cobalt));
    k.engine(1.35, 0.15, -3.95, 0.9, midnight, 0x3fc8ff);
  });
  return k.finish('ramhorn');
}

function castellan() {
  const k = new Kit();
  const [leaf, moss, pine, night, brass, bronze, cream] = [0x6fcf6b, 0x3c9a55, 0x226345, 0x14322c, 0xf0c24b, 0xa9781f, 0xf4ecd2];
  k.both(() => {
    const x = 2.15;
    k.body([slice(4.4, 0.18, 0.1, -0.3, 0.6, 0.6, -0.1, x), slice(2.9, 0.8, 0.7, -0.7, 0.6, 0.6, 0, x), slice(-2.7, 0.95, 0.85, -0.8, 0.65, 0.6, 0, x), slice(-3.7, 0.7, 0.55, -0.5, 0.65, 0.6, 0, x)],
      [leaf, moss, pine, night], { '0:0': cream, '0:1': leaf, '0:5': leaf });
    // battlements
    for (const z of [2.1, 0.8, -0.5, -1.8]) k.body([slice(z + 0.42, 0.42, 1.05, 0.6, 0.9, 0.9, 0.8, x), slice(z - 0.42, 0.48, 1.2, 0.6, 0.9, 0.9, 0.9, x)], [cream, brass, bronze, bronze]);
    // stand-off side armour
    k.plate([[3.2, 0.6, 1.9], [3.75, -0.1, 2.5], [3.75, -0.5, -2.6], [3.3, 0.7, -2.4]], 0.16, moss, pine);
    k.bar([2.9, 0.1, 0.9], [3.5, 0.1, 0.9], 0.2, 0.2, bronze);
    k.bar([2.9, 0.1, -1.4], [3.5, 0.1, -1.4], 0.2, 0.2, bronze);
    k.engine(x, 0.05, -4.05, 0.6, night, 0xc8ff3d);
  });
  // deck and tower between the hulls
  k.body([slice(0.9, 1.5, 0.3, -0.3, 0.9, 0.9), slice(-2.9, 1.5, 0.5, -0.4, 0.9, 0.9)], [moss, pine, pine, night]);
  k.body([slice(-0.6, 0.5, 0.7, 0.3, 0.7, 0.9, 0.4), slice(-1.2, 0.85, 1.75, 0.3, 0.6, 0.9, 0.5), slice(-2.3, 0.85, 1.9, 0.3, 0.6, 0.9, 0.5), slice(-2.8, 0.6, 0.9, 0.3, 0.7, 0.9, 0.5)], [cream, leaf, moss, night]);
  k.light([slice(-0.78, 0.42, 1.24, 1.02, 0.95, 0.95, 1.13), slice(-1.12, 0.6, 1.45, 1.15, 0.95, 0.95, 1.3)], 0xfff06a);
  // spinal cannon in the slot
  k.loft([ngon(3.9, 0.46, 6), ngon(3.2, 0.5, 6), ngon(3.1, 0.34, 6), ngon(0.4, 0.4, 6)], (s, i) => (s === 0 ? (i % 2 ? brass : bronze) : i % 2 ? bronze : brass));
  k.light([ngon(3.95, 0.24, 6), ngon(3.88, 0.32, 6)], 0xc8ff3d);
  return k.finish('castellan');
}

// ---------------------------------------------------------------- Support ships

function lantern() {
  const k = new Kit();
  const [white, pearl, grey, dark, mint, sea] = [0xf7faf7, 0xd3dcd8, 0x8b9a98, 0x2c3d42, 0x5af0b0, 0x1ea87a];
  // flat ring made of twelve straight blocks
  const n = 12;
  const rim = (i: number, r: number, y: number): V => [Math.sin((i / n) * Math.PI * 2) * r, y, Math.cos((i / n) * Math.PI * 2) * r - 0.3];
  for (let i = 0; i < n; i++) {
    const cut = (j: number): V[] => [rim(j, 2.25, 0.22), rim(j, 2.85, 0.3), rim(j, 3.1, 0), rim(j, 2.85, -0.3), rim(j, 2.25, -0.22)];
    const accent = i % 3 === 1;
    k.loft([cut(i), cut(i + 1)], (_, s) => (accent ? [mint, sea, sea, dark, sea][s] : [white, pearl, grey, dark, grey][s]) ?? grey);
  }
  // spine through the ring
  k.body([slice(3.7, 0.12, 0.05, -0.1), slice(2.6, 0.5, 0.36, -0.3), slice(1.2, 0.62, 0.42, -0.36), slice(0.8, 0.4, 0.2, -0.3)], [white, pearl, grey, dark], { '0': sea });
  k.body([slice(3.0, 0.14, 0.32, 0.2), slice(2.4, 0.3, 0.66, 0.3), slice(1.5, 0.26, 0.62, 0.36)], [0x9fe8ff, 0x1a5468, 0x1a5468, dark]);
  k.body([slice(-1.4, 0.4, 0.2, -0.3), slice(-1.9, 0.7, 0.5, -0.42), slice(-3.5, 0.62, 0.42, -0.34)], [white, pearl, grey, dark]);
  // cage and lamp
  k.body([slice(1.0, 0.9, -0.22, -0.42, 0.5, 0.5, -0.32), slice(-1.6, 0.9, -0.22, -0.42, 0.5, 0.5, -0.32)], [dark, grey, grey, dark]);
  k.crystal([0, 0.42, -0.3], 0.78, 1.15, 0.78, 0xb8ffe0, mint);
  k.both(() => {
    k.bar([0.6, -0.05, 0.5], [2.1, 0, 1.0], 0.2, 0.16, grey);
    k.bar([0.6, -0.05, -1.1], [2.1, 0, -1.6], 0.2, 0.16, grey);
    k.bar([0.75, -0.25, 0.7], [0.2, 1.5, -0.3], 0.09, 0.07, white);
    k.bar([0.75, -0.25, -1.3], [0.2, 1.5, -0.3], 0.09, 0.07, white);
    k.engine(1.5, 0, -3.2, 0.32, dark, mint);
  });
  k.bar([0, 1.45, -0.3], [0, 1.72, -0.3], 0.34, 0.12, pearl, 6);
  k.engine(0, 0.02, -3.75, 0.42, dark, mint);
  return k.finish('lantern');
}

function pelican() {
  const k = new Kit();
  const [cream, sand, coral, brick, coal, char, cyan] = [0xfff3dd, 0xe5cfa8, 0xff7a5e, 0xc84a35, 0x343742, 0x565a68, 0x49e3ff];
  // deep belly that sweeps up to the tail
  k.body([slice(2.9, 0.42, 0.3, -0.5, 0.6, 0.6, -0.15), slice(1.7, 1.0, 0.95, -1.15, 0.55, 0.6, -0.1), slice(-0.9, 1.1, 1.05, -1.2, 0.55, 0.6, -0.1), slice(-2.6, 0.6, 0.85, -0.1, 0.6, 0.6, 0.4)],
    [cream, cream, coral, brick], { '0:0': cream, '2:1': sand, '2:5': sand });
  k.body([slice(2.75, 0.3, 0.46, 0.2, 0.8, 0.9, 0.3), slice(1.75, 0.62, 1.12, 0.7, 0.7, 0.9, 0.85), slice(1.1, 0.5, 1.14, 0.8, 0.7, 0.9, 0.95)], [0x8fe9ff, 0x1b4f66, 0x1b4f66, coal]);
  k.both(() => {
    // high wing carrying two booms
    k.plate([[0.3, 1.08, 1.0], [2.5, 1.0, 0.6], [2.5, 1.0, -0.7], [0.3, 1.08, -0.9]], 0.18, coral, brick);
    k.loft([ngon(2.5, 0.3, 6, 2.5, 0.75), ngon(1.9, 0.42, 6, 2.5, 0.75), ngon(-0.8, 0.42, 6, 2.5, 0.75), ngon(-3.1, 0.24, 6, 2.5, 0.75)], (s, i) => (s === 0 ? (i % 2 ? char : coal) : i % 2 ? cream : sand));
    // emitter dish on each boom
    k.loft([ngon(3.1, 0.62, 6, 2.5, 0.75), ngon(2.5, 0.22, 6, 2.5, 0.75)], (_, i) => (i === -1 ? coal : i % 2 ? coral : brick));
    k.crystal([2.5, 0.75, 3.15], 0.3, 0.3, 0.42, 0xd6fbff, cyan);
    // outer winglets, twin fins and engines
    k.plate([[2.85, 0.85, 0.5], [3.7, 1.35, -0.2], [3.7, 1.35, -0.8], [2.85, 0.85, -0.6]], 0.08, cream, sand);
    k.plate([[2.5, 0.9, -2.0], [2.62, 2.0, -3.0], [2.62, 2.0, -3.5], [2.5, 0.85, -3.1]], 0.09, coral, brick);
    k.engine(2.5, 0.75, -3.25, 0.3, coal, cyan);
    k.engine(0.62, 0.35, -2.7, 0.34, coal, cyan);
  });
  k.plate([[2.5, 0.9, -2.4], [2.5, 0.9, -3.0], [-2.5, 0.9, -3.0], [-2.5, 0.9, -2.4]], 0.1, cream, sand);
  return k.finish('pelican');
}

function lotus() {
  const k = new Kit();
  const [lilac, violet, plum, night, pink, rose, white] = [0xcdb8ff, 0x9068ff, 0x5a35c4, 0x2a1b60, 0xffa8d6, 0xff6bb0, 0xfaf4ff];
  const petals = (count: number, turn: number, r: [number, number, number], z: [number, number, number], w: number, t: number, light: number, dark: number) => {
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2;
      const at = (rad: number, zed: number, off: number): V => [Math.cos(a) * rad - Math.sin(a) * off, Math.sin(a) * rad + Math.cos(a) * off, zed];
      k.plate([at(r[0], z[0], 0), at(r[1], z[1], w), at(r[2], z[2], 0), at(r[1], z[1], -w)], t, light, dark, light);
    }
  };
  // flower opens forward
  petals(6, 0, [0.4, 2.1, 3.4], [-0.9, 0.1, 1.5], 0.95, 0.16, lilac, violet);
  petals(6, Math.PI / 6, [0.35, 1.2, 1.9], [-0.4, 0.8, 2.1], 0.55, 0.12, pink, rose);
  k.crystal([0, 0, 1.5], 0.5, 0.5, 1.25, 0xfff0fa, 0xff6fbf);
  // body behind the flower
  k.body([slice(0.6, 0.4, 0.4, -0.4), slice(-0.8, 0.85, 0.7, -0.6), slice(-2.4, 0.8, 0.62, -0.5), slice(-3.4, 0.45, 0.35, -0.3)], [white, lilac, violet, plum], { '2:0': lilac });
  k.body([slice(-0.55, 0.16, 0.76, 0.6), slice(-1.1, 0.34, 1.1, 0.6), slice(-2.0, 0.28, 0.98, 0.6), slice(-2.6, 0.1, 0.62, 0.5)], [0xffd0ea, night, night, night]);
  k.both(() => {
    k.plate([[0.75, 0.05, -1.0], [2.3, -0.15, -2.6], [2.3, -0.15, -3.4], [0.6, 0.05, -2.8]], 0.12, violet, plum);
    k.engine(0.95, 0, -3.1, 0.3, night, 0xff6fbf);
  });
  k.engine(0, 0.02, -3.6, 0.42, night, 0xff6fbf);
  return k.finish('lotus');
}

export const SHIPS: ShipConcept[] = [
  { id: 'kestrel', name: 'Kestrel', role: 'dps', modelType: 'interceptor', build: kestrel, colours: [0xf4efe2, 0xff5b1f, 0x3a4350],
    pitch: 'Fighter with wings swept forward, a gun on each wingtip and two leaning tails.' },
  { id: 'stingray', name: 'Stingray', role: 'dps', modelType: 'interceptor', build: stingray, colours: [0x37e0cf, 0xffd23f, 0x17324d],
    pitch: 'Flat, wide and curved like a ray, with horns at the front and a long tail.' },
  { id: 'trident', name: 'Trident', role: 'dps', modelType: 'interceptor', build: trident, colours: [0xffcb1f, 0x24262e, 0x39e6ff],
    pitch: 'Racing rocket with three fins and four engines. Reads the same from every angle.' },
  { id: 'bulwark', name: 'Bulwark', role: 'tank', modelType: 'dreadnought', build: bulwark, colours: [0xc9d3dd, 0xe2322d, 0x2b323d],
    pitch: 'Hammerhead gunship with three visible cannons down each side.' },
  { id: 'ramhorn', name: 'Ramhorn', role: 'tank', modelType: 'dreadnought', build: ramhorn, colours: [0x2f6bff, 0xf3f6fb, 0xffe08a],
    pitch: 'A plough-shaped wedge with curled horns, back plates and two huge engines.' },
  { id: 'castellan', name: 'Castellan', role: 'tank', modelType: 'dreadnought', build: castellan, colours: [0x3c9a55, 0xf0c24b, 0xf4ecd2],
    pitch: 'Floating castle: two hulls with battlements and one big cannon between them.' },
  { id: 'lantern', name: 'Lantern', role: 'support', modelType: 'support', build: lantern, colours: [0xf7faf7, 0x5af0b0, 0x2c3d42],
    pitch: 'A flat ring around a caged, glowing crystal. Clearly the healer from above.' },
  { id: 'pelican', name: 'Pelican', role: 'support', modelType: 'support', build: pelican, colours: [0xff7a5e, 0xfff3dd, 0x49e3ff],
    pitch: 'Chubby rescue ship with a deep belly and a repair dish on each boom.' },
  { id: 'lotus', name: 'Lotus', role: 'support', modelType: 'support', build: lotus, colours: [0x9068ff, 0xffa8d6, 0xfaf4ff],
    pitch: 'A flower of armoured petals opens forward around its healing crystal.' },
];
