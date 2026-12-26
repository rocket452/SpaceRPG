/** What the shipyard and the ship screen of Haven Reach share: the ship with the arcs of its guns, the list of its guns, and dragging parts. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gunColor } from '../../game/gunOrder';
import { GUNS, gunOf, HULLS } from '../../game/zone/hulls';
import { zoneShipFor } from '../../game/zone/zoneData';
import { percent } from '../hudParts';
import { YardStage } from './YardStage';

/** Where a part can be dropped besides the slots: the list of parts. */
export const LIST = 'list';

export interface Carry {
  id: string;
  /** The slot that it comes from. */
  from?: string;
  /** The slot under it, or the list. */
  over: string | null;
}

/** Distances in pixels: how far a press has to move to become a drag, and how close to a slot a drop counts. */
const START = 7;
const CATCH = 58;

/** Dragging parts with a mouse or a finger. `can` says whether one fits into a slot. */
export function useCarry(can: (id: string, slot: string) => boolean, onDrop: (id: string, over: string, from?: string) => void) {
  const [carry, setCarry] = useState<Carry | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const rules = useRef({ can, onDrop });
  rules.current = { can, onDrop };
  const undo = useRef<(() => void) | null>(null);
  useEffect(() => () => undo.current?.(), []);

  const follow = () => {
    if (ghost.current) ghost.current.style.transform = `translate(${at.current.x + 12}px, ${at.current.y + 10}px)`;
  };
  useLayoutEffect(follow, [carry]);

  /** The closest slot that takes this part, or else the list. */
  const below = (x: number, y: number, id: string): string | null => {
    let best: string | null = null;
    let near = CATCH;
    document.querySelectorAll<HTMLElement>('[data-slot]').forEach((mark) => {
      const box = mark.getBoundingClientRect();
      const inside = x > box.left && x < box.right && y > box.top && y < box.bottom;
      const far = inside ? 0 : Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
      if (far < near && rules.current.can(id, mark.dataset.slot!)) [near, best] = [far, mark.dataset.slot!];
    });
    return best ?? (document.elementFromPoint(x, y)?.closest('[data-list]') ? LIST : null);
  };

  const grab = (e: React.PointerEvent, id: string, from?: string) => {
    if (e.button || undo.current) return;
    const { clientX, clientY, pointerId } = e;
    let now: Carry | null = null;
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', escape, true);
      undo.current = null;
      if (now) setCarry(null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!now && Math.hypot(e.clientX - clientX, e.clientY - clientY) < START) return;
      at.current = { x: e.clientX, y: e.clientY };
      follow();
      const over = below(e.clientX, e.clientY, id);
      if (!now || now.over !== over) setCarry(now = { id, from, over });
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const done = now;
      stop();
      if (!done) return;
      // The release of a drag is not a click
      const swallow = (click: Event) => click.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
      if (e.type === 'pointerup' && done.over && done.over !== from) rules.current.onDrop(id, done.over, from);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !now) return;
      e.stopPropagation();
      stop();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', escape, true);
    undo.current = stop;
  };
  return { carry, grab, ghost };
}

/** Follows the pointer while something is dragged. */
export const Ghost: React.FC<{ at: React.RefObject<HTMLDivElement | null>; children?: React.ReactNode }> = ({ at, children }) => (
  <div ref={at} className={`pointer-events-none fixed left-0 top-0 z-[70] flex items-center gap-2 rounded-lg border border-cyan-300 bg-[#0e2836] px-2 py-1 text-sm font-semibold text-white shadow-lg ${children ? '' : 'hidden'}`}>
    {children}
  </div>
);

/** How wide a gun can shoot, seen from above. */
export const ArcIcon: React.FC<{ arc: number; color: string; size?: number; /** Where it points, like the facing of a gun. */ turn?: number; /** To the left and to the right. */ both?: boolean }> = ({ arc, color, size = 32, turn = 0, both }) => {
  const half = (Math.min(arc, 359.9) * Math.PI) / 360;
  const [x, y] = [Math.sin(half) * 14, -Math.cos(half) * 14];
  return (
    <svg viewBox="-16 -16 32 32" width={size} height={size} className="shrink-0" aria-hidden>
      <circle r="14.5" fill="#000" fillOpacity="0.35" stroke="#5b7387" strokeOpacity="0.7" />
      {(both ? [90, -90] : [(-turn * 180) / Math.PI]).map((way) => <path key={way} transform={`rotate(${way})`} d={`M0 0L${-x} ${y}A14 14 0 ${arc > 180 ? 1 : 0} 1 ${x} ${y}Z`} fill={color} fillOpacity="0.75" />)}
      <circle r="2.4" fill="#fff" />
    </svg>
  );
};

/** What something is good for and what it costs. */
export const GiveTake: React.FC<{ gives?: string; costs?: string }> = ({ gives, costs }) => (
  <>
    <span className="block text-emerald-200">{costs ? '+ ' : ''}{gives}</span>
    {costs && <span className="block text-orange-200">− {costs}</span>}
  </>
);

interface BerthProps {
  classId: string;
  /** The gun whose arc stands out. */
  chosen: string | null;
  onChoose: (gun: string | null) => void;
}

const useGuns = (classId: string) => {
  const { ranges } = zoneShipFor(classId);
  return HULLS[classId].map((mount) => ({ mount, gun: gunOf(mount, ranges) }));
};

/** The ship and the arcs of its guns, with a mark on each gun. */
export const Berth: React.FC<BerthProps> = ({ classId, chosen, onChoose }) => {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<YardStage | null>(null);
  const marks = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    stage.current = new YardStage(host.current!, (id, x, y, left) => {
      const mark = marks.current[id];
      if (!mark) return;
      mark.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      mark.dataset.left = String(left);
    });
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  useEffect(() => stage.current?.show(classId, chosen), [classId, chosen]);

  return (
    <>
      <div ref={host} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {HULLS[classId].map((m, i) => {
          const on = m.id === chosen;
          return (
            <button key={m.id} ref={(el) => { marks.current[m.id] = el; }} onClick={() => onChoose(on ? null : m.id)} aria-pressed={on} aria-label={m.name}
              className="group pointer-events-auto absolute left-0 top-0 flex h-8 w-8 items-center justify-center">
              <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[11px] font-bold text-slate-950 ${on ? 'ring-2 ring-white' : 'group-hover:ring-2 group-hover:ring-white/70'}`} style={{ background: gunColor(i) }}>{i + 1}</span>
              <span className={`absolute left-full top-1/2 -translate-y-1/2 group-data-[left=true]:left-auto group-data-[left=true]:right-full whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${on ? 'bg-cyan-300 font-semibold text-slate-950' : 'bg-[#071621]/80 text-slate-100'}`}>{m.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
};

/** The guns of the ship in the order of their keys. They belong to its design. */
export const GunList: React.FC<BerthProps> = ({ classId, chosen, onChoose }) => (
  <div className="space-y-1">
    {useGuns(classId).map(({ mount, gun }, i) => {
      const on = mount.id === chosen;
      return (
        <button key={mount.id} onClick={() => onChoose(on ? null : mount.id)} aria-pressed={on}
          className={`block w-full rounded-lg border px-2 py-1 text-left ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-transparent bg-[#0a1b27] hover:border-slate-500'}`}>
          <span className="flex items-center gap-2">
            <ArcIcon arc={gun.arcAngleDegrees!} color={gunColor(i)} size={24} turn={mount.facing} />
            <span className="min-w-0 flex-1 text-[13px] font-semibold text-white">{mount.name}</span>
            <kbd className="flex h-5 w-5 items-center justify-center rounded font-sans text-xs font-bold text-slate-950" style={{ background: gunColor(i) }}>{i + 1}</kbd>
          </span>
          {on && <span className="mt-0.5 block text-xs leading-snug text-slate-300"><b className="text-white">{gun.baseDamage}</b> damage every {gun.cooldown} s, {gun.range} m. {GUNS[mount.gun].about}.</span>}
        </button>
      );
    })}
  </div>
);

interface BarRow {
  name: string;
  now: number;
  then: number;
  most: number;
  unit?: string;
  /** Less is better. */
  lower?: boolean;
}

/** Bars for a few numbers of the ship. `now` is what it has, `then` what it would have. */
export const Bars: React.FC<{ title: string; rows: BarRow[]; label: string; note?: string; className?: string }> = ({ title, rows, label, note, className = 'w-56' }) => (
  <div className={`rounded-xl bg-[#071621]/80 p-3 ${className}`}>
    <div className="mb-1.5 text-xs text-slate-300">{title}</div>
    {rows.map(({ name, now, then, most, unit = '', lower }) => {
      const more = Math.round((then - now) * 10) / 10;
      return (
        <div key={name} className="grid items-center gap-2 text-xs text-slate-200" style={{ gridTemplateColumns: `${label} 1fr auto` }}>
          {name}
          <span className="h-1.5 rounded-full bg-black/50"><span className="block h-full rounded-full bg-cyan-300" style={{ width: percent(then, most) }} /></span>
          <span className="min-w-[3.4rem] whitespace-nowrap text-right font-semibold tabular-nums text-white">
            {more !== 0 && <span className={`mr-1.5 ${more > 0 === !lower ? 'text-emerald-300' : 'text-red-300'}`}>{more > 0 ? '+' : ''}{more}</span>}{then}{unit}
          </span>
        </div>
      );
    })}
    {note && <div className="mt-1.5 text-xs text-slate-300">{note}</div>}
  </div>
);
