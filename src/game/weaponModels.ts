/** What is mounted on a hardpoint, in the shape language of the ships: a small base, and a muzzle along +Z in the colour of its shots. */
import * as THREE from 'three';
import type { Weapon } from '../types';
import { A } from './auroraFleet';
import { Kit, ngon, slice, type V } from './lowPolyKit';

const base = (k: Kit, r = 0.42) => k.disc([0, 0, 0], ngon(0, r, 6).map(([x, y]) => [x, y] as [number, number]), [[0.2, 0.75], [0.08, 1], [-0.12, 1.05]], (l, i) => (l < 0 ? A.shell : i % 2 ? A.mist : A.night));
const block = (k: Kit, z0: number, z1: number, w: number, y0: number, y1: number, light = A.pearl, dark = A.night) =>
  k.body([slice(z1, w * 0.8, y1 * 0.94, y0, 0.7, 0.8, (y0 + y1) / 2), slice((z0 + z1) / 2, w, y1, y0, 0.7, 0.8, (y0 + y1) / 2), slice(z0, w * 0.85, y1 * 0.9, y0, 0.7, 0.8, (y0 + y1) / 2)], [light, A.shell, A.mist, dark]);
const muzzle = (k: Kit, x: number, y: number, z: number, r: number, color: number) => k.light([ngon(z + 0.03, r * 0.9, 6, x, y), ngon(z - 0.12, r * 1.1, 6, x, y)], color);

const SHAPES: Record<string, (k: Kit, color: number) => void> = {
  beam(k, color) {
    base(k);
    block(k, -0.45, 0.5, 0.3, 0.14, 0.46);
    k.bar([0, 0.3, 0.45], [0, 0.3, 1], 0.13, 0.08, A.night, 6);
    k.crystal([0, 0.3, 1.08], 0.13, 0.13, 0.26, color, 0xffffff);
  },
  pulse(k, color) {
    base(k);
    block(k, -0.5, 0.35, 0.38, 0.14, 0.44, A.gold);
    for (const x of [-0.19, 0.19]) {
      k.bar([x, 0.3, 0.3], [x, 0.3, 0.98], 0.11, 0.11, A.night, 6);
      muzzle(k, x, 0.3, 1, 0.1, color);
    }
  },
  breaker(k, color) {
    base(k);
    block(k, -0.5, 0.3, 0.34, 0.14, 0.46, A.teal);
    k.both(() => k.wing([[[0.16, 0.3, 0.4], [0.16, 0.3, -0.05], 0.1], [[0.38, 0.32, 0.85], [0.34, 0.32, 0.35], 0.07], [[0.24, 0.32, 1.25], [0.26, 0.32, 0.9], 0.03]], (_, i) => (i % 3 ? A.deep : A.shell)));
    k.crystal([0, 0.32, 0.72], 0.15, 0.17, 0.24, color, 0xffffff);
  },
  battery(k, color) {
    base(k, 0.62);
    block(k, -0.65, 0.45, 0.72, 0.14, 0.58);
    for (const x of [-0.42, 0, 0.42]) {
      k.bar([x, 0.36, 0.4], [x, 0.36, 1.3], 0.14, 0.11, x ? A.mist : A.gold, 6);
      muzzle(k, x, 0.36, 1.32, 0.11, color);
    }
  },
  lance(k, color) {
    base(k, 0.55);
    block(k, -0.95, 0.35, 0.42, 0.14, 0.66, A.pearl);
    k.bar([0, 0.42, 0.3], [0, 0.42, 2.1], 0.2, 0.13, A.night, 6);
    for (const z of [0.7, 1.2, 1.7]) k.loft([ngon(z + 0.07, 0.24, 6, 0, 0.42), ngon(z - 0.07, 0.26, 6, 0, 0.42)], () => A.gold);
    muzzle(k, 0, 0.42, 2.14, 0.15, color);
  },
  torpedo(k, color) {
    base(k, 0.55);
    k.loft([ngon(1.05, 0.4, 6, 0, 0.46, Math.PI / 6), ngon(0.85, 0.46, 6, 0, 0.46, Math.PI / 6), ngon(-0.75, 0.46, 6, 0, 0.46, Math.PI / 6), ngon(-1, 0.3, 6, 0, 0.46, Math.PI / 6)], (s, i) => (i < 0 ? A.night : s === 1 ? (i % 2 ? A.pearl : A.shell) : A.mist));
    // The nose of the torpedo looks out of the tube, and a band shows its type from above
    k.crystal([0, 0.46, 1.08], 0.27, 0.27, 0.34, color, 0xffffff);
    k.light([[[-0.24, 0.87, 0.35], [0.24, 0.87, 0.35], [0.24, 0.91, 0.35], [-0.24, 0.91, 0.35]], [[-0.24, 0.87, 0.05], [0.24, 0.87, 0.05], [0.24, 0.91, 0.05], [-0.24, 0.91, 0.05]]] as V[][], color);
  },
};

function weaponModel(id: string, color: string, torpedo: boolean): THREE.Group {
  const kit = new Kit();
  (SHAPES[torpedo ? 'torpedo' : id] ?? SHAPES.beam)(kit, new THREE.Color(color).getHex());
  return kit.finish(`weapon_${id}`, 1.15);
}

/** Puts the weapons of a ship from the shipyard on its hull. Other ships have theirs in the model already. */
export function mountWeapons(ship: THREE.Object3D, weapons: Weapon[]) {
  weapons.forEach(({ mountAt, model, color, localFacingAngle, isTorpedo }) => {
    if (!mountAt || !model) return;
    const gun = weaponModel(model, color, isTorpedo);
    gun.position.set(...mountAt);
    gun.rotation.y = localFacingAngle ?? 0;
    ship.add(gun);
  });
}
