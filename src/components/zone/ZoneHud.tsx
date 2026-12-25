import React, { useState } from 'react';
import { Crosshair, Gauge, Map as MapIcon, Package, Rocket, Shield, Volume2, VolumeX, X } from 'lucide-react';
import { setCourse } from '../../game/helm';
import { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import type { ShipEntity } from '../../types';
import { HuntingZoneController, threatColor } from '../../game/zone/HuntingZoneController';
import { AREAS, GEAR, GearSlot, MOBS, RARITY, xpToNext, ZONE_TUNING } from '../../game/zone/zoneData';
import { shortName, SLOTS, STANDARD } from '../../game/zone/modules';
import { contractDef, contractXp } from '../../game/zone/zoneProgress';
import { Part, PART_NAMES, PART_TUNING, PARTS } from '../../game/zone/parts';
import { Bar, FireSlot, GunKeys, PANEL, percent, Slot } from '../hudParts';
import { ShieldArcs, shieldColor } from '../ShieldArcs';
import { FlightPanel } from '../FlightPanel';
import type { Page } from './Inventory';
import { SLOT_NAMES } from './Modules';
import { ZoneMap } from './ZoneMap';

interface ZoneHudProps {
  /** The panel of the combat test. It takes the place of level, map, contracts and messages. */
  test?: React.ReactNode;
  zone: HuntingZoneController;
  engine: SpaceCombatEngine;
  isMuted: boolean;
  showMap?: boolean;
  onToggleMap?: () => void;
  onToggleMute: () => void;
  onShips?: () => void;
  /** Opens the inventory or the shop. */
  onHold?: (page: Page) => void;
  /** One gun, or every gun that points at an enemy. */
  onFire: (gun?: number) => void;
  onSkillDown: () => void;
  onSkillUp: () => void;
  onSpecial: () => void;
}

const PART_ICONS: Record<Part, typeof Gauge> = { engines: Gauge, weapons: Crosshair, shields: Shield };

/** What it means for the own ship that a part is knocked out. */
const HURT: Record<Part, string> = { engines: 'Engines hit: slow', weapons: 'Weapons hit: slow reload', shields: 'Shields hit: no recharge' };

/** The parts of the target: which ones are down, and which ones the player has a torpedo for. */
const Parts: React.FC<{ zone: HuntingZoneController; mob: ShipEntity }> = ({ zone, mob }) => {
  const { def, parts } = mob.mob!;
  const { torpedoes } = zone;
  if (!torpedoes.length) return null;
  return (
    <div className="pointer-events-auto mt-2.5 flex gap-1.5">
      {PARTS.map((part) => {
        const Icon = PART_ICONS[part];
        const left = parts.down[part];
        const torpedo = torpedoes.find((w) => w.disables === part);
        return (
          <div key={part} title={torpedo ? `A torpedo on the bare hull knocks out its ${part}: it ${def.parts![part]} for ${PART_TUNING.down} s` : `You have no torpedo for its ${part}`}
            className={`relative flex h-7 flex-1 items-center justify-center gap-1 overflow-hidden rounded-md border border-slate-600 bg-black/40 text-xs font-semibold text-slate-300 ${torpedo || left > 0 ? '' : 'opacity-45'}`}>
            {left > 0 && <span className="absolute inset-y-0 left-0 bg-emerald-600/60" style={{ width: percent(left, PART_TUNING.down) }} />}
            <Icon size={13} className="relative shrink-0" />
            <span className="relative whitespace-nowrap tabular-nums">{left > 0 ? `Down ${Math.ceil(left)}` : PART_NAMES[part]}</span>
          </div>
        );
      })}
    </div>
  );
};

export const ZoneHud: React.FC<ZoneHudProps> = (props) => {
  const { zone, engine, isMuted, showMap, test } = props;
  const { ship, setup, safe, calm, gone, jump, hurt } = zone.player;
  const p = zone.progress;
  const [chatOpen, setChatOpen] = useState(true);
  const mob = zone.mobById(ship.targetId);
  const captain = mob ? undefined : zone.pilotById(ship.targetId);
  const target = mob ?? (captain && !captain.ship.isDestroyed ? captain.ship : undefined);
  const facing = target && SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, ship.position);
  const range = target && Math.hypot(target.position.x - ship.position.x, target.position.z - ship.position.z);
  const advice = mob ? zone.advice(mob) : null;
  const alert = zone.alert();
  const guns = zone.guns();
  const special = ship.abilities.find((a) => a.id === setup.special.ability);
  const charge = ship.plasmaCharge?.isCharging ? ship.plasmaCharge.chargeTime / ship.plasmaCharge.maxChargeTime : 0;
  const atTop = p.level >= ZONE_TUNING.maxLevel;
  const place = safe ? 'Haven Outpost' : zone.area?.name ?? 'Open Reach';
  const icon = 'rounded-lg bg-[#071621]/80 p-2 text-slate-200 hover:bg-[#12384a]';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans">
      {/* Your ship */}
      {test ?? <div className={`${PANEL} absolute left-3 top-3 w-60 px-3 py-2.5`}>
        <div className="flex items-baseline justify-between">
          <span className="font-bold text-white">{setup.title}</span>
          <span className="text-sm text-amber-200">Level {p.level}</span>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-300">
          {safe ? 'Safe, repairing' : jump.running ? 'Jumping' : calm ? 'All quiet' : 'In combat'}
          {safe && <button onClick={() => props.onHold?.('shop')} className="pointer-events-auto rounded-md bg-[#12384a] px-2 py-0.5 font-semibold text-white hover:bg-[#1b4f66]">Shop (B)</button>}
        </div>
        {(Object.keys(p.gear).length > 0 || p.taughtSlots) && <div className="mt-2 grid grid-cols-[1fr_1fr_1.35fr_1.35fr] gap-1.5">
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
          {SLOTS.map((slot) => {
            const module = zone.modules.fit[slot];
            return (
              <button key={slot} onClick={() => props.onHold?.('parts')} title={`${module.name}: ${module.gives}. Change it (U)`}
                className={`pointer-events-auto overflow-hidden rounded bg-black/40 px-0.5 py-1 text-center text-[11px] leading-tight hover:bg-[#12384a] ${module === STANDARD[slot] ? 'text-slate-300' : 'text-cyan-200'}`}>
                <div>{SLOT_NAMES[slot]}</div>
                <div className="font-semibold">{shortName(module)}</div>
              </button>
            );
          })}
        </div>}
      </div>}

      {/* Target */}
      <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-col items-center gap-2">
      {target && (
        <div className={`${PANEL} w-80 p-3`}>
          <div className="flex items-center gap-3">
          {target.shields.front.max > 0 && (
            <ShieldArcs ship={target} small className="h-14 w-14 shrink-0"
              marked={facing} />
          )}
          <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="font-bold" style={{ color: mob ? (mob.mob!.loaded ? '#ffd76a' : threatColor(mob.mob!.level, p.level)) : '#7fd4ff' }}>{target.name}</span>
            <span className="whitespace-nowrap text-sm tabular-nums text-slate-200">Level {mob ? mob.mob!.level : captain!.level}, {Math.round(range!)} m</span>
          </div>
          <div className="mt-1.5 space-y-1">
            {target.shields.front.max > 0 && (
              <Bar part={target.shields[facing!].current} whole={target.shields[facing!].max} color={shieldColor(target.shields[facing!].current / target.shields[facing!].max)} high="h-1.5" />
            )}
            <Bar part={target.hull} whole={target.maxHull} color={mob ? '#d2564a' : '#3fb979'} label={`${Math.ceil(target.hull)} / ${target.maxHull}`} />
          </div>
          <div className="mt-1.5 text-xs text-slate-300">
            {advice ? <span className={`font-semibold ${advice.good ? 'text-emerald-300' : mob!.mob!.cast ? 'text-amber-300' : 'text-slate-200'}`}>{advice.text}</span>
              : mob?.mob?.cast ? <span className="font-semibold text-amber-300">{mob.mob.cast.name} in {mob.mob.cast.left.toFixed(1)} s</span>
              : mob ? (mob.mob!.mode === 'return' ? 'Going back to its camp' : !zone.hint && MOBS[mob.mob!.kind].tip)
              : setup.classId === 'sanctuary_support' ? 'Captain on your side. E mends this ship.' : 'Captain on your side, flown by the computer'}
          </div>
          </div>
          </div>
          {mob?.mob!.def.parts && <Parts zone={zone} mob={mob} />}
        </div>
      )}
      {zone.hint && !zone.banner && !ship.isDestroyed && (
        <div className={`${PANEL} ${target ? '' : 'mt-32'} flex w-max max-w-[26rem] items-center gap-3 px-3 py-1.5 text-sm`}>
          <Crosshair size={18} className="shrink-0 text-amber-300" />
          <span><b className="text-white">{zone.hint.title}.</b> {zone.hint.text}</span>
        </div>
      )}
      </div>

      {/* Map and contracts */}
      {!test && <div className="absolute right-3 top-3 flex w-60 flex-col items-end gap-2">
        <div className="flex w-max min-w-full items-center justify-between gap-2">
          <span className="rounded-lg bg-[#071621]/80 px-2.5 py-1.5 text-sm font-semibold text-white">{place}</span>
          <div className="pointer-events-auto flex gap-1">
            <button onClick={() => props.onHold?.('hold')} title="Inventory (I)" aria-label="Inventory" className={`${icon} relative`}>
              <Package size={16} />
              {p.weapons.some((w) => w.fresh) && <i className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-300" />}
            </button>
            <button onClick={props.onShips} title="Change ship" aria-label="Change ship" className={icon}><Rocket size={16} /></button>
            <button onClick={props.onToggleMap} title="Map (M)" aria-label="Map" className={icon}><MapIcon size={16} /></button>
            <button onClick={props.onToggleMute} title={isMuted ? 'Sound on' : 'Sound off'} aria-label={isMuted ? 'Sound on' : 'Sound off'} className={icon}>
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
        </div>
        <div className="pointer-events-auto rounded-full border border-slate-500/70">
          <ZoneMap zone={zone} size={window.innerHeight < 660 ? 150 : 180} onFly={(x, z) => setCourse(ship, x, z)} />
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
      </div>}

      {/* What happened */}
      {!test && <div className="absolute bottom-3 left-3 w-[270px] max-[1500px]:bottom-[232px]">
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
      </div>}

      {/* Shields, skills and engines */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2.5">
        <div className={`${PANEL} relative h-[196px] w-[172px] shrink-0 p-2.5`}>
          <ShieldArcs ship={ship} filling={zone.modules.mirrored ? null : ship.recharge?.to} tints={zone.modules.mirrored ? { [zone.modules.mirrored]: '#eaf6ff' } : undefined} threats={zone.incoming().map((r) => r.from)} className="mx-auto h-[152px] w-[152px]" />
          {PARTS.some((part) => hurt[part] > 0) && (
            <div className="absolute inset-x-0 -top-1 flex -translate-y-full flex-col gap-1">
              {PARTS.filter((part) => hurt[part] > 0).map((part) => (
                <div key={part} className="rounded-md bg-[#3a0f0c]/90 px-2 py-1 text-center text-xs font-semibold text-red-200">{HURT[part]} for {Math.ceil(hurt[part])} s</div>
              ))}
            </div>
          )}
          <div className="mt-1.5">
            <Bar part={ship.hull} whole={ship.maxHull} color={ship.hull / ship.maxHull > 0.3 ? '#2f9a63' : '#d2564a'} label={`Hull ${Math.ceil(ship.hull)} / ${ship.maxHull}`} />
          </div>
        </div>
        <div className="flex min-w-[352px] flex-col items-center gap-2">
        {zone.chain.count > 1 && (
          <div className="flex items-center gap-2 text-sm font-semibold text-violet-100 [text-shadow:0_1px_3px_#000]">
            Chain of {zone.chain.count}, +{Math.round(100 * ZONE_TUNING.chainStep * Math.min(zone.chain.count - 1, ZONE_TUNING.chainMax))}% XP
            <span className="h-1 w-16 overflow-hidden rounded bg-black/60"><span className="block h-full bg-violet-300" style={{ width: percent(zone.chain.left, zone.chain.total) }} /></span>
          </div>
        )}
        {alert ? <div className={`whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-semibold ${alert.good ? 'bg-[#062318]/85 text-emerald-300' : 'bg-[#2a1405]/85 text-orange-300'}`}>
          {alert.text}
        </div> : zone.aim && !ship.isDestroyed && <div className="rounded-md bg-[#071621]/80 px-2.5 py-1 text-sm font-semibold text-amber-300">{zone.aim}</div>}
        <GunKeys guns={guns} keys onFire={props.onFire} />
        <div className="pointer-events-auto flex gap-2">
          <FireSlot guns={guns} onFire={props.onFire} />
          <Slot hotkey={setup.classId === 'vector_dragoon' ? 'Hold E' : 'E'} name={setup.skill.name} hint={setup.skill.hint} wait={zone.skillWait()} total={zone.skillTotal()}
            charge={charge} active={charge > 0} onDown={props.onSkillDown} onUp={props.onSkillUp} />
          <Slot hotkey="Q" name={setup.special.name} hint={setup.special.hint} wait={special?.currentCooldown ?? 0} total={setup.special.cooldown} onDown={props.onSpecial} />
        </div>
        {!test && <div className="w-full">
          <Bar part={atTop ? 1 : p.xp} whole={atTop ? 1 : xpToNext(p.level)} color="#8d6bd6" high="h-3.5"
            label={atTop ? `Level ${p.level}, the highest here` : `${p.xp} / ${xpToNext(p.level)} XP to level ${p.level + 1}`} />
        </div>}
        </div>
        <div className={`${PANEL} pointer-events-auto h-[196px] w-[154px] shrink-0 p-3`}>
          <FlightPanel engine={engine} status={jump.running ? 'Jump' : jump.wound > 0.1 ? `Jump in ${Math.max(0, ZONE_TUNING.jump.wind - jump.wound).toFixed(1)} s` : undefined} />
        </div>
      </div>

      {/* News */}
      {zone.banner && !ship.isDestroyed && (
        <div key={zone.banner.id} className="absolute left-1/2 top-[max(21%,11.5rem)] -translate-x-1/2 text-center [text-shadow:0_2px_8px_#000,0_0_3px_#000]">
          <div className="text-4xl font-bold" style={{ color: zone.banner.color }}>{zone.banner.title}</div>
          <div className="mt-1 text-lg text-white">{zone.banner.detail}</div>
        </div>
      )}
      {ship.isDestroyed && !test && (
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
            <ZoneMap zone={zone} size={Math.min(620, window.innerHeight - 110, window.innerWidth - 40)} whole onFly={(x, z) => { setCourse(ship, x, z); props.onToggleMap?.(); }} />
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
