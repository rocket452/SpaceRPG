import React, { useEffect, useRef } from 'react';
import { GROUND_TUNING } from '../../game/burningGround';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import type { ShipEntity } from '../../types';

interface FleetRadarProps {
  engine: SpaceCombatEngine;
  size: number;
  onSelect: (id: string) => void;
  onFly: (x: number, z: number) => void;
}
type Spot = { x: number; z: number };

const FRIEND = '#58b8ff';
const ENEMY = '#ff6a5a';
const LINE = '#08121b';

/** Where the radar is centred, and how far it reaches. In the Leviathan fight it shows the whole arena. */
function frame({ player, bossRaidController, siegeController, duel }: SpaceCombatEngine): { centre: Spot; range: number } {
  if (bossRaidController) return { centre: bossRaidController.bossAnchor, range: 118 };
  return { centre: player.position, range: siegeController ? 270 : duel ? 125 : 230 };
}

/** The ships around you from above, turned the way the camera looks. A click picks a ship or sets a course. */
export const FleetRadar: React.FC<FleetRadarProps> = ({ engine, size, onSelect, onFly }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const middle = size / 2;

  // Drawn again whenever the display is, about 30 times a second
  useEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext('2d');
    if (!target || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (target.width !== size * ratio) target.width = target.height = size * ratio;
    const { player, viewYaw, bossRaidController: raid, siegeController: siege } = engine;
    const { centre, range } = frame(engine);
    const scale = middle / range;
    const [sin, cos] = [Math.sin(viewYaw), Math.cos(viewYaw)];
    // +X lies to the left of where the camera looks
    const put = ({ x, z }: Spot): [number, number] => {
      const [dx, dz] = [x - centre.x, z - centre.z];
      return [-(dx * cos - dz * sin) * scale, -(dx * sin + dz * cos) * scale];
    };
    const dot = ([x, y]: [number, number], r: number, fill: string, line = LINE) => {
      pen.beginPath();
      pen.arc(x, y, r, 0, Math.PI * 2);
      pen.fillStyle = fill;
      pen.fill();
      pen.strokeStyle = line;
      pen.lineWidth = 1.5;
      pen.stroke();
    };
    const path = (from: Spot, to: Spot, color: string, wide: number) => {
      pen.beginPath();
      pen.moveTo(...put(from));
      pen.lineTo(...put(to));
      pen.strokeStyle = color;
      pen.lineWidth = wide;
      pen.stroke();
    };
    /** Keeps what is out of reach on the rim. */
    const rim = ([x, y]: [number, number]): [number, number] => {
      const far = Math.hypot(x, y);
      return far > middle - 8 ? [(x / far) * (middle - 8), (y / far) * (middle - 8)] : [x, y];
    };

    pen.setTransform(ratio, 0, 0, ratio, middle * ratio, middle * ratio);
    pen.clearRect(-size, -size, size * 2, size * 2);
    pen.save();
    pen.beginPath();
    pen.arc(0, 0, middle - 1, 0, Math.PI * 2);
    pen.fillStyle = 'rgba(5, 12, 20, 0.82)';
    pen.fill();
    pen.clip();

    engine.asteroids.forEach((rock) => {
      pen.beginPath();
      pen.arc(...put(rock.position), Math.max(1.2, rock.radius * scale), 0, Math.PI * 2);
      pen.fillStyle = 'rgba(148, 163, 184, 0.32)';
      pen.fill();
    });

    if (engine.duel) engine.projectiles.forEach((shot) => { if (shot.isTorpedo) dot(put(shot.position), 2.5, shot.color); });

    if (raid) {
      const { targetedAttack: beam, bossShip, ground } = raid;
      ground.lanes.forEach(({ bearing, from, to, age }) => {
        const [sin, cos, wide] = [Math.sin(bearing), Math.cos(bearing), GROUND_TUNING.halfWidth];
        const corner = (along: number, across: number) => put({ x: bossShip.position.x + sin * along + cos * across, z: bossShip.position.z + cos * along - sin * across });
        pen.beginPath();
        [corner(from, -wide), corner(to, -wide), corner(to, wide), corner(from, wide)].forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
        pen.closePath();
        const burns = age >= GROUND_TUNING.delay;
        pen.fillStyle = burns ? 'rgba(255, 110, 40, 0.42)' : 'rgba(255, 110, 40, 0.16)';
        pen.fill();
        pen.strokeStyle = 'rgba(255, 150, 80, 0.8)';
        pen.lineWidth = 1;
        if (!burns) pen.stroke();
      });
      if (beam.state === 'charging') path(bossShip.position, raid.beamTarget.position, beam.isIntercepted ? '#7ef0b8' : '#ff6a5a', 5);
      raid.generators.forEach(({ arc, state }) => {
        if (state !== 'open') return;
        const toward = raid.sideBearing(arc);
        const [x, y] = put({ x: bossShip.position.x + Math.sin(toward) * 30, z: bossShip.position.z + Math.cos(toward) * 30 });
        const at = Math.atan2(y, x);
        pen.beginPath();
        pen.moveTo(0, 0);
        pen.arc(0, 0, 58 * scale, at - Math.PI / 4, at + Math.PI / 4);
        pen.closePath();
        pen.fillStyle = 'rgba(255, 215, 106, 0.28)';
        pen.fill();
      });
    }
    if (siege) [siege.alphaStarbase, siege.betaStarbase].forEach((base) => {
      if (base.isDestroyed) return;
      const [x, y] = rim(put(base.position));
      pen.fillStyle = base.team === player.team ? FRIEND : ENEMY;
      pen.fillRect(x - 6, y - 6, 12, 12);
    });
    if (player.waypoint) {
      path(player.position, player.waypoint, 'rgba(255, 255, 255, 0.45)', 1);
      dot(put(player.waypoint), 3, '#ffffff');
    }

    engine.enemies.forEach((ship: ShipEntity) => {
      if (ship.isDestroyed || ship === siege?.alphaStarbase || ship === siege?.betaStarbase) return;
      const generator = ship.raidRole === 'generator';
      const color = generator ? '#ffd76a' : ship.team === player.team ? FRIEND : ENEMY;
      const spot = rim(put(ship.position));
      const chosen = ship.id === player.targetId;
      dot(spot, ship.raidRole === 'boss' ? 9 : generator ? 3.5 : ship.isMinion ? 2.6 : 4.5, color, chosen ? '#ffffff' : LINE);
    });

    pen.translate(...rim(put(player.position)));
    pen.rotate(-(player.rotation.y - viewYaw));
    pen.beginPath();
    pen.moveTo(0, -8);
    pen.lineTo(5, 6);
    pen.lineTo(0, 3);
    pen.lineTo(-5, 6);
    pen.closePath();
    pen.fillStyle = '#ffffff';
    pen.strokeStyle = LINE;
    pen.lineWidth = 1.5;
    pen.fill();
    pen.stroke();
    pen.restore();
  });

  const click = (e: React.MouseEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const { centre, range } = frame(engine);
    const scale = (range / middle) * (size / box.width);
    const x = (middle * (box.width / size) - (e.clientX - box.left)) * scale;
    const y = (middle * (box.height / size) - (e.clientY - box.top)) * scale;
    const [sin, cos] = [Math.sin(engine.viewYaw), Math.cos(engine.viewYaw)];
    const spot = { x: centre.x + x * cos + y * sin, z: centre.z - x * sin + y * cos };
    const far = (s: ShipEntity) => Math.hypot(s.position.x - spot.x, s.position.z - spot.z);
    const hit = engine.enemies.filter((s) => !s.isDestroyed && far(s) < 9 * scale).sort((a, b) => far(a) - far(b))[0];
    if (hit) onSelect(hit.id);
    else onFly(spot.x, spot.z);
  };

  return (
    <canvas ref={canvas} onClick={click} style={{ width: size, height: size }} className="cursor-pointer" role="img"
      title="Click a ship to target it, or empty space to fly there" aria-label="Radar. Click a ship to target it, or empty space to fly there." />
  );
};
