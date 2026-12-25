import React from 'react';
import type { AimedGun } from '../game/gunnery';
import { gunName } from '../game/shipGuns';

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

/** Something that a ship does by itself again and again: the bar fills up until the next time. */
export const Beat: React.FC<{ name: string; wait: number; total: number; hint: string }> = ({ name, wait, total, hint }) => (
  <div title={`${name}, every ${Number(total.toFixed(1))} s. ${hint}`} className="relative h-6 w-[172px] overflow-hidden rounded-md bg-[#071621]/85">
    <span className="absolute inset-y-0 left-0" style={{ width: percent(total - wait, total), background: wait > 0 ? '#1d4a5f' : '#2b7a68' }} />
    <span className="relative flex h-full items-center justify-between gap-1 whitespace-nowrap px-2 text-xs text-white">
      <span>{name}</span>
      <span className="tabular-nums text-slate-200">{wait > 0.05 ? wait.toFixed(1) : 'Ready'}</span>
    </span>
  </div>
);

/** The big button for every gun that points at an enemy: ready as soon as one of them is. */
export const FireSlot: React.FC<{ guns: AimedGun[]; hotkey?: string; wide?: string; onFire: () => void }> = ({ guns, hotkey = 'Space', wide, onFire }) => {
  const aimed = guns.filter((g) => g.mark);
  const [next] = [...(aimed.length ? aimed : guns)].sort((a, b) => a.weapon.currentCooldown - b.weapon.currentCooldown);
  if (!next) return null;
  return (
    <Slot hotkey={hotkey} wide={wide} name={guns.length > 1 ? 'Fire' : gunName(next.weapon)} hint="Fires every gun that points at an enemy. Without a target it picks the nearest enemy"
      wait={Math.max(0, next.weapon.currentCooldown)} total={next.weapon.cooldown} dim={!aimed.length} active={next.ready} now={aimed.some((g) => g.ready && g.open)} onDown={onFire} />
  );
};

/** One button for each gun, if there are several. `keys` shows the numbers that fire them. */
export const GunKeys: React.FC<{ guns: AimedGun[]; keys?: boolean; onFire: (gun: number) => void }> = ({ guns, keys, onFire }) =>
  guns.length < 2 ? null : (
    <div className="pointer-events-auto flex gap-2">
      {guns.map(({ weapon, index, mark, open }, i) => (
        <GunKey key={index} name={gunName(weapon)} hotkey={keys ? String(i + 1) : ''} wait={Math.max(0, weapon.currentCooldown)} total={weapon.cooldown} aimed={!!mark} open={open} onFire={() => onFire(i)} />
      ))}
    </div>
  );

/** A gun that the player fires: green when it points at an enemy, amber when the hit does extra damage. */
const GunKey: React.FC<{ name: string; hotkey: string; wait: number; total: number; aimed: boolean; open: boolean; onFire: () => void }> = ({ name, hotkey, wait, total, aimed, open, onFire }) => {
  const ready = wait <= 0;
  const look = !aimed ? 'border-slate-600 bg-[#071621]/85 opacity-60' : !ready ? 'border-slate-500 bg-[#071621]/85' : open ? 'border-amber-200 bg-[#8a5f10]' : 'border-emerald-300 bg-[#1f6b58]';
  return (
    <button onPointerDown={onFire} title={`${name}: every ${Number(total.toFixed(1))} s. ${aimed ? '' : 'No enemy in its arc'}`} className={`relative h-9 w-28 overflow-hidden rounded-lg border ${look}`}>
      {!ready && <span className="absolute inset-y-0 left-0 bg-[#1d4a5f]" style={{ width: percent(total - wait, total) }} />}
      <span className="relative flex h-full items-center justify-between whitespace-nowrap px-2 text-white">
        <span className="text-[13px] font-semibold">{name}</span>
        <span className="text-xs tabular-nums text-slate-200">{ready ? hotkey : wait.toFixed(1)}</span>
      </span>
    </button>
  );
};
