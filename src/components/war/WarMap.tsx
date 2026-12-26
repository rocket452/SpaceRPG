import React, { useEffect, useRef } from 'react';
import type { ShipEntity } from '../../types';
import type { WarController } from '../../game/war/WarController';
import { COLOSSUS, WILD } from '../../game/war/campData';
import { INTENT_COLORS } from '../../game/war/intents';
import { BELTS, FLEETS, HOME, SIDES_OF_WAR, WAR } from '../../game/war/warData';

interface WarMapProps {
  war: WarController;
  size: number;
  /** The whole map with the enemy at the top, instead of the surroundings with the nose up. */
  whole?: boolean;
  onFly: (x: number, z: number) => void;
}
const NEAR = 215;
const clock = (seconds: number) => `${Math.floor(Math.ceil(seconds) / 60)}:${String(Math.ceil(seconds) % 60).padStart(2, '0')}`;
const TINT = { tide: '#5fe0d0', cinder: '#ff7a5c' };

/** Draws itself every time the display does. Forward is up, and left on the map is left in the view. */
export const WarMap: React.FC<WarMapProps> = ({ war, size, whole = false, onFly }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const me = war.player.ship;
  const scale = size / 2 / (whole ? WAR.edge + 14 : NEAR);

  useEffect(() => {
    const canvas = canvasRef.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * ratio) canvas.width = canvas.height = size * ratio;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, size, size);
    const middle = size / 2;
    const [sin, cos] = [Math.sin(me.rotation.y), Math.cos(me.rotation.y)];
    const at = (x: number, z: number): [number, number] => {
      if (whole) return [middle - x * scale, middle - z * scale];
      const [dx, dz] = [x - me.position.x, z - me.position.z];
      return [middle - (dx * cos - dz * sin) * scale, middle - (dx * sin + dz * cos) * scale];
    };
    const circle = (x: number, z: number, r: number) => {
      const [px, py] = at(x, z);
      pen.beginPath();
      pen.arc(px, py, r, 0, Math.PI * 2);
    };
    const dot = (x: number, z: number, r: number, color: string) => {
      circle(x, z, r);
      pen.fillStyle = color;
      pen.fill();
    };
    const text = (label: string, px: number, py: number, color: string, weight = 600, high = 12) => {
      pen.font = `${weight} ${high}px ui-sans-serif, system-ui, sans-serif`;
      pen.textAlign = 'center';
      pen.lineWidth = 3;
      pen.strokeStyle = '#04101a';
      pen.strokeText(label, px, py);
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

    // Belts, with the turn of the map in them
    const [ox, oy] = at(0, 0);
    const turned = whole ? 0 : me.rotation.y;
    BELTS.forEach((belt) => {
      const way = (degrees: number) => -Math.PI / 2 - (degrees * Math.PI) / 180 + turned;
      pen.beginPath();
      pen.arc(ox, oy, belt.radius * scale, way(belt.from), way(belt.to), true);
      pen.lineWidth = belt.wide * 2 * scale;
      pen.strokeStyle = 'rgba(126, 142, 166, 0.2)';
      pen.stroke();
    });
    if (!whole) {
      war.rocks.forEach((r) => !r.cover && Math.hypot(r.position.x - me.position.x, r.position.z - me.position.z) < NEAR + 10 && dot(r.position.x, r.position.z, Math.max(1.2, r.radius * scale), '#66758a'));
    }
    pen.lineWidth = 1.5;
    SIDES_OF_WAR.forEach((side) => {
      if (!war.command[side]) return;
      circle(HOME[side].x, HOME[side].z, WAR.dock * scale);
      pen.strokeStyle = `${TINT[side]}99`;
      pen.stroke();
    });
    war.moons.forEach(({ def, refinery, left }) => {
      dot(def.x, def.z, def.radius * scale, '#33415a');
      circle(def.x, def.z, def.radius * scale);
      pen.fillStyle = `${def.color}${left > 0 ? '66' : '18'}`;
      pen.fill();
      if (!whole) return;
      // The ring says whose moon it is
      if (refinery) {
        circle(def.x, def.z, (def.radius + 9) * scale);
        pen.strokeStyle = TINT[war.sideOf(refinery)];
        pen.lineWidth = 2.5;
        pen.stroke();
      }
      const [px, py] = at(def.x, def.z);
      text(def.name, px, py - (def.radius + 14) * scale - 4, def.color, 700, 12.5);
    });

    const mark = (ship: ShipEntity) => {
      const { station, def, kind } = ship.craft!;
      const side = war.sideOf(ship);
      if (side === 'cinder' && !ship.craft!.seen) return;
      const color = ship.id === me.targetId ? '#ffffff' : TINT[side];
      if (!station) return dot(ship.position.x, ship.position.z, def.size === 'large' ? 3.6 : kind === 'miner' || kind === 'builder' ? 1.5 : 2.3, color);
      const [px, py] = at(ship.position.x, ship.position.z);
      const r = kind === 'command' ? 7 : kind === 'turret' ? 2.6 : 4;
      pen.fillStyle = color;
      pen.globalAlpha = ship.craft!.built < 1 ? 0.5 : 1;
      pen.save();
      pen.translate(px, py);
      pen.rotate(Math.PI / 4);
      pen.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
      pen.restore();
      pen.globalAlpha = 1;
    };
    // The Colossus is a star of four plates. The ring around it fills up until it wakes
    const colossus = () => {
      const { lair, due, colossus: out } = war.camps;
      const [px, py] = at(lair.x, lair.z);
      const r = whole ? 9 : 8;
      const pulse = out || due < 100 ? 0.5 + 0.5 * Math.sin(war.time * 5) : 0;
      pen.save();
      pen.translate(px, py);
      pen.globalAlpha = out ? 1 : 0.75 + 0.25 * pulse;
      pen.fillStyle = COLOSSUS.color;
      [0, 1, 2, 3].forEach(() => {
        pen.beginPath();
        pen.moveTo(0, -r);
        pen.lineTo(r * 0.42, -r * 0.42);
        pen.lineTo(0, -r * 0.12);
        pen.lineTo(-r * 0.42, -r * 0.42);
        pen.fill();
        pen.rotate(Math.PI / 2);
      });
      pen.beginPath();
      pen.arc(0, 0, r + 4 + pulse * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (out ? 1 : 1 - Math.min(1, due / (war.camps.past.length ? COLOSSUS.again : COLOSSUS.first))));
      pen.strokeStyle = COLOSSUS.color;
      pen.lineWidth = 2;
      pen.stroke();
      pen.restore();
      if (whole) text(out ? 'Glass Colossus' : `Colossus in ${clock(due)}`, px, py + r + 18, COLOSSUS.color, 700, 12);
    };
    // Camps are triangles, hollow while nobody is there
    war.camps.sites.forEach(({ def, mobs }) => {
      if (def.kind === 'great') return colossus();
      const [px, py] = at(def.x, def.z);
      const r = whole ? 5 : 4.5;
      pen.beginPath();
      pen.moveTo(px, py - r);
      pen.lineTo(px + r, py + r * 0.75);
      pen.lineTo(px - r, py + r * 0.75);
      pen.closePath();
      pen.fillStyle = pen.strokeStyle = WILD.color;
      pen.lineWidth = 1.2;
      pen.globalAlpha = mobs.length ? 1 : 0.45;
      if (mobs.length && whole) pen.fill();
      else if (whole || !mobs.length) pen.stroke();
      pen.globalAlpha = 1;
      if (!whole) mobs.forEach((m) => dot(m.position.x, m.position.z, 2.3, m.id === me.targetId ? '#ffffff' : WILD.color));
      if (def.kind === 'rare' && mobs.length) {
        pen.beginPath();
        pen.arc(px, py, r + 5, 0, Math.PI * 2);
        pen.strokeStyle = '#ffe08a';
        pen.lineWidth = 2;
        pen.stroke();
        if (whole) text('Relic', px, py - 14, '#ffe08a', 700, 12);
      }
    });
    war.all.forEach(mark);
    const air = war.player.air;
    if (air && !me.isDestroyed) {
      pen.save();
      pen.strokeStyle = '#67e8f988';
      pen.setLineDash([4, 4]);
      circle(me.position.x, me.position.z, air.reach * scale);
      pen.stroke();
      pen.restore();
    }
    air?.flights.forEach((f) => {
      for (const p of f.planes) {
        if (p.state === 'out' || p.state === 'returning') dot(p.x, p.z, whole ? 1 : 1.6, f === air.bravo ? '#ffc15b' : '#8afffd');
      }
    });
    // What the fleet is up to: a line from the ships to their goal, and a mark there
    const { plan, intents } = war.commanders.tide;
    const beat = 0.5 + 0.5 * Math.sin(war.time * 4);
    if (!intents.length && plan.at) {
      const [px, py] = at(plan.at.x, plan.at.z);
      pen.beginPath();
      pen.arc(px, py, 9 + 2 * beat, 0, Math.PI * 2);
      pen.strokeStyle = '#ffe08a';
      pen.lineWidth = 2;
      pen.stroke();
    }
    // Keep the first order readable when the refinery and its guards share a marker.
    const labels = new Map<string, number>();
    if (whole) {
      const placed: number[][] = [];
      for (const { id, kind, to } of intents) {
        if (kind === 'build' || kind === 'retreat') continue;
        const [x, y] = at(to.x, to.z);
        let line = y + 26;
        while (placed.some(([a, b]) => Math.abs(x - a) < 100 && Math.abs(line - b) < 15)) line += 16;
        placed.push([x, line]);
        labels.set(id, line);
      }
    }
    [...intents].reverse().forEach(({ id, kind, from, to, soon, label }) => {
      const color = INTENT_COLORS[kind];
      const [px, py] = at(to.x, to.z);
      const small = kind === 'build' || kind === 'retreat';
      const r = (small ? 5 : 9) + (kind === 'defend' ? 3 * beat : 0);
      pen.strokeStyle = pen.fillStyle = color;
      pen.globalAlpha = soon ? 0.6 + 0.4 * beat : 1;
      if (from) {
        const [fx, fy] = at(from.x, from.z);
        const far = Math.hypot(px - fx, py - fy);
        if (far > r + 10) {
          const [ux, uy] = [(px - fx) / far, (py - fy) / far];
          const [ex, ey] = [px - ux * (r + 5), py - uy * (r + 5)];
          pen.beginPath();
          pen.setLineDash(soon ? [2, 5] : [7, 5]);
          pen.lineDashOffset = -war.time * 14;
          pen.moveTo(fx + ux * 5, fy + uy * 5);
          pen.lineTo(ex, ey);
          pen.lineWidth = small ? 1.4 : 2.2;
          pen.stroke();
          pen.setLineDash([]);
          pen.beginPath();
          pen.moveTo(ex + ux * 4, ey + uy * 4);
          pen.lineTo(ex - ux * 4 - uy * 4.5, ey - uy * 4 + ux * 4.5);
          pen.lineTo(ex - ux * 4 + uy * 4.5, ey - uy * 4 - ux * 4.5);
          pen.fill();
        }
      }
      pen.lineWidth = 2;
      pen.beginPath();
      if (kind === 'expand' || kind === 'build') {
        pen.moveTo(px, py - r);
        pen.lineTo(px + r, py);
        pen.lineTo(px, py + r);
        pen.lineTo(px - r, py);
        pen.closePath();
        if (!small) {
          pen.moveTo(px - 4, py);
          pen.lineTo(px + 4, py);
          pen.moveTo(px, py - 4);
          pen.lineTo(px, py + 4);
        }
      } else if (kind !== 'retreat') {
        pen.arc(px, py, r, 0, Math.PI * 2);
        if (kind !== 'defend') [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          pen.moveTo(px + dx * (r - 3), py + dy * (r - 3));
          pen.lineTo(px + dx * (r + 4), py + dy * (r + 4));
        });
      }
      pen.stroke();
      if (whole && !small) text(label, px, labels.get(id)!, color, 700, 12);
      pen.globalAlpha = 1;
    });
    for (const hero of war.rivals) {
      if (!war.rivalSeen(hero)) continue;
      const rival = hero.ship;
      dot(rival.position.x, rival.position.z, 5, '#ffffff');
      dot(rival.position.x, rival.position.z, 3.6, '#ff4a3a');
    }
    const mate = war.mate?.ship;
    if (mate && !mate.isDestroyed) {
      dot(mate.position.x, mate.position.z, 5, '#ffffff');
      dot(mate.position.x, mate.position.z, 3.6, '#2fb7c9');
    }
    if (whole) SIDES_OF_WAR.forEach((side) => {
      const [px, py] = at(HOME[side].x, HOME[side].z);
      text(side === 'tide' ? 'Your base' : 'Enemy base', px, py + (side === 'tide' ? WAR.dock * scale + 15 : -WAR.dock * scale - 6), TINT[side], 700, 13);
    });
    const course = me.waypoint;
    if (course) dot(course.x, course.z, 3, '#ffffff');

    if (!me.isDestroyed) {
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
    }
    pen.restore();

    if (whole) return;
    // On the rim: the way home and to the goal of the fleet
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
    pointer(HOME.tide.x, HOME.tide.z, TINT.tide);
    if (!intents.length && plan.at) pointer(plan.at.x, plan.at.z, '#ffe08a');
    intents.filter((i) => i.kind !== 'build' && i.kind !== 'retreat').slice(0, 3).reverse().forEach(({ kind, to }) => pointer(to.x, to.z, INTENT_COLORS[kind]));
  });

  const click = (e: React.MouseEvent) => {
    const box = canvasRef.current!.getBoundingClientRect();
    const x = (size / 2 - (e.clientX - box.left)) / scale;
    const y = (size / 2 - (e.clientY - box.top)) / scale;
    if (whole) return onFly(x, y);
    const [sin, cos] = [Math.sin(me.rotation.y), Math.cos(me.rotation.y)];
    onFly(me.position.x + x * cos + y * sin, me.position.z - x * sin + y * cos);
  };

  return (
    <canvas ref={canvasRef} onClick={click} style={{ width: size, height: size }} className="cursor-pointer" role="img"
      aria-label={whole ? `Map of the war between the ${FLEETS.tide.name} and the ${FLEETS.cinder.name}. Click to fly there.` : 'Surroundings of your ship. Click to fly there.'} />
  );
};
