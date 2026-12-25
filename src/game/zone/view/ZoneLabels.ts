import type * as THREE from 'three';
import { RisingLook, ScreenLabels } from '../../../fx/ScreenLabels';
import type { ShieldArcKey, ShipEntity } from '../../../types';
import { SpaceCombatEngine } from '../../spaceCombatEngine';
import { FloatText, HuntingZoneController, threatColor } from '../HuntingZoneController';
import { PART_NAMES, PART_TUNING, PARTS } from '../parts';

const LOOKS: Record<FloatText['kind'], RisingLook> = {
  hit: { size: 15, color: '#ffffff', weight: 700, life: 0.9, spread: true },
  crit: { size: 23, color: '#ffd84d', weight: 800, life: 1.2, spread: true, pop: 0.5 },
  hurt: { size: 19, color: '#ff6a5a', weight: 800, life: 1.1 },
  heal: { size: 16, color: '#6df2ae', weight: 700, life: 1.2 },
  xp: { size: 15, color: '#c9a7ff', weight: 700, life: 1.7, stack: true },
  loot: { size: 14, color: '#ffe2a0', weight: 600, life: 1.8, stack: true },
  note: { size: 15, color: '#d6e2ee', weight: 700, life: 1.4 },
};

/** Names, health bars and rising numbers of the hunting zone. */
export class ZoneLabels extends ScreenLabels<FloatText['kind']> {
  constructor() {
    super(LOOKS);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, zone: HuntingZoneController, hovered: string | null) {
    if (!this.begin()) return;
    const me = zone.player.ship;
    const away = (ship: ShipEntity) => Math.hypot(ship.position.x - me.position.x, ship.position.z - me.position.z);
    zone.pilots.forEach((pilot) => {
      if (pilot.captain && !pilot.ship.isDestroyed && away(pilot.ship) < 170) {
        this.plate(camera, pilot.ship, `${pilot.level}  ${pilot.ship.name}`, '#7fd4ff', 7, me.targetId === pilot.ship.id, true, 1);
      }
    });
    // One name for a whole pack: that of its nearest member
    const first = new Map<object, { id: string; distance: number }>();
    zone.mobs.forEach((ship) => {
      const known = first.get(ship.mob!.camp);
      const distance = away(ship);
      if (!ship.isDestroyed && !(known && known.distance <= distance)) first.set(ship.mob!.camp, { id: ship.id, distance });
    });
    zone.mobs.forEach((ship) => {
      if (ship.isDestroyed) return;
      const mob = ship.mob!;
      const distance = away(ship);
      const chosen = me.targetId === ship.id;
      const fighting = mob.mode === 'fight' && mob.prey === me.id;
      if (distance > (chosen || fighting ? 160 : 78)) return;
      const color = mob.mode === 'return' ? '#8b98a8' : mob.loaded ? '#ffd76a' : mob.def.hostile || fighting ? threatColor(mob.level, zone.progress.level) : '#ffe27a';
      const fade = chosen || fighting ? 1 : Math.min(1, (84 - distance) / 22) * 0.9;
      const named = chosen || hovered === ship.id || first.get(mob.camp)?.id === ship.id;
      this.plate(camera, ship, named ? `${mob.level}  ${ship.name}` : '', color, 5.5, chosen, chosen || ship.hull < ship.maxHull, fade,
        mob.def.sides ? SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, me.position) : 'front');
    });

    this.rise(dt, camera, zone.floats);
  }

  private plate(camera: THREE.PerspectiveCamera, ship: ShipEntity, name: string, color: string, height: number, chosen: boolean, bar: boolean, fade: number,
    /** The shield side to show. */ side: ShieldArcKey = 'front') {
    const hull = this.project(camera, ship.position.x, ship.position.y, ship.position.z);
    if (hull) this.places.set(ship.id, hull);
    const at = this.project(camera, ship.position.x, ship.position.y + height, ship.position.z);
    if (!at) return;
    const { pen } = this;
    pen.globalAlpha = Math.max(0, fade);
    let y = at.y;
    const cast = ship.mob?.cast;
    if (cast) {
      const wide = 78;
      this.bar(at.x, y, wide, 6, 1 - cast.left / cast.total, '#ffb347');
      this.text(cast.name, at.x, y - 10, 12, '#ffd9a0', 700);
      y -= 24;
    }
    const open = ship.mob && !ship.mob.def.siege ? ship.mob.vent : 0;
    if (open > 0) {
      this.bar(at.x, y, 54, 4, Math.min(1, open / 6.5), '#5ff0a8');
      this.text('Open', at.x, y - 9, 12, '#8fffc0', 700);
      y -= 22;
    }
    const down = ship.mob ? PARTS.filter((part) => ship.mob!.parts.down[part] > 0) : [];
    if (down.length) {
      this.bar(at.x, y, 54, 4, Math.max(...down.map((part) => ship.mob!.parts.down[part])) / PART_TUNING.down, '#ffc861');
      this.text(`${down.map((part, i) => (i ? part : PART_NAMES[part])).join(', ')} down`, at.x, y - 9, 12, '#ffdf9a', 700);
      y -= 22;
    }
    if (bar) {
      const wide = chosen ? 74 : 54;
      const shield = ship.shields[side];
      this.bar(at.x, y, wide, chosen ? 7 : 5, ship.hull / ship.maxHull, color);
      if (shield.max > 0) this.bar(at.x, y - 7, wide, 3, shield.current / shield.max, '#5cc8ff');
      y -= shield.max > 0 || ship.mob?.def.sides ? 18 : 13;
    }
    if (name) this.text(name, at.x, y, chosen ? 14 : 12.5, color, chosen ? 700 : 600);
    pen.globalAlpha = 1;
  }
}
