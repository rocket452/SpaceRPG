import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  canSell, carriers, fitsOn, type Found, foundName, HOLD, inHold, loadout, mountFound, priceOf, sell, takeOff, TRAITS, weaponOf,
} from '../../game/zone/arsenal';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { hullOf, yardWeapon } from '../../game/zone/shipyard';
import { GEAR, type GearSlot, MOBS, RARITY, zoneShipFor } from '../../game/zone/zoneData';
import type { ZoneProgress } from '../../game/zone/zoneProgress';
import { Dock, Firepower, Ghost, LIST, useCarry, WeaponCard } from '../yard/WeaponDock';

const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

/** What is special about this piece. */
const about = (item: Found) => (item.standard ? 'Came with the ship'
  : [`+${Math.round((weaponOf(item).damage / yardWeapon(item.kind)!.damage - 1) * 100)}% damage`, ...item.traits.filter((t) => t !== 'strong').map((t) => TRAITS[t].text)].join(', '));

/** The same, with a change that is only tried out. */
function tried(progress: ZoneProgress, change: (copy: ZoneProgress) => void) {
  const { classId, loadouts } = progress;
  const copy = { ...progress, loadouts: { ...loadouts, [classId]: { ...loadouts[classId] } } };
  change(copy);
  return loadout(copy);
}

interface InventoryProps {
  zone: HuntingZoneController;
  onClose: () => void;
}

/** What the pilot owns. Weapons are dragged from the hold onto the hardpoints, and the arcs show where they shoot. */
export const Inventory: React.FC<InventoryProps> = ({ zone, onClose }) => {
  const { progress } = zone;
  const hull = hullOf(progress.classId);
  const setup = zoneShipFor(progress.classId);
  const free = zone.canRefit;
  const [spot, setSpot] = useState('bow');
  const [hover, setHover] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [changes, setChanges] = useState(0);
  const mount = hull.mounts.find((m) => m.id === spot) ?? hull.mounts[0];
  const mounted = useMemo(() => loadout(progress), [progress, changes]);
  const hold = inHold(progress);
  const here = mounted.find((m) => m.mount.id === mount.id)?.item;
  const find = (id?: string | null) => progress.weapons.find((w) => w.id === id);

  const changed = () => {
    zone.refit();
    setHover(null);
    setChanges((n) => n + 1);
  };
  const can = (id: string, mountId: string) => {
    const item = find(id);
    return !!item && fitsOn(hull.mounts.find((m) => m.id === mountId)!, item);
  };
  const drop = (copy: ZoneProgress, id: string, over: string, from?: string) => (over === LIST ? from && takeOff(copy, from) : mountFound(copy, over, id));
  const { carry, grab, ghost } = useCarry(can, (id, over, from) => {
    if (!zone.canRefit) return;
    drop(progress, id, over, from);
    if (over !== LIST) setSpot(over);
    changed();
  });
  const pick = (item: Found) => {
    if (free && mountFound(progress, mount.id, item.id)) changed();
  };
  const sellThese = (items: Found[]) => {
    sell(progress, items);
    zone.revision++;
    setSure(null);
    setChanges((n) => n + 1);
  };

  const over = carry?.over && carry.over !== carry.from ? carry.over : null;
  const shown = useMemo(() => {
    if (carry) return over ? tried(progress, (copy) => drop(copy, carry.id, over, carry.from)) : mounted;
    return hover && free && can(hover, mount.id) ? tried(progress, (copy) => mountFound(copy, mount.id, hover)) : mounted;
  }, [mounted, carry, hover, mount]);

  // Everything was seen once the screen closes
  useEffect(() => () => {
    if (!progress.weapons.some((w) => w.fresh)) return;
    progress.weapons.forEach((w) => delete w.fresh);
    zone.revision++;
  }, [zone]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !['KeyI', 'Escape'].includes(e.code)) return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const card = (item: Found) => {
    const ok = fitsOn(mount, item);
    const place = ok ? mount : hull.mounts.find((m) => fitsOn(m, item))!;
    const on = item === here;
    const others = carriers(progress, item.id).filter((name) => name !== setup.title);
    const price = priceOf(item);
    return (
      <WeaponCard
        key={item.id} weapon={weaponOf(item)} mount={place} name={foundName(item)} tint={item.standard ? undefined : RARITY[item.rarity].color} on={on} dim={!ok || !free}
        title={!free ? undefined : ok ? 'Click or drag to mount it' : 'Needs a heavy hardpoint'}
        about={<>{item.fresh && <b className="text-amber-300">New. </b>}{about(item)}{others.length > 0 && `. Also on the ${others.join(' and ')}`}</>}
        onPick={() => (ok ? !on && pick(item) : setSpot(place.id))} onGrab={free ? (e) => grab(e, item.id, on ? mount.id : undefined) : undefined} onHover={on ? undefined : (over) => setHover(over ? item.id : null)}
        extra={on ? free && (
          <button onClick={() => { takeOff(progress, mount.id); changed(); }} className="shrink-0 border-l border-slate-700 px-2 text-xs text-slate-300 hover:text-white">Take off</button>
        ) : canSell(progress, item) && (
          <button onClick={() => (sure === item.id ? sellThese([item]) : setSure(item.id))} onBlur={() => setSure(null)}
            className={`w-14 shrink-0 rounded-r-lg border-l border-slate-700 px-1 text-xs leading-tight ${sure === item.id ? 'bg-amber-300 font-semibold text-slate-950' : 'text-slate-300 hover:text-white'}`}>
            {sure === item.id ? `Sell for ${price}?` : 'Sell'}
          </button>
        )}
      />
    );
  };

  const common = hold.filter((item) => !item.rarity && canSell(progress, item));
  const materials = Object.entries(progress.materials).filter(([, count]) => count);
  const carried = find(carry?.id);

  return (
    <div className="absolute inset-0 z-50 grid select-none grid-cols-[13.5rem_1fr_20.5rem] overflow-hidden bg-[#06131d] font-sans text-slate-100">
      <aside className="flex min-h-0 flex-col gap-3 p-4 pr-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Inventory</h1>
          <div className="text-sm text-slate-300">Level {progress.level}, <span className="text-amber-200">{progress.credits.toLocaleString()} credits</span></div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-xs text-slate-300">
          <section>
            <h2 className="mb-1 text-sm font-bold text-white">Gear</h2>
            {(Object.keys(GEAR) as GearSlot[]).map((slot) => {
              const piece = progress.gear[slot];
              return (
                <div key={slot} className="flex justify-between gap-2 leading-relaxed">
                  <span style={{ color: piece && RARITY[piece.rarity].color }}>{GEAR[slot].name}</span>
                  <span className="whitespace-nowrap">{piece ? `+${Math.round(piece.bonus * 100)}% ${GEAR[slot].stat}` : 'none yet'}</span>
                </div>
              );
            })}
          </section>
          {materials.length > 0 && (
            <section>
              <h2 className="mb-1 text-sm font-bold text-white">Materials</h2>
              {materials.map(([name, count]) => <div key={name} className="flex justify-between leading-relaxed"><span>{name}</span><span className="tabular-nums">{count}</span></div>)}
            </section>
          )}
          <section>
            <h2 className="mb-1 text-sm font-bold text-white">Who carries what</h2>
            {Object.values(MOBS).map((mob) => (
              <div key={mob.name} className="pb-1 leading-snug"><span className="text-slate-100">{mob.name}</span><br />{mob.carries.map((kind) => yardWeapon(kind)!.name).join(', ')}</div>
            ))}
          </section>
        </div>
        <button onClick={onClose} className="rounded-xl bg-cyan-300 px-4 py-2.5 font-bold text-slate-950 hover:bg-cyan-200">Back to the hunt (I)</button>
      </aside>

      <main className="relative min-h-0 min-w-0">
        <Dock classId={progress.classId} weapons={shown} chosen={mount.id} onChoose={setSpot} carry={carry} can={can}
          onGrab={free ? (e, from) => grab(e, progress.loadouts[progress.classId][from], from) : undefined}
          label={(id) => {
            const item = shown.find((m) => m.mount.id === id)?.item;
            return item && { name: yardWeapon(item.kind)!.name, tint: item.standard ? undefined : RARITY[item.rarity].color };
          }} />
        <div className="pointer-events-none absolute inset-x-3 top-4">
          <div className="text-xl font-bold text-white">{setup.title}</div>
          <p className={`max-w-sm text-sm leading-snug ${free ? 'text-slate-300' : 'font-semibold text-amber-300'}`}>
            {free ? 'Drag a weapon onto a hardpoint. The coloured fields show where it can shoot.' : 'You are in a fight. Weapons can be changed when it is over.'}
          </p>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex items-end justify-between gap-4">
          <Firepower now={mounted} then={shown} />
          <div className="rounded-xl bg-[#071621]/80 px-3 py-2 text-right text-xs text-slate-300">{Math.round(zone.player.ship.maxHull)} hull,<br />{Math.round(zone.player.ship.shields.front.max)} shield on each side</div>
        </div>
      </main>

      <aside data-list className={`flex min-h-0 flex-col gap-1.5 p-4 pl-2 ${carry?.from && carry.over === LIST ? 'bg-cyan-300/10' : ''}`}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold text-white">{mount.name}</h2>
          <span className="text-sm text-cyan-200">{mount.size === 'heavy' ? 'Heavy hardpoint' : 'Light hardpoint'}</span>
        </div>
        {mount.turret && <p className="text-xs text-slate-300">Shoots all the way round, with a fifth less damage.</p>}
        {here ? card(here) : <div className="rounded-lg border border-dashed border-slate-600 px-3 py-3 text-center text-sm text-slate-300">Empty. {mount.size === 'heavy' ? 'Any weapon fits here.' : 'Light weapons fit here.'}</div>}
        <div className="flex items-baseline justify-between pt-2">
          <h2 className="text-sm font-bold text-white">In the hold</h2>
          <span className="text-xs tabular-nums text-slate-300">{progress.weapons.length} of {HOLD} weapons</span>
        </div>
        <div className="-mr-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-2">
          {hold.map(card)}
          {!hold.length && <p className="pt-1 text-sm leading-snug text-slate-300">Nothing here yet. Enemies drop weapons now and then, golden ones always do.</p>}
        </div>
        {common.length > 1 && (
          <button onClick={() => (sure === 'common' ? sellThese(common) : setSure('common'))} onBlur={() => setSure(null)} className={sure === 'common' ? 'rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-slate-950' : quiet}>
            {sure === 'common' ? `Sell ${common.length} weapons for ${common.reduce((sum, item) => sum + priceOf(item), 0)} credits?` : 'Sell all common ones'}
          </button>
        )}
      </aside>
      <Ghost at={ghost} weapon={carried && weaponOf(carried)} name={carried && foundName(carried)} />
    </div>
  );
};
