import React, { useRef } from 'react';

const BACK = -0.25; // slowest setting, as a share of top speed
const share = (value: number) => ((value - BACK) / (1 - BACK)) * 100;

interface ThrottleProps {
  speed: number;
  /** What the engines are set to. The ship needs a moment to get there. */
  wanted: number;
  top: number;
  autopilot: boolean;
  onSet: (speed: number) => void;
}

/** Lever for the engines: the bar is the real speed, the handle is what it is set to. */
export const Throttle: React.FC<ThrottleProps> = ({ speed, wanted, top, autopilot, onSet }) => {
  const track = useRef<HTMLDivElement>(null);
  const now = Math.max(BACK, Math.min(1, speed / top));
  const set = Math.max(BACK, Math.min(1, wanted / top));
  const percent = Math.round(set * 100);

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
        aria-valuenow={percent}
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
        <div className={`mt-2 text-xs ${autopilot ? 'font-semibold text-cyan-200' : 'text-slate-300'}`}>{autopilot ? 'Autopilot' : `Set to ${percent}%`}</div>
        <div className="mt-auto space-y-1.5">
          <button className={button} onClick={() => onSet(top)} title="Full speed">Full</button>
          <button className={button} onClick={() => onSet(0)} title="Stop (X)">Stop</button>
        </div>
      </div>
    </div>
  );
};
