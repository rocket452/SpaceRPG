import React, { useEffect, useRef, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { acquire, fitModule, fitOf, missing, type Module, owns, priceText } from '../../game/zone/modules';
import { MOBS } from '../../game/zone/zoneData';
import { ShipScreen } from '../yard/ShipScreen';

/** The first one is what the texts call it, the others are from when guns and parts had pages of their own. */
export const SHIP_KEYS = ['KeyB', 'KeyI', 'KeyU'];

interface ShipPageProps {
  zone: HuntingZoneController;
  onClose: () => void;
}

/** The ship of the pilot: its guns, the parts in its slots, and what the outpost sells and builds. All can be tried before it is paid. */
export const ShipPage: React.FC<ShipPageProps> = ({ zone, onClose }) => {
  const { progress } = zone;
  const { ship, setup } = zone.player;
  const [, redraw] = useState(0);
  const has = (module: Module) => owns(progress, module);

  useEffect(() => {
    progress.taughtSlots = true;
    if (zone.hint?.text.startsWith('Press B ')) zone.hint = null;
  }, [zone]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !(SHIP_KEYS.includes(e.code) || e.code === 'Escape')) return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const put = (module: Module) => {
    if (!zone.canRefit || !fitModule(progress, module)) return;
    zone.refit();
    redraw((n) => n + 1);
  };
  const tag = (module: Module) => {
    if (has(module)) return 'Yours';
    const { price = 0, built } = module;
    const have = built ? Math.min(built.count, progress.materials[built.from] ?? 0) : 0;
    const enough = built ? have >= built.count : progress.credits >= price;
    return <><b className={`text-sm tabular-nums ${enough ? 'text-amber-200' : 'text-slate-300'}`}>{built ? `${have} of ${built.count}` : price}</b><br />{built ? MOBS[built.from].drop : 'credits'}</>;
  };
  const offer = (module: Module, done: () => void) => {
    const barrier = missing(progress, module) ?? (zone.canBuy ? null : `Fly to the outpost to ${module.built ? 'build' : 'buy'} it`);
    const get = () => {
      if (!zone.canBuy || !acquire(progress, module)) return;
      soundManager.playPickup();
      zone.revision++;
      done();
      put(module);
    };
    return (
      <div className="shrink-0 space-y-1.5 pt-1">
        <div className={`text-xs ${barrier ? 'font-semibold text-amber-300' : 'text-slate-300'}`}>{barrier ?? 'Every ship of yours can use it afterwards'}</div>
        <button disabled={!!barrier} onClick={get} className="w-full rounded-lg bg-cyan-300 px-3 py-2 text-sm font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">
          {module.built ? 'Build' : 'Buy'} and fit for {priceText(module)}
        </button>
      </div>
    );
  };

  return (
    <ShipScreen
      className="absolute inset-0 z-50"
      classId={progress.classId} level={progress.level} fit={fitOf(progress)} owns={has} locked={!zone.canRefit} onFit={put} tag={tag} offer={offer}
      title={<h1 className="text-2xl font-bold text-white">Your ship</h1>}
      foot={<button onClick={onClose} className="rounded-xl bg-cyan-300 px-4 py-2.5 font-bold text-slate-950 hover:bg-cyan-200">Back to the hunt (B)</button>}
      purse={<span className="text-sm font-semibold text-amber-200">{progress.credits.toLocaleString()} credits</span>}
      head={(
        <>
          <div className="text-xl font-bold text-white">{setup.title}<span className="ml-3 text-xs font-normal text-slate-300">Level {progress.level}, {Math.round(ship.maxHull)} hull, {Math.round(zone.shieldMost(ship))} shield in all</span></div>
          <p className={`max-w-sm text-sm leading-snug ${zone.canRefit ? 'text-slate-300' : 'font-semibold text-amber-300'}`}>
            {zone.canRefit ? 'Every part is good at one thing and pays for it with another.' : 'You are in a fight. Parts can be changed when it is over.'}
          </p>
        </>
      )}
    />
  );
};
