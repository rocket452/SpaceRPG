import React, { useState } from 'react';
import { Crosshair, Map as MapIcon, Rocket, Volume2, VolumeX, X } from 'lucide-react';
import type { ShipEntity } from '../../types';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { HuntingZoneController, threatColor } from '../../game/zone/HuntingZoneController';
import { AREAS, GEAR, GearSlot, MOBS, RARITY, xpToNext, ZONE_TUNING } from '../../game/zone/zoneData';
import { contractDef, contractXp } from '../../game/zone/zoneProgress';
import { ZoneMap } from './ZoneMap';

interface ZoneHudProps {
  zone: HuntingZoneController;
  engine: SpaceCombatEngine;
  isMuted: boolean;
  showMap: boolean;
  onToggleMap: () => void;
  onToggleMute: () => void;
  onShips: () => void;
  onAttack: () => void;
  onSkillDown: () => void;
  onSkillUp: () => void;
  onSpecial: () => void;
}

const PANEL = 'rounded-xl bg-[#071621]/80 text-slate-100';
const percent = (part: number, whole: number) => `${Math.max(0, Math.min(100, (part / (whole || 1)) * 100))}%`;

const Bar: React.FC<{ part: number; whole: number; color: string; label?: string; high?: string }> = ({ part, whole, color, label, high = 'h-4' }) => (
  <div className={`relative ${high} overflow-hidden rounded bg-black/60`}>
    <div className="h-full" style={{ width: percent(part, whole), background: color }} />
    {label && <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-white [text-shadow:0_1px_2px_#000]">{label}</span>}
  </div>
);

/** Four shield sides around a small ship, nose up. */
const Shields: React.FC<{ ship: ShipEntity }> = ({ ship }) => {
  const { front, back, port, starboard } = ship.shields;
  // The engine's starboard is the side that shows on the left when you look along the nose
  const sides: [typeof front, number][] = [[front, 0], [port, 90], [back, 180], [starboard, 270]];
  return (
    <svg viewBox="-30 -30 60 60" className="h-14 w-14 shrink-0" role="img" aria-label="Shield strength on each side">
      {sides.map(([side, turn]) => {
        const share = side.max ? side.current / side.max : 0;
        return (
          <path key={turn} d="M -17 -19 A 25.5 25.5 0 0 1 17 -19" transform={`rotate(${turn})`} fill="none" strokeLinecap="round" strokeWidth={5}
            stroke={share > 0.6 ? '#5cc8ff' : share > 0.25 ? '#ffd15c' : '#ff6a5a'} opacity={0.15 + 0.85 * share} />
        );
      })}
      <path d="M 0 -11 L 7 9 L 0 5 L -7 9 Z" fill="#e6f2f7" />
    </svg>
  );
};

const Slot: React.FC<{
  hotkey: string; name: string; hint: string; wait: number; total: number; active?: boolean; charge?: number;
  onDown: () => void; onUp?: () => void;
}> = ({ hotkey, name, hint, wait, total, active, charge = 0, onDown, onUp }) => (
  <button
    title={hint}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onDown(); }}
    onPointerUp={onUp}
    onPointerCancel={onUp}
    className={`relative h-16 w-28 overflow-hidden rounded-xl border text-center ${active ? 'border-cyan-300 bg-[#12384a]' : 'border-slate-600 bg-[#0a1d2a]/90 hover:border-slate-400'}`}
  >
    {charge > 0 && <span className="absolute inset-x-0 bottom-0 bg-amber-400/70" style={{ height: percent(charge, 1) }} />}
    {wait > 0 && <span className="absolute inset-x-0 top-0 bg-black/65" style={{ height: percent(wait, total) }} />}
    <span className="relative flex h-full flex-col items-center justify-center gap-0.5">
      <span className="text-[13px] font-semibold leading-tight text-white">{name}</span>
      <span className="text-xs text-slate-300">{wait > 0.05 ? `${wait.toFixed(wait < 3 ? 1 : 0)} s` : hotkey}</span>
    </span>
  </button>
);

export const ZoneHud: React.FC<ZoneHudProps> = (props) => {
  const { zone, engine, isMuted, showMap } = props;
  const { ship, setup, safe, calm, gone, attacking } = zone.player;
  const p = zone.progress;
  const [chatOpen, setChatOpen] = useState(true);
  const mob = zone.mobById(ship.targetId);
  const captain = mob ? undefined : zone.pilotById(ship.targetId);
  const target = mob ?? (captain && !captain.ship.isDestroyed ? captain.ship : undefined);
  const special = ship.abilities.find((a) => a.id === setup.special.ability);
  const skillTotal = setup.classId === 'vanguard_brawler' ? 10 : setup.classId === 'vector_dragoon' ? 3 : 5;
  const charge = ship.plasmaCharge?.isCharging ? ship.plasmaCharge.chargeTime / ship.plasmaCharge.maxChargeTime : 0;
  const atTop = p.level >= ZONE_TUNING.maxLevel;
  const place = safe ? 'Haven Outpost' : zone.area?.name ?? 'Open Reach';
  const icon = 'rounded-lg bg-[#071621]/80 p-2 text-slate-200 hover:bg-[#12384a]';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans">
      {/* Your ship */}
      <div className={`${PANEL} absolute left-3 top-3 w-72 p-3`}>
        <div className="flex items-center gap-3">
          <Shields ship={ship} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-baseline justify-between">
              <span className="font-bold text-white">{setup.title}</span>
              <span className="text-sm text-amber-200">Level {p.level}</span>
            </div>
            <Bar part={ship.hull} whole={ship.maxHull} color="#3fb979" label={`${Math.ceil(ship.hull)} / ${ship.maxHull}`} />
            <div className="flex justify-between text-xs text-slate-300">
              <span>{safe ? 'Safe, repairing' : calm ? 'Cruising' : 'In combat'}</span>
              <span className="tabular-nums">{Math.round(Math.abs(ship.speed))} m/s</span>
            </div>
          </div>
        </div>
        {Object.keys(p.gear).length > 0 && <div className="mt-2 grid grid-cols-4 gap-1.5">
          {(Object.keys(GEAR) as GearSlot[]).map((slot) => {
            const piece = p.gear[slot];
            return (
              <div key={slot} title={piece ? `${RARITY[piece.rarity].name} ${GEAR[slot].name}` : `${GEAR[slot].name}: nothing found yet`}
                className="rounded bg-black/40 px-1 py-1 text-center text-[11px] leading-tight"
                style={{ color: piece ? RARITY[piece.rarity].color : '#8092a3' }}>
                <div className="capitalize">{GEAR[slot].stat}</div>
                <div className="font-semibold">{piece ? `+${Math.round(piece.bonus * 100)}%` : '-'}</div>
              </div>
            );
          })}
        </div>}
      </div>

      {/* Target */}
      {target && (
        <div className={`${PANEL} absolute left-1/2 top-3 w-72 -translate-x-1/2 p-3`}>
          <div className="flex items-baseline justify-between">
            <span className="font-bold" style={{ color: mob ? threatColor(mob.mob!.level, p.level) : '#7fd4ff' }}>{target.name}</span>
            <span className="text-sm text-slate-200">Level {mob ? mob.mob!.level : captain!.level}</span>
          </div>
          <div className="mt-1.5 space-y-1">
            {target.shields.front.max > 0 && (
              <Bar part={zone.shieldOf(target)} whole={4 * target.shields.front.max} color="#4aa9e0" high="h-1.5" />
            )}
            <Bar part={target.hull} whole={target.maxHull} color={mob ? '#d2564a' : '#3fb979'} label={`${Math.ceil(target.hull)} / ${target.maxHull}`} />
          </div>
          <div className="mt-1.5 text-xs text-slate-300">
            {mob?.mob?.cast ? <span className="font-semibold text-amber-300">{mob.mob.cast.name} in {mob.mob.cast.left.toFixed(1)} s</span>
              : mob ? (mob.mob!.mode === 'return' ? 'Going back to its camp' : !zone.hint && MOBS[mob.mob!.kind].tip)
              : setup.classId === 'sanctuary_support' ? 'Captain on your side. E mends this ship.' : 'Captain on your side, flown by the computer'}
          </div>
        </div>
      )}

      {/* Map and contracts */}
      <div className="absolute right-3 top-3 flex w-60 flex-col items-end gap-2">
        <div className="flex w-full items-center justify-between">
          <span className="rounded-lg bg-[#071621]/80 px-2.5 py-1.5 text-sm font-semibold text-white">{place}</span>
          <div className="pointer-events-auto flex gap-1">
            <button onClick={props.onShips} title="Change ship" aria-label="Change ship" className={icon}><Rocket size={16} /></button>
            <button onClick={props.onToggleMap} title="Map (M)" aria-label="Map" className={icon}><MapIcon size={16} /></button>
            <button onClick={props.onToggleMute} title={isMuted ? 'Sound on' : 'Sound off'} aria-label={isMuted ? 'Sound on' : 'Sound off'} className={icon}>
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
        </div>
        <div className="pointer-events-auto rounded-full border border-slate-500/70">
          <ZoneMap zone={zone} size={180} onFly={(x, z) => zone.flyTo(x, z)} />
        </div>
        <div className={`${PANEL} w-full space-y-2.5 p-3`}>
          <div className="text-sm font-bold text-emerald-200">Contracts</div>
          {p.contracts.map((c) => {
            const def = contractDef(c.id)!;
            const { goal } = def;
            const area = AREAS.find((a) => a.id === def.area)!;
            const what = goal.type === 'collect' ? `Collect ${MOBS[goal.kind!].drop}` : goal.kind ? `Destroy ${MOBS[goal.kind].name}s` : `Destroy anything in ${area.name}`;
            return (
              <div key={c.id} className="text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold text-white">{def.title}</span>
                  <span className="shrink-0 text-violet-200">{contractXp(def, p.level)} XP</span>
                </div>
                <div className="flex justify-between text-slate-300"><span>{what}</span><span className="tabular-nums text-white">{c.have}/{goal.count}</span></div>
                <div className="flex items-center gap-1.5 text-slate-300"><i className="h-2 w-2 rounded-full" style={{ background: area.color }} />{area.name}, level {def.level}+</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* What happened */}
      <div className="absolute bottom-3 left-3 w-80">
        {chatOpen && (
          <div className="flex h-36 flex-col justify-end overflow-hidden text-[13px] leading-snug [mask-image:linear-gradient(transparent,#000_30%)] [text-shadow:0_1px_2px_#000,0_0_3px_#000]" aria-live="off">
            {zone.chat.slice(-8).map((line) => (
              <div key={line.id} style={{ color: line.color ?? (line.kind === 'loot' ? '#ffe2a0' : line.kind === 'chat' ? '#ffffff' : '#b9d6e3') }}>
                {line.who && <span className="text-sky-300">{line.who}: </span>}{line.text}
              </div>
            ))}
          </div>
        )}
        <button onClick={() => setChatOpen(!chatOpen)} className="pointer-events-auto mt-1 text-xs text-slate-300 hover:text-white">
          {chatOpen ? 'Hide messages' : 'Show messages'}
        </button>
      </div>

      {/* Skills and experience */}
      <div className="absolute bottom-3 left-1/2 flex w-[430px] -translate-x-1/2 flex-col items-center gap-2">
        {zone.chain.count > 1 && (
          <div className="flex items-center gap-2 text-sm font-semibold text-violet-100 [text-shadow:0_1px_3px_#000]">
            Chain of {zone.chain.count}, +{Math.round(100 * ZONE_TUNING.chainStep * Math.min(zone.chain.count - 1, ZONE_TUNING.chainMax))}% XP
            <span className="h-1 w-16 overflow-hidden rounded bg-black/60"><span className="block h-full bg-violet-300" style={{ width: percent(zone.chain.left, ZONE_TUNING.chainTime) }} /></span>
          </div>
        )}
        <div className="pointer-events-auto flex gap-2">
          <Slot hotkey="Space" name={attacking ? 'Attacking' : 'Attack'} hint="Attack the target, or the nearest one" wait={0} total={1} active={attacking} onDown={props.onAttack} />
          <Slot hotkey={setup.classId === 'vector_dragoon' ? 'Hold E' : 'E'} name={setup.skill.name} hint={setup.skill.hint} wait={zone.skillWait()} total={skillTotal}
            charge={charge} active={charge > 0} onDown={props.onSkillDown} onUp={props.onSkillUp} />
          <Slot hotkey="Q" name={setup.special.name} hint={setup.special.hint} wait={special?.currentCooldown ?? 0} total={setup.special.cooldown} onDown={props.onSpecial} />
        </div>
        <div className="w-full">
          <Bar part={atTop ? 1 : p.xp} whole={atTop ? 1 : xpToNext(p.level)} color="#8d6bd6" high="h-3.5"
            label={atTop ? `Level ${p.level}, the highest here` : `${p.xp} / ${xpToNext(p.level)} XP to level ${p.level + 1}`} />
        </div>
      </div>

      {/* News */}
      {zone.banner && !ship.isDestroyed && (
        <div key={zone.banner.id} className="absolute left-1/2 top-[21%] -translate-x-1/2 text-center [text-shadow:0_2px_8px_#000,0_0_3px_#000]">
          <div className="text-4xl font-bold" style={{ color: zone.banner.color }}>{zone.banner.title}</div>
          <div className="mt-1 text-lg text-white">{zone.banner.detail}</div>
        </div>
      )}
      {zone.hint && !zone.banner && !ship.isDestroyed && (
        <div className={`${PANEL} absolute left-1/2 top-[19%] flex max-w-md -translate-x-1/2 items-center gap-3 px-4 py-2.5 text-sm`}>
          <Crosshair size={18} className="shrink-0 text-amber-300" />
          <span><b className="text-white">{zone.hint.title}.</b> {zone.hint.text}</span>
        </div>
      )}
      {ship.isDestroyed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#10060a]/55 text-center">
          <div className="text-3xl font-bold text-white">Your ship was lost</div>
          <div className="mt-2 text-lg text-slate-200">Back at the outpost in {Math.max(1, Math.ceil(ZONE_TUNING.respawn - gone))}. You keep everything.</div>
        </div>
      )}

      {/* Whole map */}
      {showMap && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/50" onClick={props.onToggleMap}>
          <div className={`${PANEL} p-3`} onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bold text-white">Haven Reach</span>
              <span className="text-sm text-slate-300">Click to fly there</span>
              <button onClick={props.onToggleMap} aria-label="Close map" className="rounded p-1 text-slate-200 hover:bg-slate-700"><X size={16} /></button>
            </div>
            <ZoneMap zone={zone} size={Math.min(620, window.innerHeight - 110, window.innerWidth - 40)} whole onFly={(x, z) => { zone.flyTo(x, z); props.onToggleMap(); }} />
            <div className="mt-2 flex gap-4 text-xs text-slate-300">
              {[[3, 'too strong'], [1, 'a challenge'], [0, 'your level'], [-2, 'easy']].map(([over, label]) => (
                <span key={label} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: threatColor(p.level + Number(over), p.level) }} />{label}</span>
              ))}
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#3c4a5a]" />cleared, back soon</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
