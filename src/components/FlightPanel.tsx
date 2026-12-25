import React, { useRef } from 'react';
import { backOf, boostOf } from '../game/flight';
import { ShipFlightController } from '../game/ShipFlightController';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';
import { percent } from './hudParts';
import { allStop } from './useHelm';

/** Engines of the own ship: the bar is the real speed, the handle is what it is set to. A ship needs a moment to get there. */
export const FlightPanel: React.FC<{ engine: SpaceCombatEngine; status?: string }> = ({ engine, status }) => {
  const track = useRef<HTMLDivElement>(null);
  const { player, helm } = engine;
  const { boost, boostWait, jump } = ShipFlightController.getFlightState(player);
  const BACK = backOf(player);
  const { time, cooldown } = boostOf(player);
  const aside = !!player.drive?.jump;
  const share = (value: number) => ((value - BACK) / (1 - BACK)) * 100;
  const { speed, targetSpeed, waypoint } = player;
  const top = player.shipClass.maxSpeed;
  const now = Math.max(BACK, Math.min(1, speed / top));
  const set = Math.max(BACK, Math.min(1, targetSpeed / top));
  const onSet = (value: number) => helm.setSpeed(player, value);
  const doing = status ?? (boost > 0 ? 'Boost' : jump ? 'Sidestep' : helm.slide ? 'Sliding' : waypoint ? 'On course' : null);

  const pull = (e: React.PointerEvent) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = track.current!.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (box.bottom - e.clientY) / box.height));
    const value = Math.round((BACK + at * (1 - BACK)) * 20) / 20; // steps of 5%
    onSet(value * top);
  };
  const button = 'w-full rounded-md bg-[#12384a] py-1 text-xs font-semibold text-white hover:bg-[#1b4f66]';

  return (
    <div className="flex h-full gap-3">
      <div
        onPointerDown={pull}
        onPointerMove={pull}
        className="relative w-12 shrink-0 cursor-ns-resize touch-none"
        role="slider"
        aria-label="Throttle"
        aria-orientation="vertical"
        aria-valuemin={BACK * 100}
        aria-valuemax={100}
        aria-valuenow={Math.round(set * 100)}
        title="Drag to set your speed"
      >
        <div ref={track} className="absolute inset-y-1.5 left-0 w-5 rounded bg-black/60">
          <div
            className="absolute inset-x-0 rounded-sm"
            style={{
              bottom: `${share(Math.min(0, now))}%`, height: `${Math.abs(share(now) - share(0))}%`,
              background: now < 0 ? '#ffc04d' : 'linear-gradient(#7fe9ff,#2f9fc4)',
            }}
          />
          {[1, 0.75, 0.5, 0.25, 0].map((mark) => (
            <React.Fragment key={mark}>
              <i className={`absolute left-0 h-px ${mark ? 'w-2 bg-white/50' : 'w-5 bg-white/80'}`} style={{ bottom: `${share(mark)}%` }} />
              {(mark === 1 || mark === 0.5 || mark === 0) && (
                <span className="absolute left-7 translate-y-1/2 text-[11px] leading-none text-slate-300" style={{ bottom: `${share(mark)}%` }}>{mark * 100}</span>
              )}
            </React.Fragment>
          ))}
          <div className="absolute -left-1 h-2 w-7 translate-y-1/2 rounded-sm bg-white shadow-[0_0_0_1.5px_#071621]" style={{ bottom: `${share(set)}%` }} />
        </div>
      </div>
      <div className="flex w-[70px] flex-col">
        <div className="text-2xl font-bold leading-none tabular-nums text-white">{Math.round(Math.abs(speed))}</div>
        <div className="mt-0.5 text-xs text-slate-300">m/s{speed < -0.5 ? ', back' : ''}</div>
        <div className={`mt-2 text-xs ${doing ? 'font-semibold text-cyan-200' : 'text-slate-300'}`}>{doing ?? `Set to ${Math.round(set * 100)}%`}</div>
        <div className="mt-auto space-y-1.5">
          <button onClick={() => engine.boost()} title={aside ? 'Sidestep (C): jumps to the side that you turn to, or back' : `Boost (C): ${time} seconds of extra thrust along the nose`}
            className={`relative w-full overflow-hidden rounded-md py-1 text-xs font-semibold text-white ${boost > 0 || jump ? 'bg-amber-600' : 'bg-[#1b5a4a] hover:bg-[#23705d]'}`}>
            {boostWait > 0 && <span className="absolute inset-y-0 right-0 bg-black/60" style={{ width: percent(boostWait, cooldown) }} />}
            <span className="relative">{boost <= 0 && boostWait > 0 ? `${Math.ceil(boostWait)} s` : aside ? 'Sidestep C' : 'Boost C'}</span>
          </button>
          <button className={button} onClick={() => onSet(top)} title="Full speed">Full</button>
          <button className={button} onClick={() => allStop(engine)} title="Stop (X)">Stop</button>
        </div>
      </div>
    </div>
  );
};
