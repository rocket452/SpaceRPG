import * as THREE from 'three';
import type { ShipEntity } from '../../../types';
import { FloatText, HuntingZoneController, threatColor } from '../HuntingZoneController';

const LIFE: Record<FloatText['kind'], number> = { hit: 0.9, crit: 1.2, hurt: 1.1, heal: 1.2, xp: 1.7, loot: 1.8, note: 1.4 };
const LOOK: Record<FloatText['kind'], { size: number; color: string; weight: number }> = {
  hit: { size: 15, color: '#ffffff', weight: 700 },
  crit: { size: 23, color: '#ffd84d', weight: 800 },
  hurt: { size: 19, color: '#ff6a5a', weight: 800 },
  heal: { size: 16, color: '#6df2ae', weight: 700 },
  xp: { size: 15, color: '#c9a7ff', weight: 700 },
  loot: { size: 14, color: '#ffe2a0', weight: 600 },
  note: { size: 15, color: '#d6e2ee', weight: 700 },
};
const FONT = 'ui-sans-serif, system-ui, sans-serif';

/** Names, health bars and rising numbers, drawn on a flat canvas over the 3D view. */
export class ZoneLabels {
  readonly canvas = document.createElement('canvas');
  private readonly pen = this.canvas.getContext('2d')!;
  private floats: (FloatText & { age: number; drift: number; slot: number })[] = [];
  private readonly spot = new THREE.Vector3();
  /** Where ships were drawn last, for clicking on them. */
  private readonly places = new Map<string, { x: number; y: number }>();
  private slot = 0;
  private width = 1;
  private height = 1;

  constructor() {
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  }

  update(dt: number, camera: THREE.PerspectiveCamera, zone: HuntingZoneController, hovered: string | null) {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(width * ratio) || this.canvas.height !== Math.round(height * ratio)) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.width = width;
    this.height = height;
    this.pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.pen.clearRect(0, 0, width, height);
    this.pen.textAlign = 'center';
    this.pen.textBaseline = 'middle';
    this.pen.lineJoin = 'round';

    this.places.clear();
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
      const color = mob.mode === 'return' ? '#8b98a8' : mob.def.hostile || fighting ? threatColor(mob.level, zone.progress.level) : '#ffe27a';
      const fade = chosen || fighting ? 1 : Math.min(1, (84 - distance) / 22) * 0.9;
      const named = chosen || hovered === ship.id || first.get(mob.camp)?.id === ship.id;
      this.plate(camera, ship, named ? `${mob.level}  ${ship.name}` : '', color, 5.5, chosen, chosen || ship.hull < ship.maxHull, fade);
    });

    zone.floats.splice(0).forEach((f) => {
      this.slot = (this.slot + 1) % 5;
      const wide = f.kind === 'hit' || f.kind === 'crit';
      this.floats.push({ ...f, age: 0, drift: wide ? (this.slot - 2) * 15 : 0, slot: this.slot });
    });
    this.floats = this.floats.filter((f) => (f.age += dt) < LIFE[f.kind]);
    let line = 0;
    this.floats.forEach((f) => {
      const at = this.project(camera, f.x, f.y + 2, f.z);
      if (!at) return;
      const part = f.age / LIFE[f.kind];
      const look = LOOK[f.kind];
      const pop = f.kind === 'crit' ? 1 + 0.5 * Math.max(0, 1 - f.age * 7) : 1 + 0.25 * Math.max(0, 1 - f.age * 9);
      const stack = f.kind === 'loot' || f.kind === 'xp' ? (line++ % 4) * 17 : 0;
      this.pen.globalAlpha = part < 0.65 ? 1 : 1 - (part - 0.65) / 0.35;
      this.text(f.text, at.x + f.drift, at.y - 14 - 46 * (1 - (1 - part) ** 2) - stack, look.size * pop, f.color ?? look.color, look.weight);
    });
    this.pen.globalAlpha = 1;
  }

  /** The ship nearest to a point on the screen, if it is close enough to mean it. */
  pick(x: number, y: number): string | null {
    let best: string | null = null;
    let nearest = 46;
    this.places.forEach((at, id) => {
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < nearest) {
        nearest = distance;
        best = id;
      }
    });
    return best;
  }

  private plate(camera: THREE.PerspectiveCamera, ship: ShipEntity, name: string, color: string, height: number, chosen: boolean, bar: boolean, fade: number) {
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
    if (bar) {
      const wide = chosen ? 74 : 54;
      const shield = ship.shields.front;
      this.bar(at.x, y, wide, chosen ? 7 : 5, ship.hull / ship.maxHull, color);
      if (shield.max > 0) this.bar(at.x, y - 7, wide, 3, shield.current / shield.max, '#5cc8ff');
      y -= shield.max > 0 ? 18 : 13;
    }
    if (name) this.text(name, at.x, y, chosen ? 14 : 12.5, color, chosen ? 700 : 600);
    pen.globalAlpha = 1;
  }

  private bar(x: number, y: number, wide: number, high: number, share: number, color: string) {
    const { pen } = this;
    pen.fillStyle = 'rgba(4, 10, 18, 0.78)';
    pen.fillRect(x - wide / 2 - 1.5, y - high / 2 - 1.5, wide + 3, high + 3);
    pen.fillStyle = color;
    pen.fillRect(x - wide / 2, y - high / 2, wide * Math.max(0, Math.min(1, share)), high);
  }

  private text(text: string, x: number, y: number, size: number, color: string, weight: number) {
    const { pen } = this;
    pen.font = `${weight} ${size}px ${FONT}`;
    pen.lineWidth = Math.max(2.5, size * 0.22);
    pen.strokeStyle = 'rgba(3, 8, 15, 0.85)';
    pen.strokeText(text, x, y);
    pen.fillStyle = color;
    pen.fillText(text, x, y);
  }

  private project(camera: THREE.PerspectiveCamera, x: number, y: number, z: number): { x: number; y: number } | null {
    const at = this.spot.set(x, y, z).project(camera);
    if (at.z > 1 || Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1) return null;
    return { x: ((at.x + 1) / 2) * this.width, y: ((1 - at.y) / 2) * this.height };
  }
}
