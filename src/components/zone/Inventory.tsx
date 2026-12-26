import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { has, loadout, mountWeapon, sourcesOf } from '../../game/zone/arsenal';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { makeOf } from '../../game/zone/makes';
import { ALL_WEAPONS, fits, fitted, hullOf, moved, type YardWeapon, yardWeapon } from '../../game/zone/shipyard';
import { acquire, fitModule, type Fit, fitOf, missing, type Module, moduleOf, type ModuleSlot, owns, priceText, SLOTS, STANDARD } from '../../game/zone/modules';
import { buy, offers, SHOP, shopOf, whyNot } from '../../game/zone/shop';
import { GEAR, type GearSlot, type MobKind, MOBS, RARITY, zoneShipFor } from '../../game/zone/zoneData';
import { soundManager } from '../../audio/soundManager';
import { Dock, Firepower, Ghost, LIST, useCarry, WeaponCard } from '../yard/WeaponDock';
import { WeaponList } from '../yard/WeaponList';
import { Effects, ModuleIcon, ModuleList, SLOT_NAMES, Slots } from './Modules';

const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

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
  const [changes, setChanges] = useState(0);
  const mount = hull.mounts.find((m) => m.id === spot) ?? hull.mounts[0];
  const mounted = useMemo(() => loadout(progress), [progress, changes]);
  const rack = progress.loadouts[progress.classId];
  const here = mounted.find((m) => m.mount.id === mount.id)?.weapon;
  const shop = shopOf(progress);
  const wares = offers(progress);
  const offer = wares.find((w) => w.id === deal);
  const isOffer = (id: string) => wares.some((w) => w.id === id);
  /** What would be on the ship, for looking at it only. */
  const tried = (id: string, to: string | null, from?: string) => fitted({ classId: progress.classId, mounts: moved(progress.classId, rack, id, to, from) });

  const changed = () => {
    zone.refit();
    setHover(null);
    setChanges((n) => n + 1);
  };
  const can = (id: string, mountId: string) => {
    const module = moduleOf(id);
    if (module) return module.slot === mountId;
    const weapon = yardWeapon(id);
    const place = hull.mounts.find((m) => m.id === mountId);
    return !!weapon && !!place && fits(place, weapon);
  };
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
    if (over !== LIST) setSpot(over);
    if (mountWeapon(progress, id, over === LIST ? null : over, from)) changed();
  });
  const pick = (weapon: YardWeapon) => {
    if (free && mountWeapon(progress, weapon.id, mount.id)) changed();
  };
  const purchase = (mountIt: boolean) => {
    if (!deal || !zone.canBuy || !buy(progress, deal)) return;
    soundManager.playPickup();
    setDeal(null);
    if (mountIt && zone.canRefit && mountWeapon(progress, deal, mount.id)) progress.fresh = progress.fresh.filter((id) => id !== deal);
    changed();
  };

  const over = carry?.over && carry.over !== carry.from ? carry.over : null;
  const shown = useMemo(() => {
    if (carry) return over && yardWeapon(carry.id) ? tried(carry.id, over === LIST ? null : over, carry.from) : mounted;
    const id = hover ?? (page === 'shop' ? deal : null);
    return id && (free || isOffer(id)) && can(id, mount.id) ? tried(id, mount.id) : mounted;
  }, [mounted, carry, hover, mount, page, deal]);

  // Everything was seen once the screen closes
  useEffect(() => () => {
    if (!progress.fresh.length) return;
    progress.fresh = [];
    zone.revision++;
  }, [zone]);

  const turn = (to: Page) => {
    setPage(to);
    setWant(null);
    setTouched(null);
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

  /** One weapon that is for sale. */
  const ware = (weapon: YardWeapon) => {
    const { id } = weapon;
    const place = fits(mount, weapon) ? mount : hull.mounts.find((m) => fits(m, weapon))!;
    const kept = shop.kept === id;
    return (
      <WeaponCard
        key={id} weapon={weapon} mount={place} on={deal === id} onPick={() => look(id)} onGrab={(e) => grab(e, id)} onHover={(over) => setHover(over ? id : null)}
        extra={(
          <button onClick={() => { shop.kept = kept ? undefined : id; zone.revision++; setChanges((n) => n + 1); }} aria-pressed={kept}
            aria-label={kept ? 'Kept for you' : 'Keep it for me'} title={kept ? 'Kept for you when the others change' : 'Keep it for me when the others change'} className="shrink-0 border-l border-slate-700 px-2.5 text-slate-300 hover:text-white">
            <Bookmark size={15} fill={kept ? '#fde68a' : 'none'} color={kept ? '#fde68a' : 'currentColor'} />
          </button>
        )}
      />
    );
  };
  const obstacle = offer && (whyNot(progress) ?? (zone.canBuy ? null : 'Fly to the outpost to buy it'));
  const suits = !!offer && fits(mount, offer);
  const materials = Object.entries(progress.materials).filter(([, count]) => count);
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
              <div key={mob.name} className="pb-1 leading-snug"><span className="text-slate-100">{mob.name}</span><br />{mob.carries.map((kind) => yardWeapon(kind)!.name).join(', ')},<br />mostly {mob.makes.map((id) => makeOf(id)!.name.toLowerCase()).join(', ')}</div>
            ))}
          </section>
        </div>
        <button onClick={onClose} className="rounded-xl bg-cyan-300 px-4 py-2.5 font-bold text-slate-950 hover:bg-cyan-200">Back to the hunt (I)</button>
      </aside>

      <main className="relative min-h-0 min-w-0">
        <Dock classId={progress.classId} weapons={shown} chosen={mount.id} onChoose={setSpot} carry={carry} can={can}
          onGrab={free ? (e, from) => grab(e, rack[from], from) : undefined} />
        <div className="pointer-events-none absolute inset-x-3 top-4">
          <div className="text-xl font-bold text-white">{setup.title}<span className="ml-3 text-xs font-normal text-slate-300">{Math.round(zone.player.ship.maxHull)} hull, {Math.round(zone.shieldMost(zone.player.ship))} shield in all</span></div>
          <p className={`max-w-sm text-sm leading-snug ${free || page === 'shop' ? 'text-slate-300' : 'font-semibold text-amber-300'}`}>
            {page === 'parts' ? (free ? 'Every engine and shield is good at one thing and pays for it with another.' : 'You are in a fight. Engines and shields can be changed when it is over.')
              : page === 'shop' ? 'Pick a weapon to try it on your ship before you buy it.' : free ? 'Drag a weapon onto a hardpoint. The coloured fields show where it can shoot.' : 'You are in a fight. Weapons can be changed when it is over.'}
          </p>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex items-end justify-between gap-4">
          {page === 'parts' ? <Effects zone={zone} then={wouldFit} /> : <Firepower now={mounted} then={shown} />}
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
          <span>{SHOP.price} credits each, new ones in {shop.until - progress.kills} kills</span>
          <span className="whitespace-nowrap text-sm font-semibold text-amber-200">{progress.credits.toLocaleString()} credits</span>
        </div>
        <div className="-mr-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-2">
          {wares.map(ware)}
          {!wares.length && <p className="pt-1 text-sm text-slate-300">You have everything that was here.</p>}
        </div>
        {offer && (
          <div className="shrink-0 space-y-1.5 pt-1">
            <div className={`text-xs ${obstacle ? 'font-semibold text-amber-300' : 'text-slate-300'}`}>
              {obstacle ?? (!suits ? `Does not fit: ${mount.name.toLowerCase()} is a light hardpoint` : here ? `${mount.name}: takes the place of your ${here.name.toLowerCase()}` : `${mount.name}: nothing is mounted there yet`)}
            </div>
            <div className="flex gap-2">
              <button disabled={!!obstacle || !suits} onClick={() => purchase(true)} className="flex-1 rounded-lg bg-cyan-300 px-3 py-2 text-sm font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">Buy and mount for {SHOP.price}</button>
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
        {here && free && <button onClick={() => { if (mountWeapon(progress, here.id, null, mount.id)) changed(); }} className="-mt-1 self-start text-xs text-slate-300 underline decoration-slate-500 underline-offset-2 hover:text-white">Take the {here.name.toLowerCase()} off</button>}
        <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
          <WeaponList classId={progress.classId} mount={mount} mounted={here} locked={!free} has={(w) => has(progress, w)} from={(w) => sourcesOf(w).join(', ')} isNew={(w) => progress.fresh.includes(w.id)}
            onPick={pick} onSpot={setSpot} onGrab={(e, w) => grab(e, w.id)} onHover={(w) => setHover(w?.id ?? null)} />
        </div>
        <div className="text-xs leading-snug text-slate-300">You have {ALL_WEAPONS.filter((w) => has(progress, w)).length} of {ALL_WEAPONS.length} weapons. Once you have one, it fits on every ship as often as you like.</div>
        </>)}
      </aside>
      <Ghost at={ghost} weapon={yardWeapon(carry?.id)}>{carriedModule && <><ModuleIcon module={carriedModule} size={26} />{carriedModule.name}</>}</Ghost>
    </div>
  );
};
