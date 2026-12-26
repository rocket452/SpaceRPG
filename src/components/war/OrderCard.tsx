import React from 'react';
import type { WarController } from '../../game/war/WarController';
import { PANEL } from '../hudParts';

/** The first order of the commander, and how far it is carried out. On small windows it takes the buttons of the plans as well. */
export const OrderCard: React.FC<{ war: WarController; children?: React.ReactNode }> = ({ war, children }) => {
  const card = war.commanders.tide.opening?.card();
  if (!card) return null;
  const { who, order, steps, tip } = card;
  const small = window.innerHeight < 660;
  return (
    <div className={`${PANEL} shrink-0 border-l-4 border-[#5fe0d0] px-3 ${small ? 'py-1.5 text-[13px]' : 'py-2 text-sm'} leading-snug`}>
      <span className="text-[#7ce9dc]">{who}: </span><b className="font-semibold text-white">{order}</b>
      <div className="mt-1.5 flex flex-wrap gap-1 text-xs font-semibold tabular-nums">
        {steps.map(({ text, done, now }) => (
          <span key={text} className={`flex-auto whitespace-nowrap rounded px-1.5 py-0.5 text-center ${done ? 'bg-emerald-400/20 text-emerald-200' : now ? 'bg-amber-300 text-slate-950' : 'bg-white/10 text-slate-300'}`}>{done ? `✓ ${text}` : text}</span>
        ))}
      </div>
      {tip && <div className={`mt-1.5 text-amber-100 ${small ? 'text-xs' : 'text-[13px]'}`}>{tip}</div>}
      {children}
    </div>
  );
};
