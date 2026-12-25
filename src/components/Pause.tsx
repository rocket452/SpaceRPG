import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/soundManager';
import { hold } from '../game/hold';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';

/** The P key pauses every map. This also draws the note over the picture, and keeps keys and mouse from the ship. */
export const Pause: React.FC<{ engine: SpaceCombatEngine }> = ({ engine }) => {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (engine.still) return; // a menu is open
      (document.activeElement as HTMLElement | null)?.blur?.(); // or Space would still work the button that was used last
      setOn(true);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [engine]);

  useEffect(() => {
    if (!on) return;
    hold.on = true;
    soundManager.hold(true);
    // Keys that are let go meanwhile count from the moment the game goes on
    const released: KeyboardEvent[] = [];
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (['Tab', 'Space'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'KeyP' && !e.repeat) setOn(false);
    };
    const release = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      released.push(e);
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', release, true);
    return () => {
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', release, true);
      hold.on = false;
      soundManager.hold(false);
      released.forEach(({ code, key }) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key })));
    };
  }, [on]);

  // A new fight does not start paused
  useEffect(() => setOn(false), [engine]);

  if (!on) return null;
  return (
    <div role="dialog" aria-label="Paused" className="absolute inset-0 z-[45] flex cursor-default flex-col items-center justify-center gap-4 bg-[#04101a]/55 text-center">
      <div className="text-5xl font-bold text-white [text-shadow:0_2px_10px_#000]">Paused</div>
      <button onClick={() => setOn(false)} className="rounded-xl bg-cyan-300 px-6 py-2.5 text-lg font-bold text-slate-950 hover:bg-cyan-200">Continue (P)</button>
    </div>
  );
};
