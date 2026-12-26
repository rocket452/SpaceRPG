/** The arcs on the ground that show where the weapons of a ship reach. */
import * as THREE from 'three';
import { gunColor, gunsOf, isGun } from '../game/gunOrder';
import type { FiringArc, Weapon } from '../types';
import { getWeaponColorTheme } from '../utils/weaponUtils';
import { createLane, createSector } from './zones';

export interface ArcData {
  arcType: FiringArc;
  baseColor: number;
  /** Place of its gun in the ship's list of weapons. Other weapons have keys of their own. */
  gun?: number;
  id?: string;
  /** Only a line: a full circle, or the arc of a torpedo. */
  whole?: boolean;
  rim?: boolean;
  /** Covers so much ground that it has to stay fainter. */
  wide?: boolean;
  /** The straight way of a torpedo. */
  lane?: boolean;
  /** The number of its key. */
  number?: boolean;
  /** One of two arcs of the same gun: 1 on the left, -1 on the right. */
  side?: 1 | -1;
}

const AHEAD = (3 * Math.PI) / 2;
/** Which way the arcs without angles of their own point, by the first word of their name. Starboard is +X here, as in isInFiringArc. */
const MIDDLE: Record<string, number> = { starboard: 0, port: Math.PI, forward: AHEAD, aft: Math.PI / 2 };

/** Start and length of what a weapon covers, as in THREE.RingGeometry: lying flat, the bow is at 3π/2. */
export function sectorsOf({ firingArc, localFacingAngle, arcAngleDegrees }: Weapon): [number, number][] {
  const around = (middle: number, degrees: number): [number, number] => {
    const length = (degrees * Math.PI) / 180;
    return [middle - length / 2, length];
  };
  if (firingArc === 'broadside_360' || arcAngleDegrees! >= 360) return [[0, 2 * Math.PI]];
  if (localFacingAngle !== undefined && arcAngleDegrees !== undefined) return [around(AHEAD + localFacingAngle, arcAngleDegrees)];
  if (firingArc === 'broadside') return [around(MIDDLE.port, 90), around(MIDDLE.starboard, 90)];
  const [side, degrees] = firingArc.replace('broadside_', '').split('_');
  return side in MIDDLE ? [around(MIDDLE[side], Number(degrees) || 90)] : [];
}

const digits = new Map<string, THREE.Texture>();
/** The number of a key, always upright. The pictures are shared by all ships. */
function createNumber(key: number, color: string): THREE.Sprite {
  const name = `${key}${color}`;
  let map = digits.get(name);
  if (!map) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const ink = canvas.getContext('2d')!;
    Object.assign(ink, { font: '700 52px Inter, system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle', lineWidth: 9, strokeStyle: '#04101a', lineJoin: 'round', fillStyle: color });
    ink.strokeText(String(key), 32, 35);
    ink.fillText(String(key), 32, 35);
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    digits.set(name, map);
  }
  const number = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  number.scale.setScalar(1.7);
  number.renderOrder = 3;
  return number;
}

/**
 * One arc for each gun in the colour of its key, exactly as wide as it shoots, and one for each other kind of weapon.
 * `numbers` also puts the number of its key on each arc.
 */
export function createWeaponArcs(weapons: Weapon[], shieldRadius = 5.5, numbers = false): THREE.Group {
  const arcs = new THREE.Group();
  arcs.name = 'weapon_arcs';
  arcs.visible = false;
  const inner = shieldRadius * 1.2;
  const lay = (mesh: THREE.Mesh, data: ArcData, y = -0.02, z = 0) => {
    mesh.name = `weapon_arc_${data.id ?? data.arcType}`;
    mesh.userData = data;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, y, z);
    arcs.add(mesh);
  };

  const guns = gunsOf(weapons);
  let circles = 0;
  guns.forEach(({ weapon, index }, key) => {
    const { id, firingArc: arcType, range = 88, disables, bends } = weapon;
    const data: ArcData = { arcType, baseColor: new THREE.Color(gunColor(key)).getHex(), gun: index, id };
    const sectors = sectorsOf(weapon);
    const sideOf = (middle: number) => (sectors.length < 2 ? undefined : Math.cos(middle) > 0 ? 1 : -1);
    sectors.forEach(([start, length]) => {
      const whole = length > 6.28;
      // The first circle is as wide as its gun shoots, more of them lie just inside it
      const outer = whole ? range - 2 * circles++ : range;
      // Missiles need some room, so nothing inside this circle can be hit
      if (bends && circles === 1) lay(createSector(bends.least - 0.7, bends.least, start, length, data.baseColor), { ...data, whole });
      lay(createSector(whole || disables ? outer - 1.6 : inner, outer, start, length, data.baseColor), { ...data, whole, rim: !!disables, wide: length > 2.2, side: sideOf(start + length / 2) }, disables ? 0.04 : -0.02);
    });
    if (!numbers || guns.length < 2 || !sectors.length) return;
    sectors.forEach(([start, length]) => {
      let middle = length > 6.28 ? AHEAD + (circles % 2 ? 1.1 : -1.1) : start + length / 2;
      // Beside a narrower arc that points the same way, so that both numbers can be seen
      const inside = guns.flatMap((g) => sectorsOf(g.weapon)).find(([from, wide]) => wide < length - 0.4 && Math.abs(from + wide / 2 - middle) < 0.2);
      if (inside) middle += inside[1] / 2 + 0.33;
      const number = createNumber(key + 1, gunColor(key));
      number.position.set(Math.cos(middle) * inner * 1.45, 0.3, -Math.sin(middle) * inner * 1.45);
      number.userData = { ...data, number: true, side: sideOf(middle) } satisfies ArcData;
      arcs.add(number);
    });
  });

  // Weapons with keys of their own share one arc if they shoot the same way, and need none where a gun reaches as far
  const others = weapons.filter((w) => !isGun(w));
  new Set(others.map((w) => w.firingArc)).forEach((arcType) => {
    const same = others.filter((w) => w.firingArc === arcType);
    const range = Math.max(...same.map((w) => w.range || 88));
    if (guns.some(({ weapon }) => weapon.firingArc === arcType && weapon.range >= range)) return;
    const torpedo = same.some((w) => w.isTorpedo);
    const baseColor = getWeaponColorTheme(same[0].color, torpedo).hex;
    if (torpedo) {
      const length = Math.max(20, range - inner);
      const aft = arcType.startsWith('aft');
      lay(createLane(2.6, length, baseColor, !aft), { arcType, baseColor, lane: true }, -0.02, (inner + length / 2) * (aft ? -1 : 1)); // its +Y points along -Z
      return;
    }
    sectorsOf(same[0]).forEach(([start, length]) => {
      const whole = length > 6.28;
      lay(createSector(whole ? range - 1.5 : inner, range, start, length, baseColor), { arcType, baseColor, whole });
    });
  });
  return arcs;
}
