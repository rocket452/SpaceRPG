import React, { useRef } from 'react';
import type { Recharge } from '../game/shieldRecharge';
import type { ShieldArcKey, ShipEntity } from '../types';
import { shipOutline } from './shipOutlines';

/** Same steps as the shield plates in the scene, see fx/Shields.ts. */
export const shieldColor = (share: number) => (share > 0.6 ? '#5cc8ff' : share > 0.3 ? '#ffc04d' : '#ff6a5a');

/** Clockwise from the nose. */
const SIDES: { key: ShieldArcKey; name: string; turn: number; at: [number, number] }[] = [
  { key: 'front', name: 'front', turn: 0, at: [0, -40] },
  { key: 'starboard', name: 'right', turn: 90, at: [42, 0] },
  { key: 'back', name: 'back', turn: 180, at: [0, 40] },
  { key: 'port', name: 'left', turn: 270, at: [-42, 0] },
];
const RADIUS = 63;
const HALF = 39; // degrees each side covers either way
const FLASH = 260; // ms

const spot = (degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${(Math.sin(a) * RADIUS).toFixed(2)} ${(-Math.cos(a) * RADIUS).toFixed(2)}`;
};
const arc = (half: number) => `M ${spot(-half)} A ${RADIUS} ${RADIUS} 0 0 1 ${spot(half)}`;
const TRACK = arc(HALF);

interface ShieldArcsProps {
  ship: ShipEntity;
  className?: string;
  /** Leaves out the numbers and the ship's outline. */
  small?: boolean;
  /** This side gets a mark, for the one that your shots would hit. */
  marked?: ShieldArcKey;
  /** Scorch on each side, which makes the next hit there worse. */
  scorch?: Partial<Record<ShieldArcKey, number>>;
  /** Fixed colours for the sides, for a raid in which their colour matters. */
  tints?: Partial<Record<ShieldArcKey, string>>;
  /** What the arrow keys do now: which side takes from the others, and for how long. */
  shift?: Recharge | null;
  /** Where the enemy is, in degrees clockwise from the nose. */
  toward?: number;
  /** Where attacks are about to come from, in the same degrees. */
  threats?: number[];
}

/** The four shield sides around the ship, nose up, each with its own strength. A side shrinks to its middle as it weakens. */
export const ShieldArcs: React.FC<ShieldArcsProps> = ({ ship, className, small, marked, scorch, tints, toward, shift, threats }) => {
  const seen = useRef<{ id: string; value: Record<string, number>; hit: Record<string, number> }>({ id: '', value: {}, hit: {} });
  const now = performance.now();
  if (seen.current.id !== ship.id) seen.current = { id: ship.id, value: {}, hit: {} };
  const outline = shipOutline(ship.shipClass.modelType);
  const hull = ship.hull / ship.maxHull;
  const label = SIDES.map(({ key, name }) => `${name} ${Math.round(ship.shields[key].current)} of ${Math.round(ship.shields[key].max)}`).join(', ');

  return (
    <svg viewBox="-72 -72 144 144" className={className} role="img" aria-label={`Shields: ${label}`}>
      {SIDES.map(({ key, turn, at }) => {
        const { current, max } = ship.shields[key];
        const share = max ? Math.max(0, Math.min(1, current / max)) : 0;
        const { value, hit } = seen.current;
        // What goes over to another side is not a hit
        const calm = shift?.to && shift.to !== key ? max * 0.012 : 0.5;
        if (current < (value[key] ?? current) - calm) hit[key] = now;
        value[key] = current;
        const flash = Math.max(0, 1 - (now - (hit[key] ?? -FLASH)) / FLASH);
        const down = share <= 0.05;
        const color = tints?.[key] ?? shieldColor(share);
        return (
          <g key={key}>
            <g transform={`rotate(${turn})`} fill="none" strokeLinecap="round">
              <path d={TRACK} stroke="#00000090" strokeWidth={small ? 17 : 13} />
              {down
                ? <path d={TRACK} stroke="#ff6a5a" strokeWidth={small ? 5 : 2.5} strokeDasharray="1 9" />
                : <path d={arc(HALF * share)} stroke={color} strokeWidth={small ? 14 : 10} />}
              {shift?.to === key && share < 0.995 && <path d={TRACK} stroke="#ffffff" strokeWidth={small ? 14 : 11} strokeDasharray="3 7" strokeDashoffset={-now / 40} opacity={0.6} />}
              {flash > 0 && <path d={down ? TRACK : arc(HALF * share)} stroke="#ffffff" strokeWidth={small ? 14 : 11} opacity={0.85 * flash} />}
              {Array.from({ length: scorch?.[key] ?? 0 }, (_, i) => (
                <circle key={i} cx={(i - (scorch![key]! - 1) / 2) * 12} cy={small ? -46 : -53} r={small ? 6 : 4} fill="#ff8a1f" stroke="#2b1202" strokeWidth={1.5} />
              ))}
              {marked === key && <path d="M -10 -34 L 0 -49 L 10 -34 Z" fill="#ffffff" />}
            </g>
            {!small && (
              <text x={at[0]} y={at[1]} dy="0.36em" textAnchor="middle" fontSize={14} fontWeight={700} fill={down ? '#ff8a7a' : share > 0.6 ? '#ffffff' : shieldColor(share)}
                className="tabular-nums">{Math.round(current)}</text>
            )}
          </g>
        );
      })}
      {threats?.map((turn, i) => (
        <path key={i} transform={`rotate(${turn.toFixed(1)})`} d="M -13 -72 L 13 -72 L 0 -50 Z" fill="#ff8a3c" stroke="#1c1204" strokeWidth={2} opacity={0.65 + 0.35 * Math.sin(now / 90)} />
      ))}
      {toward !== undefined && <path transform={`rotate(${toward.toFixed(1)})`} d="M -8 -70 L 8 -70 L 0 -58 Z" fill="#ffd76a" stroke="#1c1204" strokeWidth={1.5} />}
      {shift?.to && <text x={-72} y={-57} fontSize={17} fontWeight={700} fill="#ffffff" className="tabular-nums">{Math.ceil(shift.left)} s</text>}
      {shift && !shift.to && shift.rest > 0 && (
        <text x={-72} y={-63} fontSize={10} fill="#9fb8c6" className="tabular-nums">Arrows<tspan x={-72} dy={11}>{Math.ceil(shift.rest)} s</tspan></text>
      )}
      {!small && (
        <g transform="scale(4.1)" stroke={hull > 0.6 ? '#bfe6f5' : hull > 0.3 ? '#ffc04d' : '#ff6a5a'} strokeWidth={0.3} strokeLinejoin="round" fill="#12384a">
          {[1, -1].map((side) => (
            <g key={side} transform={`scale(${side} 1)`}>
              <polygon points={outline.wing} />
              <rect x={outline.pod.x - outline.pod.r} y={outline.pod.front} width={outline.pod.r * 2} height={outline.pod.length} rx={0.2} />
            </g>
          ))}
          <path d={outline.hull} fillRule="evenodd" />
        </g>
      )}
    </svg>
  );
};
