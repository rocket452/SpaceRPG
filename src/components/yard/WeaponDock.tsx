/** What the shipyard and the inventory share: the ship with its hardpoints, the cards of the weapons, and dragging. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { arcOn, firepower, type Fitted, type Hardpoint, hullOf, shotsOn, type YardWeapon } from '../../game/zone/shipyard';
import { percent } from '../hudParts';
import { YardStage } from './YardStage';

/** Where a weapon can be dropped besides the hardpoints: the list of weapons. */
export const LIST = 'list';

export interface Carry {
  id: string;
  /** The hardpoint that it comes from. */
  from?: string;
  /** The hardpoint under it, or the list. */
  over: string | null;
}

/** Distances in pixels: how far a press has to move to become a drag, and how close to a hardpoint a drop counts. */
const START = 7;
const CATCH = 58;

/** Dragging weapons with a mouse or a finger. `can` says whether a weapon fits on a hardpoint. */
export function useCarry(can: (id: string, mountId: string) => boolean, onDrop: (id: string, over: string, from?: string) => void) {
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

  /** The closest hardpoint that takes this weapon, or else the list. */
  const below = (x: number, y: number, id: string): string | null => {
    let best: string | null = null;
    let near = CATCH;
    document.querySelectorAll<HTMLElement>('[data-mount]').forEach((mark) => {
      const box = mark.getBoundingClientRect();
      const inside = x > box.left && x < box.right && y > box.top && y < box.bottom;
      const far = inside ? 0 : Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
      if (far < near && rules.current.can(id, mark.dataset.mount!)) [near, best] = [far, mark.dataset.mount!];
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

/** Follows the pointer while a weapon is dragged. */
export const Ghost: React.FC<{ at: React.RefObject<HTMLDivElement | null>; weapon?: YardWeapon; name?: string; children?: React.ReactNode }> = ({ at, weapon, name, children }) => (
  <div ref={at} className={`pointer-events-none fixed left-0 top-0 z-[70] flex items-center gap-2 rounded-lg border border-cyan-300 bg-[#0e2836] px-2 py-1 text-sm font-semibold text-white shadow-lg ${weapon || children ? '' : 'hidden'}`}>
    {weapon ? <><ArcIcon arc={weapon.arc} color={weapon.color} />{name ?? weapon.name}</> : children}
  </div>
);

/** How wide a weapon can shoot, seen from above. */
export const ArcIcon: React.FC<{ arc: number; color: string; size?: number }> = ({ arc, color, size = 32 }) => {
  const half = (Math.min(arc, 359.9) * Math.PI) / 360;
  const [x, y] = [Math.sin(half) * 14, -Math.cos(half) * 14];
  return (
    <svg viewBox="-16 -16 32 32" width={size} height={size} className="shrink-0" aria-hidden>
      <circle r="14.5" fill="#000" fillOpacity="0.35" stroke="#5b7387" strokeOpacity="0.7" />
      <path d={`M0 0L${-x} ${y}A14 14 0 ${arc > 180 ? 1 : 0} 1 ${x} ${y}Z`} fill={color} fillOpacity="0.75" />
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

/** Damage, reload and arc of a weapon on a hardpoint. Damage that depends on how the ship is flown has two numbers. */
export const Numbers: React.FC<{ weapon: YardWeapon; mount: Hardpoint }> = ({ weapon, mount }) => {
  const [least, most] = shotsOn(mount, weapon);
  return <span className="whitespace-nowrap text-xs tabular-nums text-slate-300"><b className="text-white">{least}</b>{most && <> or <b className="text-white">{most}</b></>} every {weapon.cooldown} s, {arcOn(mount, weapon)}°</span>;
};

interface CardProps {
  weapon: YardWeapon;
  /** The hardpoint that its numbers are for. */
  mount: Hardpoint;
  name?: React.ReactNode;
  /** In front of what it says about the weapon. */
  note?: React.ReactNode;
  on?: boolean;
  dim?: boolean;
  title?: string;
  /** Something to its right, such as its price. */
  extra?: React.ReactNode;
  onPick: () => void;
  onGrab?: (e: React.PointerEvent) => void;
  onHover?: (over: boolean) => void;
}

/** One weapon in the list: a click puts it on the chosen hardpoint, or it can be dragged to any other. */
export const WeaponCard: React.FC<CardProps> = ({ weapon, mount, name, note, on, dim, title, extra, onPick, onGrab, onHover }) => (
  <div className={`flex items-stretch rounded-lg border ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'} ${dim ? 'opacity-50' : ''}`}
    onPointerEnter={(e) => e.pointerType === 'mouse' && onHover?.(true)} onPointerLeave={() => onHover?.(false)}>
    {/* pan-y: a finger still scrolls the list up and down, and drags the weapon sideways */}
    <button onClick={onPick} onPointerDown={onGrab} aria-pressed={on} title={title} style={{ touchAction: 'pan-y' }}
      className={`flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left ${onGrab ? 'cursor-grab' : 'cursor-default'}`}>
      <ArcIcon arc={arcOn(mount, weapon)} color={weapon.color} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="text-sm font-semibold text-white">{name ?? weapon.name}</span>
          <Numbers weapon={weapon} mount={mount} />
        </span>
        <span className="block text-xs leading-snug text-slate-300">{note}{weapon.make.gives ? <GiveTake {...weapon.make} /> : weapon.about}</span>
      </span>
    </button>
    {extra}
  </div>
);

interface DockProps {
  classId: string;
  weapons: Fitted[];
  /** The hardpoint whose arc stands out. */
  chosen: string;
  onChoose: (mountId: string) => void;
  /** The weapon that is dragged, and where it fits. */
  carry: Carry | null;
  can: (id: string, mountId: string) => boolean;
  /** Set when weapons can be dragged off the ship. */
  onGrab?: (e: React.PointerEvent, mountId: string) => void;
}

/** The ship with its hardpoints and the arcs of its weapons. */
export const Dock: React.FC<DockProps> = ({ classId, weapons, chosen, onChoose, carry, can, onGrab }) => {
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
  const lit = carry?.over && carry.over !== LIST ? carry.over : chosen;
  useEffect(() => stage.current?.show(classId, weapons, lit), [classId, weapons, lit]);

  return (
    <>
      <div ref={host} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {hullOf(classId).mounts.map((m) => {
          const weapon = weapons.find((w) => w.mount.id === m.id)?.weapon;
          const on = m.id === lit;
          const takes = !!carry && can(carry.id, m.id);
          const ring = carry ? (takes ? (on ? 'border-emerald-200 bg-emerald-300/50 scale-125' : 'border-emerald-300 bg-emerald-300/20') : 'border-white/60')
            : on ? 'border-cyan-200 bg-cyan-300/25' : 'border-white/60 group-hover:border-white';
          return (
            <button key={m.id} data-mount={m.id} ref={(el) => { marks.current[m.id] = el; }} onClick={() => onChoose(m.id)}
              onPointerDown={(e) => weapon && onGrab?.(e, m.id)} aria-pressed={on} style={{ touchAction: 'none' }}
              className={`group pointer-events-auto absolute left-0 top-0 flex h-9 w-9 items-center justify-center ${carry && !takes && carry.from !== m.id ? 'opacity-30' : ''}`}
              aria-label={`${m.name}, ${m.size} hardpoint: ${weapon?.name ?? 'empty'}`}>
              <span className={`rounded-full border-2 transition-transform ${m.size === 'heavy' ? 'h-7 w-7' : 'h-5 w-5'} ${ring} ${weapon ? '' : 'border-dashed'}`} />
              <span className={`absolute left-full top-1/2 -translate-y-1/2 group-data-[left=true]:left-auto group-data-[left=true]:right-full whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${on ? 'bg-cyan-300 font-semibold text-slate-950' : 'bg-[#071621]/80 text-slate-100'}`}>{weapon?.name ?? 'Empty'}</span>
            </button>
          );
        })}
      </div>
    </>
  );
};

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

const SIDES = [['front', 'Front'], ['left', 'Left'], ['right', 'Right'], ['back', 'Back']] as const;
/** How much damage the guns do to each side. `now` is what the ship has, `then` what it would have. Flat, so that the arcs stay in view. */
export const Firepower: React.FC<{ now: Fitted[]; then?: Fitted[] }> = ({ now, then = now }) => {
  const [before, power] = [firepower(now), firepower(then)];
  const most = Math.max(30, ...Object.values(before), ...Object.values(power));
  const depends = then.some(({ weapon }) => weapon.make.bonus);
  return (
    <div className="rounded-xl bg-[#071621]/80 px-3 py-2 text-xs text-slate-300">
      Gun damage per second{depends && ', without bonuses'}
      <div className="mt-1 grid grid-cols-4 gap-3">
        {SIDES.map(([side, name]) => {
          const [was, is] = [before, power].map((all) => Math.round(all[side]));
          return (
            <div key={side} className="w-[4.9rem]">
              <div className="flex justify-between gap-1 whitespace-nowrap tabular-nums text-slate-200">
                {name}
                <span className="font-semibold text-white">{is !== was && <span className={`mr-1 ${is > was ? 'text-emerald-300' : 'text-red-300'}`}>{is > was ? '+' : ''}{is - was}</span>}{is}</span>
              </div>
              <div className="mt-0.5 h-1.5 rounded-full bg-black/50"><div className="h-full rounded-full bg-cyan-300" style={{ width: percent(is, most) }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
