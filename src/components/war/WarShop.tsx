import React, { useEffect, useState } from 'react';
import type { Hero } from '../../game/war/heroes';
import { GRADES, type Item, itemById, itemsFor, priceOf, ROOM } from '../../game/war/items';
import { relicById } from '../../game/war/relics';
import type { WarController } from '../../game/war/WarController';

const GROUPS: { id: Item['group']; color: string }[] = [{ id: 'Attack', color: '#ff9d86' }, { id: 'Defence', color: '#7fd4ff' }, { id: 'Command', color: '#8ff7e0' }];

function whyNot(war: WarController, hero: Hero, item: Item): string | null {
  const have = hero.items.find((o) => o.id === item.id);
  if (have?.grade === 3) return 'Best grade';
  if (!have && hero.items.length >= ROOM) return 'No room';
  if (!war.canBuy()) return 'Only at your base';
  const short = priceOf(hero.items, item)! - hero.credits;
  return short > 0 ? `${Math.ceil(short)} short` : null;
}

/** What the home base sells to heroes. The war stands still while it is open. */
export const WarShop: React.FC<{ war: WarController; onClose: () => void }> = ({ war, onClose }) => {
  const hero = war.player;
  const [, redraw] = useState(0);
  const act = (done: boolean) => done && redraw((n) => n + 1);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' && e.code !== 'KeyB') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-[#06131d]/90 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-3 px-5 py-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white">Equipment</h2>
            <p className="text-sm text-slate-300">
              {war.canBuy() ? `Your ship has room for ${ROOM} items. Buying one again makes it better. A lost ship keeps them.` : 'You can look around here. To buy something, fly to your base: press K.'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-lg font-bold tabular-nums text-amber-200">{Math.floor(hero.credits).toLocaleString('en-US')} credits</span>
            <button autoFocus onClick={onClose} className="rounded-lg bg-cyan-300 px-5 py-2 font-bold text-slate-950 hover:bg-cyan-200">Back to the war (B)</button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: ROOM }, (_, i) => {
            const own = hero.items[i];
            const item = own && itemById(own.id);
            return (
              <div key={i} className={`flex min-h-[74px] flex-col rounded-xl border p-2.5 ${own ? 'border-cyan-300/60 bg-[#0e2836]' : 'border-dashed border-slate-600'}`}>
                {item ? (
                  <>
                    <div className="flex items-baseline justify-between gap-2 text-sm font-bold text-white">
                      <span className="truncate">{item.name} {GRADES[own.grade - 1]}</span>
                      <button disabled={!war.canBuy()} onClick={() => act(war.sell(hero, item))} title="You get half of the price back" className="shrink-0 text-xs font-normal text-slate-300 underline-offset-2 hover:underline disabled:opacity-40">Sell {war.worthOf(item, own.grade)}</button>
                    </div>
                    <div className="mt-0.5 text-xs leading-snug text-slate-300">{item.text(own.grade)}</div>
                  </>
                ) : <span className="m-auto text-sm text-slate-400">Empty</span>}
              </div>
            );
          })}
        </div>

        {hero.relics.length > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <b className="text-violet-200">Relic</b>
            {hero.relics.map((id) => (
              <button key={id} disabled={id === hero.relic || !war.canBuy()} onClick={() => { war.carry(hero, id); act(true); }} title={relicById(id).text}
                className={`rounded-lg border px-3 py-1 font-semibold ${id === hero.relic ? 'border-violet-300 bg-[#2a1d4a] text-white' : 'border-slate-600 text-slate-200 enabled:hover:border-violet-300 disabled:opacity-60'}`}>{relicById(id).name}</button>
            ))}
            <span className="text-xs text-slate-300">{hero.relic && relicById(hero.relic).text}. You carry one at a time.</span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4">
          {GROUPS.map(({ id, color }) => (
            <div key={id} className="space-y-1.5">
              <div className="text-sm font-bold" style={{ color }}>{id}</div>
              {itemsFor(hero.setup.classId).filter((i) => i.group === id).map((item) => {
                const grade = hero.items.find((o) => o.id === item.id)?.grade ?? 0;
                const no = whyNot(war, hero, item);
                const price = priceOf(hero.items, item) ?? item.prices[Math.min(2, grade)];
                return (
                  <button key={item.id} disabled={!!no} onClick={() => act(war.buy(hero, item))}
                    className={`flex w-full items-center gap-3 rounded-xl border px-2 py-1.5 text-left ${no ? 'cursor-default border-slate-700 bg-[#0a1b27]' : 'border-slate-500 bg-[#0e2836] hover:border-cyan-300'}`}>
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-2 text-sm font-semibold ${no && no !== 'Best grade' ? 'text-slate-300' : 'text-white'}`}>
                        {item.name}
                        <span className="flex gap-0.5">{[1, 2, 3].map((g) => <i key={g} className={`h-1.5 w-2.5 rounded-full ${g <= grade ? 'bg-cyan-300' : 'bg-white/20'}`} />)}</span>
                      </span>
                      <span className="block text-xs leading-snug text-slate-300">{item.text(Math.min(3, grade + 1))}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      {grade < 3 && <span className={`block text-sm font-bold tabular-nums ${no ? 'text-slate-400' : 'text-amber-200'}`}>{price}</span>}
                      {no && <span className="block text-[11px] text-slate-400">{no}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
