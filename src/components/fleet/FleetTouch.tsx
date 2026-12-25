import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Menu, Target as TargetIcon, X } from 'lucide-react';
import { adviseLeviathan, callName } from '../../game/leviathanAdvice';
import type { ShieldArcKey } from '../../types';
import { gunsOf } from '../../game/shipGuns';
import { Bar, Guns, PANEL, Slot } from '../hudParts';
import { ShipFlightController } from '../../game/ShipFlightController';
import { ShieldArcs } from '../ShieldArcs';
import { allStop } from '../useHelm';
import { aimHint, buttonsOf, flyTo, isCarrier } from './controls';
import { FleetRadar } from './FleetRadar';
import { CrewList, LeviathanPanel } from './LeviathanPanel';
import { CameraMode, Fighters, FleetHudProps, news, POWER, Starbases, Target, VIEWS } from './parts';

const ROUND = 'pointer-events-auto flex h-12 touch-none items-center justify-center rounded-xl border border-slate-600 bg-[#0a1d2a]/90 text-white active:border-cyan-300 active:bg-[#12384a]';
const LINE = 'w-full rounded-xl bg-[#12384a] px-4 py-3 text-left font-semibold text-white active:bg-[#1b4f66]';
/** The part of the shield picture that belongs to each side. */
const WEDGE: Record<ShieldArcKey, string> = {
  front: 'polygon(0 0, 100% 0, 50% 50%)', starboard: 'polygon(100% 0, 100% 100%, 50% 50%)',
  back: 'polygon(0 100%, 100% 100%, 50% 50%)', port: 'polygon(0 0, 0 100%, 50% 50%)',
};
const THROTTLE = [-0.25, 0, 0.25, 0.5, 0.75, 1];
const TAP = 250; // ms: a shorter press still turns the ship a little

/** The same display for phones and tablets, with buttons to steer. */
export const FleetTouch: React.FC<FleetHudProps> = (props) => {
  const { engine, mission, target, autoFire, cameraMode, isMuted } = props;
  const { player, bossRaidController: raid, siegeController: siege, duel } = engine;
  const [open, setOpen] = useState(false);
  const turning = useRef({ timer: 0, since: 0 });
  const select = (id: string) => (player.targetId = id);
  const advice = raid ? adviseLeviathan(raid, player) : duel?.advice();
  const aim = aimHint(engine, target);
  const profile = player.powerController?.getActiveProfile() ?? player.powerPreset;
  const views = Object.keys(VIEWS) as CameraMode[];
  const top = player.shipClass.maxSpeed;
  const { boostWait } = ShipFlightController.getFlightState(player);

  const steer = (way: 1 | -1) => {
    window.clearTimeout(turning.current.timer);
    engine.helm.turn = way;
    turning.current.since = performance.now();
  };
  const straight = () => {
    turning.current.timer = window.setTimeout(() => { engine.helm.turn = 0; }, performance.now() - turning.current.since < TAP ? 350 : 0);
  };
  useEffect(() => () => window.clearTimeout(turning.current.timer), []);
  const throttle = (way: 1 | -1) => {
    const now = player.targetSpeed / top;
    const next = way > 0 ? THROTTLE.find((s) => s > now + 0.01) : [...THROTTLE].reverse().find((s) => s < now - 0.01);
    if (next !== undefined) engine.helm.setSpeed(player, next * top);
  };
  const turnButton = (way: 1 | -1, label: string, icon: React.ReactNode) => (
    <button onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); steer(way); }} onPointerUp={straight} onPointerCancel={straight} aria-label={label} className={`${ROUND} w-12`}>{icon}</button>
  );
  const menu = (act: () => void) => () => { setOpen(false); act(); };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans [-webkit-touch-callout:none]">
      <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-2">
        <div className="min-w-0 max-w-[430px] flex-1 space-y-1.5">
          {raid ? (
            <>
              <LeviathanPanel raid={raid} targetId={player.targetId} tight onSelect={select} />
              <div className="grid grid-cols-3 gap-1"><CrewList raid={raid} me={player} onSelect={select} /></div>
            </>
          ) : target && <Target target={target} player={player} note={duel?.foe.loadout.name} className="w-full" />}
          {advice && (
            <div className="text-center">
              <span className="inline-block rounded-lg bg-[#050d15]/75 px-3 py-1 text-sm font-bold leading-snug" style={{ color: advice.color }}>
                {advice.text}{advice.left !== undefined && <span className="ml-2 tabular-nums text-white">{advice.left.toFixed(1)}</span>}
              </span>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <button onClick={() => setOpen(true)} aria-label="Menu" className="pointer-events-auto rounded-lg bg-[#071621]/80 p-2.5 text-white"><Menu size={18} /></button>
          <div className="pointer-events-auto"><FleetRadar engine={engine} size={100} onSelect={select} onFly={(x, z) => flyTo(engine, x, z)} /></div>
        </div>
      </div>

      {!player.isDestroyed && (
        <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-between gap-2 sm:flex-nowrap">
          <div className="order-2 w-[154px] shrink-0 space-y-1.5 sm:order-1">
            <div className="flex justify-between">
              <button onClick={() => throttle(-1)} aria-label="Slower" className={`${ROUND} w-12`}><ChevronDown size={22} /></button>
              <button onClick={() => allStop(engine)} title="Stop" className={`${ROUND} w-12 flex-col text-xs font-semibold leading-tight`}><span>Stop</span><span className="font-normal tabular-nums text-slate-300">{Math.round((100 * player.targetSpeed) / top)}%</span></button>
              <button onClick={() => throttle(1)} aria-label="Faster" className={`${ROUND} w-12`}><ChevronUp size={22} /></button>
            </div>
            <div className="flex justify-between">
              {turnButton(1, 'Turn left', <ArrowLeft size={22} />)}
              <button onClick={() => engine.boost()} disabled={boostWait > 0} title="Extra thrust along the nose for 3 seconds" className={`${ROUND} w-12 text-xs font-semibold disabled:text-slate-400`}>{boostWait > 0 ? `${Math.ceil(boostWait)} s` : 'Boost'}</button>
              {turnButton(-1, 'Turn right', <ArrowRight size={22} />)}
            </div>
          </div>
          <div className={`${PANEL} order-3 w-[122px] shrink-0 p-1.5 sm:order-2`}>
            <div className="relative h-[110px] w-[110px]">
              <ShieldArcs ship={player} filling={player.recharge?.to} toward={duel?.toward(duel.me)} className="h-full w-full" />
              {(Object.keys(WEDGE) as ShieldArcKey[]).map((side) => (
                <button key={side} onPointerDown={() => engine.rechargeSide(side)} aria-label={`Recharge the ${{ front: 'front', starboard: 'right', back: 'back', port: 'left' }[side]}`} className="pointer-events-auto absolute inset-0 active:bg-white/15" style={{ clipPath: WEDGE[side] }} />
              ))}
            </div>
            <Bar part={player.hull} whole={player.maxHull} color={player.hull / player.maxHull > 0.3 ? '#2f9a63' : '#d2564a'} label={`Hull ${Math.ceil(player.hull)}`} />
          </div>
          <div className="order-1 w-full sm:order-3 sm:w-[340px]">
            {aim && !(duel && advice) && <div className="mb-1.5 text-center sm:text-right"><span className={`rounded-md bg-[#071621]/80 px-2.5 py-1 text-sm font-semibold ${aim.urgent ? 'text-red-300' : 'text-amber-300'}`}>{aim.text}</span></div>}
            {duel && <div className="mb-1.5 flex justify-end"><Guns list={gunsOf(player, duel.foe.ship)} /></div>}
            <div className="flex flex-wrap justify-end gap-1.5">
              {!duel && <button onClick={() => engine.cycleTarget(player)} aria-label="Next target" className={`${ROUND} h-16 w-[62px]`}><TargetIcon size={22} /></button>}
              {!duel && <div className="pointer-events-auto touch-none"><Slot wide="w-[62px]" hotkey={autoFire ? 'On' : 'Off'} name="Auto" hint="All weapons fire by themselves when they can hit" wait={0} total={1} active={autoFire} onDown={props.onAutoFire} /></div>}
              {buttonsOf(engine, target).map(({ id, main, hotkey, ...button }) => <div key={id} className="pointer-events-auto touch-none"><Slot wide="w-[62px]" hotkey={hotkey.startsWith('Hold') ? 'Hold' : ''} {...button} /></div>)}
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="pointer-events-auto absolute inset-0 z-40 overflow-y-auto bg-[#06131d]/95 p-4 text-sm text-slate-100">
          <div className="mx-auto max-w-md space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">{mission.title}</h2>
              <button onClick={() => setOpen(false)} aria-label="Back to the battle" className="rounded-lg p-2"><X size={20} /></button>
            </div>
            {!duel && <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Power">
              {POWER.map(({ preset, name }) => (
                <button key={preset} role="radio" aria-checked={profile === preset} onClick={() => engine.setPowerPreset(player, preset)}
                  className={`rounded-lg py-2.5 text-xs font-semibold ${profile === preset ? 'bg-amber-300 text-slate-950' : 'bg-[#12384a] text-white'}`}>{name}</button>
              ))}
            </div>}
            <button className={LINE} onClick={menu(() => engine.rechargeSide(null))}>Recharge all shield sides</button>
            {raid?.getSurvivors().filter((s) => s !== player).map((s) => <button key={s.id} className={LINE} onClick={menu(() => props.onTakeOver(s.id))}>Fly the {callName(s)}</button>)}
            <button className={LINE} onClick={() => props.onCamera(views[(views.indexOf(cameraMode) + 1) % views.length])}>Camera: <span className="font-normal text-slate-300">{VIEWS[cameraMode]}</span></button>
            <button className={LINE} onClick={props.onMute}>Sound: <span className="font-normal text-slate-300">{isMuted ? 'off' : 'on'}</span></button>
            <button className={LINE} onClick={menu(props.onShips)}>{duel ? 'Change weapons' : 'Change ship'}</button>
            <button className={LINE} onClick={menu(props.onMissions)}>Other missions</button>
            <button className={LINE} onClick={menu(props.onRestart)}>Start again</button>
            <button className={LINE} onClick={menu(props.onLayout)}>Display for mouse and keyboard</button>
            {siege && <Starbases engine={engine} onSelect={menuSelect} />}
            {isCarrier(player) && <Fighters ship={player} />}
            <div className="space-y-0.5 pt-1 text-xs text-slate-300">{news(engine).slice(0, 5).map((line) => <div key={line.id}>{line.text}</div>)}</div>
          </div>
        </div>
      )}
    </div>
  );

  function menuSelect(id: string) {
    setOpen(false);
    select(id);
  }
};
