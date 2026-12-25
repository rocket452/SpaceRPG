import type * as THREE from 'three';
import { SIDES } from '../../raid/crewData';
import { gap, polar } from '../../raid/space';
import { CrewLabels } from '../../raid/view/CrewLabels';
import type { HollowSunRaid } from '../HollowSunRaid';
import { FACES, POWERS, RAID } from '../sunData';

/** Marks on Caldrith's faces and countdowns over its attacks. */
export class SunLabels extends CrewLabels<HollowSunRaid> {
  constructor() {
    super(POWERS.motes.color);
  }

  protected label(camera: THREE.PerspectiveCamera, raid: HollowSunRaid) {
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
  }

  private turnedToCamera(camera: THREE.PerspectiveCamera, face: number): boolean {
    const spot = polar(face, 21);
    return gap(camera.position, spot) < gap(camera.position, { x: 0, z: 0 }) + 6;
  }
}
