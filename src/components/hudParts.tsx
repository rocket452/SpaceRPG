import React from 'react';
import type { AimedGun } from '../game/gunnery';
import { JUMP, type Jump } from '../game/jumpDrive';
import { forHulls, gunColor } from '../game/gunOrder';
import { gunName } from '../game/shipGuns';

/** Look of all panels over the battle. */
export const PANEL = 'rounded-xl bg-[#071621]/80 text-slate-100';
/**
 * The same corners in every map: what the player aims at is at the bottom left, everything that pops up at the bottom right.
 * RIGHT_SIDE is the whole column there, with the map at its top, so that messages only take the room that is left.
 * In narrow windows both end above the controls.
 */
export const TARGET_SPOT = 'absolute bottom-3 left-3 w-[266px] min-[1720px]:w-80 max-[1520px]:bottom-[220px]';
export const RIGHT_SIDE = 'absolute bottom-3 right-3 top-3 flex w-[266px] min-[1720px]:w-80 flex-col items-end gap-2 max-[1520px]:bottom-[220px]';
export const NEWS_SPOT = 'mt-auto flex min-h-0 w-full flex-col justify-end gap-2';
export const percent = (part: number, whole: number) => `${Math.max(0, Math.min(100, (part / (whole || 1)) * 100))}%`;

export const Bar: React.FC<{ part: number; whole: number; color: string; label?: string; high?: string }> = ({ part, whole, color, label, high = 'h-4' }) => (
  <div className={`relative ${high} overflow-hidden rounded bg-black/60`}>
    <div className="h-full" style={{ width: percent(part, whole), background: color }} />
    {label && <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-white [text-shadow:0_1px_2px_#000]">{label}</span>}
  </div>
);

export const Slot: React.FC<{
  hotkey: string; name: string; hint: string; wait: number; total: number; active?: boolean; charge?: number;
  /** Colour of the charge. */
  fill?: string;
  /** Lights up because this is a good moment for it. */
  now?: boolean;
  wide?: string;
  /** It would do nothing at the moment. */
  dim?: boolean;
  /** What using it costs besides. */
  note?: { text: string; good: boolean };
  onDown: () => void; onUp?: () => void;
}> = ({ hotkey, name, hint, wait, total, active, charge = 0, fill = 'bg-amber-400/70', now, dim, note, wide = 'w-28', onDown, onUp }) => (
  <button
    title={hint}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onDown(); }}
    onPointerUp={onUp}
    onPointerCancel={onUp}
    className={`relative h-16 ${wide} ${dim ? 'opacity-60' : ''} overflow-hidden rounded-xl border text-center ${now ? 'border-amber-200 bg-[#4a3a12]' : active ? 'border-cyan-300 bg-[#12384a]' : 'border-slate-600 bg-[#0a1d2a]/90 hover:border-slate-400'}`}
  >
    {charge > 0 && <span className={`absolute inset-x-0 bottom-0 ${fill}`} style={{ height: percent(charge, 1) }} />}
    {wait > 0 && <span className="absolute inset-x-0 top-0 bg-black/65" style={{ height: percent(wait, total) }} />}
    <span className={`relative flex h-full flex-col items-center justify-center ${note ? '' : 'gap-0.5'}`}>
      <span className="text-[13px] font-semibold leading-tight text-white">{name}</span>
      <span className="text-xs text-slate-300">{wait > 0.05 ? `${wait.toFixed(wait < 3 ? 1 : 0)} s` : hotkey}</span>
      {note && <span className={`max-w-full truncate px-1 text-[11px] leading-tight ${note.good ? 'text-emerald-300' : 'text-amber-300'}`}>{note.text}</span>}
    </span>
  </button>
);


/** The big button for every gun that points at the target: ready as soon as one of them is. */
export const FireSlot: React.FC<{ guns: AimedGun[]; hotkey?: string; wide?: string; onFire: () => void }> = ({ guns, hotkey = 'Space', wide, onFire }) => {
  // Torpedoes that a shield would stop are not fired by this key
  const aimed = guns.filter((g) => g.mark && !g.held);
  const others = guns.filter((g) => !g.held);
  const [next] = [...(aimed.length ? aimed : others.length ? others : guns)].sort((a, b) => a.weapon.currentCooldown - b.weapon.currentCooldown);
  if (!next) return null;
  return (
    <Slot hotkey={hotkey} wide={wide} name={guns.length > 1 ? 'Fire' : gunName(next.weapon)}
      hint={`Fires every gun that points at your target. Without a target it picks the nearest enemy${guns.some((g) => forHulls(g.weapon)) ? '. Torpedoes wait for a side without a shield' : ''}`}
      wait={Math.max(0, next.weapon.currentCooldown)} total={next.weapon.cooldown} dim={!aimed.length} active={next.ready} now={aimed.some((g) => g.ready && g.open)} onDown={onFire} />
  );
};

/** One button for each gun, if there are several, in the colour of its arc on the ground. `keys` shows the numbers that fire them. */
export const GunKeys: React.FC<{ guns: AimedGun[]; keys?: boolean; onFire: (gun: number) => void }> = ({ guns, keys, onFire }) =>
  guns.length < 2 ? null : (
    <div className="pointer-events-auto flex gap-2">
      {guns.map((gun, i) => <GunKey key={gun.index} gun={gun} color={gunColor(i)} slim={guns.length > 3} hotkey={keys ? String(i + 1) : ''} onFire={() => onFire(i)} />)}
    </div>
  );

/** A gun that the player fires: filled when it is ready and points at the target, with a white border when the hit does extra damage. A torpedo stays dark while a shield is in its way. */
const GunKey: React.FC<{ gun: AimedGun; color: string; hotkey: string; slim?: boolean; onFire: () => void }> = ({ gun: { weapon, mark, open, held }, color, hotkey, slim, onFire }) => {
  const [name, wait, total] = [gunName(weapon), Math.max(0, weapon.currentCooldown), weapon.cooldown];
  const lit = !!mark && !wait && !held;
  const mix = (share: number) => `color-mix(in srgb, ${color} ${share}%, #071621)`;
  return (
    <button onPointerDown={onFire} title={`${name}: every ${Number(total.toFixed(1))} s. ${!mark ? 'No enemy in its arc' : held ? 'A shield would stop it' : ''}`}
      className={`relative flex h-9 ${slim ? 'w-[108px]' : 'w-[116px]'} overflow-hidden rounded-lg border text-left`}
      style={{ borderColor: lit && open ? '#ffffff' : mix(lit ? 100 : 55), background: mix(lit ? (open ? 65 : 45) : 8), boxShadow: lit && open ? `0 0 10px ${color}` : undefined }}>
      <span className="flex w-5 shrink-0 items-center justify-center text-[13px] font-bold text-slate-950" style={{ background: mix(lit ? 100 : 75) }}>{hotkey}</span>
      <span className={`relative flex min-w-0 flex-1 flex-col justify-center whitespace-nowrap px-1.5 leading-tight ${mark ? 'text-white' : 'text-slate-300'}`}>
        {wait > 0 && <span className="absolute inset-y-0 left-0" style={{ width: percent(total - wait, total), background: mix(28) }} />}
        <span className="relative text-xs font-semibold">{name}</span>
        {wait > 0 && <span className="relative text-[11px] tabular-nums text-slate-200">{wait < 9.95 ? wait.toFixed(1) : Math.ceil(wait)} s</span>}
      </span>
    </button>
  );
};

/** The jump drive winds up, or a hit just broke it off. */
export const JumpBar: React.FC<{ jump: Jump }> = ({ jump }) => {
  if (jump.broken > 0) return <div className="whitespace-nowrap rounded-md bg-[#3a0f0c]/90 px-3 py-1.5 text-sm font-semibold text-red-200">You were hit, the jump was stopped</div>;
  if (jump.running || jump.wound < 0.1) return null;
  return (
    <div className="w-72 rounded-md bg-[#062430]/90 px-3 py-1.5">
      <div className="flex justify-between text-sm font-semibold text-cyan-100"><span>Jump drive charging</span><span className="tabular-nums">{Math.max(0, JUMP.wind - jump.wound).toFixed(1)} s</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded bg-black/60"><div className="h-full bg-cyan-300" style={{ width: percent(jump.wound, JUMP.wind) }} /></div>
      <div className="mt-0.5 text-center text-xs text-slate-300">Any hit stops it</div>
    </div>
  );
};
