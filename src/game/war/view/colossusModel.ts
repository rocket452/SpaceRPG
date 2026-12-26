/** The Glass Colossus: a lit heart of crystal behind four plates, one for each side of its shield. Shape rules are in lowPolyKit.ts. */
import * as THREE from 'three';
import type { ShieldArcKey, ShipEntity } from '../../../types';
import { Kit, type V } from '../../lowPolyKit';
import { SIDES } from '../../shieldRecharge';
import { POINTS } from '../../zone/parts';

const G = { pale: 0xf3ecff, light: 0xc9b4f0, mid: 0x8f78cf, deep: 0x54459a, night: 0x2b2556, glow: 0xffb4ec, hot: 0xfff0fb, gold: 0xffd98a };
const at = (angle: number, r: number, y: number): V => [Math.sin(angle) * r, y, Math.cos(angle) * r];

export function buildColossus(): THREE.Group {
  const k = new Kit();
  // The heart
  k.ball([0, 0.2, 0], 2.5, (r, i) => ((r + i) % 2 ? G.hot : G.glow), k.glow);
  // Crystals grow out of it: a tall crest, a horn that shows where it looks, and a tail
  const glass = [G.pale, G.light, G.mid, G.deep];
  k.shard([0, 1, 1.2], [0, 2.6, 9.6], 1.5, glass, 0.35, 0.8, 6);
  k.shard([0, 1.4, -0.4], [0, 7.6, -2.6], 1.35, glass, 0.4, 0.75, 6);
  k.both(() => {
    k.shard([0.9, 1.2, 0.4], [3.1, 5.4, 0.2], 0.95, glass, 0.4, 0.75, 5);
    k.shard([0.8, 0.9, 1.6], [2.9, 2.4, 6.2], 0.75, glass, 0.4, 0.75, 5);
    k.shard([0.9, 0, -1.4], [3.0, 1.2, -5.2], 0.85, [G.light, G.mid, G.deep, G.night], 0.4, 0.75, 5);
    k.shard([1, -1, 0], [2.6, -4.2, -0.6], 0.8, [G.mid, G.deep, G.night, G.night], 0.4, 0.75, 5);
    k.lamps([[1.7, 1.9, 3.4], [2.2, 3.4, 0.3]], 0.22, G.gold);
  });
  [[-4.6, 1.15], [-7.4, 0.85], [-9.6, 0.55]].forEach(([z, r], i) => k.shard([0, -0.1 * i, z + r * 1.5], [0, 0.2, z - r * 1.5], r, [G.light, G.mid, G.deep, G.night], 0.45, 0.8, 5));
  const group = k.finish('glass_colossus');

  // Thick slabs that float around it. A side without a shield has lost its plate
  SIDES.forEach((side) => {
    const plate = new Kit();
    [-0.5, 0, 0.5].forEach((turn, i) => {
      const a = POINTS[side] + turn;
      const tall = i === 1 ? 3.4 : 2.5;
      const slab = (r: number, high: number, wide: number): V[] => [at(a - wide, r, -high * 0.75), at(a + wide, r, -high * 0.75), at(a + wide * 1.15, r - 0.25, high * 0.2), at(a, r - 0.5, high), at(a - wide * 1.15, r - 0.25, high * 0.2)];
      plate.loft([slab(8.1, tall * 0.62, 0.13), slab(7.5, tall, 0.215), slab(6.7, tall * 0.86, 0.2)], (s, n) => (n === -1 ? (i === 1 ? G.pale : G.light) : n === -2 ? G.night : s ? G.deep : n % 2 ? G.light : G.mid));
    });
    const mesh = plate.finish('plate').children[0];
    mesh.name = `plate_${side}`;
    group.add(mesh);
  });
  return group;
}

/** Shows the plates that are left, and lets them breathe. They swing apart while it is open after its burst. */
export function poseColossus(ship: ShipEntity, model: THREE.Group, time: number) {
  const mob = ship.mob!;
  const plates = (model.userData.plates ??= SIDES.map((side) => [side, model.getObjectByName(`plate_${side}`)])) as [ShieldArcKey, THREE.Object3D | undefined][];
  const drawn = mob.cast ? 1 - mob.cast.left / mob.cast.total : 0;
  const open = Math.min(1, mob.vent / 0.7);
  plates.forEach(([side, plate], i) => {
    if (!plate) return;
    plate.visible = ship.shields[side].current > 0 || (mob.vent > 0 && mob.kept[i] > 0);
    const out = 0.25 * Math.sin(time * 0.9 + i * 1.6) + 3.4 * open - (mob.cast?.shape === 'circle' ? 1.5 * drawn : 0);
    plate.position.set(Math.sin(POINTS[side]) * out, 0.35 * Math.sin(time * 0.7 + i * 2.1) + 1.2 * open, Math.cos(POINTS[side]) * out);
  });
}
