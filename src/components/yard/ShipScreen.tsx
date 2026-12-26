/** A ship with its guns and the parts in its slots. The guns are part of its design, the parts can be changed. */
import React, { useState } from 'react';
import { type Fit, type Module, moduleOf, type ModuleSlot, SLOTS, STANDARD } from '../../game/zone/modules';
import { Effects, ModuleIcon, ModuleList, SLOT_ABOUT, SLOT_NAMES, Slots } from '../zone/Modules';
import { Berth, Ghost, GunList, LIST, useCarry } from './Berth';

interface ShipScreenProps {
  classId: string;
  level: number;
  /** What is in the slots. */
  fit: Fit;
  /** Whether a part belongs to the player. The others can only be looked at. */
  owns?: (module: Module) => boolean;
  /** Parts cannot be changed right now. */
  locked?: boolean;
  onFit: (module: Module) => void;
  /** What stands to the right of a part. */
  tag?: (module: Module) => React.ReactNode;
  /** Under the list, for a part that the player looks at and does not have. */
  offer?: (module: Module, done: () => void) => React.ReactNode;
  /** The top and the bottom of the left column, what stands above the ship, and next to the name of the slot. */
  title: React.ReactNode;
  foot: React.ReactNode;
  head: React.ReactNode;
  purse?: React.ReactNode;
  className?: string;
}

export const ShipScreen: React.FC<ShipScreenProps> = ({ classId, level, fit, owns = (_: Module) => true, locked, onFit, tag, offer, title, foot, head, purse, className = '' }) => {
  const [gun, setGun] = useState<string | null>(null);
  const [slot, setSlot] = useState<ModuleSlot>('engine');
  /** A part that the player does not have and looks at, and the one under the mouse. */
  const [want, setWant] = useState<Module | null>(null);
  const [touched, setTouched] = useState<Module | null>(null);

  const open = (to: ModuleSlot) => { setSlot(to); setWant(null); setTouched(null); };
  const choose = (module: Module) => {
    setSlot(module.slot);
    setWant(owns(module) ? null : module);
    if (!owns(module) || locked || fit[module.slot] === module) return;
    setTouched(null);
    onFit(module);
  };
  const can = (id: string, to: string) => moduleOf(id)?.slot === to;
  const { carry, grab, ghost } = useCarry(can, (id, over, from) => {
    const module = moduleOf(id)!;
    if (over !== LIST) choose(module);
    else if (from) choose(STANDARD[module.slot]);
  });
  const carried = moduleOf(carry?.id);
  const tried = (carried ? carry!.over === carried.slot && carried : touched) || want;

  return (
    <div className={`grid select-none grid-cols-[13.5rem_1fr_20.5rem] overflow-hidden bg-[#06131d] font-sans text-slate-100 ${className}`}>
      <aside className="flex min-h-0 flex-col gap-2.5 overflow-y-auto p-4 pr-2">
        {title}
        <GunList classId={classId} chosen={gun} onChoose={setGun} />
        <Slots fit={fit} open={slot} carry={carry} can={can} onOpen={open} onGrab={locked ? undefined : (e, from) => grab(e, fit[from].id, from)} />
        <div className="mt-auto flex flex-col gap-2">{foot}</div>
      </aside>

      <main className="relative min-h-0 min-w-0">
        <Berth classId={classId} chosen={gun} onChoose={setGun} />
        <div className="pointer-events-none absolute inset-x-3 top-4">{head}</div>
        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex items-end justify-between gap-4">
          <Effects classId={classId} level={level} now={fit} then={tried ? { ...fit, [tried.slot]: tried } : fit} />
        </div>
      </main>

      <aside data-list className={`flex min-h-0 flex-col gap-1.5 p-4 pl-2 ${carry?.from && carry.over === LIST ? 'bg-cyan-300/10' : ''}`}>
        <div className="grid shrink-0 grid-cols-4 gap-1 rounded-lg bg-black/30 p-1" role="tablist">
          {SLOTS.map((to) => (
            <button key={to} role="tab" aria-selected={slot === to} onClick={() => open(to)} className={`rounded-md py-1.5 text-sm font-semibold ${slot === to ? 'bg-[#12384a] text-white' : 'text-slate-300 hover:text-white'}`}>{SLOT_NAMES[to]}s</button>
          ))}
        </div>
        <div className="flex items-baseline justify-between text-xs text-slate-300">{SLOT_ABOUT[slot]}{purse}</div>
        <div className="-mr-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-2">
          <ModuleList slot={slot} here={fit[slot]} chosen={want} ready={(m) => !owns(m) || !locked} tag={tag} onPick={choose} onGrab={(e, m) => !(owns(m) && locked) && grab(e, m.id)} onHover={setTouched} />
        </div>
        {want && offer?.(want, () => setWant(null))}
      </aside>
      <Ghost at={ghost}>{carried && <><ModuleIcon module={carried} size={26} />{carried.name}</>}</Ghost>
    </div>
  );
};
