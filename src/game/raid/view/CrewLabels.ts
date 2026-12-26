import type * as THREE from 'three';
import { RisingLook, ScreenLabels } from '../../../fx/ScreenLabels';
import type { Crew, FloatKind, RaidBattle } from '../RaidBattle';

const LOOKS: Record<FloatKind, RisingLook> = {
  hit: { size: 16, color: '#ffffff', weight: 700, life: 0.9, spread: true },
  crit: { size: 27, color: '#ffd84d', weight: 800, life: 1.3, spread: true, pop: 0.6 },
  hurt: { size: 21, color: '#ff6a5a', weight: 800, life: 1.1 },
  heal: { size: 17, color: '#6df2ae', weight: 700, life: 1.2 },
  note: { size: 16, color: '#d6e2ee', weight: 700, life: 1.6 },
};

/** Names of the crew, bars of small enemies and rising numbers. */
export abstract class CrewLabels<R extends RaidBattle<any, any> = any> extends ScreenLabels<FloatKind> {
  constructor(private readonly minionColor: string) {
    super(LOOKS);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, raid: R, hovered: string | null) {
    if (!this.begin()) return;
    raid.crew.forEach((c) => c.down === null && this.crewPlate(camera, raid, c, hovered === c.ship.id));
    raid.minions.forEach((m) => {
      if (!m.flying) return;
      const { x, z } = m.ship.position;
      const hull = this.project(camera, x, 0, z);
      if (hull) this.places.set(m.ship.id, hull);
      const at = this.project(camera, x, 3.4, z);
      // The one that the player's guns fire at has the bigger bar
      const chosen = raid.player.ship.targetId === m.ship.id;
      if (at) this.bar(at.x, at.y, chosen ? 54 : 34, chosen ? 7 : 4, m.ship.hull / m.ship.maxHull, this.minionColor);
    });
    this.label(camera, raid);
    this.rise(dt, camera, raid.floats);
  }

  /** Marks and countdowns that only this raid has. */
  protected abstract label(camera: THREE.PerspectiveCamera, raid: R): void;

  private crewPlate(camera: THREE.PerspectiveCamera, raid: R, c: Crew, hovered: boolean) {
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

  protected badge(x: number, y: number, text: string, color: string, back: string, size: number) {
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
