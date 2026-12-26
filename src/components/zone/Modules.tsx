/** The slots for parts in the inventory: the slots, the cards and what a change would do to the ship. */
import React from 'react';
import {
  Angry, ArrowDown, Bird, Bomb, BrickWall, Crosshair, EyeOff, FastForward, Feather, FlipHorizontal2, Flame, Gauge, Hammer, HeartPulse, Hourglass, Layers, type LucideIcon, MoveHorizontal,
  RefreshCw, Repeat, Rocket, RotateCw, ShieldCheck, ShieldOff, Wind, Zap,
} from 'lucide-react';
import type { ShieldArcKey } from '../../types';
import { BACK, BOOST, flightOf, spoolUp } from '../../game/flight';
import { RECHARGE } from '../../game/shieldRecharge';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { type Fit, fitOf, type Module, MODULES, type ModuleSlot, owns, SLOTS, STANDARD } from '../../game/zone/modules';
import { MOBS } from '../../game/zone/zoneData';
import { classOf, defenceAt, shieldAt } from '../../game/zone/zoneShips';
import { Bars, type Carry, GiveTake } from '../yard/WeaponDock';

export const SLOT_NAMES: Record<ModuleSlot, string> = { engine: 'Engine', shield: 'Shield', coil: 'Coil', weave: 'Weave' };
/** What each slot is about, for the page that is open. */
export const SLOT_ABOUT: Record<ModuleSlot, string> = {
  engine: 'How your ship flies.', shield: 'How your four sides hold.', coil: 'When your guns hit hardest.', weave: 'What your hull is made of.',
};
const ICONS: Record<string, LucideIcon> = {
  engine: Gauge, gyro: RotateCw, comet: Rocket, tug: ArrowDown, sprint: FastForward, sidestep: MoveHorizontal, ember: Flame,
  spring: RefreshCw, slipstream: Wind, powder: Bomb, mirror: FlipHorizontal2,
  coil: Zap, breach: ShieldOff, patient: Hourglass, grudge: Crosshair, frenzy: Repeat, wrecker: Hammer, spite: Angry,
  weave: Layers, plated: BrickWall, light: Feather, braced: ShieldCheck, silk: EyeOff, mending: HeartPulse, phoenix: Bird,
};

const EQUAL = { front: 1, port: 1, starboard: 1, back: 1 };
const TURNS: [ShieldArcKey, number][] = [['front', 0], ['starboard', 90], ['back', 180], ['port', 270]];

/** Every slot has a shape of its own. A shield is its four sides, as thick as they are strong. */
const SHAPES: Partial<Record<ModuleSlot, string>> = { engine: 'M0-17A17 17 0 1 1 0 17A17 17 0 1 1 0-17Z', coil: 'M0-18.5L18.5 0L0 18.5L-18.5 0Z', weave: 'M-9.5-16.5H9.5L19 0L9.5 16.5H-9.5L-19 0Z' };

export const ModuleIcon: React.FC<{ module: Module; size?: number }> = ({ module, size = 34 }) => {
  const Sign = ICONS[module.id];
  const sides = module.sides ?? EQUAL;
  const shape = SHAPES[module.slot];
  return (
    <span className="relative flex shrink-0 items-center justify-center text-cyan-200" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="-20 -20 40 40" className="absolute inset-0">
        {shape ? <path d={shape} fill="#000" fillOpacity="0.35" stroke="#5b7387" strokeOpacity="0.8" strokeWidth="1.5" strokeLinejoin="round" /> : TURNS.map(([side, turn]) => (
          <path key={side} transform={`rotate(${turn})`} d="M-9.4-12.5A15.6 15.6 0 0 1 9.4-12.5" fill="none" stroke="#5cc8ff" strokeLinecap="round" strokeWidth={Math.max(1, 1 + 4.4 * (sides[side] - 0.4))} />
        ))}
      </svg>
      {Sign && <Sign className="relative" size={size * (shape ? 0.48 : 0.38)} />}
    </span>
  );
};

interface SlotsProps {
  fit: Fit;
  /** The slot whose list is open. */
  open?: ModuleSlot;
  carry: Carry | null;
  can: (id: string, slot: string) => boolean;
  onOpen: (slot: ModuleSlot) => void;
  onGrab?: (e: React.PointerEvent, slot: ModuleSlot) => void;
}

/** The slots of the ship. A click opens the list for one, and parts can be dropped here. */
export const Slots: React.FC<SlotsProps> = ({ fit, open, carry, can, onOpen, onGrab }) => (
  <div className="space-y-1">
    {SLOTS.map((slot) => {
      const takes = !!carry && can(carry.id, slot);
      const look = takes ? (carry.over === slot ? 'border-emerald-200 bg-emerald-300/30' : 'border-emerald-300 bg-emerald-300/10')
        : open === slot ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-600 bg-[#0a1b27] hover:border-slate-400';
      return (
        <button key={slot} data-mount={slot} onClick={() => onOpen(slot)} aria-label={`${SLOT_NAMES[slot]} slot: ${fit[slot].name}`} style={{ touchAction: 'none' }}
          onPointerDown={(e) => fit[slot] !== STANDARD[slot] && onGrab?.(e, slot)}
          className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1 text-left ${look} ${carry && !takes ? 'opacity-40' : ''}`}>
          <ModuleIcon module={fit[slot]} size={28} />
          <span className="min-w-0 leading-tight"><span className="block text-xs text-slate-300">{SLOT_NAMES[slot]} slot</span><span className="block text-[13px] font-semibold text-white">{fit[slot].name}</span></span>
        </button>
      );
    })}
  </div>
);

interface ListProps {
  zone: HuntingZoneController;
  slot: ModuleSlot;
  /** The one that the player looks at. */
  chosen: string | null;
  onPick: (module: Module) => void;
  onGrab: (e: React.PointerEvent, module: Module) => void;
  onHover: (module: Module | null) => void;
}

/** Everything that fits into a slot, with what it gives and what it costs. */
export const ModuleList: React.FC<ListProps> = ({ zone, slot, chosen, onPick, onGrab, onHover }) => {
  const { progress } = zone;
  const here = fitOf(progress)[slot];
  return (
    <>
      {MODULES.filter((m) => m.slot === slot).map((module) => {
        const { id, name, gives, costs, price, built } = module;
        const on = module === here;
        const mine = owns(progress, module);
        const have = built ? Math.min(built.count, progress.materials[built.from] ?? 0) : 0;
        const enough = built ? have >= built.count : progress.credits >= (price ?? 0);
        return (
          <button key={id} onClick={() => onPick(module)} onPointerDown={on ? undefined : (e) => onGrab(e, module)} aria-pressed={on || chosen === id} style={{ touchAction: 'pan-y' }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(module)} onPointerLeave={() => onHover(null)}
            className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${on ? 'border-cyan-300 bg-[#0e2836]' : chosen === id ? 'border-amber-200 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'} ${mine && !on && !zone.canRefit ? 'opacity-50' : ''}`}>
            <ModuleIcon module={module} />
            <span className="min-w-0 flex-1 text-xs leading-snug">
              <span className="block text-sm font-semibold text-white">{name}</span>
              <GiveTake gives={gives} costs={costs} />
            </span>
            <span className="w-[3.6rem] shrink-0 text-right text-xs leading-tight text-slate-300">
              {on ? <b className="text-cyan-200">On board</b> : mine ? 'Yours'
                : <><b className={`text-sm tabular-nums ${enough ? 'text-amber-200' : 'text-slate-300'}`}>{built ? `${have} of ${built.count}` : price}</b><br />{built ? MOBS[built.from].drop : 'credits'}</>}
            </span>
          </button>
        );
      })}
    </>
  );
};

const round = (value: number) => (value < 10 ? Math.round(value * 10) / 10 : Math.round(value));

/** How the ship flies and how strong its sides are: now, and with what is only tried out. */
export const Effects: React.FC<{ zone: HuntingZoneController; then: Fit }> = ({ zone, then }) => {
  const { setup } = zone.player;
  const now = fitOf(zone.progress);
  const hullClass = classOf(setup);
  const { maxSpeed, turnRate, mass = 1500 } = hullClass;
  const spool = (top: number, weight = 1) => spoolUp(flightOf({ ...hullClass, maxSpeed: top, mass: mass * weight }));
  const flight = ({ engine, weave }: Fit) => {
    const top = maxSpeed * (engine.top ?? 1);
    return [top, spool(top, weave.weight), turnRate * (engine.turn ?? 1), top * -(engine.drive?.back ?? BACK), engine.drive?.boost?.cooldown ?? BOOST.cooldown].map(round);
  };
  const { level } = zone.progress;
  const side = setup.shield * shieldAt(level);
  const hull = ({ weave }: Fit) => Math.round(setup.hull * defenceAt(level) * (weave.hull ?? 1));
  const shield = ({ shield: { sides = EQUAL } }: Fit) => (['front', 'port', 'starboard', 'back'] as const).map((key) => Math.round(side * sides[key]));
  const [flies, wouldFly, holds, wouldHold] = [flight(now), flight(then), shield(now), shield(then)];
  const perSecond = side * RECHARGE.stream * (then.shield.sides?.port ?? 1) * (then.weave.slower ?? 1);
  const { recharge = 1 } = then.shield;
  const { mends = 0 } = then.weave;
  const comesBack = typeof recharge === 'number' ? `Recharges ${round(perSecond * recharge)} a second` : `Recharges ${round(perSecond * recharge.rest)} to ${round(perSecond * recharge.full)} a second`;
  const box = 'w-[13.5rem]';
  return (
    <>
      <Bars title="Flight" className={box} label="4.4rem" rows={[['Top speed', maxSpeed * 1.25, ' m/s'], ['Reached in', spool(maxSpeed, 1.4), ' s'], ['Turning', turnRate * 1.35, '°/s'], ['Backwards', maxSpeed * 0.7, ' m/s'], ['Boost every', 26, ' s']].map(([name, most, unit], i) => (
        { name: String(name), most: Number(most), unit: String(unit), now: flies[i], then: wouldFly[i], lower: i === 1 || i === 4 }
      ))} />
      <Bars title="Shield on each side, and hull" className={box} label="2.6rem"
        rows={[...['Front', 'Left', 'Right', 'Back'].map((name, i) => ({ name, most: side * 1.5, now: holds[i], then: wouldHold[i] })), { name: 'Hull', most: setup.hull * defenceAt(level) * 1.3, now: hull(now), then: hull(then) }]}
        note={comesBack + (mends ? `, hull ${round(hull(then) * mends)}` : '')} />
    </>
  );
};
