import React, { useEffect, useRef } from 'react';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';

/** Frames drawn per second, and how long the slowest of them took. Updates twice a second without redrawing the display. */
export const FpsReadout: React.FC<{ engine: SpaceCombatEngine; className?: string }> = ({ engine, className = '' }) => {
  const rate = useRef<HTMLSpanElement>(null);
  const slowest = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let request = 0;
    let last = performance.now();
    let since = last;
    let frames = 0;
    let longest = 0;
    const restart = () => {
      last = since = performance.now();
      frames = longest = 0;
    };
    const tick = () => {
      request = requestAnimationFrame(tick);
      if (engine.still) return restart();
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
      frames++;
      if (now - since < 500) return;
      const fps = Math.round((frames * 1000) / (now - since));
      if (rate.current && slowest.current) {
        rate.current.textContent = `${fps} FPS`;
        rate.current.style.color = fps >= 50 ? '#8ff0c0' : fps >= 30 ? '#ffd15c' : '#ff8a7a';
        slowest.current.textContent = `${Math.round(longest)} ms`;
      }
      since = now;
      frames = longest = 0;
    };
    request = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', restart); // browsers draw nothing in a hidden tab
    return () => {
      cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [engine]);

  return (
    <div
      className={`flex items-baseline gap-1.5 whitespace-nowrap rounded-lg bg-[#071621]/80 px-2.5 py-1.5 font-sans text-xs tabular-nums text-slate-300 ${className}`}
      title="Frames drawn per second, and the time the slowest frame took"
    >
      <span ref={rate} className="font-semibold text-white">-- FPS</span>
      <span ref={slowest}>-- ms</span>
    </div>
  );
};
