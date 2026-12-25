import React, { useEffect, useRef } from 'react';
import type { RaidBattle } from '../../game/raid/RaidBattle';
import type { Spot } from '../../game/raid/space';

export interface RadarTools {
  pen: CanvasRenderingContext2D;
  /** Pixels per unit. */
  scale: number;
  /** Screen position. The camera's view points up. */
  put: (at: Spot) => [number, number];
  /** Angle on the canvas for a bearing. */
  angle: (bearing: number) => number;
  circle: (at: Spot, radius: number, fill?: string, line?: string, wide?: number) => void;
}

interface RadarProps {
  raid: RaidBattle<any, any>;
  size: number;
  /** Draws the ground, the boss and its attacks. */
  paint: (raid: any, tools: RadarTools) => void;
}

/** The whole arena from above, turned the way the camera looks. */
export const Radar: React.FC<RadarProps> = ({ raid, size, paint }) => {
  const canvas = useRef<HTMLCanvasElement>(null);

  // Drawn again whenever the display is, about 30 times a second
  useEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext('2d');
    if (!target || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (target.width !== size * ratio) target.width = target.height = size * ratio;
    const scale = size / 2 / (raid.arena + 6);
    pen.setTransform(ratio, 0, 0, ratio, (size * ratio) / 2, (size * ratio) / 2);
    pen.clearRect(-size, -size, size * 2, size * 2);
    const sin = Math.sin(raid.viewYaw);
    const cos = Math.cos(raid.viewYaw);
    // +X lies to the left of where the camera looks
    const put = ({ x, z }: Spot): [number, number] => [-(x * cos - z * sin) * scale, -(x * sin + z * cos) * scale];
    const angle = (bearing: number) => -Math.PI / 2 - (bearing - raid.viewYaw);
    const circle = (at: Spot, radius: number, fill?: string, line?: string, wide = 1.5) => {
      pen.beginPath();
      pen.arc(...put(at), radius * scale, 0, Math.PI * 2);
      if (fill) { pen.fillStyle = fill; pen.fill(); }
      if (line) { pen.strokeStyle = line; pen.lineWidth = wide; pen.stroke(); }
    };
    circle({ x: 0, z: 0 }, raid.arena + 6, 'rgba(5, 12, 20, 0.82)');
    paint(raid, { pen, scale, put, angle, circle });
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
