import React, { useEffect, useRef } from 'react';
import { HuntingZoneController, threatColor } from '../../game/zone/HuntingZoneController';
import { AREAS, CAMPS, ZONE_TUNING } from '../../game/zone/zoneData';
import { contractDef } from '../../game/zone/zoneProgress';

interface ZoneMapProps {
  zone: HuntingZoneController;
  size: number;
  /** The whole zone with north up, instead of the surroundings with the nose up. */
  whole?: boolean;
  onFly?: (x: number, z: number) => void;
}

const NEAR = 165;

/** Draws itself every time the HUD does. Forward is up, and left on the map is left in the view. */
export const ZoneMap: React.FC<ZoneMapProps> = ({ zone, size, whole = false, onFly }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const me = zone.player.ship;
  const range = whole ? ZONE_TUNING.edge + 20 : NEAR;
  const scale = size / 2 / range;

  useEffect(() => {
    const canvas = canvasRef.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * ratio) {
      canvas.width = size * ratio;
      canvas.height = size * ratio;
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, size, size);
    const middle = size / 2;
    const [sin, cos] = [Math.sin(me.rotation.y), Math.cos(me.rotation.y)];
    const at = (x: number, z: number): [number, number] => {
      if (whole) return [middle - x * scale, middle - z * scale];
      const dx = x - me.position.x;
      const dz = z - me.position.z;
      return [middle - (dx * cos - dz * sin) * scale, middle - (dx * sin + dz * cos) * scale];
    };
    const dot = (x: number, z: number, r: number, color: string) => {
      const [px, py] = at(x, z);
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(px, py, r, 0, Math.PI * 2);
      pen.fill();
    };
    const text = (label: string, px: number, py: number, color: string, weight = 600, high = 12) => {
      pen.font = `${weight} ${high}px ui-sans-serif, system-ui, sans-serif`;
      pen.textAlign = 'center';
      pen.fillStyle = color;
      pen.fillText(label, px, py);
    };

    pen.save();
    pen.beginPath();
    if (whole) pen.roundRect(0, 0, size, size, 14);
    else pen.arc(middle, middle, middle - 1, 0, Math.PI * 2);
    pen.clip();
    pen.fillStyle = '#071420';
    pen.fillRect(0, 0, size, size);

    AREAS.forEach((area) => {
      const [px, py] = at(area.x, area.z);
      const glow = pen.createRadialGradient(px, py, 0, px, py, area.radius * scale * 1.15);
      glow.addColorStop(0, `${area.color}55`);
      glow.addColorStop(0.75, `${area.color}2e`);
      glow.addColorStop(1, `${area.color}00`);
      pen.fillStyle = glow;
      pen.fillRect(0, 0, size, size);
    });
    const [hx, hy] = at(0, 0);
    pen.strokeStyle = '#6fe6ff';
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.arc(hx, hy, ZONE_TUNING.safeRadius * scale, 0, Math.PI * 2);
    pen.stroke();
    dot(0, 0, whole ? 5 : 4, '#6fe6ff');

    if (whole) {
      CAMPS.forEach((camp) => {
        const alive = zone.mobs.some((m) => m.mob!.camp === camp && !m.isDestroyed);
        dot(camp.x, camp.z, 4.5, alive ? threatColor(camp.levels[1], zone.progress.level) : '#3c4a5a');
        const [px, py] = at(camp.x, camp.z);
        text(camp.levels[0] === camp.levels[1] ? `${camp.levels[0]}` : `${camp.levels[0]}-${camp.levels[1]}`, px, py - 9, '#b9c8d6', 500, 11);
      });
      AREAS.forEach((area) => {
        const [px, py] = at(area.x, area.z);
        text(area.name, px, py - area.radius * scale - 8, area.color, 700, 14);
      });
      text('Haven Outpost', hx, hy + ZONE_TUNING.safeRadius * scale + 16, '#a9efff', 700, 13);
    } else {
      zone.mobs.forEach((m) => {
        if (m.isDestroyed) return;
        const mob = m.mob!;
        const color = mob.loaded ? '#ffd76a' : !mob.def.hostile && mob.mode !== 'fight' ? '#ffe27a' : threatColor(mob.level, zone.progress.level);
        dot(m.position.x, m.position.z, m.id === me.targetId ? 4 : 2.6, color);
      });
      zone.loot.forEach((pod) => dot(pod.x, pod.z, 2, '#fff0c2'));
    }
    zone.pilots.forEach((pilot) => {
      if (pilot.captain && !pilot.ship.isDestroyed) dot(pilot.ship.position.x, pilot.ship.position.z, 3.6, '#58b8ff');
    });
    const course = zone.player.ship.waypoint;
    if (course) dot(course.x, course.z, 3, '#ffffff');

    const [px, py] = at(me.position.x, me.position.z);
    pen.translate(px, py);
    if (whole) pen.rotate(-me.rotation.y);
    pen.fillStyle = '#ffffff';
    pen.beginPath();
    pen.moveTo(0, -8);
    pen.lineTo(5.5, 6);
    pen.lineTo(0, 3);
    pen.lineTo(-5.5, 6);
    pen.fill();
    pen.restore();

    if (whole) return;
    // On the rim: the way to the outpost and to the areas of your contracts
    const pointer = (x: number, z: number, color: string) => {
      const [tx, ty] = at(x, z);
      const angle = Math.atan2(ty - middle, tx - middle);
      if (Math.hypot(tx - middle, ty - middle) < middle - 8) return;
      pen.save();
      pen.translate(middle + Math.cos(angle) * (middle - 7), middle + Math.sin(angle) * (middle - 7));
      pen.rotate(angle);
      pen.fillStyle = color;
      pen.strokeStyle = '#04101a';
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(6, 0);
      pen.lineTo(-4, -5.5);
      pen.lineTo(-4, 5.5);
      pen.closePath();
      pen.stroke();
      pen.fill();
      pen.restore();
    };
    pointer(0, 0, '#6fe6ff');
    zone.progress.contracts.forEach((c) => {
      const area = AREAS.find((a) => a.id === contractDef(c.id)?.area);
      if (area && zone.area !== area) pointer(area.x, area.z, area.color);
    });
  });

  const click = (e: React.MouseEvent) => {
    if (!onFly) return;
    const box = canvasRef.current!.getBoundingClientRect();
    const x = (size / 2 - (e.clientX - box.left)) / scale;
    const y = (size / 2 - (e.clientY - box.top)) / scale;
    if (whole) return onFly(x, y);
    const [sin, cos] = [Math.sin(me.rotation.y), Math.cos(me.rotation.y)];
    onFly(me.position.x + x * cos + y * sin, me.position.z - x * sin + y * cos);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={click}
      style={{ width: size, height: size }}
      className={onFly ? 'cursor-pointer' : undefined}
      role="img"
      aria-label={whole ? 'Map of Haven Reach. Click to fly there.' : 'Surroundings of your ship. Click to fly there.'}
    />
  );
};
