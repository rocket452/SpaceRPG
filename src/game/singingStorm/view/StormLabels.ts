import type * as THREE from 'three';
import { SIDES } from '../../raid/crewData';
import { CrewLabels } from '../../raid/view/CrewLabels';
import type { SingingStormRaid } from '../SingingStormRaid';
import { OPPOSITE, PART_NAME, POWERS, STORM, TONE_COLOR, TONE_OF } from '../stormData';

const INK = '#ffffff';

/** Marks on Ondrith's harness and countdowns over its attacks. */
export class StormLabels extends CrewLabels<SingingStormRaid> {
  constructor() {
    super(POWERS.echoes.color);
  }

  protected label(camera: THREE.PerspectiveCamera, raid: SingingStormRaid) {
    const { boss, mark, grounded } = raid;
    if (raid.stage === 'fight' && raid.exposed && !raid.banner) {
      if (grounded > 0) {
        const at = this.project(camera, boss.position.x, 14, boss.position.z);
        if (at) this.badge(at.x, at.y, `Stunned  ${Math.ceil(grounded)}`, '#2b1a02', '#ffd76a', 19);
      } else SIDES.forEach((side) => {
        const face = raid.faces[side];
        // Only the pair that matters now
        if (side !== mark && (!face.broken || OPPOSITE[side] !== mark)) return;
        const spot = raid.stand(side, 0, side === 'front' || side === 'back' ? -16 : -18);
        const at = this.project(camera, spot.x, 9, spot.z);
        if (!at) return;
        if (face.broken) return this.badge(at.x, at.y, `Open  ${Math.ceil(face.left)}`, '#2b1a02', '#ffd76a', 14);
        const color = TONE_COLOR[TONE_OF[side]];
        this.badge(at.x, at.y, `Break the ${PART_NAME[side]}`, INK, color, 13.5);
        this.bar(at.x, at.y + 19, 110, 5, boss.shields[side].current / boss.shields[side].max, color);
      });
    }

    raid.casts.forEach((cast) => {
      const left = Math.max(0, cast.total - cast.age);
      if (cast.power === 'wire') {
        cast.marks.forEach((c) => {
          const at = this.project(camera, c.ship.position.x, 8.5, c.ship.position.z);
          if (at) this.text(left.toFixed(1), at.x, at.y - 8, c.human ? 26 : 19, POWERS.wire.color, 800);
        });
      } else if (cast.power === 'breach' && cast.age > STORM.breach.dive * 0.7) this.countdown(camera, cast.spot.x, cast.spot.z, left);
    });
    const hole = raid.deep?.hole;
    if (hole) this.countdown(camera, hole.at.x, hole.at.z, hole.left);

    if (!raid.deep || raid.deep.strike !== null) return;
    raid.beacons.forEach((beacon) => {
      const { x, z } = raid.beaconAt(beacon);
      const at = this.project(camera, x, 18, z);
      if (!at) return;
      const mine = raid.goalBeacon === beacon;
      if (beacon.charge >= 1) return this.badge(at.x, at.y, 'Ready', INK, '#5fd4ec', 13);
      if (mine) this.badge(at.x, at.y - 20, 'Your beacon', INK, TONE_COLOR[beacon.tone], 14);
      this.bar(at.x, at.y, mine ? 100 : 66, 6, beacon.charge, TONE_COLOR[beacon.tone]);
    });
  }

  private countdown(camera: THREE.PerspectiveCamera, x: number, z: number, left: number) {
    const at = this.project(camera, x, 1, z);
    if (at) this.text(left.toFixed(1), at.x, at.y - 14, 24, '#bfe9ff', 800);
  }
}
