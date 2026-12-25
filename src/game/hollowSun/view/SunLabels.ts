import type * as THREE from 'three';
import { RisingLook, ScreenLabels } from '../../../fx/ScreenLabels';
import type { Crew, FloatKind, HollowSunRaid } from '../HollowSunRaid';
import { FACES, POWERS, RAID, SIDES } from '../raidData';
import { gap, polar } from '../space';

const LOOKS: Record<FloatKind, RisingLook> = {
  hit: { size: 16, color: '#ffffff', weight: 700, life: 0.9, spread: true },
  crit: { size: 27, color: '#ffd84d', weight: 800, life: 1.3, spread: true, pop: 0.6 },
  hurt: { size: 21, color: '#ff6a5a', weight: 800, life: 1.1 },
  heal: { size: 17, color: '#6df2ae', weight: 700, life: 1.2 },
  note: { size: 16, color: '#d6e2ee', weight: 700, life: 1.6 },
};

/** Names, countdowns over attacks and rising numbers of the raid. */
export class RaidLabels extends ScreenLabels<FloatKind> {
  constructor() {
    super(LOOKS);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, raid: HollowSunRaid, hovered: string | null) {
    if (!this.begin()) return;
    raid.crew.forEach((c) => c.down === null && this.crewPlate(camera, raid, c, hovered === c.ship.id));
    raid.motes.forEach((m) => {
      if (!m.flying) return;
      const { x, z } = m.ship.position;
      const hull = this.project(camera, x, 0, z);
      if (hull) this.places.set(m.ship.id, hull);
      const at = this.project(camera, x, 3.4, z);
      if (at) this.bar(at.x, at.y, 34, 4, m.ship.hull / m.ship.maxHull, POWERS.motes.color);
    });

    if (raid.stage === 'fight') {
      const { mark } = raid;
      SIDES.forEach((side) => {
        const face = raid.faces[side];
        const spot = polar(raid.faceBearing(side), face.broken ? 24 : 21);
        const at = this.project(camera, spot.x, face.broken ? 5 : 11.5, spot.z);
        if (!at || !this.turnedToCamera(camera, raid.faceBearing(side))) return;
        const power = POWERS[FACES[side]];
        if (face.broken) this.badge(at.x, at.y, `Open  ${Math.ceil(face.left)}`, '#2b1a02', '#ffd76a', 15);
        else if (side === mark) {
          this.badge(at.x, at.y, 'Break this side', '#ffffff', power.color, 13.5);
          this.bar(at.x, at.y + 19, 96, 5, raid.boss.shields[side].current / raid.boss.shields[side].max, power.color);
        }
      });
    }

    raid.casts.forEach((cast) => {
      const left = Math.max(0, cast.total - cast.age);
      if (cast.power === 'starfall') {
        const at = this.project(camera, cast.spot.x, 1, cast.spot.z);
        if (!at) return;
        const need = Math.min(RAID.starfall.need, raid.alive().length);
        const here = raid.soakers(cast);
        this.text(`${here} / ${need}`, at.x, at.y - 34, 24, here >= need ? '#8dffb0' : '#9fe4ff', 800);
        this.text(`${left.toFixed(1)} s`, at.x, at.y - 13, 14, '#d9f3ff', 700);
      } else if (cast.power === 'cinder') {
        cast.marks.forEach((c) => {
          const at = this.project(camera, c.ship.position.x, 8.5, c.ship.position.z);
          if (at) this.text(left.toFixed(1), at.x, at.y - 8, c.human ? 26 : 19, '#ff9180', 800);
        });
      }
    });
    this.rise(dt, camera, raid.floats);
  }

  private crewPlate(camera: THREE.PerspectiveCamera, raid: HollowSunRaid, c: Crew, hovered: boolean) {
    const { x, z } = c.ship.position;
    const hull = this.project(camera, x, 0, z);
    if (hull && !c.human) this.places.set(c.ship.id, hull);
    if (c.human) return;
    const at = this.project(camera, x, 6.4, z);
    if (!at) return;
    const mine = raid.player.kit.role === 'healer' && raid.patient(raid.player) === c;
    const share = c.ship.hull / c.ship.maxHull;
    this.pen.globalAlpha = mine || hovered ? 1 : 0.85;
    this.text(c.ship.name.split(' ')[0], at.x, at.y, mine || hovered ? 14.5 : 12.5, c.color, mine ? 800 : 600);
    if (share < 0.995 || raid.player.kit.role === 'healer') this.bar(at.x, at.y + 11, 44, 4, share, share < 0.35 ? '#ff5f52' : '#6fe39a');
    this.pen.globalAlpha = 1;
    // Something that they say is easier to place next to them than in the chat
    const line = [...raid.chat].reverse().find((l) => l.who === c.ship.name);
    if (line && raid.time - line.at < 2.6) this.badge(at.x, at.y - 19, line.text, '#0b1822', c.color, 12);
  }

  private turnedToCamera(camera: THREE.PerspectiveCamera, face: number): boolean {
    const spot = polar(face, 21);
    return gap(camera.position, spot) < gap(camera.position, { x: 0, z: 0 }) + 6;
  }

  private badge(x: number, y: number, text: string, color: string, back: string, size: number) {
    const { pen } = this;
    pen.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
    const wide = pen.measureText(text).width + size;
    pen.fillStyle = 'rgba(3, 8, 15, 0.6)';
    pen.beginPath();
    pen.roundRect(x - wide / 2 - 1.5, y - size * 0.8 - 1.5, wide + 3, size * 1.6 + 3, size * 0.55);
    pen.fill();
    pen.fillStyle = back;
    pen.beginPath();
    pen.roundRect(x - wide / 2, y - size * 0.8, wide, size * 1.6, size * 0.45);
    pen.fill();
    pen.fillStyle = color;
    pen.fillText(text, x, y + 0.5);
  }
}
