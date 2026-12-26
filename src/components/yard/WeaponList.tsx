/** All weapons by kind. One kind is open at a time and shows its makes. The shipyard and the inventory share it. */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ALL_WEAPONS, arcOn, fits, type Hardpoint, hullOf, YARD_WEAPONS, type YardWeapon } from '../../game/zone/shipyard';
import { ArcIcon, WeaponCard } from './WeaponDock';

interface ListProps {
  classId: string;
  /** The hardpoint that a click puts a weapon on. */
  mount: Hardpoint;
  mounted?: YardWeapon;
  /** Left out where the player has everything. */
  has?(weapon: YardWeapon): boolean;
  /** Where to find one that the player does not have. */
  from?: (weapon: YardWeapon) => string;
  isNew?(weapon: YardWeapon): boolean;
  /** Nothing can be changed now. */
  locked?: boolean;
  onPick: (weapon: YardWeapon) => void;
  /** A weapon that needs another hardpoint was clicked. */
  onSpot: (mountId: string) => void;
  onGrab: (e: React.PointerEvent, weapon: YardWeapon) => void;
  onHover?: (weapon: YardWeapon | null) => void;
}

export const WeaponList: React.FC<ListProps> = ({ classId, mount, mounted, has = (_: YardWeapon) => true, from, isNew = (_: YardWeapon) => false, locked, onPick, onSpot, onGrab, onHover }) => {
  const first = () => ALL_WEAPONS.find((w) => isNew(w) && fits(mount, w))?.kind ?? mounted?.kind ?? YARD_WEAPONS[0].kind;
  const [open, setOpen] = useState<string | null>(first);
  const top = useRef<HTMLDivElement>(null);
  const { mounts } = hullOf(classId);
  // Another hardpoint opens what is mounted there
  const seen = useRef(mount.id);
  useEffect(() => {
    if (seen.current === mount.id) return;
    seen.current = mount.id;
    if (mounted) setOpen(mounted.kind);
  }, [mount.id, mounted]);
  // What was opened moves to the top of the list if it is not all there to see
  useEffect(() => {
    const list = top.current?.closest('.overflow-y-auto');
    if (!list) return;
    const [box, group] = [list, top.current!].map((e) => e.getBoundingClientRect());
    if (group.top < box.top || group.bottom > box.bottom) list.scrollTop += group.top - box.top;
  }, [open]);

  const group = (plain: YardWeapon) => {
    const { kind } = plain;
    const all = ALL_WEAPONS.filter((w) => w.kind === kind);
    const mine = all.filter(has);
    const isOpen = open === kind;
    const ok = fits(mount, plain);
    const place = ok ? mount : mounts.find((m) => fits(m, plain))!;
    return (
      <div key={kind} ref={isOpen ? top : undefined} className={`rounded-lg ${isOpen ? 'bg-black/25 pb-1' : ''}`}>
        <button onClick={() => setOpen(isOpen ? null : kind)} aria-expanded={isOpen} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-white/5 ${ok ? '' : 'opacity-50'}`}>
          <ArcIcon arc={arcOn(place, plain)} color={plain.color} size={24} />
          <span className="flex-1 whitespace-nowrap text-sm font-semibold text-white">{plain.name}{all.some(isNew) && <b className="ml-1.5 text-xs text-amber-300">New</b>}</span>
          <span className="whitespace-nowrap text-xs tabular-nums text-slate-300">{from && `${mine.length} of ${all.length}`}</span>
          <ChevronDown size={15} className={`shrink-0 text-slate-300 ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="space-y-1.5 px-1">
            {!ok && <p className="px-1 text-xs text-amber-200">Needs a heavy hardpoint.</p>}
            {[...mine.sort((a, b) => Number(isNew(b)) - Number(isNew(a))), ...all.filter((w) => !has(w))].map((w) => {
              const on = w === mounted;
              if (!has(w)) {
                return (
                  <div key={w.id} className="rounded-lg border border-dashed border-slate-700 px-2.5 py-1.5 text-xs leading-snug text-slate-400">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2"><b className="text-slate-300">{w.make.name}</b>{from?.(w)}</span>
                    {w.make.gives}. {w.make.costs}.
                  </div>
                );
              }
              return (
                <WeaponCard key={w.id} weapon={w} mount={place} name={<>{w.make.name}{isNew(w) && <b className="ml-1.5 text-xs text-amber-300">New</b>}</>} on={on} dim={!ok || locked} title={locked ? undefined : ok ? 'Click or drag to mount it' : 'Needs a heavy hardpoint'}
                  note={place.turret && w.make.arc! > 1 && <span className="block text-amber-200">A turret already shoots all the way round.</span>}
                  onPick={() => (ok ? !on && onPick(w) : onSpot(place.id))} onGrab={locked ? undefined : (e) => onGrab(e, w)} onHover={on ? undefined : (over) => onHover?.(over ? w : null)} />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-0.5">
      {YARD_WEAPONS.filter((w) => !w.disables).map(group)}
      <div className="px-2 pb-1 pt-2">
        <h3 className="text-sm font-bold text-white">Torpedoes</h3>
        <p className="text-xs leading-snug text-slate-300">A shield stops nearly all of it. On the bare hull it hits hard and knocks out a part for 12 s.</p>
      </div>
      {YARD_WEAPONS.filter((w) => w.disables).map(group)}
    </div>
  );
};
