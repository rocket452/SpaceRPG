import type * as THREE from 'three';
import type { RisingLook } from '../../../fx/ScreenLabels';
import type { ShieldArcKey, ShipEntity } from '../../../types';
import { SpaceCombatEngine } from '../../spaceCombatEngine';
import type { FloatKind } from '../../zone/HuntingZoneController';
import { MobLabels } from '../../zone/view/MobLabels';
import { walled } from '../belts';
import { WILD } from '../campData';
import { gap } from '../craft';
import { HERO } from '../heroes';
import type { WarController } from '../WarController';
import { FLEETS } from '../warData';

const LOOKS: Record<FloatKind, RisingLook> = {
  hit: { size: 15, color: '#ffffff', weight: 700, life: 0.9, spread: true },
  crit: { size: 19, color: '#ffd84d', weight: 800, life: 1.1, spread: true, pop: 0.4 },
  hurt: { size: 19, color: '#ff6a5a', weight: 800, life: 1.1 },
  heal: { size: 16, color: '#6df2ae', weight: 700, life: 1.2 },
  xp: { size: 15, color: '#c9a7ff', weight: 700, life: 1.7, stack: true },
  loot: { size: 14, color: '#ffe2a0', weight: 600, life: 1.8, stack: true },
  note: { size: 15, color: '#d6e2ee', weight: 700, life: 1.4 },
};
const HEIGHT = { small: 4.5, medium: 6, large: 8.5, station: 13 };

/** Names and health bars of the war. In a crowd only what matters gets one: the target, heroes, and ships that are hurt. */
export class WarLabels extends MobLabels<FloatKind> {
  /** Whether a ship follows the Rally of the player. */
  private leads: (ship: ShipEntity) => boolean = () => false;

  constructor() {
    super(LOOKS);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, war: WarController, hovered: string | null) {
    if (!this.begin()) return;
    const me = war.player.ship;
    this.leads = (ship) => war.player.rally > 0 && ship.team === me.team && gap(ship.position, me.position) < HERO.rally.reach;
    war.moons.forEach(({ def, left }) => {
      const away = gap(def, me.position);
      if (away > 190 || me.isDestroyed) return;
      const at = this.project(camera, def.x, 6, def.z);
      if (!at || this.covered(at.x, at.y, !!me.targetId)) return;
      this.pen.globalAlpha = Math.min(1, (190 - away) / 50) * 0.85;
      this.text(def.name, at.x, at.y - 16, 13, def.color, 700);
      this.text(left > 0 ? `${Math.round(left)} crystal` : 'Mined out', at.x, at.y, 11.5, '#c6d3e2', 600);
      this.pen.globalAlpha = 1;
    });

    // No names for what a belt hides
    const behind = (ship: ShipEntity) => walled(me.position, ship.position);
    for (const ship of war.all) {
      const craft = ship.craft!;
      const away = gap(ship.position, me.position);
      const chosen = me.targetId === ship.id;
      const pointed = hovered === ship.id;
      const reach = craft.station ? 200 : 150;
      if (!chosen && (away > reach || behind(ship))) continue;
      const { color } = FLEETS[war.sideOf(ship)];
      const foe = craft.side !== war.player.side;
      const hurt = ship.hull < ship.maxHull * 0.995;
      const name = chosen || pointed || (craft.station && away < 130) ? craft.def.name : '';
      const bar = chosen || (hurt && away < (foe ? 120 : 90)) || craft.built < 1;
      const fade = chosen || pointed ? 1 : Math.min(1, (reach - away) / 40) * (foe ? 0.95 : 0.75);
      const mine = craft.founder === me.id && craft.built >= 1;
      this.plate(camera, ship, mine && name ? `Your refinery, ${Math.round(craft.earned)} so far` : name, mine && name ? '#8ff7e0' : color, HEIGHT[craft.def.size], chosen, bar, chosen, fade, me);
    }
    war.camps.sites.forEach(({ mobs }) => {
      const first = [...mobs].sort((a, b) => gap(a.position, me.position) - gap(b.position, me.position))[0];
      mobs.forEach((ship) => {
        const mob = ship.mob!;
        const away = gap(ship.position, me.position);
        const chosen = me.targetId === ship.id;
        const fighting = mob.mode === 'fight' && mob.prey === me.id;
        const reach = chosen || fighting || ship.craft!.def.size === 'large' ? 160 : 95;
        if (away > reach || (!chosen && behind(ship))) return;
        // One name for a whole camp
        const name = chosen || hovered === ship.id || ship === first ? `${mob.level}  ${ship.name}` : '';
        this.plate(camera, ship, name, mob.mode === 'return' ? '#8b98a8' : WILD.color, ship.craft!.def.size === 'large' ? 10 : 5.5, chosen, chosen || ship.hull < ship.maxHull, chosen || fighting, chosen || fighting ? 1 : Math.min(1, (reach - away) / 25) * 0.9, me);
      });
    });
    for (const rival of war.rivals) {
      if (!war.rivalSeen(rival) || gap(rival.ship.position, me.position) >= 190 || (me.targetId !== rival.ship.id && behind(rival.ship))) continue;
      this.plate(camera, rival.ship, `${rival.level}  ${rival.ship.name}`, '#ff9d86', 7, me.targetId === rival.ship.id, true, true, 1, me);
    }
    const { mate } = war;
    if (mate && !mate.ship.isDestroyed && gap(mate.ship.position, me.position) < 190) {
      this.plate(camera, mate.ship, `${mate.level}  ${mate.ship.name}`, FLEETS.tide.color, 7, me.targetId === mate.ship.id, true, false, 1, me);
    }
    this.rise(dt, camera, war.floats);
  }

  /** Behind the panels at the top nothing can be read. */
  private covered(x: number, y: number, target: boolean): boolean {
    const middle = Math.abs(x - this.width / 2);
    return (middle < 250 && y < 122) || (target && middle < 215 && y < 268) || (x < 262 && y < 170) || (x > this.width - 225 && y < 365);
  }

  private plate(
    camera: THREE.PerspectiveCamera, ship: ShipEntity, name: string, color: string, height: number, chosen: boolean, bar: boolean, shields: boolean, fade: number, me: ShipEntity
  ) {
    const body = this.project(camera, ship.position.x, ship.position.y, ship.position.z);
    if (body) this.places.set(ship.id, body);
    const at = this.project(camera, ship.position.x, ship.position.y + height, ship.position.z);
    if (!at || this.covered(at.x, at.y, !!me.targetId)) return;
    const { pen } = this;
    const { craft } = ship;
    pen.globalAlpha = Math.max(0, fade);
    let y = this.state(ship, at.x, at.y);
    if (craft && craft.built < 1) {
      this.bar(at.x, y, 64, 5, craft.built, '#f2b632');
      this.text('Under construction', at.x, y - 11, 11.5, '#ffe2a0', 600);
      y -= 24;
    } else if (bar) {
      const wide = chosen ? 74 : craft?.station ? 60 : 38;
      this.bar(at.x, y, wide, chosen ? 7 : 4, ship.hull / ship.maxHull, color);
      if (shields) {
        // The side that the player would hit
        const side: ShieldArcKey = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, me.position);
        const { current, max } = ship.shields[side];
        this.bar(at.x, y - 7, wide, 3, max ? current / max : 0, '#5cc8ff');
        y -= 7;
      }
      y -= 12;
    }
    if (craft && craft.muted > 0) {
      this.text('Dark', at.x, y, 12, '#c3acff', 700);
      y -= 14;
    } else if (craft && craft.stalled > 0 && !ship.mob) {
      this.text('Engines down', at.x, y, 12, '#ffdf9a', 700);
      y -= 14;
    }
    const led = !!craft && !craft.station && !ship.mob && !!craft.def.power && this.leads(ship);
    if (craft && (craft.liftFor > 0 || led)) {
      // Two chevrons: a Solace made it stronger, or it follows the player
      pen.strokeStyle = led ? '#8ff7e0' : '#ffe08a';
      pen.lineWidth = 2;
      pen.beginPath();
      [0, 4.5].forEach((up) => {
        pen.moveTo(at.x - 6, y + 4 - up);
        pen.lineTo(at.x, y - up);
        pen.lineTo(at.x + 6, y + 4 - up);
      });
      pen.stroke();
      y -= 14;
    }
    if (name) this.text(name, at.x, y, chosen ? 14 : 12.5, color, chosen ? 700 : 600);
    pen.globalAlpha = 1;
  }
}
