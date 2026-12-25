import React from 'react';
import type { Gun } from '../game/shipGuns';

/** Look of all panels over the battle. */
export const PANEL = 'rounded-xl bg-[#071621]/80 text-slate-100';
export const percent = (part: number, whole: number) => `${Math.max(0, Math.min(100, (part / (whole || 1)) * 100))}%`;

export const Bar: React.FC<{ part: number; whole: number; color: string; label?: string; high?: string }> = ({ part, whole, color, label, high = 'h-4' }) => (
  <div className={`relative ${high} overflow-hidden rounded bg-black/60`}>
    <div className="h-full" style={{ width: percent(part, whole), background: color }} />
    {label && <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-white [text-shadow:0_1px_2px_#000]">{label}</span>}
  </div>
);

export const Slot: React.FC<{
  hotkey: string; name: string; hint: string; wait: number; total: number; active?: boolean; charge?: number;
  /** Lights up because this is a good moment for it. */
  now?: boolean;
  wide?: string;
  /** It would do nothing at the moment. */
  dim?: boolean;
  onDown: () => void; onUp?: () => void;
}> = ({ hotkey, name, hint, wait, total, active, charge = 0, now, dim, wide = 'w-28', onDown, onUp }) => (
  <button
    title={hint}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onDown(); }}
    onPointerUp={onUp}
    onPointerCancel={onUp}
    className={`relative h-16 ${wide} ${dim ? 'opacity-60' : ''} overflow-hidden rounded-xl border text-center ${now ? 'border-amber-200 bg-[#4a3a12]' : active ? 'border-cyan-300 bg-[#12384a]' : 'border-slate-600 bg-[#0a1d2a]/90 hover:border-slate-400'}`}
  >
    {charge > 0 && <span className="absolute inset-x-0 bottom-0 bg-amber-400/70" style={{ height: percent(charge, 1) }} />}
    {wait > 0 && <span className="absolute inset-x-0 top-0 bg-black/65" style={{ height: percent(wait, total) }} />}
    <span className="relative flex h-full flex-col items-center justify-center gap-0.5">
      <span className="text-[13px] font-semibold leading-tight text-white">{name}</span>
      <span className="text-xs text-slate-300">{wait > 0.05 ? `${wait.toFixed(wait < 3 ? 1 : 0)} s` : hotkey}</span>
    </span>
  </button>
);

/** The cooldown of every gun: the bar fills up until it fires again. */
export const Guns: React.FC<{ list: Gun[] }> = ({ list }) => (
  <div className="flex gap-1.5">
    {list.map(({ name, wait, total, hint, idle }) => (
      <div key={name} title={`${name}: every ${Number(total.toFixed(1))} s. ${idle ? 'It does not reach the enemy from here. ' : ''}${hint ?? ''}`} className={`${idle ? 'opacity-55' : ''} relative h-6 ${hint ? 'w-[172px]' : 'w-[118px]'} overflow-hidden rounded-md bg-[#071621]/85`}>
        <span className="absolute inset-y-0 left-0" style={{ width: percent(total - wait, total), background: idle ? '#263743' : wait > 0 ? '#1d4a5f' : '#2b7a68' }} />
        <span className="relative flex h-full items-center justify-between gap-1 whitespace-nowrap px-2 text-xs text-white">
          <span>{name}</span>
          <span className="tabular-nums text-slate-200">{idle ? '–' : wait > 0.05 ? wait.toFixed(1) : 'Ready'}</span>
        </span>
      </div>
    ))}
  </div>
);

/** A gun that the player fires: green when it points at an enemy, amber when the hit does extra damage. */
export const GunKey: React.FC<{ name: string; hotkey: string; wait: number; total: number; aimed: boolean; open: boolean; onFire: () => void }> = ({ name, hotkey, wait, total, aimed, open, onFire }) => {
  const ready = wait <= 0;
  const look = !aimed ? 'border-slate-600 bg-[#071621]/85 opacity-60' : !ready ? 'border-slate-500 bg-[#071621]/85' : open ? 'border-amber-200 bg-[#8a5f10]' : 'border-emerald-300 bg-[#1f6b58]';
  return (
    <button onPointerDown={onFire} title={`${name}: every ${Number(total.toFixed(1))} s. ${aimed ? '' : 'No enemy in its arc'}`} className={`relative h-9 w-28 overflow-hidden rounded-lg border ${look}`}>
      {!ready && <span className="absolute inset-y-0 left-0 bg-[#1d4a5f]" style={{ width: percent(total - wait, total) }} />}
      <span className="relative flex h-full items-center justify-between px-2.5 text-white">
        <span className="text-[13px] font-semibold">{name}</span>
        <span className="text-xs tabular-nums text-slate-200">{ready ? hotkey : wait.toFixed(1)}</span>
      </span>
    </button>
  );
};
