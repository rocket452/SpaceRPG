import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import {
  canSell, carriers, fitsOn, type Found, foundName, HOLD, inHold, loadout, mountFound, priceOf, sell, takeOff, TRAITS, weaponOf,
} from '../../game/zone/arsenal';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { hullOf, yardWeapon } from '../../game/zone/shipyard';
import { acquire, fitModule, type Fit, fitOf, missing, type Module, moduleOf, type ModuleSlot, owns, priceText, SLOTS, STANDARD } from '../../game/zone/modules';
import { buy, costOf, shopOf, whyNot } from '../../game/zone/shop';
import { GEAR, type GearSlot, type MobKind, MOBS, RARITY, zoneShipFor } from '../../game/zone/zoneData';
import type { ZoneProgress } from '../../game/zone/zoneProgress';
import { soundManager } from '../../audio/soundManager';
import { Dock, Firepower, Ghost, LIST, useCarry, WeaponCard } from '../yard/WeaponDock';
import { Effects, ModuleIcon, ModuleList, SLOT_NAMES, Slots } from './Modules';

const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

/** What is special about this piece. */
const about = (item: Found) => (item.standard ? 'Came with the ship'
  : [`+${Math.round((weaponOf(item).damage / yardWeapon(item.kind)!.damage - 1) * 100)}% damage`, ...item.traits.filter((t) => t !== 'strong').map((t) => TRAITS[t].text)].join(', '));

/** The same, with a change that is only tried out. */
function tried(progress: ZoneProgress, change: (copy: ZoneProgress) => void) {
  const { classId, loadouts } = progress;
  const copy = { ...progress, weapons: [...progress.weapons, ...shopOf(progress).stock], loadouts: { ...loadouts, [classId]: { ...loadouts[classId] } } };
  change(copy);
  return loadout(copy);
}

export type Page = 'hold' | 'shop' | 'parts';
const KEYS: Record<string, Page> = { KeyI: 'hold', KeyB: 'shop', KeyU: 'parts' };

interface InventoryProps {
  zone: HuntingZoneController;
  /** Which list is open first. */
  page: Page;
  onClose: () => void;
}

/**
 * What the pilot owns, and what the outpost sells. Weapons are dragged from the lists onto the hardpoints, and the arcs
 * show where they shoot. Engines and shields go into their two slots. All can be tried on the ship before they are paid.
 */
export const Inventory: React.FC<InventoryProps> = ({ zone, page: first, onClose }) => {
  const { progress } = zone;
  const hull = hullOf(progress.classId);
  const setup = zoneShipFor(progress.classId);
  const free = zone.canRefit;
  const [page, setPage] = useState(first);
  const [spot, setSpot] = useState('bow');
  /** The offer that the player looks at. */
  const [deal, setDeal] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [slot, setSlot] = useState<ModuleSlot>('engine');
  /** An engine or shield that the pilot does not have and looks at, and the one under the mouse. */
  const [want, setWant] = useState<Module | null>(null);
  const [touched, setTouched] = useState<Module | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [changes, setChanges] = useState(0);
  const mount = hull.mounts.find((m) => m.id === spot) ?? hull.mounts[0];
  const mounted = useMemo(() => loadout(progress), [progress, changes]);
  const hold = inHold(progress);
  const here = mounted.find((m) => m.mount.id === mount.id)?.item;
  const shop = shopOf(progress);
  const offer = shop.stock.find((w) => w.id === deal);
  const isOffer = (id: string) => shop.stock.some((w) => w.id === id);
  const find = (id?: string | null) => [...progress.weapons, ...shop.stock].find((w) => w.id === id);

  const changed = () => {
    zone.refit();
    setHover(null);
    setChanges((n) => n + 1);
  };
  const can = (id: string, mountId: string) => {
    const module = moduleOf(id);
    if (module) return module.slot === mountId;
    const item = find(id);
    const place = hull.mounts.find((m) => m.id === mountId);
    return !!item && !!place && fitsOn(place, item);
  };
  const drop = (copy: ZoneProgress, id: string, over: string, from?: string) => (over === LIST ? from && takeOff(copy, from) : mountFound(copy, over, id));
  /** Looks at an offer, on the hardpoint where it was dropped or on the first one that takes it. */
  const look = (id: string, mountId?: string) => {
    setDeal(id);
    setSpot(mountId ?? (can(id, mount.id) ? mount.id : hull.mounts.find((m) => can(id, m.id))!.id));
  };
  /** Puts an engine or shield into its slot, or only looks at it if it is not there yet to put in. */
  const choose = (module: Module) => {
    setSlot(module.slot);
    setWant(owns(progress, module) ? null : module);
    if (!owns(progress, module) || !zone.canRefit || fitOf(progress)[module.slot] === module) return;
    fitModule(progress, module);
    zone.refitModules();
    setTouched(null);
    setChanges((n) => n + 1);
  };
  const get = () => {
    if (!want || !zone.canBuy || !acquire(progress, want)) return;
    soundManager.playPickup();
    zone.revision++;
    choose(want);
  };
  const { carry, grab, ghost } = useCarry(can, (id, over, from) => {
    const module = moduleOf(id);
    if (module) return over !== LIST ? choose(module) : from ? choose(STANDARD[module.slot]) : undefined;
    if (isOffer(id)) return over === LIST ? undefined : look(id, over);
    if (!zone.canRefit) return;
    drop(progress, id, over, from);
    if (over !== LIST) setSpot(over);
    changed();
  });
  const pick = (item: Found) => {
    if (free && mountFound(progress, mount.id, item.id)) changed();
  };
  const purchase = (mountIt: boolean) => {
    const item = deal && zone.canBuy && buy(progress, deal);
    if (!item) return;
    soundManager.playPickup();
    setDeal(null);
    if (mountIt && zone.canRefit && mountFound(progress, mount.id, item.id)) delete item.fresh;
    changed();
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
    const id = hover ?? (page === 'shop' ? deal : null);
    return id && (free || isOffer(id)) && can(id, mount.id) ? tried(progress, (copy) => mountFound(copy, mount.id, id)) : mounted;
  }, [mounted, carry, hover, mount, page, deal]);

  // Everything was seen once the screen closes
  useEffect(() => () => {
    if (!progress.weapons.some((w) => w.fresh)) return;
    progress.weapons.forEach((w) => delete w.fresh);
    zone.revision++;
  }, [zone]);

  const turn = (to: Page) => {
    setPage(to);
    setWant(null);
    setTouched(null);
    setSure(null);
    setHover(null);
  };
  // Seeing the shop is as good as being told about it
  useEffect(() => {
    if (page === 'shop') progress.taughtShop = true;
    if (page === 'parts') progress.taughtSlots = true;
    if (zone.hint?.text.startsWith(`Press ${page === 'shop' ? 'B' : page === 'parts' ? 'U' : 'I'} `)) zone.hint = null;
  }, [page]);
  const act = useRef((_: string) => {});
  act.current = (code) => {
    const to = KEYS[code];
    if (!to || to === page) onClose();
    else turn(to);
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !(e.code in KEYS || e.code === 'Escape')) return;
      e.preventDefault();
      act.current(e.code);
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

  /** One weapon that is for sale. */
  const ware = (item: Found) => {
    const place = fitsOn(mount, item) ? mount : hull.mounts.find((m) => fitsOn(m, item))!;
    const kept = shop.kept === item.id;
    return (
      <WeaponCard
        key={item.id} weapon={weaponOf(item)} mount={place} name={foundName(item)} tint={RARITY[item.rarity].color} on={deal === item.id}
        about={<><span className="text-slate-100">{about(item)}.</span> {yardWeapon(item.kind)!.about}</>}
        onPick={() => look(item.id)} onGrab={(e) => grab(e, item.id)} onHover={(over) => setHover(over ? item.id : null)}
        extra={(
          <div className="flex w-14 shrink-0 flex-col items-center justify-center gap-1 border-l border-slate-700">
            <span className={`text-sm font-bold tabular-nums ${costOf(item) <= progress.credits ? 'text-amber-200' : 'text-slate-400'}`}>{costOf(item)}</span>
            <button onClick={() => { shop.kept = kept ? undefined : item.id; zone.revision++; setChanges((n) => n + 1); }} aria-pressed={kept}
              aria-label={kept ? 'Kept for you' : 'Keep it for me'} title={kept ? 'Kept for you when the others change' : 'Keep it for me when the others change'} className="rounded p-1 text-slate-300 hover:text-white">
              <Bookmark size={15} fill={kept ? '#fde68a' : 'none'} color={kept ? '#fde68a' : 'currentColor'} />
            </button>
          </div>
        )}
      />
    );
  };
  const obstacle = offer && (whyNot(progress, offer) ?? (zone.canBuy ? null : 'Fly to the outpost to buy it'));
  const suits = !!offer && fitsOn(mount, offer);

  const common = hold.filter((item) => !item.rarity && canSell(progress, item));
  const materials = Object.entries(progress.materials).filter(([, count]) => count);
  const carried = find(carry?.id);
  const carriedModule = moduleOf(carry?.id);
  const fit = fitOf(progress);
  const tryOut = (carry ? carriedModule && carry.over === carriedModule.slot && carriedModule : touched) || want;
  const wouldFit: Fit = tryOut ? { ...fit, [tryOut.slot]: tryOut } : fit;
  const barrier = want && (missing(progress, want) ?? (zone.canBuy ? null : `Fly to the outpost to ${want.built ? 'build' : 'buy'} it`));

  return (
    <div className="absolute inset-0 z-50 grid select-none grid-cols-[13.5rem_1fr_20.5rem] overflow-hidden bg-[#06131d] font-sans text-slate-100">
      <aside className="flex min-h-0 flex-col gap-3 p-4 pr-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Inventory</h1>
          <div className="text-sm text-slate-300">Level {progress.level}, <span className="text-amber-200">{progress.credits.toLocaleString()} credits</span></div>
        </div>
        <Slots fit={fit} open={page === 'parts' ? slot : undefined} carry={carry} can={can} onOpen={(to) => { turn('parts'); setSlot(to); }}
          onGrab={free ? (e, from) => grab(e, fit[from].id, from) : undefined} />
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
              {materials.map(([kind, count]) => <div key={kind} className="flex justify-between leading-relaxed"><span>{MOBS[kind as MobKind].drop}</span><span className="tabular-nums">{count}</span></div>)}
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
          <p className={`max-w-sm text-sm leading-snug ${free || page === 'shop' ? 'text-slate-300' : 'font-semibold text-amber-300'}`}>
            {page === 'parts' ? (free ? 'Every engine and shield is good at one thing and pays for it with another.' : 'You are in a fight. Engines and shields can be changed when it is over.')
              : page === 'shop' ? 'Pick a weapon to try it on your ship before you buy it.' : free ? 'Drag a weapon onto a hardpoint. The coloured fields show where it can shoot.' : 'You are in a fight. Weapons can be changed when it is over.'}
          </p>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex items-end justify-between gap-4">
          {page === 'parts' ? <Effects zone={zone} then={wouldFit} /> : (<>
            <Firepower now={mounted} then={shown} />
            <div className="rounded-xl bg-[#071621]/80 px-3 py-2 text-right text-xs text-slate-300">{Math.round(zone.player.ship.maxHull)} hull,<br />{Math.round(zone.shieldMost(zone.player.ship))} shield in all</div>
          </>)}
        </div>
      </main>

      <aside data-list className={`flex min-h-0 flex-col gap-1.5 p-4 pl-2 ${carry?.from && carry.over === LIST ? 'bg-cyan-300/10' : ''}`}>
        <div className="mb-1 grid shrink-0 grid-cols-[1fr_0.8fr_1.5fr] gap-1 rounded-lg bg-black/30 p-1" role="tablist">
          {([['hold', 'Weapons', 'I'], ['shop', 'Shop', 'B'], ['parts', 'Engine, shield', 'U']] as const).map(([to, name, key]) => (
            <button key={to} role="tab" aria-selected={page === to} onClick={() => turn(to)} className={`whitespace-nowrap rounded-md py-1.5 text-[13px] font-semibold ${page === to ? 'bg-[#12384a] text-white' : 'text-slate-300 hover:text-white'}`}>
              {name} <span className="text-xs font-normal text-slate-400">{key}</span>
            </button>
          ))}
        </div>
        {page === 'parts' ? (<>
        <div className="flex items-center justify-between">
          <div className="flex gap-1">
            {SLOTS.map((to) => (
              <button key={to} aria-pressed={slot === to} onClick={() => { setSlot(to); setWant(null); }} className={`rounded-md px-3 py-1 text-sm font-semibold ${slot === to ? 'bg-cyan-300 text-slate-950' : 'text-slate-300 hover:text-white'}`}>{SLOT_NAMES[to]}s</button>
            ))}
          </div>
          <span className="text-sm font-semibold text-amber-200">{progress.credits.toLocaleString()} credits</span>
        </div>
        <div className="-mr-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-2">
          <ModuleList zone={zone} slot={slot} chosen={want?.id ?? null} onPick={choose} onGrab={(e, module) => (free || !owns(progress, module)) && grab(e, module.id)} onHover={setTouched} />
        </div>
        {want && (
          <div className="shrink-0 space-y-1.5 pt-1">
            <div className={`text-xs ${barrier ? 'font-semibold text-amber-300' : 'text-slate-300'}`}>{barrier ?? 'Every ship of yours can use it afterwards'}</div>
            <button disabled={!!barrier} onClick={get} className="w-full rounded-lg bg-cyan-300 px-3 py-2 text-sm font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">
              {want.built ? 'Build' : 'Buy'} and fit for {priceText(want)}
            </button>
          </div>
        )}
        </>) : page === 'shop' ? (<>
        <div className="flex items-baseline justify-between text-xs text-slate-300">
          <span>New ones after {shop.until - progress.kills} more kills</span>
          <span className="text-sm font-semibold text-amber-200">{progress.credits.toLocaleString()} credits</span>
        </div>
        <div className="-mr-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-2">
          {shop.stock.map(ware)}
          {!shop.stock.length && <p className="pt-1 text-sm text-slate-300">You bought everything.</p>}
        </div>
        {offer && (
          <div className="shrink-0 space-y-1.5 pt-1">
            <div className={`text-xs ${obstacle ? 'font-semibold text-amber-300' : 'text-slate-300'}`}>
              {obstacle ?? (!suits ? `Does not fit: ${mount.name.toLowerCase()} is a light hardpoint` : here ? `${mount.name}: takes the place of your ${foundName(here).toLowerCase()}` : `${mount.name}: nothing is mounted there yet`)}
            </div>
            <div className="flex gap-2">
              <button disabled={!!obstacle || !suits} onClick={() => purchase(true)} className="flex-1 rounded-lg bg-cyan-300 px-3 py-2 text-sm font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">Buy and mount for {costOf(offer)}</button>
              <button disabled={!!obstacle} onClick={() => purchase(false)} className={`${quiet} disabled:opacity-40`}>Only buy</button>
            </div>
          </div>
        )}
        </>) : (<>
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
        </>)}
      </aside>
      <Ghost at={ghost} weapon={carried && weaponOf(carried)} name={carried && foundName(carried)}>{carriedModule && <><ModuleIcon module={carriedModule} size={26} />{carriedModule.name}</>}</Ghost>
    </div>
  );
};
