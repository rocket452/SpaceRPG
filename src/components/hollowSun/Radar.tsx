import React, { useEffect, useRef } from 'react';
import type { HollowSunRaid } from '../../game/hollowSun/HollowSunRaid';
import { FACES, POWERS, RAID, SIDES } from '../../game/hollowSun/raidData';
import { polar, Spot } from '../../game/hollowSun/space';

const SPAN = RAID.arena + 6;

/** The whole arena from above, turned the way the camera looks. */
export const Radar: React.FC<{ raid: HollowSunRaid; size: number }> = ({ raid, size }) => {
  const canvas = useRef<HTMLCanvasElement>(null);

  // Drawn again whenever the display is, about 30 times a second
  useEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext('2d');
    if (!target || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (target.width !== size * ratio) target.width = target.height = size * ratio;
    const scale = size / 2 / SPAN;
    pen.setTransform(ratio, 0, 0, ratio, (size * ratio) / 2, (size * ratio) / 2);
    pen.clearRect(-size, -size, size * 2, size * 2);
    const sin = Math.sin(raid.viewYaw);
    const cos = Math.cos(raid.viewYaw);
    /** Screen position. The camera's view points up, and +X lies to its left. */
    const put = ({ x, z }: Spot): [number, number] => [-(x * cos - z * sin) * scale, -(x * sin + z * cos) * scale];
    const angle = (bearing: number) => -Math.PI / 2 - (bearing - raid.viewYaw);
    const circle = (at: Spot, radius: number, fill?: string, line?: string, wide = 1.5) => {
      pen.beginPath();
      pen.arc(...put(at), radius * scale, 0, Math.PI * 2);
      if (fill) { pen.fillStyle = fill; pen.fill(); }
      if (line) { pen.strokeStyle = line; pen.lineWidth = wide; pen.stroke(); }
    };
    const middle = { x: 0, z: 0 };
    circle(middle, SPAN, 'rgba(5, 12, 20, 0.82)');
    circle(middle, raid.edge, raid.eclipse?.lit ? 'rgba(255, 170, 70, 0.28)' : 'rgba(40, 60, 84, 0.35)', raid.edge < RAID.arena - 1 ? '#ff6a3c' : '#6d5a44');

    if (raid.eclipse) {
      raid.moons.forEach((m) => {
        if (m.state !== 'whole' && m.state !== 'cracking') return;
        const [from, to] = [angle(m.angle + RAID.eclipse.shade), angle(m.angle - RAID.eclipse.shade)];
        pen.beginPath();
        pen.arc(0, 0, RAID.arena * scale, from, to);
        pen.arc(0, 0, RAID.moon.orbit * scale, to, from, true);
        pen.fillStyle = m.state === 'cracking' ? 'rgba(255, 120, 60, 0.6)' : 'rgba(90, 175, 255, 0.75)';
        pen.fill();
      });
    }
    raid.burns.forEach((b) => circle(b, RAID.cinder.burnRadius, 'rgba(255, 74, 28, 0.45)'));
    raid.casts.forEach((cast) => {
      if (cast.power === 'sunlance') {
        const nose = raid.boss.rotation.y;
        pen.beginPath();
        pen.moveTo(0, 0);
        pen.arc(0, 0, RAID.arena * scale, angle(nose + RAID.sunlance.half), angle(nose - RAID.sunlance.half));
        pen.fillStyle = 'rgba(255, 176, 46, 0.3)';
        pen.fill();
      }
      if (cast.power === 'cinder') cast.marks.forEach((c) => circle(c.ship.position, RAID.cinder.radius, 'rgba(255, 77, 61, 0.35)', '#ff7a6b'));
      if (cast.power === 'starfall') circle(cast.spot, RAID.starfall.radius, 'rgba(53, 200, 255, 0.35)', '#8fe0ff');
      if (cast.power === 'hands') {
        [0, Math.PI].forEach((turn) => {
          pen.beginPath();
          pen.moveTo(0, 0);
          pen.lineTo(...put(polar(cast.angle + turn, raid.handReach(cast.angle + turn))));
          pen.strokeStyle = '#ffe6a8';
          pen.lineWidth = cast.acting ? 3.5 : 1.5;
          pen.stroke();
        });
      }
    });
    raid.moons.forEach((m) => (m.state === 'whole' || m.state === 'cracking') && circle(raid.moonAt(m), RAID.moon.radius, m.state === 'cracking' ? '#ff9a5c' : '#a49db8'));

    if (raid.stage !== 'won') {
      circle(middle, 12, '#2c2440');
      SIDES.forEach((side) => {
        const face = raid.faces[side];
        pen.beginPath();
        pen.arc(0, 0, 18 * scale, angle(raid.faceBearing(side) + 0.66), angle(raid.faceBearing(side) - 0.66));
        pen.strokeStyle = face.broken ? '#ffe9b0' : POWERS[FACES[side]].color;
        pen.lineWidth = face.broken ? 1.5 : 4.5;
        pen.setLineDash(face.broken ? [2, 3] : []);
        pen.stroke();
        pen.setLineDash([]);
      });
    }
    raid.motes.forEach((m) => m.flying && circle(m.ship.position, 3.2, POWERS.motes.color));
    raid.crew.forEach((c) => {
      if (c.down !== null || c.human) return;
      circle(c.ship.position, 4, c.color, '#08121b', 1.5);
    });
    const { ship, down } = raid.player;
    if (down === null) {
      pen.save();
      pen.translate(...put(ship.position));
      pen.rotate(-(ship.rotation.y - raid.viewYaw));
      pen.beginPath();
      pen.moveTo(0, -8);
      pen.lineTo(5, 6);
      pen.lineTo(0, 3);
      pen.lineTo(-5, 6);
      pen.closePath();
      pen.fillStyle = '#ffffff';
      pen.strokeStyle = '#08121b';
      pen.lineWidth = 1.5;
      pen.fill();
      pen.stroke();
      pen.restore();
    }
  });

  return <canvas ref={canvas} style={{ width: size, height: size }} role="img" aria-label="Arena from above" />;
};
